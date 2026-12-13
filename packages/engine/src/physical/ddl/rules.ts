import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	appendNonEmpty,
	concatNonEmpty,
	extendNonEmpty,
	headNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray,
	sortNonEmpty
} from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { lockFacts, lockName, ranksByClass } from "#compiler/analysis/isolation/borrows.ts"
import { definedAt, type QueryColumns } from "#compiler/analysis/theory/columns.ts"
import { navigateQuery, Navigation, type RegionExtent } from "#compiler/analysis/theory/navigate.ts"
import {
	everyRowProbe,
	everyRowStarts,
	type FieldsOf,
	lawOfRule,
	type LawSide,
	type ProbedRule,
	type KeysOf,
	type ProbeSide,
	probe,
	probeGuard,
	lawProofs,
	type RuleLaw,
	touchedOn,
	type TransitionRule,
	type WholeRule
} from "#compiler/analysis/theory/query.ts"
import {
	allOf,
	noNeed,
	type FoundedForm,
	type FoundingNeeds,
	type Need,
	type Needed,
	needOver,
	type StoredUpkeep,
	type UnitForm
} from "#compiler/analysis/theory/unit.ts"
import type { CheckedLoss, CountedForm, DeltaForm } from "#compiler/analysis/theory/upkeep.ts"
import { checkQuery } from "#compiler/check/index.ts"
import { CheckSession } from "#compiler/check/session.ts"
import { canonicalTextOf, Refusal, unwrap } from "#compiler/core/canonical.ts"
import type { Borrow, BorrowLock, KeySite } from "#compiler/core/certificate.ts"
import { unsupported } from "#compiler/core/errors.ts"
import {
	type Identity,
	identifierOf,
	identity,
	judgeTagOf,
	type JudgeRegion,
	type UpkeepPart
} from "#compiler/core/identity.ts"
import type { LawId } from "#compiler/core/ids.ts"
import { once } from "#compiler/core/lazy.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import type { SourceLoc } from "#compiler/core/loc.ts"
import { compareNumbers, compareStrings } from "#compiler/core/order.ts"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { derivedMapMaxBytes } from "#compiler/core/wire.ts"
import { noClock } from "#compiler/ir/clock.ts"
import { operatorSchemaOf } from "#compiler/ir/compare.ts"
import { servedQuery } from "#compiler/ir/derived.ts"
import type { InferredQuery } from "#compiler/ir/desc.ts"
import {
	fieldColumn,
	isTextField,
	type LawEqualityKey,
	type LawIndexKey,
	type LawIndexKeys,
	type LawIndexRequest,
	type LawKeyBlock,
	type NativeColumn,
	type TheoryTable
} from "#compiler/ir/law.ts"
import type { Needs } from "#compiler/ir/needs.ts"
import type { IndexRequest, PhysicalReason } from "#compiler/ir/products.ts"
import type { DeltaSide } from "#compiler/ir/rel.ts"
import type { Unit } from "#compiler/ir/unit.ts"
import { evidenceCatalog, noViewEvidence } from "#compiler/laws/model/catalog.ts"
import type { LawModel, RuleTable, RuleTrigger } from "#compiler/laws/model/model.ts"
import { installedLaw } from "#compiler/laws/model/restate.ts"
import { loweringEvidence, SharedAnalyses } from "#compiler/logical/annotate.ts"
import { needsOf } from "#compiler/logical/needs.ts"
import type { DeltaRelation } from "#compiler/lower/conservative/types.ts"
import { lowerComposed, optimizedInput } from "#compiler/lower/optimize/pipeline.ts"
import type { InstallBuilder } from "#compiler/physical/ddl/context.ts"
import {
	definerTrigger,
	revokedFromPublic,
	revokeExecute,
	triggerRefusal
} from "#compiler/physical/ddl/definer.ts"
import {
	type CapturedRead,
	captured,
	type CapturedRows,
	capturedSides,
	capturedOf,
	capturedRows,
	type RuleDelta,
	deltaArrayType,
	deltaOf,
	deltaRelation,
	deltaRowTypeCreate,
	deltaTextRunsUnder,
	type DeltaSelection,
	DeltaSelections,
	eventRow,
	headed,
	holdsRows,
	type JudgedSide,
	netted,
	nettedRemoved,
	noEventRow,
	selectionsMade,
	weightsOf
} from "#compiler/physical/ddl/deltas.ts"
import { canonicalKey, entryBytes, type Measured } from "#compiler/physical/ddl/measure.ts"
import { arrayTypeOf, foundingProbesOf } from "#compiler/physical/ddl/seal.ts"
import {
	tidDeleted,
	tidDeleterFunction,
	tidDeleterIdentity
} from "#compiler/physical/ddl/tid-delete.ts"
import { unaliased } from "#compiler/physical/derived/definition.ts"
import { enforcement, type Node } from "#compiler/physical/obligations/graph.ts"
import {
	deltaTypeKey,
	type PlannedDelta,
	type PlannedJudge
} from "#compiler/physical/planned/graph.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import {
	type CreateRowType,
	type CreateTransitionTrigger,
	type Expr,
	type FromSource,
	type Insert,
	type ObjectName,
	type OperandSelect,
	type PlBlock,
	type PlDeclaration,
	type PlFunction,
	type PlRecord,
	type PlStatement,
	renamedSourceAlias,
	type Revoke,
	type Select,
	type SetOf,
	type SetOperand,
	statedSourceAlias,
	type TransitionEvent,
	type TriggerEvent,
	type TriggerTwin,
	type Target
} from "#compiler/sql/ast.ts"
import {
	judgeMarkerColumn,
	type NameKey,
	nameKey,
	secretColumn,
	selectColumns,
	transitionTables,
	ctesOfWith,
	insertName
} from "#compiler/sql/ast.ts"
import {
	and,
	asc,
	binary,
	call,
	cast,
	col,
	compareRows,
	composite,
	core,
	cteRefAs,
	derived,
	distinctCore,
	eq,
	exists,
	firstNonNull,
	ge,
	grouped,
	gt,
	lit,
	lt,
	ne,
	not,
	notExists,
	objectName,
	operandSelect,
	or,
	provedCore,
	provedSelect,
	qualifiedCall,
	rowsArray,
	secretCreated,
	select,
	setOperation,
	simpleSelect,
	target,
	targetAs,
	types,
	whenExists,
	whenFound
} from "#compiler/sql/build.ts"
import { freshNames, NameSupply, namedQuery } from "#compiler/sql/naming.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import { type AccessIndexRequest, type IndexKey, keyTermText } from "#compiler/sql/requests.ts"
import { identityHooks, Transform } from "#compiler/sql/transform.ts"
import { installedTypes } from "#compiler/sql/type-schemas.ts"
import { writtenSublink } from "#compiler/sql/written.ts"
import { transactionLocks } from "#compiler/write/borrow/function.ts"
import { classOfId } from "#compiler/write/borrow/lock.ts"
import { rowUnitLockId } from "#compiler/write/borrow/row.ts"
import { borrowQuery, type LockTerms } from "#compiler/write/borrow/statement.ts"
import { groupBy } from "#compiler/write/defined.ts"
import { refusalRef } from "#compiler/write/refusal.ts"

/**
 * A lowered judged query: its statement, its outputs unaliased, and the names of the columns it delivers in their order.
 * What it reads by index its routine's bound plan states (sql/bind.ts bindRoutine), which the installation asks for
 * (`routineRequests`).
 */
interface Rows {
	readonly kind: "rows"
	readonly statement: OperandSelect
	readonly heading: ReadonlyArray<string>
}

/**
 * A judged query as the judge and the upkeeps read it (`loweredJudged`): its rows (`Rows`), or `none` where they are
 * provably none, its rewritten query's root needing what never holds (logical/needs.ts needsOf `never`): a closed
 * relation of no row it joins, by the rows a migration installs, which no served write changes. Such a query does
 * nothing at every write and reads no delta, its lowering pruned it to the empty relation, so it holds no statement: a
 * probe, a rule's block or an upkeep's statement over it cannot be stated, and every reader of the judge's and of the
 * upkeeps' queries reads this one fact.
 */
type Compiled = Rows | { readonly kind: "none" }

/** The n of a generated relation name r<n>, none for any other name. */
const generatedNumber = (name: string): number | undefined => {
	const digits = name.startsWith("r") ? name.slice(1) : ""
	const n = Number(digits)
	return digits !== "" && Number.isSafeInteger(n) && String(n) === digits ? n : undefined
}

/** The greatest n of a generated relation name r<n> `statement` defines, a CTE's or an alias's, 0 where it names none. */
export const lastNumbered = (statement: OperandSelect): number => {
	let last = 0
	const note = (name: string): void => {
		const n = generatedNumber(name)
		if (n !== undefined) {
			last = Math.max(last, n)
		}
	}
	new Transform({
		...identityHooks,
		fromSource: (source) => {
			const alias = statedSourceAlias(source)
			if (alias !== undefined) {
				note(alias)
			}
			if (source.kind === "cte") {
				note(source.name)
			}
			return source
		},
		select: (query) => {
			for (const cte of ctesOfWith(query.with)) {
				note(cte.name)
			}
			return query
		}
	}).select(statement)
	return last
}

/**
 * `statement` with every generated relation name r<n> it defines or reads, an alias, a CTE and a column's qualifier,
 * shifted to r<n + by>: a judged query embedded in a statement of the judge's own, which names its relations from r1
 * as every lowered statement does, so that no name is defined twice in the statement that holds it.
 */
const shifted = (statement: OperandSelect, by: number): OperandSelect => {
	if (by === 0) {
		return statement
	}
	const moved = (name: string): string => {
		const n = generatedNumber(name)
		return n === undefined ? name : `r${n + by}`
	}
	return new Transform({
		...identityHooks,
		expr: (e) =>
			e.kind === "column" && e.table !== undefined ? { ...e, table: moved(e.table) } : e,
		fromSource: (source) => {
			const named = source.kind === "cte" ? { ...source, name: moved(source.name) } : source
			return renamedSourceAlias(named, moved)
		},
		select: (query) =>
			query.with.kind === "none"
				? query
				: {
						...query,
						with: {
							...query.with,
							ctes: mapNonEmpty(query.with.ctes, (cte) => ({ ...cte, name: moved(cte.name) }))
						}
					}
	}).select(statement)
}

/** Why a block of `rule` stands: its law. */
const lawReasonOf = (rule: RuleTrigger): NonEmptyReadonlyArray<PhysicalReason> => [
	{ kind: "law", law: rule.law.id }
]

/** `reasons`, each once, in their first order. */
const distinctReasons = (reasons: ReadonlyArray<PhysicalReason>): ReadonlyArray<PhysicalReason> => [
	...new Map(reasons.map((r) => [canonicalTextOf(r), r] as const)).values()
]

/**
 * The deltas of the transaction that installs a transition rule (`everyRowCheck`): it changes no row, so each side of
 * each relation it reads is empty.
 */
const noTransition = (): DeltaRelation => ({ kind: "empty" })

/** The SQLSTATE condition a rule's kind raises under: a transition rule's by its law's kind, as a relation's law's. */
const conditionOf = (rule: RuleTrigger): string => {
	const r = rule.rule
	if (r.kind !== "transition") {
		return conditionOfLaw(lawOfRule(r))
	}
	switch (r.law.kind) {
		case "empty":
		case "check":
			return "check_violation"
		case "key":
			return "unique_violation"
		case "contained":
			return "foreign_key_violation"
	}
}

/** The SQLSTATE condition a law raises under: 23503 for a containment, 23505 for a key, 23514 for a check. */
const conditionOfLaw = (law: RuleLaw<LawSide>): string => {
	switch (law.kind) {
		case "contained":
			return "foreign_key_violation"
		case "key":
			return "unique_violation"
		case "check":
			return "check_violation"
	}
}

/**
 * The column identifiers of `relation`'s fields named among `fields`, each once, in its heading's order: the columns of
 * a set of fields, whatever order its names arrived in, so a side's image (deltas.ts JudgedSide `read`) is its
 * relation's and its rules' meaning alone, never the order the rules that read it sort in by their identifiers.
 */
const columnsOf = (relation: TheoryTable, fields: Iterable<string>): ReadonlyArray<string> => {
	const named = new Set(fields)
	return relation.heading.flatMap((f) => (named.has(f.name) ? [f.column] : []))
}

/**
 * The fields of each stored relation's primary key the model holds, by its name (analysis/theory/query.ts KeysOf), which
 * chooses the relation a probe's guard reads (probeGuard); none for a relation it holds no key of, a closed one.
 */
const primaryKeysOf =
	(model: LawModel): KeysOf =>
	(name) =>
		model.relations.get(name)?.relation.primary.fields.map((f) => f.name)

/** Each stored relation's field the model holds, by its relation's name and its own (analysis/theory/query.ts FieldsOf). */
const modelFieldsOf =
	(model: LawModel): FieldsOf =>
	(relation, field) =>
		model.relations.get(relation)?.relation.fields.find((f) => f.name === field)

/**
 * A block's probe (analysis/theory/query.ts probe), the rule's meeting part over every row the transaction's write of
 * `relation` on one side may break the rule at, navigated, checked and lowered as every query the judge reads is
 * (`judgedStatement`).
 *
 * Navigation makes each row of the probe one chain of steps from its region, each a lookup of one relation by the columns the steps
 * before it bound, so no estimate PostgreSQL makes, with statistics or none, turns it into a join of every relation the
 * probe reads, and planning it costs a plan of each step. Its routine's plan binds each step's read by the columns it is
 * bound at (sql/bind.ts), so the indexes requested are exactly those the probe's reads use, and the read of the region
 * asks none, its rows the delta's array.
 */
const compileProbe = (
	b: InstallBuilder,
	catalog: ReturnType<typeof evidenceCatalog>,
	rule: RuleTrigger,
	relation: TheoryTable,
	query: InferredQuery,
	deltas: (relation: string, side: DeltaSide) => DeltaRelation | undefined,
	selections: DeltaSelections
): Compiled =>
	judgedStatement(
		b,
		catalog,
		query,
		b.columns,
		`rule ${rule.law.named.display} on ${relation.name}`,
		relation.loc,
		deltas,
		selections,
		"units"
	)

/**
 * A query the judge reads, a probe over its region or a unit-scoped rule's violation over its units: navigated wherever
 * it joins (analysis/theory/navigate.ts navigateQuery), so each relation a join of it reads, a derived relation's
 * definition included and a negated one's too, is a step read by the columns its region, its unit or the steps before
 * it bound, never a join PostgreSQL may plan as a product it filters afterwards, each import its unfolding multiplies
 * read whole (`perStatement`); then checked as a region read (check/checker.ts QueryRead `region`) and lowered by the
 * optimized pipeline under the transaction's evidence, each Delta node read from the relation `deltas` names
 * (RegionLowering), to one main statement of no parameter, its outputs unaliased, each of its reads of a delta a read
 * of the delta's CTE, which `judgedStatement` and an upkeep's statements read from the arrays of their selections
 * (deltas.ts headed). It is lowered composed, never printed apart (lower/optimize/pipeline.ts lowerComposed): its
 * reads of a delta name it by a CTE no statement holds, so the statement that reads it from its arrays is its one
 * print. It reads each suffix test of a stored text as the text's suffix key's range (sql/suffix.ts seekingSuffixes,
 * InstallBuilder `texts`), which its routine's binding reads as a range of that key where the suffix is fixed beside
 * the row (sql/bind.ts), and a B-tree on the key serves. Navigation reads the
 * heading of each union it splits in `columns`: the installation's (InstallBuilder `columns`), at the definition a
 * walked copy of it was walked from where the query is a whole rule's violation over its units (WholeRule
 * `definitionOf`).
 */
const lowerJudged = (
	b: InstallBuilder,
	catalog: ReturnType<typeof evidenceCatalog>,
	query: InferredQuery,
	columns: QueryColumns,
	label: string,
	loc: SourceLoc,
	deltas: (relation: string, side: DeltaSide) => DeltaRelation | undefined,
	extent: RegionExtent
): { readonly rows: Rows; readonly needs: Needs } => {
	/** The judge's query as the lowering reads it, its derived relations read as a COMMIT's statements read them
	 * (analysis/schema.ts CheckedSchema committedRows, ir/derived.ts servedQuery): an upkeep runs after the upkeep of
	 * each stored relation it reads (`stratumOf`) and a rule's after every upkeep, so each stored relation's table is
	 * current where it is read, and each stored relation, named or a definition's import, stands in the query by its name,
	 * never its definition (analysis/theory/query.ts LiveReading `stored`). */
	const checked = servedQuery(
		unwrap(
			checkQuery(
				b.checked,
				navigateQuery(
					query,
					loc,
					columns,
					{ kind: "perStatement", extent },
					new Navigation(b.model.theory.regionFacts)
				),
				{ read: "region", label, clock: noClock, session: new CheckSession(b.checked.patterns) }
			)
		),
		b.checked.committedRows()
	)
	const program = unwrap(
		Result.flatMap(
			optimizedInput(
				checked,
				new SharedAnalyses(loweringEvidence("transaction", catalog), () => true)
			),
			(annotated) =>
				lowerComposed(annotated, {
					names: { ...b.names, suffixed: b.texts },
					subject: { kind: "ruleRegion", deltas },
					context: "transaction",
					catalog
				})
		)
	)
	const parts = program.parts
	if (parts.kind !== "one" || parts.delivered.role.kind !== "main") {
		throw new Refusal(
			unsupported(loc, `${label}: a judged query that lowers to one main statement`)
		)
	}
	const main = parts.delivered
	if (main.params.length > 0) {
		throw new Refusal(unsupported(loc, `${label}: a judged query that reads a parameter`))
	}
	const statement = main.ast
	return {
		rows: {
			kind: "rows",
			statement: { ...statement, body: unaliased(statement.body) },
			heading: main.heading.map((c) => c.name)
		},
		needs: needsOf(program.query.dag.root)
	}
}

/** A judged query lowered (`lowerJudged`), its rows `none` where they need what never holds (Compiled). */
const loweredJudged = (...args: Parameters<typeof lowerJudged>): Compiled => {
	const { rows, needs } = lowerJudged(...args)
	return needs.length === 0 ? { kind: "none" } : rows
}

/**
 * A query the judge reads (`loweredJudged`), each of its reads of a delta read from the array of the selection it reads
 * the delta under, which `selections` records (deltas.ts headed).
 */
const judgedStatement = (
	b: InstallBuilder,
	catalog: ReturnType<typeof evidenceCatalog>,
	query: InferredQuery,
	columns: QueryColumns,
	label: string,
	loc: SourceLoc,
	deltas: (relation: string, side: DeltaSide) => DeltaRelation | undefined,
	selections: DeltaSelections,
	extent: RegionExtent
): Compiled => {
	const lowered = loweredJudged(b, catalog, query, columns, label, loc, deltas, extent)
	return lowered.kind === "none"
		? lowered
		: { ...lowered, statement: headed(lowered.statement, selections) }
}

/**
 * Who asks a judged read's indexes (`routineRequests`): its justification, a rule's law or a stored relation's enforcement;
 * the unit its reads stand in, a whole rule's or a stored relation's upkeep's, whose key leads each request's first
 * block (`unitLead`), or "probed" for a probed rule's and a delta form's; the relations it reads by reference, outside its unit, a stored
 * relation's (ir/unit.ts StoredUnit `references`), each read at the keys its unit's rows name; and how a refusal names
 * it.
 */
export interface Requester {
	readonly justification: LawIndexRequest["justification"]
	readonly unit: Unit | "probed"
	readonly references: ReadonlyArray<string>
	readonly display: string
}

/** A rule's requests' requester (`Requester`): its law, and its unit where it is whole. */
const ruleRequester = (rule: RuleTrigger): Requester => ({
	justification: { kind: "law", law: rule.law.id },
	unit: rule.rule.kind === "whole" ? rule.rule.unit : "probed",
	references: [],
	display: `the whole rule ${rule.law.named.display}`
})

/**
 * A rule's trigger as the installation names its law (laws/model/restate.ts installedLaw), every relation and field it
 * reads by its conversion: what names its blocks (identity.ruleJudgeBlock, identity.rowProbeBlock), so an alike
 * spelling of one of them names the same blocks, which a migration replaces in place. Its own trigger where its law
 * does not restate.
 */
const installedTrigger = (model: LawModel, rule: RuleTrigger): Identity<"lawTrigger"> =>
	identity.lawTrigger(installedLaw(rule.law, model) ?? rule.law.named, rule.part)

/**
 * The blocks of the keys a judged read's request over `relation` binds by equality, `keys` (ir/law.ts LawIndexKeys
 * `fixed`), before any it ranges: one block of them for a probed rule's, which reads rows; for a whole rule's or a
 * unit's upkeep's, first the fields `relation` holds its unit's key in (ir/unit.ts Unit holders) that the read binds,
 * the longest run of them from the first in the unit key's order, then the rest, so an index the request asks for never
 * reads past the unit and none another column leads serves it, and a lookup that binds every one of those fields reads
 * one unit. A read that binds no field of its unit, or of a relation outside it, is one block: every read a judge's
 * plan binds is asked, the one index its advice reads it through (sql/advice.ts). A relation the requester reads by
 * reference stands in no unit of its: its read is a probe's, one block of its keys, at the key its unit's row names.
 */
const unitLead = (
	by: Requester,
	requested: TheoryTable,
	keys: NonEmptyReadonlyArray<LawEqualityKey>
): NonEmptyReadonlyArray<LawKeyBlock> => {
	const relation = requested.name
	const holder =
		by.references.includes(relation) || by.unit === "probed"
			? undefined
			: by.unit.holders.find((h) => h.relation === relation)
	if (holder === undefined) {
		return [keys]
	}
	const keyOf = (field: string): LawEqualityKey | undefined =>
		keys.find((k) => k.column.kind === "field" && k.column.field.name === field)
	const bound: Array<LawEqualityKey> = []
	for (const field of holder.fields) {
		const key = keyOf(field)
		if (key === undefined) {
			break
		}
		bound.push(key)
	}
	const rest = keys.filter((k) => !bound.includes(k))
	return isNonEmpty(bound) ? (isNonEmpty(rest) ? [bound, rest] : [bound]) : [keys]
}

/**
 * The requests of a routine's plan (sql/plan.ts planRequests) as its requester asks them (`Requester`): each a law's
 * maintenance request by its read's method, its keys the fields and law columns the plan's read binds by equality
 * (AccessIndexRequest `keys` `equality`), led as its requester leads (`unitLead`), then each key it ranges past them, a column's
 * range or a text field's suffix key (ir/law.ts SuffixColumn), a block of its own after them (ir/law.ts
 * LawIndexKeys `ranged`), so every read the routine makes is asked as it reads and nothing else is: an index its
 * ranged column leads would read the range's rows of every unit. A read of a closed relation, which no index serves,
 * asks none.
 * The plan is the routine's bound statements' (sql/bind.ts), the one derivation of what each of its reads binds
 * (physical/install/compile.ts).
 */
export const routineRequests = (
	b: InstallBuilder,
	by: Requester,
	requests: ReadonlyArray<AccessIndexRequest>
): ReadonlyArray<IndexRequest> =>
	requests.flatMap((request): ReadonlyArray<IndexRequest> => {
		const requested = b.model.theory.relations[request.relation]
		if (requested === undefined || requested.kind === "closed") {
			return []
		}
		const lawKey = (k: IndexKey): ReadonlyArray<LawIndexKey> => {
			const term = k.column
			if (term.kind === "law") {
				return [{ column: term, dir: k.dir, opclass: k.opclass }]
			}
			if (term.kind === "computed") {
				const reads = mapNonEmpty(term.reads, (c): NativeColumn => {
					if (c.kind === "law") {
						return c
					}
					const field = requested.fields.find((f) => f.name === c.field)
					return field === undefined
						? defect(
								`the field ${c.field} of ${request.relation} its computed key ${keyTermText(term)} reads`
							)
						: { kind: "field", field }
				})
				return [
					{
						column: { kind: "computed", expr: term.expr, text: term.text, reads },
						dir: k.dir,
						opclass: k.opclass
					}
				]
			}
			const of = term.kind === "suffix" ? term.of : term
			if (of.kind === "law") {
				return defect(`a suffix key of the law column ${of.column}, which no read ranges`)
			}
			const field = requested.fields.find((f) => f.name === of.field)
			if (field === undefined) {
				return []
			}
			if (term.kind === "field") {
				return [{ column: { kind: "field", field }, dir: k.dir, opclass: k.opclass }]
			}
			return isTextField(field)
				? [{ column: { kind: "suffix", of: fieldColumn(field) }, dir: k.dir, opclass: k.opclass }]
				: defect(`a suffix key of ${request.relation}'s field ${field.name}, which is no text`)
		}
		/** A key the plan's read binds by equality: never a suffix key, which a read ranges (sql/requests.ts KeyTerm). */
		const equalityKey = (k: IndexKey): ReadonlyArray<LawEqualityKey> =>
			lawKey(k).map(({ column, dir, opclass }) =>
				column.kind === "suffix"
					? defect(
							`a suffix key of ${request.relation} its read binds by equality, where a read ranges one`
						)
					: { column, dir, opclass }
			)
		const bound = request.keys.equality.flatMap(equalityKey)
		const ranged = request.keys.ordered.flatMap(lawKey)
		const fixed = isNonEmpty(bound) ? unitLead(by, requested, bound) : []
		const asked = (keys: LawIndexKeys): ReadonlyArray<IndexRequest> => [
			{
				relation: requested.name,
				keys,
				method: request.method,
				role: "lawMaintenance",
				use: "rule probe",
				justification: by.justification
			}
		]
		if (isNonEmpty(ranged)) {
			return asked({ kind: "ranged", fixed, ranged })
		}
		return isNonEmpty(fixed) ? asked({ kind: "equality", fixed }) : []
	})

/**
 * A block of the judge's statements that holds one rule's side or one stored relation's upkeep, ordered among the
 * judge's blocks by its rule's trigger or its relation, and its calls, each a function its part calls where a delta its
 * statements read holds a row (`JudgedCall`). A probe's region is the one delta of its table's side, a whole rule's
 * region every delta of its unit's holders on each side its occurrences read (analysis/theory/unit.ts regionOf), those
 * of each side its rule's writes can break on each table they read (RuleTable touches). Over deltas that hold no row
 * a call's region is empty and every statement of it finds none, so the judge runs it only where one of them holds a
 * row (`addRules`). A block stands in one part (`partsOf`), its calls in their order.
 */
interface Judged {
	/** Why it stands: its rule's law, or its stored relation's enforcement. */
	readonly reasons: NonEmptyReadonlyArray<PhysicalReason>
	/** The relations its statements read, by name, which its functions are created after. */
	readonly relations: ReadonlyArray<string>
	readonly order: string
	/** The deltas its writes capture into: an upkeep's, its stored relation's table's where a rule reads it, whose
	 * captures run inside the judge; a rule's block writes nothing. */
	readonly writes: ReadonlyArray<RuleDelta>
	/**
	 * Its functions in the order they run: a rule's side's one; a unit form's one, or a delta form's removal of the facts
	 * a write withdraws, then its insert of those it gains (`upkeepBlock`), which must follow the removal: a fact the
	 * write changed at one key of the stored relation is one removed and another inserted there.
	 */
	readonly calls: NonEmptyReadonlyArray<JudgedCall>
}

/**
 * A function of a block of the judge (`Judged`), identity.ruleJudgeBlock or identity.storedUpkeep: its statements with
 * the requester whose index requests their seeks are (`Asked`), the deltas they read, and the selections of them it
 * takes, one argument each, in their order (deltas.ts DeltaSelections readBy), where one of which holds
 * a row its part calls it (`partBody`).
 */
interface JudgedCall extends Asked {
	readonly named: Identity<"ruleJudgeBlock" | "storedUpkeep">
	readonly reads: NonEmptyReadonlyArray<RuleDelta>
	readonly params: NonEmptyReadonlyArray<DeltaSelection>
	readonly runs: CallRuns
}

/**
 * Where a part runs a call (`partBody`), beside a row of a selection it takes: `any`, there alone; a sealed unit's
 * upkeep's founded form (analysis/theory/unit.ts FoundedForm), `fresh`, where every key of its unit `unit` the part's
 * deltas touch is fresh (physical/ddl/seal.ts FoundingProbes) and its needs hold of the selections it takes, each
 * leaf a selection holding a row; its unit form, `settled`, where one of those keys is not.
 */
type CallRuns =
	| { readonly kind: "any" }
	| { readonly kind: "fresh"; readonly sealed: SealedKeys; readonly needs: CallNeeds }
	| { readonly kind: "settled"; readonly sealed: SealedKeys }

