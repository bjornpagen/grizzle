import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray,
	sortNonEmpty
} from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import {
	analyzeDerivedRelation,
	type DerivedDefinition,
	derivedDefinition,
	type DerivedRelationAnalysis,
	type DerivedSubject,
	type OwnedDerived,
	shapedDefinition,
	storedRead
} from "#compiler/analysis/derived/analyze.ts"
import { type CanonicalRelation, canonicalName } from "#compiler/analysis/derived/canonical.ts"
import {
	declaredDependencies,
	type SchemaContainments,
	schemaContainments
} from "#compiler/analysis/derived/drawn.ts"
import {
	type DerivedHolding,
	type DerivedReaders,
	derivedHolding,
	holdersOf,
	lawReached,
	unservedHolding
} from "#compiler/analysis/derived/storage.ts"
import { analyzeWorld, type WorldAnalysis } from "#compiler/analysis/derived/world.ts"
import { refuseAnalysis, refuseAnalysisGap } from "#compiler/analysis/fail.ts"
import { knownColumns } from "#compiler/analysis/theory/columns.ts"
import { foundedAt } from "#compiler/analysis/theory/frozen.ts"
import { headingOf, liveReading } from "#compiler/analysis/theory/query.ts"
import {
	type DeclaredMember,
	containmentFactsOf,
	type ContainmentFacts,
	type ReachedKeys,
	reachedHeadsOf,
	type UnitFacts,
	withUnitHeads
} from "#compiler/analysis/theory/unit.ts"
import { deltaBoundOf } from "#compiler/analysis/theory/upkeep.ts"
import { closedReads, closedReadsAmong } from "#compiler/check/closed.ts"
import { type Declaration, DeclarationTable } from "#compiler/check/declarations.ts"
import {
	closedReadNames,
	generatedRule,
	generatedTypeRule,
	generatedVolatilityRule,
	keyGeneratedRule,
	rowNode,
	type UnwrittenRead
} from "#compiler/check/generated.ts"
import { type AdmittedQuery, checkClosedImport, type StatedImport } from "#compiler/check/index.ts"
import { generatedNfcRule } from "#compiler/check/nfc.ts"
import type { ClosedRelation, SchemaReading } from "#compiler/check/schema.ts"
import { CheckSession } from "#compiler/check/session.ts"
import { catchRefusal, refuseWith, sameContent, unwrap } from "#compiler/core/canonical.ts"
import type { GeneratedRule, LeafName } from "#compiler/core/causes.ts"
import { type CompileError, malformedBy } from "#compiler/core/errors.ts"
import { declaredFieldName, type FieldName, statedFieldName } from "#compiler/core/field-name.ts"
import { identifierOf, identity, type StoredOrigin } from "#compiler/core/identity.ts"
import { type LawId, type SchemaFingerprint, StoredRelationName } from "#compiler/core/ids.ts"
import { once } from "#compiler/core/lazy.ts"
import { childLoc, labeledChildLoc, SourceLoc } from "#compiler/core/loc.ts"
import { compareStrings, mapInput } from "#compiler/core/order.ts"
import { CanonicalDigests, type DagDigest, nodeShapes } from "#compiler/ir/dag.ts"
import {
	type CanonicalForms,
	carriedRestrictions,
	type DerivedRows,
	unrestrictedRows,
	formShape,
	noForms,
	noneWritten,
	noRestrictions,
	type Owning,
	realityRows,
	type Restriction,
	restrictedRows,
	type StoredForm,
	type TableRows,
	type WorldRows
} from "#compiler/ir/derived.ts"
import {
	definitionFields,
	descText,
	type ExprDesc,
	type InferredQuery,
	type QueryDesc,
	type FieldDesc,
	type KeySlotDesc,
	type LiteralDesc,
	levelWithin,
	type VariantFieldDesc,
	type Writing,
	type WriteMode
} from "#compiler/ir/desc.ts"
import { type ExprTable, fieldReads, type TypedLiteral, storedColumn } from "#compiler/ir/expr.ts"
import { isInstantDesc, isInstantType } from "#compiler/ir/instant.ts"
import type {
	ContainedDependency,
	GeneratedRead,
	GenerationSource,
	ViewRead
} from "#compiler/ir/keys.ts"
import {
	type ClosedSlot,
	type ClosedTheoryRelation,
	type DeltaKeys,
	type FieldWriting,
	fieldNames,
	type GenerationWriting,
	headingColumns,
	keyLawShape,
	keyLawStatement,
	keyShapeOf,
	primaryShapeOf,
	type LawField,
	noDigests,
	type RelationInfo,
	textDigestsOf,
	type TheoryRelation
} from "#compiler/ir/law.ts"
import { unnarrowed } from "#compiler/ir/narrowing.ts"
import {
	asHeadingColumn,
	closedCell,
	type ClosedTable,
	closedValues,
	type DeclaredKey
} from "#compiler/ir/rel.ts"
import {
	enteredType,
	equalityIsIdentity,
	isRefined,
	Roster,
	type ScalarType,
	sameScalarType,
	subsumes,
	typeLabel
} from "#compiler/ir/scalar.ts"
import { queryEvidence, SharedAnalyses } from "#compiler/logical/annotate.ts"
import { indexedClosed } from "#compiler/runtime/write/fill.ts"
import { admitLiteral, literalRefusalReason, refined } from "#compiler/scalar/compute/evaluate.ts"
import {
	admittedLiteral,
	irLiteral,
	type LiteralMeeting
} from "#compiler/scalar/compute/literal.ts"
import { exprEmitter, lowerTerm } from "#compiler/scalar/compute/lower.ts"
import { binaryCoercion } from "#compiler/scalar/compute/registry.ts"
import { schemaEnvOf } from "#compiler/scalar/compute/total.ts"
import { type ClosedRelations, type LeafDesc, noParams } from "#compiler/scalar/compute/typing.ts"
import type { PatternAutomata } from "#compiler/scalar/regex/patterns.ts"
import {
	type ScalarEnv,
	scalarTypeOf,
	searchedOnly,
	storedOnly
} from "#compiler/scalar/registry.ts"
import type { WritableEntry } from "#compiler/schema/entry.ts"
import {
	isOwnedLevelOf,
	type Owned,
	type OwnedEntry,
	type OwnedRelation,
	type OwnedRole,
	type OwnedUnit,
	type OwnedWorldEntry,
	type OwnedWrite,
	roleSeesWhole
} from "#compiler/schema/own.ts"
import {
	noServedReach,
	type ServedReach,
	type StoredTable,
	writesOf
} from "#compiler/schema/reach.ts"
import { claimsFilter } from "#compiler/schema/scope.ts"
import { closedReadsOf, queryUses } from "#compiler/schema/walk.ts"
import { AnalyzedPatterns } from "#compiler/text/refinement.ts"

/** A canonical form (analysis/derived/canonical.ts): its digest and its root's form shape (ir/derived.ts formShape). */
interface Form {
	readonly digest: DagDigest
	readonly shape: string
}

/** A query read as a canonical relation: the closed import of it its readers read, checked and as stated, and its
 * form. */
interface Formed {
	readonly imported: StatedImport
	readonly form: Form
}

/** Where an anonymous canonical relation is read: the location its refusals name, and its derived level. */
interface Placement {
	readonly loc: SourceLoc
	readonly level: number
}

/** The derived level of a served program's closed import `query`: one above the highest derived level of the relations
 * it reads, 1 over ordinary and closed relations alone, as a derived relation's definition's is. */
const servedLevel = (owned: Owned, query: QueryDesc): number =>
	closedReadsOf(query).reduce((most, name) => {
		const r = owned.relations[name]
		return Math.max(most, r?.kind === "derived" ? r.desc.level + 1 : 1)
	}, 1)

/**
 * A derived relation as a query reads it, stored or live alike (analysis/derived/analyze.ts DerivedDefinition): a Base
 * over it reads its definition's heading and the keys its rows are proven to have, each on its proof's own grounds
 * (`analysis.read`), so no verdict reads where its rows live; the lowering alone reads them from its table or from its
 * definition (ir/derived.ts servedDag, CheckedSchema `serves`), and a stored one's table, its unique indexes on its
 * keys, is the physical layer's (CheckedSchema holdings).
 */
interface DerivedRelation {
	readonly kind: "derived"
	readonly name: string
	readonly loc: SourceLoc
	readonly analysis: { readonly read: ViewRead }
	readonly deltaKeys: DeltaKeys
}

/**
 * A role's query entry with its analysis (analysis/derived/world.ts): its definition checked against the base, its
 * heading and its keys, which a Base over its view reads (`analysis.read`).
 */
interface WorldRelation {
	readonly kind: "world"
	readonly name: string
	readonly loc: SourceLoc
	readonly entry: OwnedWorldEntry
	readonly analysis: WorldAnalysis
	readonly deltaKeys: DeltaKeys
}

/**
 * The Delta readings of a relation (ir/law.ts DeltaKeys), each a frozen object of its own: its row images, and its
 * netted side keyed by `keys`, a view's none, its keys its definition's.
 */
const deltaReadings = (keys: ReadonlyArray<DeclaredKey>): DeltaKeys =>
	Object.freeze({
		images: Object.freeze({ kind: "images" }),
		netted: Object.freeze({ kind: "netted", keys })
	})

/** A stored relation of an owned schema: an ordinary relation, a roster or a closed relation. */
type OwnedStored = Exclude<OwnedRelation, { readonly kind: "derived" }>

/** An ordinary relation of an owned schema. */
type OwnedOrdinary = Extract<OwnedRelation, { readonly kind: "relation" }>

/** A field of an owned stored relation: its descriptor, its column and how it is written. */
type OwnedField = OwnedStored["fields"][string]

/** A relation of an owned schema as its checked schema holds it: an ordinary, a closed or a derived relation. */
type BaseRelation = RelationInfo | ClosedRelation | DerivedRelation

/** A relation of the schema, of any kind. */
type SchemaRelation = BaseRelation | WorldRelation

/** A role's whole entry as ownership admitted it (schema/own.ts OwnedEntry). */
type WholeEntry = Extract<OwnedEntry, { readonly kind: "whole" }>

/**
 * One entry of a role over its base's checked schema: a whole entry with the base relation it holds, the base's own
 * handle or analysis; or a query entry with its analysis.
 */
export type RoleEntry =
	| { readonly kind: "whole"; readonly entry: WholeEntry; readonly relation: BaseRelation }
	| WorldRelation

/** A writable entry over its base's handles: its target's RelationInfo and its fields' handles (schema/entry.ts). */
export type CheckedEntry = WritableEntry<RelationInfo, LawField, EntryLiteral>

/** A fixed field's literal as a checked entry holds it: as its definition states it, and typed at its field, parsed once
 * when the entry is checked (`checkedEntryOf`). */
export interface EntryLiteral {
	readonly desc: LiteralDesc
	readonly typed: TypedLiteral
}

/**
 * One entry of a role's insert or write list over its base's handles, under its mode (schema/own.ts OwnedWrite), and
 * `target`, the base's ordinary relation it writes: "whole", that relation; "rows", a query entry with its writable
 * entry, whose target it is.
 */
export type RoleWrite = {
	readonly name: string
	readonly mode: WriteMode
	readonly target: RelationInfo
	readonly loc: SourceLoc
} & ({ readonly kind: "whole" } | { readonly kind: "rows"; readonly writable: CheckedEntry })

/**
 * A writable entry with a filter (schema/entry.ts WritableEntry `filtered`): the rows of T it holds are its query's,
 * which the role's row policy on T, its filter function where the query reads another relation, a write's membership
 * check and each probe of a fact of T outside the entry judge.
 */
export type FilteredEntry = Extract<CheckedEntry, { readonly kind: "filtered" }>

/**
 * The rows of its target T a role's write holds: `every` row, through a whole entry or through a query entry whose
 * filter is none (schema/entry.ts EntryFilter), so no fact of T lies outside the write, none its precheck could refuse
 * and none a probe could find; or a `filtered` entry's.
 */
export type HeldRows =
	| { readonly kind: "every" }
	| { readonly kind: "filtered"; readonly entry: FilteredEntry }

/** Every row of a write's target (HeldRows). */
export const everyRowHeld: HeldRows = Object.freeze({ kind: "every" })

/** The rows of T a writable entry holds (HeldRows): every row of an unfiltered one, a filtered one's by its filter. */
export const entryRows = (entry: CheckedEntry): HeldRows => {
	switch (entry.kind) {
		case "unfiltered":
			return everyRowHeld
		case "filtered":
			return { kind: "filtered", entry }
	}
}

/** The rows of its target a role's write holds (HeldRows): a whole entry's every row, a query entry's by its filter. */
export const roleWriteRows = (write: RoleWrite): HeldRows => {
	switch (write.kind) {
		case "whole":
			return everyRowHeld
		case "rows":
			return entryRows(write.writable)
	}
}

/**
 * Whether the role of `world` probes the sealed unit `unit`'s founding (physical/ddl/seal.ts foundedProbe), which tells
 * whether any relation of the unit holds a row at a key: exactly where it could learn that fact already, by inserting
 * at any key, which the unit's seal refuses where another transaction founded it there. So it writes some relation of
 * the unit through an entry that holds every row of it (HeldRows `every`), and its claims bind no relation of the unit,
 * which would hold its inserts to its own keys. The one predicate the installation grants the probe by and a write's
 * borrow statement calls it by, so no call names a probe its role cannot run.
 */
export const probesFounding = (world: RoleWorld, unit: OwnedUnit): boolean =>
	unit.members.every((m) => !world.claims.has(m.relation)) &&
	[...world.writes.values()].some(
		(w) =>
			roleWriteRows(w).kind === "every" && unit.members.some((m) => m.relation === w.target.name)
	)

/**
 * A role's world: the owned role; its base's checked schema, reality's, so no role is over a role; its write list over
 * the base's handles, by name; and `claims`, the claims membership of each ordinary member of a unit its claims bind
 * (`claimsMemberships`), by the member's name, what a write of the member on the role asks of each fact it states.
 */
export interface RoleWorld {
	readonly kind: "role"
	readonly role: OwnedRole
	readonly base: CheckedSchema<RealityWorld>
	readonly writes: ReadonlyMap<string, RoleWrite>
	readonly claims: ReadonlyMap<string, ClaimsMembership>
}

/** The descriptor registry's environment of a schema (scalar/registry.ts ScalarEnv), which lowers domain predicates. */
type SchemaEnv = Extract<ScalarEnv, { readonly kind: "schema" }>

/** Reality's world: every relation and statement of an owned schema, read as `reading` says. */
export interface RealityWorld {
	readonly kind: "reality"
	readonly reading: RealityReading
}

