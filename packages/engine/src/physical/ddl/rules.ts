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
	type JudgeRegion,
	type UpkeepPart
} from "#compiler/core/identity.ts"
import type { LawId } from "#compiler/core/ids.ts"
import { once } from "#compiler/core/lazy.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import type { SourceLoc } from "#compiler/core/loc.ts"
import { compareNumbers, compareStrings } from "#compiler/core/order.ts"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { noClock } from "#compiler/ir/clock.ts"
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
import { definerTrigger, revokedFromPublic, revokeExecute } from "#compiler/physical/ddl/definer.ts"
import {
	type CapturedRead,
	captured,
	type RuleDelta,
	deltaArrayType,
	deltaOf,
	deltaRelation,
	deltaRowType,
	deltaRowTypeCreate,
	type DeltaSelection,
	DeltaSelections,
	eventRow,
	headed,
	holdsRows,
	type JudgedSide,
	loggedRows,
	nettable,
	netted,
	nettedRemoved,
	noEventRow,
	selectionsMade
} from "#compiler/physical/ddl/deltas.ts"
import { unaliased } from "#compiler/physical/derived/definition.ts"
import { enforcement, type Node } from "#compiler/physical/obligations/graph.ts"
import {
	deltaTypeKey,
	type PlannedDelta,
	type PlannedJudge
} from "#compiler/physical/planned/graph.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import {
	type ConflictAction,
	type CreateRowType,
	type CreateTransitionTrigger,
	type Delete,
	type Expr,
	type FromSource,
	type Insert,
	type ObjectName,
	type OnConflict,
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
	type TriggerTwin
} from "#compiler/sql/ast.ts"
import {
	judgeLogColumns,
	type NameKey,
	nameKey,
	selectColumns,
	transitionTables,
	ctesOfWith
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
	gt,
	lit,
	lt,
	ne,
	notExists,
	grouped,
	objectName,
	operandSelect,
	or,
	provedCore,
	provedSelect,
	qualifiedCall,
	select,
	setOperation,
	simpleSelect,
	targetAs,
	types,
	whenExists,
	whenFound
} from "#compiler/sql/build.ts"
import { assignments, ungenerated } from "#compiler/sql/generation.ts"
import { freshNames, NameSupply, namedQuery } from "#compiler/sql/naming.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import { type AccessIndexRequest, type IndexKey, keyTermText } from "#compiler/sql/requests.ts"
import { identityHooks, Transform } from "#compiler/sql/transform.ts"
import { installedTypes } from "#compiler/sql/type-schemas.ts"
import { classOfId, lockId, lockKey } from "#compiler/write/borrow/lock.ts"
import { borrowQuery, type LockTerms } from "#compiler/write/borrow/statement.ts"
import { groupBy } from "#compiler/write/defined.ts"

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