/**
 * What a stored relation holds at the units an upkeep's INSERT writes: `fresh`, no row, its unit founded by the run's
 * transaction and derived by no earlier run of it (analysis/theory/unit.ts FoundedForm), so every row the INSERT
 * derives is new to it; `standing`, any of its rows, so the INSERT withholds each row its key already holds.
 */
type UnitsAt = "fresh" | "standing"

/**
 * A sealed unit a founded form keeps (analysis/theory/unit.ts FoundedForm): its name, and each holder's fields that
 * hold its key, by the holder's name (FoundedForm `keyed`).
 */
interface SealedKeys {
	readonly unit: string
	readonly keyed: ReadonlyMap<string, NonEmptyReadonlyArray<string>>
}

/**
 * What a founded form's call needs of the run's deltas (analysis/theory/unit.ts FoundingNeeds), each leaf a selection
 * the call takes holding a row: nothing more than a row of one of them (`always`), or its need over them.
 */
type CallNeeds = Need<DeltaSelection>

/**
 * The block of a function of the judge, its variables and its statements, and who asks the indexes its reads go
 * through (Requester): the function's bound plan (sql/bind.ts bindRoutine) gives the requests, one for each bound read
 * of a stored table, so every read the judge's plan makes is asked and nothing else is (`routineRequests`).
 */
interface Asked {
	readonly by: Requester
	readonly body: PlBlock
}

/**
 * An upkeep part's statements (`upkeepBlock`), their requester and declarations, by what each does to S's rows, which
 * `partCall` runs in one order: its removals, DELETEs, then its additions, INSERTs. No statement writes a row of S in
 * place: a row whose value a write changes is one removed and another inserted (`countedCalls`). So every row a part
 * removes is gone before any it adds is inserted, and at each INSERT S holds only rows the part leaves it. A UNIQUE of
 * S, a key's law over it (laws/model/plan.ts storedKey), is checked at each row a statement writes, never at the
 * statement's end: a row inserted where a later DELETE removes the row it meets, or a row an UPDATE moves to the value
 * another holds until the same UPDATE moves that one too, is refused 23505 under the key's law where the part leaves S
 * keeping it. A part none of whose statements is over rows that are not provably none is no call (`partCall`).
 */
interface PartStatements {
	readonly by: Requester
	readonly removals: ReadonlyArray<Removal>
	readonly additions: ReadonlyArray<Insert>
}

/**
 * A part's removal of S's rows by one DELETE: its rows dropped, or kept, each the one value c1 its RETURNING states, in
 * the array `into`, which an addition reads back (`countedCalls`). A part's variables are its kept removals' arrays
 * alone (`removing`).
 */
type Removal =
	| { readonly kind: "dropped"; readonly rows: OperandSelect }
	| {
			readonly kind: "kept"
			/** Each row removed and the row kept for it: `c1`, the kept row (its count moved), `c2`, S's row as stored. */
			readonly rows: OperandSelect
			readonly into: PlDeclaration
			/** The read of `rows` by the statement that aggregates them: a name past its own. */
			readonly alias: string
	  }

/** The variable holding the rows of S a removal deletes (`removing`), an array of S's row type. */
const goneVariable = "__gone"

/**
 * A removal's statements and the variables they fill, two whatever S holds: the rows of S it removes aggregated into
 * `__gone` (and a kept one's kept rows into its array beside them), the empty array where it removes none, so no array
 * of the judge is NULL, their bytes measured and counted to S's removed side in the same statement (`totalCounted`); then
 * S's deleter called once over the whole array (physical/ddl/tid-delete.ts), which deletes each where a cursor over its
 * keyed read stands, a Tid Scan at any size of S:
 *
 *   SELECT g.c1 [, g.c2], <counted of m.c1> FROM (SELECT coalesce(array_agg(x.c1), '{}') AS c1 [, coalesce(array_agg(x.c2),
 *     '{}') AS c2] FROM (<rows>) AS x) AS g, LATERAL (SELECT coalesce(sum(<entry bytes of r>), 0)::int8 AS c1 FROM
 *     unnest(g.<gone>) AS r) AS m INTO [<into>,] __gone, __set;
 *   PERFORM <deleter>(__gone);
 *
 * A removal past the bound refuses its statement before the deleter's call (`totalCounted`), within the write's transaction,
 * which its refusal aborts whole.
 */
const removing = (
	d: DerivedMeasure,
	r: Removal
): {
	readonly declare: ReadonlyArray<PlDeclaration>
	readonly statements: ReadonlyArray<PlStatement>
} => {
	const goneType: TypeRef = { ...d.row, array: true }
	const read = r.kind === "kept" ? r.alias : "__removed"
	const gathered = derived(
		operandSelect(
			provedCore(
				"oneRow",
				r.kind === "kept"
					? [
							targetAs(rowsArray(col(read, "c1"), r.into.type, { kind: "unordered" }), "c1"),
							targetAs(rowsArray(col(read, "c2"), goneType, { kind: "unordered" }), "c2")
						]
					: [targetAs(rowsArray(col(read, "c1"), goneType, { kind: "unordered" }), "c1")],
				[derived(r.rows, read, false)],
				[]
			)
		),
		"__gathered",
		false
	)
	const goneColumn = col("__gathered", r.kind === "kept" ? "c2" : "c1")
	/** The bytes of the gathered rows (`derivedSum`), a LATERAL read of the array the gathering built. */
	const measured = derived(
		operandSelect(
			provedCore(
				"oneRow",
				[targetAs(derivedSum(d, (c) => col("__gone_row", c)), "c1")],
				[
					{
						kind: "function",
						call: call("unnest", [goneColumn]),
						alias: "__gone_row",
						columns: { kind: "named", names: [], ordinality: false },
						lateral: false,
						rows: "operand"
					}
				],
				[]
			)
		),
		"__measured",
		true
	)
	return {
		declare: [...(r.kind === "kept" ? [r.into] : []), { name: goneVariable, type: goneType }],
		statements: [
			{
				kind: "into",
				statement: select(
					provedCore(
						"oneRow",
						[
							...(r.kind === "kept" ? [targetAs(col("__gathered", "c1"), "c1")] : []),
							targetAs(goneColumn, r.kind === "kept" ? "c2" : "c1"),
							targetAs(totalCounted(d, "removed", col("__measured", "c1")), "c3")
						],
						[gathered, measured, derivedSecretRead(d).from],
						[derivedSecretRead(d).where]
					)
				),
				into:
					r.kind === "kept"
						? [r.into.name, goneVariable, settingVariables.set]
						: [goneVariable, settingVariables.set]
			},
			{
				kind: "perform",
				query: core([target(tidDeleted(d.deleter, variable(goneVariable)))], [], [])
			}
		]
	}
}

/**
 * What a served write's upkeep measures of a stored relation's change (physical/ddl/measure.ts entryBytes, core/wire.ts
 * derivedMapMaxBytes): each statement of an upkeep part that deletes or inserts rows of S returns them, their bytes
 * measured and added to the write's running total of that side of S in that same statement (`totalCounted`), a
 * transaction-local setting each part's call adds to, so a side's rows the parts
 * write in several statements and calls are measured as one map's.
 */
interface DerivedMeasure {
	readonly measured: Measured
	/** The installed table of S, which names its running totals' settings and its refusal. */
	readonly table: ObjectName
	/** S's row type, its table's. */
	readonly row: Extract<TypeRef, { readonly kind: "named" }>
	/** S's deleter (physical/ddl/tid-delete.ts), which every removal of S's rows calls. */
	readonly deleter: ObjectName
	/** The installation's secret (`addJudgeSecret`), whose row a measuring statement reads its settings' prefix off. */
	readonly secret: ObjectName
}

const derivedDeclarations = (): ReadonlyArray<PlDeclaration> => [setDeclaration]

/**
 * The judge's setting holding the write's running total of `side` of S's change (`totalCounted`), named as every
 * setting of the judge's is (`settingName`), under the prefix the part's function reads as it runs (`callNode`),
 * transaction-local, so each write starts at none.
 */
const derivedSetting = (d: DerivedMeasure, side: "added" | "removed"): Expr =>
	binary("||", prefixAt(derivedSecret), lit.text(`_derived_${side === "added" ? "a" : "r"}_${d.table.name}`, types.text))

/** The alias a measuring statement reads the installation's secret under (`derivedSecretRead`). */
const derivedSecret = "__secret"

/** The installation's secret read at its one row by a measuring statement (`totalCounted`), which names its settings off it,
 * a value the statement computes as it runs, never a constant of its plan. */
const derivedSecretRead = (d: DerivedMeasure): { readonly from: FromSource; readonly where: Expr } => ({
	from: secretRead({ secret: d.secret }, derivedSecret),
	where: secretRowAt(derivedSecret)
})

/**
 * `bytes`, a change's measure, added to the write's running total of `side` of S's change, the setting set to the new
 * total, or the write refused where the total passes the bound a map of a load's holds (core/wire.ts
 * derivedMapMaxBytes), by the installation's refusal function (write/refusal.ts) with grizzle's own SQLSTATE and the
 * total as its DETAIL, which the shell reads as InputTooLarge `derived` (adapter/outcomes): the one place a served write
 * decides it, an expression of the statement that measures the change, so a part plans no statement for it:
 *
 *   CASE WHEN t > <bound> THEN __refuse('54Z01', '<S>', t::text)::text ELSE set_config(<setting>, t::text, true) END
 *     WHERE t = coalesce(nullif(current_setting(<setting>, true), ''), '0')::int8 + <bytes>
 *
 */
const totalCounted = (d: DerivedMeasure, side: "added" | "removed", bytes: Expr): Expr => {
	const setting = derivedSetting(d, side)
	const total = binary(
		"+",
		cast(
			firstNonNull([
				{
					kind: "nullif",
					expr: call("current_setting", [setting, lit.bool(true)]),
					absent: lit.text("", types.text)
				},
				lit.text("0", types.text)
			]),
			types.bigint
		),
		bytes
	)
	return {
		kind: "case",
		whens: [
			{
				when: gt(total, lit.int(derivedMapMaxBytes, types.bigint)),
				result: cast(
					qualifiedCall(refusalRef(d.table.schema), [
						lit.text(sqlstates.grizzleDerivedBound, types.text),
						lit.text(d.table.name, types.text),
						cast(total, types.text)
					]),
					types.text
				)
			}
		],
		else: setTo(setting, cast(total, types.text))
	}
}

/**
 * The statement `dml`, a part's INSERT of S's rows (no RETURNING of its own), its rows' bytes measured and counted to
 * S's added side (`totalCounted`) in the same statement. Its target is named `AS` its own name (sql/ast.ts insertName), which
 * its RETURNING qualifies each of S's columns by, so no column it returns is unqualified (sql/scope.ts), each returned as
 * a generated c<n> its measure reads (`derivedReturning`, `returnedColumn`):
 *
 *   WITH <cte> AS (INSERT INTO <S> AS <name> … RETURNING <name>.<S's column> AS c<n>, …) SELECT <counted of m.c1>
 *     FROM (SELECT coalesce(sum(<entry bytes of a>), 0)::int8 AS c1 FROM <cte> AS a) AS m, <secret> AS s
 *     WHERE s.ctid = '(0,1)' INTO __set;
 */
const measuredWrite = (
	d: DerivedMeasure,
	dml: Insert,
	cte: string,
	alias: string
): ReadonlyArray<PlStatement> => {
	const name = insertName(dml)
	return [
		{
			kind: "into",
			statement: {
				...select(
					provedCore(
						"oneRow",
						[targetAs(totalCounted(d, "added", col("__measured", "c1")), "c1")],
						[
							derived(
								operandSelect(
									provedCore(
										"oneRow",
										[targetAs(derivedSum(d, returnedColumn(d, alias)), "c1")],
										[cteRefAs(cte, alias)],
										[]
									)
								),
								"__measured",
								false
							),
							derivedSecretRead(d).from
						],
						[derivedSecretRead(d).where]
					)
				),
				with: {
					kind: "ctes",
					recursive: false,
					ctes: [
						{
							name: cte,
							materialized: "planner",
							query: { ...dml, alias: { kind: "as", name }, returning: derivedReturning(d, name) }
						}
					]
				}
			},
			into: [settingVariables.set]
		}
	]
}

/**
 * Each of S's columns, read from its written row `written`, a measured statement's RETURNING (`measuredWrite`), the i-th
 * of S's heading named c<i+1> (`returnedColumn`), as every nested output is.
 */
const derivedReturning = (d: DerivedMeasure, written: string): ReadonlyArray<Target> =>
	d.measured.heading.map((c, i) => targetAs(col(written, c.column), `c${i + 1}`))

/** The output of a measured statement's RETURNING (`derivedReturning`) that returns S's `column`, read under `alias`. */
const returnedColumn = (d: DerivedMeasure, alias: string): ((column: string) => Expr) => {
	const returned = new Map(d.measured.heading.map((c, i) => [c.column, `c${i + 1}`] as const))
	return (column) => col(alias, defined(returned.get(column), `S's column ${column} in its heading`))
}

/** The bytes of the rows whose columns `read` reads, 0 where none: `coalesce(sum(<entry bytes>), 0)::int8`. */
const derivedSum = (d: DerivedMeasure, read: (column: string) => Expr): Expr =>
	cast(
		firstNonNull([call("sum", [entryBytes(d.measured, read)]), lit.int(0, types.bigint)]),
		types.bigint
	)

/** The deltas a block's calls read (`Judged`), each once, in their order (deltas.ts Delta `order`). */
const readsOf = (j: Judged): NonEmptyReadonlyArray<RuleDelta> => {
	const [first, ...rest] = [
		...new Map(j.calls.flatMap((c) => c.reads.map((d) => [d.name, d] as const))).values()
	].toSorted((x, y) => compareStrings(x.order, y.order))
	return [defined(first, "a block's call reading a delta"), ...rest]
}

/**
 * A table the judge holds: its relation, the rules over queries that read it in trigger-name order, the stored relations
 * whose upkeep reads it, and its sides.
 */
interface JudgedTable {
	readonly relation: TheoryTable
	readonly rules: ReadonlyArray<{ readonly rule: RuleTrigger; readonly table: RuleTable }>
	readonly upkeeps: ReadonlyArray<StoredUpkeep>
	readonly sides: NonEmptyReadonlyArray<JudgedSide>
	/** The sides of `sides` whose rows its captures set, each read by its netting (deltas.ts capturedSides). */
	readonly captured: NonEmptyReadonlyArray<JudgedSide>
}

/**
 * The object that creates the table of `relation`: an ordinary relation's, or a stored derived relation's, which its
 * extension installed before the judge (physical/install/compile.ts).
 */
export const tableNode = (
	b: InstallBuilder,
	relation: TheoryTable
): Node<"setup" | "structure"> => {
	if (relation.kind === "relation") {
		return b.table(relation.name)
	}
	const stored = b.storedTable(relation.name)
	if (stored === undefined) {
		defect(`the table of the stored relation ${relation.name}, installed before the judge`)
	}
	return stored
}

/** A rule's RAISE, naming the rule's table by literals. */
const raiseOf = (b: InstallBuilder, rule: RuleTrigger, relation: TheoryTable): PlStatement => {
	const installed = b.names.relation(relation.name)
	return {
		kind: "raise",
		message: "a write breaks a rule over a query",
		using: [
			{ option: "ERRCODE", value: lit.text(conditionOf(rule), types.text) },
			{ option: "CONSTRAINT", value: lit.text(identifierOf(rule.named), types.text) },
			{ option: "SCHEMA", value: lit.text(installed.schema, types.text) },
			{ option: "TABLE", value: lit.text(installed.name, types.text) }
		]
	}
}

/**
 * Each table a rule over a query or a stored relation's upkeep reads, with its rules in trigger-name order, its upkeeps
 * in name order, and the sides they read of it: a rule's the sides its touches name, an upkeep's both, at every column
 * its definition reads of it: a unit form's, since a row a holder gains or loses at a unit changes the stored rows
 * there, and a delta form's, its gained rules reading the rows a write adds and its removed side the rows a write
 * deletes of a mutable holder (analysis/theory/upkeep.ts). No upkeep reads a relation it reads by reference, closed,
 * whose removed rows only a data step has, whose bracket's re-check refills the stored relation (physical/ddl/recheck.ts),
 * so no capture writes them.
 */
const judgedTables = (
	b: InstallBuilder,
	rules: ReadonlyArray<RuleTrigger>
): ReadonlyArray<JudgedTable> => {
	const ordered = rules.toSorted((x, y) =>
		compareStrings(identifierOf(x.named), identifierOf(y.named))
	)
	interface Held {
		readonly relation: TheoryTable
		readonly rules: Array<{ readonly rule: RuleTrigger; readonly table: RuleTable }>
		readonly upkeeps: Array<StoredUpkeep>
		readonly read: { readonly added: Set<string>; readonly removed: Set<string> }
		/** The sides an upkeep's statements read of the relation (StoredUpkeep `sides`). */
		readonly upkept: Set<ProbeSide>
	}
	const byRelation = new Map<string, Held>()
	const heldOf = (relation: TheoryTable): Held =>
		byRelation.getOrInsertComputed(relation.name, () => ({
			relation,
			rules: [],
			upkeeps: [],
			read: { added: new Set(), removed: new Set() },
			upkept: new Set()
		}))
	for (const rule of ordered) {
		for (const t of rule.tables) {
			const held = heldOf(t.relation)
			held.rules.push({ rule, table: t })
			for (const side of ["added", "removed"] as const) {
				for (const f of touchedOn(t.touches, side) ?? []) {
					held.read[side].add(f)
				}
			}
		}
	}
	for (const upkeep of b.model.theory.upkeeps) {
		for (const s of upkeep.sides) {
			const relation = b.model.theory.relations[s.relation]
			if (relation?.kind !== "relation" && relation?.kind !== "stored") {
				defect(
					`${s.relation}, a table the upkeep of ${upkeep.relation} reads: an ordinary relation or a stored derived one`
				)
			}
			const held = heldOf(relation)
			if (!held.upkeeps.includes(upkeep)) {
				held.upkeeps.push(upkeep)
			}
			held.upkept.add(s.side)
			for (const f of s.columns) {
				held.read[s.side].add(f)
			}
		}
	}
	return [...byRelation.values()].flatMap((held): ReadonlyArray<JudgedTable> => {
		const relation = held.relation
		const sides = (["added", "removed"] as const).flatMap((side): ReadonlyArray<JudgedSide> => {
			const touched =
				held.upkept.has(side) ||
				held.rules.some(({ table }) => touchedOn(table.touches, side) !== undefined)
			return touched
				? [
						{
							side,
							delta: deltaOf(b, relation, side),
							read: columnsOf(relation, held.read[side])
						}
					]
				: []
		})
		const [s0, ...ss] = sides
		return s0 === undefined
			? []
			: [
					{
						relation,
						rules: held.rules,
						upkeeps: held.upkeeps,
						sides: [s0, ...ss],
						captured: capturedSides(relation, [s0, ...ss])
					}
				]
	})
}

/**
 * One borrow of the judge's (core/certificate.ts Borrow `judge`): a unit, exclusively, at the key of each row the
 * transaction wrote to one holder of a stored relation under it (KeySite `delta`), and the holder's fields that hold the
 * unit's key, in its heading's order (schema/own.ts UnitMember).
 */
interface JudgeBorrow extends Borrow {
	readonly lock: Extract<BorrowLock, { readonly kind: "unit" }>
	readonly keys: readonly [Extract<KeySite, { readonly kind: "delta" }>]
	readonly fields: NonEmptyReadonlyArray<string>
}

/** That one of `variables`, arrays of the judge, holds a row (deltas.ts holdsRows). */
const anyHolds = (variables: NonEmptyReadonlyArray<string>): Expr =>
	or(mapNonEmpty(variables, (name) => holdsRows({ kind: "plVar", name })))

/** That `need` holds of the judge's arrays (CallNeeds): each leaf its selection holding a row (deltas.ts holdsRows). */
const needHolds = (need: Needed<DeltaSelection>): Expr => {
	switch (need.kind) {
		case "holds":
			return holdsRows({ kind: "plVar", name: need.of.variable })
		case "all":
			return and(mapNonEmpty(need.needs, needHolds))
		case "any":
			return or(mapNonEmpty(need.needs, needHolds))
	}
}

/**
 * Where a part runs a call (`partBody`, CallRuns), one expression, so a session plans one condition a call: a selection
 * it takes holds a row, and, for a sealed unit's upkeep, its unit's keys fresh, `freshOf` the part's variable of that,
 * and its needs hold, or not fresh.
 */
const callRuns = (judged: JudgedCall, freshOf: (unit: string) => Expr): Expr => {
	const any = anyHolds(mapNonEmpty(judged.params, (p) => p.variable))
	switch (judged.runs.kind) {
		case "any":
			return any
		case "fresh":
			return and([
				freshOf(judged.runs.sealed.unit),
				judged.runs.needs.kind === "always" ? any : needHolds(judged.runs.needs)
			])
		case "settled":
			return and([not(freshOf(judged.runs.sealed.unit)), any])
	}
}

/**
 * A part of the judge (`partsOf`): its pass, `upkeep`, the stored relations' upkeep blocks of one stratum (phase A), or
 * `rules`, the rules' blocks (phase B); its deltas, by name; and its blocks, in the judge's order. Two strata's parts may
 * read the same deltas, a stored relation over a holder beside one over that relation and the same holder, so an upkeep
 * part is named by its stratum too (identity.ruleJudgePart).
 */
interface JudgePart {
	readonly pass: { readonly kind: "upkeep"; readonly stratum: number } | { readonly kind: "rules" }
	readonly deltas: NonEmptyReadonlyArray<RuleDelta>
	readonly blocks: NonEmptyReadonlyArray<Judged>
}

/**
 * The judge's parts: the classes of its blocks under reading a delta in common, each with every delta its blocks read,
 * so no block of one part reads a delta of another, and a transaction that writes no delta of a part runs none of it. A
 * learner's relations and a content package's are parts apart, joined by no rule's region, so a session that writes a
 * learner's rows compiles and runs the learner's part alone. In the order of each part's first block.
 */
const partsOf = (
	judged: ReadonlyArray<Judged>,
	pass: JudgePart["pass"]
): ReadonlyArray<JudgePart> => {
	const parent = new Map<string, string>()
	const root = (name: string): string => {
		let at = name
		for (let up = parent.get(at); up !== undefined && up !== at; up = parent.get(at)) {
			at = up
		}
		return at
	}
	for (const j of judged) {
		const read = readsOf(j)
		for (const d of read) {
			if (!parent.has(d.name)) {
				parent.set(d.name, d.name)
			}
			parent.set(root(d.name), root(headNonEmpty(read).name))
		}
	}
	const byRoot = new Map<
		string,
		{ readonly deltas: Set<RuleDelta>; readonly blocks: Array<Judged> }
	>()
	for (const j of judged) {
		const read = readsOf(j)
		const at = root(headNonEmpty(read).name)
		const part = byRoot.get(at) ?? { deltas: new Set(), blocks: [] }
		for (const d of read) {
			part.deltas.add(d)
		}
		part.blocks.push(j)
		byRoot.set(at, part)
	}
	return [...byRoot.values()].flatMap((part): ReadonlyArray<JudgePart> => {
		const [d0, ...ds] = [...part.deltas].toSorted((x, y) => compareStrings(x.order, y.order))
		const [b0, ...bs] = part.blocks
		return d0 === undefined || b0 === undefined
			? []
			: [{ pass, deltas: [d0, ...ds], blocks: [b0, ...bs] }]
	})
}

/**
 * A part's body, run where the transaction wrote a row of a table one of its deltas is a side of (`addRules`'s dispatch),
 * which takes the tags of the tables the judge walked (`judgeNames`):
 *
 * - its claim of each delta it reads (`claims`): for each table one of them is a side of, where the transaction wrote a
 *   row of it, each such delta claimed from its captures' setting and netted once by the table's netting (`addRules`'s
 *   nettings), read off the netted setting it sets where two parts or more read the table, else the row it returns to
 *   the part, which calls it, so it holds delta.added; else each the empty array. A part claims only its own deltas, so a
 *   transaction's COMMIT
 *   reads and plans what its parts read of the tables it wrote and nothing of another's: no statement of the judge
 *   names every delta, as its one claim of every side did, the ledger's 466 KB of 932 aggregates planned in 2.2 to 6.1 s
 *   at every new session's first COMMIT;
 * - each selection its blocks read of a delta that admits less than the whole delta, made once, from the delta's array,
 *   for every block that reads it (deltas.ts selectionsMade), each a variable of the part's;
 * - each block's calls in their order, each where a selection it takes holds a row, with those selections: over
 *   selections that hold none its region is empty, and every statement of it finds no row. A call is a function of its
 *   own (`functionOf`, identity.ruleJudgeBlock or identity.storedUpkeep), the part's statement a call of it: PostgreSQL
 *   compiles a PL/pgSQL function's whole text at its first call in a session and plans each statement at its first
 *   run, so a session compiles a call's statements only where its transaction runs them. A part that held its blocks'
 *   statements compiled every one at its session's first COMMIT that ran the part: the ledger's learner part, 76
 *   statements and 2.68 MB, 47 ms before a save ran the 5 statements over what it wrote. A block's calls are its own: a
 *   stored relation's upkeep held as one call of a delta form's removal and gain ran the removal's statements wherever
 *   the gain's ran, a document inserted alone running Documented's DELETE and INSERT at the units of Doc's and Part's
 *   empty sides of olds, planned and run over nothing, the DELETE's seek of Documented's table holding ACCESS SHARE to
 *   COMMIT (test/pg/laws/rule-dispatch).
 */
const partBody = (
	schema: string,
	part: JudgePart,
	claims: PlBlock,
	functionOf: (call: JudgedCall) => ObjectName,
	founding: PartFoundings
): PlBlock => {
	const [first, ...rest] = part.blocks.flatMap((j) => j.calls)
	const calls: NonEmptyReadonlyArray<JudgedCall> = [defined(first, "a part's first call"), ...rest]
	const made = [
		...new Map(calls.flatMap((c) => c.params.map((p) => [p.variable, p] as const))).values()
	].toSorted((x, y) => compareStrings(x.order, y.order))
	const own = made.filter((selection) => isNonEmpty(selection.conditions))
	const making = selectionsMade(schema, own)
	const sealed = [...sealedKeys(part)]
		.toSorted(([x], [y]) => compareStrings(x, y))
		.map(([unit, keyed], i) => ({
			unit,
			fresh: `__fresh${i + 1}`,
			...founding.of(unit, i + 1, keyed)
		}))
	const freshOf = (unit: string): Expr =>
		variable(
			defined(
				sealed.find((u) => u.unit === unit),
				`the part's sealed unit ${unit}`
			).fresh
		)
	return {
		declare: [
			...claims.declare,
			...own.map((selection) => ({
				name: selection.variable,
				type: deltaArrayType(schema, selection.delta)
			})),
			...making.declare,
			...(isNonEmpty(sealed) ? founding.run.declare : []),
			...sealed.flatMap((u) => [{ name: u.fresh, type: types.boolean }, ...u.declare])
		],
		body: concatNonEmpty(
			[
				...claims.body,
				...making.body,
				...(isNonEmpty(sealed) ? founding.run.body : []),
				...sealed.flatMap((u) => [
					...u.keys,
					{ kind: "assign" as const, target: u.fresh, value: u.freshTest }
				])
			],
			extendNonEmpty(
				mapNonEmpty(calls, (blockCall): PlStatement => ({
					kind: "if",
					branches: [
						{
							condition: callRuns(blockCall, freshOf),
							body: [
								performed(
									functionOf(blockCall),
									blockCall.params.map((p): Expr => ({ kind: "plVar", name: p.variable }))
								)
							]
						}
					],
					else: []
				})),
				sealed.map((u) => u.marked)
			)
		)
	}
}

/**
 * The sealed units whose founded forms a part's calls keep (CallRuns `fresh` and `settled`, their `sealed`), each with
 * the fields of each holder its calls key it by: none where every call of the part runs at any key (CallRuns `any`), and
 * then the part reads no judge run's mark (`partBody`, PartFoundings `run`) and the judge draws none for it (`addRules`,
 * `runMark`).
 */
const sealedKeys = (
	part: JudgePart
): ReadonlyMap<string, ReadonlyMap<string, NonEmptyReadonlyArray<string>>> => {
	const keyedOf = new Map<string, Map<string, NonEmptyReadonlyArray<string>>>()
	for (const c of part.blocks.flatMap((j) => j.calls)) {
		if (c.runs.kind !== "any") {
			const keyed = keyedOf.getOrInsertComputed(c.runs.sealed.unit, () => new Map())
			for (const [holder, fields] of c.runs.sealed.keyed) {
				keyed.set(holder, fields)
			}
		}
	}
	return keyedOf
}