/**
 * Where reality reads each relation from: `analyzed` here, each derived relation over the ones before it, under `reach`,
 * what the programs the installation serves read (schema/reach.ts ServedReach): the closed imports they import, each a
 * canonical relation it admits, and the derived relations their reads reach, the only ones it may store
 * (analysis/derived/storage.ts); `reached`
 * here, by the one admission `analyzed` runs, serving no program, each derived relation its top level declares or checks where the schema
 * is read and every other where a read first names it (`relation`), over the derived relations it reads, admitted
 * before it; or `within` the installation the schema is a level of, every relation of it one of the installation's, serving `imports`, the
 * installation's served closed imports that read the level's relations alone. A
 * level reads only the levels below it (schema/own.ts), so the installation's reading of each relation of a level, its
 * info, its holding, its canonical relation, its definition and its analysis, is the level's own: a level read within
 * its installation holds the installation's, by reference, held once however many levels read them, where each level
 * analyzed its whole chain again (metis at PIN 2: nine levels, about 60 MB of analysis each, the base's). The
 * installation is reality's, so no level is read within a role.
 *
 * A `reached` reading is the host's evaluator's (program/evaluate.ts rowEvaluatorOver), which reads a few relations of
 * a schema of hundreds: each relation it admits is named, held and viewed as `analyzed` admits it, its form's name being
 * the first relation's in level and name order whose definition the form is, whatever order the reads come in
 * (`nameOf`); only an anonymous canonical relation's placement, where the first definition admitted that imports it reads
 * it, may differ, which no view reads. Its derived relations, holdings, canonical relations and definitions are those
 * admitted so far, which no reader of it but `relation` reads.
 */
export type RealityReading =
	| { readonly kind: "analyzed"; readonly reach: ServedReach }
	| { readonly kind: "reached" }
	| {
			readonly kind: "within"
			readonly installation: CheckedSchema<RealityWorld>
			readonly imports: ReadonlySet<QueryDesc>
	  }

/** The closed imports of the programs a reading serves (RealityReading), each a canonical relation reality admits. */
const servedImports = (reading: RealityReading): ReadonlySet<QueryDesc> => {
	switch (reading.kind) {
		case "analyzed":
			return reading.reach.imports
		case "reached":
			return noImports
		case "within":
			return reading.imports
	}
}

/** No closed import: a reading that serves no program's. */
const noImports: ReadonlySet<QueryDesc> = new Set()

/** Reality analyzed here for an installation that serves no program (schema/reach.ts noServedReach): every derived
 * relation live. */
export const unservedReading: RealityReading = Object.freeze({
	kind: "analyzed",
	reach: noServedReach
})

/**
 * What a checked schema reads as: reality, the relations of an owned schema; or a role, whose relations are
 * its entries over its base's checked schema.
 */
type CheckedWorld = RealityWorld | RoleWorld

/**
 * The pairs at which the owner of `unit` meets a relation whose fields `fields`, of its heading `heading`, hold the unit's
 * key, one per field of the unit's heading, in its order (schema/own.ts UnitMember, analysis/theory/unit.ts
 * DeclaredMember): each the field of the relation holding that heading field (`left`) and the owner's head field of the
 * heading field's name (`right`), an owner's head being its unit's heading by name (schema/scope.ts UnitOwner). Fields
 * of another arity than the heading, or outside it, are ownership's defect, so no pair is dropped and no key read short.
 */
const unitPairs = (
	unit: OwnedUnit,
	fields: NonEmptyReadonlyArray<FieldName>,
	heading: ReadonlyArray<LawField>,
	relation: string
): NonEmptyReadonlyArray<{ readonly left: LawField; readonly right: FieldName }> => {
	if (fields.length !== unit.heading.length) {
		defect(
			`the fields ${fields.join(", ")} holding the key of unit ${unit.name}, one per field of its heading`
		)
	}
	return mapNonEmpty(unit.heading, (h, i) => {
		const name = defined(
			fields[i],
			`the field holding the key field ${h.field} of unit ${unit.name}`
		)
		return {
			left: defined(
				heading.find((f) => f.name === name),
				`the unit ${unit.name}'s key field ${name} of ${relation}`
			),
			right: statedFieldName(h.field)
		}
	})
}

/** The restriction of a relation's rows to those `owner` meets at `pairs` (ir/derived.ts Restriction): each pair's
 * field as a column of its table. */
const restrictionOf = (
	owner: Owning,
	pairs: NonEmptyReadonlyArray<{ readonly left: LawField; readonly right: FieldName }>
): Restriction => ({
	owner,
	on: mapNonEmpty(pairs, (p) => ({ left: asHeadingColumn(p.left), right: p.right }))
})

/**
 * What a role's world holds of each stored relation (ir/derived.ts WorldRows, schema/scope.ts): for each unit its claims
 * bind, its owner checked over the base, whose rows are the keys the claims name, read whole, and each stored relation
 * the unit holds restricted to them, each ordinary member (schema/own.ts OwnedUnit members) at the fields that hold the
 * unit's key, and each stored derived relation whose declared unit it is (ir/unit.ts StoredUnit `declared`) at the
 * fields that carry it, unit-local by its admission, so its table at the owner's keys holds its definition's rows over
 * the world, by every name it is read by. Each field meets the owner's head field of its unit heading field's name
 * (`unitPairs`). A stored derived table that reads a relation so restricted outside its own unit, a member of a sealed
 * unit by reference, is read under the further restrictions its definition carries (`worldTables`), or through its
 * definition.
 */
const claimedRows = (role: OwnedRole, base: CheckedSchema<RealityWorld>): WorldRows => {
	const restricted = new Map<string, Restriction>()
	const session = new CheckSession(base.patterns)
	for (const { unit, owner } of role.scope) {
		const checked = unwrap(
			shapedDefinition(
				base,
				`role ${role.name} owner of ${unit.name}`,
				owner.query,
				role.loc,
				session
			)
		).checked
		const owning: Owning = { unit: unit.name, dag: checked.dag }
		for (const member of unit.members) {
			const target = ordinaryOf(base, member.relation)
			restricted.set(
				member.relation,
				restrictionOf(owning, unitPairs(unit, member.fields, target.heading, member.relation))
			)
		}
		for (const [name, holding] of base.holdings()) {
			if (holding.kind !== "stored") {
				continue
			}
			const held = holding.relation.unit
			if (held.kind === "unit" && held.declared.unit === unit.name) {
				restricted.set(
					name,
					restrictionOf(
						owning,
						unitPairs(unit, held.declared.fields, holding.relation.fields, name)
					)
				)
			}
		}
	}
	return { restricted, tables: worldTables(base, restricted) }
}

/**
 * The restrictions beyond its own (`restricted`) the world reads each stored derived relation's table under, by name
 * (ir/derived.ts WorldRows `tables`), each worked out where a read first needs it: those its definition as the base
 * checked it carries to its columns (ir/derived.ts carriedRestrictions), each live derived relation it reads read as
 * its definition in place, and each stored one by the restrictions the world reads it under, its own and its table's
 * beyond it. A relation the world restricts by the table's own unit's owner is the table's own restriction where it is
 * one of the table's holders (ir/unit.ts Unit `holders`), unit-local at that unit, so the table's rows at the owner's
 * keys are its definition's over that relation's rows there; every other relation the world restricts, a member of a
 * sealed unit the definition reads by reference (ir/unit.ts StoredUnit `references`), a credit over a package's items
 * stored at the learner, restricts the table further, at the columns its definition carries the unit's key to, the
 * credit's package. None for a relation that is no stored derived one, and for every one where the world restricts
 * nothing.
 */
const worldTables = (
	base: CheckedSchema,
	restricted: ReadonlyMap<string, Restriction>
): ((relation: string) => TableRows) => {
	const known = new Map<string, TableRows>()
	const tables = (relation: string): TableRows => {
		const held = known.get(relation)
		if (held !== undefined) {
			return held
		}
		const holding = base.canonicalNamed(relation)?.holding
		const own = restricted.get(relation)?.owner.unit
		const unit = holding?.kind === "stored" ? holding.relation.unit : undefined
		const holders = new Set(unit?.kind === "unit" ? unit.unit.holders.map((h) => h.relation) : [])
		const read =
			holding?.kind !== "stored" || restricted.size === 0
				? unrestrictedRows
				: carriedRestrictions(base.definition(relation).dag.root, {
						definition: (b) =>
							b.relationKind === "derived" &&
							base.canonicalNamed(b.relation)?.holding.kind !== "stored"
								? base.definition(b.relation).dag.root
								: undefined,
						rows: (b) => {
							const by = restricted.get(b.relation)
							const at =
								by === undefined || (by.owner.unit === own && holders.has(b.relation))
									? noRestrictions
									: [by]
							const beyond = b.relationKind === "derived" ? tables(b.relation) : unrestrictedRows
							return beyond.kind === "opaque"
								? beyond
								: restrictedRows([...at, ...beyond.restrictions])
						}
					})
		known.set(relation, read)
		return read
	}
	return tables
}

/** Derived relations in the order a schema checks them: by level, root first, then by name. */
const byLevelThenName = (a: OwnedDerived, b: OwnedDerived): number =>
	a.desc.level === b.desc.level ? compareStrings(a.name, b.name) : a.desc.level - b.desc.level

/** The ordinary relation `name` of `base`, which ownership named of the base it analyzed (schema/own.ts OwnedRole):
 * one the base lacks is ownership's defect. */
const ordinaryOf = (base: CheckedSchema, name: string): RelationInfo =>
	defined(base.relations.get(name), `the ordinary relation ${name} of the base ownership read`)

/** A fixed field's literal typed at `field`, which the query builder already admitted at it (query/build/terms.ts
 * literalAgainst), so one it would not type is a defect. */
const entryLiteral = (desc: LiteralDesc, field: LawField): EntryLiteral => {
	const typed = irLiteral(desc, field.type)
	return typed.ok
		? { desc, typed: typed.value }
		: defect(`the literal fixing ${field.name}, admitted at its type: ${typed.error}`)
}

/** A writable entry as ownership analyzed it (schema/entry.ts writableEntry) over `base`'s handles, each a field of
 * its target ownership named (`field`). */
const checkedEntryOf = (
	owned: WritableEntry<string, string, LiteralDesc>,
	base: CheckedSchema
): CheckedEntry => {
	const target = ordinaryOf(base, owned.target)
	const byName = new Map<string, LawField>(target.heading.map((f) => [f.name, f]))
	const field = (name: string): LawField =>
		defined(
			byName.get(name),
			`the field ${name} of ${target.name} ownership's writable entry names`
		)
	const entry = {
		entry: owned.entry,
		target,
		deletes: owned.deletes,
		head: new Map(
			[...owned.head].map(([head, h]) => [head, { field: field(h.field), kind: h.kind }] as const)
		)
	}
	switch (owned.kind) {
		case "unfiltered":
			return { ...entry, kind: "unfiltered" }
		case "filtered":
			return {
				...entry,
				kind: "filtered",
				fixed: owned.fixed.map((f) => {
					const at = field(f.field)
					const value = f.value
					return {
						field: at,
						value:
							value.kind === "literal"
								? { kind: "literal" as const, value: entryLiteral(value.value, at) }
								: value
					}
				}),
				filter: { ...owned.filter, fields: owned.filter.fields.map(field) }
			}
	}
}

/**
 * Whether a fact a write of an ordinary member states lies in the world its role's claims bind (schema/scope.ts): its
 * relation, the fields of it that hold the unit's key, at the unit heading's positions, and the claims filter over them
 * (claimsFilter), a membership query over the row the write states, holding a row exactly where the fact's key is one
 * the owner finds.
 */
export interface ClaimsMembership {
	readonly target: RelationInfo
	readonly fields: NonEmptyReadonlyArray<LawField>
	readonly filter: QueryDesc
}

/**
 * The claims membership of each ordinary member of a unit a role's claims bind (ClaimsMembership), by the member's name,
 * over `base`'s handles: what a write of the member on the role asks of each fact it states (write/entry/precheck.ts), a
 * fact outside the units the claims bind outsideWorld. Each field holding the unit's key meets the owner's head field
 * of its unit heading field's name (`unitPairs`), as the world's restriction of the member does (`claimedRows`).
 */
const claimsMemberships = (
	role: OwnedRole,
	base: CheckedSchema<RealityWorld>
): ReadonlyMap<string, ClaimsMembership> => {
	const memberships = new Map<string, ClaimsMembership>()
	for (const { unit, owner } of role.scope) {
		for (const member of unit.members) {
			const target = ordinaryOf(base, member.relation)
			const on = mapNonEmpty(
				unitPairs(unit, member.fields, target.heading, member.relation),
				({ left, right }) => ({ field: left, right })
			)
			memberships.set(member.relation, {
				target,
				fields: mapNonEmpty(on, (p) => p.field),
				filter: claimsFilter(
					mapNonEmpty(on, (p) => ({ field: p.field.name, type: p.field.desc, owner: p.right })),
					owner,
					role.loc
				)
			})
		}
	}
	return memberships
}

/**
 * A role's write list over `base`'s handles: the one site where ownership's writable-entry analysis, which names a
 * target and its fields (schema/entry.ts writableEntry), meets the base's handles, which every write and the
 * installation read. Ownership analyzed each entry over the base's description, so a name it gives is one the base
 * declares; one it does not is a malformed role.
 */
const roleWrites = (role: OwnedRole, base: CheckedSchema): ReadonlyMap<string, RoleWrite> => {
	const checkedWrite = (w: OwnedWrite): RoleWrite => {
		switch (w.kind) {
			case "whole":
				return {
					kind: "whole",
					name: w.name,
					mode: w.mode,
					target: ordinaryOf(base, w.relation.name),
					loc: w.loc
				}
			case "rows": {
				const writable = checkedEntryOf(w.writable, base)
				return {
					kind: "rows",
					name: w.name,
					mode: w.mode,
					target: writable.target,
					writable,
					loc: w.loc
				}
			}
		}
	}
	return new Map([...role.writes].map(([name, w]) => [name, checkedWrite(w)] as const))
}

/** How a field PostgreSQL does not generate is written (ir/desc.ts Writing): every writing but `generated`. */
type WrittenWriting = Exclude<Writing, { readonly kind: "generated" }>

/**
 * What a key generation may not read of a field written as `writing` (check/generated.ts keyGeneratedRule): its writing
 * where grizzle or the database writes it, drawn, accumulated, place or the clock's instant; none for one its caller
 * writes, an instant it states as it read it (instant.stored) among them, whose value the caller holds as a key head. A
 * generated field is no field this rule reads (generatedRule refuses a generation reading one).
 */