/** The SQLSTATE condition a rule's kind raises under. */
const conditionOf = (rule: RuleTrigger): string => conditionOfLaw(lawOfRule(rule.rule))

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
	target: TheoryTable,
	keys: NonEmptyReadonlyArray<LawEqualityKey>
): NonEmptyReadonlyArray<LawKeyBlock> => {
	const relation = target.name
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
		const target = b.model.theory.relations[request.relation]
		if (target === undefined || target.kind === "closed") {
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
					const field = target.fields.find((f) => f.name === c.field)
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
			const field = target.fields.find((f) => f.name === of.field)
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
		const fixed = isNonEmpty(bound) ? unitLead(by, target, bound) : []
		const asked = (keys: LawIndexKeys): ReadonlyArray<IndexRequest> => [
			{
				relation: target.name,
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
	readonly needs: CallNeeds
}

/**
 * What a call's statements need of the transaction's deltas to find a row, beyond a row of a selection it takes
 * (`partBody`), each leaf a selection the call takes holding a row: nothing more (`always`), or, a founded form's
 * (analysis/theory/unit.ts FoundingNeeds), its need over those selections. Over selections that meet neither its
 * statements find no row.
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
	| { readonly kind: "dropped"; readonly statement: Delete }
	| {
			readonly kind: "kept"
			readonly statement: Delete
			readonly into: PlDeclaration
			/** The CTE the DELETE is, and its read, by the statement that aggregates its rows: names past the DELETE's. */
			readonly cte: string
			readonly alias: string
	  }

/**
 * A removal's statement and the variable it fills: a dropped one's DELETE alone, and a kept one's rows aggregated into
 * its array, the empty array where it deletes none, `WITH <cte> AS (<delete>) SELECT coalesce(array_agg(<alias>.c1),
 * '{}') FROM <cte> AS <alias> INTO <into>`, so no array of the judge is NULL.
 */
const removing = (
	r: Removal
): { readonly declare: ReadonlyArray<PlDeclaration>; readonly statement: PlStatement } => {
	switch (r.kind) {
		case "dropped":
			return { declare: [], statement: { kind: "modify", statement: r.statement } }
		case "kept":
			return {
				declare: [r.into],
				statement: {
					kind: "into",
					statement: {
						...select(
							provedCore(
								"oneRow",
								[
									targetAs(
										firstNonNull([
											call("array_agg", [col(r.alias, "c1")]),
											lit.text("{}", r.into.type)
										]),
										"c1"
									)
								],
								[cteRefAs(r.cte, r.alias)],
								[]
							)
						),
						with: {
							kind: "ctes",
							recursive: false,
							ctes: [{ name: r.cte, materialized: "planner", query: r.statement }]
						}
					},
					into: [r.into.name]
				}
			}
	}
}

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
						sides: [s0, ...ss]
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
 * Where a part runs a call (`partBody`), one expression, so a session plans one condition a call: where it needs nothing
 * more, a selection it takes holds a row; else its need holds, each leaf a selection the call takes (`takenNeeds`), so a
 * selection it takes holds a row there too.
 */
const callRuns = (judged: JudgedCall): Expr =>
	judged.needs.kind === "always"
		? anyHolds(mapNonEmpty(judged.params, (p) => p.variable))
		: needHolds(judged.needs)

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
 * which takes the tuple ids of the transaction's log rows the judge walked and their tables' tags, and those of the
 * netted rows the judge's nettings logged and their tables' tags (`judgeNames`):
 *
 * - its claim of each delta it reads (`claims`): for each table one of them is a side of, where the transaction logged a
 *   row of it, each such delta claimed from the log and netted once by the table's netting (`addRules`'s nettings),
 *   read off the row it logged where two parts or more read the table, else the row it returns to the part, which calls
 *   it, so it holds delta.added; else each the empty array. A part claims only its own deltas, so a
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
	functionOf: (call: JudgedCall) => ObjectName
): PlBlock => {
	const [first, ...rest] = part.blocks.flatMap((j) => j.calls)
	const calls: NonEmptyReadonlyArray<JudgedCall> = [defined(first, "a part's first call"), ...rest]
	const made = [
		...new Map(calls.flatMap((c) => c.params.map((p) => [p.variable, p] as const))).values()
	].toSorted((x, y) => compareStrings(x.order, y.order))
	const own = made.filter((selection) => isNonEmpty(selection.conditions))
	const making = selectionsMade(schema, own)
	return {
		declare: [
			...claims.declare,
			...own.map((selection) => ({
				name: selection.variable,
				type: deltaArrayType(schema, selection.delta)
			})),
			...making.declare
		],
		body: concatNonEmpty(
			[...claims.body, ...making.body],
			mapNonEmpty(calls, (blockCall): PlStatement => ({
				kind: "if",
				branches: [
					{
						condition: callRuns(blockCall),
						body: [
							performed(
								functionOf(blockCall),
								blockCall.params.map((p): Expr => ({ kind: "plVar", name: p.variable }))
							)
						]
					}
				],
				else: []
			}))
		)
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
 *   each it removed -1. A statement that wrote none of them logs nothing. Otherwise it appends them to the transaction's
 *   log (`logged`): one INSERT of the arrays into its table's rows (sql/ast.ts CreateJudgeRows), a table of its sides
 *   alone, then one INSERT of its own row into the log, under its table's tag, naming that row by tuple id, with the lock
 *   ids its rows borrow where its table holds a stored relation's unit, offered to the transaction's slot, which the first capture's row
 *   takes; a later one's row goes beside it, linked to the transaction's newest row before it, whose tuple id the slot's
 *   head holds, and the head moves to it. No capture rewrites a row another wrote, but the second's one move of the
 *   first's row out of the slot, so a capture costs the rows it logs, however many captures came before it in the
 *   transaction.
 * - The log (sql/ast.ts CreateJudgeLog): one UNLOGGED table of the installation, and beside it each judged table's rows
 *   (CreateJudgeRows), made by its migration once, never by a session, so no connection writes the catalog to judge a
 *   write, whatever it writes: one row of each capture, linked to the one before it by tuple id, naming its rows in its
 *   table's rows by tuple id, so no statement over the log or a table's rows plans or forms another table's sides,
 *   tagged by its table: the judged table's dense ordinal in its relation's name
 *   order, the smallest integer type that holds their count, numbered at compile time; and, from a transaction's second
 *   capture, its head, holding no delta, the tuple id of its newest row. A transaction's slot, its one row keyed by its
 *   64-bit id under the log's UNIQUE constraint (`slotConflict`), holds its first capture's row, or its head from its second
 *   capture on, so a transaction of one capture writes one row. No row outlives its transaction, the judge deleting
 *   every row it walked and the slot. Every statement reads the log by tuple id or by the slot through ON CONFLICT
 *   (`slotRead`), so no read of it scans the log: a transaction reads its own rows and no other's, whatever the log
 *   holds of other transactions; a table's rows are read and deleted by tuple id alike. A capture's row moves only once,
 *   the first's out of the slot, before any walk reads it, so a row's tuple id stands for it, and only the judge deletes
 *   them, its rows of each table it walked beside the log's. No grant reaches them:
 *   only the judge's definer, which runs every capture and the judge, reads or writes it, so no login empties a delta
 *   before COMMIT, as one could a table of its session's own temporary schema or a setting of its transaction.
 * - Arming: the log's DEFERRABLE INITIALLY DEFERRED constraint trigger runs the judge, AFTER INSERT of a row that holds
 *   the slot and a delta (`anchored`), the transaction's first capture's row, once it is logged, and no later one: the
 *   judge runs once, at COMMIT, or at SET CONSTRAINTS ALL IMMEDIATE and after each statement from then on, at the end
 *   of the statement that armed it, one run for each capture that armed it.
 * - The judge: it walks the transaction's log (`walked`): the slot, then each capture's row from its head's newest
 *   back along their links, each row's tuple id, its table's tag and the tuple id of its rows in its table's rows; each
 *   tag's parts are marked due and, where two parts
 *   or more read the table, its netting run (`dispatched`, identity.ruleNetting, Delivery `logged`), which claims the
 *   table's deltas the parts read from its walked rows, nets each side of news and logs them as one row of its table's rows, once for each
 *   walk that walked a row of the table. Its rules and upkeeps stand in parts (`partsOf`), each a function of its own
 *   (identity.ruleJudgePart) that takes the walked and the netted rows: the classes of the blocks under reading a delta
 *   in common, so a part's blocks read only its deltas, which it claims itself, each off its table's netted row or, read
 *   by it alone, the row its table's netting returns it (Delivery `returned`), each side of news netted (`partBody`), so
 *   it holds delta.added; the judge
 *   runs a part only
 *   where the transaction logged a row of a table one of its deltas is a side
 *   of, by a binary search over the parts due (`dispatched`). Each block is a function of its own too
 *   (identity.ruleJudgeBlock), which takes the selections of the deltas its statements read and which its part calls
 *   where one of them holds a row, so a session compiles the statement of a block its transactions run alone. A
 *   transaction reads, judges, plans and compiles only the parts of the relations it wrote: no statement of the judge
 *   names a delta, a learner's write never reads a content package's rules, nor compiles their PL/pgSQL, and no COMMIT
 *   reads a catalog. For each rule in trigger-name
 *   order, each table it reads and each side it reads there, where that side's delta holds a row, it runs each probe of
 *   the side over its region (`compileProbe`), the delta's rows, and a whole rule's violation over its units where any
 *   delta its region reads holds one (`partBody`), each read whole as a PERFORM and raised where it found a row
 *   (sql/build.ts whenFound, as a migration's check of the law is), never as IF EXISTS, which PostgreSQL plans for a
 *   first row a holding rule never returns: SQLSTATE 23503 for a containment, 23505 for a key and 23514 for a check,
 *   naming the rule's trigger name as its constraint and the rule's table, with no DETAIL, since the writer may not see
 *   the rows. Over deltas that hold no row a rule's region is empty, so a transaction runs exactly the rules over the
 *   relations it wrote. The upkeeps of phase A write their stored relations' tables, whose captures log their rows
 *   into the same transaction's log inside the judge, which walks them after each stratum, appended to the rows it
 *   walked, so the strata and rules above read every row the transaction logged of a stored relation, a data step's
 *   refill's and an upkeep's alike, a judge whose upkeeps write a judged table moving the first capture's row out of
 *   the slot before its first walk, so no row a part reads moves under it; once phase B is done it deletes every row it
 *   walked and the slot (`claimDeleted`), and of each table it walked the rows they name and its netting logged, so a
 *   later statement's capture arms it again. A judge that runs again after SET CONSTRAINTS ALL
 *   IMMEDIATE reads the rows the statements since its last run wrote: each statement's rows are judged once, on the
 *   state as it stood when they were, and a later statement that breaks a rule through them writes rows of its own the
 *   rule's other side reads, which that run judges.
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
 * none or many, its body empty where no table is judged (no log stands to read, `judging`), and a migration replaces it
 * in place and never drops it, since the log's trigger names it and PostgreSQL refuses to drop a function a trigger
 * runs. A part, a block or a delta's row type whose deltas change is another object, the old one dropped. A migration
 * that adds an installation's first rule over a query or removes its last one changes the judge's body, its parts, the
 * captures and the log. Each function's bound plan states what each of its probes reads by index, which the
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
	 * each judged table's delta arrays, a side's each, and the variables a capture reads its slot and head into. */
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
		needs: CallNeeds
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
			needs: takenNeeds(needs, params),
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
									body: [guarded === undefined ? judged : whenExists(guarded.statement, [judged])]
								}
							},
							`the block of rule ${rule.law.named.display} on ${relation.name}`,
							noNeed
						)
					]
				}
			]
		}
		return [...sideBlock("added"), ...sideBlock("removed")]
	}
	/**
	 * The judge's block of a whole rule: its violation over the units the transaction wrote (WholeRule `judged`), read
	 * once whatever tables the transaction wrote of it, raising where it holds a row. Its region reads the delta of each
	 * side its occurrences read of each holder of its unit, the sides its touches name (analysis/theory/query.ts
	 * wholeTouches, unit.ts regionOf).
	 */
	const unitBlock = (rule: RuleTrigger, unit: WholeRule): ReadonlyArray<Judged> => {
		const label = `rule ${rule.law.named.display} over the units a transaction wrote`
		const deltas = (name: string, side: DeltaSide): DeltaRelation | undefined => {
			const t = tableOf(name)
			return t === undefined ? undefined : sessionDelta(t, side)
		}
		const lowered = judgedStatement(
			b,
			catalog,
			unit.judged,
			definedAt(b.columns, unit.definitionOf),
			label,
			rule.law.loc,
			deltas,
			selections,
			"units"
		)
		if (lowered.kind === "none") {
			return []
		}
		/**
		 * The table its refusal names: the first, in its unit's order, of the tables whose writes can change it, the
		 * holders its region reads a side of (RuleTrigger `tables`, WholeRule `sides`), each a table the constraint map
		 * names its law by. A closed holder its region reads only where it loses rows, which only a data step does, whose
		 * bracket's re-check judges the rule whole (physical/ddl/recheck.ts), is none of them, wherever it sorts among the
		 * holders, a closed holder that sorts first among them included.
		 */
		const holders = unit.unit.holders.map((h) => h.relation)
		const holder = headNonEmpty(
			sortNonEmpty(rule.tables, (x, y) =>
				compareNumbers(holders.indexOf(x.relation.name), holders.indexOf(y.relation.name))
			)
		)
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
								body: [whenFound(lowered.statement, [raiseOf(b, rule, holder.relation)])]
							}
						},
						`the block of rule ${rule.law.named.display} over its units`,
						noNeed
					)
				]
			}
		]
	}
	/**
	 * The judge's block of a stored relation's upkeep, phase A of its part (analysis/theory/unit.ts StoredUpkeep), its
	 * statements its form's (analysis/theory/upkeep.ts), a unit form's in one call and a delta form's removal and gain in
	 * a call each, in that order (`partCall`, identity.storedUpkeep), each run where a delta its own statements read holds
	 * a row, under the judge's borrow of those units (`judgeBorrow`). Each inserts by S's primary key (`inserting`): a fact S already holds is a
	 * conflict on that key, one probe of its index, never an anti join PostgreSQL may plan as a hash of S whole.
	 *
	 * - A unit form's rows at the units the transaction wrote become its definition's rows there, by their set difference:
	 *   S's rows at the units, each found by a probe of S's unit key at a unit (the binding's), that no row of the
	 *   definition there agrees with, deleted at their tuple ids (`removal`), then the definition's rows inserted:
	 *
	 *     DELETE FROM <S> AS r1 USING (SELECT DISTINCT r<k>.ctid FROM (<the written units' keys>) AS r2 (c1, …),
	 *         <S> AS r<k> WHERE r<k>.<u0> = r2.c1 AND … AND NOT EXISTS (SELECT FROM (<its definition there>) AS r<d>
	 *           WHERE r<k>.<f0> = r<d>.c1 AND …)) AS r<i> (c1)
	 *       WHERE r1.ctid = r<i>.c1
	 *     INSERT INTO <S> (<columns>) SELECT r3.* FROM (<its definition there>) AS r3 ON CONFLICT (<S's key>) DO NOTHING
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
	 * - A founded form (analysis/theory/unit.ts FoundedForm) is a unit form's INSERT alone: its units are founded by the
	 *   transaction that writes them, and no stored row stands at a unit before it, so a removal there finds none.
	 * - A delta form first removes the facts the transaction withdraws, then inserts the facts it gains
	 *   (analysis/theory/query.ts gainedFacts), each read from the rows it wrote outward, a step of a lookup by the
	 *   columns the steps before it bound, its requests a probe's, led by no unit:
	 *
	 *     INSERT INTO <S> (<columns>) SELECT r.* FROM (<the facts gained>) AS r ON CONFLICT (<S's key>) DO NOTHING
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
		/** The generated column a derived table of `n` columns names its i-th, c<i+1>. */
		const columnsAt = (n: number): ReadonlyArray<string> =>
			Array.from({ length: n }, (_, i) => `c${i + 1}`)
		/**
		 * The INSERT of `rows`, a query delivering S's fields `heading` in order, each row S's key does not already hold:
		 * every name `rows` defines its own, its rows r<n+1>.
		 */
		const inserting = (rows: OperandSelect, heading: NonEmptyReadonlyArray<string>): Insert => {
			const rowsAlias = `r${lastNumbered(rows) + 1}`
			return {
				kind: "insert",
				with: { kind: "none" },
				table,
				alias: { kind: "table" },
				onConflict: {
					kind: "columns",
					columns: mapNonEmpty(kept.primary.fields, (f) => columnOf(f.name)),
					action: { kind: "doNothing" }
				},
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
						[]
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
		const insertingRows = (rows: Compiled): ReadonlyArray<Insert> =>
			rows.kind === "none" ? [] : [inserting(headed(rows.statement, selections), headingOf(rows))]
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
		const removal = (tids: Select, ids: string): Removal => ({
			kind: "dropped",
			statement: {
				kind: "delete",
				with: { kind: "none" },
				table,
				alias: "r1",
				using: [derived(namedQuery(headed(tids, selections), columnsAt(1)), ids, false)],
				where: [eq(col("r1", "ctid"), col(ids, "c1"))],
				returning: []
			}
		})
		/** A unit form's and a founded form's requester: their reads stand in the stored relation's unit, each request
		 * led by its unit's key (`unitLead`). */
		const unitRequester: Requester = {
			justification,
			unit: u.stored.unit,
			references: u.stored.references,
			display
		}
		/** The definition's rows at the units a write wrote (UnitForm and FoundedForm `judged`), lowered as every judged
		 * read is. */
		const unitRows = (form: UnitForm | FoundedForm): Compiled =>
			loweredJudged(
				b,
				catalog,
				form.judged,
				definedAt(b.columns, form.definitionOf),
				label,
				u.loc,
				deltas,
				"units"
			)
		/**
		 * A founded form's one statement (analysis/theory/unit.ts FoundedForm): the definition's rows at the units the
		 * founding write wrote, inserted, and nothing removed, since no stored row stands at a unit before the
		 * transaction that founds it.
		 */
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
		const foundedBody = (form: FoundedForm): PartStatements => ({
			by: unitRequester,
			removals: [],
			additions: insertingRows(unitRows(form))
		})
		const unitBody = (form: UnitForm): PartStatements => {
			const units = loweredJudged(b, catalog, form.region, b.columns, label, u.loc, deltas, "units")
			const rows = unitRows(form)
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
			const idsAlias = `r${unitNames + rowNames + 5}`
			/**
			 * The tuple ids of the stored rows at the units that no row of the definition there agrees with at every
			 * field, each once: S read at each written unit's values of its unit key, which the binding makes a probe of
			 * S's key per unit (sql/bind.ts Binder `probeEntry`, a read driven by the region's row), whatever PostgreSQL
			 * estimates of the units, the rows the write's units reach and no other.
			 */
			const stale = select(
				distinctCore(
					[{ expr: col(seekAlias, "ctid"), name: { kind: "derived" } }],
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
						notExists(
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
				removals: [removal(stale, idsAlias)],
				additions: [inserting(headed(rows.statement, selections), heading)]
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
			const idsAlias = `r${names + 4}`
			/** The tuple ids of S's rows at the facts lost, each once (two candidates of one fact find one row): S read at
			 * each fact by every field, which the binding makes a probe of S's key per fact (sql/bind.ts Binder
			 * `probeEntry`). */
			const rows = select(
				distinctCore(
					[{ expr: col(rowAlias, "ctid"), name: { kind: "derived" } }],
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
				removals: [removal(rows, idsAlias)],
				additions: []
			}
		}
		/**
		 * The call of the upkeep's `part` (identity.storedUpkeep) over `statements`, its removals, then its additions
		 * (PartStatements), each in its order, its reads the deltas of the selections they read (`callOf`): run where its
		 * needs are met (CallNeeds), so a write that meets none of them runs, compiles and plans none of the part. A part
		 * of no statement, each of its statements over rows provably none (Compiled `empty`), does nothing at every write:
		 * it is no call.
		 */
		const neededCall = (
			part: UpkeepPart,
			statements: PartStatements,
			needs: CallNeeds
		): ReadonlyArray<JudgedCall> => {
			const removed = statements.removals.map(removing)
			const body = [
				...removed.map((r) => r.statement),
				...statements.additions.map((statement): PlStatement => ({ kind: "modify", statement }))
			]
			if (!isNonEmpty(body)) {
				return []
			}
			const asked: Asked = {
				by: statements.by,
				body: { declare: removed.flatMap((r) => r.declare), body }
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
					needs
				)
			]
		}
		/** The call of the upkeep's `part` over `statements`, run where a selection it takes holds a row (`neededCall`). */
		const partCall = (part: UpkeepPart, statements: PartStatements): ReadonlyArray<JudgedCall> =>
			neededCall(part, statements, noNeed)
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
					additions: gained.kind === "none" ? [] : [inserting(gained.statement, headingOf(gained))]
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
		 *       WHERE r1.<n> > 0) AS … ON CONFLICT (<S's key>) DO NOTHING
		 *   INSERT INTO <S> (<g1>, …, <n>) SELECT … FROM (SELECT r<d>.c1, …, r<d>.c<k> FROM (<change>) AS r<d> (c1, …)
		 *     WHERE r<d>.c<k> > 0) AS … ON CONFLICT (<S's key>) DO NOTHING
		 *   INSERT INTO <S> (<g1>, …, <n>) SELECT r.* FROM (<the groups the zero arm gains, at zero>) AS r
		 *     ON CONFLICT (<S's key>) DO NOTHING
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
					statement: {
						kind: "delete",
						with: { kind: "none" },
						table,
						alias: "r1",
						using: [
							derived(namedQuery(headed(change, selections), columnsAt(width)), changeAlias, false)
						],
						where: atGroups("r1"),
						returning: [
							targetAs(
								composite(
									mapNonEmpty(kept.heading, (f) =>
										f.name === form.count
											? binary("+", col("r1", count), changed)
											: col("r1", columnOf(f.name))
									),
									{ ...row, array: false }
								),
								"c1"
							)
						]
					},
					into: takenVariable,
					cte: `r${armNames + 3}`,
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
					heading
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
					heading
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
							[{ expr: col(heldAlias, "ctid"), name: { kind: "derived" } }],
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
					),
					`r${names + 4}`
				)
			}
			const zeros = form.zeros === "nonzero" ? form.zeros : lowered(form.zeros)
			return partCall("units", {
				by: deltaRequester,
				removals: [...applied.map((a) => a.taken), ...left.map(emptied)],
				additions: [
					...applied.flatMap((a) => [a.restored, a.inserted]),
					...(zeros === "nonzero" ? [] : insertingRows(zeros))
				]
			})
		}
		const calls = ((form): ReadonlyArray<JudgedCall> => {
			switch (form.kind) {
				case "unit":
					return partCall("units", unitBody(form))
				case "founded":
					return neededCall("units", foundedBody(form), foundedNeeds(form.needs))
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
		const query = once((): OperandSelect =>
			headed(
				lowerJudged(
					b,
					catalog,
					r.kind === "whole" ? r.everyRow : everyRowProbe(r, stored, rule.law.loc),
					b.columns,
					label,
					rule.law.loc,
					everyRow(rule),
					"every"
				).rows.statement,
				new DeltaSelections(b, [])
			)
		)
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
		const starts =
			r.kind === "whole"
				? mapNonEmpty(r.unit.holders, (h) => h.relation)
				: everyRowStarts(r, stored)
		return {
			starts: starts === undefined ? { kind: "standing" } : tablesOf(starts),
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
	 * Each delta's row type (deltas.ts deltaRowType), by its delta's name: what every argument, variable and log column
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
	 * no entry, no capture and no log: every writer is held, a served write, direct SQL and a migration's data step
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
			exists(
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
			name: fn,
			params,
			returns: "void",
			volatility: "VOLATILE",
			parallel: "UNSAFE",
			security: "DEFINER",
			body: judged.body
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
	const installation = headNonEmpty(b.names.levels)
	/** Every side the judge holds, each with its table, in its delta's order (deltas.ts Delta `order`). */
	const sides = tables
		.flatMap((t) => t.sides.map((s) => ({ t, s })))
		.toSorted((x, y) => compareStrings(x.s.delta.order, y.s.delta.order))
	const [s0, ...ss] = sides
	if (s0 === undefined) {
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
	 * Each judged table's tag (`JudgeLog`): its dense ordinal among the judged tables in its relation's name order, the
	 * one every capture of it logs its rows under and every part's claim and the judge's dispatch read it by.
	 */
	const tagOf = new Map(
		tables
			.map((t) => t.relation.name)
			.toSorted(compareStrings)
			.map((name, at) => [name, at] as const)
	)
	const logIdent = identity.ruleLog(installation, Object.values(judgeLogColumns), [
		s0.s.delta.ident,
		...ss.map(({ s: side }) => side.delta.ident)
	])
	const log: JudgeLog = {
		ident: logIdent,
		table: objectName(b.schema, b.name(logIdent)),
		slot: b.name(identity.ruleLogSlot(logIdent)),
		tag: ordinalType(tables.length)
	}
	/**
	 * Each judged table's rows (sql/ast.ts CreateJudgeRows, identity.ruleRows), by its relation's name: the table of its
	 * sides alone, in their deltas' order, which its captures and its netting write and its netting and parts read, so no
	 * statement over a table's rows plans another table's sides.
	 */
	const rowsOf = new Map(
		tables.map((t) => {
			const sidesInOrder = sortNonEmpty(t.sides, (x, y) =>
				compareStrings(x.delta.order, y.delta.order)
			)
			const ident = identity.ruleRows(
				t.relation.name,
				mapNonEmpty(sidesInOrder, (side) => side.delta.ident)
			)
			const table = objectName(b.schema, b.name(ident))
			const node = b.add(
				{
					kind: "ruleRows",
					ident: b.qualified("table", ident),
					ddl: [
						{
							kind: "createJudgeRows",
							table,
							sides: mapNonEmpty(sidesInOrder, (side) => ({
								column: side.delta.name,
								type: deltaRowType(b.schema, side.delta)
							}))
						},
						revokedFromPublic(["ALL"], { kind: "TABLE", names: [table] })
					],
					reasons: [enforcement(`the judged rows of ${t.relation.name}`)],
					phase: "validate"
				},
				[b.schemaNode, ...typesOf(sidesInOrder.map((side) => side.delta))]
			)
			const clearedIdent = identity.ruleRowsCleared(
				t.relation.name,
				mapNonEmpty(sidesInOrder, (side) => side.delta.ident)
			)
			const cleared = objectName(b.schema, b.name(clearedIdent))
			const clearedParams = [{ name: judgeNames.cleared, type: tidArray }]
			const clearedDdl: readonly [PlFunction, Revoke] = [
				{
					kind: "createFunction",
					advice: noAdvice,
					language: "plpgsql",
					name: cleared,
					params: clearedParams,
					returns: "void",
					volatility: "VOLATILE",
					parallel: "UNSAFE",
					security: "DEFINER",
					body: {
						declare: [],
						body: [deletedAtTids(table, variable(judgeNames.cleared))]
					}
				},
				revokeExecute(
					cleared,
					clearedParams.map((p) => p.type)
				)
			]
			const clearedNode = b.add(
				{
					kind: "lawFunction",
					ident: b.qualified("function", clearedIdent),
					ddl: clearedDdl,
					reasons: [enforcement(`the judged rows of ${t.relation.name}`)],
					phase: "validate"
				},
				[node]
			)
			return [t.relation.name, { table, node, cleared, clearedNode }] as const
		})
	)
	/** The rows of the judged table `t` (`rowsOf`). */
	const rowsOfTable = (t: JudgedTable): ObjectName =>
		defined(rowsOf.get(t.relation.name), `the judged rows of ${t.relation.name}`).table
	/** The table `delta` is a side of, a judged table's. */
	const tableOfDelta = (delta: RuleDelta): JudgedTable =>
		defined(sideOf.get(delta.name), "a part's delta, a judged table's side").t
	/** The tag of the judged table `t` (`tagOf`), a literal of the log's tag type. */
	const tagLiteral = (t: JudgedTable): Expr =>
		lit.int(defined(tagOf.get(t.relation.name), `the tag of ${t.relation.name}`), types[log.tag])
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
	 * more read it, its netting logging them as one row each such part reads off the log (`claimsOf`), so they are
	 * claimed and netted once a COMMIT however many parts read them; else `returned`, its netting returning them to the
	 * one part that reads them as one row of its own type (identity.ruleNettedRow), which nothing stores.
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
	const walkedParams = [
		{ name: judgeNames.tids, type: tidArray },
		{ name: judgeNames.tags, type: arrayOf(log.tag) }
	]
	/**
	 * The claim of the judged table `t`'s sides `claimed` from the walked rows (`judgeNames`): each side's rows the log
	 * holds (deltas.ts loggedRows), each side of olds then netted from news's weights where news's image holds its own
	 * (deltas.ts nettedRemoved, nettable), so it holds the rows the transaction found and left absent, never one it put,
	 * and each side of news then netted (deltas.ts netted), each where it holds a row:
	 *
	 *   <delta> := <its logged rows>; ...; IF cardinality(<olds>) > 0 THEN <olds> := <olds netted> END IF;
	 *   IF cardinality(<news>) > 0 THEN <news> := <netted> END IF;
	 */
	const claimedNetted = (
		t: JudgedTable,
		claimed: NonEmptyReadonlyArray<JudgedSide>
	): NonEmptyReadonlyArray<PlStatement> => {
		const news = claimed.find((side) => side.side === "added")
		const walkedRows = {
			tids: variable(judgeNames.tids),
			tags: variable(judgeNames.tags),
			tidType: types.tid,
			tagType: types[log.tag]
		}
		return extendNonEmpty(
			mapNonEmpty(claimed, (side) =>
				loggedRows(b.schema, rowsOfTable(t), side, walkedRows, tagLiteral(t))
			),
			[
				...(news === undefined
					? []
					: claimed
							.filter((side) => side.side === "removed" && nettable(t.relation, news, side))
							.map((olds): PlStatement => ({
								kind: "if",
								branches: [
									{
										condition: anyHolds([olds.delta.name]),
										body: [nettedRemoved(b.schema, t.relation, news, olds)]
									}
								],
								else: []
							}))),
				...claimed
					.filter((side) => side.side === "added")
					.map((side): PlStatement => ({
						kind: "if",
						branches: [
							{ condition: anyHolds([side.delta.name]), body: [netted(b.schema, t.relation, side)] }
						],
						else: []
					}))
			]
		)
	}
	/**
	 * Each claimed table's netting (identity.ruleNetting, `claimedTables`), by its table's name: the function that takes
	 * the walked rows (`judgeNames`) and claims each of the table's deltas a part reads from the rows its captures logged
	 * (`claimedNetted`), each netted, and delivers them by the table's Delivery: `logged`, the function the judge runs
	 * once for each walk that walked a row of the table, which logs them as one row of the table's tag, linked to no
	 * other, so no walk reads it, which no trigger of the log's arms (`anchored`: it holds no slot), and returns its tuple
	 * id, which every part that reads the table's deltas claims (`claimsOf`); `returned`, the function the one part that
	 * reads them runs where the transaction logged a row of the table, which returns them as one row of the table's
	 * netted row type and logs nothing. Every statement that reads the walked rows stands in a netting, a function of one
	 * table's claim, whose advice names that claim's reads alone: PostgreSQL parses a function's whole advice at every
	 * plan of every statement and expression it runs (pg_plan_advice's planner setup), so a part that claimed a table
	 * itself paid that claim's advice at every plan of its selections and calls.
	 *
	 *   <delta> := <its logged rows>; ...; IF cardinality(<olds>) > 0 THEN <olds> := <olds netted> END IF;
	 *   IF cardinality(<news>) > 0 THEN <news> := <netted> END IF;
	 *   logged:   INSERT INTO <log> AS r1 (__of, <delta>, ...) VALUES (<tag>, <delta>, ...) RETURNING r1.ctid INTO __netted;
	 *             RETURN QUERY SELECT __netted;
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
				readonly returns: SetOf
				readonly declare: ReadonlyArray<PlDeclaration>
				readonly body: NonEmptyReadonlyArray<PlStatement>
				readonly types: ReadonlyArray<Node<"setup">>
			} => {
				switch (deliveryOf(t)) {
					case "logged":
						return {
							delivery: { kind: "logged" },
							returns: { setOf: types.tid, rows: { kind: "declared", rows: 1 } },
							declare: [...deltaVariables, { name: judgeNames.netted, type: types.tid }],
							body: [
								{
									kind: "into",
									statement: {
										kind: "insert",
										with: { kind: "none" },
										table: rowsOfTable(t),
										alias: { kind: "as", name: "r1" },
										onConflict: { kind: "none" },
										returning: [{ expr: col("r1", "ctid"), name: { kind: "derived" } }],
										columns: mapNonEmpty(deltas, (d) => d.name),
										source: {
											kind: "values",
											rows: [mapNonEmpty(deltas, (d) => variable(d.name))]
										}
									},
									into: [judgeNames.netted]
								},
								{
									kind: "returnQuery",
									query: provedSelect(
										"oneRow",
										[{ expr: variable(judgeNames.netted), name: { kind: "derived" } }],
										[],
										[]
									)
								}
							],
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
					name: fn,
					params: walkedParams,
					returns: delivered.returns,
					volatility: "VOLATILE",
					parallel: "UNSAFE",
					security: "DEFINER",
					body: {
						declare: delivered.declare,
						body: concatNonEmpty(claims, delivered.body)
					}
				},
				revokeExecute(
					fn,
					walkedParams.map((p) => p.type)
				)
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
					delivery: delivered.delivery
				}
			] as const
		})
	)
	/**
	 * A part's claims of its deltas (`partBody`): its deltas, its variables, and each of its deltas the part reads, by its
	 * table's Delivery (`nettings`). Every delta of a `logged` table is read off the table's newest netted row, its tuple
	 * id the first the netted rows' tags place at the table's tag, one heap fetch by tuple id of a row the transaction
	 * wrote, which takes no predicate lock, and the empty array where the transaction logged no row of the table, whose
	 * tuple id is NULL, so the fetch finds none; all of them in one statement, in tag order, so a part plans one statement
	 * for its logged deltas however many tables it reads. A `returned` table's deltas are its netting's one row, the part
	 * calling it where the transaction logged a row of the table; else each the empty array. So each delta is claimed and
	 * netted once a COMMIT, by its table's netting, and no statement of a part reads the walked rows but a netting's call:
	 *
	 *   SELECT COALESCE((SELECT r1.<delta> FROM <log> AS r1
	 *       WHERE r1.ctid = __netted_tids[array_position(__netted_tags, <tag>)]), '{}'), ... INTO <delta>, ...;
	 *
	 *   IF <tag> = ANY (__tags) THEN SELECT r1.c1, ... FROM <netting>(__tids, __tags) AS r1(c1, ...)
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
		const [first, ...rest] = logged
		const loggedClaim: ReadonlyArray<PlStatement> =
			first === undefined
				? []
				: [
						{
							kind: "into",
							statement: provedSelect(
								"oneRow",
								[first, ...rest].map(({ t, d }, i) => ({
									expr: firstNonNull([
										{
											kind: "subquery",
											query: simpleSelect(
												[{ expr: col(`r${i + 1}`, d.name), name: { kind: "derived" } }],
												[{ kind: "table", table: rowsOfTable(t), alias: `r${i + 1}` }],
												[
													eq(col(`r${i + 1}`, "ctid"), {
														kind: "subscript",
														array: variable(judgeNames.nettedTids),
														index: call("array_position", [
															variable(judgeNames.nettedTags),
															tagLiteral(t)
														])
													})
												]
											)
										},
										lit.text("{}", deltaArrayType(b.schema, d))
									]),
									name: { kind: "derived" }
								})),
								[],
								[]
							),
							into: mapNonEmpty([first, ...rest], ({ d }) => d.name)
						}
					]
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
											[variable(judgeNames.tids), variable(judgeNames.tags)]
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
			declare: part.deltas.map((d) => ({ name: d.name, type: deltaArrayType(b.schema, d) })),
			body: [defined(c0, "a part's first claim"), ...cs]
		}
	}
	/** A part's arguments: the walked rows, which its returned tables' nettings claim from, and the netted rows. */
	const partParams = [
		...walkedParams,
		{ name: judgeNames.nettedTids, type: tidArray },
		{ name: judgeNames.nettedTags, type: arrayOf(log.tag) }
	]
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
				name: fn,
				params: partParams,
				returns: "void",
				volatility: "VOLATILE",
				parallel: "UNSAFE",
				security: "DEFINER",
				body: partBody(
					b.schema,
					part,
					claimsOf(part),
					(c) => defined(calls.get(c), "a call of a block of the part").fn
				)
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
	/**
	 * The netting of the table of tag `tag` (`nettings`) run over every row the judge walked, its row's tuple id put first
	 * among the netted rows' and its tag first among their tags, so a part's claim, which reads the first the tags place
	 * at a table's tag (`claimsOf`), reads the newest: a later walk that walked another row of the table nets it again
	 * over all of them.
	 *
	 *   SELECT <netting>(__tids, __tags) INTO __netted; __netted_tids := __netted || __netted_tids;
	 *   __netted_tags := <tag> || __netted_tags;
	 */
	const nettedAt = (fn: ObjectName, tag: number): ReadonlyArray<PlStatement> => [
		{
			kind: "into",
			statement: select(
				provedCore(
					"oneRow",
					[
						{
							expr: qualifiedCall(
								{ kind: "qualified", schema: fn.schema, name: fn.name, volatility: "VOLATILE" },
								[variable(judgeNames.tids), variable(judgeNames.tags)]
							),
							name: { kind: "derived" }
						}
					],
					[],
					[]
				)
			),
			into: [judgeNames.netted]
		},
		{
			kind: "assign",
			target: judgeNames.nettedTids,
			value: binary("||", variable(judgeNames.netted), variable(judgeNames.nettedTids))
		},
		{
			kind: "assign",
			target: judgeNames.nettedTags,
			value: binary("||", lit.int(tag, types[log.tag]), variable(judgeNames.nettedTags))
		}
	]
	/** Each logged netting (Delivery `logged`), by its table's tag: the ones the judge runs, each where it walked its table. */
	const loggedNettings = new Map(
		[...nettings.values()].flatMap((n) =>
			n.delivery.kind === "logged" ? [[n.tag, n] as const] : []
		)
	)
	/**
	 * Each walked tag's parts marked due (`dispatched` over the tags): the ordinals of its table's parts appended to
	 * __due, as an array literal of the part type, at the leaf its tag reaches, and its table's netting run where it logs
	 * its row (`loggedNettings`, `nettedAt`).
	 */
	const markedDue = dispatched(judgeNames.tag, log.tag, 0, tables.length, (tag) => {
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
			...(netting === undefined ? [] : nettedAt(netting.fn, tag))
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
			branches: [{ condition: variable(judgeNames.again), body: walked(log, "again", markedDue) }],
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
						body: dispatched(judgeNames.part, partType, 0, parts.length, (ordinal) => [
							performed(defined(parts[ordinal], "a due part").fn, [
								variable(judgeNames.tids),
								variable(judgeNames.tags),
								variable(judgeNames.nettedTids),
								variable(judgeNames.nettedTags)
							])
						])
					},
					...(runs.some((r) => r.again) ? [walkedAgain] : [])
				]
			}
		]
	}
	/**
	 * The judge's borrow statement, the first of phase A, after its first walk, where any stored relation has a captured
	 * holder: every lock its captures logged (`logged`, JudgeBorrow), each the lock id of a unit a stored relation is
	 * kept under at the key of a row the transaction wrote to a holder of it, taken by the borrow function in the order of
	 * the locks' ids (write/borrow/statement.ts borrowQuery), its value read whole:
	 *
	 *   PERFORM r<n>.c<m> FROM (SELECT <schema>.__borrow(pg_catalog.array_agg(…), …)::text AS c<m>, … FROM (…
	 *     SELECT r<k+2>.c1 AS c1, true AS c2 FROM unnest(__tids) AS r<k> (c1), <deltas> AS r<k+1>,
	 *       unnest(r<k+1>.__locks) AS r<k+2> (c1) WHERE r<k+1>.ctid = r<k>.c1) GROUP BY …) AS r<n>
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
		const walkedAlias = names.relation({ kind: "internal", purpose: "the walked rows" })
		const rowAlias = names.relation({ kind: "internal", purpose: "a logged row" })
		const idAlias = names.relation({ kind: "internal", purpose: "a logged lock id" })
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
								call: call("unnest", [variable(judgeNames.links)]),
								alias: walkedAlias,
								columns: { kind: "named", names: ["c1"], ordinality: false },
								lateral: false,
								rows: "operand"
							},
							{ kind: "table", table: log.table, alias: rowAlias },
							{
								kind: "function",
								call: call("unnest", [col(rowAlias, judgeLogColumns.locks)]),
								alias: idAlias,
								columns: { kind: "named", names: ["c1"], ordinality: false },
								lateral: true,
								rows: "operand"
							}
						],
						where: [eq(col(rowAlias, "ctid"), col(walkedAlias, "c1"))],
						id: col(idAlias, "c1"),
						rank: loggedRank(col(idAlias, "c1"))
					}
				}
			],
			lockTerms,
			names
		)
		const columns = selectColumns(taken)
		const [borrowed] = columns
		const alias = names.relation({ kind: "internal", purpose: "the judge's borrow" })
		return [
			readCommittedOnly,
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
	/** Whether the upkeeps of `stratum` write a table the judge holds a side of, whose captures log rows inside it. */
	const writesJudged = (stratum: number): boolean =>
		upkept.some((x) => x.stratum === stratum && x.block.writes.length > 0)
	/**
	 * The judge's run (`addJudge`): its walk of the transaction's log (`walked`), each walked row's table's parts marked
	 * due; the judge's borrow (`judgeBorrow`); phase A, stratum by stratum (`stratumOf`), each upkeep part the walked tags
	 * made due run (`passesRun`), whose writes of a stored relation's table log that table's rows where a rule or an upkeep
	 * a stratum up reads it, walked after the stratum, so the next stratum's parts run where the stored relations below
	 * them changed, the first capture's row moved out of the slot before the first walk where an upkeep writes a judged
	 * table (`walked` `first, freed`); phase B, each rule part due run likewise; and every walked row and the slot
	 * deleted, each delta row judged once, so a later statement's capture arms the judge again. Its statements name no
	 * delta: what a COMMIT plans is the walk, the borrow and the parts the tables it wrote reach, each claiming its own
	 * deltas (`partBody`), however many tables the installation judges. It reads no catalog and no row of another
	 * transaction's.
	 */
	/** The judged tables by their tags (`tagOf`): the ordinal of each its place. */
	const byTag = tables.toSorted((x, y) => compareStrings(x.relation.name, y.relation.name))
	/**
	 * Every row of each table's rows the transaction's captures logged or its netting logged (Delivery `logged`), deleted
	 * once phase B is done, beside the log's (`claimDeleted`): for each tag the judge walked, its table's rows at the tuple
	 * ids its walked and netted rows place at its tag, by a binary search over the tags (`dispatched`) to the call of its
	 * table's own clearing function (identity.ruleRowsCleared), so a COMMIT deletes from the rows of the tables it wrote
	 * alone, each in one statement, and the judge's own text and advice name no table's rows: PostgreSQL parses a
	 * function's whole advice at every plan of its statements and expressions (pg_plan_advice's planner setup), so a
	 * delete of each table's rows in the judge's own body cost every plan of the judge their advice.
	 *
	 *   FOR __tag, __cleared IN SELECT r1.c2, array_agg(r1.c1) FROM unnest(__tids || __netted_tids,
	 *       __tags || __netted_tags) AS r1 (c1, c2) GROUP BY r1.c2 LOOP
	 *     <at its tag> PERFORM <cleared>(__cleared);
	 *   END LOOP
	 *
	 * A netted row's tag is a walked one's, as its netting runs only where the judge walked its table.
	 */
	const rowsDeleted: PlStatement = {
		kind: "forQuery",
		variables: [judgeNames.tag, judgeNames.cleared],
		query: select(
			grouped(
				core(
					[targetAs(col("r1", "c2"), "c1"), targetAs(call("array_agg", [col("r1", "c1")]), "c2")],
					[
						{
							kind: "arrays",
							source: {
								kind: "carried",
								columns: [
									{
										definition: { name: "c1", type: types.tid, collation: "default" },
										array: binary("||", variable(judgeNames.tids), variable(judgeNames.nettedTids))
									},
									{
										definition: { name: "c2", type: types[log.tag], collation: "default" },
										array: binary("||", variable(judgeNames.tags), variable(judgeNames.nettedTags))
									}
								]
							},
							alias: "r1"
						}
					],
					[]
				),
				[col("r1", "c2")]
			)
		),
		body: dispatched(judgeNames.tag, log.tag, 0, byTag.length, (at) => {
			const t = defined(byTag[at], "the judged table of a tag")
			return [
				performed(
					defined(rowsOf.get(t.relation.name), `the judged rows of ${t.relation.name}`).cleared,
					[variable(judgeNames.cleared)]
				)
			]
		})
	}
	const judging: ReadonlyArray<PlStatement> = [
		{ kind: "assign", target: judgeNames.due, value: lit.text("{}", arrayOf(partType)) },
		{ kind: "assign", target: judgeNames.nettedTids, value: lit.text("{}", tidArray) },
		{ kind: "assign", target: judgeNames.nettedTags, value: lit.text("{}", arrayOf(log.tag)) },
		...walked(
			log,
			passes.strata.some((pass) => writesJudged(pass.stratum)) ? "first, freed" : "first",
			markedDue
		),
		...judgeBorrow,
		...passesRun(),
		claimDeleted(log),
		rowsDeleted
	]
	const judgeNode = addJudge(
		b,
		judging,
		[...judgeDeclarations(log.tag, partType)],
		[
			...tablesOf(judgeHeld),
			...parts.map((p) => p.node),
			...[...nettings.values()].map((n) => n.node),
			...[...rowsOf.values()].map((r) => r.clearedNode),
			...(isNonEmpty(judgeBorrow) ? [b.borrow] : [])
		]
	)
	const logNode = b.add(
		{
			kind: "ruleLog",
			ident: b.qualified("table", log.ident),
			ddl: [
				{
					kind: "createJudgeLog",
					table: log.table,
					slot: log.slot,
					tag: types[log.tag]
				},
				revokedFromPublic(["ALL"], { kind: "TABLE", names: [log.table] }),
				{
					kind: "createConstraintTrigger",
					name: identifierOf(identity.ruleJudge()),
					table: log.table,
					events: [{ kind: "insert" }],
					when: [anchored],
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
			log,
			{
				tag: tagLiteral(t),
				rows: rowsOfTable(t),
				locks:
					j === undefined
						? noLocks
						: {
								kind: "logged",
								of: (alias) =>
									lockId(
										lockTerms(j.lock, "prefix"),
										j.lock.unit,
										mapNonEmpty(j.fields, (field) => {
											const f = defined(
												t.relation.heading.find((h) => h.name === field),
												`the unit field ${field} of ${t.relation.name}`
											)
											return lockKey(col(alias, f.column), f.type, b.names.codes)
										})
									)
							}
			},
			[
				logNode,
				defined(rowsOf.get(t.relation.name), `the judged rows of ${t.relation.name}`).node,
				...typesOf(t.sides.map((side) => side.delta))
			],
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
 * The installation's log of the rule judge (sql/ast.ts CreateJudgeLog, `addRules`): its identity, its table, the name
 * of its slot's UNIQUE constraint (`slotConflict`), and the type of its tags, the smallest integer type that holds every
 * judged table's ordinal (`ordinalType`). It holds no side: each judged table's stand in its rows (CreateJudgeRows).
 */
interface JudgeLog {
	readonly ident: Identity<"ruleLog">
	readonly table: ObjectName
	readonly slot: string
	readonly tag: OrdinalType
}

/**
 * The smallest integer type that holds every ordinal below `count`, from 0: a judged table's tag (`JudgeLog`), a part's
 * ordinal in the judge's dispatch (`addRules`).
 */
const ordinalType = (count: number): OrdinalType =>
	count <= 2 ** 15 ? "smallint" : count <= 2 ** 31 ? "integer" : "bigint"

/** An integer type an ordinal is held in (`ordinalType`). */
type OrdinalType = "smallint" | "integer" | "bigint"

/** An array of the builtin type `name`'s values: of ordinals, tuple ids, lock ids or the judge's passes' flags. */
const arrayOf = (name: OrdinalType | "tid" | "boolean"): TypeRef => ({
	kind: "builtin",
	name,
	array: true
})

/** An array of tuple ids. */
const tidArray = arrayOf("tid")

/**
 * How a judged table's netting delivers the deltas it claimed and netted to the parts that read them (rules.ts
 * addRules's nettings): `logged`, as one row of the judge's log, which each of its readers claims by its tuple id, where
 * two parts or more read them; or `returned`, as one row of `row`, the table's netted row type (identity.ruleNettedRow),
 * to the one part that reads them, which calls the netting itself, so nothing logs them.
 */
type Delivery =
	| { readonly kind: "logged" }
	| { readonly kind: "returned"; readonly row: ObjectName }

/**
 * The judge's variables (`judgeDeclarations`), none a column of the log's (sql/ast.ts judgeLogColumns) nor a delta's: the
 * tuple id of the transaction's slot (`slotRead`); the row the judge walks back from, the slot's own where it holds the
 * transaction's one capture's row, the newest its head links where it holds a head; the head the judge walked last,
 * from which a later walk reads back no further; the tuple ids of every capture's row of the log it walked (`links`),
 * which its borrow reads and its claim deletes; the tuple ids of the rows those name in their tables' rows and their
 * tables' tags, at the same places, which each netting and part it calls takes (`partBody`); those of its latest walk
 * after the first; the tag a
 * dispatch reads; the ordinals of the parts the walked tags made due; the part a pass's dispatch calls; and the tuple
 * ids of the netted rows (`addRules`'s nettings) and their tables' tags, the newest first, which each part it calls takes
 * (`partBody`), and the one a netting returns; and the tuple ids of one table's rows its clearing deletes.
 */
export const judgeNames = {
	slot: "__slot",
	head: "__head",
	seen: "__seen",
	links: "__links",
	tids: "__tids",
	tags: "__tags",
	walkedLinks: "__walked_links",
	walkedTids: "__walked_tids",
	walkedTags: "__walked_tags",
	tag: "__tag",
	due: "__due",
	part: "__part",
	lo: "__lo",
	hi: "__hi",
	again: "__again",
	nettedTids: "__netted_tids",
	nettedTags: "__netted_tags",
	netted: "__netted",
	cleared: "__cleared"
} as const

/** The declarations of the judge's variables (`judgeNames`), its log's tags of `tag` and its parts' ordinals of `part`. */
const judgeDeclarations = (tag: OrdinalType, part: OrdinalType): ReadonlyArray<PlDeclaration> => [
	{ name: judgeNames.slot, type: types.tid },
	{ name: judgeNames.head, type: types.tid },
	{ name: judgeNames.seen, type: types.tid },
	{ name: judgeNames.links, type: tidArray },
	{ name: judgeNames.tids, type: tidArray },
	{ name: judgeNames.tags, type: arrayOf(tag) },
	{ name: judgeNames.walkedLinks, type: tidArray },
	{ name: judgeNames.walkedTids, type: tidArray },
	{ name: judgeNames.walkedTags, type: arrayOf(tag) },
	{ name: judgeNames.tag, type: types[tag] },
	{ name: judgeNames.due, type: arrayOf(part) },
	{ name: judgeNames.part, type: types[part] },
	{ name: judgeNames.lo, type: types[part] },
	{ name: judgeNames.hi, type: types[part] },
	{ name: judgeNames.again, type: types.boolean },
	{ name: judgeNames.nettedTids, type: tidArray },
	{ name: judgeNames.nettedTags, type: arrayOf(tag) },
	{ name: judgeNames.netted, type: types.tid },
	{ name: judgeNames.cleared, type: tidArray }
]

/** A PL/pgSQL variable's value. */
const variable = (name: string): Expr => ({ kind: "plVar", name })

/**
 * The statements of `leaf` at the value `of` holds, an integer of `type` in [lo, hi): a binary search over the range,
 * each IF halving it, so a value reaches its leaf by ⌈log2(hi − lo)⌉ comparisons however many values the range holds,
 * and PL/pgSQL plans only the comparisons on its path, each once in a session. The judge's dispatch of what its walked
 * rows reach (`addRules`): every IF of a chain over each table or part, each its own expression PL/pgSQL plans at its
 * first run, cost a fresh session 20 to 96 ms at 932 of them where a tree of them cost 2 to 15 ms (PostgreSQL 19, at a
 * machine load of 500), its warm call 0.2 to 1 ms against 16 µs.
 *
 *   IF <of> < <mid> THEN <the tree of [lo, mid)> ELSE <the tree of [mid, hi)> END IF
 */
const dispatched = (
	of: string,
	type: OrdinalType,
	lo: number,
	hi: number,
	leaf: (at: number) => ReadonlyArray<PlStatement>
): ReadonlyArray<PlStatement> => {
	if (hi - lo <= 1) {
		return leaf(lo)
	}
	const mid = lo + Math.floor((hi - lo) / 2)
	return [
		{
			kind: "if",
			branches: [
				{
					condition: lt(variable(of), lit.int(mid, types[type])),
					body: dispatched(of, type, lo, mid, leaf)
				}
			],
			else: dispatched(of, type, mid, hi, leaf)
		}
	]
}

/**
 * The conflict target of the transaction's slot, its one row at (the transaction's 64-bit id, false), which the log's
 * UNIQUE constraint over (`__xact`, `__moved`) arbitrates (sql/ast.ts CreateJudgeLog `slot`), with `action`. The first
 * capture's row, moved out of the slot, stands at (the id, true), and every other row holds neither, NULL, which no
 * other row's equals (NULLS DISTINCT).
 */
const slotConflict = (action: ConflictAction): OnConflict => ({
	kind: "columns",
	columns: [judgeLogColumns.xact, judgeLogColumns.moved],
	action
})

/** The key of the transaction's slot (`slotConflict`): its 64-bit id, its top-level transaction's, and false. */
const slotKey: readonly [Expr, Expr] = [call("pg_current_xact_id", []), lit.bool(false)]

/**
 * The transaction's slot read through ON CONFLICT DO SELECT, its tuple id and the newest row it links, none where it
 * holds the transaction's one capture's row:
 *
 *   INSERT INTO <log> AS r1 (__xact, __moved) VALUES (pg_current_xact_id(), false)
 *     ON CONFLICT (__xact, __moved) DO SELECT
 *     RETURNING r1.ctid, r1.__last INTO __slot, __head
 *
 * The judge reads it, armed by the slot's making (`anchored`), so it stands. PostgreSQL reads the conflicting row under
 * a dirty snapshot (execIndexing.c check_exclusion_or_unique_constraint) and fetches it whatever snapshot
 * (nodeModifyTable.c ExecOnConflictSelect, SnapshotAny), so it reads the transaction's own slot row and no other
 * transaction's row of the log.
 */
const slotRead = (log: JudgeLog): PlStatement => ({
	kind: "into",
	statement: {
		kind: "insert",
		with: { kind: "none" },
		table: log.table,
		alias: { kind: "as", name: "r1" },
		onConflict: slotConflict({ kind: "doSelect", where: [] }),
		returning: [
			{ expr: col("r1", "ctid"), name: { kind: "derived" } },
			{ expr: col("r1", judgeLogColumns.last), name: { kind: "derived" } }
		],
		columns: [judgeLogColumns.xact, judgeLogColumns.moved],
		source: { kind: "values", rows: [[...slotKey]] }
	},
	into: [judgeNames.slot, judgeNames.head]
})

/**
 * The transaction's first capture's row moved out of its slot, read through ON CONFLICT, returning its tuple id after
 * the move (`moveInto`), where the slot holds it, its `__last` none; nothing where a head holds the slot:
 *
 *   INSERT INTO <log> AS r1 (__xact, __moved) VALUES (pg_current_xact_id(), false)
 *     ON CONFLICT (__xact, __moved) DO UPDATE SET __moved = true
 *     WHERE num_nonnulls(r1.__last) = 0 RETURNING r1.ctid INTO <moveInto>
 *
 * The row keeps every delta it holds and its link, none, at (the id, true), where no slot stands: it becomes the first row
 * of the chain the head takes over (`headMade`). A transaction moves it once, at its second capture or at its judge's first walk.
 */
const anchorMoved = (log: JudgeLog, moveInto: string): PlStatement => ({
	kind: "into",
	statement: {
		kind: "insert",
		with: { kind: "none" },
		table: log.table,
		alias: { kind: "as", name: "r1" },
		onConflict: slotConflict({
			kind: "doUpdate",
			set: assignments(ungenerated, "r1", [
				{ column: judgeLogColumns.moved, value: lit.bool(true) }
			]),
			where: [
				eq(call("num_nonnulls", [col("r1", judgeLogColumns.last)]), lit.int(0, types.integer))
			],
			region: { kind: "rows", of: "the judge log's slot of the transaction" }
		}),
		returning: [{ expr: col("r1", "ctid"), name: { kind: "derived" } }],
		columns: [judgeLogColumns.xact, judgeLogColumns.moved],
		source: { kind: "values", rows: [[...slotKey]] }
	},
	into: [moveInto]
})

/**
 * The transaction's head made in its slot, freed by the move of its first capture's row (`anchorMoved`), linking
 * `newest` as its newest row: `INSERT INTO <log> AS r1 (__xact, __moved, __last) VALUES (pg_current_xact_id(), false, <newest>)
 * [RETURNING r1.ctid INTO <into>]`. A head holds no delta, so its making queues no judge (`anchored`).
 */
const headMade = (
	log: JudgeLog,
	newest: string,
	into: readonly [] | readonly [string]
): PlStatement => {
	const insert: Insert = {
		kind: "insert",
		with: { kind: "none" },
		table: log.table,
		alias: { kind: "as", name: "r1" },
		onConflict: { kind: "none" },
		returning: into.map(() => ({ expr: col("r1", "ctid"), name: { kind: "derived" } })),
		columns: [judgeLogColumns.xact, judgeLogColumns.moved, judgeLogColumns.last],
		source: { kind: "values", rows: [[...slotKey, variable(newest)]] }
	}
	return isNonEmpty(into)
		? { kind: "into", statement: insert, into }
		: { kind: "modify", statement: insert }
}

/**
 * When the log's trigger queues the judge (sql/ast.ts CreateConstraintTrigger `when`): at the INSERT of a row that holds
 * its transaction's slot and a capture's delta, `num_nonnulls(NEW.__xact, NEW.__of) = 2`, its first capture's row, so
 * the judge it fires, at COMMIT or at the end of that statement once SET CONSTRAINTS ALL IMMEDIATE holds, finds the row
 * logged. No later capture's row holds the slot, and a head holds no delta, so one arming runs the judge once; once the
 * judge has claimed the transaction's rows, the slot among them, the next capture's row takes the slot and arms it
 * again.
 */
const anchored: Expr = eq(
	call("num_nonnulls", [
		{ kind: "field", record: { kind: "plSpecial", name: "NEW" }, field: judgeLogColumns.xact },
		{ kind: "field", record: { kind: "plSpecial", name: "NEW" }, field: judgeLogColumns.of }
	]),
	lit.int(2, types.integer)
)

/**
 * The judge's walk of the rows its transaction logged since it walked last (`addRules`), dispatched to the parts their
 * tables reach: the transaction's slot read (`slotRead`), with its tuple id; at a `first, freed` walk, the walk of a
 * judge whose upkeeps write a judged table, the first capture's row moved out of the slot where it holds it
 * (`anchorMoved`) and a head made there linking it (`headMade`), so no row a part reads moves while the judge runs,
 * its upkeeps' captures logging their rows beside it; the row walked back from, the newest the slot's head links, or
 * the slot itself where it holds the one capture's row; the tuple ids of the rows logged since the row walked last,
 * all of them at a first walk, each read from the one after it by its link, by tuple id, back to that row, each with its
 * table's tag and the tuple id of its rows in its table's rows; at the first walk into the walked rows, at a later one
 * appended to them; each distinct tag of the walk's
 * own rows marked due (`markedDue`, the parts of its table); the row walked from kept as the one walked last:
 *
 *   INSERT INTO <log> AS r1 (__xact, __moved) VALUES (pg_current_xact_id(), false)
 *     ON CONFLICT (__xact, __moved) DO SELECT RETURNING r1.ctid, r1.__last INTO __slot, __head;
 *   [IF num_nonnulls(__head) = 0 THEN <anchorMoved INTO __head>; <headMade INTO __slot>; END IF;]
 *   __head := coalesce(__head, __slot);
 *   WITH RECURSIVE r1 (c1, c2, c3, c4) AS (SELECT r2.ctid, r2.__of, r2.__prev, r2.__at FROM <log> AS r2
 *       WHERE r2.ctid = __head AND <__head past __seen>
 *     UNION ALL SELECT r4.ctid, r4.__of, r4.__prev, r4.__at FROM r1 AS r3, <log> AS r4
 *       WHERE r4.ctid = r3.c3 AND <r3.c3 past __seen>)
 *   SELECT coalesce(array_agg(r5.c1), '{}'), coalesce(array_agg(r5.c4), '{}'), coalesce(array_agg(r5.c2), '{}')
 *     FROM r1 AS r5 INTO __links, __tids, __tags;
 *   FOR __tag IN SELECT DISTINCT r1.c1 FROM unnest(__tags) AS r1 (c1) LOOP <markedDue> END LOOP;
 *   __seen := __head;
 *
 * a later walk's rows into __walked_links, __walked_tids and __walked_tags, appended to __links, __tids and __tags, its
 * dispatch over its own tags. Each walked row's tuple id is a link (`__links`), its `__at` the tuple id of what it
 * captured in its table's rows (`__tids`).
 * Past the row walked last means past none at the first walk, a tuple id where one stands, and another than that row at
 * a later one, which the rows the transaction logged since then lead back to. Every read of the log is by tuple id, of
 * the transaction's own rows, or by its slot under ON CONFLICT, so each costs a heap fetch: a walk reads the rows it walks, however
 * many other transactions' rows the log holds. A capture's row's tuple id stands for its row: no statement moves one but
 * the first capture's row's one move out of the slot, before any walk reads it (`anchorMoved`), and only the judge
 * deletes them (`claimDeleted`).
 */
const walked = (
	log: JudgeLog,
	pass: "first" | "first, freed" | "again",
	markedDue: ReadonlyArray<PlStatement>
): ReadonlyArray<PlStatement> => {
	const past = (tid: Expr): Expr =>
		pass !== "again"
			? gt(call("num_nonnulls", [tid]), lit.int(0, types.integer))
			: { kind: "binary", op: "<>", left: tid, right: variable(judgeNames.seen), schema: undefined }
	const row = (alias: string) => [
		targetAs(col(alias, "ctid"), "c1"),
		targetAs(col(alias, judgeLogColumns.of), "c2"),
		targetAs(col(alias, judgeLogColumns.prev), "c3"),
		targetAs(col(alias, judgeLogColumns.at), "c4")
	]
	const into =
		pass !== "again"
			? { links: judgeNames.links, tids: judgeNames.tids, tags: judgeNames.tags }
			: {
					links: judgeNames.walkedLinks,
					tids: judgeNames.walkedTids,
					tags: judgeNames.walkedTags
				}
	const walk: Select = {
		kind: "select",
		with: {
			kind: "ctes",
			recursive: true,
			ctes: [
				{
					name: "r1",
					materialized: "planner",
					query: {
						kind: "select",
						with: { kind: "none" },
						body: {
							kind: "setOp",
							op: "UNION ALL",
							rows: "disjoint",
							arms: [
								provedCore(
									"oneRow",
									row("r2"),
									[{ kind: "table", table: log.table, alias: "r2" }],
									[
										eq(col("r2", "ctid"), variable(judgeNames.head)),
										past(variable(judgeNames.head))
									]
								),
								provedCore(
									"keyed",
									row("r4"),
									[cteRefAs("r1", "r3"), { kind: "table", table: log.table, alias: "r4" }],
									[eq(col("r4", "ctid"), col("r3", "c3")), past(col("r3", "c3"))]
								)
							]
						},
						orderBy: [],
						limit: { kind: "all" },
						offset: { kind: "none" },
						fence: "none"
					}
				}
			]
		},
		body: provedCore(
			"oneRow",
			[
				{
					expr: firstNonNull([call("array_agg", [col("r5", "c1")]), lit.text("{}", tidArray)]),
					name: { kind: "derived" }
				},
				{
					expr: firstNonNull([call("array_agg", [col("r5", "c4")]), lit.text("{}", tidArray)]),
					name: { kind: "derived" }
				},
				{
					expr: firstNonNull([
						call("array_agg", [col("r5", "c2")]),
						lit.text("{}", arrayOf(log.tag))
					]),
					name: { kind: "derived" }
				}
			],
			[cteRefAs("r1", "r5")],
			[]
		),
		orderBy: [],
		limit: { kind: "all" },
		offset: { kind: "none" },
		fence: "none"
	}
	const appended = (onto: string, walkedOnes: string): PlStatement => ({
		kind: "assign",
		target: onto,
		value: binary("||", variable(onto), variable(walkedOnes))
	})
	const freed: ReadonlyArray<PlStatement> =
		pass === "first, freed"
			? [
					{
						kind: "if",
						branches: [
							{
								condition: eq(
									call("num_nonnulls", [variable(judgeNames.head)]),
									lit.int(0, types.integer)
								),
								body: [
									anchorMoved(log, judgeNames.head),
									headMade(log, judgeNames.head, [judgeNames.slot])
								]
							}
						],
						else: []
					}
				]
			: []
	return [
		slotRead(log),
		...freed,
		{
			kind: "assign",
			target: judgeNames.head,
			value: firstNonNull([variable(judgeNames.head), variable(judgeNames.slot)])
		},
		{ kind: "into", statement: walk, into: [into.links, into.tids, into.tags] },
		...(pass !== "again"
			? []
			: [
					appended(judgeNames.links, into.links),
					appended(judgeNames.tids, into.tids),
					appended(judgeNames.tags, into.tags)
				]),
		...(isNonEmpty(markedDue)
			? [
					{
						kind: "forQuery" as const,
						variables: [judgeNames.tag] as const,
						query: select(
							distinctCore(
								[targetAs(col("r1", "c1"), "c1")],
								[
									{
										kind: "function",
										call: call("unnest", [variable(into.tags)]),
										alias: "r1",
										columns: { kind: "named", names: ["c1"], ordinality: false },
										lateral: false,
										rows: "operand"
									}
								],
								[]
							)
						),
						body: markedDue
					}
				]
			: []),
		{ kind: "assign", target: judgeNames.seen, value: variable(judgeNames.head) }
	]
}

/**
 * The rows of `table` at the tuple ids `tids` holds deleted, the one form of a delete at tuple ids the judge sends:
 * `DELETE FROM <table> AS r1 USING unnest(<tids>) AS r2 (c1) WHERE r1.ctid = r2.c1`, each row's tuple id equal to an
 * earlier item's column, which the binder reads as a TID scan (sql/bind.ts Binder `atTid`), one heap fetch a row,
 * never a read of the table whole, so its cost is the rows it deletes whatever else the table holds. A tuple id named
 * twice is deleted once.
 */
const deletedAtTids = (table: ObjectName, tids: Expr): PlStatement => ({
	kind: "modify",
	statement: {
		kind: "delete",
		with: { kind: "none" },
		table,
		alias: "r1",
		using: [
			{
				kind: "function",
				call: call("unnest", [tids]),
				alias: "r2",
				columns: { kind: "named", names: ["c1"], ordinality: false },
				lateral: false,
				rows: "operand"
			}
		],
		where: [eq(col("r1", "ctid"), col("r2", "c1"))],
		returning: []
	}
})

/**
 * Every row of the log the judge walked and the transaction's slot deleted, by tuple id (`deletedAtTids`), once every
 * part that reads what they name ran, so no row is judged twice, the log holds none past its transaction's judge, and
 * the next capture's row takes the slot and arms the judge again (`anchored`): the slot named twice where it holds the
 * one capture's row. The rows they name in their tables' rows go beside it (`addRules` rowsDeleted), by the same form.
 */
const claimDeleted = (log: JudgeLog): PlStatement =>
	deletedAtTids(log.table, binary("||", variable(judgeNames.links), variable(judgeNames.slot)))

/**
 * The judge (`addRules`, identity.ruleJudge), created before its log, whose trigger names it: its body names the
 * log's tables in PL/pgSQL text alone, which PostgreSQL resolves where it runs it, never where it creates it. `judging`
 * its run, none where no table is judged, so no capture arms it, the judge an empty container every installation holds
 * that reads nothing and plans no query; its variables `declare`; created after `after`.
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
 * A capture's variables (`addCapture`): each side's array, by its delta's name, its transaction's slot's tuple id, the
 * row it links its row to, its row's tuple id, the tuple id of its rows in its table's rows and the lock ids its rows
 * borrow, none a column of the log's (sql/ast.ts judgeLogColumns) or its table's rows'.
 */
const captureNames = {
	slot: "__slot",
	head: "__head",
	row: "__row",
	rows: "__rows",
	locks: "__locks"
} as const

/** The variables a capture reads its slot and its transaction's head into, as the planned graph decides its tests of
 * them (physical/planned/graph.ts PlannedJudge `capture`). */
export const plannedCapture: PlannedJudge["capture"] = {
	slot: captureNames.slot,
	head: captureNames.head
}

/**
 * What a capture of one table logs beside its sides' rows (`logged`): its table's tag, its table's rows (sql/ast.ts
 * CreateJudgeRows), which hold its sides' rows, and, where it holds a stored relation's unit (JudgeBorrow), the lock id
 * of a row of it read under an alias, the unit at the row's key under its kind's rank, which the judge's borrow takes
 * (`addRules`).
 */
interface CaptureOwn {
	readonly tag: Expr
	readonly rows: ObjectName
	readonly locks: LockLogging
}

/**
 * What a capture logs of the units its rows hold (CaptureOwn `locks`): no lock id (`none`), a table that holds no stored
 * relation's unit, or a holder's twin (`heldCapture`), which a data step's capture swap runs while its transaction holds
 * the table whole; or the lock id of each row read under an alias (`logged`), the unit at the row's key.
 */
type LockLogging =
	| { readonly kind: "none" }
	| { readonly kind: "logged"; readonly of: (alias: string) => Expr }

/** A capture that logs no lock id (LockLogging `none`). */
const noLocks: LockLogging = { kind: "none" }

/**
 * The rows a capture logs, `logging`, each side's array a variable of the capture's named by its delta, appended to the
 * transaction's log (`addRules`), where one of them holds a row: the arrays as one row of its table's rows, whose tuple
 * id its row of the log holds (`__at`), so its statements plan and form its own table's sides alone; the lock ids its
 * rows borrow, where its table holds a stored relation's unit, each once, of each side's rows; then the capture's own
 * row of the log, under its table's tag, offered to
 * the transaction's slot (`slotConflict`), which it takes where none stands, the transaction's first capture, its making
 * arming the judge (`anchored`). Where the slot stands, its ON CONFLICT reads it where it holds a head, and nothing
 * where it holds the first capture's row: under a head, the row goes beside it, linked to the head's newest, and the
 * head moves to it by tuple id; under the first capture's row, that row moves out of the slot (`anchorMoved`), the row
 * goes beside it, linked to it, and a head is made in the slot linking the row (`headMade`):
 *
 *   IF cardinality(<side>) > 0 OR ... THEN
 *     INSERT INTO <rows> AS r1 (<side>, ...) VALUES (<side>, ...) RETURNING r1.ctid INTO __rows;
 *     SELECT coalesce(array_agg(r2.c1), '{}') FROM (SELECT <lock id over r1> FROM unnest(<side>) AS r1 UNION ...) AS r2 (c1)
 *       INTO __locks;
 *     INSERT INTO <log> AS r1 (__xact, __moved, __of, [__locks,] __at)
 *       VALUES (pg_current_xact_id(), false, <tag>, ..., __rows)
 *       ON CONFLICT (__xact, __moved) DO SELECT WHERE num_nonnulls(r1.__last) > 0
 *       RETURNING r1.ctid, r1.__last INTO __slot, __head;
 *     IF num_nonnulls(__head) > 0 THEN
 *       INSERT INTO <log> AS r1 (__prev, __of, ...) VALUES (__head, <tag>, ...) RETURNING r1.ctid INTO __row;
 *       UPDATE <log> AS r1 SET __last = __row WHERE r1.ctid = __slot;
 *     ELSIF num_nonnulls(__slot) = 0 THEN
 *       <anchorMoved INTO __head>;
 *       INSERT INTO <log> AS r1 (__prev, __of, ...) VALUES (__head, <tag>, ...) RETURNING r1.ctid INTO __row;
 *       INSERT INTO <log> AS r1 (__xact, __moved, __last) VALUES (pg_current_xact_id(), false, __row);
 *     END IF;
 *   END IF
 *
 * A transaction of one capture writes one row of the log and one of its table's rows, which its judge deletes. Each later
 * capture writes its own two
 * and moves its transaction's head, which holds no delta, and the second also moves the first capture's row once, so a
 * transaction's captures cost its rows, however many statements wrote them, never a rewrite of a row per capture. The
 * lock ids are a capture's to compute, where it holds its rows, so the judge's borrow names no holder (`addRules`).
 */
const logged = (
	log: JudgeLog,
	own: CaptureOwn,
	logging: NonEmptyReadonlyArray<JudgedSide>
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
	/** The statements that read the rows' lock ids into `__locks`, and the log's column and value of them. */
	const lockLog = ((): {
		readonly statements: ReadonlyArray<PlStatement>
		readonly columns: ReadonlyArray<string>
		readonly values: ReadonlyArray<Expr>
	} => {
		switch (own.locks.kind) {
			case "none":
				return { statements: [], columns: [], values: [] }
			case "logged":
				return {
					statements: [
						{
							kind: "into",
							statement: provedSelect(
								"oneRow",
								[
									{
										expr: firstNonNull([
											call("array_agg", [col("r2", "c1")]),
											lit.text("{}", lockIds)
										]),
										name: { kind: "derived" }
									}
								],
								[derived(namedQuery(lockIdsOf(own.locks.of), ["c1"]), "r2", false)],
								[]
							),
							into: [captureNames.locks]
						}
					],
					columns: [judgeLogColumns.locks],
					values: [variable(captureNames.locks)]
				}
		}
	})()
	const locks = lockLog.statements
	/** The capture's sides' arrays as one row of its table's rows, its tuple id into `__rows`. */
	const rowsLogged: PlStatement = {
		kind: "into",
		statement: {
			kind: "insert",
			with: { kind: "none" },
			table: own.rows,
			alias: { kind: "as", name: "r1" },
			onConflict: { kind: "none" },
			returning: [{ expr: col("r1", "ctid"), name: { kind: "derived" } }],
			columns: mapNonEmpty(logging, (side) => side.delta.name),
			source: { kind: "values", rows: [mapNonEmpty(logging, (side) => variable(side.delta.name))] }
		},
		into: [captureNames.rows]
	}
	const ownColumns = [judgeLogColumns.of, ...lockLog.columns, judgeLogColumns.at]
	const ownValues = [own.tag, ...lockLog.values, variable(captureNames.rows)]
	/** The capture's own row beside the slot, linked to the row `__head` holds: its tuple id into `__row`. */
	const beside: PlStatement = {
		kind: "into",
		statement: {
			kind: "insert",
			with: { kind: "none" },
			table: log.table,
			alias: { kind: "as", name: "r1" },
			onConflict: { kind: "none" },
			returning: [{ expr: col("r1", "ctid"), name: { kind: "derived" } }],
			columns: [judgeLogColumns.prev, ...ownColumns],
			source: { kind: "values", rows: [[variable(captureNames.head), ...ownValues]] }
		},
		into: [captureNames.row]
	}
	const appended: NonEmptyReadonlyArray<PlStatement> = [
		{
			kind: "into",
			statement: {
				kind: "insert",
				with: { kind: "none" },
				table: log.table,
				alias: { kind: "as", name: "r1" },
				onConflict: slotConflict({
					kind: "doSelect",
					where: [
						gt(call("num_nonnulls", [col("r1", judgeLogColumns.last)]), lit.int(0, types.integer))
					]
				}),
				returning: [
					{ expr: col("r1", "ctid"), name: { kind: "derived" } },
					{ expr: col("r1", judgeLogColumns.last), name: { kind: "derived" } }
				],
				columns: [judgeLogColumns.xact, judgeLogColumns.moved, ...ownColumns],
				source: { kind: "values", rows: [[...slotKey, ...ownValues]] }
			},
			into: [captureNames.slot, captureNames.head]
		},
		{
			kind: "if",
			branches: [
				{
					condition: gt(
						call("num_nonnulls", [variable(captureNames.head)]),
						lit.int(0, types.integer)
					),
					body: [
						beside,
						{
							kind: "modify",
							statement: {
								kind: "update",
								with: { kind: "none" },
								table: log.table,
								alias: "r1",
								set: assignments(ungenerated, "r1", [
									{ column: judgeLogColumns.last, value: variable(captureNames.row) }
								]),
								from: [],
								where: [eq(col("r1", "ctid"), variable(captureNames.slot))],
								returning: [],
								region: { kind: "rows", of: "the judge log's slot of the transaction" }
							}
						}
					]
				},
				{
					condition: eq(
						call("num_nonnulls", [variable(captureNames.slot)]),
						lit.int(0, types.integer)
					),
					body: [anchorMoved(log, captureNames.head), beside, headMade(log, captureNames.row, [])]
				}
			],
			else: []
		}
	]
	return {
		kind: "if",
		branches: [
			{
				condition: anyHolds(mapNonEmpty(logging, (side) => side.delta.name)),
				body: [rowsLogged, ...locks, ...appended]
			}
		],
		else: []
	}
}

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
	log: JudgeLog,
	own: CaptureOwn,
	after: ReadonlyArray<Node<"setup" | "validate">>,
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
					logged(log, logging, sides)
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
			const ddl: readonly [PlFunction, Revoke] = definerTrigger(
				fn,
				[
					...sides.map((s) => ({ name: s.delta.name, type: deltaArrayType(b.schema, s.delta) })),
					{ name: captureNames.slot, type: types.tid },
					{ name: captureNames.head, type: types.tid },
					{ name: captureNames.row, type: types.tid },
					{ name: captureNames.rows, type: types.tid },
					...lockVariables(logging.locks)
				],
				body(logging)
			)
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
						rows: own.rows,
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