/**
 * What a part needs to run its sealed units' founded forms (`partBody`, CallRuns): the read of its judge run's mark
 * into a variable (`run`), and, for each sealed unit its calls keep, numbered from 1 in the part (`of`), its keys the
 * part's deltas touch, each key column's values in an array of its own, gathered by `keys`, the test of whether every
 * one is fresh, `freshTest`, and their mark, `marked`, which the part runs after its calls (physical/ddl/seal.ts
 * FoundingProbes).
 */
interface PartFoundings {
	readonly run: PlBlock
	readonly of: (
		unit: string,
		at: number,
		keyed: ReadonlyMap<string, NonEmptyReadonlyArray<string>>
	) => {
		readonly declare: ReadonlyArray<PlDeclaration>
		readonly keys: ReadonlyArray<PlStatement>
		readonly freshTest: Expr
		readonly marked: PlStatement
	}
}

/** PERFORM <fn>(<args>): a call of a function of the judge, the value it returns discarded. */
const performed = (fn: ObjectName, args: ReadonlyArray<Expr>): PlStatement => ({
	kind: "perform",
	query: core(
		[
			{
				expr: qualifiedCall(
					{ kind: "qualified", schema: fn.schema, name: fn.name, volatility: "VOLATILE" },
					args
				),
				name: { kind: "derived" }
			}
		],
		[],
		[]
	)
})

/**
 * What a rule's check over every row starts from (`everyRowCheck`): `tables`, the installed tables of ordinary relations
 * each of its rows reads a row of, its probes' anchors (analysis/theory/query.ts everyRowStarts) or a whole rule's
 * holders, whose units are those their rows name, so where none of them holds a row the check finds none (the judge's
 * own reading: over deltas that hold no row every region is empty); `standing`, where an arm reads closed rows alone,
 * or a stored derived relation's, which its fill writes.
 */
export type EveryRowStarts =
	| { readonly kind: "tables"; readonly tables: NonEmptyReadonlyArray<ObjectName> }
	| { readonly kind: "standing" }

/**
 * A rule's check over every row (`everyRowCheck`): what it starts from, and its statement, compiled where a migration
 * first reads it (deploy/snapshot/violation.ts RuleCheck), so one no migration runs is never compiled.
 */
export interface EveryRowCheck {
	readonly starts: EveryRowStarts
	readonly query: () => OperandSelect
}

/**
 * Rules over queries in the installation, held by the set judge: each table a rule over a query reads captures the rows
 * each statement writes of it, and one judge runs every rule's probes once over them, at COMMIT, on the state the
 * transaction leaves. A rule one of whose sides reads a derived relation is judged over the rows the transaction wrote:
 *
 * - of a table the rule's breaking side reads (a containment's source, a key's or a check's relation), the rows an
 *   INSERT or an UPDATE of a column it reads leaves and that stand at COMMIT, whose probes of the added side
 *   (analysis/theory/query.ts probe) read the side's facts each row derives from its image in the delta, never from the
 *   table again;
 * - of a table a containment's target reads, the rows a DELETE or such an UPDATE found, whose probes of the removed side
 *   read the target tuples each row may have withdrawn and the source tuples that needed them;
 * - of a table a side reads inside a negation, the other way round: inserted rows where a containment's target negates
 *   it, whose probes read the target tuples each now blocks, and deleted rows where the breaking side does, whose probes
 *   read the side's facts each no longer blocks.
 *
 * The parts:
 *
 * - Capture: on each table, an AFTER statement trigger per event its rules read (sql/ast.ts CreateTransitionTrigger):
 *   INSERT where a rule reads NEW, DELETE where one reads either side, UPDATE where one reads a column on either side.
 *   Its function builds, from the statement's transition tables, the array of the rows of each side the statement wrote
 *   (deltas.ts captured), every column of the relation's heading, typed by its base type, an UPDATE's only where it
 *   changed the row's image, its key or a column the side reads: into the side of olds, delta.removed, the rows as the
 *   statement found them; into the side of news, the transaction's change, each image the statement put counted 1 and
 *   each it removed -1. A statement that wrote none of them sets nothing. Otherwise it appends them to the transaction's
 *   settings (`logged`): each side's array to its table's setting of that side, the lock ids its rows borrow where its
 *   table holds a stored relation's unit to the lock ids' setting, and its table's tag to the tags', so a capture costs
 *   the text of the rows it sets, however many captures came before it in the transaction, and writes no row of any
 *   table. A capture whose deltas hold a value whose text reads a setting runs under the delta text's settings
 *   (sql/ast.ts FunctionSettings `deltaText`), as the netting and the parts that read the text back do, so the text names
 *   one value whatever the writing session set.
 * - The settings (JudgeSettings): transaction-local, PostgreSQL's placeholders, each named under the installation's
 *   prefix, `grizzle.j` and 32 hex digits of the installation's secret (sql/ast.ts CreateSecret), which only the
 *   judge's definer reads (`addJudgeSecret`): each function of the judge's that names a setting reads the prefix off
 *   the secret's row once a call into a variable, every name built from it by a simple expression, which no plan
 *   holds. A placeholder is listed in neither pg_settings nor pg_show_all_settings, and no login may read the secret,
 *   so no login names, reads, sets or forges a setting of the judge's. Every value is the text of an array: the tags
 *   (`_tags`), the lock ids (`_locks`), each table's count of captures (`_c<tag>`), the rows each capture set of each
 *   of its sides under its number (`_d<tag>_<side>_<k>`), and their netting's netted sides (`_n<tag>_<side>`). A setting writes no heap, no catalog and no WAL, no transaction meets
 *   another's, and each reverts as its transaction ends, a savepoint's with its rollback.
 * - Arming: the transaction's first capture, where its armed setting (`_armed`) holds no nonce, draws one, sets it, and
 *   inserts one row of the installation's marker (sql/ast.ts CreateJudgeMarker) holding it, which it deletes at once by
 *   tuple id, so the marker holds no row past that statement; the INSERT queues the marker's DEFERRABLE INITIALLY
 *   DEFERRED constraint trigger, the judge, which runs once, at COMMIT, or at SET CONSTRAINTS ALL IMMEDIATE and after
 *   each statement from then on, at the end of the statement that armed it, one run for each arm. No later capture arms
 *   it until the judge has run and set the arm back to the empty text.
 * - The judge: it first refuses a marker whose nonce the armed setting no longer holds (`armedHeld`, 55000): a RESET ALL
 *   or DISCARD after a capture emptied every setting the transaction's captures set, so the judge refuses the write where
 *   it would judge it over less than it wrote. It walks the tags its captures set (`walked`), each tag's parts marked
 *   due and, where two parts or more read the table, its netting run (`dispatched`, identity.ruleNetting, Delivery
 *   `logged`), which claims the table's deltas the parts read from its sides' settings, nets each side of news and sets
 *   them in its netted settings, once for each walk that walked the table. Its rules and upkeeps stand in parts
 *   (`partsOf`), each a function of its own (identity.ruleJudgePart) that takes the walked tags: the classes of the blocks
 *   under reading a delta in common, so a part's blocks read only its deltas, which it claims itself, each off its
 *   table's netted setting or, read by it alone, the row its table's netting returns it (Delivery `returned`), each side
 *   of news netted (`partBody`), so it holds delta.added; the judge runs a part only where the transaction wrote a row of
 *   a table one of its deltas is a side of, by a binary search over the parts due (`dispatched`). Each block is a
 *   function of its own too (identity.ruleJudgeBlock), which takes the selections of the deltas its statements read and
 *   which its part calls where one of them holds a row, so a session compiles the statement of a block its transactions
 *   run alone. A transaction reads, judges, plans and compiles only the parts of the relations it wrote: no statement of
 *   the judge names a delta, a learner's write never reads a content package's rules, nor compiles their PL/pgSQL, and
 *   no COMMIT reads a catalog. For each rule in trigger-name
 *   order, each table it reads and each side it reads there, where that side's delta holds a row, it runs each probe of
 *   the side over its region (`compileProbe`), the delta's rows, and a whole rule's violation over its units where any
 *   delta its region reads holds one (`partBody`), each read whole as a PERFORM and raised where it found a row
 *   (sql/build.ts whenFound, as a migration's check of the law is), never as IF EXISTS, which PostgreSQL plans for a
 *   first row a holding rule never returns: SQLSTATE 23503 for a containment, 23505 for a key and 23514 for a check,
 *   naming the rule's trigger name as its constraint and the rule's table, with no DETAIL, since the writer may not see
 *   the rows. Over deltas that hold no row a rule's region is empty, so a transaction runs exactly the rules over the
 *   relations it wrote. The upkeeps of phase A write their stored relations' tables, whose captures set their rows in
 *   the same transaction's settings inside the judge, which walks their tags after each stratum, so the strata and
 *   rules above read every row the transaction wrote of a stored relation, a data step's refill's and an upkeep's
 *   alike; once phase B is done it sets every setting it read back to the empty text (`settingsCleared`), so a later
 *   statement's capture arms it again. A judge that runs again after SET CONSTRAINTS ALL IMMEDIATE reads the rows the
 *   statements since its last run wrote: each statement's rows are judged once, on the state as it stood when they
 *   were, and a later statement that breaks a rule through them writes rows of its own the rule's other side reads,
 *   which that run judges.
 *
 * The side of news is the transaction's net write so that a probe of the facts a row adds never reads that row from its
 * table, where without statistics PostgreSQL prices a read at the key's index the same as one at an index of a strict
 * subset of the key's columns, an attribute's (name, package): one row each (selfuncs.c btcostestimate, the unique
 * key's one tuple against two default equalities' clamped to one), and the shorter tree wins, reading every row of the
 * subset at every row of the delta. Every function is SECURITY DEFINER under closedSearchPath, every name it reads
 * schema-qualified, EXECUTE revoked from PUBLIC.
 *
 * Every served write runs READ COMMITTED under the borrows generate proves it needs (analysis/isolation/borrows.ts, "A
 * law a trigger holds"): each occurrence of a witness the write can break, but its written row, is one no role's write
 * can make true, or one a unit the write borrows exclusively holds, which every other write of it borrows too. So the
 * probes, reading at COMMIT at a snapshot of their own, see every write of such a row that committed before, and none
 * commits until the transaction ends.
 *
 * The judge lives as long as the installation: every installation holds it, one name (identity.ruleJudge), its rules
 * none or many, its body empty where no table is judged (no marker stands to arm it, `judging`), and a migration
 * replaces it in place and never drops it, since the marker's trigger names it and PostgreSQL refuses to drop a function a trigger
 * runs. A part, a block or a delta's row type whose deltas change is another object, the old one dropped. A migration
 * that adds an installation's first rule over a query or removes its last one changes the judge's body, its parts, the
 * captures, the marker, the secret and the prefix. Each function's bound plan states what each of its probes reads by index, which the
 * installation asks as law-maintenance requests of its rule (`requesters`, `routineRequests`), so a probe reads by index
 * and its cost follows the write.
 */