const unwrittenRead = (writing: WrittenWriting): UnwrittenRead | undefined => {
	switch (writing.kind) {
		case "drawn":
		case "accumulated":
		case "place":
		case "instant":
			return writing.kind
		case "caller":
			return undefined
	}
}

/**
 * The fields of an ordinary relation partitioned once by how they are written: each generated field's expression, and
 * each other field's writing, by name.
 */
interface WritingPartition {
	readonly generated: ReadonlyMap<string, ExprDesc>
	readonly written: ReadonlyMap<string, WrittenWriting>
}

/** The fields `fields` partitioned by their writings (WritingPartition). */
const partitionWritings = (fields: Readonly<Record<string, OwnedField>>): WritingPartition => {
	const generated = new Map<string, ExprDesc>()
	const written = new Map<string, WrittenWriting>()
	for (const f of Object.values(fields)) {
		const w = f.writing
		if (w.kind === "generated") {
			generated.set(f.name, w.expr)
		} else {
			written.set(f.name, w)
		}
	}
	return { generated, written }
}

/** Where a generated field's refusal is: the field of its relation. */
const generatedLoc = (r: OwnedRelation, field: string): SourceLoc =>
	labeledChildLoc(r.loc, field, `generated field ${r.name}.${field}`)

/** The refusal of generated field `field` of `r` for breaking `rule` (check/generated.ts). */
const generatedRefused = (r: OwnedRelation, field: string, rule: GeneratedRule): never =>
	refuseWith({
		_tag: "GeneratedRefused",
		at: generatedLoc(r, field),
		relation: r.name,
		field,
		rule
	})

/**
 * A field's writing as its relation's fields are typed, before a generation's reads resolve to their handles
 * (CheckedSchema #lawFields): a generation by its expression alone.
 */
type PendingWriting = Exclude<FieldWriting, GenerationWriting> | PendingGeneration

/** A generation as its relation's fields are typed: its writing but the reads #lawFields resolves. */
type PendingGeneration = Omit<GenerationWriting, "reads">

/** Whether a pending writing is a generation, whose reads #lawFields resolves to its relation's handles. */
const isPendingGeneration = (w: PendingWriting): w is PendingGeneration =>
	w.kind === "generated" || w.kind === "keyGenerated"

/** How a field its caller writes is written: by its caller, never by PostgreSQL. */
const callerWriting: FieldWriting = Object.freeze({ kind: "caller" })

/** How a drawn field is written: by grizzle, from the nested arrays. */
const drawnWriting: FieldWriting = Object.freeze({ kind: "drawn" })

/** How an instant `instant` declares is written: by the database's clock, as its relation's laws say
 * (analysis/theory/instants.ts). */
const instantWriting: FieldWriting = Object.freeze({ kind: "instant" })

/**
 * What a generated field's expression reads: each field it may read, every field of its row PostgreSQL does not
 * generate, with its type, by name; the closed relations it applies, those of its relation's level or below; and the
 * closed relations declared above that level, which it may not name.
 */
interface GenerationRow {
	readonly written: ReadonlyMap<string, ScalarType>
	readonly closed: ClosedRelations
	readonly above: ReadonlySet<string>
}

/** A stored relation's field typed, at its declared position and its location. */
interface TypedField {
	readonly f: OwnedField
	readonly position: number
	readonly at: SourceLoc
	readonly type: ScalarType
}

/** Fields in canonical order, by name in code units: a heading's order. */
const byFieldName = mapInput(compareStrings, (f: LawField) => f.name)

/**
 * The generated fields of `fields` each with the fields its generation reads, those that determine it (ir/keys.ts
 * GeneratedRead): every generated field but one whose generation reads a field whose equality is no identity (ir/scalar.ts
 * equalityIsIdentity), a float, two of whose equal values may generate two values, in field order: a stored generated
 * column's on its row alone, a key generation's on its relation's primary key's law `primaryLaw`, whose row CHECK holds
 * it to its generation (ir/keys.ts GenerationSource).
 */
const generatedReadsOf = (
	fields: ReadonlyArray<LawField>,
	primaryLaw: LawId
): ReadonlyArray<GeneratedRead> =>
	fields.flatMap((f): ReadonlyArray<GeneratedRead> => {
		const w = f.writing
		if (
			(w.kind !== "generated" && w.kind !== "keyGenerated") ||
			!w.reads.every((read) => equalityIsIdentity(read.type))
		) {
			return []
		}
		const source: GenerationSource =
			w.kind === "generated" ? { kind: "stored" } : { kind: "keyGeneration", law: primaryLaw }
		return [Object.freeze({ field: f.name, reads: w.reads.map((read) => read.name), source })]
	})

/**
 * The handles of a key over the fields `declared` of relation `relation`, in key order, refused when it names a field
 * the relation lacks.
 */
const keyedBy =
	(relation: string, loc: SourceLoc, declared: ReadonlyArray<LawField>) =>
	(key: NonEmptyReadonlyArray<string>): NonEmptyReadonlyArray<LawField> =>
		mapNonEmpty(
			key,
			(k) =>
				declared.find((f) => f.name === k) ??
				refuseAnalysis(loc, { kind: "keyField", relation, field: k })
		)

/** What a leaf reads, as a refusal names it. */
const leafName = (leaf: LeafDesc): LeafName => {
	switch (leaf.kind) {
		case "field":
			return { kind: "field", name: leaf.field }
		case "var":
			return { kind: "var", name: leaf.var }
		case "value":
			return { kind: "value" }
		case "parent":
			return { kind: "parent", name: leaf.column }
	}
}

/** The closed relations of a checked schema as its evaluators read them (CheckedSchema `closedTable`), each its relation's
 * own (check/schema.ts ClosedRelation `host`). */
const closedTableOf = (checked: Pick<CheckedSchema, "closed">): ClosedTable =>
	new Map(Array.from(checked.closed, ([name, c]) => [name, c.host] as const))

/**
 * The schema as the checker reads it (check/schema.ts SchemaReading), with its views analyzed.
 *
 * A query is checked against an owned schema (schema/own.ts) or an owned role: every relation it matches resolves to
 * a typed heading, and every descriptor it carries resolves to a ScalarType. CheckedSchema holds those readings, built
 * once per schema or role and shared by every query checked against it.
 *
 * - Worlds. Reality is an owned schema's own relations. A role's relations are its entries (schema/own.ts OwnedRole): a
 *   whole entry reads as the base relation of its name, a query entry as a world relation whose heading is its
 *   definition's head, checked against the base's CheckedSchema as a derived definition is. A closed relation is no
 *   role's entry: every role reads its base's closed relations, by a match and by C.at and C.row. Types resolve
 *   against the base's rosters and domains either way, so `owned` is the base's Owned for a role.
 *
 * - Headings. A Description's records are unordered: the canonical form sorts object keys, so a SchemaDesc read back
 *   from its text lists its fields in code-unit order whatever order the builder recorded. An ordinary relation's
 *   heading is therefore its fields in that canonical order, so one schema gives one heading however it arrived. A
 *   closed relation's heading is its key fields in key order, then its payload in canonical order, and its rows are its
 *   declared rows as typed literals, held as the set of them by key (ir/desc.ts AdmittedClosedRelation). A roster is
 *   the closed relation whose one field `id` is a closed id of itself, with one row per handle in roster order.
 * - Writings. Each field of an ordinary relation says how it is written (ir/law.ts FieldWriting): by its caller, by
 *   its sequence, drawn by grizzle (a natural), accumulated on the host from a start literal of its type, or generated
 *   by PostgreSQL from its row (check/generated.ts). A generated field's expression is refused, as GeneratedRefused,
 *   when it reads an input beyond its row or a generated field, and when it is typed (in "check" mode, over its row's
 *   written fields and the closed relations of its level or below) to another type than the field declares. Its
 *   writing holds the typed expression, whose column leaves name the row (`rowNode`).
 * - Types. A FieldDesc resolves through the descriptor registry (scalar/registry.ts) with the environment the
 *   registry leaves to the checker: the schema's rosters, the text package's canonical regex metadata (a
 *   proved tautology is the canonical wildcard), and each domain's predicate as the total-fragment
 *   table its DomainLiteral check evaluates. Regex membership of a constant is the text package's
 *   NFA, never RegExp.
 * - Query descriptors. A query may carry descriptors of its own: a Type.cast target, a Type.literal type, a
 *   relation parameter's heading, a context's fields. A domain named there with a descriptor other than the schema's,
 *   or than another descriptor of the same query, reuses one name for two descriptors: DuplicateIdentity. A closedId
 *   over a roster the schema does not declare is MalformedDescription.
 */
export class CheckedSchema<World extends CheckedWorld = CheckedWorld> implements SchemaReading {
	/** The owned schema whose rosters and domains types resolve against: a role's base. */
	readonly owned: Owned
	readonly world: World
	/** The ordinary relations, in name order: a role's are the ones it holds whole. */
	readonly relations: ReadonlyMap<string, RelationInfo>
	/**
	 * The closed relations, rosters among them, in name order: reality's own; a role's, the rosters it holds whole and
	 * every closed relation of its base.
	 */
	readonly closed: ReadonlyMap<string, ClosedRelation>
	/** The closed relations C.at and C.row apply, by name: every closed relation (no roster) the schema reads. */
	readonly closedReads: ClosedRelations
	/** A role's entries over its base, in name order; reality holds none. */
	readonly entries: ReadonlyArray<RoleEntry>
	/** The ordinary and closed relations' handles, in name order: what the theory's laws read. */
	readonly stored: ReadonlyArray<TheoryRelation>
	/**
	 * The containments the schema's statements and definitions state and compose (analysis/theory/unit.ts
	 * containmentFactsOf), decided once for the schema: what a stored relation's admission reads a read by reference's
	 * reach by, and what the theory's region facts hold (analysis/theory/theory.ts).
	 */
	readonly regionContainments: ContainmentFacts
	/**
	 * Each canonical relation of the schema (analysis/derived/canonical.ts) by its form's digest, in admission order,
	 * every one a derived relation's definition is or one of them imports under an empty bind map: a role's are its
	 * base's.
	 */
	readonly canonical: ReadonlyMap<DagDigest, CanonicalRelation>
	/**
	 * Each canonical relation by every name it is read by: each derived relation's whose definition it is, and its own.
	 * Its holding (`holding`) and its definition (`definition`) are each name's, by its canonical relation, so no second
	 * map by name holds them.
	 */
	readonly #canonicalNamed: ReadonlyMap<string, CanonicalRelation>
	/**
	 * The digest of each canonical relation whose table holds its rows as this schema reads it (`serves`,
	 * `storedImport`): reality's, each stored one's, added as its admission stores it; a role's, each stored one's of its
	 * base whose definition reads only relations the role sees every row of (schema/own.ts roleSeesWhole), its table's
	 * rows being then exactly its definition's over the rows the role sees, decided once for the role.
	 */
	readonly #tables: ReadonlySet<DagDigest>
	/**
	 * The relations of the base a transaction of this schema may write, so a statement inside one may read a stored
	 * derived relation's table before its COMMIT's upkeep replaces it (`serves`): a role's, each relation its write list
	 * writes and each a write of those writes in turn (schema/reach.ts writesOf); reality's, every ordinary relation.
	 */
	readonly writable: ReadonlySet<string>
	/**
	 * The canonical relations of each named derived relation's closed imports (schema/walk.ts queryUses closedImports), by its name, in its
	 * definition's order, each its admission admitted beside its own: an import no derived relation may have for its
	 * definition is none (`importOf`), its definition reading it in place. What a level read within the installation
	 * holds of the installation's (RealityReading `within`). A role's are its base's.
	 */
	readonly #imports: ReadonlyMap<string, ReadonlyArray<CanonicalRelation>>
	/** The canonical relation of each served program's closed import reality serves (RealityWorld `served`), by the
	 * import, as its admission admitted it (`admitServed`), `inPlace` for one no derived relation may have for its
	 * definition, which its reader reads in place: what a level read within the installation holds of the
	 * installation's. A role's are its base's. */
	readonly #served: ReadonlyMap<QueryDesc, CanonicalRelation | "inPlace">
	/**
	 * The digest of each query a derived relation's definition or a served program imports under an empty bind map, at any
	 * depth (schema/walk.ts queryUses closedImports), by the import, as its admission formed it: the canonical relation it is, which a reading
	 * of a definition reads by its name where it is stored (`storedImport`). A role's and a level's are their
	 * installation's.
	 */
	readonly #importForms: ReadonlyMap<InferredQuery, DagDigest>
	/** A derived relation's definition as this schema reads it, checked (`definition`), or its check's refusal: reality's
	 * by its canonical relation (`canonicalDefinitions`); a role's over the role's own relations (`roleDefinitions`),
	 * refused where the definition reads a relation the role holds none of, which a read of the relation meets
	 * (`relation`). */
	readonly #definitionOf: (relation: string) => Result.Result<AdmittedQuery, CompileError>
	/**
	 * The derived relation `relation` a read first names, admitted there and held (RealityReading `reached`), none where it
	 * names no derived relation; every other reading holds each relation it reads where it is built, so it admits none.
	 */
	readonly #reached: (relation: string) => BaseRelation | undefined
	/** What this schema's world holds of each stored relation (ir/derived.ts WorldRows, `worldRowsOf`): reality's every
	 * row, a role's the rows of the units its claims bind at its owners' keys (`claimedRows`), computed where a read first
	 * needs them. */
	readonly #world: () => WorldRows
	/**
	 * The digest of every canonical relation the installation stores (analysis/derived/storage.ts): what snapshot.json
	 * records (deploy/snapshot/types.ts CompileFacts `storedForms`), so a compile of one login holds each relation as the
	 * installation does (schema/reach.ts ServedReach `recorded`), each with why it is stored (core/causes.ts StoredFor),
	 * the origin its table is named after and the identifier it is installed under (schema/reach.ts StoredTable).
	 * Reality's every stored one's, added as its admission stores it; a level's and a role's are their installation's.
	 */
	readonly storedForms: ReadonlyMap<DagDigest, StoredTable>
	/**
	 * Every stored derived relation's analysis in creation order's levels, level then name: a role's are its base's. A
	 * live derived relation is read as a relation too (`relation`), its rows its definition's (ir/derived.ts), and a
	 * rule over it reads its definition (analysis/theory/query.ts).
	 */
	readonly derived: ReadonlyArray<DerivedRelationAnalysis>
	/** Every relation held as a base relation, by name: reality's own, or the ones a role holds whole. */
	readonly #held: ReadonlyMap<string, BaseRelation>
	/** A role's query entries, by name. */
	readonly #worlds: ReadonlyMap<string, WorldRelation>
	readonly #rosters = new Map<string, Roster>()
	/**
	 * Each domain the schema declares with a predicate (Owned.domains), by name, with its predicate's table, lowered
	 * once where the schema is checked and kept as it came, a refusal included: every typing of a field, a column or a
	 * parameter of the domain reads it (`#env`). A role's are its base's. A domain only a query or a context declares
	 * is lowered where it is typed.
	 */
	readonly #predicates: ReadonlyMap<string, Result.Result<ExprTable, CompileError>>
	/** The dependencies each relation's declared containments give it, by its name, read once a schema. */
	readonly #determined: ReadonlyMap<string, ReadonlyArray<ContainedDependency>>
	/** The schema's declared containments, collected once for every definition's draws (drawn.ts SchemaContainments). */
	readonly containments: SchemaContainments
	/**
	 * The admitted patterns the schema's compile meets, with the text analysis of each conjunction it types
	 * (text/refinement.ts AnalyzedPatterns): its one table, which its fields' and closed rows' typing, its domains'
	 * predicates, its closed relations' pattern payloads and its generated fields read, and which its theory's and law
	 * model's typing take (analysis/theory/theory.ts typingEnv), so the compile parses, admits, minimizes and analyzes
	 * each distinct pattern and conjunction once. A role's is its base's, whose types it resolves against.
	 */
	readonly patterns: AnalyzedPatterns
	/**
	 * The closed relations as its evaluators read them (ir/rel.ts ClosedTable), by name, each its relation's
	 * own (check/schema.ts ClosedRelation `host`): its heading's names, its key's width and its rows in heading order: the
	 * table a write compiled in process prepares its binding against, a served file's closed relations are drawn from,
	 * and an installation indexes for its host's reads (ir/physical.ts PhysicalNames closedIndex), built once a schema.
	 */
	readonly closedTable = once(() => closedTableOf(this))
	/**
	 * Each schema domain as a query's declarations read it (check/declarations.ts DeclarationTable): its descriptor's
	 * canonical text, which ownership read once (schema/own.ts OwnedDeclaredDomain `text`), and where it is declared, so
	 * a query naming a domain of the schema's name declares it again, an equal descriptor nothing and another
	 * DuplicateIdentity.
	 */
	readonly domainDeclarations = once(
		(): ReadonlyMap<string, Declaration> =>
			new Map(
				Object.values(this.owned.domains).map(
					(d) => [d.name, { text: d.text, loc: d.loc }] as const
				)
			)
	)
	/** Each role's reading over this schema (`roleOver`), read once whatever reads it over this base. */
	readonly #roles = new WeakMap<OwnedRole, Result.Result<CheckedSchema<RoleWorld>, CompileError>>()
	/** Each lower level's reading within this schema (`roleOver`), by its fingerprint, read once whatever role reads it. */
	readonly #levels = new Map<
		SchemaFingerprint,
		Result.Result<CheckedSchema<RealityWorld>, CompileError>
	>()

