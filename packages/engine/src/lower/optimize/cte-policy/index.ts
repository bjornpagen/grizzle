import { immediateDominators, postorder } from "@bjornpagen/grizzle-text/base/graph"
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { isNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { analyzeDemand, noPins } from "#compiler/analysis/demand/demand.ts"
import type { Realization } from "#compiler/analysis/physical/props.ts"
import { outerOf } from "#compiler/analysis/physical/rules.ts"
import { catchRefusal, maxStringLength, unwrap } from "#compiler/core/canonical.ts"
import type { FieldName } from "#compiler/core/field-name.ts"
import type { NodeId, VarId } from "#compiler/core/ids.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { type CertificateRule, localCertificate } from "#compiler/ir/certificate.ts"
import { DagTemplates, ShareKeys, shareOutlines } from "#compiler/ir/dag-digest.ts"
import {
	type NodeScope,
	freeVars,
	nodeScopes,
	nodesByLabel,
	type OuterRefs
} from "#compiler/ir/dag.ts"
import { exprClosure, readsNoRelation, type ScalarExpr } from "#compiler/ir/expr.ts"
import type { Fold } from "#compiler/ir/fold.ts"
import { heldKey } from "#compiler/ir/keys.ts"
import type { Narrowing } from "#compiler/ir/narrowing.ts"
import type { Pass } from "#compiler/ir/pass.ts"
import type { LogicalQuery } from "#compiler/ir/products.ts"
import {
	callArgs,
	type ColumnPair,
	deliveredInput,
	edgesOf,
	emptiedBy,
	type ExistenceTest,
	type HeadingColumn,
	inputsOf,
	keptRowsOf,
	type NodeOf,
	type Occurrence,
	regionLocals,
	regionVarClasses,
	type RelKind,
	type RelNode,
	unionArms,
	type ValidDag,
	type VarDecl
} from "#compiler/ir/rel.ts"
import { baseOf, fewValued, type ScalarType, textBoundsOf, textOf } from "#compiler/ir/scalar.ts"
import {
	closedUnder,
	coversUnit,
	type HeldFields,
	type HeldRead,
	passageOf,
	unitBound
} from "#compiler/ir/unit-bound.ts"
import {
	conditionColumns,
	onlyPairsOf,
	pairsOf,
	patternColumnsOf,
	patternSidesOf
} from "#compiler/logical/join-condition.ts"
import { conjuncts, equalityOperands } from "#compiler/logical/props.ts"
import { feedbackReadsOf, nodeGraph } from "#compiler/lower/optimize/demand/editor.ts"
import { roots as regionRoots } from "#compiler/lower/optimize/demand/restriction.ts"
import { inPartition } from "#compiler/lower/shapes/take/partition.ts"

export type CostClass = "scan" | "join" | "expensive"

/**
 * A shared node the statement computes once, a CTE its reads read (rules 3b, 3c, 5, 5d and 6): MATERIALIZED or NOT
 * MATERIALIZED (`strategy`); `copies`, the label of the first of the copies it is one for (copyClasses), the node's own
 * where it is no copy, every copy reading the one CTE defined for this label; and where it stands (`scope`): the
 * statement's own WITH, or, for a shared correlated node (rule 3b), the query of the holder that holds it (holderOf), a
 * region's SELECT or a call's evaluation's query, named by its label, which encloses every read of it and inside which
 * every value it reads of an outer row is in scope.
 */
export interface SharedCte {
	readonly strategy: "materialized" | "notMaterialized"
	readonly copies: NodeId
	readonly scope:
		| { readonly kind: "statement" }
		| { readonly kind: "held"; readonly holder: NodeId }
}

export interface CtePlan {
	/** Each node a CTE computes once (SharedCte); every other node is lowered where it stands. */
	readonly ctes: Readonly<Record<NodeId, SharedCte>>
	/**
	 * Every node the policy decided, each read twice or more: those `ctes` holds, a recursion, each its WITH RECURSIVE
	 * (rule 2), and each inlined at every read (rules 2b, 3, 4 and a recursion's feedback), which no other sharing
	 * shares again (share/copies.ts).
	 */
	readonly shared: ReadonlySet<NodeId>
	/**
	 * The evaluation of each call whose evaluation's query holds a CTE (holderOf), by the call's label: the holder a
	 * CTE's scope names, which the lowering opens where it builds that query.
	 */
	readonly evaluations: Readonly<Record<NodeId, NodeId>>
}

/** The plan of a statement whose stages no policy shared: every node is inlined. */
export const emptyCtePlan: CtePlan = { ctes: {}, shared: new Set(), evaluations: {} }

/**
 * What a compilation is, as the policy reads it: a write filter's membership (`atRow`), asked of one row its caller
 * names, which rule 2b reads; or any other subject (a workload's read, a rule's probe over its region, a derived
 * relation's definition, a read-back).
 */
export type CteSubject = "atRow" | "other"

interface CtePlannedQuery extends LogicalQuery {
	readonly cte: CtePlan
}

const expensiveKinds: ReadonlyArray<RelKind> = [
	"Group",
	"Window",
	"OrderedSetAggregate",
	"Recursive",
	"Intersect",
	"Difference",
	"Union",
	"Take",
	"Produce",
	"ApproximateNearest",
	"Call"
]

/** The cost class of a node's own stage alone (costClass), its inputs' aside. */
export const ownCost = (node: RelNode): CostClass =>
	expensiveKinds.includes(node.kind)
		? "expensive"
		: (node.kind === "MatchRegion" && node.occurrences.length > 1) ||
			  node.kind === "SemiJoin" ||
			  node.kind === "AntiJoin" ||
			  node.kind === "MarkJoin"
			? "join"
			: "scan"

/** The cost classes from the cheapest: a subtree's is its dearest stage's. */
const costRank: Readonly<Record<CostClass, number>> = { scan: 0, join: 1, expensive: 2 }

/**
 * Each node's cost class (costClass), for as long as the node lives: it reads only the node's immutable subtree, so one
 * value answers every reader of the node, and a node's is its own stage's and its inputs' dearest.
 */
const costs = new WeakMap<RelNode, CostClass>()

/**
 * The cost class of a node's subtree: expensive when any stage folds, sorts, bounds, recurses or compares sets; a join
 * when it matches several sources or tests existence; otherwise a scan of one source. The dearest of the node's own
 * stage's and its inputs' classes, each input's worked out once (costs), deepest first, where each node's walked its
 * whole subtree.
 */
export const costClass = (root: RelNode): CostClass => {
	const known = costs.get(root)
	if (known !== undefined) {
		return known
	}
	for (const node of postorder([root], (n) => inputsOf(n).filter((input) => !costs.has(input)))) {
		let cost = ownCost(node)
		for (const input of inputsOf(node)) {
			const below = defined(costs.get(input), "an input's cost class, worked out first")
			cost = costRank[below] > costRank[cost] ? below : cost
		}
		costs.set(node, cost)
	}
	return defined(costs.get(root), "the cost class of the node asked")
}

/** The kinds a closed derivation is built of: a closed relation, and each stage whose rows are its inputs' alone. */
const closedKinds: ReadonlySet<RelKind> = new Set<RelKind>([
	"Closed",
	"MatchRegion",
	"Filter",
	"Step",
	"ProjectSet",
	"SemiJoin",
	"AntiJoin",
	"Union",
	"Intersect",
	"Difference",
	"Group",
	"Window",
	"OrderedSetAggregate",
	"Take",
	"OrderedResult"
])

/**
 * What a node's rows are as constants (constancyOf): `closed`, a derivation of closed relations alone (closedKinds) that
 * reads the rows of at least one, which a VALUES list prints (lower/conservative/closed); `constant`, a derivation of no
 * closed relation's rows, the one row of a region of no occurrence, a closed relation of no row and what a filter, a
 * projection or a set operation makes of them, a constant printed in a few bytes that PostgreSQL folds wherever it
 * stands; `open`, a node that reads a stored relation, a parameter, an outer row or a set a call or a write passes in.
 */
type Constancy = "closed" | "constant" | "open"

/** Each node's constancy (constancyOf), for as long as the node lives. */
const constancies = new WeakMap<RelNode, Constancy>()

/** The constancy of a node (Constancy), each node's folded once from its inputs'. */
const constancyOf = (root: RelNode): Constancy => {
	const known = constancies.get(root)
	if (known !== undefined) {
		return known
	}
	for (const node of postorder([root], (n) =>
		inputsOf(n).filter((input) => !constancies.has(input))
	)) {
		const inputs = inputsOf(node).map((input) =>
			defined(constancies.get(input), "an input's constancy, met before its reader in postorder")
		)
		constancies.set(
			node,
			!closedKinds.has(node.kind) ||
				node.meta.paramDeps.length > 0 ||
				node.meta.reads.length > 0 ||
				outerOf(node).length > 0 ||
				inputs.includes("open")
				? "open"
				: (node.kind === "Closed" && node.rows.length > 0) || inputs.includes("closed")
					? "closed"
					: "constant"
		)
	}
	return defined(constancies.get(root), "the constancy of the node asked")
}

/**
 * Whether a node's rows are constants (Constancy `closed` or `constant`): a derivation of closed relations alone,
 * reading no stored relation, no parameter, no outer row and no set a call or a write passes in, so every read of it
 * reads the same rows, whole, wherever it stands, and no index of any read's finds them. A closed derivation that reads
 * a closed relation (Constancy `closed`) read at two sites or more is computed once, a MATERIALIZED CTE each site reads
 * (rule 3c, readWhole), where inlined at each it was printed, parsed and planned at each: edullm's decideTest printed a
 * closed relation of 49 KB four times and the processing calls' arguments built of it, 210 KB, twice.
 */
export const closedDerivation = (node: RelNode): boolean => constancyOf(node) !== "open"

/**
 * Whether a node's rows are proved empty where its DAG stands: a closed relation of no row, which the simplifier makes
 * of every relation it proves empty (lower/optimize/simplify `empty`), or a node such an input empties by the one rule
 * of emptiness (ir/rel.ts emptiedBy), a delivery the simplifier keeps above its empty input among them. A reader that
 * reads such a node whole reads no row of it, which it states as a value (a call's rows argument, the empty array) and
 * derives nothing.
 */
export const provedEmpty = (node: RelNode): boolean =>
	(node.kind === "Closed" && node.rows.length === 0) || emptiedBy(node, provedEmpty) !== undefined

/**
 * Whether every read of a node computes it whole, apart from its reader, whatever the reader restricts: a derivation of
 * closed relations that reads one (Constancy `closed`), whose rows are constants no index of any read's finds; a step,
 * which every lowering reads apart (lower/conservative/step), so no read's restriction enters it; a node its placement
 * realizes behind a DISTINCT (lower/optimize/dedup, `realization`), which PostgreSQL never pulls up into a reader, so no
 * join of a reader's enters it either, computing the set whole at each read; and a node the statement's values fix at
 * one row at most (fixedByValues), which no reader narrows further. Such a node read at two sites or more is computed
 * once, a MATERIALIZED CTE each site reads (rule 3c), where inlined at each it was computed at each, and printed, parsed
 * and planned at each: edullm's decideTest read one navigation's first step, the item's root at the call's parameters,
 * in each of 18 rules' chains, 18 copies of 1.6 KB. A constant (Constancy `constant`) is none, a closed relation of no
 * row among them: printed in a few bytes and folded where it stands, by PostgreSQL wherever it reads one and by a call
 * as the empty array of its rows argument (lower/conservative/call provedEmpty), a CTE of its own would only add to the
 * statement's entries, each one PostgreSQL's planner pays for, and one of no row no plan could prove empty:
 * evaluation-core's empty arguments, each a filter of no row over a region of no occurrence, read by three arguments,
 * and that region's one row read beside them, were two MATERIALIZED CTEs of the statement. A read made per row of a
 * driver (share/keys.ts rowReading) is lowered at the row's values in place, inside a step's fence and a DISTINCT
 * alike, whatever is decided here, as PostgreSQL moves an equality on a DISTINCT column into a DISTINCT subquery
 * (allpaths.c subquery_is_pushdown_safe).
 */
export const readWhole = (node: RelNode, realization: (node: RelNode) => Realization): boolean => {
	const constancy = constancyOf(node)
	return (
		(node.kind === "Step" ||
			realization(node) === "distinct" ||
			constancy === "closed" ||
			fixedByValues(node)) &&
		constancy !== "constant"
	)
}

/**
 * Whether the statement's own values fix a node at one row at most (restrictedByValues, its cardinality by its key at
 * those values), reading no outer row: no reader narrows its rows further, so rule 4's reason, each use probing the
 * source's indexes with its own restrictions, holds for none of its reads, and each read inlined derives the same row
 * again. edullm's recordAttempt read-backs read the answered item session, ItemSession at the call's four parameters, at
 * 102 sites of each statement.
 */
const fixedByValues = (node: RelNode): boolean =>
	node.meta.card !== "many" && outerOf(node).length === 0 && restrictedByValues(node)

/**
 * The policy's decision for a node read twice or more: a CTE (SharedCte), a recursion's WITH RECURSIVE, or inlined at
 * each read.
 */
type CteDecision = SharedCte | { readonly strategy: "recursive" } | { readonly strategy: "inline" }

/** A shared node and the policy's decision for it. */
interface Decided {
	readonly node: RelNode
	readonly decision: CteDecision
}

/** The sources whose rows a restriction of any column restricts as it stands: each reads no input it could fix. */
const restrictedLeaves: ReadonlyArray<RelKind> = ["Base", "Closed", "Context", "InputSet", "Delta"]

/**
 * Whether fixing each of `columns` of `node` restricts every relation it reads to the rows those values pick, so a read
 * of it with them fixed derives nothing whole: through the rows a node keeps of its input (ir/rel.ts keptRowsOf, a
 * take's aside, whose bound is counted before any restriction above it), a step's, its input's rows unchanged,
 * projections of columns, every arm of a union and a fold's grouping columns, to a stored or given relation; in a
 * region, each column a variable some occurrence binds whose source the column restricts so, PostgreSQL carrying a fixed
 * value through the region's equalities to every occurrence that binds it: no fixed value stops at a fold's aggregate, a
 * bound, a window or a recursion, past which PostgreSQL derives the rows whole for each value (an existence test's right
 * side read at its left side's values, lower/conservative/semi-join/exists.ts).
 */
const restrictedByKeys = (node: RelNode, columns: ReadonlyArray<FieldName>): boolean => {
	if (restrictedLeaves.includes(node.kind)) {
		return true
	}
	if (node.kind === "Union") {
		return unionArms(node.groups).every((arm) => restrictedByKeys(arm, columns))
	}
	if (node.kind === "ProjectSet") {
		const read = columns.flatMap((c) => {
			const e = node.out.find((o) => o.name === c)?.expr
			return e?.kind === "column" && e.column.node === node.input.id ? [e.column.name] : []
		})
		return read.length === columns.length && restrictedByKeys(node.input, read)
	}
	if (node.kind === "Group") {
		return columns.every((c) => node.keys.includes(c)) && restrictedByKeys(node.input, columns)
	}
	if (node.kind === "Step") {
		return restrictedByKeys(node.input, columns)
	}
	if (node.kind === "MatchRegion") {
		const vars = columns.flatMap((c) => node.vars.filter((v) => v.name === c))
		return (
			vars.length === columns.length &&
			vars.every((v) =>
				node.occurrences.some((o) =>
					o.bindings.some((b) => b.var === v && restrictedByKeys(o.source, [b.column]))
				)
			)
		)
	}
	const kept = node.kind === "Take" ? undefined : keptRowsOf(node)
	return kept !== undefined && restrictedByKeys(kept.input, columns)
}

/**
 * Whether an expression a region holds reads an outer row: a node, every one outside the region's locals (ir/rel.ts
 * regionLocals: the region and its occurrences' sources), one value for each evaluation. A constant reading another
 * occurrence's column reads that occurrence's row, local to the region and in scope only where the region reads it.
 */
const readsOuterRow = (region: NodeOf<"MatchRegion">, e: ScalarExpr): boolean =>
	e.deps.nodes.length > 0 && readsNoLocal(region, e)

/** Whether an expression a region holds reads no node local to it (ir/rel.ts regionLocals). */
const readsNoLocal = (region: NodeOf<"MatchRegion">, e: ScalarExpr): boolean => {
	const locals = regionLocals(region)
	return e.deps.nodes.every((n) => !locals.has(n))
}

/**
 * Whether an expression a region holds is a value fixed where the region is evaluated: a parameter or an outer row's
 * column (`readsOuterRow`), and no column local to the region, one value for each evaluation as a parameter is one for the
 * statement. A literal alone is none: a closed code every key's rows share.
 */
const heldFixed = (region: NodeOf<"MatchRegion">, e: ScalarExpr): boolean =>
	(e.deps.params.length > 0 || e.deps.nodes.length > 0) && readsNoLocal(region, e)

/**
 * Whether a type is a code's (ir/scalar.ts fewValued): a closed id, one of a roster's handles, or a boolean. A column of
 * one holds few values, each every unit's rows share, so a value of it, whatever its source (a literal, a parameter, a
 * closed row's column), identifies no unit's rows: it extends a key's prefix, and starts none (boundPrefix).
 */
const codeTyped = (type: ScalarType): boolean => fewValued[baseOf(type).carrier]

/** The type of a column of a node's heading. */
const columnTypeOf = (node: RelNode, column: FieldName): ScalarType | undefined =>
	node.heading.find((h) => h.name === column)?.type

/**
 * Whether a region holds a column at a value fixed where it is evaluated (`heldFixed`): an occurrence's constant, or a
 * correlation, at one, which a chain of the region reads its source at (keyedRegionChain).
 */
export const holdsFixedValue = (region: NodeOf<"MatchRegion">): boolean =>
	region.occurrences.some((o) => o.constants.some((k) => heldFixed(region, k.expr))) ||
	region.correlated.some((c) => heldFixed(region, c.expr))

/**
 * Whether a region is evaluated once for each row of what reads it: it holds a value an outer row fixes
 * (`readsOuterRow`), an occurrence's constant or a correlation, so it stands LATERAL to that row, as a navigation's step
 * reads the row before it (ir/rel.ts Step). What it reads beside its steps is read again at each evaluation: a set its
 * statement computes once and it joins is scanned whole at each, as no index reads it, so its row sites are read at
 * each row's values (share/sites.ts sitesAtRows).
 */
export const evaluatedPerRow = (region: NodeOf<"MatchRegion">): boolean =>
	region.occurrences.some((o) => o.constants.some((k) => readsOuterRow(region, k.expr))) ||
	region.correlated.some((c) => readsOuterRow(region, c.expr))

/**
 * The variables a region holds at values fixed where it is evaluated (`heldFixed`), none of a code's type
 * (`codeTyped`): each bound to a column an occurrence's constant holds at such a value, and each its correlation equates
 * to one. A chain of the region binds them from its start (keyedRegionChain), as a restriction's columns.
 */
export const fixedVariables = (region: NodeOf<"MatchRegion">): ReadonlyArray<FieldName> => [
	...new Set([
		...region.occurrences.flatMap((o) =>
			o.constants.flatMap((k) =>
				heldFixed(region, k.expr)
					? o.bindings.flatMap((b) =>
							b.column === k.column && !codeTyped(b.var.type) ? [b.var.name] : []
						)
					: []
			)
		),
		...region.correlated.flatMap((c) =>
			heldFixed(region, c.expr) && !codeTyped(c.var.type) ? [c.var.name] : []
		)
	])
]

/**
 * How much of a declared key a read holds, each column `bound` or `constant` (HeldFields), in key order: `whole`, every
 * column, so its rows are at most one, whatever its columns' types; `prefix`, a proper prefix holding a `bound` column,
 * its rows that value's own, never another's, of its `length`; `none`, no column, or a proper prefix of constants alone,
 * whose rows are every key value's. A column of a code's type held at a read's value is a constant (codeTyped): it
 * extends a prefix and starts none, and holds a key wholly beside the rest.
 */
type KeyHold =
	| { readonly kind: "whole"; readonly length: number }
	| { readonly kind: "prefix"; readonly length: number }
	| { readonly kind: "none" }

const keyHold = (key: ReadonlyArray<FieldName>, held: HeldFields): KeyHold => {
	const length = key.findIndex((f) => !held.bound.has(f) && !held.constant.has(f))
	return length === -1
		? { kind: "whole", length: key.length }
		: key.slice(0, length).some((f) => held.bound.has(f))
			? { kind: "prefix", length }
			: { kind: "none" }
}

/** How much of each key of a stored relation, in the order its table indexes it (indexedKeys), `held` holds. */
const keyHolds = (base: NodeOf<"Base">, held: HeldFields): ReadonlyArray<KeyHold> =>
	indexedKeys(base).map((k) => keyHold(k, held))

/**
 * A relation's declared keys in the order its table's unique indexes descend them. An ordinary relation's as declared,
 * its primary key leading with its unit already. A stored derived relation's table is keyed under its unit
 * (analysis/derived/analyze.ts StoredPrimaryKey): its primary key is the first proven key, narrowest first, that holds
 * every unit field, reordered unit first (`proven`), else the unit's fields before its narrowest key (`superkey`), and
 * every other proven key keeps a unique index of its own. So a read holding the unit key reads one unit's rows by a
 * prefix of its primary key's index: Timeback's LiveQuestionFeedback, keyed (identifier, ordinal) and stored under its
 * question, read at a question was read whole for want of a declared key led by it.
 */
const indexedKeys = (base: NodeOf<"Base">): ReadonlyArray<ReadonlyArray<FieldName>> => {
	const declared = [base.primaryKey, ...base.keys]
	if (base.relationKind !== "derived" || base.unit.length === 0) {
		return declared
	}
	const unitLed = (key: ReadonlyArray<FieldName>): ReadonlyArray<FieldName> => [
		...base.unit,
		...key.filter((f) => !base.unit.includes(f))
	]
	const holding = declared.findIndex((k) => base.unit.every((f) => k.includes(f)))
	return holding === -1
		? [unitLed(base.primaryKey), ...declared]
		: declared.map((k, at) => (at === holding ? unitLed(k) : k))
}

/**
 * The length of the longest declared key a read of a stored relation holds wholly or on a prefix (KeyHold), its fields
 * closed under the dependencies its containments give it (`closedUnder`): the rows a seek of it reads are that key's
 * own value's, never another's, whether the read binds the key's columns or fields that determine them (an attempt's
 * number, which its assignment's key names, holds its child); 0 where it holds none. The seek itself lands on an index
 * whose leading columns are the columns the read binds (physical/indexes), which a field a dependency determines need
 * not lead.
 */
const boundPrefix = (base: NodeOf<"Base">, held: HeldFields): number =>
	keyHolds(base, held).reduce(
		(longest, h) => (h.kind === "none" ? longest : Math.max(longest, h.length)),
		0
	)

/** Whether a read of a stored relation holds one of its declared keys wholly (KeyHold `whole`): at most one row. */
const keyCovered = (base: NodeOf<"Base">, held: HeldFields): boolean =>
	keyHolds(base, held).some((h) => h.kind === "whole")

/**
 * What a chain's step reads (keyedRegionChain), each rank's rows a bound the declared facts prove: `key`, the held
 * fields hold a declared key wholly (KeyHold `whole`), its own or one the dependencies its containments give it
 * determine, whatever its columns' types, at most one row, a
 * descent of the key's index, its height in pages; `held`, a set the call or the statement passes in (`passedIn`: the
 * call's input, a delta, the session's context, a closed relation's rows), the call's own k rows, which the call pays
 * for, so a chain led by it costs k seeks, the O(k log n) a call's writes are bound by; `unit`, they determine its unit's
 * key, one unit's rows, a descent
 * and the pages of that unit's rows, however many units the store holds; `prefix`, any other, the rows of a key's
 * prefix, which grow with the store where the prefix names no unit (an assignment's test, which every learner's
 * assignments name, or a code); `cross`, a stored relation the region equates to no other occurrence and binds at no
 * value, read whole for each row before it in every lowering of the region, since no equality leaves a seek or a hash
 * that reads it at a value: read per key, it costs each key's rows before it times its own, never more than the region
 * read whole and joined to every key (pantry's listedMedia, every media type tested by its suffix against each media
 * path), so it continues a chain and starts none; `whole`, the root of a region nothing else binds (rootChain), every row
 * of it read where it stands, the rest at the keys its rows bind, so the region's rows are the root's, each with one row
 * of every other occurrence beside it: it starts a chain only where nothing else can.
 */
export type Rank = "key" | "held" | "unit" | "prefix" | "cross" | "whole"

const rankOrder: Readonly<Record<Rank, number>> = {
	key: 0,
	held: 1,
	unit: 2,
	prefix: 3,
	cross: 4,
	whole: 5
}

/**
 * Whether a source is a set the call or the statement passes in (Rank `held`): the call's input, a delta, the session's
 * context or a closed relation's rows, none of the store's, as many as the call itself holds.
 */
const passedIn = (node: RelNode): boolean =>
	node.kind === "InputSet" ||
	node.kind === "Delta" ||
	node.kind === "Context" ||
	node.kind === "Closed"

/**
 * How an occurrence is bound where a chain reaches it (keyedRegionChain): its `rank`; `length`, the declared-key prefix
 * its read is proved at (PrefixLength), a stored relation's longest bound one (boundPrefix), any other source's the
 * shortest of those of the stored relations it reads (keyPrefixLength), one measure for both; and `derived`, whether its
 * read derives its rows, a source no stored relation is, which a read at a prefix computes at every row of it, where a
 * stored relation's read is a seek of them.
 */
export interface Bound {
	readonly rank: Rank
	readonly length: PrefixLength
	readonly derived: boolean
}

/**
 * How long a declared-key prefix a read is proved at (Bound `length`, keyPrefixLength): `none`, no prefix, which no
 * chain reads by; `start`, a read that starts a chain with nothing bound (heldSet: a held set, or a row function of
 * values), below every stored relation a value binds on a declared-key prefix and above none, as a held set read whole
 * is read once, none of the store's rows; `columns`, that many columns of a declared key, one at least.
 */
export type PrefixLength =
	| { readonly kind: "none" }
	| { readonly kind: "start" }
	| { readonly kind: "columns"; readonly count: number }

const noPrefix: PrefixLength = { kind: "none" }

const startPrefix: PrefixLength = { kind: "start" }

/** The prefix of `count` columns of a declared key, none of no column (boundPrefix's measure). */
const prefixOf = (count: number): PrefixLength =>
	count > 0 ? { kind: "columns", count } : noPrefix

/** The prefix lengths from the shortest: no prefix, a chain's start, then by their columns. */
const prefixOrder: Readonly<Record<PrefixLength["kind"], number>> = {
	none: 0,
	start: 1,
	columns: 2
}

/**
 * The order of two prefixes (PrefixLength): positive where `a` is the longer, negative where `b` is, 0 where they are
 * one length.
 */
const compareLengths = (a: PrefixLength, b: PrefixLength): number =>
	a.kind === "columns" && b.kind === "columns"
		? a.count - b.count
		: prefixOrder[a.kind] - prefixOrder[b.kind]

/** The shorter of two prefixes. */
const shorter = (a: PrefixLength, b: PrefixLength): PrefixLength =>
	compareLengths(a, b) > 0 ? b : a

/** A prefix of one column at least: a read that holds a key, the prefix's own where it has columns. */
const atLeastOne = (length: PrefixLength): PrefixLength =>
	length.kind === "columns" ? length : prefixOf(1)

/**
 * Whether `a` leads `b`: the lower rank first, whatever the prefixes' lengths; within a rank, the longer prefix, so a
 * fold of a learner's attempts narrowed to their stage leads a read of the learner's every attempt, both one learner's
 * rows; at one prefix, a stored relation's seek before a derivation, whose cost at the prefix is at least that of the
 * stored rows it reads there and which the seek's bindings may bind tighter. qti-pie's session control read a test's
 * member controls, a union over the test's members, at the test (two bound columns, one key column of pantry's
 * TestMember, whose key leads with the package and the part), before the member the session's item names (one key
 * column), so each session derived its test's every member's controls; read after the member, they are its own.
 */
const leads = (a: Bound, b: Bound): boolean =>
	a.rank !== b.rank
		? rankOrder[a.rank] < rankOrder[b.rank]
		: compareLengths(a.length, b.length) !== 0
			? compareLengths(a.length, b.length) > 0
			: !a.derived && b.derived

/**
 * A region's occurrences in the order a read of it at `columns`, each fixed where it is evaluated, chains them: each
 * step the occurrence that leads (Bound, `leads`) among those bound on a declared-key prefix that reach the rows before
 * it (extendedChain), a stored relation by boundPrefix, each set closed under the dependencies its containments give
 * it, any other source by keyPrefixBound, ties broken by placement, the canonical order of the region's occurrences,
 * never by an estimate; undefined where an occurrence is never bound on one, or never reached.
 *
 * The proof the order stands on, the declared facts alone: a step of rank `key` reads one row, of rank `unit` one unit's
 * rows, whatever the store holds beside them, each a bound in pages its rank states; a step of rank `prefix` reads a
 * prefix's rows, which may be every unit's. So the chain starts where the declared facts bound its rows tightest, and
 * each later step reads by a key the steps before it bound. A code, a roster's or a boolean's field whatever its
 * source, extends a prefix and starts none (boundPrefix's constants). metis's slot read, which PostgreSQL's estimates
 * entered by the assigned test's grade, every sitting of it, reads the user's own assignments first: the user determines
 * the assignment's learner through PersonUser's key, the learner its unit, where the grade is a catalog row's.
 */
export const keyedRegionChain = (
	region: NodeOf<"MatchRegion">,
	occurrences: ReadonlyArray<Occurrence>,
	columns: ReadonlyArray<FieldName>
): ReadonlyArray<ChainStep> | undefined => {
	const steps = chainSteps(region, occurrences, columns)
	return steps.length === occurrences.length ? steps : undefined
}

/**
 * A step of a region's chain (keyedRegionChain): the occurrence it reads; `at`, the columns of its source the step's
 * seek binds, each column the steps before it bound and each its fixed values hold, then each column it holds at a
 * code's value, then each a literal holds, the columns an index for the seek leads with in that order (physical/access);
 * and how it is bound there (Bound), its rank over `at` closed under its containments' dependencies, which the seek
 * itself binds only `at` of.
 */
export interface ChainStep {
	readonly occurrence: Occurrence
	readonly at: ReadonlyArray<FieldName>
	readonly bound: Bound
}

/**
 * The steps of the chain over `occurrences`, some or all of a region's, read at `columns` (keyedRegionChain), as far as
 * each next occurrence is bound on a declared-key prefix: every one of them where the chain is whole, fewer where one
 * is never bound. A chain over some of a region's occurrences reads the others' variables as unbound, unless `columns`
 * names them: a page's value set, the region's occurrences but the window's driver, chained from its fixed values
 * (lower/shapes/page).
 */
export const chainSteps = (
	region: NodeOf<"MatchRegion">,
	occurrences: ReadonlyArray<Occurrence>,
	columns: ReadonlyArray<FieldName>
): ReadonlyArray<ChainStep> => {
	const classOf = regionVarClasses(region)
	return extendedChain(
		region,
		occurrences,
		new Set(columns.flatMap((c) => region.vars.filter((v) => v.name === c).map((v) => classOf(v)))),
		{ kind: "bound" }
	)
}

/**
 * A region's chain over `occurrences` with nothing bound (keyedRegionChain over no columns finds none) read from its root
 * (Rank `whole`): the first occurrence in placement order that binds, through the keys of the occurrences it reaches, a
 * declared key of every other (demand/restriction.ts roots, each class the region's correlation holds bound from the
 * start), every row of it read where it stands and each other occurrence then a seek of its key at the values the steps
 * before it bind, so the region's rows are the root's, each with at most one row of every other beside it, read in
 * O(r log n) for the root's r rows, whatever PostgreSQL estimates. A region of one occurrence, or of none such, has none,
 * and PostgreSQL joins it. pantry's namingRecords, each record under a resource's metadata with its resource's type and
 * the document its `href` names, filled whole: PostgreSQL's estimates joined each record of a manifest to every typed
 * resource of it by the manifest alone, a prefix of each key every row of the manifest shares, and probed each metadata
 * element by the manifest alone after; read from the records, each metadata element, `href` and type is a seek of its key.
 */
export const rootChain = (
	region: NodeOf<"MatchRegion">,
	occurrences: ReadonlyArray<Occurrence>
): ReadonlyArray<ChainStep> | undefined => {
	if (occurrences.length < 2) {
		return undefined
	}
	const classOf = regionVarClasses(region)
	const keyedAt = (at: number, columns: ReadonlyArray<FieldName>): boolean => {
		const o = occurrences[at]
		const source = o?.source
		if (o === undefined || source?.kind !== "Base") {
			return false
		}
		return keyCovered(
			source,
			closedUnder(source, new Set(columns), new Set(o.constants.map((c) => c.column)))
		)
	}
	const held = new Set(region.correlated.map((c) => classOf(c.var)))
	const lead = regionRoots({ ...region, occurrences }, keyedAt)
		.map((root) => defined(occurrences[root], "a root among the chain's occurrences"))
		.find((o) => readsChained(region, o, held, []))
	if (lead === undefined) {
		return undefined
	}
	const steps = extendedChain(
		region,
		occurrences.filter((o) => o !== lead),
		held,
		{ kind: "root", lead }
	)
	return steps.length === occurrences.length && steps.slice(1).every((s) => s.bound.rank === "key")
		? steps
		: undefined
}

/**
 * Whether everything occurrence `o`'s source reads of its region from outside itself is in scope at a step of a chain:
 * each variable it reads one of a class `bound` holds, and each other occurrence's source it reads one of `chained`'s
 * (a correlation to a column of that source, match-region occurrenceNeeds' sources). A chain's every step, its lead
 * among them, is one of which this holds, so each correlated source follows what it reads by construction.
 */
const readsChained = (
	region: NodeOf<"MatchRegion">,
	o: Occurrence,
	bound: ReadonlySet<VarId>,
	chained: ReadonlyArray<Occurrence>
): boolean => {
	const classOf = regionVarClasses(region)
	return outerOf(o.source).every((c) =>
		c.node === region.id
			? region.vars.some((v) => v.name === c.column && bound.has(classOf(v)))
			: region.occurrences.every((q) => q === o || q.source.id !== c.node) ||
				chained.some((q) => q.source.id === c.node)
	)
}

/**
 * How a chain over a region's occurrences starts (`extendedChain`): `bound`, at the classes bound from outside alone
 * (chainSteps); `root`, at `lead`, a root of the region nothing else binds, every row of it read (rootChain).
 */
type ChainStart = { readonly kind: "bound" } | { readonly kind: "root"; readonly lead: Occurrence }

/**
 * The chain over `occurrences`, those its `start` leaves (ChainStart: rootChain's root, read whole, or none for
 * chainSteps), read at the classes `outside` holds
 * bound from the start (chainSteps' columns, rootChain's correlation), each next one the occurrence that leads (Bound,
 * `leads`) among those bound on a declared-key prefix that the rows before it reach (Reach), as far as one is.
 *
 * The rows before a step are a product of what each step read: a step of rank `key` read at no row a fan-out bound
 * (`fixed`: the outside classes and those such a step binds) reads at most one row, a constant of the read; every other
 * step fans out (`joined`, the classes it binds). A step after a fan-out is read once for each row before it, so a
 * fan-out read at the outside values alone, beside an earlier one that no equality relates it to, reads every pair of
 * the two, which a later probe equating them then narrows: qti-pie's Timeback reply read a package's files, then a
 * text's slots beside each file, then each slot's target per pair, (files) × (slots) descents where from the slots each
 * target and each file is a key. So after the first fan-out, a step is a key or reaches the fan-outs placed before it
 * (`reaches`: it binds a class one of them bound, or its correlation reads one of them), and each placed row is then
 * a row of the join of fan-outs the region's equalities connect, one of them per constant: never more than the largest
 * such join's rows. A fan-out that reaches none of them starts the chain again (a new driver) only once no pending
 * occurrence its component holds (`apart`: one the classes outside `fixed` relate to a placed fan-out, directly or
 * through others) is left, a product of rows no equality relates, which the region's own rows are. Where pending
 * occurrences of the placed fan-outs' component are bound but none reaches them, the driver chosen was wrong: the search
 * returns to the last driver it chose and tries the next in `leads` order (qti-pie's slots in no unit: the package's
 * files, a unit's rows, lead, and the slots' targets, which a file's path binds, reach them, so each slot is read once,
 * never beside each file); where every driver leaves one apart, the chain ends before the first driver, and the rest
 * is read as the region's other reads are. No rank decides it: the ranks bound a step's rows, the reach bounds the
 * rows it is read beside.
 */
const extendedChain = (
	region: NodeOf<"MatchRegion">,
	occurrences: ReadonlyArray<Occurrence>,
	outside: ReadonlySet<VarId>,
	start: ChainStart
): ReadonlyArray<ChainStep> => {
	/** The steps the chain starts with: its root's, a fan-out read whole, where it has one. */
	const rooted: ReadonlyArray<ChainStep> =
		start.kind === "bound"
			? []
			: [
					{
						occurrence: start.lead,
						at: [],
						bound: { rank: "whole", length: noPrefix, derived: start.lead.source.kind !== "Base" }
					}
				]
	const classOf = regionVarClasses(region)
	const none: Bound = { rank: "prefix", length: noPrefix, derived: false }
	/** How each occurrence is bound once the classes `bound` holds are bound (`boundOf`). */
	const boundIn = (bound: ReadonlySet<VarId>) => {
		/**
		 * Whether no equality joins `o` to anything the region reads beside it (Rank `cross`): no variable it binds is one
		 * class with a variable another occurrence binds, a column the read restricts or a value the region fixes.
		 */
		const equatesNone = (o: Occurrence): boolean =>
			o.bindings.every(
				(b) =>
					!bound.has(classOf(b.var)) &&
					region.occurrences.every(
						(q) => q === o || q.bindings.every((c) => classOf(c.var) !== classOf(b.var))
					)
			)
		/**
		 * How `o` is bound now (Bound): a stored relation on the longest declared key it holds (boundPrefix), each column of
		 * a code's type a constant, ranked by how much of a key it holds (KeyHold: wholly, `key`) or the unit key its held
		 * fields, bound or constant, determine (ir/unit-bound.ts coversUnit); any other source where its bound columns prove it, a take's partition among them, the columns its
		 * correlations hold at what the steps before it bind (take/partition.ts, readsChained), each evaluation ranking its
		 * input's rows at them alone, on the shortest prefix they bind of the stored relations it reads (keyPrefixLength),
		 * ranked `unit` where they hold every stored relation it reads at one unit's rows (unitBound): a rule's take of three
		 * rows bound at a relation parameter's rows (take-probe's `bound`), which binds none of its columns, was bound by
		 * nothing and its region read as its parts place it, the take LATERAL once a value of each row's parent under a
		 * Memoize, where bound at the parent its partition holds it is a step read at the key set of the parents
		 * (lower/shapes/region keySetOf); a held set whose own values bind a declared key of every stored relation each of
		 * its arms leads with (`leadOf` `key`), ranked `key`, a row of each arm, so it leads a stored relation the values
		 * bind at its unit alone and is read first: edullm's AttemptValueAt, an attempt's values instant, two rules each at
		 * the attempt's key by the call's values, leads the values recorded at its instant, each then a seek of (learner,
		 * instant), where read after them every value of the learner was read at the learner alone; any other source whose
		 * seek or partition holds one of its keys by a column of each of its classes (MetaSpec logicalKeys, ir/keys.ts
		 * heldKey, a fold's grouping columns among them), ranked `key`, at most one row of it at each binding, so it leads a
		 * stored relation a prefix binds, after which it was derived again for each row of the prefix at the same key:
		 * qti-pie's member controls read the nearest stated scope of a member, a fold at the member's place, after the stated
		 * attempts of every scope of its test, and derived it once for each, 350 rows for one session beside a test of 42
		 * members, where read first it is one group and the attempts stated at its scope one seek; and below every such, a
		 * held set (`heldSet`: rows the statement's values restrict, or a closed relation's constant rows) or a row function
		 * of values, which reads no store and is evaluated per row of what it follows. Only a source that reads nothing of
		 * the region the chain has not bound is bound at all (readsChained): it is evaluated per row of the steps that bind
		 * what it reads, never before them.
		 */
		const boundOf = (
			o: Occurrence
		): { readonly at: ReadonlyArray<FieldName>; readonly bound: Bound } => {
			const source = o.source
			const code = (column: FieldName): boolean => {
				const type = columnTypeOf(source, column)
				return type !== undefined && codeTyped(type)
			}
			const held = [
				...o.bindings.flatMap((b) => (bound.has(classOf(b.var)) ? [b.column] : [])),
				...o.constants.flatMap((c) => (heldFixed(region, c.expr) ? [c.column] : []))
			]
			const at = held.filter((c) => !code(c))
			const constants = [
				...held.filter(code),
				...o.constants.flatMap((c) => (heldFixed(region, c.expr) ? [] : [c.column]))
			]
			const constant = new Set(constants)
			const seek = [...new Set([...at, ...constants])]
			if (source.kind === "Base" && seek.length === 0 && equatesNone(o)) {
				return { at: seek, bound: { rank: "cross", length: noPrefix, derived: false } }
			}
			if (source.kind === "Base") {
				const closed = closedUnder(source, new Set(at), constant)
				const key = keyCovered(source, closed)
				const unit = coversUnit(source, closed)
				return {
					at: seek,
					bound: {
						rank: key ? "key" : unit ? "unit" : "prefix",
						length: prefixOf(boundPrefix(source, closed)),
						derived: false
					}
				}
			}
			if (passedIn(source)) {
				return { at: seek, bound: { rank: "held", length: prefixOf(1), derived: false } }
			}
			/**
			 * The columns each evaluation of the source holds at what the steps before it bind: its seek's, and a take's
			 * partition (take/partition.ts), the columns its correlations hold; a prefix's proof reads them but a code's.
			 */
			const partition = source.kind === "Take" ? source.correlation.map((c) => c.column) : []
			const fixed = [...new Set([...at, ...partition.filter((c) => !code(c))])]
			const keyed = new Set([...seek, ...partition])
			if (heldSet(source) && leadOf(source) === "key") {
				return {
					at: seek,
					bound: { rank: "key", length: atLeastOne(keyPrefixLength(source, fixed)), derived: false }
				}
			}
			if (
				source.meta.logicalKeys.some((k) => heldKey(k.choices, (c) => keyed.has(c)) !== undefined)
			) {
				return {
					at: seek,
					bound: {
						rank: "key",
						length: atLeastOne(keyPrefixLength(source, fixed)),
						derived: !heldSet(source)
					}
				}
			}
			const length = keyPrefixLength(source, fixed)
			if (length.kind !== "none") {
				return {
					at: seek,
					bound: {
						rank: unitBound(source, fixed) ? "unit" : "prefix",
						length,
						derived: !heldSet(source)
					}
				}
			}
			return {
				at: seek,
				bound:
					heldSet(source) ||
					(source.kind === "Call" && callArgs(source.function).every((a) => a.kind === "value"))
						? { rank: "prefix", length: startPrefix, derived: false }
						: none
			}
		}
		return boundOf
	}
	/** The classes `o` reads of the region's variables: those it binds and those its correlation reads. */
	const classesOf = (o: Occurrence): ReadonlyArray<VarId> => [
		...o.bindings.map((b) => classOf(b.var)),
		...outerOf(o.source).flatMap((c) =>
			c.node === region.id
				? region.vars.filter((v) => v.name === c.column).map((v) => classOf(v))
				: []
		)
	]
	/** Whether `o`'s correlation reads `q`'s source, a column of a row of `q`. */
	const correlatedTo = (o: Occurrence, q: Occurrence): boolean =>
		outerOf(o.source).some((c) => c.node === q.source.id)
	const all = [...rooted.map((step) => step.occurrence), ...occurrences]
	/**
	 * The chain as the search stands: its steps; the classes bound (`bound`), those that are constants of the read
	 * (`fixed`, the outside classes and every class a step of rank `key` bound at them), and the fan-outs placed
	 * (`fanned`); the occurrences pending, and each one's bound as the chain stands (`bounds`), which a step forgets only
	 * where it bound a class the occurrence binds.
	 */
	interface Search {
		readonly steps: ReadonlyArray<ChainStep>
		readonly bound: ReadonlySet<VarId>
		readonly fixed: ReadonlySet<VarId>
		readonly fanned: ReadonlyArray<Occurrence>
		readonly pending: ReadonlyArray<Occurrence>
		readonly bounds: ReadonlyMap<
			Occurrence,
			{ readonly at: ReadonlyArray<FieldName>; readonly bound: Bound }
		>
	}
	/**
	 * How the search for a chain ended: `whole`, every occurrence placed; `unbound`, the rest bound on no declared-key
	 * prefix; `apart`, a pending occurrence of the placed fan-outs' component bound but reaching none of them, so the
	 * driver chosen last cannot be completed without reading a fan-out beside rows no equality relates it to.
	 */
	type Grown = {
		readonly end: "whole" | "unbound" | "apart"
		readonly steps: ReadonlyArray<ChainStep>
	}
	/** `s` with `next` placed at `b`, a constant of the read where it is a key that reaches no fan-out. */
	const placed = (
		s: Search,
		next: Occurrence,
		b: { readonly at: ReadonlyArray<FieldName>; readonly bound: Bound },
		constant: boolean
	): Search => {
		const added = new Set(classesOf(next).filter((c) => !s.bound.has(c)))
		const bounds = new Map(s.bounds)
		for (const o of s.pending) {
			if (o !== next && classesOf(o).some((c) => added.has(c))) {
				bounds.delete(o)
			}
		}
		bounds.delete(next)
		return {
			steps: [...s.steps, { occurrence: next, at: b.at, bound: b.bound }],
			bound: new Set([...s.bound, ...added]),
			fixed: constant ? new Set([...s.fixed, ...added]) : s.fixed,
			fanned: constant ? s.fanned : [...s.fanned, next],
			pending: s.pending.filter((o) => o !== next),
			bounds
		}
	}
	/** Whether `o` reaches a placed fan-out: it binds a class one bound that is no constant, or reads its rows. */
	const reaches = (s: Search, o: Occurrence): boolean =>
		classesOf(o).some((c) => !s.fixed.has(c) && s.fanned.some((f) => classesOf(f).includes(c))) ||
		s.fanned.some((f) => correlatedTo(o, f) || correlatedTo(f, o))
	/**
	 * Whether `o` is one component with a placed fan-out: related to one through occurrences of the chain, each two
	 * sharing a class no constant holds or one reading the other's rows.
	 */
	const apart = (s: Search, o: Occurrence): boolean => {
		const linked = (p: Occurrence, q: Occurrence): boolean =>
			classesOf(p).some((c) => !s.fixed.has(c) && classesOf(q).includes(c)) ||
			correlatedTo(p, q) ||
			correlatedTo(q, p)
		const seen = new Set<Occurrence>([o])
		const queue = [o]
		for (let p = queue.shift(); p !== undefined; p = queue.shift()) {
			if (s.fanned.includes(p)) {
				return true
			}
			for (const q of all) {
				if (!seen.has(q) && linked(p, q)) {
					seen.add(q)
					queue.push(q)
				}
			}
		}
		return false
	}
	const grow = (at: Search): Grown => {
		if (at.pending.length === 0) {
			return { end: "whole", steps: at.steps }
		}
		const bounds = new Map(at.bounds)
		const boundOf = boundIn(at.bound)
		const chained = at.steps.map((p) => p.occurrence)
		const candidates = at.pending.flatMap((o) => {
			if (!readsChained(region, o, at.bound, chained)) {
				return []
			}
			const b = bounds.getOrInsertComputed(o, boundOf)
			return b.bound.length.kind !== "none" || (b.bound.rank === "cross" && at.steps.length > 0)
				? [{ o, ...b }]
				: []
		})
		const s: Search = { ...at, bounds }
		if (candidates.length === 0) {
			return { end: "unbound", steps: s.steps }
		}
		const ordered = candidates.toSorted((a, b) =>
			leads(a.bound, b.bound) ? -1 : leads(b.bound, a.bound) ? 1 : 0
		)
		const [first] =
			s.fanned.length === 0
				? ordered
				: ordered.filter((c) => c.bound.rank === "key" || reaches(s, c.o))
		if (first !== undefined && (s.fanned.length > 0 || first.bound.rank === "key")) {
			return grow(placed(s, first.o, first, first.bound.rank === "key" && !reaches(s, first.o)))
		}
		if (s.fanned.length > 0 && s.pending.some((o) => apart(s, o))) {
			return { end: "apart", steps: s.steps }
		}
		for (const driver of ordered) {
			const grown = grow(placed(s, driver.o, driver, false))
			if (grown.end !== "apart") {
				return grown
			}
		}
		return { end: "apart", steps: s.steps }
	}
	const bound = new Set([...outside, ...rooted.flatMap((step) => classesOf(step.occurrence))])
	return grow({
		steps: rooted,
		bound,
		fixed: outside,
		fanned: rooted.map((step) => step.occurrence),
		pending: occurrences,
		bounds: new Map()
	}).steps
}

/**
 * A stored relation the rows before a read hold whole at `at` (`prefixOver`): at each value of those columns, every
 * row the relation holds there, read at exactly a proper prefix of one of its declared keys, at no constant, its other
 * columns bound by nothing else the rows before the read read.
 */
interface WholeAt {
	readonly base: NodeOf<"Base">
	readonly at: ReadonlyArray<FieldName>
}

/** Whether `columns` are a proper prefix of one of `base`'s declared keys, whatever their order. */
const properKeyPrefix = (base: NodeOf<"Base">, columns: ReadonlyArray<FieldName>): boolean =>
	columns.length > 0 &&
	[base.primaryKey, ...base.keys].some(
		(k) => columns.length < k.length && k.slice(0, columns.length).every((f) => columns.includes(f))
	)

/**
 * The columns a stored relation `read` is read at once for each of their values, a range of its declared key, where
 * read at each row of what comes before it it would descend its key once for each (the one decision, read by a
 * region's chain, `chainPrefix`, and by an attachment's child read per parent key, `attachmentPrefix`): the rows
 * before it hold a stored relation whole at a proper prefix of its key (WholeAt); `read` is bound, at each of its
 * `bound` columns, at a column of that relation (`held`), those at its prefix a prefix of one of `read`'s own declared
 * keys and the rest past it. Its rows at the prefix are then the rows every key before it reads and no other key's, one
 * descent and the range's leaf pages for each value of the prefix, the rest joined in memory; undefined for any other
 * read, read per row. metis's sitting read its 34 served items' 1,462 nodes, the node relation at its key set over
 * (package, path), and then each node's attributes, element types and namespaces at the node's key, 1,462 descents
 * each, 7.9k of its 12.7k pages, where once a document reads 34.
 */
const prefixOver = (
	read: NodeOf<"Base">,
	bound: ReadonlyArray<{ readonly column: FieldName; readonly held: FieldName | undefined }>,
	whole: WholeAt
): ReadonlyArray<FieldName> | undefined => {
	const at = bound.flatMap((b) =>
		b.held !== undefined && whole.at.includes(b.held) ? [b.column] : []
	)
	return properKeyPrefix(whole.base, whole.at) &&
		at.length === whole.at.length &&
		properKeyPrefix(read, at) &&
		at.length < bound.length &&
		bound.every((b) => b.held !== undefined)
		? at
		: undefined
}

/**
 * Whether `base`'s occurrence `o` in `region` is held whole past `at`: at no constant, and each class it binds at a
 * column past `at` bound by no other occurrence of the region but `reader`, so nothing else the region reads keeps fewer
 * of its rows at the prefix than it holds.
 */
const wholePast = (
	region: NodeOf<"MatchRegion">,
	o: Occurrence,
	at: ReadonlyArray<FieldName>,
	reader: Occurrence | undefined
): boolean => {
	const classOf = regionVarClasses(region)
	const past = new Set(o.bindings.flatMap((b) => (at.includes(b.column) ? [] : [classOf(b.var)])))
	return (
		o.constants.length === 0 &&
		region.occurrences.every(
			(q) => q === o || q === reader || q.bindings.every((b) => !past.has(classOf(b.var)))
		)
	)
}

/**
 * The columns a stored step of a region's chain is read at once for each of their values (`prefixOver`, lower/shapes/
 * region chainedSelect `keyset` at a prefix): the step right before it reads a stored relation held whole at the
 * columns the steps before bind of it, or at the key set its statement computes it at (`computedAt`), and the step's
 * columns are bound at that relation's columns, each by its variable's class.
 */
export const chainPrefix = (
	region: NodeOf<"MatchRegion">,
	before: ReadonlyArray<ChainStep>,
	step: ChainStep,
	computedAt: (node: RelNode) => ReadonlyArray<FieldName> | undefined
): ReadonlyArray<FieldName> | undefined => {
	const source = step.occurrence.source
	const previous = before.at(-1)
	const base = previous?.occurrence.source
	if (source.kind !== "Base" || previous === undefined || base?.kind !== "Base") {
		return undefined
	}
	const at = previous.at.length > 0 ? previous.at : (computedAt(base) ?? [])
	if (!wholePast(region, previous.occurrence, at, step.occurrence)) {
		return undefined
	}
	const classOf = regionVarClasses(region)
	return prefixOver(
		source,
		step.occurrence.bindings.flatMap((b) =>
			step.at.includes(b.column)
				? [
						{
							column: b.column,
							held: previous.occurrence.bindings.find((q) => classOf(q.var) === classOf(b.var))
								?.column
						}
					]
				: []
		),
		{ base, at }
	)
}

/**
 * A node's rows as a region's projected: the region, and each column of the node by the region's variable it reads;
 * undefined for any other node.
 */
const projectedRegion = (
	node: RelNode
):
	| {
			readonly region: NodeOf<"MatchRegion">
			readonly varOf: (column: FieldName) => FieldName | undefined
	  }
	| undefined => {
	if (node.kind === "MatchRegion") {
		return { region: node, varOf: (c) => c }
	}
	if (node.kind !== "ProjectSet" || node.input.kind !== "MatchRegion") {
		return undefined
	}
	const input = node.input
	return {
		region: input,
		varOf: (c) => {
			const e = node.out.find((o) => o.name === c)?.expr
			return e?.kind === "column" && e.column.node === input.id ? e.column.name : undefined
		}
	}
}

/**
 * How a node's rows hold a stored relation whole (`prefixOver`): the relation; each column of the node by the column of
 * the relation it is; and the columns of the relation at whose every value the node holds every row the relation holds
 * there, `every` where it holds them all. A stored relation read as it stands, or a region that reads one occurrence of
 * it as it stands, holds it all; a projection, an attachment (its parent's rows) and the rows a semi-join keeps of its
 * left side carry what their input holds, the semi-join at the left columns its condition reads
 * (logical/join-condition.ts conditionColumns), whose every value it keeps whole or drops; a node its statement
 * computes at a key set (`computedAt`) holds what it holds at that set's columns. undefined for any other node.
 */
const heldWhole = (
	node: RelNode,
	computedAt: (node: RelNode) => ReadonlyArray<FieldName> | undefined
):
	| {
			readonly base: NodeOf<"Base">
			readonly columnOf: (column: FieldName) => FieldName | undefined
			readonly at: ReadonlyArray<FieldName> | "every"
	  }
	| undefined => {
	const inner = ((): ReturnType<typeof heldWhole> => {
		switch (node.kind) {
			case "Base":
				return { base: node, columnOf: (c) => c, at: "every" }
			case "MatchRegion": {
				const one = renamedSource(node)
				const source = one?.occurrence.source
				return one === undefined || source?.kind !== "Base"
					? undefined
					: {
							base: source,
							columnOf: (c) => one.occurrence.bindings.find((b) => b.var.name === c)?.column,
							at: "every"
						}
			}
			case "ProjectSet": {
				const below = heldWhole(node.input, computedAt)
				return below === undefined
					? undefined
					: {
							...below,
							columnOf: (c) => {
								const e = node.out.find((o) => o.name === c)?.expr
								return e?.kind === "column" && e.column.node === node.input.id
									? below.columnOf(e.column.name)
									: undefined
							}
						}
			}
			case "Attach":
				return heldWhole(node.parent, computedAt)
			case "SemiJoin": {
				const below = heldWhole(node.left, computedAt)
				const tested = conditionColumns(node.on, node.left.id).map((c) => below?.columnOf(c))
				if (below === undefined || !tested.every((c) => c !== undefined)) {
					return undefined
				}
				const at = below.at
				return at === "every"
					? { ...below, at: tested }
					: tested.every((c) => at.includes(c))
						? below
						: undefined
			}
			case "AntiJoin":
			case "MarkJoin":
			case "ApproximateNearest":
			case "Call":
			case "Closed":
			case "Context":
			case "Delta":
			case "Difference":
			case "Filter":
			case "Forbid":
			case "Group":
			case "InputSet":
			case "Intersect":
			case "OrderedResult":
			case "OrderedSetAggregate":
			case "Produce":
			case "Recursive":
			case "SelfRef":
			case "Step":
			case "Take":
			case "Union":
			case "Window":
				return undefined
		}
	})()
	const keyed = computedAt(node)
	if (inner === undefined || keyed === undefined || keyed.length === 0 || inner.at !== "every") {
		return inner
	}
	const at = keyed.map((c) => inner.columnOf(c))
	return at.every((c) => c !== undefined) ? { ...inner, at } : inner
}

/**
 * The correlation pairs an attachment reads its child at once for each of their values (`prefixOver`, lower/shapes/
 * attach pipelinedAttachment `perKey` at a prefix), the rest joined to its parent keys: a child read per parent key
 * (attachmentRead `perKey`) that reads no outer row, its rows a region's of one stored relation; and a parent that
 * holds a stored relation whole at a proper prefix of its key (`heldWhole`), each correlated column one of that
 * relation's: metis's sitting's served items' nodes, the nodes of the documents a semi-join keeps by the served
 * (package, path), each node's attributes attached by (package, path, start).
 */
export const attachmentPrefix = (
	attach: NodeOf<"Attach">,
	computedAt: (node: RelNode) => ReadonlyArray<FieldName> | undefined
): ReadonlyArray<NodeOf<"Attach">["correlation"][number]> | undefined => {
	const child = projectedRegion(attachedRows(attach.child))
	const [only, ...others] = child?.region.occurrences ?? []
	const parent = heldWhole(attach.parent, computedAt)
	if (
		child === undefined ||
		parent === undefined ||
		parent.at === "every" ||
		only === undefined ||
		others.length > 0 ||
		only.source.kind !== "Base" ||
		outerOf(attach.child).length > 0 ||
		attachmentRead(attach).kind !== "perKey"
	) {
		return undefined
	}
	const read = only.source
	const bound = attach.correlation.flatMap((c) => {
		const column = only.bindings.find((b) => b.var.name === child.varOf(c.child))?.column
		return column === undefined ? [] : [{ pair: c, column, held: parent.columnOf(c.parent) }]
	})
	const prefix =
		bound.length === attach.correlation.length
			? prefixOver(read, bound, { base: parent.base, at: parent.at })
			: undefined
	return prefix === undefined
		? undefined
		: bound.flatMap((b) => (prefix.includes(b.column) ? [b.pair] : []))
}

/**
 * Whether a chain may start at `node` with nothing bound, below every stored relation a value binds on a declared-key
 * prefix (PrefixLength `start`): a held set, whose rows the statement's own values restrict (restrictedByValues: a
 * delta, the call's input or context, and every node over them at their keys, a carried share's, a statement CTE's or
 * an evaluation's rows among them), a closed relation's rows, a constant of the statement, or a recursion's feedback,
 * the working table of the states its last step found, which PostgreSQL holds and each step reads whole. Each is read
 * whole, none of the store's rows beyond what its own rows pick, so each later step is read per row of it at the values
 * it binds: a recursion's step reads each stored relation it joins to the feedback by a fenced seek per state, never
 * joined to the working table by PostgreSQL's estimate of it, which hashed the relation whole at every iteration (r37: a
 * page of two chains of one edge each read every one of 2,088 edges). None is "one row" (`key`), a held set holding as
 * many rows as the call, so a stored relation a parameter binds on a declared key leads it.
 */
export const heldSet = (node: RelNode): boolean =>
	node.kind === "Closed" || node.kind === "SelfRef" || restrictedByValues(node)

/**
 * Whether fixing each of `columns` of `node` binds every stored relation its rows read on a non-empty prefix of one of
 * its declared keys, by the columns or by a relation bound before it (keyedRegionChain): each read at the values a
 * seek of that prefix, its rows the key's own, never another key's, whatever PostgreSQL estimates, so the node at one
 * key reads rows of that key alone, however many keys the store holds. Through the rows a node keeps of its input,
 * a step's, projections of columns, every arm of a union, a fold's grouping columns (a fold over a keyed relation, its
 * groups that key's), a take's partition (its ranks at a key its input's rows at that key, take/partition.ts) and a
 * region's chain; a set the statement holds (a delta, the call's input or context, a closed
 * relation's rows) is read whole, none of the store's. The proof a per-key read stands on (cte-policy attachmentRead
 * `perKey`), the declared facts alone, never a reading of selectivity: a prefix of constants alone, or a value no key
 * leads with, reads every key's rows (read-once's terms, each read by its purpose's value, every package's).
 */
const keyPrefixBound = (node: RelNode, columns: ReadonlyArray<FieldName>): boolean =>
	keyPrefixLength(node, columns).kind !== "none"

/**
 * The declared-key prefix a read of `node` at `columns` reads every stored relation of its rows at (keyPrefixBound):
 * the shortest of the prefixes those columns bind of the stored relations it reads, each a stored relation's own
 * measure (boundPrefix), through the rows a node keeps of its input as keyPrefixBound walks them, a region's the
 * shortest of its chain's steps' (a cross step, which reads its relation whole for each row before it and binds no
 * prefix, is none of the shortest), a union's of its arms', a semi- or anti-join's the shorter of its left's and its
 * right's at the right columns its condition's equalities pair (logical/join-condition.ts pairsOf), a theta conjunct
 * binding none; a fold's at the columns of its keys, its groups its input's rows at them, a bound aggregate beside them
 * filtering those groups alone; a take's at the columns of its partition, its rows at a key of it its input's rows at
 * that key, ranked (take/partition.ts); a set the statement holds, and a projection's key every column of which it
 * holds at a value, read from no store, every column held; 0 where some relation is bound on none. A chain compares a
 * derived step with a stored one by it (`leads`), never by how many columns either binds.
 */
const keyPrefixLength = (node: RelNode, columns: ReadonlyArray<FieldName>): PrefixLength => {
	if (columns.length === 0) {
		return noPrefix
	}
	const known = keyPrefixLengths.getOrInsertComputed(node, () => new Map())
	const at = JSON.stringify(columns.toSorted(compareStrings))
	return known.getOrInsertComputed(at, () => keyPrefixLengthOf(node, columns))
}

/**
 * Each node's prefix lengths (`keyPrefixLength`), by the columns read, for as long as the node lives: a length is the
 * node's own, whatever order the columns are named in (only their set and their count enter it), and a region's chain
 * asks it of each source it may read next, a region source's through that region's own chain, so a region nested k
 * deep was chained again at each read of it at every level above it, where each (node, columns) is now chained once
 * (metis's ForwardBranchRule, regions nested in regions: its chains 490 ms of CPU, 25 ms after).
 */
const keyPrefixLengths = new WeakMap<RelNode, Map<string, PrefixLength>>()

const keyPrefixLengthOf = (node: RelNode, columns: ReadonlyArray<FieldName>): PrefixLength => {
	switch (node.kind) {
		case "InputSet":
		case "Delta":
		case "Context":
		case "Closed":
			return prefixOf(columns.length)
		case "Base":
			return prefixOf(boundPrefix(node, closedUnder(node, new Set(columns), new Set())))
		case "Union": {
			const [first, ...rest] = unionArms(node.groups)
			return rest.reduce(
				(low, arm) => shorter(low, keyPrefixLength(arm, columns)),
				keyPrefixLength(first, columns)
			)
		}
		case "ProjectSet": {
			/**
			 * A column the projection holds at a value that reads no relation (a parameter the constant-column pass reads in
			 * its place, or a literal) is one value at every key: the key's other columns prove the read, and a key every
			 * column of which is so held is one, read once, the statement's own.
			 */
			const read: Array<FieldName> = []
			for (const c of columns) {
				const e = node.out.find((o) => o.name === c)?.expr
				if (e?.kind === "column" && e.column.node === node.input.id) {
					read.push(e.column.name)
				} else if (e === undefined || e.deps.nodes.length > 0) {
					return noPrefix
				}
			}
			return read.length === 0 ? prefixOf(columns.length) : keyPrefixLength(node.input, read)
		}
		case "Group":
			return keyPrefixLength(
				node.input,
				columns.filter((c) => node.keys.includes(c))
			)
		case "Step":
		case "Filter":
			return keyPrefixLength(node.input, columns)
		case "Take":
			return keyPrefixLength(
				node.input,
				columns.filter((c) => inPartition(node, c))
			)
		case "SemiJoin":
		case "AntiJoin":
		case "MarkJoin":
			return shorter(
				keyPrefixLength(node.left, columns),
				keyPrefixLength(
					node.right,
					pairsOf(node.on, node.left.id, node.right.id).map((p) => p.right)
				)
			)
		case "MatchRegion": {
			const chain = keyedRegionChain(node, node.occurrences, columns)
			const [first, ...rest] = chain?.filter((step) => step.bound.rank !== "cross") ?? []
			return first === undefined
				? noPrefix
				: rest.reduce((low, step) => shorter(low, step.bound.length), first.bound.length)
		}
		case "Attach":
			return keyPrefixLength(node.parent, columns)
		case "ApproximateNearest":
		case "Call":
		case "Difference":
		case "Forbid":
		case "Intersect":
		case "OrderedResult":
		case "OrderedSetAggregate":
		case "Produce":
		case "Recursive":
		case "SelfRef":
		case "Window":
			return noPrefix
	}
}

/**
 * Whether a read of a stored relation (ir/unit-bound.ts HeldRead) can be stated only at each value of its `bound`
 * fields: they hold one of its declared keys wholly (keyCovered) beside its `constant` fields, which alone hold none,
 * and one of its `fixed` fields, held equal to a value or to another match's field apart from the bound ones, is a text
 * of no byte bound and no digest (`undigested`). Read at every value of the bound fields at once, it looks that text up
 * beside no key, which no B-tree entry holds and the index engine refuses (physical/indexes/engine.ts
 * refusedUndigested, docs/limits.md "Keys and indexes"); at each, it seeks the key's one row and rechecks the text
 * there. A read whose texts are bounded or sought by their digests is stated at every value at once all the same.
 */
const keyHeldAt = ({ base, bound, constant, fixed }: HeldRead): boolean =>
	keyCovered(base, closedUnder(base, bound, constant)) &&
	!keyCovered(base, closedUnder(base, new Set(), constant)) &&
	base.heading.some((c) => fixed.has(c.name) && undigested(base, c))

/**
 * Whether a field of a stored relation is a text of no byte bound (textBoundsOf) of which the relation holds no SHA-256
 * (rel.ts StoredBase digests, its relation's one answer, ir/law.ts textDigestsOf), the digest every read that binds the
 * text by equality binds beside it (sql/bind.ts owedEqualities) and an index seeks by. A stored derived relation's digests,
 * which it carries by lineage (ir/digest-lineage.ts), are none of its node's, so its texts are all undigested here.
 */
const undigested = (base: NodeOf<"Base">, field: HeadingColumn): boolean =>
	textOf(field.type) !== undefined &&
	textBoundsOf(field.type) === undefined &&
	!(base.relationKind === "relation" && base.digests.some((d) => d.text === field.name))

/**
 * Whether `node` can be stated only at each value of `columns` because some stored relation its rows read can
 * (`keyHeldAt`), through its kind's passage (ir/unit-bound.ts passageOf), as unitBound holds a key at its unit: a stored
 * relation it reads itself, at the fields the columns fix, or some input it reads them through, some arm of a union's.
 * A read of `node` at one value of them seeks that relation's row by its key and rechecks the text on it, where a read
 * of every value at once is refused.
 */
const keyHeld = (node: RelNode, columns: ReadonlyArray<FieldName>): boolean => {
	const { held, through } = passageOf(node, columns)
	return held.some(keyHeldAt) || through.some((t) => keyHeld(t.node, t.columns))
}

/** Each node's restriction by the statement's own values (restrictedByValues), for as long as the node lives. */
const restrictions = new WeakMap<RelNode, boolean>()

/** The nodes a node reads from outside itself (analysis/physical/rules.ts outerOf), by label. */
const outsideOf = (node: RelNode): ReadonlySet<NodeId> => new Set(outerOf(node).map((c) => c.node))

/**
 * Whether an expression is a value fixed where its region is evaluated: it reads a parameter or a column of an outer
 * row the region reads from outside itself (`outside`), and no other node, one value for each evaluation as a parameter
 * is one for the statement. A literal alone is none.
 */
const fixedValue = (e: ScalarExpr, outside: ReadonlySet<NodeId>): boolean =>
	(e.deps.params.length > 0 || e.deps.nodes.length > 0) && e.deps.nodes.every((n) => outside.has(n))

/**
 * Whether `node`'s rows are restricted where `reader` evaluates it (restrictedByValues): by the statement's values, or
 * by the values of an outer row `reader` reads from outside itself too, fixed for each evaluation of it. A source a row
 * inside `reader` correlates, a region's sibling read laterally or an existence test's own left row, is restricted only
 * once that row is, which no evaluation of `reader` fixes beforehand.
 */
const restrictedWithin = (node: RelNode, reader: RelNode): boolean => {
	if (!restrictedByValues(node)) {
		return false
	}
	const outside = outsideOf(reader)
	return outerOf(node).every((c) => outside.has(c.node))
}

/**
 * Whether a region's rows are restricted by the values fixed where it is evaluated (restrictedByValues): every
 * occurrence is reached from one whose rows those values restrict, an occurrence of a stored relation a parameter or an
 * outer row's column fixes a column of (`fixedValue`), a column of no code's type (`codeTyped`: a code's value, whatever
 * its source, is every unit's), through the variables the reached ones bind, each occurrence it
 * reaches restricted by them, a stored relation's range at the bound columns or a source fixing them restricts at every
 * relation (restrictedByKeys); and a source restricted once the row it reads of an outer node is, each such node outside
 * the region (restrictedWithin) or a variable or an occurrence of the region already reached, a step a navigation reads
 * by the variables the steps before it bound (analysis/theory/navigate.ts), restricted for each of their rows as a
 * parameter restricts it for the statement. `also` are equalities between the region's variables a filter over it
 * states (`filterEqualities`), which restrict it as its own do. A correlated region is evaluated once per outer row,
 * which fixes the values its correlation reads as a parameter fixes them for the statement: edullm's decideStage
 * read-back evaluated attempt_marks_of per sitting, and the latest attempt of each session of the sitting's stage,
 * restricted by the sitting, was read per key by each of 162 rows arguments where it is one fold per sitting. A literal
 * fixes no such range: the kind codes a content read compares are no restriction of its rows to the statement's. metis's
 * hold gate read its due assignments, the call's user's beside the derived view Open, its step reading each assignment
 * again at the key the first read bound and the view's row equated to it by a filter: restricted by neither, the due
 * rows seeded no key set, and the union of each assignment's read-aloud stamps beside them was read whole, 97,379
 * assignments in each of its three arms per call.
 */
const regionRestrictedByValues = (
	region: NodeOf<"MatchRegion">,
	also: ReadonlyArray<{ readonly a: VarDecl; readonly b: VarDecl }>
): boolean => {
	const outside = outsideOf(region)
	const reached = new Set<VarDecl>(
		region.correlated.flatMap((c) =>
			fixedValue(c.expr, outside) && !codeTyped(c.var.type) ? [c.var] : []
		)
	)
	const pending = new Set(region.occurrences)
	const reach = (o: Occurrence): void => {
		pending.delete(o)
		for (const b of o.bindings) {
			reached.add(b.var)
		}
	}
	/** Whether `o` reads an outer row's column `c` the region already fixes: outside it, or reached within it. */
	const fixedFor = (
		o: Occurrence,
		c: { readonly node: NodeId; readonly column: FieldName }
	): boolean =>
		outside.has(c.node) ||
		(c.node === region.id && region.vars.some((v) => v.name === c.column && reached.has(v))) ||
		region.occurrences.some((q) => q !== o && !pending.has(q) && q.source.id === c.node)
	/**
	 * The columns `o` holds at values the region's evaluation fixes: each it binds to a reached variable, and each a
	 * constant holds at an expression of a parameter or of columns `fixedFor` judges fixed, none a literal alone and none
	 * of a code's type, whose value is every unit's.
	 */
	const heldColumns = (o: Occurrence): ReadonlyArray<FieldName> => [
		...o.bindings.flatMap((b) => (reached.has(b.var) ? [b.column] : [])),
		...o.constants.flatMap((c) => {
			const type = columnTypeOf(o.source, c.column)
			return type !== undefined &&
				!codeTyped(type) &&
				(c.expr.deps.params.length > 0 || c.expr.deps.nodes.length > 0) &&
				exprClosure([c.expr]).every(
					(e) => e.kind !== "column" || fixedFor(o, { node: e.column.node, column: e.column.name })
				)
				? [c.column]
				: []
		})
	]
	const equalities = [...region.equalities, ...also]
	for (let grew = true; grew;) {
		grew = false
		for (const e of equalities) {
			if (reached.has(e.a) === reached.has(e.b)) {
				continue
			}
			reached.add(e.a)
			reached.add(e.b)
			grew = true
		}
		for (const o of pending) {
			const held = heldColumns(o)
			if (
				(isNonEmpty(held) && (o.source.kind === "Base" || restrictedByKeys(o.source, held))) ||
				(o.source.kind !== "Base" &&
					restrictedByValues(o.source) &&
					outerOf(o.source).every((c) => fixedFor(o, c)))
			) {
				reach(o)
				grew = true
			}
		}
	}
	return pending.size === 0
}

/**
 * The equalities a filter over a region states between two of its columns, each a variable of the region: the region
 * at them (regionRestrictedByValues `also`), as a navigation's step equates the row of a view it reads to the values
 * its reader passes in.
 */
const filterEqualities = (
	filter: NodeOf<"Filter">,
	region: NodeOf<"MatchRegion">
): ReadonlyArray<{ readonly a: VarDecl; readonly b: VarDecl }> =>
	conjuncts(filter.pred).flatMap((e) => {
		const operands = equalityOperands(e)
		if (operands === undefined) {
			return []
		}
		const [x, y] = operands
		const a = x.kind === "column" && x.column.node === region.id ? x.column.name : undefined
		const b = y.kind === "column" && y.column.node === region.id ? y.column.name : undefined
		const va = region.vars.find((v) => v.name === a)
		const vb = region.vars.find((v) => v.name === b)
		return va !== undefined && vb !== undefined ? [{ a: va, b: vb }] : []
	})

/**
 * Whether the rows of `node` are restricted by the statement's own values, so the statement derives only what they
 * pick wherever it derives them: a set a call or a write passes in (an input set, a delta, the session's context); a
 * region every occurrence of which those values reach (regionRestrictedByValues); a semi-join its right side drives
 * (semiJoinDriven), its left side read at the right side's keys alone, the users the session's claims name read from
 * their sign-in's key; and a node over such rows, its input's, a union's every arm's, a call's every rows argument's. A stored relation or a constant one read whole, and
 * a recursion, restrict nothing. A join so restricted is computed once where the statement shares it (rule 5d, and
 * lower/shapes/share/statements.ts sharedOnce): what inlining a join bought, each read's restriction pushed into it so
 * no read derives it whole, its own values already give it, so the one CTE holds the rows its reads restrict and no
 * more, where a join no value restricts stays inline at each read (rules 4 and 6), never derived whole.
 */
export const restrictedByValues = (node: RelNode): boolean => {
	const known = restrictions.get(node)
	if (known !== undefined) {
		return known
	}
	const restricted = ((): boolean => {
		switch (node.kind) {
			case "InputSet":
			case "Delta":
			case "Context":
				return true
			case "Base":
			case "Closed":
			case "Recursive":
			case "SelfRef":
				return false
			case "MatchRegion":
				return regionRestrictedByValues(node, [])
			case "Union":
				return unionArms(node.groups).every(restrictedByValues)
			case "Intersect":
				return restrictedByValues(node.left) || restrictedByValues(node.right)
			case "Call":
				return callArgs(node.function).every(
					(a) => a.kind === "value" || restrictedByValues(a.rows)
				)
			case "Attach":
				return restrictedByValues(node.parent)
			case "Forbid":
				return restrictedByValues(node.violation)
			case "SemiJoin":
				return restrictedByValues(node.left) || semiJoinDriven(node) !== undefined
			case "AntiJoin":
			case "MarkJoin":
			case "Difference":
				return restrictedByValues(node.left)
			case "Filter":
				return (
					restrictedByValues(node.input) ||
					valueEqualities(node).length > 0 ||
					(node.input.kind === "MatchRegion" &&
						regionRestrictedByValues(node.input, filterEqualities(node, node.input)))
				)
			case "ProjectSet":
			case "Take":
			case "Group":
			case "Produce":
			case "OrderedResult":
			case "Window":
			case "OrderedSetAggregate":
			case "Step":
				return restrictedByValues(node.input)
			case "ApproximateNearest":
				return restrictedByValues(node.source)
		}
	})()
	restrictions.set(node, restricted)
	return restricted
}

/**
 * A region that reads one occurrence as it stands, its rows the source's rows renamed: no equality, no correlation, no
 * constant, each variable bound once; undefined for any other region.
 */
export const renamedSource = (
	region: NodeOf<"MatchRegion">
): { readonly occurrence: Occurrence } | undefined => {
	const [occurrence, ...others] = region.occurrences
	return occurrence !== undefined &&
		others.length === 0 &&
		region.equalities.length === 0 &&
		region.correlated.length === 0 &&
		occurrence.constants.length === 0 &&
		new Set(occurrence.bindings.map((b) => b.var.id)).size === occurrence.bindings.length
		? { occurrence }
		: undefined
}

/** The rows an attachment's child delivers: the child, through every attachment of its own to the rows it attaches to. */
const attachedRows = (child: RelNode): RelNode => {
	const input = deliveredInput(child)
	return input === undefined ? child : attachedRows(input)
}

/**
 * How a pipelined attachment's part reads its child's rows (lower/shapes/attach pipelinedAttachment), so that no form
 * derives them again for each parent row:
 *
 * - `perKey`: a declared-key prefix binds every relation the child reads at the correlated columns (keyPrefixBound):
 *   once per parent key, the key's values fixed inside a LATERAL derived table PostgreSQL never pulls up and carried
 *   into every node under the child that reads them (lower/shapes/share/keys.ts restrictionWalk), a fold's below its
 *   aggregate, a union's in each arm, a region's chain led by its longest bound prefix: edullm's `files`, ReferencePath ⋈ Media ∪ CandidatePath ⋈ Media, read
 *   once for the statement, read every reference and media file stored for each item read. A take is read so where its
 *   partition, the attachment's correlated columns, binds its input (take/partition.ts): its input at the key, ranked
 *   there, below its bound, where read beside its parents it was ranked over every key's rows (metis's results page,
 *   each session's latest credit ranked over the credit of every attempt of the database). So is a child that can be
 *   stated only at each key (`keyHeld`): its correlated columns hold wholly a declared key of some stored relation it
 *   reads, which it binds by equality at a text of no byte bound and no declared digest, so a read of every key at once
 *   looks the text up by no index (docs/limits.md "Keys and indexes"), where at each key it
 *   seeks the relation's one row and rechecks the text there. A child matching Rel0x0 at its key `Bool` from its
 *   parent and at a prose `field2`, then Rel0x0 again at a field the first binds, no key prefix, was derived whole and
 *   refused for a lookup of `field2` alone (fz14's public read, 2026-12-08). A child whose texts are bounded or sought by
 *   their digests is derived whole however its correlation holds a key: one pass and a hash, where each key's seek
 *   descends the key's index again (qti-pie's ledger sessionsOf, a child's item-session controls read at each of its
 *   1,000 sessions' keys, 12,870 buffers where derived whole they read 8,033).
 * - `whole`: no declared-key prefix binds the correlated columns (keyPrefixBound), nor can the child be stated only at
 *   each key, so a read at one key would read other keys' rows: the child derived once, whole, and joined
 *   to the parent keys at its correlation, a set join its binding hashes (lower/shapes/attach pipelinedAttachment), its
 *   rows (WholeChild `rows`); or, for a total fold (ir/rel.ts FoldOver `total`, WholeChild `total`), every group the
 *   fold's input holds, derived once and joined to the parent keys, each parent with none given the fold's identities
 *   (wholeTotal). A child that reads its parent row's values itself is read per key, whatever binds it: no derivation
 *   of it holds for every parent at once; a total fold's keys, its group's values at each parent, are no such read.
 * - `take`: a take no declared-key prefix binds at its partition, read as its probe per parent (R20,
 *   lower/shapes/take takeShape), beside.
 */
export type AttachmentRead =
	| { readonly kind: "perKey" }
	| { readonly kind: "whole"; readonly child: WholeChild }
	| { readonly kind: "take" }

/**
 * What a child read whole derives (AttachmentRead `whole`): its rows, each paired with its parents at the correlation;
 * or a total fold's groups (`fold`), each parent with no group given the fold's identities.
 */
export type WholeChild =
	| { readonly kind: "rows" }
	| {
			readonly kind: "total"
			readonly fold: NodeOf<"Group">
			/** Each key column of the fold with the parent column whose value it holds at each parent. */
			readonly keys: NonEmptyReadonlyArray<{
				readonly column: FieldName
				readonly parent: FieldName
			}>
	  }

/**
 * The total fold an attachment's child is (ir/rel.ts FoldOver `total`), where its input reads no value outside itself
 * (outerOf), its keys' own expressions the fold's only reads of the parent, and the attachment correlates each key's
 * column to the parent column its value is, once, and no other column: its groups, derived at once in a scope of their
 * own (lower/shapes/attach filledGroups, under emptyEnv), are its value at every parent, a parent with no group given
 * its identities (WholeChild `total`). Undefined for any other child: a union of total folds, whose arms' values at a
 * parent are one row each, and a fold whose input reads a parent value (a region's slot correlated to the parent, a
 * filter comparing a child column to it), which no derivation holds for every parent at once.
 */
const wholeTotal = (
	attach: NodeOf<"Attach">
): Extract<WholeChild, { readonly kind: "total" }> | undefined => {
	const fold = attach.child
	if (fold.kind !== "Group" || fold.over.kind !== "total") {
		return undefined
	}
	const keys = fold.over.keys.flatMap(({ column, expr }) => {
		if (expr.kind !== "column") {
			return []
		}
		const at = expr.column
		return attach.correlation.some((c) => c.child === column && c.parent === at.name)
			? [{ column, parent: at.name }]
			: []
	})
	return isNonEmpty(keys) &&
		keys.length === fold.over.keys.length &&
		attach.correlation.length === keys.length &&
		outerOf(fold.input).length === 0
		? { kind: "total", fold, keys }
		: undefined
}

export const attachmentRead = (attach: NodeOf<"Attach">): AttachmentRead => {
	const rows = attachedRows(attach.child)
	const correlated = attach.correlation.map((c) => c.child)
	const keyed = keyPrefixBound(rows, correlated)
	if (rows.kind === "Take" && !keyed) {
		return { kind: "take" }
	}
	if (keyed || keyHeld(rows, correlated)) {
		return { kind: "perKey" }
	}
	const total = wholeTotal(attach)
	return total !== undefined
		? { kind: "whole", child: total }
		: outerOf(attach.child).length > 0
			? { kind: "perKey" }
			: { kind: "whole", child: { kind: "rows" } }
}

/**
 * A source a region reads once per row of the outer row it is evaluated for, at the values its correlation fixes
 * there (a row site, as an attachment's child per parent key is): each column of the source an occurrence's constant
 * holds at an outer row's column, or bound to a variable the region correlates to one, with that column's expression.
 * Lowered where the region reads it, at
 * those values, carried into the nodes under it that read them (lower/shapes/share/keys.ts restrictionWalk), never the
 * statement's CTE keyed at every outer row's values: a call's rows argument bound at its region's row (edullm's
 * credit of each attempt, its values in force) and a correlated read of a fold (reviewOf's LatestAttempt at the
 * sitting's child and stage). Admitted by the per-key proof alone (keyPrefixBound): the columns bind every stored
 * relation the source reads on a declared-key prefix, so each row's read seeks that row's rows; a stored relation the
 * region reads itself is no site, its own conditions seeking it, and neither is a source the values fixed where the
 * region is evaluated restrict already (restrictedWithin): its rows are those values' for each evaluation, computed
 * once where its statement or the enclosing row's query shares it (rule 5d, cte-policy rule 3), so a site restricting
 * it again at them only spells it anew at each read: a judge's containment over a union read at the unit's channels the
 * enclosing row carries, inside a negation and beside it, spelled the union at both reads, 15 reads of Node past its 9.
 */
export interface CorrelatedSite {
	readonly source: RelNode
	readonly restriction: NonEmptyReadonlyArray<{
		readonly column: FieldName
		readonly expr: ScalarExpr
	}>
}

/**
 * Whether two restrictions of one source are one: each column at the same outer row's same column, and no other column
 * restricted.
 */
const sameRestriction = (
	held: ReadonlyArray<{ readonly column: FieldName; readonly expr: ScalarExpr }>,
	restriction: ReadonlyArray<{ readonly column: FieldName; readonly expr: ScalarExpr }>
): boolean => {
	const same = (a: ScalarExpr, b: ScalarExpr): boolean =>
		a === b ||
		(a.kind === "column" &&
			b.kind === "column" &&
			a.column.node === b.column.node &&
			a.column.name === b.column.name)
	return (
		held.length === restriction.length &&
		held.every((h) => restriction.some((r) => r.column === h.column && same(r.expr, h.expr)))
	)
}

export const correlatedSites = (region: NodeOf<"MatchRegion">): ReadonlyArray<CorrelatedSite> => {
	const classOf = regionVarClasses(region)
	const readsOuter = (e: ScalarExpr): boolean => readsOuterRow(region, e)
	const outer = region.correlated.filter((c) => readsOuter(c.expr))
	/**
	 * What occurrence `q` holds its source at from outside the region: each constant reading an outer row, and each
	 * binding no constant fixes whose class an outer correlation holds, at that correlation's value.
	 */
	const restrictionOf = (q: Occurrence) => [
		...q.constants.flatMap((k) => (readsOuter(k.expr) ? [{ column: k.column, expr: k.expr }] : [])),
		...q.bindings.flatMap((b) => {
			const c = outer.find((x) => classOf(x.var) === classOf(b.var))
			return c === undefined || q.constants.some((k) => k.column === b.column)
				? []
				: [{ column: b.column, expr: c.expr }]
		})
	]
	const sites: Array<CorrelatedSite> = []
	for (const o of region.occurrences) {
		if (
			o.source.kind === "Base" ||
			restrictedWithin(o.source, region) ||
			sites.some((s) => s.source === o.source)
		) {
			continue
		}
		const restriction = restrictionOf(o)
		if (
			isNonEmpty(restriction) &&
			region.occurrences.every(
				(q) => q.source !== o.source || sameRestriction(restrictionOf(q), restriction)
			) &&
			keyPrefixBound(
				o.source,
				restriction.map((r) => r.column)
			)
		) {
			sites.push({ source: o.source, restriction })
		}
	}
	return sites
}

/**
 * The pairs a semi-join's right side drives it at, none where it is not driven: its condition is column pairs alone
 * (logical/join-condition.ts onlyPairsOf), as the right side's keys carry no column a theta conjunct reads, the right
 * side's rows are the statement's own (restrictedByValues, a sitting read by its key, the call's items), and its pairs
 * bind every stored relation the left side reads on a declared-key prefix (keyPrefixBound), and the values fixed where
 * the left side is evaluated bind it no tighter than the right side's bind it (`leadOf`, Rank). The left side is then
 * read once per DISTINCT right-side key, at the key's values, a row site (lower/shapes semiJoinShape, keys.ts
 * rowReads), its chain led by the longest prefix the key binds, where a key that entered the left side only as an
 * existence test left PostgreSQL to read it by whatever its estimates chose: a stage's latest attempts beside the
 * sitting's existence test, every attempt of the child read first. A left side its own values bind at a better rank is
 * read at them, and the test per row of it: a child's seats of a grade, the grade a parameter's, read every child's
 * seats of the grade at its keys, where the child's own seats, one unit's rows, are the read. An anti-join, whose test
 * keeps the left rows no right row meets, is never driven.
 */
export const semiJoinDriven = (
	node: NodeOf<"SemiJoin">
): NonEmptyReadonlyArray<ColumnPair> | undefined => {
	const on = onlyPairsOf(node.on, node.left.id, node.right.id)
	return on !== undefined &&
		isNonEmpty(on) &&
		restrictedByValues(node.right) &&
		keyPrefixBound(
			node.left,
			on.map((p) => p.left)
		) &&
		!leftLeads(node)
		? on
		: undefined
}

/**
 * Whether the values fixed where an existence test is evaluated bind its left side at a better rank than its right
 * side (`leadOf`, Rank): the left side is then read at them, one unit's rows or one row, and the test per row of it
 * (semiJoinDriven, rightAtLeft), never the right side's rows first, which grow with the store
 * where its rank is a prefix's: a child's seats at the child's user beside a grade's seats. An anti-join's left side
 * leads wherever they bind it at all: an anti-join is never driven (semiJoinDriven), and a right side read as a set,
 * however few its rows, meets a left side so bound only in a join's condition over the columns the left side's scan
 * binds (test/support/advice.ts binding, Law 2), where the student's assignments no event of the claims' children names
 * read the events' world held once and met each assignment in a hash anti-join on (child, number), the child its index
 * condition bound read again in the join's. A semi-join's right side no value bounds on a declared-key prefix (no lead)
 * is the loosest of all, its rows however many the store holds at the values it is read at, so a left side bound at any
 * rank leads it: an Owner read by its id, one row, before a stored relation read at a column no key of it leads with,
 * which the Owner's document then binds to a whole key (C3, test/pg/plan-bounds/key-reach, keyed-reach and where-reach),
 * where the right side drove and the Owner was read per DISTINCT document of every row at that column.
 */
const leftLeads = (node: ExistenceTest): boolean => {
	const own = leadOf(node.left)
	if (own === undefined) {
		return false
	}
	if (node.kind !== "SemiJoin") {
		return true
	}
	const right = leadOf(node.right)
	return right === undefined || rankOrder[own] < rankOrder[right]
}

/**
 * Where an existence test reads its right side at its left side's values, none where it reads it as a set: at the
 * column pairs its condition equates (logical/join-condition.ts pairsOf), its other conjuncts evaluated beside them at
 * each right row so read, of a right side that reads a stored relation (`readsStored`), whose join columns each
 * restrict every relation it reads (restrictedByKeys), the right side one no value fixed where the test is evaluated
 * restricts (restrictedWithin), the statement's or an outer row's, its own left row's aside, or one the left side's own
 * values bind at a better rank, an anti-join's at any (leftLeads). The right side is then lowered at those values, each
 * pushed into the nodes under it the restriction reaches (keys.ts restrictionWalk), and its stored relations are read
 * at them alone, through the index the test's join columns request (physical/access extract.ts), whatever PostgreSQL
 * estimates of either side, never the set a statement carries or derives once whole, which the read of it then derives
 * whole. metis's assign carried the standing invalidations, every invalidation the store holds, for the two tests of
 * its user's active sittings against them, and tested each sitting in a bare EXISTS over that set, 1,118 pages a call
 * where the user's few sittings read a few. A right side so restricted is small, derived once where the test stands and
 * read as a set, beside a left side read no tighter; a right side that reads no stored relation, only the statement's
 * own sets, is one too. Every lowering reads a unit's rows but a law's full violation query, whose tests a hash join of
 * both sides reads once (semi-join/exists.ts readsWhole).
 *
 * The values are each left row's (`row`), the right side a probe PostgreSQL runs once per left row, where it holds no
 * set at the row (`holdsAtRow`); else the DISTINCT values the left side's rows hold (`keys`), the right side derived
 * once at all of them (semi-join/exists.ts atLeftKeys), and one that reads its left row, an anti-join's negation of the
 * rule's variables (ir/rel.ts SemiJoin `right`), at the DISTINCT values of the left columns it reads beside them, derived
 * once at each such tuple (semi-join/exists.ts perKey). Each form is bounded where the other is not. A probe derives
 * nothing a WITH would hold, so it reads its index's few pages for each left row its reader reads and stops where that
 * reader stops: the head of a queue of 10,000 rows, a take of the first row in order no test excludes, the 11th, read
 * 38 buffers where the right side at the keys of every left row read about 9,000 (PostgreSQL 19). A right side that
 * holds a set derives it again at each left row: an EXISTS whose query holds a WITH is never pulled up into a join
 * (src/backend/optimizer/plan/subselect.c convert_EXISTS_sublink_to_join refuses a query with a cteList), so it is a
 * subplan PostgreSQL rescans per left row, each CTE of its WITH that reads the row derived again at each
 * (src/backend/executor/nodeSubplan.c ExecScanSubPlan); qti-pie's views held 21 CTEs in one such test, 12 of them at
 * the left row. At the keys the set is derived once, and a right side that reads its left row holds its WITH at each
 * tuple of the left columns it reads, never inside a probe its left rows rescan.
 *
 * A right side that holds a set at the row and reads a row of a query around the test, none of its left side's
 * (`setAround`), is read at the keys whatever else holds: read as a set where it stands, its WITH stood in an EXISTS
 * correlated with that row, which the plan check every lowering is held to refuses
 * (test/support/oracle/verify/sublinks.ts), a subplan PostgreSQL runs again for each left row deriving each CTE that
 * reads the outer row again at each (nodeSubplan.c ExecScanSubPlan). At the keys it is derived once where the test
 * stands, each relation the keys restrict read at them and the rest once whole: the judge of a containment into a
 * recursion (rule-whole.test.ts) read its walk at the unit's document inside the NOT EXISTS of each expression of that
 * document, deriving the walk again for each, where at the keys the walk is derived once for the unit, and the roots
 * read beside it at the expressions' keys.
 */
export const rightAtLeft = (node: ExistenceTest): RightAtLeft | undefined => {
	const on = pairsOf(node.on, node.left.id, node.right.id)
	if (isNonEmpty(on) && setAround(node)) {
		return { at: "keys", pairs: on }
	}
	const whole = onlyPairsOf(node.on, node.left.id, node.right.id)
	if (whole !== undefined && isNonEmpty(whole) && rowsUnbounded(node)) {
		return { at: "set", pairs: whole }
	}
	if (
		!isNonEmpty(on) ||
		(restrictedWithin(node.right, node) && !leftLeads(node)) ||
		!readsStored(node.right) ||
		!restrictedByKeys(
			node.right,
			on.map((p) => p.right)
		)
	) {
		return undefined
	}
	return { at: holdsAtRow(node.right) ? "keys" : "row", pairs: on }
}

/**
 * Whether an existence test whose condition is its column pairs alone (onlyPairsOf) tests the rows of a left side no
 * value bounds (`leadOf` weaker than `prefix`: a cross read or a whole relation, its rows the store's, or none at all;
 * a key prefix's rows, a package's items, are as few as the prefix holds, where a right side read whole would read
 * every other prefix's too) and none of the statement's values restricts at all (restrictedByValues: a write's rows,
 * the session's context, a call's input reach none of it, so its rows are every unit's, where a right side read whole
 * reads the units the statement's borrows name no key of), and whose right side no value binds either (its own `leadOf`
 * weaker than `unit`: where the call's rows bind it, a clause list driving a stored range of its paths, its matches are
 * as few as those rows reach, and each is probed into the left side by its key instead), its right side a set the
 * statement can derive once (it reads no row outside itself) that reads
 * a relation the left side does not (`ownRelations`). Such a test is a set test (rightAtLeft `set`,
 * semi-join/exists.ts setTest), whatever its right side reads: probed per left row it costs a probe for each of the left
 * side's L rows, O(L log R) random reads of a stored right side or O(L k) of the k rows a call passes in, however few
 * rows match, where its reader stops only at the rows the test keeps, so a test that keeps few walks every key
 * (qti-pie Timeback's `metadata.orgId~` over 1.35M tests: 24 s, 18 us a row); read at the left side's keys it reads
 * the right side at each of them (atLeftKeys), the same L probes; as a set, one pass of each side, a sort of their
 * L + R rows and a window over them, O((L + R) log(L + R)) whatever either side's statistics state (1.5-3.0 s at 1.35M
 * tests, QTI-service's census of its metadata). A right side reading only relations the left
 * side reads tests the left row's own facts, which the binding reads off the row itself (sql/same-row.ts), so it
 * stays a probe.
 */
const rowsUnbounded = (node: ExistenceTest): boolean => {
	const lead = leadOf(node.left)
	const rightLead = leadOf(node.right)
	return (
		(lead === undefined || rankOrder[lead] > rankOrder.prefix) &&
		(rightLead === undefined || rankOrder[rightLead] > rankOrder.unit) &&
		!restrictedByValues(node.left) &&
		outsideOf(node.right).size === 0 &&
		streamed(node.left) &&
		!ownRelations(node)
	)
}

/**
 * Whether a set test's left side yields its first row as it reads it (semi-join/exists.ts setTest, whose tuples' rows
 * carry the values one left row holds): stored reads, filters and projections of them, regions of them, nothing that
 * holds every row before its first (a test, a fold, a union, a take, a window, a recursion) and so would be derived again
 * for that row.
 */
const streamed = (node: RelNode): boolean =>
	postorder([node], (n) => inputsOf(n)).every(
		(n) =>
			n.kind === "Base" ||
			n.kind === "MatchRegion" ||
			n.kind === "Filter" ||
			n.kind === "ProjectSet" ||
			n.kind === "Step" ||
			n.kind === "InputSet" ||
			n.kind === "Closed" ||
			n.kind === "Context"
	)

/**
 * Whether an existence test's right side reads stored relations and each is one its left side reads too; a right side
 * of no stored relation (the rows a call passes in) reads none of the left side's.
 */
const ownRelations = (node: ExistenceTest): boolean => {
	const stored = (n: RelNode): ReadonlyArray<string> =>
		postorder([n], (m) => inputsOf(m)).flatMap((m) => (m.kind === "Base" ? [m.relation] : []))
	const left = new Set(stored(node.left))
	const right = stored(node.right)
	return isNonEmpty(right) && right.every((r) => left.has(r))
}

/**
 * The pairs an existence test reads its right side at once per left row, and that right side; none where it reads it
 * otherwise: an anti join, a mark join or a semi-join its right side does not drive (semiJoinDriven), whose condition
 * pairs columns (pairsOf), its right side read at each left row's values (rightAtLeft `row`) or as it stands, the
 * test's condition in an EXISTS PostgreSQL runs once per left row (the binding fences a positive one, sql/bind.ts
 * `#renamerUnder`, and moves the condition into the right side's derived tables where a key of their stored reads takes
 * it, Binder derivedEntry), or a set test (rightAtLeft `set`), which reads its right side as it stands where no reader
 * restricts it and per row where one does (semi-join/exists.ts setTest); never at the left side's keys (rightAtLeft
 * `keys`), derived once at all of them. Such a read is a row site (share/keys.ts rowReading), read at the row's values
 * or whole, never from a set the statement computes once, as a CTE or at a key set, which no index reaches. A NOT EXISTS as it stands the binding makes an anti join of its level
 * (Binder `#anti`) reads its right side once, by a join: docs/open-work.md PERLEFTROW-ANTI.
 */
export const perLeftRow = (
	node: RelNode
): { readonly right: RelNode; readonly pairs: NonEmptyReadonlyArray<ColumnPair> } | undefined => {
	if (
		node.kind !== "AntiJoin" &&
		node.kind !== "MarkJoin" &&
		(node.kind !== "SemiJoin" || semiJoinDriven(node) !== undefined)
	) {
		return undefined
	}
	const on = pairsOf(node.on, node.left.id, node.right.id)
	return isNonEmpty(on) && rightAtLeft(node)?.at !== "keys"
		? { right: node.right, pairs: on }
		: undefined
}

/**
 * Whether an existence test's right side holds a set at the row (`holdsAtRow`) and reads a row of a query around the
 * test, none of its own left side's (rightAtLeft): a WITH that reads that row wherever the right side stands.
 */
const setAround = (node: ExistenceTest): boolean => {
	const outside = outsideOf(node.right)
	return outside.size > 0 && !outside.has(node.left.id) && holdsAtRow(node.right)
}

/** An existence test's read of its right side at its left side's values (rightAtLeft): the form, at the join pairs. */
export interface RightAtLeft {
	readonly at: "row" | "keys" | "set"
	readonly pairs: NonEmptyReadonlyArray<ColumnPair>
}

/**
 * Whether an existence test holds its left side apart wherever it is lowered as a test (`rightAtLeft` keys or set): an
 * anti-join, a mark join, or a semi-join its right side does not drive (`semiJoinDriven`, which reads its left side per
 * right-side key instead). Its left side is read once, behind a fence no condition over the test's rows crosses: a
 * MATERIALIZED CTE of the test's own whose keys the right side is read at (semi-join/exists.ts atLeftKeys), or the
 * left arm of a union with the right side's tuples below an OFFSET (semi-join/exists.ts setTest). So the test holds a
 * restriction of its rows inside that fence (context.ts restrictsInside), its left side's rows those the restriction
 * keeps before the right side meets them.
 */
export const heldApart = (node: RelNode): node is ExistenceTest =>
	(node.kind === "AntiJoin" ||
		node.kind === "MarkJoin" ||
		(node.kind === "SemiJoin" && semiJoinDriven(node) === undefined)) &&
	(rightAtLeft(node)?.at ?? "row") !== "row"

/**
 * Whether a restriction of an existence test's rows at a row's values reaches its right side (share/keys.ts
 * restrictionWalk), each right column at the value of the left column the test's condition pairs it with: a set the
 * right side drives (`semiJoinDriven`), its DISTINCT keys at the row's values; a right side read at its left side's
 * values (`rightAtLeft`), per left row or at the keys of a left side that holds the row's values (`heldApart`);
 * and a right side the test reads as a set where it stands that holds none at a row (`holdsAtRow`), a probe at them.
 * One that holds a set is read where it stands, once, the statement's set or a derived table of the test's own, the
 * left row read in the EXISTS's WHERE alone: read at the row's values, its WITH stood in an EXISTS correlated with the
 * row, a subplan PostgreSQL runs again for each row, each CTE that reads the row derived again at each
 * (src/backend/executor/nodeSubplan.c ExecScanSubPlan). The per-evaluation population's closure read its base, a
 * semi-join whose right side, a region over R0 at a parameter, holds two CTEs, the rows before its last occurrence and
 * their DISTINCT keys (lower/shapes/region heldChain), at each row of its working table, both CTEs inside the EXISTS
 * (seed 0x61837f8b, case 457).
 */
export const rightAtRow = (node: ExistenceTest): boolean =>
	(node.kind === "SemiJoin" && semiJoinDriven(node) !== undefined) ||
	rightAtLeft(node) !== undefined ||
	!holdsAtRow(node.right)

/**
 * Whether a right side holds a set where it is read at its left row, a WITH at some depth of the query that reads it
 * there: where it reads a node more than once, held once for its reads (share/keyed.ts pushedInto, lower/conservative
 * dispatch.ts sharedOf); holds a recursion, a WITH of its own; or chains an occurrence with another in a region, a
 * computation apart (`computedApart`) read at the key set of the rows before it (lower/shapes/region heldChain
 * `keyset`), or a stored relation read at a prefix of the key set of the rows before it (chainPrefix). A computation
 * apart read where it stands, a region's one occurrence or a node no region reads (a union, a fold, a take), holds no
 * WITH: the restriction walk carries the row's values into it (share/keys.ts restrictionWalk), and each stored relation
 * under it is read by a probe of its own at them, as a right side of none of these reads each. take-partition's held
 * read of a union under a one-occurrence region read 416.88 rows at its keys, the keys' CTE read again in each arm,
 * where read at its row it reads 232.92.
 */
const holdsAtRow = (node: RelNode): boolean => {
	const nodes = postorder([node], inputsOf)
	const reads = new Map<RelNode, number>()
	for (const n of nodes) {
		for (const input of edgesOf(n)) {
			reads.set(input, (reads.get(input) ?? 0) + 1)
		}
	}
	return nodes.some(
		(n) =>
			(reads.get(n) ?? 0) > 1 ||
			n.kind === "Recursive" ||
			(n.kind === "MatchRegion" &&
				n.occurrences.length > 1 &&
				(n.occurrences.some((o) => computedApart(o.source)) ||
					n.occurrences.filter((o) => o.source.kind === "Base").length > 1))
	)
}

/**
 * Whether a source is a derivation PostgreSQL computes apart from its reader, which a fence read per row would derive
 * again for each row: a union, a fold, a take, a window, an ordered or nearest result, a recursion, a difference, an
 * intersection, a production, a call of anything but values, an attachment or a guard, or a projection, a filter, a
 * step, a region or an existence test's left side over one. Such a source is read at its key set, each key once
 * (share/keys.ts KeyAnalysis: in place at its keys, or its statement CTE), and joins the chain free, never fenced: the
 * one way a node is read at a held set's keys (lower/shapes/region heldChain). Pages: a key set derives each distinct
 * key once, where a fence derives it once for each row before it, as often again as rows share a key; planning: the
 * node stands once in its statement, where read per row it stands at each site that reads it. Every other source (a
 * stored relation, and a projection, a filter, a step, a region or an existence test of stored relations alone) is so
 * many seeks per row, fenced at the values the steps before it bind.
 */
export const computedApart = (node: RelNode): boolean => {
	switch (node.kind) {
		case "Base":
		case "InputSet":
		case "Delta":
		case "Context":
		case "Closed":
			return false
		case "ProjectSet":
		case "Filter":
		case "Step":
			return computedApart(node.input)
		case "SemiJoin":
		case "AntiJoin":
		case "MarkJoin":
			return computedApart(node.left)
		case "MatchRegion":
			return node.occurrences.some((o) => computedApart(o.source))
		case "Call":
			return !callArgs(node.function).every((a) => a.kind === "value")
		case "Union":
		case "Group":
		case "Take":
		case "Window":
		case "OrderedResult":
		case "OrderedSetAggregate":
		case "ApproximateNearest":
		case "Recursive":
		case "SelfRef":
		case "Difference":
		case "Intersect":
		case "Produce":
		case "Attach":
		case "Forbid":
			return true
	}
}

/** Whether a node reads a stored relation, a Base, which an index reads at a test's join columns. */
export const readsStored = (node: RelNode): boolean =>
	postorder([node], (n) => inputsOf(n)).some((n) => n.kind === "Base")

/**
 * The rank of the tightest bound the values fixed where `node` is evaluated prove of its rows (Rank, semiJoinDriven): a
 * set the call passes in or a closed relation, none of the store's rows, `held`; a region's, the tightest of each held
 * set it reads (heldSet), at that set's own rank, a test's assignments at a test parameter as loose as their own chain,
 * and the first step's of its chain at those values (chainSteps, fixedVariables), where a stored relation or a source
 * keyPrefixBound proves leads it; a filter's over a region, the first step's of the region's chain at the columns its
 * conjuncts hold at values too (valueEqualities), as a region's own constants; a union's, the loosest of its arms', each
 * arm's rows that bound; through a node that keeps its input's rows, its input's; undefined where no value bounds them.
 */
const leadOf = (node: RelNode): Rank | undefined => {
	if (leadRanks.has(node)) {
		return leadRanks.get(node)
	}
	const rank = leadOfNode(node)
	leadRanks.set(node, rank)
	return rank
}

/** Each node's lead (`leadOf`), for as long as the node lives: a chain asks it of a held set at each of its steps. */
const leadRanks = new WeakMap<RelNode, Rank | undefined>()

const leadOfNode = (node: RelNode): Rank | undefined => {
	switch (node.kind) {
		case "InputSet":
		case "Delta":
		case "Context":
		case "Closed":
			return "held"
		case "MatchRegion": {
			const [first] = chainSteps(node, node.occurrences, fixedVariables(node))
			const ranks = [
				...node.occurrences.flatMap((o) => (heldSet(o.source) ? [leadOf(o.source)] : [])),
				first?.bound.length.kind !== "columns" ? undefined : first.bound.rank
			].flatMap((r) => (r === undefined ? [] : [r]))
			return ranks.reduce<Rank | undefined>(
				(best, r) => (best === undefined || rankOrder[r] < rankOrder[best] ? r : best),
				undefined
			)
		}
		case "Filter": {
			const region = node.input
			if (region.kind !== "MatchRegion") {
				return leadOf(region)
			}
			const [first] = chainSteps(region, region.occurrences, [
				...fixedVariables(region),
				...valueEqualities(node)
			])
			return first?.bound.length.kind !== "columns" ? leadOf(region) : first.bound.rank
		}
		case "ProjectSet":
		case "Step":
			return leadOf(node.input)
		case "SemiJoin":
			return (
				leadOf(node.left) ?? (semiJoinDriven(node) === undefined ? undefined : leadOf(node.right))
			)
		case "AntiJoin":
		case "MarkJoin":
			return leadOf(node.left)
		case "Attach":
			return leadOf(node.parent)
		case "Union":
			return loosestRank(unionArms(node.groups).map(leadOf))
		case "ApproximateNearest":
		case "Base":
		case "Call":
		case "Difference":
		case "Forbid":
		case "Group":
		case "Intersect":
		case "OrderedResult":
		case "OrderedSetAggregate":
		case "Produce":
		case "Recursive":
		case "SelfRef":
		case "Take":
		case "Window":
			return undefined
	}
}

/**
 * The rank the rows of `node` are bounded at as a whole, the loosest of what bounds each of its steps (Rank): a set the
 * call passes in, `held`; a region's, the loosest step of its chain from the values fixed where it is evaluated
 * (keyedRegionChain, fixedVariables), each step's rows those of one key, one unit or a held set per row of the steps
 * before it, a held set at its own rows' rank; through a node that keeps or narrows its inputs' rows, the loosest of its
 * inputs'; undefined where no value bounds them: a stored relation read whole, a region whose chain reaches none of
 * its occurrences on a key, a recursion. Where `leadOf` ranks where a read starts, this ranks how many rows it may end
 * with, which a carrier holds whole (write/carriers/carriers.ts CarrierBound).
 */
export const rowsBound = (node: RelNode): Rank | undefined => {
	switch (node.kind) {
		case "InputSet":
		case "Delta":
		case "Context":
		case "Closed":
			return "held"
		case "MatchRegion": {
			const steps = keyedRegionChain(node, node.occurrences, fixedVariables(node))
			return steps === undefined
				? undefined
				: loosestRank(
						steps.map((s) =>
							heldSet(s.occurrence.source) ? rowsBound(s.occurrence.source) : s.bound.rank
						)
					)
		}
		case "SemiJoin":
		case "AntiJoin":
		case "MarkJoin":
			return rowsBound(node.left)
		case "Attach":
			return rowsBound(node.parent)
		case "Base":
		case "Call":
		case "Recursive":
		case "SelfRef":
			return undefined
		case "ApproximateNearest":
		case "Difference":
		case "Forbid":
		case "Group":
		case "Intersect":
		case "OrderedResult":
		case "OrderedSetAggregate":
		case "Produce":
		case "ProjectSet":
		case "Filter":
		case "Step":
		case "Take":
		case "Union":
		case "Window":
			return loosestRank(inputsOf(node).map(rowsBound))
	}
}

/** The loosest of `ranks`, undefined where one is unbounded or there is none. */
export const loosestRank = (ranks: ReadonlyArray<Rank | undefined>): Rank | undefined =>
	ranks.reduce<Rank | undefined>(
		(worst, r) =>
			worst === undefined || r === undefined
				? undefined
				: rankOrder[r] > rankOrder[worst]
					? r
					: worst,
		ranks.length === 0 ? undefined : "key"
	)

/**
 * The columns of `input` a conjunct of `condition`, a filter's over it or a disjunct of one, equates to a value that
 * reads no relation, a parameter or a literal, each with that value: the condition keeps only the rows at those values.
 */
export const valueFixings = (
	input: RelNode,
	condition: ScalarExpr
): ReadonlyArray<{ readonly column: FieldName; readonly value: ScalarExpr }> =>
	conjuncts(condition).flatMap((e) => {
		const operands = equalityOperands(e)
		if (operands === undefined) {
			return []
		}
		const [x, y] = operands
		const columnAtValue = (
			column: ScalarExpr,
			value: ScalarExpr
		): ReadonlyArray<{ readonly column: FieldName; readonly value: ScalarExpr }> =>
			column.kind === "column" && column.column.node === input.id && readsNoRelation(value)
				? [{ column: column.column.name, value }]
				: []
		return [...columnAtValue(x, y), ...columnAtValue(y, x)]
	})

/** The columns of a filter's input it keeps at values (valueFixings). */
const valueEqualities = (filter: NodeOf<"Filter">): ReadonlyArray<FieldName> =>
	valueFixings(filter.input, filter.pred).map((f) => f.column)

/**
 * The policy's decision for every node of a DAG it computes as a CTE, in topological order: a node read more than
 * once; and the evaluation of each call whose evaluation's query holds one of them (CtePlan `evaluations`). Its sources
 * are read through `narrowing` (ir/narrowing.ts Narrowing), so two copies are one where their statements print them
 * alike.
 */
const ctePlan = (
	dag: ValidDag,
	narrowing: Narrowing,
	reads: CteSubject,
	realization: (node: RelNode) => Realization,
	rows: (node: RelNode) => string
): {
	readonly decided: ReadonlyArray<Decided>
	readonly evaluations: Readonly<Record<NodeId, NodeId>>
} => {
	const d = analyzeDemand(dag, noPins)
	const scopes = nodeScopes()
	const labels = nodesByLabel(dag)
	const feedback = feedbackReadsOf(nodeGraph, d.order)
	const evaluations = evaluationsOf(d.order)
	const holder = holderOf(d.order, evaluations, new Set(dag.roots), (node) => scopes.of(node).outer)
	const classes = copyClasses(d, labels, narrowing, scopes, feedback, realization, rows)
	const decided: Array<Decided> = []
	for (const node of d.order) {
		const references = classes.references(node)
		const uncorrelated =
			outerOf(node).length === 0 &&
			freeVars(labels, scopes.of(node)).length === 0 &&
			!d.lateral(node)
		if (testsPatterns(node) && uncorrelated && reads !== "atRow" && !feedback.has(node)) {
			decided.push({
				node,
				decision: {
					strategy: "materialized",
					copies: classes.first(node).id,
					scope: statementScope
				}
			})
			continue
		}
		if (references < 2) {
			continue
		}
		const cost = costClass(node)
		const inline: CteDecision = { strategy: "inline" }
		const shared = (strategy: SharedCte["strategy"], scope: SharedCte["scope"]): CteDecision => ({
			strategy,
			copies: classes.first(node).id,
			scope
		})
		let decision: CteDecision
		if (node.kind === "Recursive") {
			decision = { strategy: "recursive" }
		} else if (feedback.has(node)) {
			decision = inline
		} else if (reads === "atRow") {
			decision = inline
		} else if (
			outerOf(node).length > 0 ||
			freeVars(labels, scopes.of(node)).length > 0 ||
			d.lateral(node)
		) {
			const held = cost === "scan" ? undefined : holder(node, references)
			decision =
				held === undefined ? inline : shared("materialized", { kind: "held", holder: held.id })
		} else if (readWhole(node, realization)) {
			decision = shared("materialized", statementScope)
		} else if (cost === "scan") {
			decision = inline
		} else if (cost === "expensive") {
			decision = shared("materialized", statementScope)
		} else if (restrictedByValues(node)) {
			decision = shared("materialized", statementScope)
		} else {
			decision = shared("notMaterialized", statementScope)
		}
		decided.push({ node, decision })
	}
	const holders = new Set(
		decided.flatMap(({ decision }) =>
			(decision.strategy === "materialized" || decision.strategy === "notMaterialized") &&
			decision.scope.kind === "held"
				? [decision.scope.holder]
				: []
		)
	)
	const held: Record<NodeId, NodeId> = {}
	for (const [call, evaluation] of evaluations) {
		if (holders.has(evaluation.id)) {
			held[call.id] = evaluation.id
		}
	}
	return { decided, evaluations: held }
}

/**
 * Whether a node tests a relation parameter's patterns: an existence test whose condition matches a list's pattern
 * column (semi-join/exists.ts patternMajor), or a filter that matches its rows' (lower/conservative/filter). The
 * statement computes each once, whole, in its own WITH, however many reads it has and wherever they stand, a page's row
 * or a union's arm read in a sub-link among them, so each pattern compiles once per call: read where it stands, a read
 * per outer row compiled every pattern again at each.
 */
export const testsPatterns = (node: RelNode): boolean =>
	((node.kind === "SemiJoin" || node.kind === "AntiJoin" || node.kind === "MarkJoin") &&
		patternSidesOf(node.on, node.left.id, node.right.id).size > 0) ||
	(node.kind === "Filter" && patternColumnsOf([node.pred], node.input.id).length > 0)

/** A DAG's classes of copies (copyClasses): each node's class's first node, and the reads of its class. */
interface CopyClasses {
	readonly first: (node: RelNode) => RelNode
	readonly references: (node: RelNode) => number
}

/**
 * The classes of copies a DAG holds (rule 3d): each node the policy may compute once, uncorrelated, read laterally by no
 * expression, off every recursion's feedback, and no scan inlined at each read (rule 4) but one read whole (readWhole),
 * classed by its share key (ir/dag-digest.ts ShareKeys), equal for two nodes exactly when they compute the same set at
 * the same parameters, and by the rows it delivers as realized (`rows`, analysis/physical deliveredRowsKey), so the class's
 * one lowering delivers every copy's rows, repeats included; its class's first node in the demand's order stands for it, and its class's reads are every
 * copy's. A query imports a sub-query once for each read of it, each import a copy of its own
 * (lower/shapes/share/statements.ts), so a node a statement reads at two imports is two nodes read once each: decided
 * per node, each was inlined, or, read twice in each, computed as a CTE of its own, edullm's sittingItem computing one
 * key-set read of its item sessions in five MATERIALIZED CTEs of one text. Classed, the copies are one node read at
 * every copy's reads.
 *
 * Only a candidate whose outline (ir/dag-digest.ts shareOutlines) another candidate shares is keyed: every other is a
 * class of one, its own first node and its own reads, which its key would give it too. A key writes the template of
 * every node and expression of its block (ir/dag-digest.ts DagTemplates) and the blocks of the sealed nodes under it,
 * so keying every candidate wrote the DAG whole for each compile, where an outline is a few names a node: on metis's
 * judged statements one candidate in nine shares its outline with another.
 */
const copyClasses = (
	d: ReturnType<typeof analyzeDemand>,
	labels: ReadonlyMap<NodeId, RelNode>,
	narrowing: Narrowing,
	scopes: Fold<RelNode, NodeScope>,
	feedback: ReadonlySet<RelNode>,
	realization: (node: RelNode) => Realization,
	rows: (node: RelNode) => string
): CopyClasses => {
	const outline = shareOutlines(narrowing)
	const candidates = d.order.filter(
		(node) =>
			node.kind !== "Recursive" &&
			node.kind !== "SelfRef" &&
			(costClass(node) !== "scan" || readWhole(node, realization)) &&
			outerOf(node).length === 0 &&
			freeVars(labels, scopes.of(node)).length === 0 &&
			!d.lateral(node) &&
			!feedback.has(node)
	)
	const shared = new Map<number, number>()
	for (const node of candidates) {
		const o = outline.of(node)
		shared.set(o, (shared.get(o) ?? 0) + 1)
	}
	const keys = new ShareKeys(
		() => labels,
		narrowing,
		maxStringLength,
		(n) => scopes.of(n).outer.size === 0 && !feedback.has(n),
		new DagTemplates("derivation")
	)
	const keyOf = new Map<RelNode, string>()
	const firsts = new Map<string, RelNode>()
	const reads = new Map<string, number>()
	for (const node of candidates) {
		if (defined(shared.get(outline.of(node)), "a candidate's outline, counted") < 2) {
			continue
		}
		const key = `${unwrap(keys.key(node))} ${rows(node)}`
		keyOf.set(node, key)
		firsts.getOrInsert(key, node)
		reads.set(key, (reads.get(key) ?? 0) + d.references(node))
	}
	return {
		first: (node) => {
			const key = keyOf.get(node)
			return key === undefined ? node : defined(firsts.get(key), "a class's first node")
		},
		references: (node) => {
			const key = keyOf.get(node)
			return key === undefined ? d.references(node) : defined(reads.get(key), "a class's reads")
		}
	}
}

/**
 * The realization and the rows of a lowering whose every node stands behind its set boundary, computed whole at each
 * read (lower/conservative dispatch): `distinct` and a set at each.
 */
const behindItsBoundary = (): Realization => "distinct"
const everyRowsASet = (): string => "set"

/**
 * Each node's class of copies' first node (copyClasses, rule 3d), over `dag` whole, its sources read through `narrowing`
 * (ir/narrowing.ts Narrowing), every node standing behind its set boundary, so every copy of a share key delivers its
 * one set: the classes a lowering that shares no node by the policy reads (lower/conservative dispatch), so a copy is
 * one shared node under one definition of the classes wherever a statement is printed. Worked out once for the
 * lowering that asks it (lower/conservative/context.ts LowerContext copyFirst).
 */
export const copyClassesOf = (
	dag: ValidDag,
	narrowing: Narrowing
): ((node: RelNode) => RelNode) => {
	const d = analyzeDemand(dag, noPins)
	return copyClasses(
		d,
		nodesByLabel(dag),
		narrowing,
		nodeScopes(),
		feedbackReadsOf(nodeGraph, d.order),
		behindItsBoundary,
		everyRowsASet
	).first
}

const cteRule = (strategy: Exclude<CteDecision["strategy"], "inline">): CertificateRule =>
	`cte.${strategy}`

/** A CTE of the statement's own WITH. */
const statementScope: SharedCte["scope"] = { kind: "statement" }

/**
 * The region whose CTEs a node's SELECT holds (cte-policy `sharedCorrelated`): a region's own, and a relational filter's
 * over a region, an anti- or semi-join whose left input is the region or a filter over it in turn, which holds the
 * region's: the filter is lowered as a SELECT over the region's (lower/conservative/anti-join, semi-join), its test
 * reading what the region's rows bind, so a node read both inside the region and inside the test, the unit's definition
 * a containment's sides both read, is in scope for each read only in the filter's SELECT, where in the region's own the
 * test read none of it and spelled the node again at each of its reads. The lowering opens the region's table of CTEs
 * at the outermost such node (lower/shapes dispatchIn).
 */
export const filteredRegion = (node: RelNode): NodeOf<"MatchRegion"> | undefined =>
	node.kind === "MatchRegion"
		? node
		: node.kind === "AntiJoin" || node.kind === "SemiJoin" || node.kind === "MarkJoin"
			? filteredRegion(node.left)
			: undefined

/**
 * A call's evaluation, the other holder of rule 3b beside a region: the calls of one function at one argument tuple,
 * the very argument nodes and expressions, a declared function's rows or the reads of fields of its one row, which the
 * lowering evaluates once in a query of its own (lower/conservative/call evaluationQuery, or the read that evaluates it
 * itself), wherever a host places that query: the statement's WITH, its parent's rows' CTE, a region's LATERAL item.
 * That query's WITH holds what its arguments share; `id` names it, its first call's label.
 */
interface Evaluation {
	readonly kind: "evaluation"
	readonly id: NodeId
	readonly calls: NonEmptyReadonlyArray<NodeOf<"Call">>
}

/** Where a shared correlated node's CTE stands (rule 3b): a region's SELECT, or a call's evaluation's query. */
type Holder = NodeOf<"MatchRegion"> | Evaluation

/** A vertex of the readers' graph holders are found in: a node, or an evaluation its calls read their arguments in. */
type Vertex = RelNode | Evaluation

/**
 * The evaluation of each call of a declared function or a field of one in `order` (Evaluation): the calls of one
 * function, by name, at the same argument nodes and expressions, each told apart by the object, are one evaluation; a
 * split or a series, grizzle's own, is evaluated where it is read.
 */
const evaluationsOf = (order: ReadonlyArray<RelNode>): ReadonlyMap<RelNode, Evaluation> => {
	const numbers = new Map<object, number>()
	const numberOf = (o: object): number => numbers.getOrInsertComputed(o, () => numbers.size)
	const groups = new Map<string, Array<NodeOf<"Call">>>()
	for (const node of order) {
		if (node.kind !== "Call") {
			continue
		}
		const fn = node.function
		if (fn.kind === "split" || fn.kind === "series" || fn.kind === "arm") {
			continue
		}
		const args = callArgs(node.function).map((a) => numberOf(a.kind === "rows" ? a.rows : a.expr))
		groups.getOrInsertComputed(`${fn.name} ${args.join(" ")}`, () => []).push(node)
	}
	const out = new Map<RelNode, Evaluation>()
	for (const calls of groups.values()) {
		const [first, ...rest] = calls
		if (first !== undefined) {
			const evaluation: Evaluation = { kind: "evaluation", id: first.id, calls: [first, ...rest] }
			for (const call of calls) {
				out.set(call, evaluation)
			}
		}
	}
	return out
}

/**
 * The holder whose query holds a shared correlated node's CTE (rule 3b), where `references`, the node's reads, are all
 * occurrences of regions and no expression reads it: the outermost holder on the node's chain of dominators, the
 * vertices every path from a root to it passes through (grizzle-text base/graph.ts immediateDominators, the DAG's roots
 * `roots` each reached directly whatever reads it too), whose query sees every value the node reads of an outer row
 * (`outer`, the node's outer references by label), and that every call's evaluation enclosing a read of the node
 * encloses too, or is. A holder is a region (`filteredRegion`), whose SELECT sees each value its correlation brings in
 * from outside and every column of a node outside it, or a call's evaluation (Evaluation), whose query sees what its
 * calls read from outside them; and an evaluation is a boundary, its query placed wherever its host stands, so nothing
 * its arguments read stands outside it but in the statement's WITH: edullm's decideStage read-back evaluated
 * attempt_marks_of for each sitting key, LATERAL in its parent's rows' CTE, and the latest attempt of each session of
 * the sitting's stage, a fold its 16 rows arguments read 162 times, was spelled at each read, 466 MB of planning where
 * one CTE in the evaluation's query computes it once per sitting.
 *
 * Dominating every read, the holder's query encloses each read's spelling, so the node is spelled and planned once
 * there and computed once per row the query is read for, each occurrence a join of its rows; every vertex between it
 * and the node sees what the node reads, and none outside it sees a value its own rows bind. A node that reads no outer
 * value, correlated only by a reader's expression that reads its columns laterally, stands in the first holder, since
 * no value it reads bounds how far out it would stand. A rule statement's import its rule's unfolding reads more than
 * once (analysis/theory/navigate.ts sharedImports) is one, each read a match of the rule itself; and so is the import
 * each rule of a union reads at the values its importer bound (check/checker.ts #bindValue), the raw column of the unit
 * or of a region outside them, every rule of the union a region of its own, held by the region every read lies inside
 * below the one whose rows bind those values, where no SELECT the rules share sees them; inlined at each read, a chain
 * of such definitions multiplied the statement at every level, and a chain of unions by their rules at every level.
 * None for any other node, which stays inlined (rule 3).
 *
 * The readers' graph has an evaluation read by its calls and reading their arguments; each vertex's enclosing
 * evaluations, those its readers lie in or are, are worked out once, readers first.
 */
const holderOf = (
	order: ReadonlyArray<RelNode>,
	evaluations: ReadonlyMap<RelNode, Evaluation>,
	roots: ReadonlySet<RelNode>,
	outer: (node: RelNode) => OuterRefs
): ((node: RelNode, references: number) => Holder | undefined) => {
	const readers = new Map<Vertex, Array<Vertex>>()
	/** The vertices, readers first: each evaluation after its last call, before their arguments. */
	const vertices: Array<Vertex> = []
	const callsLeft = new Map<Evaluation, number>()
	for (const n of order) {
		const evaluation = evaluations.get(n)
		for (const input of inputsOf(n)) {
			readers.getOrInsertComputed(input, () => []).push(evaluation ?? n)
		}
		if (evaluation !== undefined) {
			readers.getOrInsertComputed(evaluation, () => []).push(n)
			callsLeft.set(evaluation, (callsLeft.get(evaluation) ?? 0) + 1)
		}
	}
	for (const n of order.toReversed()) {
		vertices.push(n)
		const evaluation = evaluations.get(n)
		const left = evaluation === undefined ? undefined : (callsLeft.get(evaluation) ?? 0) - 1
		if (evaluation !== undefined && left !== undefined) {
			callsLeft.set(evaluation, left)
			if (left === 0) {
				vertices.push(evaluation)
			}
		}
	}
	const readersOf = (v: Vertex): ReadonlyArray<Vertex> => readers.get(v) ?? []
	const dominator = immediateDominators(
		vertices.toReversed(),
		readersOf,
		(v) => v.kind !== "evaluation" && roots.has(v)
	)
	const noEvaluation: ReadonlySet<Evaluation> = new Set()
	const enclosing = new Map<Vertex, ReadonlySet<Evaluation>>()
	/** The evaluations a read by `reader` lies in: the reader's own, and the reader itself where it is one. */
	const within = (reader: Vertex): ReadonlySet<Evaluation> => {
		const around = defined(enclosing.get(reader), "a reader's evaluations, worked out first")
		return reader.kind === "evaluation" ? new Set([...around, reader]) : around
	}
	for (const v of vertices) {
		const lying = readersOf(v).map(within)
		const [one, ...others] = lying
		enclosing.set(
			v,
			one === undefined
				? noEvaluation
				: others.every((o) => o === one)
					? one
					: new Set(lying.flatMap((o) => [...o]))
		)
	}
	/** Whether `at`'s SELECT, holding `region`'s CTEs, sees every value of `read`. */
	const sees = (at: RelNode, region: NodeOf<"MatchRegion">, read: OuterRefs): boolean => {
		const around = outer(at)
		for (const [id, columns] of read) {
			if (
				id === region.id
					? ![...columns].every((c) => region.correlated.some((v) => v.var.name === c))
					: !around.has(id)
			) {
				return false
			}
		}
		return true
	}
	/** Whether an evaluation's query sees every value of `read`: each one its calls read from outside them. */
	const evaluationSees = (evaluation: Evaluation, read: OuterRefs): boolean => {
		const around = outer(evaluation.calls[0])
		return [...read.keys()].every((id) => around.has(id))
	}
	/**
	 * The evaluation that holds a node some of whose reads lie inside a call's evaluation (`lies`, each evaluation a read
	 * lies in): the innermost of them, which every other encloses, its query holding the node's CTE where two reads or
	 * more lie inside it (`readsInside`, rule 1 at the holder: a node read once there is inlined at its read) and it sees
	 * every value the node reads, each read inside it one join of that CTE's rows; a read outside it finds no table of it
	 * open and reads the node where it stands (lower/shapes ShapeState withHeldCtes). An evaluation is a boundary, its
	 * query placed wherever its host stands, so a node read inside it is held by it or by none, never by a holder outside
	 * it. None where the reads lie in evaluations no one of which the others enclose, one read lies inside the innermost,
	 * or its query sees not every value the node reads. edullm's decideStage read-back reads the latest attempt of each
	 * session of the sitting's stage in each of attempt_marks_of's rows arguments, 160 reads inside the call's one
	 * evaluation, and in each mark read's own rule beside the call, 5 reads outside it, where no holder dominates every
	 * read.
	 */
	const evaluationOf = (
		lies: ReadonlySet<Evaluation>,
		readsInside: (e: Evaluation) => number,
		read: OuterRefs
	): Evaluation | undefined => {
		const innermost = [...lies].find((e) => {
			const around = defined(enclosing.get(e), "an evaluation's evaluations, worked out")
			return [...lies].every((other) => other === e || around.has(other))
		})
		return innermost !== undefined && readsInside(innermost) > 1 && evaluationSees(innermost, read)
			? innermost
			: undefined
	}
	return (node, references) => {
		const regions: Array<NodeOf<"MatchRegion">> = []
		for (const r of readers.get(node) ?? []) {
			if (r.kind !== "MatchRegion") {
				return undefined
			}
			regions.push(r)
		}
		const readsIn = (r: NodeOf<"MatchRegion">): number =>
			r.occurrences.filter((o) => o.source === node).length
		if (regions.reduce((n, r) => n + readsIn(r), 0) !== references) {
			return undefined
		}
		const read = outer(node)
		const lies = defined(enclosing.get(node), "the node's evaluations, worked out")
		const readsInside = (e: Evaluation): number =>
			regions.reduce((n, r) => n + (within(r).has(e) ? readsIn(r) : 0), 0)
		if (lies.size > 0) {
			return evaluationOf(lies, readsInside, read)
		}
		let held: NodeOf<"MatchRegion"> | undefined
		for (let at = dominator(node); at !== undefined; at = dominator(at)) {
			if (at.kind === "evaluation") {
				continue
			}
			const region = filteredRegion(at)
			if (region === undefined) {
				continue
			}
			if (!sees(at, region, read)) {
				break
			}
			held = region
			if (read.size === 0) {
				break
			}
		}
		return held
	}
}

/**
 * The policy as a pass: the query unchanged, with its plan, and a certificate for each shared stage the statement
 * computes as a CTE. The decision rests on no evidence (queryLocal); it is a placement, not a rewrite of meaning.
 *
 * The CTE policy: which shared stages a statement computes once.
 *
 * "A CTE is a relational program boundary, not inherently an optimization." The rewrites leave a DAG in which a node
 * read by several consumers is a sharing boundary; the emitter must spell each such node as a derived table at every
 * use (inline), a CTE PostgreSQL may fold into each use (NOT MATERIALIZED), or a CTE it computes once (MATERIALIZED).
 * The choice is the compiler's, never an application hint, and is made here from the graph alone: reference count,
 * complete parameter bindings, correlation, demanded fields and cost class. It runs no trial query and reads no
 * statistics. A node is shared when it is read more than once.
 *
 * The rules, in order:
 *
 * 1. A node read once, or never shared, is inlined: an eligible single-use stage folds.
 * 2. A recursive relation is a WITH RECURSIVE: always a CTE, computed once per statement.
 * 2b. A write filter's membership (`atRow`) holds no other CTE: each shared node is inlined at each read, read there at
 *    the values of the row the membership is asked at, the flat probe of one row an existence test whose right side
 *    holds no set takes (lower/conservative/semi-join/exists.ts existenceTest). Its statement stands in its caller's
 *    sub-link correlated with that row (write/entry/render.ts: a probe's EXISTS over the table it probes, a precheck's
 *    over the rows it writes), a subplan PostgreSQL runs again for each row of the caller, where a WITH would stand in
 *    the query that reads the row (src/backend/executor/nodeSubplan.c ExecScanSubPlan), each CTE that reads it derived
 *    again at each (nodeCtescan.c ExecReScanCteScan). The key probe of a role's View0, an entry over the Share rows at
 *    its Tenant's org and its Session's sub where no Doc's owner is that sub, held the Session's claims, which its match
 *    and its negation both read, in a MATERIALIZED CTE inside the NOT EXISTS over its membership
 *    (test/pg/world-model/isolation-writes).
 * 3. A correlated node, a node some expression reads laterally, and a node on a recursive step are inlined: a CTE of
 *    the statement's WITH cannot read an outer row, and a recursive term admits one self-reference.
 * 3b. But a shared correlated node of several sources whose every read is an occurrence of a region is MATERIALIZED in
 *    the query of the outermost holder that lies on every path to it and sees every outer value it reads (holderOf): a
 *    region's SELECT, which sees its correlated values and the columns of nodes outside it, or a call's evaluation's
 *    query, which sees what the call reads from outside it, and never a holder outside an evaluation that encloses a
 *    read of it, whose host places it anywhere; spelled and planned once, computed once per row that query is read
 *    for, each occurrence a join of its rows. A rule statement's import its rule's unfolding reads more than once is
 *    one (analysis/theory/navigate.ts sharedImports), and so is the import each rule of a union reads at the unit's
 *    channels (check/checker.ts #sharedImport), held by the region below the unit's every read lies in; inlined at
 *    each read, a chain of such definitions multiplied the statement at every level, and a chain of unions by their
 *    rules at every level; and so is a fold a call's rows arguments each read at the call's parent row, held by the
 *    call's evaluation, computed once per parent row (edullm's decideStage read-back, 162 reads).
 * 3c. A shared node every read computes whole (readWhole), a closed derivation, whose rows are constants no index finds,
 *    or a step, which every read computes apart, is MATERIALIZED: computed, printed, parsed and planned once, each read
 *    a scan of its rows, as each read was a scan of the VALUES or the step it computed again.
 * 3d. Copies of one sub-query, nodes of one share key (copyClasses), are one node: their reads are counted together and
 *    one decision is theirs, every copy reading the one CTE it defines.
 * 4. A node whose stages are all scans, filters and projections of one source is inlined at each use: each use can then
 *    probe the source's indexes with its own restrictions, which a shared result would hide ("sharing an unfiltered
 *    computation is not automatically preferable to two selective indexed probes").
 * 5b. No node is MATERIALIZED for being read once per row of another: a node a semi- or anti-join tests for each row of
 *    its left keeps rule 1. The binding fences every EXISTS (sql/bind.ts walkedEqualities, Binder `#renamerUnder`), so
 *    PostgreSQL makes a correlated one a subplan it runs again for each left row, its stored reads bound at that row's
 *    values where its conditions bind them, and an uncorrelated one an InitPlan it runs once (subselect.c); a NOT
 *    EXISTS is such a subplan or an anti join (Binder `#anti`), a join of its two sides as any other. A CTE in a
 *    subplan's place is scanned from its first row at each run, no index reaching its rows. A semi-join over the
 *    product of two boxes, a box's key between the other's and the outer box's, held that product MATERIALIZED and
 *    scanned it for each outer box: under boxes stored in descending key order the rows touched grew with the cube of
 *    the boxes, 25.5 s and 1.58M temp blocks read at 1,000, where the test read at each outer box touches the square
 *    (test/pg/lower-shapes/per-row-exists). A region's occurrence is no such read either: the binding decides how a
 *    region reads each derived table it joins (sql/bind.ts Binder derivedEntry), LATERAL per row only at a key of a
 *    stored read of the table's own level, each row's read a seek, else a set derived once and joined, so no plan
 *    re-derives it for each row by an estimate (2026-11-18, edullm's `sets`: Current derived once per classification
 *    term row, 579 times, before the binding fixed every plan), and a derived table a region reads once is no CTE of
 *    the statement, which would derive it whole where the region reads it at a key (test/pg/plan-bounds key-reach and
 *    where-reach: a live derivation read at the document a row of Owner names, derived for every document).
 * 5c. Magic sets: a union, a fold or a join a statement reads is computed at its reads' keys alone
 *    (lower/shapes/share/keys.ts KeyAnalysis), each read a site of one of two kinds. A site read once per row of a
 *    driver, an attachment's child per parent key (attachmentRead `perKey`), is lowered there at that row's values,
 *    each carried into the nodes under it that read them (keys.ts restrictionWalk), a fold's keys below its aggregate,
 *    a union's in each arm, a region's chain led by the relation its key binds on the longest declared-key prefix
 *    (keyedRegionChain), never read from a CTE, which no index reads: each per-key read is a seek of each relation at a
 *    prefix of one of its keys, its rows that key's alone. Every other site reads one evaluation of the node at the
 *    DISTINCT union of their keys, the key set a MATERIALIZED DISTINCT CTE of the statement and the node LATERAL per
 *    key (lower/shapes dispatchIn, share/keyed.ts KeyedLowering), each arm at it or the key below its aggregate; a site
 *    read per row adds no key to it, so a fold a head reads at its parameters and its attachment at each head row is
 *    computed at the head's keys, where the attachment's keys, the head's rows of the fold, closed a cycle no order
 *    computes first and derived it whole (edullm's latest decision, ~176k buffers a call for any child). PostgreSQL
 *    moves no restriction into a UNION's arms or below a grouping, so one evaluation of either for the statement read
 *    every row of its arms or its input (learning-commons' crosswalk, two counts of one standard's supports, each a
 *    read of one shared fold). A child no declared-key prefix binds at its correlation, which a read per key would read
 *    other keys' rows of, is derived once and joined to its parents' keys at its correlation by a hash (attachmentRead
 *    `whole`, lower/shapes/attach pipelinedAttachment), the child the join's inner, read once.
 * 5. A node that folds, sorts, bounds, deduplicates a set operation or recurses is expensive. Shared, it is
 *    MATERIALIZED: one evaluation feeds every use.
 * 5d. A shared join the statement's own values restrict (restrictedByValues: every occurrence reached from a
 *    parameter or a set the call passes in) is MATERIALIZED: what rule 6 keeps a join inline for, each use's
 *    restriction pushed into it so none derives it whole, its own values already give it, so one evaluation derives
 *    only the rows every use restricts it to, and PostgreSQL plans its sources once, where each inlined use planned
 *    them again inside its consumer's join (edullm's answerTestItem: the answered member's item session and controls,
 *    seven relations at the call's parameters, restated by each arm of its admission's arguments).
 * 6. Any other shared node, a join of several sources no value of the statement restricts, is NOT MATERIALIZED:
 *    PostgreSQL may optimize each use jointly with its consumer, each use's restriction pushed into it, and the
 *    boundary stays a program boundary rather than a forced fence; derived once, it would be derived whole.
 *
 * NOT MATERIALIZED never erases a DISTINCT, aggregate or other semantic boundary, and MATERIALIZED blocks parent
 * restrictions from entering the stage. Distinct imports with different parameter bindings are different nodes, so they are never shared.
 * CTE rows belong to one execution and are never a result cache. The DAG's sources are read through `narrowing`
 * (ir/narrowing.ts Narrowing), the headings its statements print of them.
 */
export const ctePolicyPass = (
	reads: CteSubject,
	narrowing: Narrowing,
	realization: (node: RelNode) => Realization,
	rows: (node: RelNode) => string
): Pass<LogicalQuery, CtePlannedQuery> => ({
	name: "ctePolicy",
	run: (query) =>
		catchRefusal(() => {
			const { decided, evaluations } = ctePlan(query.dag, narrowing, reads, realization, rows)
			const ctes: Record<NodeId, SharedCte> = {}
			for (const { node, decision } of decided) {
				if (decision.strategy === "materialized" || decision.strategy === "notMaterialized") {
					ctes[node.id] = decision
				}
			}
			const certificates = decided.flatMap(({ node, decision }) =>
				decision.strategy === "inline"
					? []
					: [
							localCertificate(
								cteRule(decision.strategy),
								[node.id],
								[node.id],
								[node.id],
								narrowing.heading(node).map((c) => c.name)
							)
						]
			)
			const shared = new Set(decided.map(({ node }) => node.id))
			return { value: { ...query, cte: { ctes, shared, evaluations } }, certificates }
		})
})