export const addRules = (
	b: InstallBuilder
): {
	/**
	 * Who asks the indexes each function of the judge reads through (`Requester`), by its name's key: the
	 * installation asks its plan's requests as it asks them (`routineRequests`), once it has bound the function
	 * (physical/install/compile.ts).
	 */
	readonly requesters: ReadonlyMap<NameKey, Requester>
	readonly checks: ReadonlyMap<LawId, EveryRowCheck>
	/** What the planned graph decides the judge's and its captures' tests by (physical/planned/graph.ts PlannedJudge):
	 * each judged table's delta arrays, a side's each, and the variable a capture reads its armed nonce into. */
	readonly judge: PlannedJudge
} => {
	const catalog = evidenceCatalog({ laws: b.model, views: noViewEvidence })
	/** The rules the set judge holds (plan.ts RuleHolder `judge`); each other is its own row triggers' (`rowProbe`). */
	const judgeHeld = b.model.rules.filter((rule) => rule.holder === "judge")
	const tables = judgedTables(b, judgeHeld)
	const plannedDeltas = tables.flatMap((t) =>
		t.sides.map((s): PlannedDelta => ({
			type: defined(deltaTypeKey(deltaArrayType(b.schema, s.delta)), "a delta's array type, named"),
			table: printObjectName(b.names.relation(t.relation.name)),
			side: s.side
		}))
	)
	/**
	 * Each side of each table the rules their own row triggers hold read there (`rowProbe`, RuleTable touches), once by
	 * its delta, with the reasons of every rule that reads it, each once: the deltas a row trigger's event fills, its row
	 * on the side it wrote and none on the other (deltas.ts eventRow). Each reading of one delta is of its one relation
	 * and side, the delta's name their identity (identity.ruleDelta).
	 */
	const rowSides = groupBy(
		b.model.rules.flatMap((rule) =>
			rule.holder === "rows"
				? rule.tables.flatMap((rt) =>
						(["added", "removed"] as const).flatMap((side) =>
							touchedOn(rt.touches, side) === undefined
								? []
								: [{ relation: rt.relation, side, delta: deltaOf(b, rt.relation, side), rule }]
						)
					)
				: []
		),
		(reading) => reading.delta.name
	).map(([, readings]) => {
		const [{ relation, side, delta }] = readings
		return {
			relation,
			side,
			delta,
			reasons: distinctReasons(readings.flatMap((reading) => lawReasonOf(reading.rule)))
		}
	})
	/** The selections of the deltas the row probes read (`rowProbe`), each a variable of the trigger function that reads it. */
	const rowSelections = new DeltaSelections(b, rowSides)
	const sideDelta = (t: JudgedTable, side: ProbeSide): RuleDelta | undefined =>
		t.sides.find((s) => s.side === side)?.delta
	const requesters = new Map<NameKey, Requester>()
	/** What the probes prove a sibling's cover by (analysis/theory/query.ts Proofs): the theory's containments and keys. */
	const proofs = lawProofs(b.model.theory)
	const tableOf = (relation: string): JudgedTable | undefined =>
		tables.find((t) => t.relation.name === relation)
	/** The selections of the deltas the judged statements read, each an array of the rows it admits (`headed`). */
	const selections = new DeltaSelections(
		b,
		tables.flatMap((t) =>
			t.sides.map((s) => ({ relation: t.relation, side: s.side, delta: s.delta }))
		)
	)
	/** The delta of `t`'s side `side` as a Delta node reads it (deltas.ts deltaRelation); none of the facts a write met. */
	const sessionDelta = (t: JudgedTable, side: DeltaSide): DeltaRelation | undefined => {
		const delta = side === "met" ? undefined : sideDelta(t, side)
		return delta === undefined ? undefined : deltaRelation(t.relation, delta)
	}
	/**
	 * The call of a block's function over `asked`'s statements, its reads `reads`, its arguments the selections its
	 * statements read (deltas.ts DeltaSelections readBy), which name it (`named`). A statement of the judge that reads no
	 * delta reads the store whole, an internal defect.
	 */
	const callOf = (
		named: (
			selections: ReadonlyArray<Identity<"ruleDeltaSelection" | "ruleDelta">>
		) => Identity<"ruleJudgeBlock" | "storedUpkeep">,
		reads: NonEmptyReadonlyArray<RuleDelta>,
		asked: Asked,
		what: string,
		runs: CallRuns
	): JudgedCall => {
		const [first, ...rest] = selections.readBy(asked.body.body)
		if (first === undefined) {
			defect(`${what}, at least one statement over a delta`)
		}
		const params: NonEmptyReadonlyArray<DeltaSelection> = [first, ...rest]
		return {
			named: named(params.map((p) => p.ident)),
			reads,
			params,
			runs: runs.kind === "fresh" ? { ...runs, needs: takenNeeds(runs.needs, params) } : runs,
			by: asked.by,
			body: asked.body
		}
	}
	/** The name of `rule`'s block over `region` (identity.ruleJudgeBlock), its trigger as the installation names its law
	 * (installedTrigger), taking the selections `taken`. */
	const judgeBlock =
		(rule: RuleTrigger, region: JudgeRegion) =>
		(
			taken: ReadonlyArray<Identity<"ruleDeltaSelection" | "ruleDelta">>
		): Identity<"ruleJudgeBlock"> =>
			identity.ruleJudgeBlock(installedTrigger(b.model, rule), rule.law.named, region, taken)
	/**
	 * `needs` over the selections a call takes, `params`: a leaf of one it does not take needs nothing, a weaker need.
	 */
	const takenNeeds = (needs: CallNeeds, params: NonEmptyReadonlyArray<DeltaSelection>): CallNeeds =>
		needOver(needs, (s): CallNeeds =>
			params.some((p) => p.variable === s.variable) ? { kind: "holds", of: s } : noNeed
		)
	const keysOf = primaryKeysOf(b.model)
	const fieldsOf = modelFieldsOf(b.model)
	/**
	 * The judge's blocks of a probed rule over one table it reads: one per side of the table its touches name, each
	 * probe of it (analysis/theory/query.ts probe), read over that side's delta, inside its guard where it has one
	 * (probeGuard): the guard runs first, an existence read to its first row (sql/build.ts whenExists), one seek of its
	 * relation at each of the delta's units however many of that relation's rows stand there, and the probe, which
	 * PL/pgSQL plans when it first runs it, only where the guard finds a row, a write whose units hold no row of the
	 * relation every row of the probe reads planning and running none of it (a first publish of a package: the
	 * learner-side rules over the content, 31.5 of the catalog part's 43.2 MB and 21 s of its 30 s planning).
	 */
	const probedBlocks = (
		rule: RuleTrigger,
		probed: ProbedRule,
		rt: RuleTable
	): ReadonlyArray<Judged> => {
		const relation = rt.relation
		const t = defined(
			tableOf(relation.name),
			`the judged table ${relation.name}, a table its rule reads`
		)
		const deltas = (name: string, side: DeltaSide): DeltaRelation | undefined =>
			name === relation.name ? sessionDelta(t, side) : undefined
		const raise = raiseOf(b, rule, relation)
		const sideBlock = (side: ProbeSide): ReadonlyArray<Judged> => {
			if (touchedOn(rt.touches, side) === undefined) {
				return []
			}
			const delta = sideDelta(t, side)
			const query = probe(probed, relation.name, side, proofs, rule.law.loc)
			if (query === undefined) {
				return []
			}
			const compiled = compileProbe(b, catalog, rule, relation, query, deltas, selections)
			const guard = probeGuard(probed, relation.name, side, keysOf, fieldsOf, rule.law.loc)
			const guarded =
				guard === undefined
					? undefined
					: compileProbe(b, catalog, rule, relation, guard, deltas, selections)
			if (delta === undefined || compiled.kind === "none" || guarded?.kind === "none") {
				return []
			}
			const judged = whenFound(compiled.statement, [raise])
			return [
				{
					reasons: lawReasonOf(rule),
					relations: [...rule.law.reads],
					order: identifierOf(rule.named),
					writes: [],
					calls: [
						callOf(
							judgeBlock(rule, { kind: "probe", relation: relation.name, side }),
							[delta],
							{
								by: ruleRequester(rule),
								body: {
									declare: [],
									body: [
										guarded === undefined
											? judged
											: whenExists(writtenSublink, () => guarded.statement, [judged])
									]
								}
							},
							`the block of rule ${rule.law.named.display} on ${relation.name}`,
							{ kind: "any" }
						)
					]
				}
			]
		}
		return [...sideBlock("added"), ...sideBlock("removed")]
	}
	/**
	 * The judge's one block of a rule whose violation `query` it reads whole over its region (`unitBlock`,
	 * `transitionBlock`), lowered over `columns` under `label`: one call reading each delta of a side the rule's touches
	 * name (RuleTrigger `tables`), raising under the rule's law naming `raised`'s table where it finds a row; none where
	 * the violation is provably none (Compiled).
	 */
	const regionBlock = (
		rule: RuleTrigger,
		query: InferredQuery,
		columns: QueryColumns,
		label: string,
		raised: TheoryTable
	): ReadonlyArray<Judged> => {
		const deltas = (name: string, side: DeltaSide): DeltaRelation | undefined => {
			const t = tableOf(name)
			return t === undefined ? undefined : sessionDelta(t, side)
		}
		const lowered = judgedStatement(
			b,
			catalog,
			query,
			columns,
			label,
			rule.law.loc,
			deltas,
			selections,
			"units"
		)
		if (lowered.kind === "none") {
			return []
		}
		const [first, ...rest] = rule.tables.flatMap((rt) =>
			defined(
				tableOf(rt.relation.name),
				`the judged table ${rt.relation.name}, a table its rule reads`
			).sides.flatMap((s) => (touchedOn(rt.touches, s.side) === undefined ? [] : [s.delta]))
		)
		return [
			{
				reasons: lawReasonOf(rule),
				relations: [...rule.law.reads],
				order: identifierOf(rule.named),
				writes: [],
				calls: [
					callOf(
						judgeBlock(rule, { kind: "units" }),
						[
							defined(
								first,
								`a delta of a side ${rule.law.named.display} reads, which its touches name`
							),
							...rest
						],
						{
							by: ruleRequester(rule),
							body: {
								declare: [],
								body: [whenFound(lowered.statement, [raiseOf(b, rule, raised)])]
							}
						},
						`the block of ${label}`,
						{ kind: "any" }
					)
				]
			}
		]
	}
	/**
	 * A whole rule's block (`regionBlock`), its violation over the units a transaction wrote, its refusal naming the
	 * first, in its unit's order, of the tables whose writes can change it, the holders its region reads a side of
	 * (RuleTrigger `tables`, WholeRule `sides`), each a table the constraint map names its law by. A closed holder its
	 * region reads only where it loses rows, which only a data step does, whose bracket's re-check judges the rule whole
	 * (physical/ddl/recheck.ts), is none of them, wherever it sorts among the holders, a closed holder that sorts first
	 * among them included.
	 */
	const unitBlock = (rule: RuleTrigger, unit: WholeRule): ReadonlyArray<Judged> => {
		const holders = unit.unit.holders.map((h) => h.relation)
		const holder = headNonEmpty(
			sortNonEmpty(rule.tables, (x, y) =>
				compareNumbers(holders.indexOf(x.relation.name), holders.indexOf(y.relation.name))
			)
		)
		return regionBlock(
			rule,
			unit.judged,
			definedAt(b.columns, unit.definitionOf),
			`rule ${rule.law.named.display} over the units a transaction wrote`,
			holder.relation
		)
	}
	/**
	 * A transition rule's block (`regionBlock`, analysis/theory/query.ts TransitionRule): its violation over the call's
	 * net change, read from the netted deltas of each transition's relation, both sides, every field (TransitionRule
	 * `sides`), its refusal naming its subject's table.
	 */
	const transitionBlock = (rule: RuleTrigger, transition: TransitionRule): ReadonlyArray<Judged> =>
		regionBlock(
			rule,
			transition.judged,
			b.columns,
			`rule ${rule.law.named.display} over the call's transitions`,
			defined(
				tableOf(headNonEmpty(transition.relations)),
				`the judged table ${headNonEmpty(transition.relations)}, the subject of ${rule.law.named.display}`
			).relation
		)
	/**
	 * The judge's block of a stored relation's upkeep, phase A of its part (analysis/theory/unit.ts StoredUpkeep), its
	 * statements its form's (analysis/theory/upkeep.ts), a unit form's in one call and a delta form's removal and gain in
	 * a call each, in that order (`partCall`, identity.storedUpkeep), each run where a delta its own statements read holds
	 * a row, under the judge's borrow of those units (`judgeBorrow`). Each inserts by S's primary key (`inserting`): a fact S already holds is
	 * withheld by one probe of its key's index, never an anti join PostgreSQL may plan as a hash of S whole, in a plain
	 * INSERT under that borrow, never a speculative one.
	 *
	 * - A unit form's rows at the units the transaction wrote become its definition's rows there, by their set difference:
	 *   S's rows at the units, each found by a probe of S's unit key at a unit (the binding's), that no row of the
	 *   definition there agrees with, deleted at their tuple ids (`removal`), then the definition's rows inserted:
	 *
	 *     DELETE FROM <S> AS r1 USING (SELECT DISTINCT r<k>.ctid FROM (<the written units' keys>) AS r2 (c1, …),
	 *         <S> AS r<k> WHERE r<k>.<u0> = r2.c1 AND … AND NOT EXISTS (SELECT FROM (<its definition there>) AS r<d>
	 *           WHERE r<k>.<f0> = r<d>.c1 AND …)) AS r<i> (c1)
	 *       WHERE r1.ctid = r<i>.c1
	 *     INSERT INTO <S> (<columns>) SELECT r3.* FROM (<its definition there>) AS r3
	 *       WHERE NOT EXISTS (SELECT 1 FROM LATERAL (SELECT r5.<k0> FROM <S> AS r5 WHERE r5.<k0> = r3.c1 AND … LIMIT 1) AS r4)
	 *
	 *   So S's rows that stay are never touched: its indexes keep them, and its deltas, where a rule reads it, hold only
	 *   the rows it truly gains and loses. Two statements, since a data-modifying CTE orders no DELETE before the INSERT
	 *   beside it, and a changed row at one key is one row removed and another inserted there. Its key leads with the
	 *   unit, so rows of different units never meet, and the two are exact for every write: after the DELETE, S's rows at
	 *   the units are some of the definition's there, so a row of the definition S's key finds is that row, the key being
	 *   one the definition proves. Its reads ask the indexes a whole rule's do (`requestsOf`), each led by the unit's key,
	 *   under the stored relation's enforcement: a chain's later steps look rows up by the columns the steps before them
	 *   bound, which no primary key range serves. The loop's query is headed whole (deltas.ts headed), so its region and the
	 *   region its definition reads read one selection of each delta, and the INSERT reads the region once, in its
	 *   definition.
	 * - A founded form (analysis/theory/unit.ts FoundedForm) is two calls: the unit form's INSERT alone, `founded`, run
	 *   where every key of its sealed unit the part's deltas touch is fresh and the run's deltas meet its needs, no stored
	 *   row standing at a fresh unit; and the unit form, `units`, run where one is not (CallRuns, `partFoundings`).
	 * - A delta form first removes the facts the transaction withdraws, then inserts the facts it gains
	 *   (analysis/theory/query.ts gainedFacts), each read from the rows it wrote outward, a step of a lookup by the
	 *   columns the steps before it bound, its requests a probe's, led by no unit:
	 *
	 *     INSERT INTO <S> (<columns>) SELECT r.* FROM (<the facts gained>) AS r WHERE NOT EXISTS (<S at r's key>)
	 *
	 *   A checked form removes the facts its lost rules find (analysis/theory/query.ts lostFacts), each a candidate the
	 *   write may withdraw checked at the fact against the definition as it stands, by its whole heading, which S's key
	 *   leads, one probe of its index:
	 *
	 *     DELETE FROM <S> AS r1 USING (<S's row at each fact lost, by a probe of its key>) AS r<i> (c1)
	 *       WHERE r1.ctid = r<i>.c1
	 *
	 *   A monotone form re-derives, as a unit form does, the units the rows the transaction removed of a mutable holder
	 *   touch; over closed holders alone it reads no removed row, which only a data step has, whose bracket refills S
	 *   (physical/ddl/recheck.ts). Exact: after the removal S holds the facts of its definition at COMMIT that it held
	 *   before, and the insert adds every fact the definition gained, by S's key, the definition's.
	 *
	 * A stored relation that reads relations of sealed units by reference reads them at the keys its units' rows name,
	 * closed: a data step that removes or rewrites one of their rows is followed by its bracket's re-check, which makes S
	 * its definition's rows again (physical/ddl/recheck.ts), so no call reads a reference's removed rows.
	 *
	 * A statement over rows provably none (Compiled `empty`: a definition that joins a closed relation of no row, as a
	 * roster of no rubric use leaves qti-pie's rubric operands) is never emitted, a part left with no statement is no
	 * call, and an upkeep left with no call is no block: what a write changes of it is nothing, at every write.
	 */
	const upkeepBlock = (u: StoredUpkeep): ReadonlyArray<Judged> => {
		const label = `stored relation ${u.relation} over the rows a transaction wrote`
		const display = `the upkeep of stored relation ${u.relation}`
		const deltas = (name: string, side: DeltaSide): DeltaRelation | undefined => {
			const t = tableOf(name)
			return t === undefined ? undefined : sessionDelta(t, side)
		}
		const table = b.names.relation(u.relation)
		const columnOf = (field: string): string => b.names.column(u.relation, field)
		const kept = b.model.theory.relations[u.relation]
		if (kept?.kind !== "stored") {
			defect(`stored relation ${u.relation}, a stored derived relation of the theory's`)
		}
		const justification = {
			kind: "enforcement",
			of: kept.name
		} as const satisfies Requester["justification"]
		/** S's row type, its table's, whose fields are S's heading's in its order (physical/derived/objects.ts viewObjects). */
		const rowType: Extract<TypeRef, { readonly kind: "named" }> = {
			kind: "named",
			schema: installedTypes(table.schema),
			name: table.name,
			typmod: [],
			array: false
		}
		/**
		 * S's deleter (physical/ddl/tid-delete.ts), every removal of S's rows its upkeep makes, and a load's refill's,
		 * calling it: installed once, beside the upkeep's parts.
		 */
		const deleter = objectName(b.schema, b.name(tidDeleterIdentity(u.relation)))
		b.add(
			{
				kind: "lawFunction",
				ident: b.qualified("function", tidDeleterIdentity(u.relation)),
				ddl: [
					tidDeleterFunction(
						deleter,
						table,
						rowType,
						mapNonEmpty(kept.primary.fields, (f) => columnOf(f.name))
					),
					revokeExecute(deleter, [{ ...rowType, array: true }])
				],
				reasons: [enforcement(`derived relation ${u.relation}`)],
				phase: "validate"
			},
			[tableNode(b, kept)]
		)
		/** S as its upkeep measures and deletes the rows it changes (DerivedMeasure). */
		const derivedMeasure: DerivedMeasure = {
			measured: {
				relation: u.relation,
				key: mapNonEmpty(kept.primary.fields, (f) => canonicalKey(columnOf(f.name), f.type, b.names.codes)),
				heading: mapNonEmpty(kept.heading, (f) => ({ column: columnOf(f.name) }))
			},
			table,
			row: rowType,
			deleter,
			secret: objectName(b.schema, identifierOf(identity.judgeSecret()))
		}
		/** The generated column a derived table of `n` columns names its i-th, c<i+1>. */
		const columnsAt = (n: number): ReadonlyArray<string> =>
			Array.from({ length: n }, (_, i) => `c${i + 1}`)
		/**
		 * The INSERT of `rows`, a query delivering S's fields `heading` in order, each row S's key does not already hold:
		 * every name `rows` defines its own, its rows r<n+1>, the probe of S at each row's key r<n+2> and its row r<n+3>.
		 * A plain INSERT, no ON CONFLICT: the judge borrows S's unit exclusively at every key the transaction wrote before
		 * any upkeep runs (`judgeBorrows`), and S's key leads with its unit, so its statement's snapshot holds every row of
		 * S at the keys it inserts, and a row S holds there is withheld by the probe of S's primary key at the row's key,
		 * one index probe a row (FromSource `probe` by key, LIMIT 1 in a LATERAL, never an anti join PostgreSQL may plan as a
		 * hash of S whole). So each row it adds is one heap record, with no speculative token, no pre-check of S's key's
		 * index and no HEAP_CONFIRM (PostgreSQL 19 nodeModifyTable.c ExecInsert, heapam.c heap_finish_speculative), which
		 * ON CONFLICT DO NOTHING wrote for every row. The definition's rows are a set whose key it proves, so no two of them
		 * share a key. At units S holds no row of (UnitsAt `fresh`, a founded form's), no row is withheld and no probe is
		 * written: what a provable check would find is nothing, so it emits nothing.
		 */
		const inserting = (
			rows: OperandSelect,
			heading: NonEmptyReadonlyArray<string>,
			units: UnitsAt
		): Insert => {
			const at = lastNumbered(rows)
			const rowsAlias = `r${at + 1}`
			const inner = `r${at + 2}`
			const probed = `r${at + 3}`
			const rowColumn = (field: string): Expr =>
				col(
					rowsAlias,
					`c${defined(
						heading.findIndex((h) => h === field) + 1 || undefined,
						`${u.relation}'s key field ${field} in its definition's heading`
					)}`
				)
			const [first] = kept.primary.fields
			const held: FromSource = {
				kind: "probe",
				table,
				inner,
				by: {
					kind: "key",
					columns: kept.primary.fields.map((f) => ({
						key: { kind: "column", column: columnOf(f.name) },
						value: rowColumn(f.name),
						schema: operatorSchemaOf(b.names, f.type)
					}))
				},
				filter: [],
				columns: [{ read: columnOf(first.name), as: "c1" }],
				alias: probed
			}
			return {
				kind: "insert",
				with: { kind: "none" },
				table,
				alias: { kind: "table" },
				onConflict: { kind: "none" },
				returning: [],
				columns: heading.map(columnOf),
				source: {
					kind: "query",
					query: provedSelect(
						"keyed",
						heading.map((_, i) => ({
							expr: col(rowsAlias, `c${i + 1}`),
							name: { kind: "derived" }
						})),
						[derived(namedQuery(rows, columnsAt(heading.length)), rowsAlias, false)],
						units === "fresh"
							? []
							: [
									notExists(writtenSublink, () =>
										simpleSelect(
											[{ expr: lit.int(1, types.integer), name: { kind: "derived" } }],
											[held],
											[]
										)
									)
								]
					)
				}
			}
		}
		/** The heading a lowered query of S's delivers, every field of S's, at least one. */
		const headingOf = (compiled: Rows): NonEmptyReadonlyArray<string> => {
			const heading = compiled.heading
			if (!isNonEmpty(heading)) {
				defect(`stored relation ${u.relation}'s definition, which delivers at least one field`)
			}
			return heading
		}
		/** The INSERT of `rows`, read from the arrays of the selections of the deltas it reads (deltas.ts headed), none
		 * where its rows are provably none (Compiled `none`). */
		const insertingRows = (rows: Compiled, units: UnitsAt): ReadonlyArray<Insert> =>
			rows.kind === "none"
				? []
				: [inserting(headed(rows.statement, selections), headingOf(rows), units)]
		/**
		 * The removal of S's rows at the tuple ids `tids` selects, its query read as every judged statement reads a delta
		 * (`headed`), each id once (`unitBody`, `checkedBody`), under `ids`: one DELETE of S at each id,
		 *
		 *   DELETE FROM <S> AS r1 USING (<tids>) AS <ids> (c1) WHERE r1.ctid = <ids>.c1
		 *
		 * whose target the binding reads at the tid its condition states, one heap fetch a row by a TID condition of its
		 * scan, nested in the ids' read (sql/bind.ts Binder `written`), as its advice holds it, so its plan is the ids'
		 * rows each fetched, whatever PostgreSQL estimates of how many there are: never a Hash Join over a Seq Scan of S,
		 * nor `r1.ctid = ANY (ARRAY(<tids>))` as a Seq Scan of S filtered by an array whose length it guesses, all 1,370
		 * rows of Forward's table read beside 1,370 packages at a founding write whose bound was 12, before a founded
		 * upkeep removed nothing (`foundedBody`; test/pg/derived/upkeep-bound holds the removal's bound).
		 *
		 * What bounds it: the ids are those of S's rows at the write's units (or at the facts it withdraws), each found by
		 * a probe of S's key at a row of the delta (the binding's), so the DELETE fetches each such row and no other,
		 * however many S holds.
		 */
		const removal = (rows: Select): Removal => ({
			kind: "dropped",
			rows: namedQuery(headed(rows, selections), ["c1"])
		})
		/** S's row read under `alias` as a value of its row type, the row a removal hands S's deleter. */
		const storedRow = (alias: string): Expr =>
			composite(
				mapNonEmpty(kept.heading, (f) => col(alias, columnOf(f.name))),
				rowType
			)
		/** A unit form's and a founded form's requester: their reads stand in the stored relation's unit, each request
		 * led by its unit's key (`unitLead`). */
		const unitRequester: Requester = {
			justification,
			unit: u.stored.unit,
			references: u.stored.references,
			display
		}
		/** The definition's rows at the units a write wrote as `judged` reads them (UnitForm and FoundedForm `judged`,
		 * FoundedForm `fresh`), lowered as every judged read is. */
		const unitRows = (form: UnitForm | FoundedForm, judged: InferredQuery): Compiled =>
			loweredJudged(
				b,
				catalog,
				judged,
				definedAt(b.columns, form.definitionOf),
				label,
				u.loc,
				deltas,
				"units"
			)
		/**
		 * A founded form's needs (analysis/theory/unit.ts FoundingNeeds) as the selections its call reads (CallNeeds): each
		 * required occurrence's region rule read as the region reads it, the one selection of its holder's added side it
		 * reads; one lowered to no row needing nothing, a weaker need.
		 */
		const foundedNeeds = (needs: FoundingNeeds): CallNeeds =>
			needOver(needs, (occurrence): CallNeeds => {
				const read = judgedStatement(
					b,
					catalog,
					occurrence,
					b.columns,
					label,
					u.loc,
					deltas,
					selections,
					"units"
				)
				return read.kind === "none"
					? noNeed
					: allOf(selections.readIn(read.statement).map((of) => ({ kind: "holds", of })))
			})
		/**
		 * A founded form's statement at fresh units (analysis/theory/unit.ts FoundedForm): the definition's rows at the
		 * units the run touched, inserted, nothing removed, since no stored row stands at a fresh unit.
		 */
		const foundedBody = (form: FoundedForm): PartStatements => ({
			by: unitRequester,
			removals: [],
			additions: insertingRows(unitRows(form, form.fresh), "fresh")
		})
		const unitBody = (form: UnitForm | FoundedForm): PartStatements => {
			const units = loweredJudged(b, catalog, form.region, b.columns, label, u.loc, deltas, "units")
			const rows = unitRows(form, form.judged)
			if (units.kind === "none" || rows.kind === "none") {
				return { by: unitRequester, removals: [], additions: [] }
			}
			const heading = headingOf(rows)
			const unitNames = lastNumbered(units.statement)
			const rowNames = lastNumbered(rows.statement)
			/** The DELETE's names: S r1, the region's own past it, the region r<u+2>, the definition's past that, then
			 * its rows r<u+r+3>, S at a unit r<u+r+4>, the ids r<u+r+5>. */
			const regionAlias = `r${unitNames + 2}`
			const foundAlias = `r${unitNames + rowNames + 3}`
			const seekAlias = `r${unitNames + rowNames + 4}`
			/**
			 * The tuple ids of the stored rows at the units that no row of the definition there agrees with at every
			 * field, each once: S read at each written unit's values of its unit key, which the binding makes a probe of
			 * S's key per unit (sql/bind.ts Binder `probeEntry`, a read driven by the region's row), whatever PostgreSQL
			 * estimates of the units, the rows the write's units reach and no other.
			 */
			const stale = select(
				distinctCore(
					[{ expr: storedRow(seekAlias), name: { kind: "derived" } }],
					[
						derived(
							namedQuery(shifted(units.statement, 1), columnsAt(units.heading.length)),
							regionAlias,
							false
						),
						{ kind: "table", table, alias: seekAlias }
					],
					[
						...mapNonEmpty(u.stored.fields, (field, j) =>
							eq(col(seekAlias, columnOf(field)), col(regionAlias, `c${j + 1}`))
						),
						notExists(writtenSublink, () =>
							simpleSelect(
								[],
								[
									derived(
										namedQuery(shifted(rows.statement, unitNames + 2), columnsAt(heading.length)),
										foundAlias,
										false
									)
								],
								[
									and(
										mapNonEmpty(heading, (field, i) =>
											eq(col(seekAlias, columnOf(field)), col(foundAlias, `c${i + 1}`))
										)
									)
								]
							)
						)
					]
				)
			)
			return {
				by: unitRequester,
				removals: [removal(stale)],
				additions: [inserting(headed(rows.statement, selections), heading, "standing")]
			}
		}
		/** A delta form's requester: its reads are a probe's, led by no unit, each a lookup by the columns bound before it. */
		const deltaRequester: Requester = {
			justification,
			unit: "probed",
			references: u.stored.references,
			display
		}
		/**
		 * A checked form's removal of the facts a write withdraws (analysis/theory/upkeep.ts CheckedLoss), each lost
		 * rule's row a fact of S's heading, S's row at each read by every field, which the binding makes a probe of S's
		 * key per fact (sql/bind.ts Binder `probeEntry`), and the rows deleted at their tuple ids (`removal`); its names,
		 * the facts r<l+2>, S r<l+3>, the ids r<l+4>:
		 *
		 *   DELETE FROM <S> AS r1 USING (SELECT DISTINCT r3.ctid FROM (<the facts lost>) AS r2 (c1, …), <S> AS r3
		 *       WHERE r3.<f1> = r2.c1 AND …) AS r4 (c1)
		 *     WHERE r1.ctid = r4.c1
		 *
		 * So S is read once per lost fact by its key, which leads the fields, whatever PostgreSQL estimates of the facts.
		 */
		const checkedBody = (form: CheckedLoss): PartStatements => {
			const lost = loweredJudged(b, catalog, form.query, b.columns, label, u.loc, deltas, "units")
			if (lost.kind === "none") {
				return { by: deltaRequester, removals: [], additions: [] }
			}
			const fact = headingOf(lost)
			const names = lastNumbered(lost.statement)
			const lostAlias = `r${names + 2}`
			const rowAlias = `r${names + 3}`
			/** The tuple ids of S's rows at the facts lost, each once (two candidates of one fact find one row): S read at
			 * each fact by every field, which the binding makes a probe of S's key per fact (sql/bind.ts Binder
			 * `probeEntry`). */
			const rows = select(
				distinctCore(
					[{ expr: storedRow(rowAlias), name: { kind: "derived" } }],
					[
						derived(
							namedQuery(shifted(lost.statement, 1), columnsAt(fact.length)),
							lostAlias,
							false
						),
						{ kind: "table", table, alias: rowAlias }
					],
					[
						and(
							mapNonEmpty(fact, (field, i) =>
								eq(col(rowAlias, columnOf(field)), col(lostAlias, `c${i + 1}`))
							)
						)
					]
				)
			)
			return {
				by: deltaRequester,
				removals: [removal(rows)],
				additions: []
			}
		}
		/**
		 * The call of the upkeep's `part` (identity.storedUpkeep) over `statements`, its removals, then its additions
		 * (PartStatements), each in its order, its reads the deltas of the selections they read (`callOf`): run where its
		 * part's condition on it holds (CallRuns), so a write that meets none of them runs, compiles and plans none of the part. A part
		 * of no statement, each of its statements over rows provably none (Compiled `empty`), does nothing at every write:
		 * it is no call.
		 */
		const neededCall = (
			part: UpkeepPart,
			statements: PartStatements,
			runs: CallRuns
		): ReadonlyArray<JudgedCall> => {
			const removed = statements.removals.map((r) => removing(derivedMeasure, r))
			const body = [
				...removed.flatMap((r) => r.statements),
				...statements.additions.flatMap((statement) =>
					measuredWrite(derivedMeasure, statement, "__derived_rows", "__derived_row")
				)
			]
			if (!isNonEmpty(body)) {
				return []
			}
			const asked: Asked = {
				by: statements.by,
				body: { declare: [...removed.flatMap((r) => r.declare), ...derivedDeclarations()], body }
			}
			const what = `the ${part} part of the upkeep of stored relation ${u.relation}`
			const [first, ...rest] = [
				...new Map(
					selections.readBy(asked.body.body).map((s) => [s.delta.name, s.delta] as const)
				).values()
			]
			return [
				callOf(
					(params) => identity.storedUpkeep(u.relation, part, params),
					[defined(first, `${what}, at least one statement over a delta`), ...rest],
					asked,
					what,
					runs
				)
			]
		}
		/** The call of the upkeep's `part` over `statements`, run where a selection it takes holds a row (`neededCall`). */
		const partCall = (part: UpkeepPart, statements: PartStatements): ReadonlyArray<JudgedCall> =>
			neededCall(part, statements, { kind: "any" })
		/**
		 * A delta form's calls, the gain's alone where its loss is closed (ClosedLoss): the facts a write withdraws, read from the sides it removed (and a negated holder's it
		 * added), then the facts it gains, read from the sides it added (and a negated holder's it removed), each run where
		 * its own sides hold a row. One call of both ran the removal's statements wherever the gain's ran (`partBody`).
		 * The gain follows the removal: a fact the write changed at one key of S is one removed and another inserted
		 * there, the insert a conflict on S's key while the removed fact stands.
		 */
		const deltaCalls = (form: DeltaForm): ReadonlyArray<JudgedCall> => {
			const gained = judgedStatement(
				b,
				catalog,
				form.gained,
				b.columns,
				label,
				u.loc,
				deltas,
				selections,
				"units"
			)
			/** The removal's call, before the gain's; none for a closed loss, whose rows no write removes (ClosedLoss). */
			const lost = ((loss): ReadonlyArray<JudgedCall> => {
				switch (loss.kind) {
					case "checked":
						return partCall("lost", checkedBody(loss))
					case "unit":
						return partCall("lost", unitBody(loss))
					case "closed":
						return []
				}
			})(form.lost)
			return [
				...lost,
				...partCall("gained", {
					by: deltaRequester,
					removals: [],
					additions:
						gained.kind === "none"
							? []
							: [inserting(gained.statement, headingOf(gained), "standing")]
				})
			]
		}
		/**
		 * A counted form's call (analysis/theory/upkeep.ts CountedForm): each group's net change, its rows a write added
		 * there less those it removed, every group whose change is none dropped (`change`), applied to S at each group by
		 * one probe of S's key. Each group S holds is taken out, its row deleted and kept in `__taken` at its count moved
		 * by its change; each group the zero arm loses is deleted where its count is zero; each group taken is put back
		 * at its new count where that is above zero; each group S does not hold is inserted at its change, a conflict on
		 * S's key where S held it and it was put back; and each group the zero arm gains is inserted at zero, one the
		 * change left at zero among them, a conflict where S holds it or the change's insert took it. Each statement reads
		 * the written rows once and probes a key at each, never the written rows again at each row it reads: a put back
		 * that read the groups a removal left at each row taken, to keep the zero arm's, read k² rows at a write of k
		 * rows. No row is moved in place (PartStatements): every delete runs before every insert, so each row an
		 * insert meets is one the part leaves S, and a key of a law over S is checked against the state the part leaves.
		 * An attempt of an item moved from one child to another, under a key at the item alone, leaves the first child's
		 * group at zero and inserts the second's; a write that swaps two children's counts, under a key at the count,
		 * takes both out before it puts either back, where an UPDATE of both moved the first to the count the second
		 * still held. A group S does not hold holds no row of the counted relation, so no removal stands there and its
		 * change is a count of rows added, above zero. The change's names, the added rows' r<a+2>, the removed rows' past
		 * them, their union's and the change's past those, the rows taken past the change's:
		 *
		 *   <change> := SELECT r<x>.c1, …, sum(r<x>.c<k>)::bigint FROM (SELECT r<a+2>.c<j1>, …, r<a+2>.c<n> FROM (<each
		 *     group's added rows counted>) AS r<a+2> (c1, …) UNION ALL SELECT r<r>.c<j1>, …, -r<r>.c<n> FROM (<each group's
		 *     removed rows counted>) AS r<r> (c1, …)) AS r<x> (c1, …) GROUP BY r<x>.c1, … HAVING sum(r<x>.c<k>) <> 0
		 *   WITH r<d+1> AS (DELETE FROM <S> AS r1 USING (<change>) AS r<d> (c1, …) WHERE r1.<g1> = r<d>.c1 AND …
		 *       RETURNING (r1.<f1>, …, r1.<n> + r<d>.c<k>, …)::<S> AS c1)
		 *     SELECT coalesce(array_agg(r<d+2>.c1), '{}'::<S>[]) FROM r<d+1> AS r<d+2> INTO __taken
		 *   DELETE FROM <S> AS r1 USING (SELECT DISTINCT r<s>.ctid FROM (<the groups the zero arm lost>) AS r<l> (c1, …),
		 *       <S> AS r<s> WHERE r<s>.<g1> = r<l>.c<j1> AND … AND r<s>.<n> = 0) AS r<i> (c1)
		 *     WHERE r1.ctid = r<i>.c1
		 *   INSERT INTO <S> (<g1>, …, <n>) SELECT … FROM (SELECT r1.<g1>, …, r1.<n> FROM unnest(__taken) AS r1
		 *       WHERE r1.<n> > 0) AS … WHERE NOT EXISTS (<S at its key>)
		 *   INSERT INTO <S> (<g1>, …, <n>) SELECT … FROM (SELECT r<d>.c1, …, r<d>.c<k> FROM (<change>) AS r<d> (c1, …)
		 *     WHERE r<d>.c<k> > 0) AS … WHERE NOT EXISTS (<S at its key>)
		 *   INSERT INTO <S> (<g1>, …, <n>) SELECT r.* FROM (<the groups the zero arm gains, at zero>) AS r
		 *     WHERE NOT EXISTS (<S at its key>)
		 *
		 * The rows taken are a statement's of their own, its INSERT a later one: the sub-statements of one statement run
		 * together, an INSERT reading a DELETE's RETURNING through its CTE as the DELETE runs, so it could put a row back
		 * before the DELETE took the row of the count it takes. So S's count at each group is its rows' as the transaction
		 * leaves them, the stored count its rows' before it and the change the difference, S holds each group the zero arm
		 * derives at zero, and a group whose rows a write left as many as they were is never written: its stored row
		 * stays, and no watch of it hears a change. Over a closed relation, which no served write removes a row of, the
		 * change is the added rows' alone, above zero, and no group is deleted.
		 */
		const countedCalls = (form: CountedForm): ReadonlyArray<JudgedCall> => {
			const count = columnOf(form.count)
			const lowered = (query: InferredQuery): Compiled =>
				loweredJudged(b, catalog, query, b.columns, label, u.loc, deltas, "units")
			/** The column c<i+1> a lowered query of heading `heading` delivers `field` at. */
			const at = (heading: NonEmptyReadonlyArray<string>, field: string): string => {
				const i = heading.indexOf(field)
				if (i < 0) {
					defect(`the field ${field} of stored count ${u.relation}, among its rows' heading`)
				}
				return `c${i + 1}`
			}
			const width = form.groups.length + 1
			const changeColumn = `c${width}`
			/** Each group's counted rows of `compiled`, shifted past `by` names and read under `alias`, each count negated
			 * where `sign` is "-": its group's fields and its count, in the groups' order. */
			const signed = (
				compiled: Rows,
				by: number,
				alias: string,
				sign: "+" | "-"
			): OperandSelect => {
				const heading = headingOf(compiled)
				const n = col(alias, at(heading, form.count))
				return operandSelect(
					core(
						[
							...form.groups.map((g, i) => targetAs(col(alias, at(heading, g)), `c${i + 1}`)),
							targetAs(sign === "+" ? n : { kind: "negate", expr: n }, changeColumn)
						],
						[
							derived(
								namedQuery(shifted(compiled.statement, by), columnsAt(heading.length)),
								alias,
								false
							)
						],
						[]
					)
				)
			}
			/**
			 * The change's arms: each group's counted rows a write added, and those it removed, negated, each shifted past
			 * the names of the arms before it, their names counted by `armNames`. An arm whose rows are provably none (Compiled
			 * `none`) is none of them, as the removed rows' are where no write removes a row of the counted relation.
			 */
			const { arms, names: armNames } = (
				[
					{ rows: lowered(form.added), sign: "+" },
					{
						rows: form.removed === "closed" ? { kind: "none" } : lowered(form.removed),
						sign: "-"
					}
				] satisfies ReadonlyArray<{ readonly rows: Compiled; readonly sign: "+" | "-" }>
			).reduce<{ readonly arms: ReadonlyArray<OperandSelect>; readonly names: number }>(
				(sofar, { rows, sign }) => {
					if (rows.kind === "none") {
						return { arms: sofar.arms, names: sofar.names + 1 }
					}
					const named = lastNumbered(rows.statement)
					return {
						arms: [...sofar.arms, signed(rows, sofar.names, `r${sofar.names + named + 1}`, sign)],
						names: sofar.names + named + 1
					}
				},
				{ arms: [], names: 1 }
			)
			/**
			 * The change's rows taken, put back and inserted, over the union of its arms, its names past theirs (`armNames`).
			 */
			const applying = (
				unioned: OperandSelect
			): { readonly taken: Removal; readonly restored: Insert; readonly inserted: Insert } => {
				const unionAlias = `r${armNames + 1}`
				const changeAlias = `r${armNames + 2}`
				const sum = call("sum", [col(unionAlias, changeColumn)])
				const groupColumns = form.groups.map((_, i) => col(unionAlias, `c${i + 1}`))
				const change = select({
					...grouped(
						core(
							[
								...groupColumns.map((c, i) => targetAs(c, `c${i + 1}`)),
								targetAs(cast(sum, types.bigint), changeColumn)
							],
							[derived(namedQuery(unioned, columnsAt(width)), unionAlias, false)],
							[]
						),
						groupColumns
					),
					having: [binary("<>", sum, lit.int(0, types.bigint))]
				})
				const changeItem = derived(namedQuery(change, columnsAt(width)), changeAlias, false)
				const changed = col(changeAlias, changeColumn)
				/** S's row at each group of the change read under `alias`. */
				const atGroups = (alias: string): NonEmptyReadonlyArray<Expr> =>
					mapNonEmpty(form.groups, (g, i) =>
						eq(col(alias, columnOf(g)), col(changeAlias, `c${i + 1}`))
					)
				/** S's row type, its table's, whose fields are S's heading's in its order (physical/derived/objects.ts
				 * viewObjects): the type of each row the change takes out of S, `__taken` an array of them. */
				const row = {
					kind: "named",
					schema: installedTypes(table.schema),
					name: table.name,
					typmod: []
				} as const
				const takenVariable: PlDeclaration = { name: "__taken", type: { ...row, array: true } }
				/** Each group of the change S holds, its row deleted and kept in `__taken` at its count moved by its change,
				 * every field of S's in its order. */
				const taken: Removal = {
					kind: "kept",
					rows: namedQuery(
						simpleSelect(
							[
								target(
									composite(
										mapNonEmpty(kept.heading, (f) =>
											f.name === form.count
												? binary("+", col("r1", count), changed)
												: col("r1", columnOf(f.name))
										),
										{ ...row, array: false }
									)
								),
								target(storedRow("r1"))
							],
							[
								derived(
									namedQuery(headed(change, selections), columnsAt(width)),
									changeAlias,
									false
								),
								{ kind: "table", table, alias: "r1" }
							],
							atGroups("r1")
						),
						["c1", "c2"]
					),
					into: takenVariable,
					alias: `r${armNames + 4}`
				}
				const heading = appendNonEmpty(form.groups, form.count)
				/** Each row taken put back, read under r1, where its count is above zero: one the change left at zero stays
				 * dropped, put back at zero by the zero arm's insert alone, where the zero arm's relation holds a row of it
				 * (CountedForm `zeros`). */
				const restored = inserting(
					operandSelect(
						core(
							heading.map((f, i) => targetAs(col("r1", columnOf(f)), `c${i + 1}`)),
							[
								{
									kind: "function",
									call: call("unnest", [{ kind: "plVar", name: takenVariable.name }]),
									alias: "r1",
									columns: { kind: "named", names: [], ordinality: false },
									lateral: false,
									rows: "operand"
								}
							],
							[gt(col("r1", count), lit.int(0, types.bigint))]
						)
					),
					heading,
					"standing"
				)
				const inserted = inserting(
					headed(
						select(
							provedCore(
								"keyed",
								heading.map((_, i) => targetAs(col(changeAlias, `c${i + 1}`), `c${i + 1}`)),
								[changeItem],
								[gt(changed, lit.int(0, types.bigint))]
							)
						),
						selections
					),
					heading,
					"standing"
				)
				return { taken, restored, inserted }
			}
			/** None where the change is provably none: no arm stands (`arms`). */
			const [first, second, ...more] = arms
			const applied =
				first === undefined
					? []
					: [
							applying(
								second === undefined
									? first
									: operandSelect({
											kind: "setOp",
											op: "UNION ALL",
											rows: "operand",
											arms: [first, second, ...more]
										})
							)
						]
			/** The groups the zero arm loses (CountedForm `emptied`), lowered once, none without a zero arm, where no write
			 * removes a row of its relation, or where they are provably none. */
			const left = (
				form.emptied === "nonzero" || form.emptied === "closed" ? [] : [lowered(form.emptied)]
			).flatMap((l) => (l.kind === "none" ? [] : [l]))
			/** Each S row at a group the zero arm lost whose count is zero deleted: S read at each by its key. */
			const emptied = (groupsLeft: Rows): Removal => {
				const heading = headingOf(groupsLeft)
				const names = lastNumbered(groupsLeft.statement)
				const leftAlias = `r${names + 2}`
				const heldAlias = `r${names + 3}`
				return removal(
					select(
						distinctCore(
							[{ expr: storedRow(heldAlias), name: { kind: "derived" } }],
							[
								derived(
									namedQuery(shifted(groupsLeft.statement, 1), columnsAt(heading.length)),
									leftAlias,
									false
								),
								{ kind: "table", table, alias: heldAlias }
							],
							[
								...mapNonEmpty(form.groups, (g) =>
									eq(col(heldAlias, columnOf(g)), col(leftAlias, at(heading, g)))
								),
								eq(col(heldAlias, count), lit.int(0, types.bigint))
							]
						)
					)
				)
			}
			const zeros = form.zeros === "nonzero" ? form.zeros : lowered(form.zeros)
			return partCall("units", {
				by: deltaRequester,
				removals: [...applied.map((a) => a.taken), ...left.map(emptied)],
				additions: [
					...applied.flatMap((a) => [a.restored, a.inserted]),
					...(zeros === "nonzero" ? [] : insertingRows(zeros, "standing"))
				]
			})
		}
		const calls = ((form): ReadonlyArray<JudgedCall> => {
			switch (form.kind) {
				case "unit":
					return partCall("units", unitBody(form))
				case "founded":
					return [
						...neededCall("founded", foundedBody(form), {
							kind: "fresh",
							sealed: { unit: form.unit, keyed: form.keyed },
							needs: foundedNeeds(form.needs)
						}),
						...neededCall("units", unitBody(form), {
							kind: "settled",
							sealed: { unit: form.unit, keyed: form.keyed }
						})
					]
				case "counted":
					return countedCalls(form)
				case "delta":
					return deltaCalls(form)
			}
		})(u.form)
		return isNonEmpty(calls)
			? [
					{
						reasons: [enforcement(`derived relation ${u.relation}`)],
						relations: [...new Set([...u.reads.map((r) => r.relation), ...u.stored.references])],
						order: u.relation,
						writes: tableOf(u.relation)?.sides.map((s) => s.delta) ?? [],
						calls
					}
				]
			: []
	}
	/**
	 * The table of `name`, an ordinary or a stored derived relation `rule`'s law reads, none for any other: whether its
	 * writes break the rule or a sibling's cover spares them (RuleTrigger `tables`, `covered`), its rows are rows the
	 * check over every row reads, so the check is the same whatever the probes read.
	 */
	const readTable = (rule: RuleTrigger, name: string): TheoryTable | undefined => {
		const relation = b.model.theory.relations[name]
		return rule.law.reads.has(name) &&
			(relation?.kind === "relation" || relation?.kind === "stored")
			? relation
			: undefined
	}
	/**
	 * A Delta node of a rule's check over every row (`everyRowCheck`), as the transaction that writes every row into an
	 * installation that holds none leaves it: the added side of a table the rule reads, every row of its relation's own
	 * table, each field of its heading in its column; the removed side, nothing.
	 */
	const everyRow =
		(rule: RuleTrigger) =>
		(name: string, side: DeltaSide): DeltaRelation | undefined => {
			const relation = readTable(rule, name)
			if (relation === undefined || side === "met") {
				return undefined
			}
			const table = b.names.relation(name)
			return side === "removed"
				? { kind: "empty" }
				: {
						kind: "table",
						table: objectName(table.schema, table.name),
						columns: relation.heading.map((f) => ({ field: f.name, column: f.column }))
					}
		}
	/**
	 * The check of `rule` over every row, the one the migration that adds the rule, or changes it or a definition it
	 * reads, runs once (deploy/snapshot/violation.ts lawChecks): the judge's own statements over the transaction that
	 * writes every row into an installation that holds none (`everyRow`), a probed rule's the probes of the facts its
	 * breaking side's arms add (analysis/theory/query.ts everyRowProbe), a whole rule's its violation query itself, every
	 * unit being written (WholeRule `everyRow`), each lowered as the judge lowers its statements (`judgedStatement`): one
	 * chain of lookups from the rows it starts at, every lookup one the judge's statements request an index for, so no
	 * estimate PostgreSQL makes, with statistics or none, turns the check into a join of derived relations it plans apart
	 * and joins by their estimates, a nested loop over one's rows for each of another's. The statements are one query,
	 * their rows UNION ALL.
	 */
	const everyRowCheck = (rule: RuleTrigger): EveryRowCheck => {
		const r = rule.rule
		const label = `rule ${rule.law.named.display} over every row`
		const stored = (name: string): boolean => readTable(rule, name) !== undefined
		/** The installed tables of `relations`, each an ordinary relation's; none where one is a stored derived relation,
		 * whose table its fill writes. */
		const tablesOf = (relations: NonEmptyReadonlyArray<string>): EveryRowStarts =>
			relations.every((name) => b.model.theory.relations[name]?.kind === "relation")
				? {
						kind: "tables",
						tables: mapNonEmpty(relations, (name) => {
							const t = b.names.relation(name)
							return objectName(t.schema, t.name)
						})
					}
				: { kind: "standing" }
		/** What the check reads (`everyRowCheck`): a whole rule's violation, a transition rule's over the transaction
		 * that installs it, which changes no row, so every delta its violation reads is empty and it finds none, and a
		 * probed rule's probes over every row; and the tables it starts from. */
		const over = ((): {
			readonly query: InferredQuery
			readonly deltas: (name: string, side: DeltaSide) => DeltaRelation | undefined
			readonly starts: EveryRowStarts
		} => {
			switch (r.kind) {
				case "whole":
					return {
						query: r.everyRow,
						deltas: everyRow(rule),
						starts: tablesOf(mapNonEmpty(r.unit.holders, (h) => h.relation))
					}
				case "transition":
					return {
						query: r.judged,
						deltas: noTransition,
						starts: tablesOf(r.relations)
					}
				case "contained":
				case "key":
				case "check":
					return {
						query: everyRowProbe(r, stored, rule.law.loc),
						deltas: everyRow(rule),
						starts: everyRowStarts(r, stored, tablesOf)
					}
			}
		})()
		const query = once((): OperandSelect =>
			headed(
				lowerJudged(b, catalog, over.query, b.columns, label, rule.law.loc, over.deltas, "every")
					.rows.statement,
				new DeltaSelections(b, [])
			)
		)
		return {
			starts: over.starts,
			query
		}
	}
	const checks = new Map(b.model.rules.map((rule) => [rule.law.id, everyRowCheck(rule)] as const))
	/** The judge's blocks that hold `rule`, by the one strategy its kind states. */
	const judgedBy = (rule: RuleTrigger): ReadonlyArray<Judged> => {
		const r = rule.rule
		switch (r.kind) {
			case "contained":
			case "key":
			case "check":
				return rule.tables.flatMap((rt) => probedBlocks(rule, r, rt))
			case "whole":
				return unitBlock(rule, r)
			case "transition":
				return transitionBlock(rule, r)
		}
	}
	/**
	 * Phase A's blocks, each stored relation's upkeep, each in its stratum: 0 where the upkeep reads no stored relation,
	 * else one past the stratum of each stored relation it reads, a holder or one it reads by reference (ir/unit.ts
	 * StoredUnit `references`), which the theory admits before it, a level below (analysis/theory/theory.ts `stored`), so
	 * its upkeep runs after theirs and reads their tables as this COMMIT leaves them, at the units their upkeeps' writes
	 * changed. A definition reads only the levels below its own, so no stratum waits on itself.
	 */
	const stratumOf = new Map<string, number>()
	const upkept = b.model.theory.upkeeps.flatMap((u) => {
		const below = [...u.reads.map((r) => r.relation), ...u.stored.references].flatMap(
			(relation) => {
				const at = stratumOf.get(relation)
				return at === undefined ? [] : [at + 1]
			}
		)
		const stratum = below.reduce((most, at) => Math.max(most, at), 0)
		stratumOf.set(u.relation, stratum)
		return upkeepBlock(u).map((block) => ({ stratum, block }))
	})
	/**
	 * The judge's borrows (core/certificate.ts Borrow `judge`): each unit a stored relation is kept under (ir/unit.ts
	 * StoredUnit `declared`), exclusively, at the key of every row the transaction wrote to a holder of it, an ordinary
	 * relation of that unit, on each side the judge captures of it (KeySite `delta`), each holder once however many
	 * stored relations it holds: a write of a holder no side of which is captured runs no upkeep. A stored relation
	 * another reads (`stratumOf`) changes only at the units its own holders' rows name, which the same unit's borrow
	 * holds, so no stored relation's side is a key site.
	 */
	const judgeBorrows = [
		...new Map(
			b.model.theory.upkeeps.flatMap((u) =>
				u.reads.flatMap((r) => {
					if (
						b.model.theory.relations[r.relation]?.kind === "stored" ||
						tableOf(r.relation) === undefined
					) {
						return []
					}
					const member = b.owned.unitOf.get(r.relation)
					if (member?.unit !== u.stored.declared.unit) {
						defect(
							`${r.relation}, a holder of stored relation ${u.relation}, sits in its unit ${u.stored.declared.unit}`
						)
					}
					return [[r.relation, member] as const]
				})
			)
		).values()
	]
		.toSorted((x, y) => compareStrings(x.relation, y.relation))
		.map((member): JudgeBorrow => ({
			lock: { kind: "unit", unit: member.unit },
			mode: "exclusive",
			at: "judge",
			keys: [{ kind: "delta", relation: member.relation }],
			fields: member.fields
		}))
	/**
	 * A lock kind's facts as the judge's borrows and their captures (`logged`) write them, literals: its class field
	 * (write/borrow/lock.ts classPrefix) and its rank, its place in the installation's lock order (InstallBuilder
	 * `order`, core/certificate.ts LockOrder), which holds every kind the judge borrows (analysis/isolation/borrows.ts
	 * judgeLocks) and ranks each served write's flight locks before its judge's. A capture writes only the class field,
	 * which no order moves.
	 */
	const lockTerms: LockTerms = (lock, fact) => {
		const facts = lockFacts(b.order, lock)
		return facts === undefined
			? defect(`the lock order holds no ${lockName(lock)}, a lock the judge borrows`)
			: lit.int(facts[fact], types.bigint)
	}
	/**
	 * The rank of the logged lock id `id`, read off its class (write/borrow/lock.ts classOfId): the rank of each class
	 * of the installation, by class from 1, a hole's past every rank, which no logged id is of.
	 */
	const loggedRank = (id: Expr): Expr => ({
		kind: "subscript",
		array: lit.text(`{${ranksByClass(b.order).join(",")}}`, arrayOf("bigint")),
		index: binary("+", cast(classOfId(id), types.integer), lit.int(1, types.integer))
	})
	/** Phase A's blocks stratum by stratum, and phase B's, every rule's blocks in trigger-name order, each stratum and
	 * the rules in parts of their own (`partsOf`), so every upkeep reads each stored relation below it, and every rule each
	 * stored relation, as the transaction leaves it: a stored relation read by reference among them, whose upkeep at a
	 * founding write the upkeeps above it read the rows of. */
	const upkeptStrata = [...Map.groupBy(upkept, (x) => x.stratum)]
		.toSorted(([x], [y]) => compareNumbers(x, y))
		.map(([stratum, blocks]) => ({ stratum, blocks: blocks.map((x) => x.block) }))
	const ruled = judgeHeld.flatMap(judgedBy).toSorted((x, y) => compareStrings(x.order, y.order))
	/** Each judged table's side by its delta's name: the side a part records the delta's rows of. */
	const sideOf = new Map(
		tables.flatMap((t) => t.sides.map((s) => [s.delta.name, { t, s }] as const))
	)
	const reasons: ReadonlyArray<PhysicalReason> = [
		enforcement(`the rules over queries of schema ${b.owned.name}`),
		...judgeHeld.map((rule) => ({ kind: "law" as const, law: rule.law.id }))
	]
	/** The tables of the stored relations among `names`, each once. */
	const tablesNamed = (names: ReadonlyArray<string>) =>
		[...new Set(names)].flatMap((name) => (b.model.relations.has(name) ? [b.table(name)] : []))
	const tablesOf = (rules: ReadonlyArray<RuleTrigger>) =>
		tablesNamed(rules.flatMap((rule) => [...rule.law.reads]))
	/**
	 * Each delta's row type (deltas.ts deltaRowType), by its delta's name: what every argument, variable and setting's text
	 * of the delta is an array of, its USAGE revoked from PUBLIC, so only the judge's definer names it.
	 */
	/** A delta's row type, made once (deltas.ts deltaRowType), its USAGE revoked from PUBLIC. */
	const rowTypeNode = (delta: RuleDelta, why: ReadonlyArray<PhysicalReason>): Node<"setup"> => {
		const create = deltaRowTypeCreate(b.schema, delta)
		return b.add(
			{
				kind: "rowType",
				ident: b.qualified("type", delta.ident),
				ddl: [create, revokedFromPublic(["ALL"], { kind: "TYPE", names: [create.name] })],
				reasons: why,
				phase: "setup"
			},
			[b.schemaNode]
		)
	}
	const rowTypes = new Map<string, Node<"setup">>(
		tables.flatMap((t) =>
			t.sides.map((s) => [s.delta.name, rowTypeNode(s.delta, reasons)] as const)
		)
	)
	for (const side of rowSides) {
		if (!rowTypes.has(side.delta.name)) {
			rowTypes.set(side.delta.name, rowTypeNode(side.delta, side.reasons))
		}
	}
	/** The row types of `deltas`, each once. */
	const typesOf = (deltas: ReadonlyArray<RuleDelta>): ReadonlyArray<Node<"setup">> =>
		[...new Set(deltas.map((d) => d.name))].map((name) =>
			defined(rowTypes.get(name), "a delta's row type")
		)
	/**
	 * The row probe of a table the rules its own row triggers hold read (plan.ts RuleHolder `rows`): one DEFERRABLE
	 * INITIALLY DEFERRED constraint trigger FOR EACH ROW on the table (identity.rowProbeTrigger), AFTER INSERT where a
	 * probe reads the side of news, AFTER DELETE where one reads the side of olds, and AFTER UPDATE of each column either
	 * side's image holds (its primary key and every column a probe reads there), running the table's row probe
	 * (identity.rowProbe) at COMMIT for that row alone, which fills each side's delta with the row its event wrote and
	 * calls each rule's block of each side it reads (identity.rowProbeBlock) where a selection the block takes holds a
	 * row:
	 *
	 *   CREATE OR REPLACE FUNCTION <schema>.<row probe of T>() RETURNS trigger ... SECURITY DEFINER AS $$
	 *   DECLARE <news> <news row type>[]; <olds> <olds row type>[]; <selections>...
	 *   BEGIN
	 *     IF TG_OP = 'INSERT' THEN <news> := ARRAY[NEW]; <olds> := '{}';
	 *     ELSIF TG_OP = 'UPDATE' THEN <news> := ARRAY[NEW] where its image moved, else '{}'; <olds> likewise of OLD;
	 *     ELSIF TG_OP = 'DELETE' THEN <news> := '{}'; <olds> := ARRAY[OLD]; END IF;
	 *     <each selection a block reads, made from its delta> (deltas.ts selectionsMade)
	 *     IF <a selection the block takes holds a row> THEN PERFORM <block>(<its selections>); END IF; ...
	 *     RETURN NEW;
	 *   END $$
	 *   CREATE CONSTRAINT TRIGGER "__row_probe" AFTER INSERT OR UPDATE OF <columns> OR DELETE ON T
	 *     DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION <schema>.<row probe of T>()
	 *
	 * One trigger a table, whatever the rules over it, so PostgreSQL queues one event for each row a statement wrote of
	 * it and fetches the row once when it fires, where a trigger of each rule fetched it once for each: a test referenced
	 * by 20 children read its deleted row's heap page 20 times (test/pg/laws/judged-containment's budget).
	 *
	 * A block is the judge's own probe of its rule's side (analysis/theory/query.ts probe), compiled as the judge compiles
	 * it (`compileProbe`), over the delta the row's event alone wrote, so its verdict at COMMIT is the judge's of a
	 * transaction that wrote that row, read on the state the transaction leaves: a probe of olds reads the source and the
	 * target as they stand, so a row lost and put back at its key leaves its sources met; a probe of news reads the row
	 * from its event, never from its table, and refuses only where the row still stands at COMMIT with the image it was
	 * written with (one seek of its primary key, after a probe that found it unmet), so a row written and then deleted or
	 * rewritten in the same transaction refuses nothing at its old image, its later event judging its new one. A write
	 * pays one fetch and one probe of each rule for each row its events wrote of a side the rule reads, the transaction
	 * no entry, no capture and no marker: every writer is held, a served write, direct SQL and a migration's data step
	 * alike, at COMMIT, or at the end of each statement once SET CONSTRAINTS ALL IMMEDIATE holds. An UPDATE that names a
	 * column of the image but keeps it wrote no row of the side, so its event probes nothing. Each block's bound plan
	 * states what its probe reads by index, which the installation asks as law-maintenance requests of its rule
	 * (`routineRequests`). It raises as the judge does (`raiseOf`), the rule's trigger name as its constraint and its
	 * table, which the classifier reads as the rule's law (model.ts constraints `trigger`).
	 */
	const addRowProbes = (
		relation: TheoryTable,
		held: NonEmptyReadonlyArray<{
			readonly rule: RuleTrigger
			readonly probed: ProbedRule
			readonly rt: RuleTable
		}>
	): void => {
		/** Whether a rule's probes read `side` of the table (RuleTable touches). */
		const reads = (side: ProbeSide): boolean =>
			held.some((h) => touchedOn(h.rt.touches, side) !== undefined)
		/** The delta of `side` the probes read of the table, none where none reads it. */
		const deltaAt = (side: DeltaSide): RuleDelta | undefined =>
			side === "met" || !reads(side)
				? undefined
				: rowSides.find((s) => s.relation.name === relation.name && s.side === side)?.delta
		/** The delta of `side` the probes read of the table, each of none or one. */
		const deltasAt = (side: "added" | "removed"): ReadonlyArray<RuleDelta> => {
			const delta = deltaAt(side)
			return delta === undefined ? [] : [delta]
		}
		const news = deltasAt("added")
		const olds = deltasAt("removed")
		const deltas = (name: string, side: DeltaSide): DeltaRelation | undefined => {
			const delta = name === relation.name ? deltaAt(side) : undefined
			return delta === undefined ? undefined : deltaRelation(relation, delta)
		}
		const record = (name: "NEW" | "OLD"): PlRecord => ({ kind: "plSpecial", name })
		const field = (name: "NEW" | "OLD", column: string): Expr => ({
			kind: "field",
			record: record(name),
			field: column
		})
		/** A row's image on `side`: its primary key's columns, then every other column a probe reads there. */
		const imageOf = (side: ProbeSide): NonEmptyReadonlyArray<string> => {
			const [first, ...rest] = mapNonEmpty(relation.primary.fields, (f): string => f.column)
			const read = [
				...new Set(held.flatMap((h) => columnsOf(relation, touchedOn(h.rt.touches, side) ?? [])))
			].toSorted(compareStrings)
			return [first, ...rest, ...read.filter((c) => c !== first && !rest.includes(c))]
		}
		const installed = b.names.relation(relation.name)
		/** That the row of news `selection` holds, the one its event wrote, stands at COMMIT with its image: one seek of
		 * the table's primary key. */
		const standing = (selection: DeltaSelection): Expr =>
			exists(writtenSublink, () =>
				simpleSelect(
					[],
					[
						{ kind: "table", table: installed, alias: "r1" },
						{
							kind: "function",
							call: call("unnest", [{ kind: "plVar", name: selection.variable }]),
							alias: "r2",
							columns: { kind: "named", names: [], ordinality: false },
							lateral: false,
							rows: "operand"
						}
					],
					mapNonEmpty(imageOf("added"), (c) => eq(col("r1", c), col("r2", c)))
				)
			)
		/** Each rule's block of each side it reads (identity.rowProbeBlock): its function, and the selections it takes. */
		const blocks = held.flatMap(({ rule, probed, rt }) =>
			(["added", "removed"] as const).flatMap((side) => {
				if (touchedOn(rt.touches, side) === undefined) {
					return []
				}
				const query = probe(probed, relation.name, side, proofs, rule.law.loc)
				if (query === undefined) {
					return []
				}
				const compiled = compileProbe(b, catalog, rule, relation, query, deltas, rowSelections)
				if (compiled.kind === "none") {
					return []
				}
				const raise = raiseOf(b, rule, relation)
				const [p0, ...ps] = rowSelections.readBy([whenFound(compiled.statement, [raise])])
				if (p0 === undefined) {
					return defect(
						`a row probe of ${rule.law.named.display} reads a delta of ${relation.name}`
					)
				}
				const params: NonEmptyReadonlyArray<DeltaSelection> = [p0, ...ps]
				const ofNews = params.find((p) => p.side === "added")
				const body: PlStatement = whenFound(
					compiled.statement,
					side === "added"
						? [
								{
									kind: "if",
									branches: [
										{
											condition: standing(
												defined(ofNews, "a block of news takes a selection of news")
											),
											body: [raise]
										}
									],
									else: []
								}
							]
						: [raise]
				)
				const named = identity.rowProbeBlock(
					installedTrigger(b.model, rule),
					rule.law.named,
					relation.name,
					side,
					params.map((p) => p.ident)
				)
				const fn = objectName(b.schema, b.name(named))
				const args = params.map((p) => ({
					name: p.variable,
					type: deltaArrayType(b.schema, p.delta)
				}))
				requesters.set(nameKey(fn), ruleRequester(rule))
				const node = b.add(
					{
						kind: "lawFunction",
						ident: b.qualified("function", named),
						ddl: [
							{
								kind: "createFunction",
								advice: noAdvice,
								language: "plpgsql",
								runsUnder: "closedPath",
								name: fn,
								params: args,
								returns: "void",
								volatility: "VOLATILE",
								parallel: "UNSAFE",
								security: "DEFINER",
								body: { declare: [], body: [body] }
							},
							revokeExecute(
								fn,
								args.map((a) => a.type)
							)
						],
						reasons: lawReasonOf(rule),
						phase: "validate"
					},
					[...tablesOf([rule]), ...typesOf(params.map((p) => p.delta))]
				)
				return [{ side, params, fn, node }]
			})
		)
		const [k0, ...ks] = blocks
		if (k0 === undefined) {
			return
		}
		const made = [
			...new Map(blocks.flatMap((k) => k.params.map((p) => [p.variable, p] as const))).values()
		].toSorted((x, y) => compareStrings(x.order, y.order))
		const own = made.filter((selection) => isNonEmpty(selection.conditions))
		const making = selectionsMade(b.schema, own)
		/** The side's deltas its record `name` fills: its row in each, none where the side holds no delta of the probes'. */
		const rowOf = (sided: ReadonlyArray<RuleDelta>, side: ProbeSide, name: "NEW" | "OLD") =>
			sided.map((delta) => eventRow(b.schema, delta, side, record(name)))
		const noRow = (sided: ReadonlyArray<RuleDelta>) =>
			sided.map((delta) => noEventRow(b.schema, delta))
		/** An UPDATE's row on `side`: its record where its image there moved, else none. */
		const moved = (
			sided: ReadonlyArray<RuleDelta>,
			side: ProbeSide,
			name: "NEW" | "OLD"
		): ReadonlyArray<PlStatement> =>
			sided.map((delta): PlStatement => ({
				kind: "if",
				branches: [
					{
						condition: compareRows(
							"<>",
							mapNonEmpty(imageOf(side), (c) => [field("OLD", c), field("NEW", c)] as const)
						),
						body: [eventRow(b.schema, delta, side, record(name))]
					}
				],
				else: [noEventRow(b.schema, delta)]
			}))
		const event = (op: "INSERT" | "UPDATE" | "DELETE", body: ReadonlyArray<PlStatement>) => {
			const [first, ...rest] = body
			return first === undefined
				? []
				: [
						{
							condition: eq({ kind: "plSpecial", name: "TG_OP" }, lit.text(op, types.text)),
							body: [first, ...rest] as const
						}
					]
		}
		const [f0, ...fs] = [
			...event("INSERT", [...rowOf(news, "added", "NEW"), ...noRow(olds)]),
			...event("UPDATE", [...moved(news, "added", "NEW"), ...moved(olds, "removed", "OLD")]),
			...event("DELETE", [...noRow(news), ...rowOf(olds, "removed", "OLD")])
		]
		if (f0 === undefined) {
			defect("a row probe fills the delta of a side it probes")
		}
		const fn = objectName(b.schema, b.name(identity.rowProbe(relation.name)))
		const ddl: readonly [PlFunction, Revoke] = definerTrigger(
			fn,
			[
				...[...news, ...olds].map((delta) => ({
					name: delta.name,
					type: deltaArrayType(b.schema, delta)
				})),
				...own.map((selection) => ({
					name: selection.variable,
					type: deltaArrayType(b.schema, selection.delta)
				})),
				...making.declare
			],
			[
				{ kind: "if", branches: [f0, ...fs], else: [] },
				...making.body,
				...mapNonEmpty([k0, ...ks], (k): PlStatement => ({
					kind: "if",
					branches: [
						{
							condition: anyHolds(mapNonEmpty(k.params, (p) => p.variable)),
							body: [
								performed(
									k.fn,
									k.params.map((p): Expr => ({ kind: "plVar", name: p.variable }))
								)
							]
						}
					],
					else: []
				}))
			]
		)
		const why = distinctReasons(held.flatMap((h) => lawReasonOf(h.rule)))
		const fnNode = b.add(
			{
				kind: "lawFunction",
				ident: b.qualified("function", identity.rowProbe(relation.name)),
				ddl,
				reasons: why,
				phase: "validate"
			},
			[tableNode(b, relation), ...blocks.map((k) => k.node), ...typesOf([...news, ...olds])]
		)
		const [u0, ...us] = [
			...new Set(blocks.flatMap((k) => imageOf(k.side)).toSorted(compareStrings))
		]
		const insert: TriggerEvent = { kind: "insert" }
		const remove: TriggerEvent = { kind: "delete" }
		const events: ReadonlyArray<TriggerEvent> = [
			...(blocks.some((k) => k.side === "added") ? [insert] : []),
			...(u0 === undefined
				? []
				: [{ kind: "update", columns: [u0, ...us] } satisfies TriggerEvent]),
			...(blocks.some((k) => k.side === "removed") ? [remove] : [])
		]
		const [e0, ...es] = events
		if (e0 === undefined) {
			defect("a row probe's trigger fires on an event of the side it probes")
		}
		b.add(
			{
				kind: "lawTrigger",
				ident: {
					kind: "trigger",
					schema: b.names.levelOf(relation.name),
					relation: b.names.relationNamed(relation.name),
					name: identity.rowProbeTrigger()
				},
				ddl: [
					{
						kind: "createConstraintTrigger",
						name: identifierOf(identity.rowProbeTrigger()),
						table: installed,
						events: [e0, ...es],
						when: [],
						function: fn
					}
				],
				reasons: why,
				phase: "validate"
			},
			[fnNode, tableNode(b, relation)]
		)
	}
	/** Each table the rules their own row triggers hold read, with each such rule over it, in the rules' order. */
	const rowHeld = new Map<
		string,
		{
			readonly relation: TheoryTable
			readonly held: Array<{
				readonly rule: RuleTrigger
				readonly probed: ProbedRule
				readonly rt: RuleTable
			}>
		}
	>()
	for (const rule of b.model.rules) {
		const r = rule.rule
		if (rule.holder === "rows" && r.kind === "contained") {
			for (const rt of rule.tables) {
				rowHeld
					.getOrInsertComputed(rt.relation.name, () => ({ relation: rt.relation, held: [] }))
					.held.push({ rule, probed: r, rt })
			}
		}
	}
	if (rowHeld.size > 0) {
		b.name(identity.rowProbeTrigger())
	}
	for (const { relation, held } of [...rowHeld.values()].toSorted((x, y) =>
		compareStrings(x.relation.name, y.relation.name)
	)) {
		const [h0, ...hs] = held
		if (h0 !== undefined) {
			addRowProbes(relation, [h0, ...hs])
		}
	}
	/**
	 * Each call's function of block `j` (`partBody`, identity.ruleJudgeBlock or identity.storedUpkeep): its call's
	 * selections its arguments, each an array of its delta's rows, the call's statements its body, SECURITY DEFINER under
	 * the closed search path as every function of the judge, its EXECUTE revoked from PUBLIC, so only the judge's
	 * definer, which its part runs as, calls it.
	 */
	const callNode = (
		j: Judged,
		judged: JudgedCall
	): { readonly fn: ObjectName; readonly node: Node<"validate"> } => {
		const fn = objectName(b.schema, b.name(judged.named))
		const params = judged.params.map((p) => ({
			name: p.variable,
			type: deltaArrayType(b.schema, p.delta)
		}))
		const running: PlFunction = {
			kind: "createFunction",
			advice: noAdvice,
			language: "plpgsql",
			runsUnder: "closedPath",
			name: fn,
			params,
			returns: "void",
			volatility: "VOLATILE",
			parallel: "UNSAFE",
			security: "DEFINER",
			body: judged.body.declare.some((d) => d.name === settingVariables.prefix)
				? { declare: judged.body.declare, body: [prefixRead(settings), ...judged.body.body] }
				: judged.body
		}
		const ddl: readonly [PlFunction, Revoke] = [
			running,
			revokeExecute(
				fn,
				params.map((p) => p.type)
			)
		]
		requesters.set(nameKey(fn), judged.by)
		const node = b.add(
			{
				kind: "lawFunction",
				ident: b.qualified("function", judged.named),
				ddl,
				reasons: j.reasons,
				phase: "validate"
			},
			[...tablesNamed(j.relations), ...typesOf(judged.params.map((p) => p.delta))]
		)
		return { fn, node }
	}
	const upkeepParts = upkeptStrata.map(({ stratum, blocks }) =>
		partsOf(blocks, { kind: "upkeep", stratum })
	)
	/**
	 * The judge's parts in the order it runs them (`partsOf`): phase A's stratum by stratum, then phase B's. A part's
	 * place in it is its ordinal, by which the judge's dispatch calls it (`dispatched`), and each pass's parts are one
	 * run of ordinals (`passes`).
	 */
	const ordered = [...upkeepParts.flat(), ...partsOf(ruled, { kind: "rules" })]
	if (!isNonEmpty(tables)) {
		if (isNonEmpty(ordered)) {
			defect("a part of the judge over a delta, where no table is judged")
		}
		addJudge(b, [], [], [...tablesOf(judgeHeld)])
		return {
			requesters,
			checks,
			judge: {
				deltas: plannedDeltas,
				capture: plannedCapture,
				parts: [],
				tags: [],
				tagVariable: judgeNames.tags,
				dispatchVariable: judgeNames.tag
			}
		}
	}
	/**
	 * Each judged table's tag (JudgeSettings): its relation's own (identity.ts judgeTagOf), whatever other tables the
	 * judge holds, the one every capture of it sets its rows under and every part's claim and the judge's dispatch read it
	 * by. Two of one tag are refused here.
	 */
	const tagOf = new Map(tables.map((t) => [t.relation.name, judgeTagOf(t.relation.name)] as const))
	/** The judged tables' tags, ascending: the values the judge's dispatch searches (`dispatched`). */
	const sortedTags = [...new Set(tagOf.values())].toSorted(compareNumbers)
	if (sortedTags.length !== tables.length) {
		defect(
			`two judged tables of one tag among ${tables.map((t) => t.relation.name).join(", ")}: rename either one's relation`
		)
	}
	const judgeSecret = addJudgeSecret(b)
	const settings: JudgeSettings = { secret: judgeSecret.secret }
	const markerIdent = identity.judgeMarker()
	const marker = objectName(b.schema, b.name(markerIdent))
	/** The table `delta` is a side of, a judged table's. */
	const tableOfDelta = (delta: RuleDelta): JudgedTable =>
		defined(sideOf.get(delta.name), "a part's delta, a judged table's side").t
	/** The tag of the judged table `t` (`tagOf`). */
	const tagNumber = (t: JudgedTable): number =>
		defined(tagOf.get(t.relation.name), `the tag of ${t.relation.name}`)
	/** The tag of the judged table `t` (`tagOf`), a literal of the settings' tag type. */
	const tagLiteral = (t: JudgedTable): Expr => lit.int(tagNumber(t), types[tagType])
	/** The name of the judged table `t`'s setting of `side`'s netted rows, which its netting sets. */
	const nettedSetting = (t: JudgedTable, side: ProbeSide): Expr =>
		settingName(settings, judgeSuffixes.netted(tagNumber(t), side))
	/** The side `delta` is of a judged table's (`sideOf`). */
	const sideOfDelta = (delta: RuleDelta): JudgedSide =>
		defined(sideOf.get(delta.name), "a part's delta, a judged table's side").s
	/** The parts that read a delta of each judged table, by its relation's name. */
	const readersOf = Map.groupBy(
		ordered.flatMap((part) =>
			[...new Set(part.deltas.map((d) => tableOfDelta(d).relation.name))].map((name) => ({
				name,
				part
			}))
		),
		(r) => r.name
	)
	/**
	 * How the judged table `t`'s netted deltas reach the parts that read them (`nettings`): `logged` where two parts or
	 * more read it, its netting setting them in its netted settings, which each such part reads (`claimsOf`), so they
	 * are netted once a COMMIT however many parts read them; else `returned`, its netting returning them to the one part
	 * that reads them as one row of its own type (identity.ruleNettedRow), which nothing stores.
	 */
	const deliveryOf = (t: JudgedTable): Delivery["kind"] =>
		(readersOf.get(t.relation.name)?.length ?? 0) >= 2 ? "logged" : "returned"
	/** Every judged table a part reads a delta of, each with every delta of it the parts read, in tag order. */
	const claimedTables = [
		...Map.groupBy(
			[...new Set(ordered.flatMap((part) => part.deltas))],
			(d) => tableOfDelta(d).relation.name
		).values()
	]
		.map((deltas) => ({
			t: tableOfDelta(defined(deltas[0], "a table's delta")),
			deltas: sortNonEmpty([defined(deltas[0], "a table's delta"), ...deltas.slice(1)], (x, y) =>
				compareStrings(x.order, y.order)
			)
		}))
		.toSorted((x, y) => compareStrings(x.t.relation.name, y.t.relation.name))
	/**
	 * The claim of the judged table `t`'s sides `claimed` from its captures' settings, one statement for each side, each
	 * reading the captured rows of the side it reads (deltas.ts CapturedRows) in one pass, every capture's under its
	 * number, and naming each setting by the prefix off the secret's row it reads (`prefixAt`), never the prefix
	 * variable, which PostgreSQL would fold into the plan of a statement it plans with its variables' values: news netted
	 * from its captured rows (deltas.ts netted); olds netted from news's captured rows where news's image holds its own
	 * (deltas.ts nettedRemoved, nettable), so it holds the rows the transaction found and left absent, never one it put;
	 * any other side its captured rows as they stand (deltas.ts capturedRows). No statement nets a side a statement
	 * before it claimed, so each side's captured rows are passed over once, by the statement that delivers its delta:
	 *
	 *   __count := coalesce(nullif(current_setting(<its count>, true), ''), '0')::integer;
	 *   SELECT <news netted> FROM (SELECT ..., sum(r1.__count) OVER (...), row_number() OVER (...) FROM <secret> AS r0,
	 *     LATERAL generate_series(1, __count) AS r4 (c1), LATERAL unnest(<capture r4.c1's setting of news>) AS r1 WHERE
	 *     <the secret's row>) AS r2 WHERE ... INTO <news>; ...
	 */
	const claimedNetted = (
		t: JudgedTable,
		claimed: NonEmptyReadonlyArray<JudgedSide>
	): NonEmptyReadonlyArray<PlStatement> => {
		/** The prefix, off the secret each claim's statement reads (`secretRead`), and the count of `t`'s captures by it. */
		const prefix = prefixAt("r0")
		const count = capturedCount(
			binary("||", prefix, lit.text(judgeSuffixes.count(tagNumber(t)), types.text))
		)
		/** The captured rows of `side`, every capture's of it, read off the secret's row. */
		const capturedAt = (side: JudgedSide): CapturedRows =>
			capturedOf({ from: secretRead(settings, "r0"), where: secretRowAt("r0") }, count, (k) =>
				settingArray(
					capturedName(prefix, judgeSuffixes.captured(tagNumber(t), side.side), k),
					deltaArrayType(b.schema, side.delta)
				)
			)
		return mapNonEmpty(claimed, (side) => {
			const weights = weightsOf(t.relation, t.sides, side)
			if (weights === undefined) {
				return capturedRows(b.schema, side.delta, capturedAt(side))
			}
			return side.side === "added"
				? netted(b.schema, t.relation, side, capturedAt(weights))
				: nettedRemoved(b.schema, t.relation, side, capturedAt(weights))
		})
	}
	/**
	 * Each claimed table's netting (identity.ruleNetting, `claimedTables`), by its table's name: the function that claims
	 * each of the table's deltas a part reads from its captures' settings (`claimedNetted`), each netted, and delivers
	 * them by the table's Delivery: `logged`, the function the judge runs at each walk that walked the table, which sets
	 * them in the table's netted settings, read by every part that reads the table's deltas (`claimsOf`); `returned`, the
	 * function the one part that reads them runs where the transaction wrote the table, which returns them as one row of
	 * the table's netted row type and sets nothing. Every statement that reads a table's captured rows stands in a
	 * netting, a function of one table's claim, whose advice names that claim's reads alone: PostgreSQL parses a
	 * function's whole advice at every plan of every statement and expression it runs (pg_plan_advice's planner setup),
	 * so a part that claimed a table itself paid that claim's advice at every plan of its selections and calls.
	 *
	 *   <news> := <news netted from its captured rows>; <olds> := <olds netted from news's>; ...;
	 *   logged:   PERFORM set_config(<its netted setting>, <delta>::text, true), ...;
	 *   returned: RETURN QUERY SELECT <delta>, ...;
	 */
	const nettings = new Map(
		claimedTables.map(({ t, deltas }) => {
			const claims = claimedNetted(t, mapNonEmpty(deltas, sideOfDelta))
			const named = identity.ruleNetting(
				t.relation.name,
				mapNonEmpty(deltas, (d) => d.ident)
			)
			const fn = objectName(b.schema, b.name(named))
			const deltaVariables = deltas.map((d) => ({
				name: d.name,
				type: deltaArrayType(b.schema, d)
			}))
			const delivered = ((): {
				readonly delivery: Delivery
				readonly returns: SetOf | "void"
				readonly declare: ReadonlyArray<PlDeclaration>
				readonly body: NonEmptyReadonlyArray<PlStatement>
				readonly types: ReadonlyArray<Node<"setup">>
			} => {
				switch (deliveryOf(t)) {
					case "logged":
						return {
							delivery: { kind: "logged" },
							returns: "void",
							declare: deltaVariables,
							body: settingsSet(
								mapNonEmpty(deltas, (d) =>
									setTo(nettedSetting(t, sideOfDelta(d).side), cast(variable(d.name), types.text))
								)
							),
							types: []
						}
					case "returned": {
						const row = objectName(
							b.schema,
							b.name(
								identity.ruleNettedRow(
									t.relation.name,
									mapNonEmpty(deltas, (d) => d.ident)
								)
							)
						)
						const create: CreateRowType = {
							kind: "createRowType",
							name: row,
							attributes: mapNonEmpty(deltas, (d) => ({
								name: d.name,
								type: deltaArrayType(b.schema, d),
								collation: "default"
							}))
						}
						const rowType = b.add(
							{
								kind: "rowType",
								ident: b.qualified(
									"type",
									identity.ruleNettedRow(
										t.relation.name,
										mapNonEmpty(deltas, (d) => d.ident)
									)
								),
								ddl: [create, revokedFromPublic(["ALL"], { kind: "TYPE", names: [row] })],
								reasons: [enforcement(`the netted deltas of ${t.relation.name}`)],
								phase: "setup"
							},
							[b.schemaNode, ...typesOf(deltas)]
						)
						return {
							delivery: { kind: "returned", row },
							returns: {
								setOf: {
									kind: "named",
									schema: installedTypes(row.schema),
									name: row.name,
									typmod: [],
									array: false
								},
								rows: { kind: "declared", rows: 1 }
							},
							declare: deltaVariables,
							body: [
								{
									kind: "returnQuery",
									query: provedSelect(
										"oneRow",
										deltas.map((d) => ({ expr: variable(d.name), name: { kind: "derived" } })),
										[],
										[]
									)
								}
							],
							types: [rowType]
						}
					}
				}
			})()
			const ddl: readonly [PlFunction, Revoke] = [
				{
					kind: "createFunction",
					advice: noAdvice,
					language: "plpgsql",
					runsUnder: deltaTextRunsUnder(deltas),
					name: fn,
					params: [],
					returns: delivered.returns,
					volatility: "VOLATILE",
					parallel: "UNSAFE",
					security: "DEFINER",
					body: {
						declare: [prefixDeclaration, setDeclaration, ...delivered.declare],
						body: [prefixRead(settings), ...claims, ...delivered.body]
					}
				},
				revokeExecute(fn, [])
			]
			const node = b.add(
				{
					kind: "lawFunction",
					ident: b.qualified("function", named),
					ddl,
					reasons: [enforcement(`the netting of the deltas of ${t.relation.name}`)],
					phase: "validate"
				},
				[...typesOf(deltas), ...delivered.types]
			)
			return [
				t.relation.name,
				{
					fn,
					node,
					tag: defined(tagOf.get(t.relation.name), `the tag of ${t.relation.name}`),
					deltas,
					delivery: delivered.delivery
				}
			] as const
		})
	)
	/**
	 * A part's claims of its deltas (`partBody`): its deltas, its variables, and each of its deltas the part reads, by its
	 * table's Delivery (`nettings`). Every delta of a `logged` table is read off its netted setting, which its netting set
	 * at the judge's last walk of the table, the empty array where the transaction wrote no row of it, each by an
	 * assignment, a simple expression, after the part's read of the prefix (`prefixRead`); a `returned` table's deltas
	 * are its netting's one row, the part calling it where the transaction wrote the table; else each the empty array. So
	 * each delta is claimed and netted once a COMMIT, by its table's netting:
	 *
	 *   SELECT r1.c1 FROM <schema>.__judge_prefix() AS r1 (c1) INTO __prefix;
	 *   <delta> := coalesce(nullif(current_setting(<its netted setting>, true), ''), '{}')::<row type>[]; ...
	 *
	 *   IF <tag> = ANY (__tags) THEN SELECT r1.c1, ... FROM <netting>() AS r1(c1, ...)
	 *       INTO <delta>, ...; ELSE <delta> := '{}'; ... END IF;
	 */
	const claimsOf = (part: JudgePart): PlBlock => {
		const byTable = [...Map.groupBy(part.deltas, (d) => tableOfDelta(d).relation.name).values()]
			.map((deltas) => {
				const t = tableOfDelta(defined(deltas[0], "a table's delta"))
				return {
					t,
					deltas: [defined(deltas[0], "a table's delta"), ...deltas.slice(1)] as const,
					netting: defined(nettings.get(t.relation.name), `the netting of ${t.relation.name}`)
				}
			})
			.toSorted((x, y) => compareStrings(x.t.relation.name, y.t.relation.name))
		const emptied = (deltas: NonEmptyReadonlyArray<RuleDelta>): ReadonlyArray<PlStatement> =>
			deltas.map((d) => ({
				kind: "assign",
				target: d.name,
				value: lit.text("{}", deltaArrayType(b.schema, d))
			}))
		const logged = byTable.flatMap(({ t, deltas, netting }) =>
			netting.delivery.kind === "logged" ? deltas.map((d) => ({ t, d })) : []
		)
		const loggedClaim: ReadonlyArray<PlStatement> = isNonEmpty(logged)
			? [
					prefixRead(settings),
					...logged.map(({ t, d }): PlStatement => ({
						kind: "assign",
						target: d.name,
						value: settingArray(nettedSetting(t, sideOfDelta(d).side), deltaArrayType(b.schema, d))
					}))
				]
			: []
		const returnedClaim = (
			t: JudgedTable,
			deltas: NonEmptyReadonlyArray<RuleDelta>,
			fn: ObjectName
		): PlStatement => ({
			kind: "if",
			branches: [
				{
					condition: {
						kind: "equalsAny",
						expr: tagLiteral(t),
						array: variable(judgeNames.tags),
						schema: undefined
					},
					body: [
						{
							kind: "into",
							statement: provedSelect(
								"oneRow",
								deltas.map((_, at) => ({
									expr: col("r1", `c${at + 1}`),
									name: { kind: "derived" }
								})),
								[
									{
										kind: "function",
										call: qualifiedCall(
											{
												kind: "qualified",
												schema: fn.schema,
												name: fn.name,
												volatility: "VOLATILE"
											},
											[]
										),
										alias: "r1",
										columns: {
											kind: "named",
											names: deltas.map((_, at) => `c${at + 1}`),
											ordinality: false
										},
										lateral: false,
										rows: "set"
									}
								],
								[]
							),
							into: mapNonEmpty(deltas, (d) => d.name)
						}
					]
				}
			],
			else: emptied(deltas)
		})
		const [c0, ...cs] = [
			...loggedClaim,
			...byTable.flatMap(({ t, deltas, netting }): ReadonlyArray<PlStatement> =>
				netting.delivery.kind === "returned" ? [returnedClaim(t, deltas, netting.fn)] : []
			)
		]
		return {
			declare: [
				...(isNonEmpty(logged) ? [prefixDeclaration] : []),
				...part.deltas.map((d) => ({ name: d.name, type: deltaArrayType(b.schema, d) }))
			],
			body: [defined(c0, "a part's first claim"), ...cs]
		}
	}
	/**
	 * What a part needs to run its sealed units' founded forms (PartFoundings): its judge run's mark, read from the
	 * run's setting (`judgeSuffixes.run`) after the prefix, which its claims read where they read a netted setting; and,
	 * for each sealed unit, the keys of the unit each of the part's deltas of a member of the unit holds, every row's,
	 * each key column's values appended to an array of its own, then the unit's founding probes over them
	 * (physical/ddl/seal.ts FoundingProbes):
	 *
	 *   __run := current_setting(<prefix> || '_run', true)::uuid;
	 *   __keys<i>_<j> := '{}'; ...
	 *   SELECT coalesce(array_agg(r1.<k1>), '{}'), ... FROM unnest(<delta>) AS r1 (...) INTO __took<i>_1, ...;
	 *   __keys<i>_1 := __keys<i>_1 || __took<i>_1; ...
	 *   __fresh<i> := <fresh of U>(__keys<i>_1, ..., __run);
	 *   ... the part's calls ...
	 *   PERFORM <marked of U>(__keys<i>_1, ..., __run);
	 *
	 * Every row of a delta of a member, its conditions none, so the keys hold every key any upkeep of the unit in the
	 * part reads at, and more: a key marked that no upkeep read is kept by the unit form at a later run, never by the
	 * founded form over deltas a run before it cleared.
	 *
	 * A run is fresh only below trigger depth 2, where the judge, a trigger, runs at depth 1 outside every statement, at COMMIT or at a SET
	 * CONSTRAINTS ALL IMMEDIATE, after every capture of every statement before it: once SET CONSTRAINTS ALL IMMEDIATE
	 * holds, the judge runs inside a capture's INSERT of its marker (depth 2, trigger.c AfterTriggerEndQuery firing the
	 * marker's own immediate event), before the same statement's later triggers, the captures of the other tables its
	 * CTEs wrote among them, so its deltas need not hold every row the transaction wrote at a key, which the founded
	 * form's needs read: such a run keeps every key by the unit form, and marks them.
	 */
	const partFoundings = (part: JudgePart, claims: PlBlock): PartFoundings => {
		const prefixed = claims.declare.some((d) => d.name === settingVariables.prefix)
		return {
			run: {
				declare: [
					...(prefixed ? [] : [prefixDeclaration]),
					{ name: runVariable, type: types.uuid }
				],
				body: concatNonEmpty(prefixed ? [] : [prefixRead(settings)], [
					{
						kind: "assign",
						target: runVariable,
						value: cast(
							call("current_setting", [settingName(settings, judgeSuffixes.run), lit.bool(true)]),
							types.uuid
						)
					}
				])
			},
			of: (unit, order, keyed) => {
				const probes = foundingProbesOf(b, unit)
				const keys = mapNonEmpty(probes.keys, (type, j) => ({
					name: `__keys${order}_${j + 1}`,
					type: arrayTypeOf(type)
				}))
				const took = mapNonEmpty(probes.keys, (type, j) => ({
					name: `__took${order}_${j + 1}`,
					type: arrayTypeOf(type)
				}))
				const sources = part.deltas.flatMap((d) => {
					const relation = tableOfDelta(d).relation
					const fields = keyed.get(relation.name)
					return fields === undefined
						? []
						: [
								{
									d,
									columns: mapNonEmpty(
										fields,
										(field) =>
											defined(
												relation.heading.find((f) => f.name === field),
												`the field ${relation.name}.${field}`
											).column
									)
								}
							]
				})
				const args = [...keys.map((k) => variable(k.name)), variable(runVariable)]
				return {
					declare: [...keys, ...took],
					keys: [
						...keys.map((k): PlStatement => ({
							kind: "assign",
							target: k.name,
							value: lit.text("{}", k.type)
						})),
						...sources.flatMap(({ d, columns }): ReadonlyArray<PlStatement> => [
							{
								kind: "into",
								statement: select(
									provedCore(
										"oneRow",
										mapNonEmpty(columns, (c, j) =>
											targetAs(
												rowsArray(
													col(
														"r1",
														`c${defined(
															d.row.flatMap((r, at) => (r.name === c ? [at + 1] : []))[0],
															`the column ${c} of the delta ${d.name}'s row`
														)}`
													),
													defined(took[j], "a key's array").type,
													{ kind: "unordered" }
												),
												`c${j + 1}`
											)
										),
										[
											{
												kind: "function",
												call: call("unnest", [variable(d.name)]),
												alias: "r1",
												columns: {
													kind: "named",
													names: d.row.map((_, at) => `c${at + 1}`),
													ordinality: false
												},
												lateral: false,
												rows: "operand"
											}
										],
										[]
									)
								),
								into: mapNonEmpty(took, (t) => t.name)
							},
							...keys.map((k, j): PlStatement => ({
								kind: "assign",
								target: k.name,
								value: binary(
									"||",
									variable(k.name),
									variable(defined(took[j], "a key's array").name)
								)
							}))
						])
					],
					freshTest: and([
						lt(call("pg_trigger_depth", []), lit.int(2, types.integer)),
						qualifiedCall(
							{
								kind: "qualified",
								schema: probes.fresh.schema,
								name: probes.fresh.name,
								volatility: "VOLATILE"
							},
							args
						)
					]),
					marked: performed(probes.marked, args)
				}
			}
		}
	}
	/** A part's argument: the tags the judge walked, by which it calls each of its returned tables' nettings. */
	const partParams = [{ name: judgeNames.tags, type: arrayOf(tagType) }]
	/** The judge's parts' functions, by their printed names (PlannedJudge `parts`), each as it is made. */
	const partNames: Array<string> = []
	const parts = ordered.map((part) => {
		const relation = tableOfDelta(headNonEmpty(part.deltas)).relation.name
		const calls = new Map(
			part.blocks.flatMap((j) => j.calls.map((c) => [c, callNode(j, c)] as const))
		)
		const named = identity.ruleJudgePart(
			relation,
			mapNonEmpty(part.deltas, (d) => d.ident),
			part.pass
		)
		const fn = objectName(b.schema, b.name(named))
		partNames.push(printObjectName(fn))
		const ddl: readonly [PlFunction, Revoke] = [
			{
				kind: "createFunction",
				advice: noAdvice,
				language: "plpgsql",
				runsUnder: deltaTextRunsUnder(
					part.deltas.filter(
						(d) =>
							defined(
								nettings.get(tableOfDelta(d).relation.name),
								`the netting of ${tableOfDelta(d).relation.name}`
							).delivery.kind === "logged"
					)
				),
				name: fn,
				params: partParams,
				returns: "void",
				volatility: "VOLATILE",
				parallel: "UNSAFE",
				security: "DEFINER",
				body: ((claims) =>
					partBody(
						b.schema,
						part,
						claims,
						(c) => defined(calls.get(c), "a call of a block of the part").fn,
						partFoundings(part, claims)
					))(claimsOf(part))
			},
			revokeExecute(
				fn,
				partParams.map((p) => p.type)
			)
		]
		const node = b.add(
			{
				kind: "lawFunction",
				ident: b.qualified("function", named),
				ddl,
				reasons: distinctReasons(part.blocks.flatMap((j) => j.reasons)),
				phase: "validate"
			},
			[
				...tablesNamed(part.blocks.flatMap((j) => j.relations)),
				...[...calls.values()].map((made) => made.node),
				...typesOf(part.deltas),
				...[...new Set(part.deltas.map((d) => tableOfDelta(d).relation.name))].flatMap((name) => {
					const netting = defined(nettings.get(name), `the netting of ${name}`)
					return netting.delivery.kind === "returned" ? [netting.node] : []
				})
			]
		)
		return { part, fn, node }
	})
	/** The type of a part's ordinal (`ordered`), which the judge's dispatch holds the parts due by. */
	const partType = ordinalType(parts.length)
	/**
	 * Each judged table's parts, by its tag: the ordinals of the parts that read a delta of it, ascending, which the
	 * judge marks due where the transaction logged a row of it.
	 */
	const partsByTag = new Map<number, ReadonlyArray<number>>()
	for (const [ordinal, { part }] of parts.entries()) {
		for (const d of part.deltas) {
			const tag = defined(tagOf.get(tableOfDelta(d).relation.name), "a delta's table's tag")
			const held = partsByTag.get(tag) ?? []
			if (!held.includes(ordinal)) {
				partsByTag.set(tag, [...held, ordinal])
			}
		}
	}
	/** Each logged netting (Delivery `logged`), by its table's tag: the ones the judge runs, each where it walked its table. */
	const loggedNettings = new Map(
		[...nettings.values()].flatMap((n) =>
			n.delivery.kind === "logged" ? [[n.tag, n] as const] : []
		)
	)
	/**
	 * Each walked tag's parts marked due (`dispatched` over the tags): the ordinals of its table's parts appended to
	 * __due, as an array literal of the part type, at the leaf its tag reaches, and its table's netting run where it sets
	 * its netted settings (`loggedNettings`).
	 */
	const markedDue = dispatched(judgeNames.tag, tagType, sortedTags, (tag) => {
		const due = partsByTag.get(tag) ?? []
		const netting = loggedNettings.get(tag)
		return [
			...(isNonEmpty(due)
				? [
						{
							kind: "assign" as const,
							target: judgeNames.due,
							value: binary(
								"||",
								variable(judgeNames.due),
								lit.text(`{${due.join(",")}}`, arrayOf(partType))
							)
						}
					]
				: []),
			...(netting === undefined ? [] : [performed(netting.fn, [])])
		]
	})
	/** Each pass's run of ordinals among `ordered`: each stratum's upkeep parts, then the rules'. */
	const passes = ((): {
		readonly strata: ReadonlyArray<{
			readonly stratum: number
			readonly lo: number
			readonly hi: number
		}>
		readonly rules: { readonly lo: number; readonly hi: number }
	} => {
		let at = 0
		const strata = upkeptStrata.map(({ stratum }, k) => {
			const lo = at
			at += defined(upkeepParts[k], "a stratum's upkeep parts").length
			return { stratum, lo, hi: at }
		})
		return { strata, rules: { lo: at, hi: parts.length } }
	})()
	/**
	 * Every pass of the judge's run in its order, each stratum's upkeep parts then the rules' (`passes`), as one loop over
	 * the passes' bounds, so its dispatch over the parts and its walk after a pass stand in the judge's text once, however
	 * many strata the installation has: each part due in the pass's run of ordinals called, by a binary search over every
	 * part's ordinal (`dispatched`), each with the walked rows and the netted rows (`judgeNames`), then, after a pass whose
	 * upkeeps write a judged table (`writesJudged`), the walk of what they logged (`walked` `again`):
	 *
	 *   FOR __lo, __hi, __again IN SELECT (<los>)[r1.c1], (<his>)[r1.c1], (<agains>)[r1.c1]
	 *       FROM unnest(<1 to the passes' count>) AS r1 (c1) ORDER BY r1.c1 LOOP
	 *     FOR __part IN SELECT DISTINCT r1.c1 FROM unnest(__due) AS r1 (c1) WHERE r1.c1 >= __lo AND r1.c1 < __hi
	 *         ORDER BY r1.c1 LOOP
	 *       IF __part < <mid> THEN ... ELSE ... END IF;
	 *     END LOOP;
	 *     IF __again THEN <walk again> END IF;
	 *   END LOOP;
	 *
	 * A copy of the walk and of the dispatch for each pass was one expression for each comparison of each copy, each planned
	 * at a session's first COMMIT, and a judge of 1.1 MB that PostgreSQL compiled whole at it: qti-pie's thirteen strata
	 * held thirteen copies of its tag dispatch, 311 plans of its comparisons at a publish's first COMMIT in a session.
	 */
	const passesRun = (): ReadonlyArray<PlStatement> => {
		if (!isNonEmpty(parts)) {
			return []
		}
		const runs = [
			...passes.strata.map((pass) => ({ ...pass, again: writesJudged(pass.stratum) })),
			{ ...passes.rules, again: false }
		]
		const bounds = (values: ReadonlyArray<number | boolean>, type: OrdinalType | "boolean"): Expr =>
			lit.text(`{${values.map(String).join(",")}}`, arrayOf(type))
		/** The value of `values`, of `type`, at the pass `r1.c1` numbers from 1. */
		const at = (values: ReadonlyArray<number | boolean>, type: OrdinalType | "boolean"): Expr => ({
			kind: "subscript",
			array: bounds(values, type),
			index: col("r1", "c1")
		})
		const walkedAgain: PlStatement = {
			kind: "if",
			branches: [{ condition: variable(judgeNames.again), body: walked(settings, markedDue) }],
			else: []
		}
		return [
			{
				kind: "forQuery",
				variables: [judgeNames.lo, judgeNames.hi, judgeNames.again],
				query: {
					...select(
						provedCore(
							"keyed",
							[
								targetAs(
									at(
										runs.map((r) => r.lo),
										partType
									),
									"c2"
								),
								targetAs(
									at(
										runs.map((r) => r.hi),
										partType
									),
									"c3"
								),
								targetAs(
									at(
										runs.map((r) => r.again),
										"boolean"
									),
									"c4"
								)
							],
							[
								{
									kind: "function",
									call: call("unnest", [
										bounds(
											runs.map((_, k) => k + 1),
											"integer"
										)
									]),
									alias: "r1",
									columns: { kind: "named", names: ["c1"], ordinality: false },
									lateral: false,
									rows: "operand"
								}
							],
							[]
						)
					),
					orderBy: [asc(col("r1", "c1"))]
				},
				body: [
					{
						kind: "forQuery",
						variables: [judgeNames.part],
						query: {
							...select(
								distinctCore(
									[targetAs(col("r1", "c1"), "c1")],
									[
										{
											kind: "function",
											call: call("unnest", [variable(judgeNames.due)]),
											alias: "r1",
											columns: { kind: "named", names: ["c1"], ordinality: false },
											lateral: false,
											rows: "operand"
										}
									],
									[
										ge(col("r1", "c1"), variable(judgeNames.lo)),
										lt(col("r1", "c1"), variable(judgeNames.hi))
									]
								)
							),
							orderBy: [asc(col("r1", "c1"))]
						},
						body: dispatched(
							judgeNames.part,
							partType,
							parts.map((_, ordinal) => ordinal),
							(ordinal) => [
								performed(defined(parts[ordinal], "a due part").fn, [variable(judgeNames.tags)])
							]
						)
					},
					...(runs.some((r) => r.again) ? [walkedAgain] : [])
				]
			}
		]
	}
	/**
	 * The judge's borrow statement, the first of phase A, after its first walk, where any stored relation has a captured
	 * holder: every lock id its captures set (`logged`, JudgeBorrow), each the lock id of a unit a stored relation is
	 * kept under at the key of a row the transaction wrote to a holder of it, taken by the borrow function in the order of
	 * the locks' ids (write/borrow/statement.ts borrowQuery), its value read whole:
	 *
	 *   __locks := coalesce(nullif(current_setting(<locks>, true), ''), '{}')::int8[];
	 *   PERFORM r<n>.c<m> FROM (SELECT <schema>.__borrow(pg_catalog.array_agg(…), …)::text AS c<m>, … FROM (…
	 *     SELECT r<k>.c1 AS c1, true AS c2 FROM unnest(__locks) AS r<k> (c1)) GROUP BY …) AS r<n>
	 *
	 * So no upkeep reads a stored relation's definition at a unit, or writes its rows there, while another transaction
	 * that wrote the unit's holders is open: every writer's judge takes its units here before its upkeeps read anything,
	 * from any session (a served write, direct SQL), and at READ COMMITTED
	 * each statement after this one reads at a snapshot taken once the transaction holds its units, after every earlier
	 * holder's commit. Two READ COMMITTED writers of one unit's holders, each keeping it at a snapshot that missed the
	 * other's rows, left the stored relation there the union of two partial definitions, a join's row lost, a negation's
	 * row kept and a count short (test/pg/isolation/upkeep).
	 *
	 * One statement, never one for each upkeep part: a transaction takes every lock of its judge at once, ordered by rank, then id, so
	 * no two judges wait on each other in a cycle, which parts of two units run in turn would close where another
	 * transaction's parts take the same units in the other order. Its text names no holder, so it is one statement however
	 * many tables the installation judges: a capture computed each id, where it held its rows (`logged`). A row the
	 * transaction wrote and removed again holds its unit too, a lock its upkeep does not need, which serializes and
	 * changes no outcome.
	 *
	 * A migration's data step borrows no unit here: its bracket swaps every holder's capture for its twin
	 * (physical/ddl/immutable.ts captureSwap), which logs no lock id, and the swap's DROP TRIGGER holds each holder ACCESS
	 * EXCLUSIVE until the step's transaction ends, so no other transaction writes a holder beside it, and the step holds
	 * a bounded number of the server's lock table's entries however many unit keys it writes, where a lock for each key,
	 * held to COMMIT, could exhaust the table every session of the server shares (lock.c SetupLockInTable, 53200).
	 */
	/**
	 * The judge's refusal of a transaction at another level than READ COMMITTED, before its borrow: a REPEATABLE READ or
	 * SERIALIZABLE transaction reads every statement at the snapshot its first query took, before the borrow's locks, so
	 * its upkeep could keep a unit without a row another holder committed after that snapshot, a stored relation left
	 * other than its definition with no error. It is refused (sqlstates.grizzleJudgeIsolation), never kept so.
	 */
	const readCommittedOnly: PlStatement = {
		kind: "if",
		branches: [
			{
				condition: ne(
					call("current_setting", [lit.text("transaction_isolation", types.text)]),
					lit.text("read committed", types.text)
				),
				body: [
					{
						kind: "raise",
						message:
							"a transaction that writes a holder of a stored relation runs READ COMMITTED: its upkeep reads each unit after the judge borrows it",
						using: [
							{
								option: "ERRCODE",
								value: lit.text(sqlstates.grizzleJudgeIsolation, types.text)
							}
						]
					}
				]
			}
		],
		else: []
	}
	const judgeBorrow = ((): ReadonlyArray<PlStatement> => {
		if (!isNonEmpty(judgeBorrows)) {
			return []
		}
		const names = new NameSupply(freshNames)
		const idAlias = names.relation({ kind: "internal", purpose: "a captured lock id" })
		const taken = borrowQuery(
			b.schema,
			[
				{
					kind: "logged",
					exclusive: true,
					ids: {
						from: [
							{
								kind: "function",
								call: call("unnest", [variable(judgeNames.locks)]),
								alias: idAlias,
								columns: { kind: "named", names: ["c1"], ordinality: false },
								lateral: false,
								rows: "operand"
							}
						],
						where: [],
						id: col(idAlias, "c1"),
						rank: loggedRank(col(idAlias, "c1"))
					}
				}
			],
			lockTerms,
			{ reserve: lit.int(transactionLocks, types.bigint) },
			names
		)
		const columns = selectColumns(taken)
		const [borrowed] = columns
		const alias = names.relation({ kind: "internal", purpose: "the judge's borrow" })
		return [
			readCommittedOnly,
			{
				kind: "assign",
				target: judgeNames.locks,
				value: settingArray(settingName(settings, judgeSuffixes.locks), lockIds)
			},
			{
				kind: "perform",
				query: core(
					[
						{
							expr: col(alias, defined(borrowed, "the borrow's column")),
							name: { kind: "derived" }
						}
					],
					[derived(namedQuery(taken, columns), alias, false)],
					[]
				)
			}
		]
	})()
	/** Whether the upkeeps of `stratum` write a table the judge holds a side of, whose captures set rows inside it. */
	const writesJudged = (stratum: number): boolean =>
		upkept.some((x) => x.stratum === stratum && x.block.writes.length > 0)
	/**
	 * The judge's run (`addJudge`): its refusal of a marker its transaction's armed setting no longer names (`armedHeld`);
	 * its walk of the tags its transaction's captures set (`walked`), each walked tag's table's parts marked due; the
	 * judge's borrow (`judgeBorrow`); phase A, stratum by stratum (`stratumOf`), each upkeep part the walked tags made
	 * due run (`passesRun`), whose writes of a stored relation's table set that table's rows where a rule or an upkeep a
	 * stratum up reads it, walked after the stratum, so the next stratum's parts run where the stored relations below
	 * them changed; phase B, each rule part due run likewise; and every setting it read set back to the empty text
	 * (`settingsCleared`), each delta row judged once, so a later statement's capture arms the judge again. Its
	 * statements name no delta: what a COMMIT plans is the walk, the borrow and the parts the tables it wrote reach, each
	 * claiming its own deltas (`partBody`), however many tables the installation judges. It reads no catalog, no table but
	 * a stored relation's its upkeeps read, and no row of another transaction's.
	 */
	/**
	 * Every setting of a table the judge read set back to the empty text, once phase B is done (`tablesCleared`): two
	 * statements over the tags it walked, whatever tables the installation judges, then its arm and, where any capture
	 * sets a lock id, the lock ids, so the transaction's next capture arms it again over its own rows alone, numbered
	 * from 1 again.
	 */
	const tablesCleared = isNonEmpty(tables) ? capturesCleared(settings) : []
	const armedCleared = clearedSetting(settingName(settings, judgeSuffixes.armed))
	/**
	 * The judge run's mark (`runDrawn`), drawn at its run's start and set back to the empty text at its end, where a part
	 * keeps a sealed unit's founded forms and reads it (`sealedKeys`, `partFoundings`); where none does, the judge names
	 * no mark: nothing it would draw is read.
	 */
	const runMark = ordered.some((part) => sealedKeys(part).size > 0)
		? {
				drawn: [runDrawn(settings)],
				cleared: [clearedSetting(settingName(settings, judgeSuffixes.run))]
			}
		: { drawn: [], cleared: [] }
	const settingsCleared: ReadonlyArray<PlStatement> = [
		...tablesCleared,
		...settingsSet([
			armedCleared,
			...runMark.cleared,
			...(isNonEmpty(judgeBorrows)
				? [clearedSetting(settingName(settings, judgeSuffixes.locks))]
				: [])
		])
	]
	const judging: NonEmptyReadonlyArray<PlStatement> = [
		prefixRead(settings),
		armedHeld(settings),
		...runMark.drawn,
		{ kind: "assign", target: judgeNames.due, value: lit.text("{}", arrayOf(partType)) },
		{ kind: "assign", target: judgeNames.tags, value: lit.text("{}", arrayOf(tagType)) },
		...walked(settings, markedDue),
		...judgeBorrow,
		...passesRun(),
		...settingsCleared
	]
	const judgeNode = addJudge(
		b,
		judgeRun(marker, judging),
		[...judgeDeclarations(tagType, partType)],
		[
			...tablesOf(judgeHeld),
			judgeSecret.node,
			...parts.map((p) => p.node),
			...[...nettings.values()].map((n) => n.node),
			...(isNonEmpty(judgeBorrows) ? [b.borrow] : [])
		]
	)
	const markerNode = b.add(
		{
			kind: "judgeMarker",
			ident: b.qualified("table", markerIdent),
			ddl: [
				{ kind: "createJudgeMarker", table: marker },
				revokedFromPublic(["ALL"], { kind: "TABLE", names: [marker] }),
				{
					kind: "createConstraintTrigger",
					name: judgeTrigger,
					table: marker,
					events: [{ kind: "insert" }],
					when: [],
					function: objectName(b.schema, b.name(identity.ruleJudge()))
				}
			],
			reasons,
			phase: "validate"
		},
		[judgeNode]
	)
	const holderOf = new Map(judgeBorrows.map((j) => [j.keys[0].relation, j] as const))
	const events = new Set<TransitionEvent>()
	for (const t of tables) {
		const j = holderOf.get(t.relation.name)
		addCapture(
			b,
			t,
			settings,
			marker,
			{
				tag: tagNumber(t),
				locks:
					j === undefined
						? noLocks
						: {
								kind: "logged",
								of: (alias) => {
									const fieldOf = (field: string) =>
										defined(
											t.relation.heading.find((h) => h.name === field),
											`the unit field ${field} of ${t.relation.name}`
										)
									return rowUnitLockId(
										b.order,
										b.names.codes,
										b.schema,
										j.lock.unit,
										mapNonEmpty(j.fields, (field) => ({ field, type: fieldOf(field).type })),
										(field) => col(alias, fieldOf(field).column)
									)
								}
							}
			},
			[markerNode, judgeSecret.node, ...typesOf(t.sides.map((side) => side.delta))],
			events
		)
	}
	for (const event of events) {
		b.name(identity.captureTrigger(event))
	}
	return {
		requesters,
		checks,
		judge: {
			deltas: plannedDeltas,
			capture: plannedCapture,
			parts: partNames,
			tagVariable: judgeNames.tags,
			dispatchVariable: judgeNames.tag,
			tags: tables.map((t) => ({
				tag: defined(tagOf.get(t.relation.name), `the tag of ${t.relation.name}`),
				table: printObjectName(b.names.relation(t.relation.name))
			}))
		}
	}
}

/**
 * The rule judge's transaction-local settings (`addRules`): their names' prefix, read off the installation's secret
 * (`addJudgeSecret`, `prefixAt`). The tags they hold are each judged table's own
 * (identity.ts judgeTagOf), bigint (`tagType`), so a table's settings and every function that names them are one
 * whatever other tables the judge holds. Each setting is `<prefix><suffix>`: the armed nonce
 * (`_armed`), the tags of the tables the transaction's captures wrote since the judge walked last (`_tags`), the lock
 * ids their rows borrow (`_locks`), each judged table's count of captures (`_c<tag>`), the rows each capture set of each
 * of its sides (`_d<tag>_<side>_<k>`, k its number) and their netting's netted rows (`_n<tag>_<side>`), each the text of
 * its array.
 */
interface JudgeSettings {
	readonly secret: ObjectName
}

/** The type of the judge's tags (JudgeSettings): bigint, which holds every tag judgeTagOf reads, below 2^50. */
const tagType = "bigint"

/**
 * The suffixes of the judge's settings (JudgeSettings): its arm, its tags and its lock ids; of a table, by its tag, the
 * count of its captures since the judge last cleared it (`count`); of a table's side, its netted rows (`netted`), and
 * the stem of the rows each of its captures set (`captured`), which the capture's number, from 1 to the count, ends.
 * No two settings share a name: each stem ends in a letter or a digit its kind and tag fix, and a capture's number
 * follows its stem's last underscore.
 */
const judgeSuffixes = {
	armed: "_armed",
	tags: "_tags",
	locks: "_locks",
	run: "_run",
	count: (tag: number): string => `${tableStems.count}${tag}`,
	netted: (tag: number, side: ProbeSide): string => `${tableStems.netted}${tag}${sideMarks[side]}`,
	captured: (tag: number, side: ProbeSide): string =>
		`${tableStems.captured}${tag}${sideMarks[side]}${capturedEnd}`
} as const

/**
 * The parts of a table's settings' names (`judgeSuffixes`), which the judge's clearing composes from a tag's value
 * (`capturesCleared`) as a capture and a netting compose them from their own table's tag: the stem of each kind, the
 * mark of each side, and the underscore a capture's number follows.
 */
const tableStems = { count: "_c", netted: "_n", captured: "_d" } as const
const sideMarks: { readonly [S in ProbeSide]: string } = { added: "_a", removed: "_r" }
const capturedEnd = "_"

/**
 * The judge's clearing of the settings of every table it walked (`addRules` `tablesCleared`), each name composed from
 * the tag's value and the prefix off the secret's row (`prefixAt`), so the judge's text and its plans are the same
 * whatever tables the installation judges: the rows of each of a table's captures, from 1 to its count; then its count
 * and its netted sides. Only a setting that holds a text is set back, so the judge sets no name no function sets. The
 * first reads each count and leaves it; the second sets it back; neither reads a setting the other sets, so no row of
 * either depends on the order PostgreSQL evaluates its rows in:
 *
 *   PERFORM set_config(<prefix> || '_d' || r2.c1::text || r4.c1 || '_' || r3.c1::text, '', true) FROM <secret> AS r1,
 *     (SELECT DISTINCT r5.c1 FROM unnest(__tags) AS r5 (c1)) AS r2,
 *     LATERAL generate_series(1, coalesce(nullif(current_setting(<prefix> || '_c' || r2.c1::text, true), ''), '0')::integer) AS r3 (c1),
 *     (VALUES ('_a'), ('_r')) AS r4 (c1)
 *     WHERE r1.ctid = '(0,1)' AND current_setting(<that name>, true) <> '';
 *   PERFORM set_config(<prefix> || r3.c1 || r2.c1::text || r3.c2, '', true) FROM <secret> AS r1, (...) AS r2,
 *     (VALUES ('_c', ''), ('_n', '_a'), ('_n', '_r')) AS r3 (c1, c2)
 *     WHERE r1.ctid = '(0,1)' AND current_setting(<that name>, true) <> '';
 */
const capturesCleared = (settings: JudgeSettings): readonly [PlStatement, PlStatement] => {
	const prefix = prefixAt("r1")
	const tag = cast(col("r2", "c1"), types.text)
	const text = (value: string): Expr => lit.text(value, types.text)
	const joined = (parts: NonEmptyReadonlyArray<Expr>): Expr =>
		parts.slice(1).reduce((left, right) => binary("||", left, right), parts[0])
	const tags = derived(
		select(
			distinctCore(
				[targetAs(col("r5", "c1"), "c1")],
				[
					{
						kind: "function",
						call: call("unnest", [variable(judgeNames.tags)]),
						alias: "r5",
						columns: { kind: "named", names: ["c1"], ordinality: false },
						lateral: false,
						rows: "operand"
					}
				],
				[]
			)
		),
		"r2",
		false
	)
	const values = (
		alias: string,
		rows: NonEmptyReadonlyArray<ReadonlyArray<string>>,
		columns: NonEmptyReadonlyArray<string>
	): FromSource => ({
		kind: "values",
		rows: mapNonEmpty(rows, (row) => row.map(text)),
		alias,
		columns
	})
	/** `set_config(<name>, '', true)` at each row where `name` holds a text. */
	const cleared = (from: ReadonlyArray<FromSource>, name: Expr): PlStatement => ({
		kind: "perform",
		query: core(
			[{ expr: clearedSetting(name), name: { kind: "derived" } }],
			[secretRead(settings, "r1"), tags, ...from],
			[secretRowAt("r1"), ne(call("current_setting", [name, lit.bool(true)]), text(""))]
		)
	})
	return [
		cleared(
			[
				{
					kind: "function",
					call: call("generate_series", [
						lit.int(1, types.integer),
						capturedCount(joined([prefix, text(tableStems.count), tag]))
					]),
					alias: "r3",
					columns: { kind: "named", names: ["c1"], ordinality: false },
					lateral: true,
					rows: "operand"
				},
				values("r4", [[sideMarks.added], [sideMarks.removed]], ["c1"])
			],
			joined([
				prefix,
				text(tableStems.captured),
				tag,
				col("r4", "c1"),
				text(capturedEnd),
				cast(col("r3", "c1"), types.text)
			])
		),
		cleared(
			[
				values(
					"r3",
					[
						[tableStems.count, ""],
						[tableStems.netted, sideMarks.added],
						[tableStems.netted, sideMarks.removed]
					],
					["c1", "c2"]
				)
			],
			joined([prefix, col("r3", "c1"), tag, col("r3", "c2")])
		)
	]
}

/**
 * The variable of a part's judge run's mark (`partFoundings`): the UUID the judge draws at its run's start and sets in
 * its run's setting (`judgeSuffixes.run`, `runDrawn`), which a sealed unit's founding probes read and write
 * (physical/ddl/seal.ts FoundingProbes).
 */
const runVariable = "__run"

/**
 * The judge's draw of its run's mark at its run's start (`runVariable`): `__set := set_config(<prefix> || '_run',
 * gen_random_uuid()::text, true)`, a version 4 UUID, so no two runs of a transaction, nor of two, draw one. A login
 * that resets it, RESET ALL between runs, resets nothing a founding probe trusts: each run draws its own before any
 * part reads it, and a key's mark stands in the founding table, never in a setting.
 */
const runDrawn = (settings: JudgeSettings): PlStatement => ({
	kind: "assign",
	target: settingVariables.set,
	value: setTo(
		settingName(settings, judgeSuffixes.run),
		cast(call("gen_random_uuid", []), types.text)
	)
})

/**
 * The variables every function that names a setting of the judge's holds: the prefix it read at its start
 * (`prefixRead`), and the text each `set_config` it runs returns, which it discards (`settingsSet`).
 */
const settingVariables = {
	prefix: "__prefix",
	set: "__set"
} as const

/** The declarations of the setting variables (`settingVariables`): the prefix's and the discarded text's. */
const prefixDeclaration: PlDeclaration = { name: settingVariables.prefix, type: types.text }
const setDeclaration: PlDeclaration = { name: settingVariables.set, type: types.text }

/**
 * The function's read of the judge's prefix into its variable (`settingVariables`), its first statement where it names
 * a setting: `SELECT 'grizzle.j' || encode(substring(r1.secret, 1, 16), 'hex') FROM <secret> AS r1 WHERE r1.ctid =
 * '(0,1)' INTO __prefix` (`addJudgeSecret`), which computes the prefix from the secret's row as it runs, so no plan
 * holds it, which a session's debug_print_plan would print to its client.
 */
const prefixRead = (settings: JudgeSettings): PlStatement => ({
	kind: "into",
	statement: provedSelect(
		"oneRow",
		[{ expr: prefixAt("r1"), name: { kind: "derived" } }],
		[secretRead(settings, "r1")],
		[secretRowAt("r1")]
	),
	into: [settingVariables.prefix]
})

/**
 * The name of the judge's setting of `suffix` (JudgeSettings): `__prefix || '<suffix>'`, the prefix the function read
 * (`prefixRead`). Every expression that names one is a simple expression of PL/pgSQL, an assignment or an IF's condition,
 * which it plans generically, never with a variable's value, so no plan holds a setting's name.
 */
const settingName = (_settings: JudgeSettings, suffix: string): Expr => prefixedName(suffix)

/** `__prefix || '<suffix>'`: a setting of the judge's by its suffix (`settingName`). */
const prefixedName = (suffix: string): Expr =>
	binary("||", variable(settingVariables.prefix), lit.text(suffix, types.text))

/**
 * The value of the judge's setting `name` as `type`, an array's: `coalesce(nullif(current_setting(<name>, true), ''),
 * '{}')::<type>`, the empty array where the transaction set none, or set it back to the empty text, as each transaction
 * ends with every setting it named and the judge sets each it read.
 */
const settingArray = (name: Expr, type: TypeRef): Expr =>
	cast(
		firstNonNull([
			{
				kind: "nullif",
				expr: call("current_setting", [name, lit.bool(true)]),
				absent: lit.text("", types.text)
			},
			lit.text("{}", types.text)
		]),
		type
	)

/**
 * The count of a table's captures since the judge last cleared it (JudgeSettings, judgeSuffixes `count`), the setting
 * `name` as an integer: `coalesce(nullif(current_setting(<name>, true), ''), '0')::integer`, 0 where none stands.
 */
const capturedCount = (name: Expr): Expr =>
	cast(
		firstNonNull([
			{
				kind: "nullif",
				expr: call("current_setting", [name, lit.bool(true)]),
				absent: lit.text("", types.text)
			},
			lit.text("0", types.text)
		]),
		types.integer
	)

/**
 * The name of the rows one capture of a table's side set (judgeSuffixes `captured`): `<prefix> || '<stem>' || k::text`,
 * `k` the capture's number, from 1 to its table's count. `prefix` is the function's prefix variable in a simple
 * expression (`settingName`), and the prefix off the secret's row in a statement PostgreSQL plans with its variables'
 * values (`prefixAt`), so no plan holds the prefix.
 */
const capturedName = (prefix: Expr, stem: string, k: Expr): Expr =>
	binary("||", binary("||", prefix, lit.text(stem, types.text)), cast(k, types.text))

/** The secret's table read under `alias` (JudgeSettings), at its one row (`secretRowAt`). */
const secretRead = (settings: JudgeSettings, alias: string): FromSource => ({
	kind: "table",
	table: settings.secret,
	alias
})

/** That the secret read under `alias` stands at its one row, by its tuple id (`secretRow`): one heap fetch. */
const secretRowAt = (alias: string): Expr => eq(col(alias, "ctid"), secretRow)

/**
 * The judge's prefix off the secret read under `alias` (`secretRead`): `'grizzle.j'` and the hex of its first 16
 * bytes, a value its statement computes as it runs, never a constant of its plan.
 */
const prefixAt = (alias: string): Expr =>
	binary(
		"||",
		lit.text("grizzle.j", types.text),
		call("encode", [
			call("substring", [
				col(alias, secretColumn),
				lit.int(1, types.integer),
				lit.int(16, types.integer)
			]),
			lit.text("hex", types.text)
		])
	)

/** `set_config(<name>, <value>, true)`: the judge's setting `name` set to the text `value` until the transaction ends. */
const setTo = (name: Expr, value: Expr): Expr => call("set_config", [name, value, lit.bool(true)])

/** The judge's setting `name`, an array of `type`, set to its value with `more` appended (`settingArray`). */
const appendedTo = (name: Expr, type: TypeRef, more: Expr): Expr =>
	setTo(name, cast(binary("||", settingArray(name, type), more), types.text))

/** The judge's setting `name` set back to the empty text. */
const clearedSetting = (name: Expr): Expr => setTo(name, lit.text("", types.text))

/**
 * The judge's settings `values` sets, each a `set_config` (`setTo`), in its order, each an assignment of its own to
 * `__set` (`settingVariables`): a simple expression, never a PERFORM, whose plan PostgreSQL may make with the prefix's
 * value folded in.
 */
const settingsSet = (values: NonEmptyReadonlyArray<Expr>): NonEmptyReadonlyArray<PlStatement> =>
	mapNonEmpty(values, (value) => ({ kind: "assign", target: settingVariables.set, value }))

/**
 * The smallest integer type that holds every ordinal below `count`, from 0: a judged table's tag (JudgeSettings), a
 * part's ordinal in the judge's dispatch (`addRules`).
 */
const ordinalType = (count: number): OrdinalType =>
	count <= 2 ** 15 ? "smallint" : count <= 2 ** 31 ? "integer" : "bigint"

/** An integer type an ordinal is held in (`ordinalType`). */
type OrdinalType = "smallint" | "integer" | "bigint"

/** An array of the builtin type `name`'s values: of ordinals, lock ids or the judge's passes' flags. */
const arrayOf = (name: OrdinalType | "boolean"): TypeRef => ({
	kind: "builtin",
	name,
	array: true
})

/**
 * How a judged table's netting delivers the deltas it netted to the parts that read them (rules.ts addRules's
 * nettings): `logged`, as the table's netted settings (`_n<tag>_<side>`), which each of its readers reads, where two
 * parts or more read them; or `returned`, as one row of `row`, the table's netted row type (identity.ruleNettedRow), to
 * the one part that reads them, which calls the netting itself, so nothing sets them.
 */
type Delivery =
	| { readonly kind: "logged" }
	| { readonly kind: "returned"; readonly row: ObjectName }

/**
 * The judge's variables (`judgeDeclarations`), none a delta's: the tags of every table its walks walked (`__tags`),
 * which each part it calls takes (`partBody`) and its clearing reads; the tags its latest walk read; the tag a dispatch
 * reads; the ordinals of the parts the walked tags made due; the part a pass's dispatch calls; a pass's bounds and
 * whether a walk follows it; the lock ids its borrow takes (`judgeBorrow`); and the setting variables
 * (`settingVariables`).
 */
export const judgeNames = {
	tags: "__tags",
	walked: "__walked",
	tag: "__tag",
	due: "__due",
	part: "__part",
	lo: "__lo",
	hi: "__hi",
	again: "__again",
	locks: "__locks"
} as const

/** The declarations of the judge's variables (`judgeNames`), its tags of `tag` and its parts' ordinals of `part`. */
const judgeDeclarations = (tag: OrdinalType, part: OrdinalType): ReadonlyArray<PlDeclaration> => [
	{ name: judgeNames.tags, type: arrayOf(tag) },
	{ name: judgeNames.walked, type: arrayOf(tag) },
	{ name: judgeNames.tag, type: types[tag] },
	{ name: judgeNames.due, type: arrayOf(part) },
	{ name: judgeNames.part, type: types[part] },
	{ name: judgeNames.lo, type: types[part] },
	{ name: judgeNames.hi, type: types[part] },
	{ name: judgeNames.again, type: types.boolean },
	{ name: judgeNames.locks, type: lockIds },
	{ name: captureNames.at, type: types.tid },
	prefixDeclaration,
	setDeclaration
]

/** A PL/pgSQL variable's value. */
const variable = (name: string): Expr => ({ kind: "plVar", name })

/**
 * The statements of `leaf` at the value `of` holds, an integer of `type` among `values`, ascending: a binary search over
 * them, each IF halving them, so a value reaches its leaf by ⌈log2(n)⌉ comparisons however many values there are,
 * and PL/pgSQL plans only the comparisons on its path, each once in a session. The judge's dispatch of what its walked
 * tags reach (`addRules`): every IF of a chain over each table or part, each its own expression PL/pgSQL plans at its
 * first run, cost a fresh session 20 to 96 ms at 932 of them where a tree of them cost 2 to 15 ms (PostgreSQL 19, at a
 * machine load of 500), its warm call 0.2 to 1 ms against 16 µs.
 *
 *   IF <of> < <the middle value> THEN <the tree of the values below it> ELSE <the tree of the rest> END IF
 */
const dispatched = (
	of: string,
	type: OrdinalType,
	values: ReadonlyArray<number>,
	leaf: (value: number) => ReadonlyArray<PlStatement>
): ReadonlyArray<PlStatement> => {
	const searched = (lo: number, hi: number): ReadonlyArray<PlStatement> => {
		if (hi - lo <= 1) {
			return lo < hi ? leaf(defined(values[lo], "a dispatched value")) : []
		}
		const mid = lo + Math.floor((hi - lo) / 2)
		return [
			{
				kind: "if",
				branches: [
					{
						condition: lt(
							variable(of),
							lit.int(defined(values[mid], "a dispatched value"), types[type])
						),
						body: searched(lo, mid)
					}
				],
				else: searched(mid, hi)
			}
		]
	}
	return searched(0, values.length)
}

/** `FOR __tag IN SELECT DISTINCT r1.c1 FROM unnest(<tags>) AS r1 (c1) LOOP <body> END LOOP`: `body` at each tag once. */
const eachTag = (tags: Expr, body: NonEmptyReadonlyArray<PlStatement>): PlStatement => ({
	kind: "forQuery",
	variables: [judgeNames.tag],
	query: select(
		distinctCore(
			[targetAs(col("r1", "c1"), "c1")],
			[
				{
					kind: "function",
					call: call("unnest", [tags]),
					alias: "r1",
					columns: { kind: "named", names: ["c1"], ordinality: false },
					lateral: false,
					rows: "operand"
				}
			],
			[]
		)
	),
	body
})

/**
 * The judge's walk of the tags its transaction's captures set since it walked last (`addRules`), dispatched to the
 * parts their tables reach: the tags setting read into `__walked` and set back to the empty text, so the next walk reads
 * only the tags its upkeeps' captures set after this one, appended to `__tags`, and each distinct walked tag's parts
 * marked due (`markedDue`, the parts of its table and its table's netting):
 *
 *   __walked := coalesce(nullif(current_setting(<tags>, true), ''), '{}')::<tag>[];
 *   __set := set_config(<tags>, '', true);
 *   __tags := __tags || __walked;
 *   FOR __tag IN SELECT DISTINCT r1.c1 FROM unnest(__walked) AS r1 (c1) LOOP <markedDue> END LOOP;
 *
 * Every walk is this one: a table's sides gather every capture's rows until the judge's end, so a netting run at a later
 * walk nets them all, the rows a stratum's upkeeps wrote with those before them.
 */
const walked = (
	settings: JudgeSettings,
	markedDue: ReadonlyArray<PlStatement>
): ReadonlyArray<PlStatement> => {
	const tags = settingName(settings, judgeSuffixes.tags)
	return [
		{
			kind: "assign",
			target: judgeNames.walked,
			value: settingArray(tags, arrayOf(tagType))
		},
		...settingsSet([clearedSetting(tags)]),
		{
			kind: "assign",
			target: judgeNames.tags,
			value: binary("||", variable(judgeNames.tags), variable(judgeNames.walked))
		},
		...(isNonEmpty(markedDue) ? [eachTag(variable(judgeNames.walked), markedDue)] : [])
	]
}

/**
 * The judge's refusal of a marker whose nonce its transaction's armed setting no longer holds (`addRules`): RESET ALL,
 * DISCARD or a reset of the setting after a capture set it, which also emptied every delta the transaction's captures
 * set before it, so the judge refuses the write (SQLSTATE 55000) where it would judge it over less than it wrote. A
 * capture after the reset arms again under a nonce of its own, which the first marker's never equals:
 *
 *   IF coalesce(current_setting(<armed>, true), '') <> NEW.nonce::text THEN RAISE ... USING ERRCODE = '55000' END IF;
 */
const armedHeld = (settings: JudgeSettings): PlStatement => ({
	kind: "if",
	branches: [
		{
			condition: {
				kind: "binary",
				op: "<>",
				left: firstNonNull([
					call("current_setting", [settingName(settings, judgeSuffixes.armed), lit.bool(true)]),
					lit.text("", types.text)
				]),
				right: cast(
					{
						kind: "field",
						record: { kind: "plSpecial", name: "NEW" },
						field: judgeMarkerColumn
					},
					types.text
				),
				schema: undefined
			},
			body: [
				triggerRefusal({
					errcode: "55000",
					constraint: { kind: "none" },
					message: "the rule judge's state of this transaction was reset before COMMIT",
					hint: "a RESET ALL or DISCARD after a write discards what the rule judge reads of it at COMMIT; write again in a transaction that resets no setting"
				})
			]
		}
	],
	else: []
})

/** The marker's trigger, the judge's, by its name: the constraint SET CONSTRAINTS names it by in its marker's schema. */
const judgeTrigger = identifierOf(identity.ruleJudge())

/**
 * The judge's run where it fires (`addRules`): at depth 1, at COMMIT or at a SET CONSTRAINTS ... IMMEDIATE between
 * statements, `judging`, every capture the transaction ran so far; nested inside a capture, where SET CONSTRAINTS ALL
 * IMMEDIATE fired it at the end of the capture's own INSERT of the marker's row, before the statement's other captures
 * ran (pg_trigger_depth() > 1), nothing judged: it defers its own constraint for the rest of the transaction and queues
 * its event again under the transaction's nonce (`markerEvent`), so a statement writing several judged tables is never
 * judged in part, and its rules are judged at COMMIT, or at the next SET CONSTRAINTS ... IMMEDIATE, over every capture:
 *
 *   IF pg_trigger_depth() > 1 THEN
 *     SET CONSTRAINTS <schema>.<the judge's trigger> DEFERRED;
 *     INSERT INTO <marker> AS r1 (nonce) VALUES (NEW.nonce) RETURNING r1.ctid INTO __at;
 *     DELETE FROM <marker> AS r1 WHERE r1.ctid = __at;
 *   ELSE <judging> END IF;
 *
 * An upkeep's capture inside the judge finds the arm the judge has not cleared and queues no event, so the judge never
 * fires inside itself.
 */
const judgeRun = (
	marker: ObjectName,
	judging: NonEmptyReadonlyArray<PlStatement>
): NonEmptyReadonlyArray<PlStatement> => [
	{
		kind: "if",
		branches: [
			{
				condition: gt(call("pg_trigger_depth", []), lit.int(1, types.integer)),
				body: [
					{
						kind: "setConstraints",
						timing: "deferred",
						constraints: [objectName(marker.schema, judgeTrigger)]
					},
					...markerEvent(marker, {
						kind: "field",
						record: { kind: "plSpecial", name: "NEW" },
						field: judgeMarkerColumn
					})
				]
			}
		],
		else: judging
	}
]

/**
 * The judge (`addRules`, identity.ruleJudge), created before its marker, whose trigger names it: its body names its
 * settings and functions in PL/pgSQL text alone, which PostgreSQL resolves where it runs it, never where it creates
 * it. `judging` its run, none where no table is judged, so no capture arms it, the judge an empty container every
 * installation holds that reads nothing and plans no query; its variables `declare`; created after `after`.
 */
const addJudge = (
	b: InstallBuilder,
	judging: ReadonlyArray<PlStatement>,
	declare: ReadonlyArray<PlDeclaration>,
	after: ReadonlyArray<Node<"setup" | "structure" | "validate">>
): Node<"validate"> => {
	const judge = objectName(b.schema, b.name(identity.ruleJudge()))
	const ddl: readonly [PlFunction, Revoke] = definerTrigger(judge, declare, judging)
	return b.add(
		{
			kind: "ruleJudge",
			ident: b.qualified("function", identity.ruleJudge()),
			ddl,
			reasons: [
				enforcement(`the rules over queries of schema ${b.owned.name}`),
				...b.model.rules.flatMap((rule) =>
					rule.holder === "judge" ? [{ kind: "law" as const, law: rule.law.id }] : []
				)
			],
			phase: "validate"
		},
		after
	)
}

/**
 * The judge's secret (JudgeSettings): its table (sql/ast.ts CreateSecret, identity.judgeSecret), one draw of the
 * installation's, owner-only, of which the prefix of the names of the judge's settings is `'grizzle.j'` and the hex of
 * its first 16 bytes (`prefixAt`). Each statement that names a setting reads the secret's one row itself, at its tuple
 * id (`secretRow`), one heap fetch, never a scan of the table: a function's read of the prefix into its variable
 * (`prefixRead`), and a netting's claim of its captures' rows (deltas.ts CapturedRows). No function stands between the
 * statement and the secret, so a session compiles and plans no body of its own for the prefix: the statement that reads
 * it is the one plan.
 *
 * So no login can name a setting of the judge: a placeholder setting is listed in neither pg_settings nor
 * pg_show_all_settings, a login cannot read the secret (42501), and no plan holds the prefix, which a statement computes
 * from the secret's row as it runs and only a variable of a function of the judge's holds, every expression naming a
 * setting by that variable a simple expression of PL/pgSQL, which it plans with no variable's value (`settingName`), so
 * none reads, sets or forges one. The secret is drawn once, by the migration that first creates it, and never replaced
 * (deploy/diff/diff.ts, `secret`), so the prefix is one for the installation's life.
 */
/**
 * The tuple id of a secret's one row (sql/ast.ts CreateSecret): the first item of its table's first page, where its
 * CREATE TABLE ... AS writes the one row it draws into the empty table, and where it stands for the table's life, since
 * no statement updates or deletes it, and a rewrite of the table or a dump's COPY writes it there again, alone.
 */
const secretRow: Expr = lit.text("(0,1)", types.tid)

const addJudgeSecret = (
	b: InstallBuilder
): { readonly secret: ObjectName; readonly node: Node<"structure"> } => {
	const secretIdent = identity.judgeSecret()
	const secret = objectName(b.schema, b.name(secretIdent))
	const node = b.add(
		{
			kind: "secret",
			ident: b.qualified("table", secretIdent),
			ddl: [
				...secretCreated(secret),
				revokedFromPublic(["ALL"], { kind: "TABLE", names: [secret] })
			],
			reasons: [enforcement("the names of the rule judge's settings")],
			phase: "structure"
		},
		[b.schemaNode]
	)
	return { secret, node }
}

/**
 * A capture's variables (`addCapture`): each side's array, by its delta's name, the nonce of its transaction's arm, the
 * tuple id of the marker row its arming inserts, and the lock ids its rows borrow, none a delta's.
 */
const captureNames = {
	armed: "__armed",
	at: "__at",
	locks: "__locks"
} as const

/** The variable a capture reads its transaction's armed nonce into, as the planned graph decides its test of it
 * (physical/planned/graph.ts PlannedJudge `capture`). */
export const plannedCapture: PlannedJudge["capture"] = {
	armed: captureNames.armed
}

/**
 * What a capture of one table sets beside its sides' rows (`logged`): its table's tag, and, where it holds a stored
 * relation's unit (JudgeBorrow), the lock id of a row of it read under an alias, the unit at the row's key under its
 * kind's rank, which the judge's borrow takes (`addRules`).
 */
interface CaptureOwn {
	readonly tag: number
	readonly locks: LockLogging
}

/**
 * What a capture sets of the units its rows hold (CaptureOwn `locks`): no lock id (`none`), a table that holds no stored
 * relation's unit, or a holder's twin (`heldCapture`), which a data step's capture swap runs while its transaction holds
 * the table whole; or the lock id of each row read under an alias (`logged`), the unit at the row's key.
 */
type LockLogging =
	| { readonly kind: "none" }
	| { readonly kind: "logged"; readonly of: (alias: string) => Expr }

/** A capture that sets no lock id (LockLogging `none`). */
const noLocks: LockLogging = { kind: "none" }

/**
 * What a capture sets of the rows its statement wrote, `logging`, each side's array a variable of the capture's named
 * by its delta, where one of them holds a row: the judge's prefix read (`prefixRead`); its number, its table's count of
 * captures plus 1, set as the count; its table's tag appended to the tags' setting, each side of `set`, those its
 * table's netting reads (JudgedTable `captured`), set under its own number (`_d<tag>_<side>_<k>`), which no later capture
 * reads or writes again, and the lock ids its rows borrow appended to the
 * lock ids' setting where its table holds a stored relation's unit, each once, of each side's rows, each by an
 * assignment of its own (`settingsSet`);
 * then, where the transaction's armed setting holds no nonce, the arm: a nonce drawn and set, and one row of the
 * marker inserted with it and deleted at once by its tuple id, which queues the marker's deferred trigger, the judge:
 *
 *   IF cardinality(<side>) > 0 OR ... THEN
 *     SELECT r1.c1 FROM <schema>.__judge_prefix() AS r1 (c1) INTO __prefix;
 *     [SELECT coalesce(array_agg(r2.c1), '{}') FROM (SELECT <lock id over r1> FROM unnest(<side>) AS r1 UNION ...)
 *       AS r2 (c1) INTO __locks;]
 *     __count := coalesce(nullif(current_setting(<the count>, true), ''), '0')::integer + 1;
 *     __set := set_config(<the tag's>, (coalesce(nullif(current_setting(<the tag's>, true), ''), '{}')::<tag>[]
 *       || <tag>)::text, true); __set := set_config(<the count>, __count::text, true);
 *     __set := set_config(<the side's stem> || __count::text, <side>::text, true); ...;
 *     [__set := <the lock ids appended as the tag is>;]
 *     __armed := nullif(current_setting(<armed>, true), '')::uuid;
 *     IF num_nonnulls(__armed) = 0 THEN
 *       __armed := gen_random_uuid();
 *       __set := set_config(<armed>, __armed::text, true);
 *       INSERT INTO <marker> AS r1 (nonce) VALUES (__armed) RETURNING r1.ctid INTO __at;
 *       DELETE FROM <marker> AS r1 WHERE r1.ctid = __at;
 *     END IF;
 *   END IF
 *
 * A transaction's captures write no row of any table but the marker's one, at its arm, and that row stands only until
 * the statement after its INSERT: every capture's cost is its own rows' text, however many captures the transaction
 * ran, and no two transactions meet on a row, an index or a page. A capture the judge's upkeeps run finds the arm the
 * judge has not yet cleared, so it arms nothing: the judge's next walk reads what it set. The lock ids are a capture's
 * to compute, where it holds its rows, so the judge's borrow names no holder (`addRules`).
 */
const logged = (
	settings: JudgeSettings,
	marker: ObjectName,
	own: CaptureOwn,
	logging: NonEmptyReadonlyArray<JudgedSide>,
	set: NonEmptyReadonlyArray<JudgedSide>
): PlStatement => {
	/** The lock ids of the rows of `logging`'s sides, each once: a side's rows read DISTINCT, two sides' by UNION. */
	const lockIdsOf = (lockOf: (alias: string) => Expr): Select => {
		const from = (side: JudgedSide): FromSource => ({
			kind: "function",
			call: call("unnest", [variable(side.delta.name)]),
			alias: "r1",
			columns: { kind: "named", names: [], ordinality: false },
			lateral: false,
			rows: "operand"
		})
		const arm = (side: JudgedSide): SetOperand =>
			core([targetAs(lockOf("r1"), "c1")], [from(side)], [])
		const [l0, l1, ...ls] = logging
		return l1 === undefined
			? select(distinctCore([targetAs(lockOf("r1"), "c1")], [from(l0)], []))
			: select(setOperation("UNION", [arm(l0), arm(l1), ...ls.map(arm)]))
	}
	/** The statements that read the rows' lock ids into `__locks`, and their append to the lock ids' setting. */
	const lockSet = ((): {
		readonly statements: ReadonlyArray<PlStatement>
		readonly appended: ReadonlyArray<Expr>
	} => {
		switch (own.locks.kind) {
			case "none":
				return { statements: [], appended: [] }
			case "logged":
				return {
					statements: [
						{
							kind: "into",
							statement: provedSelect(
								"oneRow",
								[
									{
										expr: rowsArray(col("r2", "c1"), lockIds, { kind: "unordered" }),
										name: { kind: "derived" }
									}
								],
								[derived(namedQuery(lockIdsOf(own.locks.of), ["c1"]), "r2", false)],
								[]
							),
							into: [captureNames.locks]
						}
					],
					appended: [
						appendedTo(
							settingName(settings, judgeSuffixes.locks),
							lockIds,
							variable(captureNames.locks)
						)
					]
				}
		}
	})()
	const armed = settingName(settings, judgeSuffixes.armed)
	/** The count of the table's captures, this one's number once it adds itself. */
	const count = settingName(settings, judgeSuffixes.count(own.tag))
	/** The count set to this capture's number, the count before it plus 1, which set_config returns: its first side's
	 * name ends with it, its other sides' with the count it set. */
	const counted = setTo(
		count,
		cast(binary("+", capturedCount(count), lit.int(1, types.integer)), types.text)
	)
	const arm: PlStatement = {
		kind: "if",
		branches: [
			{
				condition: eq(
					call("num_nonnulls", [variable(captureNames.armed)]),
					lit.int(0, types.integer)
				),
				body: [
					{ kind: "assign", target: captureNames.armed, value: call("gen_random_uuid", []) },
					...settingsSet([setTo(armed, cast(variable(captureNames.armed), types.text))]),
					...markerEvent(marker, variable(captureNames.armed))
				]
			}
		],
		else: []
	}
	return {
		kind: "if",
		branches: [
			{
				condition: anyHolds(mapNonEmpty(logging, (side) => side.delta.name)),
				body: [
					prefixRead(settings),
					...lockSet.statements,
					...settingsSet([
						appendedTo(
							settingName(settings, judgeSuffixes.tags),
							arrayOf(tagType),
							lit.int(own.tag, types[tagType])
						),
						...mapNonEmpty(set, (side, at) =>
							setTo(
								capturedName(
									variable(settingVariables.prefix),
									judgeSuffixes.captured(own.tag, side.side),
									at === 0 ? counted : call("current_setting", [count])
								),
								cast(variable(side.delta.name), types.text)
							)
						),
						...lockSet.appended
					]),
					{
						kind: "assign",
						target: captureNames.armed,
						value: cast(
							{
								kind: "nullif",
								expr: call("current_setting", [armed, lit.bool(true)]),
								absent: lit.text("", types.text)
							},
							types.uuid
						)
					},
					arm
				]
			}
		],
		else: []
	}
}

/**
 * One row of the judge's marker holding `nonce`, inserted and deleted at once by its tuple id, so the marker holds no row
 * past the statement while the INSERT's event, the marker's deferred trigger, the judge, stands queued:
 *
 *   INSERT INTO <marker> AS r1 (nonce) VALUES (<nonce>) RETURNING r1.ctid INTO __at;
 *   DELETE FROM <marker> AS r1 WHERE r1.ctid = __at;
 *
 * A capture's arm queues it (`logged`), and the judge again where it fires nested inside a capture (`judgeRun`).
 */
const markerEvent = (marker: ObjectName, nonce: Expr): readonly [PlStatement, PlStatement] => [
	{
		kind: "into",
		statement: {
			kind: "insert",
			with: { kind: "none" },
			table: marker,
			alias: { kind: "as", name: "r1" },
			onConflict: { kind: "none" },
			returning: [{ expr: col("r1", "ctid"), name: { kind: "derived" } }],
			columns: [judgeMarkerColumn],
			source: { kind: "values", rows: [[nonce]] }
		},
		into: [captureNames.at]
	},
	{
		kind: "modify",
		statement: {
			kind: "delete",
			with: { kind: "none" },
			table: marker,
			alias: "r1",
			using: [],
			where: [eq(col("r1", "ctid"), variable(captureNames.at))],
			returning: []
		}
	}
]

/** An array of lock ids (write/borrow/lock.ts lockId), each an int8. */
const lockIds = arrayOf("bigint")

/**
 * A table's capture (`addRules`): one transition trigger per event, each recorded in `events`, each running a function of
 * its own (identity.ruleCapture), which builds the array of each side's rows the statement wrote that its event reads
 * (deltas.ts captured) and logs them (`logged`), so PL/pgSQL, which compiles a trigger function once for each trigger
 * that runs it, compiles an event's statements alone, and no body tests TG_OP:
 *
 * - INSERT, where a side of news stands: the rows the statement put, each counted 1;
 * - UPDATE, of the sides that read a column: the side of news the rows whose image the statement changed, as it put
 *   them, each counted 1, and as it found them, each -1; the side of olds those it found;
 * - DELETE: the side of news the rows the statement removed, each counted -1; the side of olds those it found.
 *
 * A statement whose rows change no image a side reads logs nothing. The function returns NEW, which PostgreSQL ignores
 * of an AFTER statement trigger. A holder of a stored relation's unit, whose capture logs each row's lock id
 * (LockLogging `logged`), holds beside each its twin (identity.heldCapture), the same capture logging none, which its
 * trigger names (sql/ast.ts TriggerTwin) so a data step's capture swap finds it in the catalog: so every holder's
 * twin stands wherever its capture does, its sibling holders' among them, and no capture a swap meets lacks one.
 */
const addCapture = (
	b: InstallBuilder,
	t: JudgedTable,
	settings: JudgeSettings,
	marker: ObjectName,
	own: CaptureOwn,
	after: ReadonlyArray<Node<"setup" | "structure" | "validate">>,
	events: Set<TransitionEvent>
): void => {
	const relation = t.relation
	const side = (s: ProbeSide): JudgedSide | undefined => t.sides.find((x) => x.side === s)
	const news = side("added")
	const olds = side("removed")
	/**
	 * `side`'s array of the rows `reads` read, each a `captured` read of a transition table, the second's appended to the
	 * first's.
	 */
	const into = (
		s: JudgedSide,
		reads: readonly [CapturedRead] | readonly [CapturedRead, CapturedRead]
	): ReadonlyArray<PlStatement> =>
		reads.map((read, at) =>
			captured(b.schema, relation, s, read, at === 0 ? [] : [variable(s.delta.name)])
		)
	/**
	 * The sides of `sides`, an event's, whose rows its capture sets (JudgedTable `captured`): never none, as an event that
	 * fills olds that nets from news fills news too.
	 */
	const setBy = (sides: NonEmptyReadonlyArray<JudgedSide>): NonEmptyReadonlyArray<JudgedSide> => {
		const [s0, ...ss] = sides.filter((s) => t.captured.includes(s))
		return [defined(s0, `a side of ${relation.name} an event's capture sets`), ...ss]
	}
	/**
	 * An event's capture: the sides it fills, and its statements, each of `writes` into its side's array, then the logging
	 * of those sides.
	 */
	const branch = (
		event: TransitionEvent,
		writes: NonEmptyReadonlyArray<{
			readonly side: JudgedSide
			readonly values: readonly [CapturedRead] | readonly [CapturedRead, CapturedRead]
		}>
	): {
		readonly event: TransitionEvent
		readonly sides: NonEmptyReadonlyArray<JudgedSide>
		readonly body: (logging: CaptureOwn) => NonEmptyReadonlyArray<PlStatement>
	} => {
		const sides = mapNonEmpty(writes, (w) => w.side)
		return {
			event,
			sides,
			body: (logging) =>
				appendNonEmpty(
					writes.flatMap((w) => into(w.side, w.values)),
					logged(settings, marker, logging, sides, setBy(sides))
				)
		}
	}
	const updatedSides = [news, olds].flatMap((s): ReadonlyArray<JudgedSide> =>
		s === undefined || s.read.length === 0 ? [] : [s]
	)
	const [u0, ...us] = updatedSides
	const [d0, ...ds] = [news, olds].flatMap((s): ReadonlyArray<JudgedSide> =>
		s === undefined ? [] : [s]
	)
	const branches = [
		...(news === undefined
			? []
			: [branch("insert", [{ side: news, values: [[transitionTables.news]] }])]),
		...(u0 === undefined
			? []
			: [
					branch(
						"update",
						mapNonEmpty([u0, ...us], (s) => ({
							side: s,
							values:
								s.side === "added"
									? ([
											[transitionTables.news, transitionTables.olds],
											[transitionTables.olds, transitionTables.news]
										] as const)
									: ([[transitionTables.olds, transitionTables.news]] as const)
						}))
					)
				]),
		...(d0 === undefined
			? []
			: [
					branch(
						"delete",
						mapNonEmpty([d0, ...ds], (s) => ({
							side: s,
							values: [[transitionTables.olds]] as const
						}))
					)
				])
	]
	const reasons: ReadonlyArray<PhysicalReason> = [
		...t.rules.map(({ rule }) => ({ kind: "law" as const, law: rule.law.id })),
		...t.upkeeps.map((u) => enforcement(`derived relation ${u.relation}`))
	]
	for (const { event, sides, body } of branches) {
		/** The capture's function under `named`, logging as `logging` says: its object, and its name. */
		const captureFunction = (
			named: Identity<"ruleCapture" | "heldCapture">,
			logging: CaptureOwn
		): { readonly node: Node<"setup" | "validate">; readonly fn: ObjectName } => {
			const fn = objectName(b.schema, b.name(named))
			const [created, revoke] = definerTrigger(
				fn,
				[
					...sides.map((s) => ({ name: s.delta.name, type: deltaArrayType(b.schema, s.delta) })),
					{ name: captureNames.armed, type: types.uuid },
					{ name: captureNames.at, type: types.tid },
					prefixDeclaration,
					setDeclaration,
					...lockVariables(logging.locks)
				],
				body(logging)
			)
			const ddl: readonly [PlFunction, Revoke] = [
				{ ...created, runsUnder: deltaTextRunsUnder(sides.map((s) => s.delta)) },
				revoke
			]
			const node = b.add(
				{
					kind: "lawFunction",
					ident: b.qualified("function", named),
					ddl,
					reasons,
					phase: "validate"
				},
				[tableNode(b, relation), ...after]
			)
			return { node, fn }
		}
		const ordinary = captureFunction(identity.ruleCapture(relation.name, event), own)
		/**
		 * The trigger's twin and its object: none for a capture that logs no lock id; a holder's, its capture logging none
		 * (identity.heldCapture), which a data step's capture swap runs while its transaction holds the table whole.
		 */
		const twinned = ((): {
			readonly twin: TriggerTwin
			readonly nodes: ReadonlyArray<Node<"setup" | "validate">>
		} => {
			switch (own.locks.kind) {
				case "none":
					return { twin: { kind: "alone" }, nodes: [] }
				case "logged": {
					const held = captureFunction(identity.heldCapture(relation.name, event), {
						tag: own.tag,
						locks: noLocks
					})
					return { twin: { kind: "twin", function: held.fn }, nodes: [held.node] }
				}
			}
		})()
		events.add(event)
		const trigger: CreateTransitionTrigger = {
			kind: "createTransitionTrigger",
			name: identifierOf(identity.captureTrigger(event)),
			table: b.names.relation(relation.name),
			event,
			function: ordinary.fn,
			twin: twinned.twin
		}
		b.add(
			{
				kind: "lawTrigger",
				ident: {
					kind: "trigger",
					schema: b.names.levelOf(relation.name),
					relation: b.names.relationNamed(relation.name),
					name: identity.captureTrigger(event)
				},
				ddl: [trigger],
				reasons,
				phase: "validate"
			},
			[ordinary.node, ...twinned.nodes, tableNode(b, relation)]
		)
	}
}

/** The variable a capture reads its rows' lock ids into, where it logs them (LockLogging). */
const lockVariables = (
	locks: LockLogging
): ReadonlyArray<{ readonly name: string; readonly type: TypeRef }> => {
	switch (locks.kind) {
		case "none":
			return []
		case "logged":
			return [{ name: captureNames.locks, type: lockIds }]
	}
}
