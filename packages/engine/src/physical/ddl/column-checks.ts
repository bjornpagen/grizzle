import { domainLaw } from "#compiler/analysis/theory/description.ts"
import { identifierOf } from "#compiler/core/identity.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { generationOf, type TheoryRelation } from "#compiler/ir/law.ts"
import type { PhysicalReason } from "#compiler/ir/products.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import type { ConstraintLaw } from "#compiler/laws/model/model.ts"
import { byteaRefinement } from "#compiler/physical/bytes/storage.ts"
import { closedSubset } from "#compiler/physical/closed/storage.ts"
import { dateRange } from "#compiler/physical/date/storage.ts"
import type { InstallBuilder } from "#compiler/physical/ddl/context.ts"
import type {
	StorageForm,
	ValueCheck,
	ValueCheckContext,
	ValueCheckIdentity,
	ValueCheckReason
} from "#compiler/physical/ddl/value-check.ts"
import { boundedNumeric, exactNumeric, integerNumeric } from "#compiler/physical/numeric/storage.ts"
import { enforcement, lawReasons } from "#compiler/physical/obligations/graph.ts"
import { rangeEndpoints, rangeShape, rangeWidth } from "#compiler/physical/range/storage.ts"
import { nfcText } from "#compiler/physical/text/storage.ts"
import { vectorNorm } from "#compiler/physical/vector/storage.ts"
import { recordedLaw } from "#compiler/runtime/law-entry.ts"
import { type DeclaredEntries, derivedStatement } from "#compiler/schema/declared-entries.ts"
import type { InlineConstraint } from "#compiler/sql/ast.ts"
import { tableCol } from "#compiler/sql/build.ts"

/**
 * The storage forms, in the order a table declares their checks: a vector's cosine domain (physical/vector/storage.ts),
 * a date's days (physical/date/storage.ts), an integer numeric's integers, an exact field's values at its scale and a
 * computed numeric's bound (physical/numeric/storage.ts), a closed id subset's codes (physical/closed/storage.ts), a
 * range's shape, fixed width and domain endpoints (physical/range/storage.ts), and a refined bytea's bound and UTF-8
 * (physical/bytes/storage.ts).
 */
const forms: ReadonlyArray<StorageForm> = [
	vectorNorm,
	dateRange,
	integerNumeric,
	exactNumeric,
	boundedNumeric,
	closedSubset,
	rangeShape,
	rangeWidth,
	rangeEndpoints,
	byteaRefinement
]

/**
 * The storage forms of a stored column: every form a value of its type is held to (`forms`), and a text's NFC
 * (physical/text/storage.ts nfcText), which a column alone states, a variant arm's text among it, never a variant's
 * domain, which a read's parameter is cast to.
 */
const columnForms: ReadonlyArray<StorageForm> = [...forms, nfcText]

/**
 * Every check the storage forms state of a value of `type`, form by form: what a variant's arm field is held to by its
 * variant's domain (physical/ddl/variants.ts armCheck), as a stored column of its type is (`storedChecks`), so a value
 * of a type is held to the same checks wherever it is stored, but a text's NFC, which the variant's own column states
 * (`columnForms`).
 */
export const valueChecks = (type: ScalarType, cx: ValueCheckContext): ReadonlyArray<ValueCheck> =>
	forms.flatMap((form) => form(type, cx))

/** The reasons a column check's object carries. */
const reasonsOf = (
	reason: ValueCheckReason,
	relation: string,
	field: string
): ReadonlyArray<PhysicalReason> =>
	reason.kind === "type" ? [enforcement(reason.of(relation, field))] : lawReasons([reason.law])

type StoredRelation = Extract<TheoryRelation, { readonly kind: "relation" }>

/** One stored column's check: its relation and field, and the check. */
interface StoredCheck {
	readonly relation: StoredRelation
	readonly field: string
	readonly check: ValueCheck
}

/**
 * The check of every column of every stored relation, form by form, each in relation then field order, a field whose
 * generation proves a check carrying none of it (ValueCheck generationProves).
 */
const storedChecks = (cx: ValueCheckContext): ReadonlyArray<StoredCheck> => {
	const relations = Object.values(cx.model.theory.relations)
		.flatMap((r) => (r.kind === "relation" ? [r] : []))
		.toSorted((x, y) => compareStrings(x.name, y.name))
	return columnForms.flatMap((form) =>
		relations.flatMap((relation) =>
			relation.fields.flatMap((c) =>
				form(c.type, cx)
					.filter((check) => !(check.generationProves && generationOf(c) !== undefined))
					.map((check): StoredCheck => ({ relation, field: c.name, check }))
			)
		)
	)
}

/** One column's CHECK: its relation and field, its identity, the constraint its table declares, and its reasons. */
interface ColumnCheck {
	readonly relation: string
	readonly field: string
	readonly named: ValueCheckIdentity
	readonly constraint: InlineConstraint
	readonly reasons: ReadonlyArray<PhysicalReason>
}

/**
 * The CHECK of every column of every stored relation each storage form holds of (`storedChecks`), for its table's CREATE
 * TABLE to declare (`addColumnChecks` adds their objects once the tables stand). Each is declared inline beside the row's
 * other CHECKs, and PostgreSQL enforces it on every write, grizzle's or a direct SQL writer's. It is the field type's
 * own: grizzle's own writes meet the codec's host boundary first, which admits only the values the host type spells, so
 * it refuses only a direct writer; a range's endpoint check reports its domain's law (`valueCheckLaws`), every other
 * none.
 */
export const columnChecks = (b: InstallBuilder): ReadonlyArray<ColumnCheck> =>
	storedChecks({ names: b.names, model: b.model }).map(
		({ relation, field, check }): ColumnCheck => {
			const named = check.named(relation.name, field)
			return {
				relation: relation.name,
				field,
				named,
				constraint: {
					kind: "check",
					name: b.name(named),
					predicate: check.predicate(tableCol(b.names.column(relation.name, field)))
				},
				reasons: reasonsOf(check.reason, relation.name, field)
			}
		}
	)

/**
 * Each column check that reports a domain's law, for the constraint-to-law map: a range's endpoint check reports its
 * domain's law, described as the domain, because the library evaluates no domain predicate; every other check reports
 * none, since the codec's host boundary refuses every value it refuses before any SQL is sent.
 */
export const valueCheckLaws = (
	cx: ValueCheckContext,
	declared: DeclaredEntries["domains"]
): ReadonlyArray<ConstraintLaw> =>
	storedChecks(cx).flatMap(({ relation, field, check }): ReadonlyArray<ConstraintLaw> => {
		const { reason } = check
		return reason.kind === "type"
			? []
			: [
					{
						kind: "check",
						name: identifierOf(check.named(relation.name, field)),
						owner: relation.ident,
						laws: [
							{
								law: reason.law,
								described: recordedLaw(
									domainLaw(reason.domain),
									declared.get(reason.domain) ?? derivedStatement
								)
							}
						]
					}
				]
	})

/** Each column CHECK's object, which its table declares inline, so it carries no statement: after its table. */
export const addColumnChecks = (b: InstallBuilder, checks: ReadonlyArray<ColumnCheck>): void => {
	for (const c of checks) {
		b.add(
			{
				kind: "check",
				ident: {
					kind: "constraint",
					schema: b.names.levelOf(c.relation),
					relation: b.names.relationNamed(c.relation),
					name: c.named
				},
				ddl: [],
				reasons: c.reasons,
				phase: "structure"
			},
			[b.table(c.relation)]
		)
	}
}