	/**
	 * Reality holds its stored relations: its rosters and closed relations first, which a generated field's expression
	 * reads, then its ordinary relations, each in name order; then each of its derived relations analyzed in level order
	 * against the relations held so far (a `reached` reading's over the ones it reads, where it is first read,
	 * RealityReading): a definition reads only the levels below its own (schema/own.ts), so each Base it reads finds its
	 * view's keys. A role holds its entries: its whole entries as its base's relations, each query entry
	 * analyzed against its base, and its base's closed relations.
	 */
	constructor(owned: Owned, world: World) {
		this.owned = owned
		this.containments = schemaContainments(owned)
		this.#determined = declaredDependencies(this.containments)
		this.world = world
		this.#world = worldRowsOf(world)
		for (const r of Object.values(owned.relations)) {
			if (r.kind === "closed") {
				this.#rosters.set(r.name, r.roster)
			}
		}
		/** The checked schema whose patterns and predicates this one's types resolve against: a role's base's, a level's
		 * installation's, or its own. */
		const typing: CheckedSchema | undefined =
			world.kind === "role"
				? world.base
				: world.reading.kind === "within"
					? world.reading.installation
					: undefined
		this.patterns = typing === undefined ? new AnalyzedPatterns() : typing.patterns
		this.#predicates = typing === undefined ? this.#declaredPredicates() : typing.#predicates
		const relations = new Map<string, RelationInfo>()
		const closed = new Map<string, ClosedRelation>()
		const held = new Map<string, BaseRelation>()
		const worlds = new Map<string, WorldRelation>()
		this.relations = relations
		this.closed = closed
		this.#held = held
		this.#worlds = worlds
		const byName = mapInput(compareStrings, (named: { readonly name: string }) => named.name)
		const read: CheckedWorld = world
		const stored: Array<TheoryRelation> = []
		this.stored = stored
		/** Holds a base relation: an ordinary relation and a roster held whole are what the theory's laws read. */
		const hold = (info: BaseRelation, theory: boolean): void => {
			held.set(info.name, info)
			if (info.kind === "relation") {
				relations.set(info.name, info)
				stored.push(info)
			} else if (info.kind === "closed") {
				closed.set(info.name, info)
				if (theory) {
					stored.push(info.relation)
				}
			}
		}
		if (read.kind === "role") {
			const base = read.base
			this.canonical = base.canonical
			this.#canonicalNamed = base.#canonicalNamed
			this.#imports = base.#imports
			this.#served = base.#served
			this.#importForms = base.#importForms
			this.regionContainments = base.regionContainments
			this.#definitionOf = roleDefinitions(this)
			this.writable = writesOf(
				base.owned,
				[...read.writes.values()].map((write) => write.target.name)
			)
			/** Whether the role sees every row of a relation (schema/own.ts roleSeesWhole): a stored canonical relation's
			 * table serves the role where it sees so every relation the canonical relation's definition reads, its rows then
			 * a function of rows the role sees, a named one's and an anonymous one's alike, each decided here once. */
			const seesWhole = roleSeesWhole(read.role)
			const tables = new Set<DagDigest>()
			for (const c of base.canonical.values()) {
				if (c.holding.kind === "stored" && c.subject.reads.every(seesWhole)) {
					tables.add(c.digest)
				}
			}
			this.#tables = tables
			this.#reached = noneReached
			this.storedForms = base.storedForms
			this.derived = base.derived
			this.closedReads = base.closedReads
			/** Each stored derived relation the role reads in full (schema/own.ts OwnedRole `wholeDerived`) whose table
			 * serves the role (`tables`), held as a whole entry of its own. */
			const wholeDerived = read.role.wholeDerived.flatMap((relation): ReadonlyArray<OwnedEntry> => {
				const derived = base.owned.relations[relation]
				return derived !== undefined && tables.has(base.canonicalOf(relation).digest)
					? [{ kind: "whole", name: derived.name, relation: derived, loc: derived.loc }]
					: []
			})
			{
				/**
				 * The one session of the checks of the role's query entries (check/session.ts CheckSession) and the one store
				 * of their analyses (logical/annotate.ts SharedAnalyses), under the evidence a view's keys give, as the base's
				 * derived definitions have theirs (below): an import two entries read is checked once for the role, one node
				 * of both, and annotated once, by their analyses here and by the lowerings of the role's world views through
				 * the one store those share (physical/access/world-views.ts roleWorldViews), where a session of each entry's
				 * own made it a node of each and each analysis and each view's lowering annotated it again. They are this
				 * block's, so no closure the schema keeps holds them past the entries.
				 */
				const entrySession = new CheckSession(base.patterns)
				const entryAnalyses = new SharedAnalyses(queryEvidence, entrySession.closedRoots())
				this.entries = [...Object.values(read.role.relations), ...wholeDerived]
					.toSorted(byName)
					.map((e): RoleEntry =>
						e.kind === "whole"
							? {
									kind: "whole",
									entry: e,
									relation: base.#baseRelation(e.relation.name, e.loc)
								}
							: {
									kind: "world",
									name: e.name,
									loc: e.loc,
									entry: e,
									analysis: unwrap(analyzeWorld(base, e, entrySession, entryAnalyses)),
									deltaKeys: deltaReadings(Object.freeze([]))
								}
					)
			}
			const reads: Array<{ readonly info: BaseRelation; readonly whole: boolean }> = []
			for (const e of this.entries) {
				if (e.kind === "whole") {
					reads.push({ info: e.relation, whole: true })
				} else {
					worlds.set(e.name, e)
				}
			}
			for (const c of base.closed.values()) {
				if (!this.#rosters.has(c.name)) {
					reads.push({ info: c, whole: false })
				}
			}
			/** Every other derived relation of the base, the ones whose table does not serve the role (`tables`), its rows
			 * its definition's over the role's relations: by the keys its definition proves, as the base reads it. */
			const throughDefinitions = [...base.#canonicalNamed].flatMap(([name, c]) => {
				const derived = base.owned.relations[name]
				return derived !== undefined && !tables.has(c.digest)
					? [
							{
								info: {
									kind: "derived" as const,
									name,
									loc: derived.loc,
									analysis: { read: c.definition.read },
									deltaKeys: deltaReadings(Object.freeze([]))
								},
								whole: false
							}
						]
					: []
			})
			appendAll(reads, throughDefinitions)
			for (const r of reads.toSorted(mapInput(compareStrings, (x) => x.info.name))) {
				hold(r.info, r.whole)
			}
			return
		}
		this.entries = []
		if (read.reading.kind === "within") {
			const installation = read.reading.installation
			const within = new Set(Object.keys(owned.relations))
			for (const name of within) {
				if (installation.owned.relations[name] === undefined) {
					defect(
						`a level read within its installation reads only relations the installation holds, not ${name}`
					)
				}
			}
			for (const [name, info] of installation.#held) {
				if (within.has(name) && info.kind !== "derived") {
					hold(info, true)
				}
			}
			this.closedReads = closedReadsAmong(
				installation.closedReads,
				[...closed.values()].filter((c) => !this.#rosters.has(c.name))
			)
			/**
			 * The canonical relations the level's own admission admits, in its order (as the analyzed reading below admits
			 * them): each named derived relation of the schema in level and name order, its closed imports' then its own,
			 * then each served program's closed import; each the installation's, whose subject, placement and holding are
			 * the level's own.
			 */
			const named = Object.values(owned.relations)
				.flatMap((o) => (o.kind === "derived" && within.has(o.name) ? [o] : []))
				.toSorted(byLevelThenName)
			const canonical = new Map<DagDigest, CanonicalRelation>()
			const canonicalNamed = new Map<string, CanonicalRelation>()
			const tables = new Set<DagDigest>()
			const derived: Array<DerivedRelationAnalysis> = []
			const imports = new Map<string, ReadonlyArray<CanonicalRelation>>()
			const served = new Map<QueryDesc, CanonicalRelation | "inPlace">()
			const admit = (c: CanonicalRelation): void => {
				if (canonical.has(c.digest)) {
					return
				}
				canonical.set(c.digest, c)
				canonicalNamed.set(c.subject.name, c)
				if (c.holding.kind === "stored") {
					tables.add(c.digest)
					derived.push(c.holding.analysis)
					hold(
						defined(
							installation.#held.get(c.subject.name),
							`the installation's stored canonical relation ${c.subject.name}`
						),
						true
					)
				}
			}
			for (const r of named) {
				const own = defined(
					installation.#imports.get(r.name),
					`the imports of derived relation ${r.name}`
				)
				imports.set(r.name, own)
				own.forEach(admit)
				const relation = defined(
					installation.#canonicalNamed.get(r.name),
					`the canonical relation of derived relation ${r.name}`
				)
				admit(relation)
				canonicalNamed.set(r.name, relation)
				hold(
					defined(installation.#held.get(r.name), `the installation's derived relation ${r.name}`),
					true
				)
			}
			for (const q of servedImports(read.reading)) {
				const relation = defined(
					installation.#served.get(q),
					"a level read within its installation serves only closed imports the installation serves"
				)
				served.set(q, relation)
				if (relation !== "inPlace") {
					admit(relation)
				}
			}
			this.#imports = imports
			this.#served = served
			this.#importForms = installation.#importForms
			this.regionContainments = installation.regionContainments
			this.canonical = canonical
			this.#canonicalNamed = canonicalNamed
			this.#tables = tables
			this.storedForms = installation.storedForms
			this.derived = derived
			this.#definitionOf = canonicalDefinitions(canonicalNamed)
			this.writable = new Set(relations.keys())
			this.#reached = noneReached
			return
		}
		const ownedRelations = Object.values(owned.relations)
		const ownedStored = ownedRelations
			.flatMap((o): ReadonlyArray<OwnedStored> => (o.kind === "derived" ? [] : [o]))
			.toSorted(byName)
		const closedInfos = ownedStored.flatMap((r) =>
			r.kind === "relation" ? [] : [this.#closedInfo(r, this.patterns)]
		)
		const readable = closedInfos.filter((c) => !this.#rosters.has(c.name))
		this.closedReads = closedReads(readable, this.patterns)
		const ordinaryInfos = ownedStored.flatMap((r) =>
			r.kind === "relation" ? [this.#ordinaryInfo(r, readable, this.patterns)] : []
		)
		for (const info of [...closedInfos, ...ordinaryInfos].toSorted(byName)) {
			hold(info, true)
		}
		const derived: Array<DerivedRelationAnalysis> = []
		this.derived = derived
		const canonical = new Map<DagDigest, CanonicalRelation>()
		this.canonical = canonical
		const canonicalNamed = new Map<string, CanonicalRelation>()
		this.#canonicalNamed = canonicalNamed
		const tables = new Set<DagDigest>()
		this.#tables = tables
		const storedForms = new Map<DagDigest, StoredTable>()
		this.storedForms = storedForms
		/** The relations a stored relation's unit-locality reads (storage.ts HoldingInput `known`): the schema's ordinary
		 * and closed ones, and each stored derived relation admitted so far, each one a definition reads before it. */
		const known = new Map<string, TheoryRelation>(stored.map((r) => [r.name, r] as const))
		const members = new Map<string, DeclaredMember>()
		this.regionContainments = containmentFactsOf(
			owned.statements,
			known,
			new Map(
				ownedRelations.flatMap((o) =>
					o.kind === "derived" ? [[o.name, o.desc.query] as const] : []
				)
			)
		)
		/** What admission reads of the units (storage.ts HoldingInput `units`): each relation's declared unit, an ordinary
		 * relation's by the unit statements and a stored derived relation's by its admission so far; whether a unit is
		 * sealed; the containments the schema's statements and definitions state (`regionContainments`), which a read by
		 * reference of a sealed unit's relation stands on; and the keys of sealed units each stored derived relation's
		 * definition, as its admission read it, reaches at its head, read once for the schema where a reader asks. */
		const storedDefinitions = new Map<string, InferredQuery>()
		const reached = new Map<string, ReachedKeys>()
		const units: UnitFacts = {
			reachedAt: (relation) => {
				const definition = storedDefinitions.get(relation)
				return definition === undefined
					? undefined
					: reached.getOrInsertComputed(relation, () => reachedHeadsOf(definition, units, known))
			},
			memberOf: (relation) => owned.unitOf.get(relation) ?? members.get(relation),
			sealed: (unit) => foundedAt(owned, unit),
			containments: this.regionContainments,
			readAs: (query) => live.relationOf(query)
		}
		const imports = new Map<string, ReadonlyArray<CanonicalRelation>>()
		this.#imports = imports
		const served = new Map<QueryDesc, CanonicalRelation | "inPlace">()
		this.#served = served
		const importForms = new Map<InferredQuery, DagDigest>()
		this.#importForms = importForms
		this.#definitionOf = canonicalDefinitions(canonicalNamed)
		this.writable = new Set(relations.keys())
		/** A definition as its unit-locality reads it (storage.ts HoldingInput `definition`): every live derived relation it
		 * names, at any depth, read through its own definition, whose rows its upkeep would read, every stored one by the
		 * name of the canonical relation it is installed as (`installedAs`), a second name of one among them, and every
		 * stored canonical relation it imports by its name (`storedImport`), as its upkeep reads them, each admitted before
		 * its reader. */
		const liveDefinition = (relation: string) => {
			const r = owned.relations[relation]
			return r?.kind === "derived" && canonicalNamed.get(relation)?.holding.kind !== "stored"
				? r.desc.query
				: undefined
		}
		const live = liveReading(
			(relation) => {
				const definition = liveDefinition(relation)
				return definition === undefined
					? { kind: "installed", name: this.installedAs(relation) }
					: { kind: "live", definition }
			},
			(query) => this.storedImport(query)
		)
		const namedDerived = ownedRelations
			.flatMap((o) => (o.kind === "derived" ? [o] : []))
			.toSorted(byLevelThenName)
		{
			/**
			 * The one session of every derived definition's check (check/session.ts CheckSession): a definition reads a
			 * derived relation below it as a relation, and an import its definitions share, a query several of them read, is
			 * checked once for the schema (check/checker.ts #closedImport), where a session of each definition's own checked it
			 * again for each. It, the digests, the analyses and the column types below are this block's, the admission of
			 * the canonical relations, so no closure the schema keeps holds them past it but a `reached` reading's
			 * (`#reached`), whose reads go on admitting relations in them.
			 */
			const session = new CheckSession(this.patterns)
			/** The columns of each definition a delta class reads, each checked once (theory/columns.ts knownColumns) in a
			 * session of its own, this block's as the session above is. */
			const columnType = knownColumns(this)
			/** The canonical forms of the definitions and their closed imports (ir/dag.ts CanonicalDigests), each as its
			 * check stated it (check/complete.ts statedRoot), what names its relation, each closed sub-query digested once
			 * for the schema however many forms read it. */
			const digests = new CanonicalDigests()
			const shapes = nodeShapes(unnarrowed)
			/** The analyses of the canonical relations' definitions (logical/annotate.ts SharedAnalyses), under the evidence a
			 * view's keys give: each closed import of the session annotated once, however many definitions read it. */
			const analyses = new SharedAnalyses(queryEvidence, session.closedRoots())
			/** `query` read as a canonical relation (canonical.ts): the closed import of it every definition of the session reads
			 * (check/index.ts checkClosedImport), checked once for the schema, and its form. */
			const formOf = (query: QueryDesc, label: string): Formed => {
				const imported = unwrap(checkClosedImport(this, label, query, session))
				return {
					imported,
					form: {
						digest: unwrap(digests.of(imported.stated.root)),
						shape: formShape(shapes, imported.checked.dag.root)
					}
				}
			}
			/** Each derived relation's definition and form, read once, where its level's turn or its naming first needs it. */
			const forms = new Map<OwnedDerived, Formed>()
			const formOfNamed = (r: OwnedDerived): Formed =>
				forms.getOrInsertComputed(r, () => formOf(r.desc.query, `derived ${r.name}`))
			/**
			 * What a form's digest fixes of a definition `query` reading `reads`, which the description states: the ordinary
			 * and derived relations it reads, each a Base of it (ir/dag-digest.ts digestedBase) where a closed relation's rows
			 * are values, and its fields (ir/desc.ts definitionFields), its root's heading, in name order. Definitions of one
			 * form share it, and so stand at one derived level, the one above the highest it reads (schema/own.ts).
			 */
			const peersOf = (reads: ReadonlyArray<string>, query: QueryDesc): string =>
				JSON.stringify([
					reads.filter((name) => {
						const kind = owned.relations[name]?.kind
						return kind === "relation" || kind === "derived"
					}),
					definitionFields(query).toSorted(compareStrings)
				])
			/** The derived relations by what their forms share (`peersOf`), each group in level and name order. */
			const peers = Map.groupBy(namedDerived, (r) => peersOf(r.reads, r.desc.query))
			/**
			 * Whether the canonical relation of form `digest` named by `subject` is reached through the derived relations
			 * `named` holds and the closed imports `importsRead` (`readersOf`): where some derived relation whose definition is
			 * the form is one of them, since one table holds them all, or where the form is one of the imports or a closed
			 * import of such a relation's definition. Only the form's own group can be either (`peersOf`), every relation its
			 * peers read admitted before it, so the answer is the same whatever order the relations are admitted in.
			 */
			const formReached = (
				named: (name: string) => boolean,
				importsRead: Iterable<QueryDesc>
			): ((digest: DagDigest, subject: DerivedSubject) => boolean) => {
				const groups = Map.groupBy(
					[
						...importsRead,
						...namedDerived.flatMap((r) =>
							named(r.name) ? [...queryUses(r.desc.query).closedImports] : []
						)
					],
					(q) => peersOf(closedReadsOf(q), q)
				)
				return (digest, subject) => {
					const group = peersOf(subject.reads, subject.query)
					return (
						(peers.get(group) ?? []).some(
							(r) => named(r.name) && formOfNamed(r).form.digest === digest
						) ||
						(groups.get(group) ?? []).some(
							(q) => formOf(q, "a served program's closed import").form.digest === digest
						)
					)
				}
			}
			/**
			 * Who reaches the canonical relation of form `digest` named by `subject` (storage.ts DerivedReaders), none where
			 * no one does, which holds it live: under served programs, `served` where their reads reach it (`formReached`),
			 * else `laws` where the installation's laws reach it (storage.ts lawReached); reached here, serving no program,
			 * `laws` so; under a recorded reach, who the installation stored it for (core/causes.ts StoredFor) and none
			 * where it stored none, so a compile of one login stores exactly what generate stored.
			 */
			const readersOf = ((): ((
				digest: DagDigest,
				subject: DerivedSubject
			) => DerivedReaders | "none") => {
				const laws = lawReached(owned)
				const lawsReach = formReached((name) => laws.has(name), [])
				const reading = read.reading
				switch (reading.kind) {
					case "reached":
						return (digest, subject) => (lawsReach(digest, subject) ? "laws" : "none")
					case "analyzed": {
						const { reach } = reading
						switch (reach.kind) {
							case "recorded":
								return (digest) => reach.stored.get(digest)?.reason.kind ?? "none"
							case "programs": {
								const servedReach = formReached((name) => reach.derived.has(name), reach.imports)
								return (digest, subject) =>
									servedReach(digest, subject)
										? "served"
										: lawsReach(digest, subject)
											? "laws"
											: "none"
							}
						}
					}
				}
			})()
			/** How many of each group's relations are formed (`nameOf`), a prefix of it. */
			const formedPeers = new Map<string, number>()
			/** The first relation of the formed prefix of its group whose definition each canonical form is. */
			const namedForms = new Map<DagDigest, OwnedDerived>()
			/**
			 * The derived relation a canonical form of digest `digest`, a definition `query` reading `reads`, is named by: the
			 * first in level and name order whose definition it is, none where none's is. Only the relations of its group may
			 * be the form (`peersOf`), each formed in order until one is, so the name is the one every admission finds,
			 * whatever order the relations are admitted in: a definition reads the levels below its own alone, so a closed
			 * import's group stands at its reader's level or below, and the level-by-level admission (`analyzed`) formed it.
			 */
			const nameOf = (
				digest: DagDigest,
				reads: ReadonlyArray<string>,
				query: QueryDesc
			): OwnedDerived | undefined => {
				const key = peersOf(reads, query)
				const group = peers.get(key) ?? []
				let formed = formedPeers.get(key) ?? 0
				while (!namedForms.has(digest) && formed < group.length) {
					const r = defined(group[formed], "a relation of its group, within it")
					const at = formOfNamed(r).form.digest
					if (!namedForms.has(at)) {
						namedForms.set(at, r)
					}
					formed += 1
				}
				formedPeers.set(key, formed)
				return namedForms.get(digest)
			}
			/** The stored tables the snapshot records where this compile reads the reach recorded (ServedReach `recorded`), each
			 * with the origin its table was named after over every level; none where the compile decides its own reach. */
			const recordedTables: ReadonlyMap<DagDigest, StoredTable> =
				read.reading.kind === "analyzed" && read.reading.reach.kind === "recorded"
					? read.reading.reach.stored
					: new Map()
			/**
			 * The subject of the canonical relation of form `digest` and definition `query`: the derived relation's whose
			 * definition it is where one's is (`nameOf`), its canonical name otherwise, placed where `at` reads it. Its table
			 * is named after its origin (core/identity.ts StoredOrigin): the one the snapshot records where it records the
			 * form, selected over every level, so a login over a lower base, where a declaration above names the form, names
			 * the table install created; otherwise the derived relation `nameOf` selects, or none.
			 */
			const subjectOf = (digest: DagDigest, query: QueryDesc, at: Placement): DerivedSubject => {
				const reads = closedReadsOf(query)
				const named = nameOf(digest, reads, query)
				const recorded = recordedTables.get(digest)
				const origin: StoredOrigin =
					recorded !== undefined
						? recorded.origin
						: named === undefined
							? { kind: "unnamed" }
							: {
									kind: "declared",
									level: defined(owned.levels[named.desc.level], `the level of ${named.name}`).name,
									relation: named.name
								}
				const table = identity.view(digest, origin)
				if (recorded !== undefined && identifierOf(table) !== recorded.table) {
					return defect(
						`the stored table of form ${digest} named ${identifierOf(table)} where the snapshot records ${recorded.table}`
					)
				}
				return {
					name: named?.name ?? canonicalName(digest),
					loc: named?.loc ?? at.loc,
					table,
					origin,
					level: named?.desc.level ?? at.level,
					reads: named?.reads ?? reads,
					query: named?.desc.query ?? query
				}
			}
			/** The canonical relation of `subject` under its form `digest`, its definition `definition`: its holding decided
			 * once (storage.ts derivedHolding), over the relations decided so far; held by its name where it is stored, a
			 * relation every reading of a definition that imports it reads (`storedImport`), a named relation's again under
			 * its own name, with the keys its statements declare. */
			const admit = (
				{ digest, shape }: Form,
				subject: DerivedSubject,
				definition: DerivedDefinition
			): CanonicalRelation => {
				const reading = live.query(subject.query)
				const readers = readersOf(digest, subject)
				const holding =
					readers === "none"
						? unservedHolding
						: derivedHolding({
								owned,
								subject,
								readers,
								definition: reading,
								known,
								units,
								keys: definition.read.keys.map((k) => k.fields),
								analyze: (unit) => analyzeDerivedRelation(this, subject, definition, unit),
								deltaBound: (admitted) =>
									deltaBoundOf({
										name: subject.name,
										admitted,
										heading: headingOf(subject.name, admitted.definition, subject.loc),
										table:
											owned.relations[subject.name]?.kind === "derived"
												? { kind: "table", relation: subject.name, unit: admitted.stored.fields }
												: { kind: "none" },
										known,
										env: { definition: liveDefinition, columnType, live, loc: subject.loc },
										proofs: () => ({ kind: "none" }),
										loc: subject.loc
									}),
								extended: (fields, vars) => {
									const rows: DerivedSubject = {
										...subject,
										query: withUnitHeads(subject.query, fields, vars)
									}
									return {
										query: rows.query,
										definition: live.query(rows.query),
										analyze: (unit) =>
											Result.flatMap(
												checkClosedImport(
													this,
													`derived ${subject.name} with its unit`,
													rows.query,
													session
												),
												(imported) =>
													Result.flatMap(
														derivedDefinition(this.containments, rows, imported, analyses),
														(extended) => analyzeDerivedRelation(this, rows, extended, unit)
													)
											)
									}
								}
							})
				const relation: CanonicalRelation = Object.freeze({
					digest,
					shape,
					subject,
					definition,
					holding,
					holders: holdersOf(owned, subject.reads)
				})
				canonical.set(digest, relation)
				canonicalNamed.set(subject.name, relation)
				switch (holding.kind) {
					case "stored":
						tables.add(digest)
						storedForms.set(digest, {
							reason: holding.reason,
							origin: subject.origin,
							table: identifierOf(subject.table)
						})
						derived.push(holding.analysis)
						known.set(subject.name, holding.relation)
						storedDefinitions.set(subject.name, reading)
						if (holding.relation.unit.kind === "unit") {
							members.set(subject.name, holding.relation.unit.declared)
						}
						hold(
							{
								kind: "derived",
								name: subject.name,
								loc: subject.loc,
								analysis: { read: storedRead(owned, subject.name, definition.read) },
								deltaKeys: deltaReadings(Object.freeze([]))
							},
							true
						)
						break
					case "live":
						break
				}
				return relation
			}
			/** The canonical relation `formed` is, the closed import of `query` read where `at` reads it, its definition
			 * analyzed (analyze.ts derivedDefinition) and admitted; or the refusal of a definition no derived relation may
			 * have. */
			const admitted = (
				{ imported, form }: Formed,
				query: QueryDesc,
				at: Placement
			): Result.Result<CanonicalRelation, CompileError> => {
				const subject = subjectOf(form.digest, query, at)
				return Result.map(
					derivedDefinition(this.containments, subject, imported, analyses),
					(definition) => admit(form, subject, definition)
				)
			}
			/** The canonical relation `formed` is, the closed import of `query`: the one admitted before it, or its own,
			 * read where `at` places it, admitted (`admitted`); none where no derived relation may have it for its
			 * definition (analyze.ts definitionShape), each definition that imports it reading it in place, as its own
			 * check admitted it. */
			const importOf = (
				formed: Formed,
				query: QueryDesc,
				at: () => Placement
			): CanonicalRelation | undefined => {
				const prior = canonical.get(formed.form.digest)
				if (prior !== undefined) {
					return prior
				}
				const relation = admitted(formed, query, at())
				return relation.ok ? relation.value : undefined
			}
			/**
			 * The derived relation `r` admitted over the relations it reads, each admitted before it (`admitDerived`): its
			 * definition's closed imports' canonical relations, each the one admitted before it or its own, read where `r`
			 * places it; then its own, the one its form was admitted as or its own; held by its name, with the view a Base over
			 * it reads.
			 */
			const admitOwn = (r: OwnedDerived): void => {
				const at: Placement = { loc: r.loc, level: r.desc.level }
				const own: Array<CanonicalRelation> = []
				for (const q of queryUses(r.desc.query).closedImports) {
					const formed = formOf(q, `derived ${r.name}'s import`)
					importForms.set(q, formed.form.digest)
					const relation = importOf(formed, q, () => at)
					if (relation !== undefined) {
						own.push(relation)
					}
				}
				imports.set(r.name, own)
				const formed = formOfNamed(r)
				const relation =
					canonical.get(formed.form.digest) ?? unwrap(admitted(formed, r.desc.query, at))
				canonicalNamed.set(r.name, relation)
				hold(
					{
						kind: "derived",
						name: r.name,
						loc: r.loc,
						analysis: {
							read:
								relation.holding.kind === "stored"
									? storedRead(owned, r.name, relation.definition.read)
									: relation.definition.read
						},
						deltaKeys: deltaReadings(Object.freeze([]))
					},
					true
				)
			}
			/** Each derived relation whose admission began (`admitDerived`): a definition reads only the levels below its own,
			 * so no admission reaches its own relation again. */
			const begun = new Set<OwnedDerived>()
			/** Each derived relation among `reads` admitted, once: the derived relations its definition reads first, each so,
			 * then itself (`admitOwn`), so every relation its holding and its view read is decided before it. */
			const admitDerived = (reads: ReadonlyArray<string>): void => {
				for (const name of reads) {
					const r = owned.relations[name]
					if (r?.kind !== "derived" || begun.has(r)) {
						continue
					}
					begun.add(r)
					admitDerived(r.reads)
					admitOwn(r)
				}
			}
			/**
			 * A closed import of a program reality serves (RealityWorld `served`), admitted after every derived relation it
			 * reads, whose tables its definition may read: a canonical relation as a definition's import is, at the derived level
			 * above the highest it reads (`servedLevel`), none where no derived relation may have it for its definition.
			 */
			const admitServed = (q: QueryDesc): void => {
				admitDerived(closedReadsOf(q))
				const formed = formOf(q, "a served program's closed import")
				importForms.set(q, formed.form.digest)
				served.set(
					q,
					importOf(formed, q, () => ({
						loc: SourceLoc(
							`a served program's closed import ${canonicalName(formed.form.digest)}`,
							[]
						),
						level: servedLevel(owned, q)
					})) ?? "inPlace"
				)
			}
			this.#reached =
				read.reading.kind === "reached"
					? (relation) => {
							admitDerived([relation])
							return held.get(relation)
						}
					: noneReached
			switch (read.reading.kind) {
				case "analyzed": {
					/** The derived relations level by level, each level's in name order: every definition of a level formed in
					 * that order, then each admitted in it. */
					const levels = Map.groupBy(namedDerived, (r) => r.desc.level).values()
					for (const level of levels) {
						for (const r of level) {
							formOfNamed(r)
						}
						admitDerived(level.map((r) => r.name))
					}
					break
				}
				case "reached": {
					/** The derived relations the top level declares, and each its check statements are over, in level and name
					 * order: what the schema's own level states, each refused where the schema is read. */
					const top = owned.levels.length - 1
					const checked = new Set(
						owned.statements.flatMap(({ statement: s, level }) =>
							s.kind === "check" && level === top ? [s.relation] : []
						)
					)
					admitDerived(
						namedDerived.flatMap((r) => (r.level === top || checked.has(r.name) ? [r.name] : []))
					)
					break
				}
			}
			servedImports(read.reading).forEach(admitServed)
		}
	}

	/**
	 * The checker's reading of the owned role `role` over this schema, the reading of the schema its base is a level of
	 * (schema/own.ts isOwnedLevelOf): its own schema's, or an installation's whose lower level it is over
	 * (physical/install/plan.ts planInstallation), once per role whatever reads it over this schema: generate's workload
	 * plan reads its world views' types (program/workload/compile.ts planWorkload), its change compile the role itself
	 * (program/schema.ts roleArtifacts). A role over a lower level is read over that level's reading within this schema
	 * (RealityReading `within`), never over this one: a level reads only the levels below it, so the role holds exactly
	 * its own level's rosters, closed relations and derived relations, as it does read over that level alone, and none of
	 * a level above it. A role over no level of this schema is a defect of its caller, which admitted the role's login
	 * over a level of it (physical/install/compile.ts admittedSettings).
	 */
	roleOver(
		this: CheckedSchema<RealityWorld>,
		role: OwnedRole
	): Result.Result<CheckedSchema<RoleWorld>, CompileError> {
		if (!isOwnedLevelOf(role.base, this.owned)) {
			defect(
				`the role ${role.name} is over ${role.base.name}, no level of ${this.owned.name}, read over its reading`
			)
		}
		if (role.base.levels.length < this.owned.levels.length) {
			return Result.flatMap(this.#levelOf(role.base), (level) => level.roleOver(role))
		}
		const known = this.#roles.get(role)
		if (known !== undefined) {
			return known
		}
		const read = catchRefusal(
			() =>
				new CheckedSchema(role.base, {
					kind: "role",
					role,
					base: this,
					writes: roleWrites(role, this),
					claims: claimsMemberships(role, this)
				})
		)
		this.#roles.set(role, read)
		return read
	}

	/**
	 * The reading of `level`, a lower level of this schema, within this schema (RealityReading `within`), read once: it
	 * serves each closed import this schema serves whose query reads relations of the level alone, as the level's own
	 * reading serves its own programs' imports, and none that reads a level above it.
	 */
	#levelOf(
		this: CheckedSchema<RealityWorld>,
		level: Owned
	): Result.Result<CheckedSchema<RealityWorld>, CompileError> {
		const known = this.#levels.get(level.fingerprint)
		if (known !== undefined) {
			return known
		}
		const imports = new Set(
			[...this.#served.keys()].filter((q) =>
				[...queryUses(q).relations].every((r) => level.relations[r] !== undefined)
			)
		)
		const read = checkedReality(level, { kind: "within", installation: this, imports })
		this.#levels.set(level.fingerprint, read)
		return read
	}

	/**
	 * The definition of the derived relation `relation` as this schema reads it, checked: reality's, checked once when
	 * the schema was built (analyze.ts derivedDefinition), a named relation's and an anonymous canonical relation's alike,
	 * each by its name, since a statement read over the rows a COMMIT leaves reads either's table by that name and a
	 * verdict over the same statement through every definition (`expanded`) reads it back; a role's, over the role's own
	 * relations (`#definitionOf`), whose refusal a read of the relation met where it named it (`relation`). The lowering
	 * reads it where the relation's table does not serve a read (ir/derived.ts servedDag).
	 */
	definition(relation: string): AdmittedQuery {
		return unwrap(this.#definitionOf(relation))
	}

	/** What this schema's world holds of each stored relation (ir/derived.ts WorldRows): what every read of it reads. */
	worldRows(): WorldRows {
		return this.#world()
	}

	/** Every derived relation read through its definition, whatever this schema stores: what a membership reads, and
	 * what a verdict over a query's rows reads them from (ir/derived.ts DerivedRows). */
	expanded(): DerivedRows {
		return {
			serves: () => false,
			definition: (relation) => this.definition(relation),
			forms: noForms,
			world: this.#world()
		}
	}

	/**
	 * How a COMMIT's statements read the schema's derived relations, each stored relation's upkeep and every rule the
	 * judge tests: `rows` of a statement that writes nothing, every stored relation's table that serves read, and no
	 * canonical relation read in place of its form (ir/derived.ts noForms). Their queries hold no stored relation's form:
	 * the theory reads each stored canonical relation a definition imports by its name (`storedImport`), as it reads a
	 * named one, and an upkeep runs after the upkeep of each it reads so (physical/ddl/rules.ts stratumOf), never after
	 * one a node's form would match beside them.
	 */
	committedRows(): DerivedRows {
		return { ...this.rows(noneWritten), forms: noForms }
	}

	/**
	 * How the stored relation `relation`'s definition is read where it is stated whole, by its table's fill, its record,
	 * its re-check's refill and its meaning: as its upkeep reads it (`committedRows`), each stored canonical relation the
	 * definition imports, at any depth (schema/walk.ts queryUses closedImports), read by its table in place of its form, where the theory reads it
	 * by its name (`storedImport`). Each reads its definition as checked (analyze.ts DerivedRelationAnalysis `query`),
	 * whose nodes are its imports' forms (ir/derived.ts storedForms). So each statement is as large as its own
	 * definition, whatever stands beneath it, where one spelling every import in place held the fan to the depth's power
	 * of copies of the relations beneath (qti-pie's forward_branch_rule, a 354 KB fill and a 2.08 MB record). Each such
	 * table is filled before it, its CREATE naming the table (physical/obligations/graph.ts namedEdges), and refilled
	 * before it, in the upkeep order (physical/ddl/recheck.ts). No import of a definition is its own form, and no other
	 * form a node of it may match is read so: nothing orders the relation after that one's table.
	 */
	definitionRows(relation: string): DerivedRows {
		const imported = new Set(
			queryUses(this.canonicalOf(relation).subject.query).closedImports.map((q) =>
				this.#importForms.get(q)
			)
		)
		return {
			...this.rows(noneWritten),
			forms: formsOf([...this.#checkedForms()].filter(([, c]) => imported.has(c.digest)))
		}
	}

	/** The stored canonical relations, gathered once. */
	readonly #stored = once(() =>
		[...this.canonical.values()].filter((c) => c.holding.kind === "stored")
	)

	/** The stored canonical relations as the lowering reads them in place of their forms (ir/derived.ts CanonicalForms),
	 * gathered once. */
	readonly #storedForms = once(() => formsOf([...this.#checkedForms()]))

	/** How a statement of a write that writes the relations `written` reads this schema's derived relations
	 * (ir/derived.ts DerivedRows): `serves`, and `definition` where a table does not. */
	rows(written: ReadonlySet<string>): DerivedRows {
		return {
			serves: (relation) => this.serves(relation, written),
			definition: (relation) => this.definition(relation),
			forms: this.#storedForms(),
			world: this.#world()
		}
	}

	/**
	 * Whether the derived relation `relation`'s table serves a read of it, as this schema reads it, by a statement of a
	 * write that writes the relations `written` (none for a read, a judge or an upkeep, each of which reads every table
	 * its COMMIT's upkeep made current): where its table holds its rows (reality a stored one's, a role a stored one's it
	 * reads in full) and its definition reads none of `written`, at any depth. The write's own COMMIT replaces that
	 * relation's stored rows at the units it writes (the judge's phase A), so no statement of the write would read its
	 * table current, where its definition reads what the write's earlier statements wrote, as it did before the
	 * installation stored it (analysis/derived/storage.ts). Every other derived relation's rows are its definition's
	 * (ir/derived.ts servedDag).
	 */
	serves(relation: string, written: ReadonlySet<string>): boolean {
		const c = this.#canonicalNamed.get(relation)
		return (
			c !== undefined &&
			this.#tables.has(c.digest) &&
			!c.holders.some((holder) => written.has(holder))
		)
	}

	/** The canonical relation `relation` names (analysis/derived/canonical.ts): a derived relation's, or an anonymous
	 * one's by its canonical name. */
	canonicalOf(relation: string): CanonicalRelation {
		return defined(this.#canonicalNamed.get(relation), `the canonical relation of ${relation}`)
	}

	/** The canonical relation `relation` names, none where it names none: an ordinary, closed or unknown relation. */
	canonicalNamed(relation: string): CanonicalRelation | undefined {
		return this.#canonicalNamed.get(relation)
	}

	/** How the derived relation `relation` is held (analysis/derived/storage.ts DerivedHolding), by its canonical
	 * relation: stored or live; none where it names no canonical relation. A role's are its base's. */
	holding(relation: string): DerivedHolding | undefined {
		return this.#canonicalNamed.get(relation)?.holding
	}

	/**
	 * How each derived relation is held, by every name it is read by (`#canonicalNamed`), in admission order: each
	 * named derived relation's, and each anonymous canonical relation's by its canonical name. A role's are its base's.
	 *
	 * @yields each name with its canonical relation's holding, in admission order
	 */
	*holdings(): Generator<readonly [string, DerivedHolding]> {
		for (const [name, c] of this.#canonicalNamed) {
			yield [name, c.holding]
		}
	}

	/**
	 * The relation `relation` is installed as: a derived relation's canonical relation, by its subject's name, which
	 * every derived relation of its definition names (analysis/derived/canonical.ts), an alias's among them; any other
	 * relation itself. A canonical relation's stored table, its key and its indexes are planned and named once, by it,
	 * and every alias reads them: no object of the installation is planned, named or found by an alias's own name.
	 */
	installedAs(relation: string): string {
		return this.#canonicalNamed.get(relation)?.subject.name ?? relation
	}

	/**
	 * The name of the stored canonical relation the query `query` imported under an empty bind map is (`#importForms`),
	 * where its table serves this schema's reads (`#tables`): what every reading of a definition reads it by, as it reads a
	 * stored derived relation by its name (analysis/theory/query.ts LiveReading `stored`), so no statement spells a
	 * stored relation's definition in place. None for a live one, or an import no admission formed.
	 */
	storedImport(query: InferredQuery): string | undefined {
		const digest = this.#importForms.get(query)
		const c = digest === undefined ? undefined : this.canonical.get(digest)
		return c !== undefined && this.#tables.has(c.digest) ? c.subject.name : undefined
	}

	/** The stored canonical relation whose definition as checked has the form `checked` (`#checkedForms`), a
	 * definition's or an import's, a served program's among them; none for a form no stored relation has. */
	formOf(checked: DagDigest): CanonicalRelation | undefined {
		return this.#checkedForms().get(checked)
	}

	/**
	 * Each stored canonical relation by the form of its definition as checked (ir/dag.ts CanonicalDigests),
	 * its merges settled: what the lowering finds it by in a served statement's DAG, which exists only as checked
	 * (ir/derived.ts storedForms, analysis/derived/served.ts), within the one compile and never a name, which reads its
	 * merges as stated (CanonicalRelation `digest`). Digested once, where a read first needs it, every stored relation
	 * by one digest's walk.
	 */
	readonly #checkedForms = once(() => {
		const digests = new CanonicalDigests()
		return new Map(
			this.#stored().map((c) => [unwrap(digests.of(c.definition.checked.dag.root)), c] as const)
		)
	})

	/** A relation of this schema a role over it holds whole, with its handles: the role reads the base's own. */
	#baseRelation(name: string, loc: SourceLoc): BaseRelation {
		return this.#held.get(name) ?? refuseAnalysis(loc, { kind: "baseEntry", name })
	}

	/** The checked schema a derived or world definition is checked against: reality's own, or a role's base. */
	definitions(): CheckedSchema {
		const read: CheckedWorld = this.world
		return read.kind === "role" ? read.base : this
	}

	/** A stored relation's fields typed, in declared order (TypedField), so the first refusal is of the first it refuses. */
	#typedFields(r: OwnedStored, patterns: PatternAutomata): ReadonlyArray<TypedField> {
		return Object.values(r.fields).map((f, position) => {
			const at = childLoc(r.loc, "fields", f.name)
			return { f, position, at, type: this.#typeOf(f.desc, at, patterns) }
		})
	}

	/**
	 * A stored relation's typed fields `typed` as LawFields, in declared order: each written as `writing` says, called in
	 * field-name order (code units), so the first refusal it makes is of the least field it refuses. A generation's reads
	 * resolve to the handles of the fields no generation writes, which are built first (law.ts GenerationWriting
	 * `reads`): the generated-field rule holds every read to one of them (#generated's leaf).
	 */
	#lawFields(
		r: OwnedStored,
		typed: ReadonlyArray<TypedField>,
		writing: (field: OwnedField, type: ScalarType, loc: SourceLoc) => PendingWriting
	): NonEmptyReadonlyArray<LawField> {
		const written = typed
			.toSorted(mapInput(compareStrings, (t) => t.f.name))
			.map(({ f, position, at, type }) => ({ f, position, type, writing: writing(f, type, at) }))
		const lawField = (w: (typeof written)[number], fieldWriting: FieldWriting): LawField => ({
			name: declaredFieldName(w.f.name),
			type: w.type,
			desc: w.f.desc,
			column: w.f.column,
			position: w.position,
			writing: fieldWriting
		})
		const plain = written.flatMap((w) =>
			isPendingGeneration(w.writing) ? [] : [lawField(w, w.writing)]
		)
		const byName = new Map<string, LawField>(plain.map((f) => [f.name, f]))
		const generated = written.flatMap((w) =>
			isPendingGeneration(w.writing)
				? [
						lawField(w, {
							...w.writing,
							reads: fieldReads([w.writing.expr]).map((read) =>
								defined(
									byName.get(read),
									`the written field ${read} ${r.name}.${w.f.name}'s generation reads`
								)
							)
						})
					]
				: []
		)
		const fields = [...plain, ...generated].toSorted((a, b) => a.position - b.position)
		if (!isNonEmpty(fields)) {
			return refuseAnalysis(r.loc, { kind: "fieldless" })
		}
		return fields
	}

	/**
	 * An ordinary relation's RelationInfo: its fields typed and written (#writing), and its declared keys resolved to
	 * their handles.
	 *
	 * Every generated field is checked against the generated-field rule first, in field-name order (code units), and
	 * only then is any field typed: so the refusal of a relation whose generated fields read one another names the least
	 * generated field that reads one and the least one it reads, whatever their types.
	 */
	#ordinaryInfo(
		r: OwnedOrdinary,
		readable: ReadonlyArray<ClosedRelation>,
		patterns: PatternAutomata
	): RelationInfo {
		const name = StoredRelationName(r.name)
		const loc = r.loc
		const { generated, written } = partitionWritings(r.fields)
		const isGenerated = (f: string): boolean => generated.has(f)
		const keyed = new Set<string>(r.desc.primaryKey)
		/** Each field of r a key generation may not read, by name, with its writing (unwrittenRead); a read of any other
		 * name is no field this rule judges. */
		const unwritten = new Map<string, UnwrittenRead>()
		for (const [f, w] of written) {
			const read = unwrittenRead(w)
			if (read !== undefined) {
				unwritten.set(f, read)
			}
		}
		for (const [f, expr] of [...generated].toSorted(mapInput(compareStrings, ([x]) => x))) {
			const broken =
				generatedRule(expr, isGenerated) ??
				(keyed.has(f) ? keyGeneratedRule(expr, (read) => unwritten.get(read)) : undefined)
			if (broken !== undefined) {
				generatedRefused(r, f, broken)
			}
		}
		const typed = this.#typedFields(r, patterns)
		/** What the relation's generated fields read, gathered where the first of them is written. */
		const row = once((): GenerationRow => {
			const below = readable.filter((c) =>
				levelWithin(this.owned.levels, c.relation.level, r.level)
			)
			return {
				written: new Map(
					typed.flatMap((t) => (isGenerated(t.f.name) ? [] : [[t.f.name, t.type] as const]))
				),
				closed: closedReadsAmong(this.closedReads, below),
				above: new Set(
					readable.flatMap((c) =>
						levelWithin(this.owned.levels, c.relation.level, r.level) ? [] : [c.name]
					)
				)
			}
		})
		const declared = this.#lawFields(r, typed, (f, type, at) =>
			this.#writing(r, f, type, at, row, patterns)
		)
		const keyedFields = keyedBy(name, loc, declared)
		/**
		 * The declared keys' handles and shapes (ir/law.ts KeyShape), each named by its constraint. A key of two range
		 * fields ownership refused (Owned `unrepresentable`, KeyFault `ranges`), and its first stands as its range, so the
		 * compile goes on to meet every other unrepresentable key.
		 */
		const heading = sortNonEmpty(declared, byFieldName)
		const [primary, ...candidates] = r.keys
		const keys = candidates.map((k) => k.fields)
		const primaryKey = { ...primaryShapeOf(keyedFields(primary.fields)), named: primary.named }
		const primaryLaw = identifierOf(
			identity.law(keyLawStatement(keyLawShape(primaryKey), name, fieldNames(primaryKey.fields)))
		)
		return {
			kind: "relation",
			name,
			ident: r.ident,
			fields: declared,
			heading,
			primary: primaryKey,
			candidates: candidates.map((k) => ({ ...keyShapeOf(keyedFields(k.fields)), named: k.named })),
			mutable: r.mutable,
			digests: textDigestsOf(name, loc, declared),
			inserts: r.inserts,
			generated: generatedReadsOf(declared, primaryLaw),
			unit: this.owned.unitOf.get(name)?.fields ?? [],
			determined: this.#determined.get(name) ?? [],
			deltaKeys: deltaReadings(Object.freeze([primary.fields, ...keys])),
			level: r.level,
			loc
		}
	}

	/**
	 * How an ordinary relation's field of type `type` is written (desc.ts Writing, resolved as law.ts FieldWriting): by
	 * its caller; drawn by grizzle, a natural or a value of a domain over an integer (a family's index or count, a
	 * tree's start or end); accumulated, filled on the host from its start, a literal of its type, at its axis's base, over no
	 * range or vector, which no fold combines and no copy carries; or generated by PostgreSQL (#generated). Which
	 * statement names a drawn or an accumulated field is the theory's to resolve (analysis/theory).
	 */
	#writing(
		r: OwnedOrdinary,
		f: OwnedField,
		type: ScalarType,
		at: SourceLoc,
		row: () => GenerationRow,
		patterns: PatternAutomata
	): PendingWriting {
		const w = f.writing
		if (searchedOnly(type) && w.kind !== "generated") {
			return refuseAnalysisGap(at, {
				kind: "searchWriting",
				relation: r.name,
				field: f.name,
				type: typeLabel(type),
				writing: w.kind
			})
		}
		switch (w.kind) {
			case "caller":
				return callerWriting
			case "instant":
				return instantWriting
			case "drawn":
				return drawnWriting
			case "place":
				return Object.freeze({ kind: "place", order: w.order })
			case "accumulated":
				if (storedOnly(type)) {
					return refuseAnalysisGap(at, {
						kind: "storedAccumulated",
						relation: r.name,
						field: f.name,
						type: typeLabel(type)
					})
				}
				return {
					kind: "accumulated",
					start: this.literal(w.start, type, childLoc(at, "writing", "start"), patterns, "stored")
				}
			case "generated":
				return this.#generated(r, f.name, w.expr, type, row(), patterns)
		}
	}

	/**
	 * A generated field's writing: its expression, which keeps the generated-field rule (#ordinaryInfo checked it), typed
	 * in "check" mode over its row, each field a column of `rowNode` of its written type, and the closed relations it may
	 * apply, and held at its declared type. A Type.base emits no node of its own, so where the node still carries the
	 * domain the term drops, the expression casts it, as a query's head does. A node that computes the type its column
	 * enters a value at (ir/scalar.ts enteredType), the plain text of a refined text a computation's type states, is
	 * stored as it is computed: the column's domain judges it, and the term's refinement, a translation's image, a
	 * collapse's or a concatenation's byte bound, names no domain of its own.
	 */
	#generated(
		r: OwnedOrdinary,
		field: string,
		expr: ExprDesc,
		declared: ScalarType,
		row: GenerationRow,
		patterns: PatternAutomata
	): PendingWriting {
		const loc = generatedLoc(r, field)
		if (storedOnly(declared)) {
			return refuseAnalysisGap(loc, {
				kind: "storedGenerated",
				relation: r.name,
				field,
				type: typeLabel(declared)
			})
		}
		const above = closedReadNames(expr).find((c) => row.above.has(c))
		if (above !== undefined) {
			return refuseAnalysis(loc, { kind: "closedAbove", above })
		}
		const declarations = new DeclarationTable(this.domainDeclarations())
		const lowered = (desc: ExprDesc) => {
			const emit = exprEmitter(`generated ${r.name}.${field}`)
			const term = unwrap(
				lowerTerm(desc, {
					mode: "check",
					loc,
					emit,
					leaf: (d, l) => {
						const type = d.kind === "field" ? row.written.get(d.field) : undefined
						if (d.kind !== "field" || type === undefined) {
							return Result.err(
								malformedBy(l, {
									kind: "analysis",
									fault: { kind: "writtenLeaf", relation: r.name, leaf: leafName(d) }
								})
							)
						}
						return Result.ok(storedColumn(rowNode, statedFieldName(d.field), type))
					},
					params: noParams,
					fieldType: (d, l) =>
						catchRefusal(() => this.queryFieldType(d, l, declarations, patterns)),
					closed: row.closed,
					patterns
				})
			)
			return { desc, emit, term }
		}
		const whole = lowered(expr)
		const mismatch = generatedTypeRule(declared, whole.term.nominal, patterns)
		if (mismatch !== undefined) {
			return generatedRefused(r, field, mismatch)
		}
		/** A cast into the field's own type, proved where it stands, is the column's own: the column admits its operand into
		 * its type as the cast does, so the field is written as its operand is, of one SQL and one record, whichever of the
		 * two its source spells. */
		const operand =
			expr.kind === "cast" &&
			sameScalarType(this.queryFieldType(expr.to, loc, declarations, patterns), declared)
				? lowered(expr.arg)
				: undefined
		const { desc, emit, term } =
			operand !== undefined &&
			generatedTypeRule(declared, operand.term.nominal, patterns) === undefined
				? operand
				: whole
		const stable = generatedVolatilityRule(term.expr.volatility)
		if (stable !== undefined) {
			return generatedRefused(r, field, stable)
		}
		const notNfc = generatedNfcRule(declared, term.expr, patterns, row.closed)
		if (notNfc !== undefined) {
			return generatedRefused(r, field, notNfc)
		}
		return {
			kind: r.desc.primaryKey.includes(field) ? "keyGenerated" : "generated",
			desc,
			/** The term as it stands where the field's type subsumes the term's (ir/scalar.ts subsumes; ir/expr.ts
			 * builtExpr refuses the up-cast) or the term is of the field's entered type, cast into the field's type
			 * otherwise. */
			expr:
				subsumes(term.nominal, term.expr.type) ||
				sameScalarType(term.expr.type, enteredType(term.nominal))
					? term.expr
					: emit({
							kind: "cast",
							form: "defined",
							cast: binaryCoercion,
							args: [term.expr],
							type: term.nominal,
							nonNull: "strict",
							volatility: "immutable"
						})
		}
	}

	/**
	 * A roster's or a closed relation's reading. A roster is the closed relation whose one field `id` is a closed id of
	 * itself, keyed by it, one row per handle in roster order. A closed relation's key is its declared key in key order,
	 * its rows its declared rows in the order of their set (ir/desc.ts AdmittedClosedRelation), each value a literal of
	 * its field's type, its base proved where the relation was admitted and its refinements judged here (#cells).
	 * Its heading is its key fields, then its payload in canonical order; its theory rows list the same literals in
	 * declared field order.
	 */
	#closedInfo(r: Exclude<OwnedStored, OwnedOrdinary>, patterns: PatternAutomata): ClosedRelation {
		const name = r.name
		const loc = r.loc
		const declared = this.#lawFields(r, this.#typedFields(r, patterns), () => callerWriting)
		const keyed = keyedBy(name, loc, declared)
		const desc = r.desc
		const primaryFields = desc.kind === "closed" ? keyed(["id"]) : keyed(desc.key)
		const payload = declared.filter((f) => !primaryFields.includes(f)).toSorted(byFieldName)
		const heading: NonEmptyReadonlyArray<LawField> = [...primaryFields, ...payload]
		const literals: ReadonlyArray<Readonly<Record<string, LiteralDesc>>> =
			desc.kind === "closed" ? desc.handles.map((handle) => ({ id: handle })) : desc.rows
		const readers = declared.map((f) => ({
			field: f.name,
			read: this.#cells(f.type, patterns, (row) => childLoc(loc, "rows", row, f.name))
		}))
		const rows = literals.map((row, i) =>
			readers.map(({ field, read }) =>
				read(defined(row[field], "an admitted closed row holds a value of each of its fields"), i)
			)
		)
		const relation: ClosedTheoryRelation = {
			kind: "closed",
			name,
			fields: declared,
			heading,
			primary: primaryShapeOf(primaryFields),
			candidates: [],
			digests: noDigests,
			level: r.level,
			loc,
			rows,
			values: declared.map((f) => closedValues(rows, f.position)),
			slots:
				desc.kind === "closed"
					? []
					: desc.slots.map((slot) => this.#slot(slot, primaryFields, loc, patterns))
		}
		const columns = headingColumns(heading)
		const headingRows = rows.map((row) => heading.map((f) => closedCell(row, f.position)))
		return {
			kind: "closed",
			relation,
			name,
			heading: columns,
			rows: headingRows,
			host: indexedClosed(
				Object.freeze({
					heading: columns.map((h) => ({ name: h.name })),
					key: primaryFields.length,
					rows: headingRows
				})
			),
			loc,
			desc
		}
	}

	/**
	 * A closed relation's slot, fin(O, n), with each owner O holds a row for and its count: O's key pairs with the
	 * relation's first key fields (schema/own.ts), so each owner's key values are literals of those fields' types, and its
	 * count is O's natural n.
	 */
	#slot(
		slot: KeySlotDesc,
		key: NonEmptyReadonlyArray<LawField>,
		loc: SourceLoc,
		patterns: PatternAutomata
	): ClosedSlot {
		const declared = this.owned.relations[slot.fin.owner]
		if (declared?.kind !== "closedRelation") {
			return refuseAnalysis(loc, { kind: "closedSlots", owner: slot.fin.owner })
		}
		const owner = declared.desc
		const fields = mapNonEmpty(owner.key, (field, i) => ({
			field,
			own: defined(key[i], "an owner's key pairs with the relation's first key fields")
		}))
		const countField = defined(
			declared.fields[slot.fin.count],
			"a slot's count is a field of its owner"
		)
		const countType = this.#typeOf(
			countField.desc,
			childLoc(declared.loc, "fields", slot.fin.count),
			patterns
		)
		const at = (row: number): SourceLoc => childLoc(owner.loc, "rows", row, slot.fin.count)
		const countCell = this.#cells(countType, patterns, at)
		const ownerCells = mapNonEmpty(fields, (f) => ({
			field: f.field,
			read: this.#cells(f.own.type, patterns, (row) => childLoc(owner.loc, "rows", row, f.field))
		}))
		return {
			field: statedFieldName(slot.field),
			fin: { relation: owner.name, count: declaredFieldName(countField.name) },
			owner: mapNonEmpty(fields, (f) => f.own.name),
			counts: owner.rows.map((row, i) => {
				const count = countCell(defined(row[slot.fin.count], "a row's count"), i)
				return {
					owner: mapNonEmpty(ownerCells, (c) =>
						c.read(defined(row[c.field], "a row's key value"), i)
					),
					count:
						count.kind === "int" ? count.value : refuseAnalysis(at(i), { kind: "naturalCount" }),
					loc: at(i)
				}
			})
		}
	}

	/**
	 * A relation of the schema or role by name. A role reads only its own relations: one of its base it does not hold
	 * is outside the role (OutsideRole), as a write outside its write list is. A derived relation is read through its
	 * definition as this schema reads it (`definition`), so a read of one meets its definition's refusal: a role's,
	 * reading a relation the role holds none of, is refused here, within the check, never where the lowering reads it.
	 */
	relation(name: string, loc: SourceLoc): SchemaRelation {
		const r = this.#held.get(name) ?? this.#worlds.get(name) ?? this.#reached(name)
		if (r !== undefined) {
			if (r.kind === "derived") {
				unwrap(this.#definitionOf(name))
			}
			return r
		}
		const world: CheckedWorld = this.world
		if (world.kind === "role" && world.base.#held.has(name)) {
			return refuseWith({
				_tag: "OutsideRole",
				at: loc,
				role: world.role.name,
				access: { kind: "read", relation: name, base: world.base.owned.name }
			})
		}
		return refuseWith({
			_tag: "Refused",
			at: loc,
			refusal: "the relation is not in this query's schema"
		})
	}

	/**
	 * The descriptor registry's reading of the schema: a declared domain's predicate is the table `declared` holds, any
	 * other domain's lowered here, typed by `patterns`.
	 */
	#env(
		patterns: PatternAutomata,
		declared: ReadonlyMap<string, Result.Result<ExprTable, CompileError>>
	): SchemaEnv {
		return schemaEnvOf((name) => this.#rosters.get(name), patterns, declared)
	}

	/**
	 * Each declared domain's predicate table (`#predicates`), lowered over its base as a field of the domain types
	 * it; a domain whose base does not type is refused there, where every field of it is, and holds none.
	 */
	#declaredPredicates(): ReadonlyMap<string, Result.Result<ExprTable, CompileError>> {
		const env = this.#env(this.patterns, new Map())
		const out = new Map<string, Result.Result<ExprTable, CompileError>>()
		for (const c of Object.values(this.owned.domains)) {
			const predicate = c.desc.predicate
			if (predicate === undefined) {
				continue
			}
			const base = scalarTypeOf(c.desc.base, env, c.loc)
			if (base.ok) {
				out.set(c.name, env.domainPredicate(predicate, base.value, c.name, c.desc.facts))
			}
		}
		return out
	}

	/** The ScalarType of a descriptor, by the admitted patterns of the caller's compile. */
	#typeOf(desc: FieldDesc, loc: SourceLoc, patterns: PatternAutomata): ScalarType {
		return unwrap(scalarTypeOf(desc, this.#env(patterns, this.#predicates), loc))
	}

	/** The ScalarType of a schema descriptor, typed by the schema's own table (`patterns`). */
	fieldType(desc: FieldDesc, loc: SourceLoc): ScalarType {
		return this.#typeOf(desc, loc, this.patterns)
	}

	/**
	 * A literal of a declared value: the typed IR literal, checked against the type's domain and regex
	 * (DomainLiteral).
	 *
	 * Construction checks the literal's host kind and gives it its value as it meets the type (`meeting`,
	 * scalar/compute/literal.ts LiteralMeeting): a stored one the value its field stores, a compared one its value as
	 * written. A JavaScript number for a bigint or numeric type, a non-integer or out-of-range integer, a numeric(p, s)
	 * overflow, or a compared decimal of more digits than numeric(p, s) holds is a malformed literal whatever domain the
	 * type carries (MalformedDescription). Only a well-formed literal that the domain's predicate or the regex
	 * refinement refuses is DomainLiteral, judged by `patterns`, the admitted patterns of the caller's compile.
	 */
	literal(
		value: LiteralDesc,
		type: ScalarType,
		loc: SourceLoc,
		patterns: PatternAutomata,
		meeting: LiteralMeeting
	): TypedLiteral {
		if (isInstantType(type)) {
			return refuseWith({
				_tag: "MalformedDescription",
				at: loc,
				what: { kind: "term", fault: { kind: "instantInput", what: "literal" } }
			})
		}
		const admitted = admitLiteral(value, type, { kind: "refinements", patterns }, meeting)
		if (!admitted.ok) {
			return refuseWith(literalRefusalReason(admitted.error, loc))
		}
		return admitted.value
	}

	/**
	 * The reader of a closed relation's or a roster's cells of type `type`, each admitted (ir/desc.ts
	 * AdmittedClosedRelation, a roster's rows its own handles): converted at the type and never held to its base again
	 * (scalar/compute/literal.ts admittedLiteral). Only the type's refinements, a domain's predicate and a pattern,
	 * which only a schema reads, are judged here (DomainLiteral), so a type without one judges no cell, and a refused
	 * cell is placed at `at` of its row, which no admitted cell spells.
	 */
	#cells(
		type: ScalarType,
		patterns: PatternAutomata,
		at: (row: number) => SourceLoc
	): (value: LiteralDesc, row: number) => TypedLiteral {
		if (!isRefined(type)) {
			return (value) => admittedLiteral(value, type)
		}
		return (value, row) => {
			const judged = refined(admittedLiteral(value, type), type, patterns)
			return judged.ok ? judged.value : refuseWith(literalRefusalReason(judged.error, at(row)))
		}
	}

	/** The literal `literal` gives a value of `type` as it meets it, none for one it refuses (check/schema.ts
	 * SchemaReading `admitted`). */
	admitted(
		value: LiteralDesc,
		type: ScalarType,
		patterns: PatternAutomata,
		meeting: LiteralMeeting
	): TypedLiteral | undefined {
		const admitted = admitLiteral(value, type, { kind: "refinements", patterns }, meeting)
		return admitted.ok ? admitted.value : undefined
	}

	/**
	 * A descriptor a query carries. Its closedIds name the schema's rosters, a domain it names is the schema's
	 * domain of that name, or one the same query declares once (`declarations`, check/declarations.ts), with one
	 * descriptor, and a variant it names is one a level of the schema lists (#listedVariant), whose arms it carries
	 * none of; typed by `patterns`, the admitted patterns of the caller's compile.
	 */
	queryFieldType(
		desc: FieldDesc,
		loc: SourceLoc,
		declarations: DeclarationTable,
		patterns: PatternAutomata
	): ScalarType {
		const carried = (d: FieldDesc): void => {
			if (isInstantDesc(d)) {
				refuseWith({
					_tag: "MalformedDescription",
					at: loc,
					what: { kind: "term", fault: { kind: "instantInput", what: "value a query carries" } }
				})
			}
			if (d.kind === "variant") {
				this.#listedVariant(d, loc)
			}
			if (d.kind === "range") {
				carried(d.endpoint)
			}
			if (d.kind !== "domain") {
				return
			}
			const text = descText(d)
			if (!text.ok) {
				return refuseAnalysis(loc, { kind: "domainText", domain: d.name })
			}
			declarations.declare("domain", d.name, { text: text.value, loc })
			carried(d.base)
		}
		carried(desc)
		return this.#typeOf(desc, loc, patterns)
	}

	/**
	 * The variant `d` a query names, where a level of the schema lists it with this descriptor (schema/own.ts
	 * OwnedVariant): the installation holds the variant's composite and domain (physical/ddl/variants.ts addVariants),
	 * so a query's value of it, a head's made value among them, is one every statement may name. Its arms are the
	 * schema's, owned where the level lists it, so a query carries none of their fields: an arm of a stored instant is
	 * a value the query reads, never one it states.
	 */
	#listedVariant(d: VariantFieldDesc, loc: SourceLoc): void {
		const listed = this.owned.variants[d.name]
		if (listed === undefined) {
			return refuseAnalysis(loc, { kind: "unlistedVariant", variant: d.name })
		}
		if (!sameContent(listed.desc, d)) {
			refuseWith({
				_tag: "DuplicateIdentity",
				at: loc,
				duplicate: { kind: "variant", name: d.name, earlier: listed.loc }
			})
		}
	}
}

/** A reading that holds each relation it reads where it is built, so a read admits none (CheckedSchema `#reached`). */
const noneReached = (): undefined => undefined

/**
 * What the world `world` holds of each stored relation (CheckedSchema `worldRows`): reality's every row; a role's the
 * rows its claims bind (`claimedRows`), computed where a read first needs them. Made here, outside the schema's
 * constructor, so the closure the schema keeps holds none of the constructor's scope.
 */
const worldRowsOf = (world: CheckedWorld): (() => WorldRows) => {
	switch (world.kind) {
		case "reality":
			return () => realityRows
		case "role": {
			const { role, base } = world
			return once(() => claimedRows(role, base))
		}
	}
}

/** Reality's definition of each derived relation (CheckedSchema `definition`), by every name it is read by (`named`):
 * its canonical relation's, checked once where its admission analyzed it. Made outside the schema's constructor, so the
 * closure the schema keeps holds only `named`. */
const canonicalDefinitions =
	(named: ReadonlyMap<string, CanonicalRelation>) =>
	(relation: string): Result.Result<AdmittedQuery, CompileError> =>
		Result.ok(
			defined(named.get(relation), `the definition of the derived relation ${relation}`).definition
				.checked
		)

/**
 * A role's definition of each derived relation (CheckedSchema `definition`), over the role's own relations, each by
 * its name, checked where a read of the role first names the relation (`relation`), in one session for the role, so an
 * import they share is checked once: a definition reading a relation the role holds none of is refused there, as a read
 * of that relation is (OutsideRole). Each check's answer is kept, its refusal too. Made outside the schema's
 * constructor, so the closure the schema keeps holds only its answers, its session and the schema.
 */
const roleDefinitions = (
	schema: CheckedSchema
): ((relation: string) => Result.Result<AdmittedQuery, CompileError>) => {
	const checked = new Map<string, Result.Result<AdmittedQuery, CompileError>>()
	const session = new CheckSession(schema.patterns)
	return (relation) =>
		checked.getOrInsertComputed(relation, () => {
			const r = schema.owned.relations[relation]
			return r?.kind === "derived"
				? Result.map(
						shapedDefinition(schema, `derived ${relation}`, r.desc.query, r.loc, session),
						(shaped) => shaped.checked
					)
				: Result.err(
						malformedBy(SourceLoc(`derived ${relation}`, []), {
							kind: "analysis",
							fault: { kind: "derivedRelation" }
						})
					)
		})
}

/** The stored canonical relations `relations`, each by the form of its definition as checked (CheckedSchema
 * `#checkedForms`), as the lowering reads them in place of their forms (ir/derived.ts CanonicalForms): each form with
 * its relation's name and how a Base over its table reads it, and its shape. */
const formsOf = (
	relations: ReadonlyArray<readonly [DagDigest, CanonicalRelation]>
): CanonicalForms => ({
	stored: new Map(
		relations.map(([form, c]): readonly [string, StoredForm] => [
			form,
			{ relation: c.subject.name, read: c.definition.read }
		])
	),
	shapes: new Set(relations.map(([, c]) => c.shape))
})

/**
 * The checker's reading of `owned`, every relation and statement of it, each relation read as `reading` says: analyzed
 * here under what the programs it serves reach (RealityReading `analyzed`, schema/reach.ts ServedReach), an installation
 * serving none under noServedReach; reached here, each derived relation below the top level where a read first names
 * it, the host's evaluator's (program/schema.ts reachedSchema); or, `owned` a level of an installation, within the
 * installation (RealityReading `within`), the installation's info, holding, canonical relation, definition and analysis
 * of it, by reference, which are the level's own, so a generate that compiles each level's logins over its own artifacts
 * holds the installation's analysis once (cli/generate.ts).
 */
export const checkedReality = (
	owned: Owned,
	reading: RealityReading
): Result.Result<CheckedSchema<RealityWorld>, CompileError> =>
	catchRefusal(() => new CheckedSchema(owned, { kind: "reality", reading }))
