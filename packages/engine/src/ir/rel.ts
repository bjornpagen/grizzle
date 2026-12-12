import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { ReadonlyTupleMap } from "@bjornpagen/grizzle-text/base/tuple-map"
import { isAdmittedCodePoint } from "@bjornpagen/grizzle-text/regex/charset"
import { canonicalTextOf } from "#compiler/core/canonical.ts"
import { type FieldName, grizzleFieldName } from "#compiler/core/field-name.ts"
import type {
	ExprId,
	LawId,
	NodeId,
	OccurrenceId,
	ParamId,
	ScopeId,
	VarId
} from "#compiler/core/ids.ts"
import type { SourceLoc } from "#compiler/core/loc.ts"
import type { Direction } from "#compiler/core/order.ts"
import type { EvidenceContext, Premise } from "#compiler/ir/evidence.ts"
import type {
	CalledFunction,
	CatalogOpId,
	ScalarExpr,
	TableExpr,
	TypedLiteral
} from "#compiler/ir/expr.ts"
import type {
	ContainedDependency,
	GeneratedRead,
	KeyClaim,
	ViewKey,
	ViewRead
} from "#compiler/ir/keys.ts"
import type { NeededInput } from "#compiler/ir/needs.ts"
import { type ScalarType, sameScalarType } from "#compiler/ir/scalar.ts"

export const relKinds = [
	"Base",
	"Closed",
	"Context",
	"InputSet",
	"Delta",
	"MatchRegion",
	"Filter",
	"ProjectSet",
	"SemiJoin",
	"AntiJoin",
	"MarkJoin",
	"Union",
	"Intersect",
	"Difference",
	"Take",
	"Group",
	"Produce",
	"Recursive",
	"SelfRef",
	"ApproximateNearest",
	"OrderedResult",
	"Attach",
	"Forbid",
	"Window",
	"OrderedSetAggregate",
	"Step",
	"Call"
] as const
export type RelKind = (typeof relKinds)[number]

export type Card = "many" | "atMostOne" | "one"

/** What a Base reads (Base relationKind). */
type BaseRelationKind = "relation" | "derived" | "world"

export interface HeadingColumn {
	readonly name: FieldName
	readonly type: ScalarType
}

/**
 * A column as a heading holds it: its name and type alone, read off any column that holds them (a field of a relation,
 * a typed context's, a column of a compiled statement), so no other member of it reaches a heading, an IR node or a
 * served file. The one projection of a column to its heading's.
 */
export const asHeadingColumn = (column: HeadingColumn): HeadingColumn => ({
	name: column.name,
	type: column.type
})
/** The complete logical heading, in column order. The zero-column heading is meaningful. */
export type Heading = ReadonlyArray<HeadingColumn>

/** A set of heading column names that together determine a row. The empty set is the key of at most one row. */
export type KeySet = ReadonlyArray<FieldName>

/** A key a relation declares: its primary key or a further key() over at least one of its fields. */
export type DeclaredKey = NonEmptyReadonlyArray<FieldName>

/** The metadata a builder states of a node: everything but the structural fields, which construction computes. */
export interface MetaSpec {
	/**
	 * The keys relative to the node's inputs, parameters and, inside an attachment, the parent's variables, each
	 * claimed over the node's own heading, distinct: the logical analysis's minimal keys, each over its choices and
	 * classes with its proof (ir/keys.ts KeyClaim), a node a rewrite builds as much as one the checker built; the empty
	 * key, at most one row, only on a node of card atMostOne or one. A proof is relative to the node it was proved at
	 * (ir/keys.ts Implication), naming its occurrences and conjuncts: a rename or a rewrite of the DAG carries the
	 * claim and leaves the proof describing the node it was proved at, a narrowing keeping of the claim what its
	 * heading keeps (ir/keys.ts claimsWithin), and an analysis of the DAG proves every node again (logical/annotate.ts
	 * sameClaims).
	 */
	readonly logicalKeys: ReadonlyArray<KeyClaim>
	readonly card: Card
	/** The minimum evidence context the node's evidence requires. */
	readonly context: EvidenceContext
}

/**
 * A node's metadata: what its builder states, and its structural fields, which the one constructor (dag.ts relNode)
 * computes from the node and its inputs and no builder states. Both structural fields are lexical: a node's own and its
 * inputs', the feedback edge of a SelfRef not followed, so a Recursive, whose base and step are its inputs, covers its
 * whole region.
 */
export interface NodeMeta extends MetaSpec {
	/**
	 * The parameters the node depends on: those its expressions read, its InputSet, its bound, its approximate search's
	 * bindings and its certificate's premises, and its inputs'.
	 */
	readonly paramDeps: ReadonlyArray<ParamId>
	/** The stored relations the node reads: a Base's, and its inputs'. */
	readonly reads: ReadonlyArray<string>
}

export const conservativeMeta: MetaSpec = Object.freeze({
	logicalKeys: [],
	card: "many",
	context: "queryLocal"
})

export interface OrderKey {
	readonly column: FieldName
	readonly dir: Direction
}

/**
 * A total output order completed by the compiler: the user's keys, then a retained key or the
 * remaining heading. The zero-column heading's order is the empty comparison tuple.
 */
export interface CompletedOrder {
	readonly keys: ReadonlyArray<OrderKey>
}

/** Whether `keys` holds the key `a` at `at`: one column, one direction; keys that end before `at` hold none there. */
const holdsKeyAt = (keys: ReadonlyArray<OrderKey>, at: number, a: OrderKey): boolean => {
	const b = keys[at]
	return b !== undefined && a.column === b.column && a.dir === b.dir
}

/** Whether two completed orders are one: the same keys, in order. */
export const sameCompletedOrder = (a: CompletedOrder, b: CompletedOrder): boolean =>
	a.keys.length === b.keys.length && a.keys.every((k, i) => holdsKeyAt(b.keys, i, k))

/**
 * The order a take ranks, or an ordered result delivers, rows of one or more heading groups in: each group's completed
 * order, in group order, one for rows of one heading (logical/order.ts completeGroups). Over a heterogeneous union every
 * group's order begins with the keys that tell rows of two groups apart, each a column every group holds: the stated
 * keys, then the union's discriminant where they are no key of it. So rows of two groups compare by the run every
 * group's order begins with (mergeOrder), never tying, and rows of one group by its own order. A union with a key
 * within the fields every group holds is ordered by it, every group's order the one union's; only a union with none
 * orders each group by its own fields.
 */
export type GroupOrders = NonEmptyReadonlyArray<CompletedOrder>

/**
 * The keys rows of two heading groups compare by: the longest run of keys every group's order begins with, each a
 * column of `heading`, the columns every group holds. Rows of one heading group have no other group: their order is
 * the run.
 */
export const mergeOrder = (orders: GroupOrders, heading: Heading): CompletedOrder => {
	const [first, ...rest] = orders
	const keys: Array<OrderKey> = []
	for (const [i, k] of first.keys.entries()) {
		const shared =
			heading.some((c) => c.name === k.column) && rest.every((o) => holdsKeyAt(o.keys, i, k))
		if (!shared) {
			break
		}
		keys.push(k)
	}
	return { keys }
}

/**
 * The order of rows of one heading group: a take's or an ordered result's anywhere but over a heterogeneous union, which
 * only a delivery reads (ir/dag.ts deliverySpine), each heading group in a statement of its own.
 */
export const soleOrder = (orders: GroupOrders): CompletedOrder => {
	const [only, ...more] = orders
	if (more.length > 0) {
		defect("the order of rows of one heading group, read over a heterogeneous union")
	}
	return only
}

/** A positive literal or the name of an integer parameter. */
export type TakeBound =
	| { readonly kind: "literal"; readonly k: bigint }
	| { readonly kind: "param"; readonly param: ParamId }

/**
 * A column of a semi- or anti-join's left paired with one of its right by the native equality of the left's carrier: a
 * conjunct of its condition (logical/join-condition.ts pairOf) read as the two columns it equates.
 */
export interface ColumnPair {
	readonly left: FieldName
	readonly right: FieldName
}

export interface VarDecl {
	readonly id: VarId
	/** The column name the variable has in the region's heading. */
	readonly name: FieldName
	readonly type: ScalarType
}

/**
 * What the references a node holds are in one form of a DAG: its data edges (`node`), its expressions (`expr`), its
 * region's references to the region's own variables (`var`), and its metadata (`meta`).
 *
 * - A RelNode (LiveRefs) holds its inputs, its expressions and its variables themselves, and its whole metadata.
 * - A NodeSpec (SpecRefs) is a RelNode as a builder states it: no identifier, and only the metadata it claims.
 * - A TableNode (TableRefs) is the outside form a table keyed by identifier holds (dag.ts toTable): every reference an
 *   identifier.
 * - An EditNode (EditRefs) is the node a rewrite edits in place: its inputs are the editor's cells.
 * - A fold step reads a node with each input replaced by that input's value (ValueRefs).
 *
 * A node's sub-structures (an occurrence, a heading group, a correlation, an aggregate, a producer call) are generic over
 * exactly the references they hold, never over the whole bundle: two forms that agree on those references hold one and
 * the same sub-structure type (a correlation, which holds an expression, is the same in a live, a stated and an edited
 * node), so restating a node in another form never meets a sub-structure typed apart by a reference it does not hold.
 */
export interface RefKinds {
	readonly node: unknown
	readonly expr: unknown
	readonly var: unknown
	readonly meta: unknown
}

export interface LiveRefs {
	readonly node: RelNode
	readonly expr: ScalarExpr
	readonly var: VarDecl
	readonly meta: NodeMeta
}

export interface SpecRefs {
	readonly node: RelNode
	readonly expr: ScalarExpr
	readonly var: VarDecl
	readonly meta: MetaSpec
}

export interface TableRefs {
	readonly node: NodeId
	readonly expr: ExprId
	readonly var: VarId
	readonly meta: NodeMeta
}

export interface EditRefs {
	readonly node: Cell
	readonly expr: ScalarExpr
	readonly var: VarDecl
	readonly meta: MetaSpec
}

export interface ValueRefs<A> {
	readonly node: A
	readonly expr: ScalarExpr
	readonly var: VarDecl
	readonly meta: NodeMeta
}

/**
 * A node of any form, read for its data edges alone (EdgeRefs) or its expressions alone (ExprRefs): a reader generic over
 * the form (edgesOf, exprsOf) takes that one reference as its type parameter, every other reference whatever the form
 * holds. A kind that holds that reference holds it in its own fields (an input, an occurrence's source; a predicate, a
 * correlation's expression), so the reader infers it from the node it is handed, of whichever form: a live or tabled node
 * as well as a stated, edited or folded one.
 */
interface EdgeRefs<N> extends RefKinds {
	readonly node: N
}

interface ExprRefs<E> extends RefKinds {
	readonly expr: E
}

/**
 * A heading column held equal to an outer expression, a parameter or a correlated outer variable: a restriction of
 * the rows a Take ranks in each evaluation, which fixes the column there.
 */
export interface CorrelationOver<E> {
	readonly column: FieldName
	readonly expr: E
}
export type Correlation = CorrelationOver<ScalarExpr>

/**
 * A source a region reads. Every source column neither bound nor fixed is an existential witness, whose value the region
 * never observes.
 */
export interface OccurrenceOver<N, E, V> {
	readonly id: OccurrenceId
	readonly source: N
	/** Source columns bound to the region's variables. One variable in two bindings expresses equality. */
	readonly bindings: ReadonlyArray<{ readonly column: FieldName; readonly var: V }>
	/** Source columns fixed to an expression (a literal or parameter binding). */
	readonly constants: ReadonlyArray<{ readonly column: FieldName; readonly expr: E }>
}
export type Occurrence = OccurrenceOver<RelNode, ScalarExpr, VarDecl>

export interface HeadingGroupOver<N> {
	readonly heading: Heading
	readonly arms: NonEmptyReadonlyArray<N>
}
export type HeadingGroup = HeadingGroupOver<RelNode>

/** The aggregates a Group computes: the public ones (count, sum, mean as avg, min, max) and the boolean folds. */
const aggregateFns = ["count", "sum", "avg", "min", "max", "boolAnd", "boolOr"] as const
export type AggregateFn = (typeof aggregateFns)[number]

/**
 * What a count counts (AggregateCallOver and WindowCallOver `count`): `every` row, count(*), or the rows its `predicate`
 * holds of, count(*) FILTER (WHERE predicate), R24's and R41's conditional count. Only a count is filtered: sum over no
 * row is NULL, so a conditional sum is sum(CASE WHEN p THEN x ELSE 0 END) instead.
 */
export type CountedOver<E> =
	| { readonly kind: "every" }
	| { readonly kind: "where"; readonly predicate: E }

/** A count of every row (CountedOver `every`), of any expressions. */
export const countedEvery: CountedOver<never> = { kind: "every" }

/** `c` with its predicate mapped by `f`. */
export const mapCounted = <E, F>(c: CountedOver<E>, f: (e: E) => F): CountedOver<F> =>
	c.kind === "every" ? c : { kind: "where", predicate: f(c.predicate) }

/**
 * What a count counts as every form of a node writes it (ir/dag-digest.ts digestedFields, ir/meaning-form.ts): the field
 * `filter`, its predicate, where it counts the rows one holds of, and no field where it counts every row, as no other
 * function writes one.
 */
export const countedForm = <E>(
	c: CountedOver<E>
): { readonly filter: E } | Readonly<Record<string, never>> =>
	c.kind === "every" ? {} : { filter: c.predicate }

/** A count's expressions: its predicate, where it counts the rows one holds of (CountedOver). */
const countedExprs = <E>(c: CountedOver<E>): ReadonlyArray<E> =>
	c.kind === "every" ? [] : [c.predicate]

/** An aggregate's function and its aggregated expressions, in argument order, as many as its arity; a count's what it counts. */
export type AggregateCallOver<E> =
	| { readonly fn: "count"; readonly args: readonly []; readonly counted: CountedOver<E> }
	| { readonly fn: Exclude<AggregateFn, "count">; readonly args: readonly [E] }

export type AggregateSpecOver<E> = {
	readonly name: FieldName
	/** The native aggregate overload. */
	readonly op: CatalogOpId
} & AggregateCallOver<E>
export type AggregateSpec = AggregateSpecOver<ScalarExpr>

/** Whether `a` counts every row, count(*) of no filter (CountedOver `every`). */
export const countsEveryRow = <E>(a: AggregateCallOver<E>): boolean =>
	a.fn === "count" && a.counted.kind === "every"

/** An aggregate's expressions: its arguments in order, then a count's predicate (CountedOver). */
export const aggregateExprs = <E>(a: AggregateCallOver<E>): ReadonlyArray<E> =>
	a.fn === "count" ? countedExprs(a.counted) : a.args

/** An aggregate as every form of a node writes it: a count's what it counts its form (countedForm). */
export const aggregateForm = <E>(a: AggregateSpecOver<E>) =>
	a.fn === "count"
		? { name: a.name, op: a.op, fn: a.fn, args: a.args, ...countedForm(a.counted) }
		: a

/** `a` with each of its expressions mapped by `f`, its arguments in order and then a count's predicate, keeping its arity. */
export const mapAggregateCall = <E, F>(
	a: AggregateCallOver<E>,
	f: (e: E) => F
): AggregateCallOver<F> => {
	switch (a.fn) {
		case "count":
			return { fn: a.fn, args: [], counted: mapCounted(a.counted, f) }
		case "sum":
		case "avg":
		case "min":
		case "max":
		case "boolAnd":
		case "boolOr":
			return { fn: a.fn, args: [f(a.args[0])] }
	}
}

const mapAggregate = <E, F>(a: AggregateSpecOver<E>, f: (e: E) => F): AggregateSpecOver<F> => ({
	name: a.name,
	op: a.op,
	...mapAggregateCall(a, f)
})

/**
 * Why a recursive node terminates: projection over finite carrier relations, bounded computed state, or
 * a recognized well-founded transition, with the static seen-state estimate admission records.
 */
export interface TerminationCert {
	readonly kind: "finiteCarrier" | "boundedState" | "wellFounded"
	readonly stateEstimate: bigint
	readonly premises: ReadonlyArray<Premise>
}

/**
 * What a producer computes from its arguments: the packed components of one range per group, the intersection or
 * difference of two ranges, or the range from a start to an end, two endpoints of one type.
 */
export type ProducerCallOver<E> =
	| { readonly producer: "rangePack"; readonly args: readonly [E] }
	| { readonly producer: "rangeIntersection" | "rangeDifference"; readonly args: readonly [E, E] }
	| { readonly producer: "rangeFromEnds"; readonly args: readonly [E, E] }
export type ProducerKind = ProducerCallOver<ScalarExpr>["producer"]
export type ProducerNode<P extends ProducerKind> = NodeOf<"Produce"> & { readonly producer: P }

/**
 * How many ranges a producer yields per binding of its input: an intersection and a range from its ends at most one,
 * nothing where its ranges share no point or its end is not after its start; a difference up to two; and a pack the
 * components of its group's coverage, any number, one group per value of the carried columns. A producer of at most one
 * keeps its input's keys among the carried columns; the pieces of a difference are told apart by the produced range;
 * a pack's rows are keyed by the carried columns and the component, its group's key and the disjoint components of one
 * multirange (analysis/physical/rules.ts produceProps, logical/props.ts Produce).
 */
export const piecesPerBinding = {
	rangePack: "groupComponents",
	rangeIntersection: "atMostOne",
	rangeDifference: "many",
	rangeFromEnds: "atMostOne"
} as const satisfies Readonly<Record<ProducerKind, "atMostOne" | "many" | "groupComponents">>

/**
 * A window function and its arguments, in argument order, as many as its arity: the functions R26-R28 and R41 lower to,
 * the ordinals with none, a count with what it counts (CountedOver), the running and partition aggregates (avg is
 * mean) with the aggregated value, and LEAD/LAG with their value, offset and default (R27 writes LEAD(f, 1, f)).
 */
export type WindowCallOver<E> =
	| { readonly fn: "rowNumber" | "rank" | "denseRank"; readonly args: readonly [] }
	| { readonly fn: "count"; readonly args: readonly []; readonly counted: CountedOver<E> }
	| { readonly fn: "sum" | "avg" | "min" | "max"; readonly args: readonly [E] }
	| { readonly fn: "lag" | "lead"; readonly args: readonly [E, E, E] }
export type WindowFn = WindowCallOver<unknown>["fn"]

/** A window function's expressions: its arguments in order, then a count's predicate (CountedOver). */
export const windowExprs = <E>(w: WindowCallOver<E>): ReadonlyArray<E> =>
	w.fn === "count" ? countedExprs(w.counted) : w.args

/** A window function and its arguments as every form of a node writes them: a count's what it counts its form (countedForm). */
export const windowCallForm = <E>(w: WindowCallOver<E>) =>
	w.fn === "count"
		? { fn: w.fn, args: w.args, ...countedForm(w.counted) }
		: { fn: w.fn, args: w.args }

/** `w`'s function and arguments with each expression mapped by `f`, in argument order, then a count's predicate. */
const mapWindowCall = <E, F>(w: WindowCallOver<E>, f: (e: E) => F): WindowCallOver<F> => {
	switch (w.fn) {
		case "rowNumber":
		case "rank":
		case "denseRank":
			return { fn: w.fn, args: [] }
		case "count":
			return { fn: w.fn, args: [], counted: mapCounted(w.counted, f) }
		case "sum":
		case "avg":
		case "min":
		case "max":
			return { fn: w.fn, args: [f(w.args[0])] }
		case "lag":
		case "lead":
			return { fn: w.fn, args: [f(w.args[0]), f(w.args[1]), f(w.args[2])] }
	}
}

/** One end of a ROWS frame (R41). */
export type FrameBound =
	| "unboundedPreceding"
	| { readonly preceding: bigint }
	| "currentRow"
	| { readonly following: bigint }

/** ROWS BETWEEN start AND end, always stated explicitly; ROWS is the only frame unit grizzle emits. */
export interface WindowFrame {
	readonly unit: "rows"
	readonly start: FrameBound
	readonly end: FrameBound
}

export const orderedSetFns = ["percentileDisc", "percentileCont", "mode"] as const
type OrderedSetFn = (typeof orderedSetFns)[number]

/**
 * What an attachment delivers per parent: the bare child, or an array, which alone has an order. An array's
 * order is complete, the one it states completed or, where it states none, its child's key (check/order.ts), so its
 * positions are a function of its child's facts: a sequence is a set keyed by (parent, position).
 */
export type AttachDelivery =
	| { readonly delivered: "one"; readonly order: undefined }
	| { readonly delivered: "array"; readonly order: CompletedOrder }

/** The delivered type of an attachment: an array, or the bare child. */
export type Delivered = AttachDelivery["delivered"]

/** The order of a heading ascending, column by column: total over any set of its rows, which its whole heading keys. */
export const headingOrder = (heading: Heading): CompletedOrder => ({
	keys: heading.map((c) => ({ column: c.name, dir: "asc" }))
})

/**
 * What fills an InputSet: a relation parameter the query declares and its caller binds, or an enumerated member slot of
 * a write, filled from the normalized facts the write puts into `relation`, each a placeholder of the statement; the
 * row a write filter's membership is asked at, exactly one fact, whose values the membership's caller names
 * (ir/desc.ts RowSourceDesc), which no placeholder carries; or a relation parameter its ChangeSet binds to a query
 * (ChangeSetDesc `boundRows`), an input of the call evaluated once, before the first stratum of the part it was bound
 * on, into the carrier every statement that reads it reads (`bound`), which no placeholder carries either.
 */
export type InputSetInput =
	| PlaceholderInput
	| { readonly kind: "row" }
	| { readonly kind: "bound"; readonly param: ParamId }

/** An InputSet input a placeholder of the statement carries: a declared relation parameter or a write's member slot. */
export type PlaceholderInput =
	| { readonly kind: "declared"; readonly param: ParamId }
	| { readonly kind: "member"; readonly slot: ParamId; readonly relation: string }

/** The placeholders an InputSet's input reads: a placeholder input's one, none for a row or a bound relation parameter. */
const inputPlaceholders = (input: InputSetInput): ReadonlyArray<ParamId> => {
	switch (input.kind) {
		case "declared":
		case "member":
			return [inputSetPlaceholder(input)]
		case "row":
		case "bound":
			return []
	}
}

/**
 * The placeholder id a placeholder input reads: its declared parameter or its member slot. For readers that name the
 * placeholder (a premise, a key identity); the lowering switches on the input itself.
 */
export const inputSetPlaceholder = (input: PlaceholderInput): ParamId =>
	input.kind === "declared" ? input.param : input.slot

interface NodeCommon<R extends RefKinds> {
	readonly heading: Heading
	readonly meta: R["meta"]
	/** Where the node was authored, or undefined for a node no Description node stands behind. */
	readonly loc: SourceLoc | undefined
}

interface BaseOf<R extends RefKinds, Kind extends BaseRelationKind> extends NodeCommon<R> {
	readonly kind: "Base"
	readonly relation: string
	readonly occurrence: OccurrenceId
	/** The key the node is read by: an ordinary relation's primary key; a view's whole heading, until evidence that
	 * admits its own keys restates it (logical/annotate.ts). */
	readonly primaryKey: DeclaredKey
	/** Every additional declared key, or a view's other keys once restated. */
	readonly keys: ReadonlyArray<DeclaredKey>
	/** In a role's program every Base reads the role's view of that name. */
	readonly relationKind: Kind
	/**
	 * The dependencies its fields hold (ir/keys.ts ContainedDependency), which the checker stamps from the checked
	 * schema's reading of the relation: an ordinary relation's, its declared containments give it (ir/law.ts RelationInfo
	 * determined); a view's, its definition draws its columns from a relation whose key determines them (ir/keys.ts
	 * ViewRead determined).
	 */
	readonly determined: ReadonlyArray<ContainedDependency>
	/**
	 * The fields that hold its unit's key, its rows at them one unit's (ir/unit.ts coversUnit): an ordinary relation's,
	 * the fields of its primary key the checker stamps from the checked schema's reading of the relation (ir/law.ts
	 * RelationInfo unit); a view's, the unit key its definition proves of its heading (ir/keys.ts ViewRead unit), so a
	 * stored derivation is read at its unit as its definition would be; none where its rows are no one unit's.
	 */
	readonly unit: ReadonlyArray<FieldName>
}

/**
 * A Base over an ordinary relation's table, keyed by its declared keys. `generated` holds its relation's generated
 * fields each with the fields its generation reads, those that determine it (ir/keys.ts GeneratedRead), and `digests`
 * each text field of its relation with the field that holds its SHA-256 (ir/law.ts textDigestsOf), both of which the
 * checker stamps from the checked schema's reading of the relation (ir/law.ts RelationInfo generated, digests).
 * `digests` is the relation's whole however a narrowing keeps the heading: a read that binds a text by equality binds
 * the digest its table holds beside it (sql/bind.ts owedEqualities), whether or not the node reads the digest field.
 */
export interface StoredBase<R extends RefKinds> extends BaseOf<R, "relation"> {
	readonly generated: ReadonlyArray<GeneratedRead>
	readonly digests: ReadonlyArray<TextDigest>
}

/** A text field of a stored relation (`text`) with the field that holds its SHA-256 (`digest`, ir/law.ts textDigestsOf). */
export interface TextDigest {
	readonly text: FieldName
	readonly digest: FieldName
}

/**
 * A Base over a view: a stored derived relation's table, or a role's world relation, a plain view. `view` holds
 * the keys its definition proves, narrowest first, with what each rests on, which the checker stamps from the checked
 * schema's analysis of the view (analysis/schema.ts): a derived relation's inherited keys, resting on its view's unique
 * indexes, or a world relation's, resting on its definition's proof.
 */
export interface ViewBase<R extends RefKinds> extends BaseOf<R, "derived" | "world"> {
	readonly view: ReadonlyArray<ViewKey>
}

export type Base<R extends RefKinds> = StoredBase<R> | ViewBase<R>

/** A Base as a source states it, before the builder places it (its `loc` and its metadata). */
type BaseFields<B> = Omit<B, "loc" | "meta">

/**
 * A fresh scan of an ordinary relation's table (StoredBase), keyed by its declared keys' names (`keys`, its primary
 * key's first: ir/law.ts relationKeyNames), generated, digested, unit-keyed and determined as its relation's checked
 * reading states, over `heading`, at the occurrence `occurrence`: the one Base a query's relation source and the
 * theory's relation source read it by (check/checker.ts source, analysis/theory/build.ts source).
 */
export const relationBase = (
	relation: {
		readonly name: string
		readonly generated: ReadonlyArray<GeneratedRead>
		readonly digests: ReadonlyMap<FieldName, FieldName>
		readonly unit: ReadonlyArray<FieldName>
		readonly determined: ReadonlyArray<ContainedDependency>
	},
	[primaryKey, ...keys]: NonEmptyReadonlyArray<DeclaredKey>,
	heading: Heading,
	occurrence: OccurrenceId
): BaseFields<StoredBase<SpecRefs>> => ({
	kind: "Base",
	relation: relation.name,
	occurrence,
	primaryKey,
	keys,
	relationKind: "relation",
	generated: relation.generated,
	digests: Array.from(relation.digests, ([text, digest]) => ({ text, digest })),
	unit: relation.unit,
	determined: relation.determined,
	heading
})

/**
 * A fresh scan of a view (ViewBase) of kind `kind` as its read states it (ir/keys.ts ViewRead): keyed by its whole
 * heading, carrying the keys its definition proves and the dependencies and unit it draws, at the occurrence
 * `occurrence`: the one Base a stored derived relation's or a world relation's source reads it by.
 */
export const viewBase = (
	relation: string,
	kind: "derived" | "world",
	read: ViewRead,
	occurrence: OccurrenceId
): BaseFields<ViewBase<SpecRefs>> => ({
	kind: "Base",
	relation,
	occurrence,
	primaryKey: mapNonEmpty(read.heading, (c) => c.name),
	keys: [],
	relationKind: kind,
	view: read.keys,
	determined: read.determined,
	unit: read.unit,
	heading: read.heading
})

export interface Closed<R extends RefKinds> extends NodeCommon<R> {
	readonly kind: "Closed"
	readonly closed: string
	readonly rows: ReadonlyArray<ReadonlyArray<TypedLiteral>>
}

/**
 * The literal of a closed fact's row at `position` of its heading: the one site of the fact that a closed relation's
 * facts are rows rectangular over its heading, the rows a Closed node holds and the theory's closed relations
 * (ClosedTheoryRelation) alike. Every row is built by mapping the heading, and a row's width
 * is a runtime length that no TypeScript type of an array relates to another array's, so a short row is a defect.
 */
export const closedCell = (row: ReadonlyArray<TypedLiteral>, position: number): TypedLiteral => {
	const literal = row[position]
	if (literal === undefined) {
		defect(`a Closed row holds a literal at heading position ${position}`)
	}
	return literal
}

/**
 * The one primitive a literal of its kind is known by, which canonical equality compares as itself and a Set as
 * itself: an integer, a finite float (whose -0 is a floatSpecial, so no float is -0 or NaN), a non-finite float's name,
 * a boolean, a text, a uuid, a digest's text, a handle; undefined for a kind whose value is a record or a list, which
 * its canonical text knows.
 */
const primitiveOf = (literal: TypedLiteral): bigint | number | boolean | string | undefined => {
	switch (literal.kind) {
		case "int":
		case "float":
		case "floatSpecial":
		case "bool":
		case "text":
		case "uuid":
		case "sha256":
		case "sortKey":
			return literal.value
		case "handle":
			return literal.handle
		case "numeric":
		case "money":
		case "date":
		case "inet":
		case "cidr":
		case "handles":
		case "range":
		case "vector":
		case "pattern":
			return undefined
	}
}

/** Whether `set` lacked `item`, which it holds after. */
const added = <A>(set: Set<A>, item: A): boolean => set.size !== set.add(item).size

/**
 * The values of the column at `position` of closed facts' rows (a ClosedTheoryRelation's `values`, at its field's
 * position): each distinct literal once, by canonical equality, in the order the rows first hold it, a literal of a
 * primitive kind known by its kind and its primitive (primitiveOf), any other by its canonical text. A closed relation's
 * payload read takes one of them wherever it finds a row, so they are every value it can take. Each row costs a lookup
 * of its primitive, where it cost its literal's canonical text: over edullm's QTI schema (qti-pie 1bf7dcc) 119,014
 * cells, 112,745 of them handles, whose texts took 216 ms a lawsOf.
 */
export const closedValues = (
	rows: ReadonlyArray<ReadonlyArray<TypedLiteral>>,
	position: number
): ReadonlyArray<TypedLiteral> => {
	const primitives = new Map<TypedLiteral["kind"], Set<bigint | number | boolean | string>>()
	const texts = new Set<string>()
	const values: Array<TypedLiteral> = []
	for (const row of rows) {
		const literal = closedCell(row, position)
		const primitive = primitiveOf(literal)
		const unseen =
			primitive === undefined
				? added(texts, canonicalTextOf(literal))
				: added(
						primitives.getOrInsertComputed(literal.kind, () => new Set()),
						primitive
					)
		if (unseen) {
			values.push(literal)
		}
	}
	return values
}

/** A closed relation as a served file carries it: its heading's names, its key's width, and its rows in heading order. */
export interface ClosedRows {
	readonly heading: ReadonlyArray<{ readonly name: FieldName }>
	readonly key: number
	readonly rows: ReadonlyArray<ReadonlyArray<TypedLiteral>>
}

/**
 * A closed relation indexed for the host's reads of it (runtime/write/fill.ts closedLeaf), beside its rows as a served
 * file carries them (`closed`): its heading's names, each
 * row in heading order by its key, and each key's prefix short of its last field by the handles of the last that
 * complete it. A key is the tuple of its fields' host values, each a closed id's handle, a text a map compares by
 * content, so a key is its values themselves, never one text joined from them.
 */
export interface IndexedClosed {
	readonly closed: ClosedRows
	readonly heading: ReadonlyArray<{ readonly name: FieldName }>
	readonly rows: ReadonlyTupleMap<ReadonlyArray<unknown>, ReadonlyArray<TypedLiteral>>
	readonly completions: ReadonlyTupleMap<ReadonlyArray<unknown>, ReadonlySet<string>>
}

/**
 * The closed relations an installation's evaluators read, by name, each indexed for the host's reads of it
 * (`IndexedClosed`): where a write compiles, its schema's (analysis/schema.ts closedTableOf), each relation's index made
 * once where the schema is checked (check/schema.ts ClosedRelation `host`); where a served login loads, its file's, each
 * once (served/forms.ts ServedFile closed).
 */
export type ClosedTable = ReadonlyMap<string, IndexedClosed>

/** The literals of a Closed node's column at `position` of its heading, one per row in row order. */
export const closedColumn = <R extends RefKinds>(
	node: Closed<R>,
	position: number
): ReadonlyArray<TypedLiteral> => node.rows.map((row) => closedCell(row, position))

/** A Closed node's rows in row order, each its cells paired with their heading columns in heading order. */
export const closedRows = <R extends RefKinds>(
	node: Closed<R>
): ReadonlyArray<
	ReadonlyArray<{ readonly column: HeadingColumn; readonly literal: TypedLiteral }>
> =>
	node.rows.map((row) =>
		node.heading.map((column, position) => ({ column, literal: closedCell(row, position) }))
	)

/** A context by its declared name: at most one row, the session's claims read through the heading's types. */
export interface Context<R extends RefKinds> extends NodeCommon<R> {
	readonly kind: "Context"
	readonly context: string
}

export interface InputSet<R extends RefKinds> extends NodeCommon<R> {
	readonly kind: "InputSet"
	readonly input: InputSetInput
}

/**
 * A side of a ChangeSet's delta of a relation: the facts it made present (`added`), those it made absent (`removed`),
 * and the stored facts its insertions met at their arbiter key and did not refuse (`met`).
 */
export type DeltaSide = "added" | "removed" | "met"

/**
 * The rows a Delta reads: a read-back's netted side (`netted`), the relation's final state minus its initial state or
 * the reverse, read where the whole write's state is (write/schedule/plan.ts placeReadBacks: a read-back rides the one
 * statement that makes every side it names whole only where no statement at or after it writes a relation it reads as
 * state, and runs after the last stratum otherwise), keyed by its relation's declared keys, the primary key first (an
 * ordinary relation's; none for a world relation, whose keys are its definition's); or a rule probe's row images
 * (`images`), each statement's image of a row it wrote, several of one key where statements rewrote a row, keyed by
 * none, read mid-write.
 */
export type DeltaRows =
	| { readonly kind: "netted"; readonly keys: ReadonlyArray<DeclaredKey> }
	| { readonly kind: "images" }

/** The keys a Delta's rows are keyed by: a netted side's, none of row images. */
export const deltaRowKeys = (rows: DeltaRows): ReadonlyArray<DeclaredKey> =>
	rows.kind === "netted" ? rows.keys : []

export interface Delta<R extends RefKinds> extends NodeCommon<R> {
	readonly kind: "Delta"
	readonly relation: string
	readonly side: DeltaSide
	readonly rows: DeltaRows
}

export interface MatchRegion<R extends RefKinds> extends NodeCommon<R> {
	readonly kind: "MatchRegion"
	readonly scope: ScopeId
	readonly vars: ReadonlyArray<VarDecl>
	readonly occurrences: ReadonlyArray<OccurrenceOver<R["node"], R["expr"], R["var"]>>
	readonly equalities: ReadonlyArray<{ readonly a: R["var"]; readonly b: R["var"] }>
	readonly correlated: ReadonlyArray<{ readonly var: R["var"]; readonly expr: R["expr"] }>
}

/**
 * The nodes local to a region, which its own expressions read by column: the region itself (its variables) and each of
 * its occurrences' sources (a correlation or constant reading another occurrence's row). Every other node an expression
 * of the region reads is an outer row's, one value for each evaluation of the region.
 */
export const regionLocals = (region: {
	readonly id: NodeId
	readonly occurrences: ReadonlyArray<{ readonly source: { readonly id: NodeId } }>
}): ReadonlySet<NodeId> => new Set([region.id, ...region.occurrences.map((o) => o.source.id)])

export interface Filter<R extends RefKinds> extends NodeCommon<R> {
	readonly kind: "Filter"
	readonly input: R["node"]
	readonly pred: R["expr"]
}

/**
 * A step of a navigation (analysis/theory/query.ts navigate): its input's rows, unchanged, read apart from every other
 * relation the query reads. A rule trigger's probe is one chain of steps, each reading one relation by the columns the
 * steps before it bound, which its input reads as outer values, so the steps' order is the chain's and no estimate the
 * planner makes can reorder them or join two of them at once. Every lowering prints it as a subquery PostgreSQL never
 * pulls up into the query that reads it (lower/conservative/step), and no rewrite merges it with its reader or its input.
 */
export interface Step<R extends RefKinds> extends NodeCommon<R> {
	readonly kind: "Step"
	readonly input: R["node"]
}

export interface ProjectSet<R extends RefKinds> extends NodeCommon<R> {
	readonly kind: "ProjectSet"
	readonly input: R["node"]
	readonly out: ReadonlyArray<{ readonly name: FieldName; readonly expr: R["expr"] }>
}

/**
 * The rows of `left` some row of `right` meets, each as often as `left` holds it: a row meets it where a row of `right`
 * holds every conjunct of `on` beside it. Its condition is one predicate over both sides, as its conjuncts: each reads
 * columns of `left` and of `right` alone (dag.ts relNode), an equality of a column of each among them as any other
 * (logical/join-condition.ts pairOf), so a theta conjunct, `r.allen(b.during, ALLEN.intersects, a.during)`, conditions
 * it as an equality does; none meets every row. It costs an EXISTS's work, never a join's: at most one row for each
 * left row, the right read for each only until a row meets it, and no pair of rows kept.
 */
export interface SemiJoin<R extends RefKinds> extends NodeCommon<R> {
	readonly kind: "SemiJoin"
	readonly left: R["node"]
	/**
	 * A node no expression of whose subtree reads a column of the semi-join's left from outside, a node that reads the
	 * left as its own input reading its rows whole, so the right side is one relation per evaluation of the semi-join
	 * and its dependencies hold there, at the left columns paired with theirs too (ir/keys.ts pairedKeeps,
	 * logical/props.ts and the key kernel's paired rule). Every construction takes it from semiJoinRight, which reads
	 * the subtree, and a structural map keeps it (mapNode): its image of a node is a form of the same node, which reads
	 * what the node reads. An anti-join's right side may read its left: a negation reads the rule's variables
	 * (check/checker.ts #negation). The tests' validator checks the rule over every DAG ("a semi-join's right side
	 * reads nothing of its left").
	 */
	readonly right: R["node"]
	readonly on: ReadonlyArray<R["expr"]>
}

/** The references a semi-join's right side is read through: a node's expressions, and the nodes it reads as inputs. */
interface SideRefs<V> extends RefKinds {
	readonly node: V
	readonly expr: ScalarExpr
}

/** A form of node a semi-join is built over, read one way: each vertex's node and its label (a built node, a cell). */
export interface SideReading<V> {
	readonly node: (vertex: V) => NodeOver<SideRefs<V>>
	readonly label: (vertex: V) => NodeId
}

/** Built nodes as a semi-join's sides are read: each node itself, by its label. */
export const builtSides: SideReading<RelNode> = { node: (n) => n, label: (n) => n.id }

/**
 * `right` as the right side of a semi-join of `left`, where no expression of its subtree reads a column of `left` from
 * outside (SemiJoin `right`), as a correlated read does; undefined where one does. A node of the subtree that reads `left`
 * as its own input reads its rows, the relation it is, as a semi-join's condition reads its two sides: that reads no
 * left row of the semi-join.
 */
export const semiJoinRight = <V>(reading: SideReading<V>, left: V, right: V): V | undefined => {
	const read = reading.label(left)
	const seen = new Set<V>([right])
	for (const vertex of seen) {
		const node = reading.node(vertex)
		const inputs = inputsOf(node)
		if (
			!inputs.some((input) => reading.label(input) === read) &&
			exprsOf(node).some((e) => e.deps.nodes.includes(read))
		) {
			return undefined
		}
		for (const input of inputs) {
			seen.add(input)
		}
	}
	return right
}

/**
 * The rows of `left` no row of `right` meets: a semi-join's opposite, its condition the same one predicate over both
 * sides as its conjuncts (SemiJoin), each reading columns of `left` and of `right` alone.
 */
export interface AntiJoin<R extends RefKinds> extends NodeCommon<R> {
	readonly kind: "AntiJoin"
	readonly left: R["node"]
	readonly right: R["node"]
	readonly on: ReadonlyArray<R["expr"]>
}

/**
 * The rows of `left`, each once and as it is, beside one more column, `mark`, a total bool: true where some row of
 * `right` meets the row as a semi-join's condition does (SemiJoin), false where none does. It is an existence read as a
 * value, `r.exists(source, bindings)` in a head or inside a filter's scalar expression, its disjunction among them, an
 * `r.not` there its twin's mark negated (check/checker.ts), never a filter itself: it drops no row, so no fact of
 * `right` holds of a left row, and it carries none of right's dependencies onto left's columns, which a semi-join's
 * kept rows earn (ir/keys.ts pairedKeeps); its own fact is that the left columns its condition reads determine `mark`
 * (logical/props.ts). Its right side is a semi-join's (SemiJoin `right`, built by semiJoinRight): one relation per evaluation, read through the
 * same index request an EXISTS is (sql/requests.ts), so an unserved probe is the missed index the plan refuses. It
 * costs an EXISTS's work for each left row.
 */
export interface MarkJoin<R extends RefKinds> extends NodeCommon<R> {
	readonly kind: "MarkJoin"
	readonly left: R["node"]
	readonly right: R["node"]
	readonly on: ReadonlyArray<R["expr"]>
	readonly mark: FieldName
}

/**
 * The columns a union's keys tell its arms apart by (logical/props.ts chosenTelling). Every builder leaves them
 * unchosen, and the union's first logical analysis chooses them: the fewest columns every arm fixes to one literal, the
 * first in heading order, that tell every two arms apart. It restates the union with them (logical/annotate.ts), so the
 * checker's completion of an order over a key of the union (check/complete.ts) and every later analysis read one
 * choice. Every rewrite keeps them. One that makes a telling column constant leaves them valid, a constant still
 * telling the arms apart; one that makes a further column a literal in every arm (a self-join removal fixing column2)
 * leaves them as chosen, where choosing again would take that column and drop the key an order was completed on. A
 * choice is no fact of the rows, so a digest reads a union without it (ir/dag-digest.ts digestedFields). A
 * heterogeneous union's heading groups hold none of their own, so each analysis chooses a group's again
 * (logical/props.ts groupProps).
 */
export type Telling = { readonly kind: "unchosen" } | ChosenTelling

/** A union's telling columns as its analysis chose them (Telling): none where no columns tell its arms apart. */
export interface ChosenTelling {
	readonly kind: "chosen"
	readonly columns: ReadonlyArray<FieldName>
}

/** A union's telling columns as every builder states them (Telling), for its first analysis to choose. */
export const unchosen: Telling = Object.freeze({ kind: "unchosen" })

export interface Union<R extends RefKinds> extends NodeCommon<R> {
	readonly kind: "Union"
	readonly groups: NonEmptyReadonlyArray<HeadingGroupOver<R["node"]>>
	/** Columns present in every arm and bound to a literal there; required when there are several groups. */
	readonly discriminant: ReadonlyArray<FieldName>
	/** The columns its keys tell its arms apart by (Telling). */
	readonly telling: Telling
}

/** Every arm of every group of a union, in order: a union has a group and a group an arm. */
export const unionArms = <N>(
	groups: NonEmptyReadonlyArray<HeadingGroupOver<N>>
): NonEmptyReadonlyArray<N> => {
	const [first, ...rest] = groups
	const [head, ...tail] = first.arms
	return [head, ...tail, ...rest.flatMap((g) => g.arms)]
}

export interface Intersect<R extends RefKinds> extends NodeCommon<R> {
	readonly kind: "Intersect"
	readonly left: R["node"]
	readonly right: R["node"]
}

export interface Difference<R extends RefKinds> extends NodeCommon<R> {
	readonly kind: "Difference"
	readonly left: R["node"]
	readonly right: R["node"]
}

export interface Take<R extends RefKinds> extends NodeCommon<R> {
	readonly kind: "Take"
	readonly input: R["node"]
	/** One completed order per heading group of its input, in group order (GroupOrders). */
	readonly orders: GroupOrders
	readonly bound: TakeBound
	/** Each evaluation ranks only the input rows that satisfy every correlation; none restricts nothing. */
	readonly correlation: ReadonlyArray<CorrelationOver<R["expr"]>>
}

/**
 * What a fold reads: its complete bound tuple B and the proof that B holds a key of every fact its input matches, so
 * the input holds exactly one row per value of B and each contribution is one keyed row, never one of a projection's
 * repeats. The checker states it only when every match of the rule binds, by a variable, a parent variable or a
 * constant, every field of one key of its source, and refuses the fold (FoldOverProjection) otherwise. A rewrite that
 * folds a factor the fold reads nothing of into its count (R02.factorizedFold) names that count among the repeats: each
 * input row then stands for as many contributions as the product of its repeats.
 */
export interface FoldInput {
	/** B: every column of the input but the hidden equality variables, the bindings omitted from the head included. */
	readonly columns: KeySet
	/** Each matched fact the input reads, by its occurrence, with the key of its source whose every field B holds. */
	readonly keyed: ReadonlyArray<KeyedOccurrence>
	/**
	 * Columns of B, each a count bound by an occurrence of a source of one row (its keyed entry has the empty key), so
	 * it holds one value across the input: each input row stands for the product of their values many contributions to
	 * every aggregate. Empty unless R02.factorizedFold folded a factor away.
	 */
	readonly repeats: ReadonlyArray<FieldName>
}

/**
 * A matched fact a fold reads once: its occurrence and the key of its source the match binds whole, the empty key for
 * a context's one fact and the whole heading for a source keyed by nothing narrower.
 */
export interface KeyedOccurrence {
	readonly occurrence: OccurrenceId
	readonly key: KeySet
}

/** An aggregate's value over no row, its identity (ir/monoid.ts aggregateIdentity), under its result column. */
export interface AggregateIdentity {
	readonly name: FieldName
	readonly value: TypedLiteral
}

/**
 * The rows a fold delivers: one for each group its input holds (`groups`), so none over no row; or exactly one each
 * time it is evaluated (`total`): its group at its keys' outer values (`keys`, one per key column, in the fold's key
 * order, each the parent's column of the key's parent slot, check/checker.ts #foldOver), every key that value, so
 * fixed at each evaluation and read from the scope the fold stands in, never from its input, which may hold no row
 * there; and each aggregate its fold over the input's rows whose key columns hold those values or, over none, its
 * identity, which the arm states for every aggregate. A total fold is an attachment's child's, so a count or a sum of
 * a parent's child rows is one row at each parent, its zero where the parent has none, whatever a rewrite makes of its
 * input. Its input reads no parent value through its keys: it holds every key's rows, the group at a key read from it
 * at each evaluation, or every group derived at once and joined to the parents, each parent with none given the
 * identities there (lower/shapes/attach pipelinedAttachment `whole`).
 */
export type FoldOverOf<E> =
	| { readonly kind: "groups" }
	| {
			readonly kind: "total"
			readonly keys: ReadonlyArray<CorrelationOver<E>>
			readonly identities: NonEmptyReadonlyArray<AggregateIdentity>
	  }
export type FoldOver = FoldOverOf<ScalarExpr>

export interface Group<R extends RefKinds> extends NodeCommon<R> {
	readonly kind: "Group"
	readonly input: R["node"]
	readonly bound: FoldInput
	readonly keys: KeySet
	readonly over: FoldOverOf<R["expr"]>
	readonly aggs: ReadonlyArray<AggregateSpecOver<R["expr"]>>
}

export type Produce<R extends RefKinds> = NodeCommon<R> & {
	readonly kind: "Produce"
	readonly input: R["node"]
	/** Input columns carried to each produced fact. */
	readonly carried: ReadonlyArray<FieldName>
	readonly out: FieldName
} & ProducerCallOver<R["expr"]>

export interface Recursive<R extends RefKinds> extends NodeCommon<R> {
	readonly kind: "Recursive"
	readonly name: string
	readonly base: R["node"]
	readonly step: R["node"]
	/** The SelfRef node the step reads. */
	readonly self: R["node"]
	readonly termination: TerminationCert
	/**
	 * The origin fields: the state-heading columns that carry the originating seed or parent identity through
	 * the recursion when traversals are batched, such as an attached recursive child seeded from the parent-key
	 * recordset; empty when nothing is batched. Separate seeds'
	 * traversals never merge, because these columns are part of the deduplicated state.
	 */
	readonly origin: KeySet
}

/**
 * The feedback reference of a Recursive, read only inside its step: it names the Recursive, which is built after it
 * (DagBuilder.reserve), so the name is the only back edge, and no traversal follows it.
 */
export interface SelfRef<R extends RefKinds> extends NodeCommon<R> {
	readonly kind: "SelfRef"
	readonly recursive: NodeId
}

export interface ApproximateNearest<R extends RefKinds> extends NodeCommon<R> {
	readonly kind: "ApproximateNearest"
	readonly source: R["node"]
	/** The cosine-distance column the candidates are selected by. */
	readonly score: FieldName
	/** The requested result bound, a take's (TakeBound): a positive literal of int4's range, or an int4 parameter. */
	readonly take: TakeBound
	readonly params: ReadonlyArray<ParamId>
	readonly sealed: true
}

export interface OrderedResult<R extends RefKinds> extends NodeCommon<R> {
	readonly kind: "OrderedResult"
	readonly input: R["node"]
	/** One completed order per heading group of its input, in group order (GroupOrders). */
	readonly orders: GroupOrders
}

export type Attach<R extends RefKinds> = NodeCommon<R> & {
	readonly kind: "Attach"
	readonly parent: R["node"]
	readonly child: R["node"]
	readonly name: FieldName
	/** Parent heading columns equated with child heading columns. */
	readonly correlation: ReadonlyArray<{ readonly parent: FieldName; readonly child: FieldName }>
	/**
	 * The delivered type the template's analysis judges (logical/annotate.ts LogicalAnalysis judged), under the context it
	 * runs in: what the reader delivers, as TypeScript types it. It is the analysis's, kept apart from `delivered`, the
	 * lowering's claim, which may be wider, and out of the DAG's digest (dag.ts digestedFields), since no SQL reads it.
	 * The checker states its own claim, an array, until the analysis judges it.
	 */
	readonly judged: Delivered
} & AttachDelivery

export interface Forbid<R extends RefKinds> extends NodeCommon<R> {
	readonly kind: "Forbid"
	readonly lawId: LawId
	readonly violation: R["node"]
}

/** A window function over its input (WindowCallOver), its function and arguments beside its frame. */
export type Window<R extends RefKinds> = WindowOver<R> & WindowCallOver<R["expr"]>

interface WindowOver<R extends RefKinds> extends NodeCommon<R> {
	readonly kind: "Window"
	readonly input: R["node"]
	readonly partition: KeySet
	/** Empty for a partition aggregate over the whole partition (R28: COUNT(*) OVER (PARTITION BY key)). */
	readonly order: CompletedOrder
	/** The native function or aggregate overload. */
	readonly op: CatalogOpId
	/** The ROWS frame, or undefined for the function's default frame. */
	readonly frame: WindowFrame | undefined
	readonly out: FieldName
	/** The rewrite that produced the node (R26-R31, R41). */
	readonly rule: string
}

export interface OrderedSetAggregate<R extends RefKinds> extends NodeCommon<R> {
	readonly kind: "OrderedSetAggregate"
	readonly input: R["node"]
	readonly keys: KeySet
	readonly fn: OrderedSetFn
	/** The native aggregate overload; several fractions use the array overload. */
	readonly op: CatalogOpId
	/** WITHIN GROUP (ORDER BY value): exactly one key, the ordered value. */
	readonly order: CompletedOrder
	/**
	 * One double precision fraction per output for the percentiles, subscripted from the array overload into
	 * the outputs in order; none for mode.
	 */
	readonly fractions: ReadonlyArray<R["expr"]>
	readonly outs: ReadonlyArray<FieldName>
	readonly rule: string
}

/** A value argument of a call: an expression of the scope the call stands in, of the argument's declared type `type`. */
export interface CallValueOver<E> {
	readonly expr: E
	readonly type: ScalarType
}

/**
 * An argument of a call, in its function's parameters' order, its arguments' names' code point order: a value, an
 * expression of the scope the call stands in, of the argument's declared type `type`; or rows, a node whose heading
 * holds the argument's heading's fields, passed as an array of the heading's row type, each element its fields in
 * `columns`' order, the heading's, its row type's attributes', each of its declared type.
 */
export type CallArg<R extends RefKinds> =
	| ({ readonly kind: "value"; readonly name: string } & CallValueOver<R["expr"]>)
	| {
			readonly kind: "rows"
			readonly name: string
			readonly rows: R["node"]
			readonly columns: NonEmptyReadonlyArray<HeadingColumn>
	  }

/**
 * grizzle's splits of a text into rows, each a source a rule matches (CallFunctionOver `split`), each by its kind, of
 * the texts its kind reads (SplitCallOver):
 *
 * - `tokens`, a whitespace-separated list's tokens (r.tokens): the text collapsed and split at its spaces, each token
 *   at its place from 0, under `tokensHeading`, none of a text of whitespace alone (XML Schema's empty list).
 * - `pieces`, the text split at each occurrence of `separator`, one Unicode scalar value but U+0000 (r.split): n
 *   occurrences give n + 1 pieces, each at its place from 0, the empty ones kept, so the empty text is one empty piece
 *   and the text is always its pieces joined by the separator, under `piecesHeading`.
 * - `rest`, the text after its prefix (r.rest): one row, the text's code points past the prefix's, where the text
 *   starts with the prefix, and none where it does not, under `restHeading`; the empty prefix is a prefix of every
 *   text, and a text is a prefix of itself, its rest the empty text.
 * - `decodedPath`, the path a percent-encoded URI path spells (r.decodedPath, RFC 3986 §2.1 and §2.5): one row, each
 *   `%HH` its octet and every other character its own, the octets read as UTF-8, where the text spells one, and none
 *   where a `%` begins no `%HH`, the escaped octets are no UTF-8, an escape decodes to U+0000 or `/`, or a segment
 *   made of dots alone holds one written `%2E`, under `decodedPathHeading`.
 * - `resolvedWithin`, a reference's target within its base (r.resolvedWithin, RFC 3986 §5.2): one row, the target of
 *   `reference` resolved against `base` (strict, §5.2.2), where no `..` segment of the path its resolution walks climbs
 *   past that path's root, and none where one does, so a hierarchy rooted at the base holds no target of it, under
 *   `resolvedWithinHeading`.
 * - `splitLast`, the text split at the last occurrence of `separator`, one Unicode scalar value but U+0000
 *   (r.splitLast): one row, the text before that occurrence and the text after it, so the text is the two joined by
 *   the separator and the text after holds none, where the text holds the separator, and none where it does not, under
 *   `splitLastHeading`; either side may be empty, a separator at either end of the text.
 * - `srcset`, a `srcset` attribute's image candidates as the HTML Standard's "parse a srcset attribute" reads them
 *   (r.srcset, §4.8.4.3.10, scalar/regex/srcset.ts): each candidate at its place from 0, its `lead`, the ASCII
 *   whitespace and commas before it, its `url`, a run of no whitespace that starts and ends with no comma, and its
 *   `descriptor`, every character after the url to the first comma outside parentheses or the text's end, empty where
 *   the url ended with a comma, under `srcsetHeading`, none of a text of whitespace and commas alone.
 * - `srcsetTrail`, what follows a `srcset`'s last image candidate (r.srcsetTrail): one row, its ASCII whitespace and
 *   commas, the whole text where it holds no candidate, under `srcsetTrailHeading`; so each candidate's lead, url and
 *   descriptor in order, then the trail, are the text.
 *
 * The separator is the split's own, a constant of its description, never an argument: a piece, and the text after a
 * last separator, is typed as a text that holds no separator, which only a constant states (check/checker.ts
 * #splitHeading).
 */
export type TextSplit =
	| { readonly kind: "tokens" }
	| { readonly kind: "pieces"; readonly separator: string }
	| { readonly kind: "rest" }
	| { readonly kind: "decodedPath" }
	| { readonly kind: "resolvedWithin" }
	| { readonly kind: "splitLast"; readonly separator: string }
	| { readonly kind: "srcset" }
	| { readonly kind: "srcsetTrail" }

/**
 * The code point a separator split's separator is (TextSplit `pieces`, `splitLast`): its text's one Unicode scalar value, which is
 * no U+0000, PostgreSQL's text holding none; none where the text is empty, holds two code points or more, or a lone
 * surrogate.
 */
export const separatorPoint = (separator: string): number | undefined => {
	const [first, ...more] = Array.from(separator)
	const point = first?.codePointAt(0)
	return more.length === 0 && point !== undefined && isAdmittedCodePoint(point) ? point : undefined
}

/**
 * Each split's texts (TextSplit), by its kind, each a text of the scope the call stands in: a split's `text`, a rest's
 * `text` and its `prefix`, and a target within a base's `base` and `reference`.
 */
export type SplitCallOver<E> =
	| (Extract<
			TextSplit,
			{
				readonly kind: "tokens" | "pieces" | "decodedPath" | "splitLast" | "srcset" | "srcsetTrail"
			}
	  > & { readonly text: CallValueOver<E> })
	| (Extract<TextSplit, { readonly kind: "rest" }> & {
			readonly text: CallValueOver<E>
			readonly prefix: CallValueOver<E>
	  })
	| (Extract<TextSplit, { readonly kind: "resolvedWithin" }> & {
			readonly base: CallValueOver<E>
			readonly reference: CallValueOver<E>
	  })

/** A split without its texts (SplitCallOver): its kind and a separator split's separator. */
const textSplitOf = <E>(split: SplitCallOver<E>): TextSplit => {
	switch (split.kind) {
		case "pieces":
		case "splitLast":
			return { kind: split.kind, separator: split.separator }
		case "tokens":
		case "rest":
		case "decodedPath":
		case "resolvedWithin":
		case "srcset":
		case "srcsetTrail":
			return { kind: split.kind }
	}
}

/** `split` with each text's expression mapped by `f`, in the order a call passes them (callArgs). */
export const mapSplitCall = <E, F>(split: SplitCallOver<E>, f: (e: E) => F): SplitCallOver<F> => {
	const text = (v: CallValueOver<E>): CallValueOver<F> => ({ expr: f(v.expr), type: v.type })
	switch (split.kind) {
		case "pieces":
		case "splitLast":
			return { kind: split.kind, separator: split.separator, text: text(split.text) }
		case "tokens":
		case "decodedPath":
		case "srcset":
		case "srcsetTrail":
			return { kind: split.kind, text: text(split.text) }
		case "rest":
			return { kind: split.kind, text: text(split.text), prefix: text(split.prefix) }
		case "resolvedWithin":
			return { kind: split.kind, base: text(split.base), reference: text(split.reference) }
	}
}

/**
 * The function a Call reads the rows of, with its own arguments: a declared function that returns rows (Fn.rows); a
 * field of the one row a declared function returns (Fn.row), `field`, one of the row's fields `row`, in its row type's
 * attribute order, which holds rows of a heading of values; each of which PostgreSQL alone evaluates, so no host
 * evaluator reads one but through a model of the function it is given, and each of which takes its arguments, `args`,
 * by its parameters' names; one of grizzle's splits (TextSplit) of its texts (SplitCallOver), which the reference
 * evaluator evaluates as PostgreSQL does; a series of its `low` end and its `high` end, each included, each a term of an
 * integer type; or the arm `handle` of its `value`, a variant's. Every read of a field of one call of an immutable or
 * stable function at one argument tuple reads one evaluation of the call, whose row holds every field: the lowering
 * evaluates it once for all of them (lower/conservative/call).
 */
export type CallFunctionOver<R extends RefKinds> =
	| ({ readonly kind: "declared"; readonly args: ReadonlyArray<CallArg<R>> } & CalledFunction)
	| ({
			readonly kind: "field"
			readonly field: string
			readonly row: NonEmptyReadonlyArray<string>
			readonly args: ReadonlyArray<CallArg<R>>
	  } & CalledFunction)
	| { readonly kind: "split"; readonly split: SplitCallOver<R["expr"]> }
	| {
			readonly kind: "series"
			readonly low: CallValueOver<R["expr"]>
			readonly high: CallValueOver<R["expr"]>
	  }
	| {
			/**
			 * The fields of the arm `handle` of `value`, a variant's: one row, of the arm's fields in declared order, where
			 * the value's tag is that arm, none where it is another (V.arm, ir/desc.ts SourceDesc `arm`).
			 */
			readonly kind: "arm"
			readonly handle: string
			readonly value: CallValueOver<R["expr"]>
	  }

/** A function a Call reads, without its arguments: its kind's own facts (CallFunctionOver), as a form writes them. */
export type CalledForm =
	| ({ readonly kind: "declared" } & CalledFunction)
	| ({
			readonly kind: "field"
			readonly field: string
			readonly row: NonEmptyReadonlyArray<string>
	  } & CalledFunction)
	| { readonly kind: "split"; readonly split: TextSplit }
	| { readonly kind: "series" }
	| { readonly kind: "arm"; readonly handle: string }

/** `called` without its arguments (CalledForm), as every form of a node writes its function. */
export const calledForm = <R extends RefKinds>(called: CallFunctionOver<R>): CalledForm => {
	switch (called.kind) {
		case "declared":
			return {
				kind: called.kind,
				name: called.name,
				volatility: called.volatility,
				definition: called.definition
			}
		case "field":
			return {
				kind: called.kind,
				field: called.field,
				row: called.row,
				name: called.name,
				volatility: called.volatility,
				definition: called.definition
			}
		case "split":
			return { kind: called.kind, split: textSplitOf(called.split) }
		case "series":
			return { kind: called.kind }
		case "arm":
			return { kind: called.kind, handle: called.handle }
	}
}

/**
 * The names a call of grizzle's own functions passes its value arguments by, in the order it passes them: each split's
 * texts by its kind (SplitCallOver), a series' two ends, its low end and its high end, each a term of an integer type,
 * and an arm's value. A description states each by its name (ir/desc.ts SourceDesc), and every form writes each under it
 * (callArgs).
 */
export const callArgumentNames = {
	split: {
		tokens: ["text"],
		pieces: ["text"],
		rest: ["text", "prefix"],
		decodedPath: ["text"],
		resolvedWithin: ["base", "reference"],
		splitLast: ["text"],
		srcset: ["text"],
		srcsetTrail: ["text"]
	},
	series: ["low", "high"],
	arm: ["value"]
} as const satisfies {
	readonly split: { readonly [K in TextSplit["kind"]]: NonEmptyReadonlyArray<string> }
	readonly series: readonly [string, string]
	readonly arm: readonly [string]
}

/** A value argument named `name`, of a call's arguments as a form writes them (callArgs). */
const named = <R extends RefKinds>(name: string, value: CallValueOver<R["expr"]>): CallArg<R> => ({
	kind: "value",
	name,
	expr: value.expr,
	type: value.type
})

/**
 * A call's arguments as every form of a node writes them, each by its name, in the order a call passes them: a declared
 * function's and a field's its own, and each of grizzle's own functions' its values by the names it passes them by
 * (callArgumentNames).
 */
export const callArgs = <R extends RefKinds>(
	called: CallFunctionOver<R>
): ReadonlyArray<CallArg<R>> => {
	switch (called.kind) {
		case "declared":
		case "field":
			return called.args
		case "split": {
			const split = called.split
			switch (split.kind) {
				case "rest": {
					const [text, prefix] = callArgumentNames.split[split.kind]
					return [named(text, split.text), named(prefix, split.prefix)]
				}
				case "resolvedWithin": {
					const [base, reference] = callArgumentNames.split[split.kind]
					return [named(base, split.base), named(reference, split.reference)]
				}
				case "tokens":
				case "pieces":
				case "decodedPath":
				case "splitLast":
				case "srcset":
				case "srcsetTrail": {
					const [text] = callArgumentNames.split[split.kind]
					return [named(text, split.text)]
				}
			}
		}
		case "series": {
			const [low, high] = callArgumentNames.series
			return [named(low, called.low), named(high, called.high)]
		}
		case "arm": {
			const [value] = callArgumentNames.arm
			return [named(value, called.value)]
		}
	}
}

/**
 * A series' heading (CallFunctionOver `series`): `at`, each integer from its low end to its high end, none where the low end
 * lies above the high end, PostgreSQL's generate_series(low, high).
 */
export const seriesHeading = { at: "at" } as const

/** A token split's heading (TextSplit `tokens`): each token's place among them, from 0, and the token. */
export const tokensHeading = { at: "at", token: "token" } as const

/** A separator split's heading (TextSplit `pieces`): each piece's place among them, from 0, and the piece. */
export const piecesHeading = { at: "at", piece: "piece" } as const

/** A rest's heading (TextSplit `rest`): the text after the prefix. */
export const restHeading = { rest: "rest" } as const

/** A decoded path's heading (TextSplit `decodedPath`): the path the text spells. */
export const decodedPathHeading = { path: "path" } as const

/** A target within a base's heading (TextSplit `resolvedWithin`): the reference's target. */
export const resolvedWithinHeading = { target: "target" } as const

/**
 * A split at the last separator's heading (TextSplit `splitLast`): the text before the last occurrence of the separator
 * and the text after it.
 */
export const splitLastHeading = { before: "before", after: "after" } as const

/**
 * A srcset split's heading (TextSplit `srcset`): each image candidate's place among them, from 0, the whitespace and
 * commas before it, its url and its descriptor.
 */
export const srcsetHeading = {
	at: "at",
	lead: "lead",
	url: "url",
	descriptor: "descriptor"
} as const

/** A srcset's trail's heading (TextSplit `srcsetTrail`): the whitespace and commas after its last image candidate. */
export const srcsetTrailHeading = { trail: "trail" } as const

/**
 * How the rows of one evaluation of a call stand among themselves (CallFunctionOver), which keys them at its arguments, the
 * rows of one evaluation, as a row number keys the rows of its partition (logical/props.ts, ir/keys.ts numberedRow):
 *
 * - `numbered`: a column numbers them, no two alike: a token or separator split's place, the count of the pieces before
 *   it, a srcset's image candidate's place, and a series' element, each integer from its low end to its high end
 *   once; a split's rows are keyed by what keys its text and its ordinal.
 * - `one`: there is one row or none, a rest's, a decoded path's, a target within a base's, a split at the last
 *   separator's, a srcset's trail and a variant's arm's, so what keys its arguments keys its row (ir/keys.ts
 *   atMostOneRow): an arm's source of a cell a key fixes is at most one row.
 * - `set`: nothing numbers them, a declared function's rows or a field's of its row, which PostgreSQL alone evaluates.
 *
 * The table (callNumberings) names a numbered call's ordinal as its heading spells it, the literal the types read; the
 * engine reads it a column's name (callNumbering).
 */
export type CallNumbering<Ordinal extends string = FieldName> =
	| { readonly kind: "numbered"; readonly ordinal: Ordinal }
	| { readonly kind: "one" }
	| { readonly kind: "set" }

/**
 * How the rows of one evaluation of each call stand among themselves (CallNumbering), by the call's kind, a split's by
 * its own: the one table the engine keys a call's rows by (callNumbering, logical/props.ts) and the types key a call
 * source by (types/compute/call.ts CallSource), so a match of a call is keyed alike by both.
 */
export const callNumberings = {
	declared: { kind: "set" },
	field: { kind: "set" },
	split: {
		tokens: { kind: "numbered", ordinal: tokensHeading.at },
		pieces: { kind: "numbered", ordinal: piecesHeading.at },
		rest: { kind: "one" },
		decodedPath: { kind: "one" },
		resolvedWithin: { kind: "one" },
		splitLast: { kind: "one" },
		srcset: { kind: "numbered", ordinal: srcsetHeading.at },
		srcsetTrail: { kind: "one" }
	},
	series: { kind: "numbered", ordinal: seriesHeading.at },
	arm: { kind: "one" }
} as const satisfies {
	readonly [K in Exclude<CalledForm["kind"], "split">]: CallNumbering<string>
} & {
	readonly split: { readonly [K in TextSplit["kind"]]: CallNumbering<string> }
}

/** How the rows of one evaluation of `called` stand among themselves (CallNumbering, callNumberings). */
export const callNumbering = (called: CalledForm): CallNumbering => {
	const numbering: CallNumbering<string> =
		called.kind === "split" ? callNumberings.split[called.split.kind] : callNumberings[called.kind]
	return numbering.kind === "numbered"
		? { kind: "numbered", ordinal: grizzleFieldName(numbering.ordinal) }
		: numbering
}

/**
 * A call of a function that returns rows (CallFunctionOver): the rows it returns for its arguments, under its result's
 * heading, a set, every repeat of a row one row. Its value arguments and its rows arguments' nodes may read the scope it
 * stands in, as a correlated source of a region does (lower/conservative/match-region), so a region places it after
 * what its arguments read.
 */
export interface Call<R extends RefKinds> extends NodeCommon<R> {
	readonly kind: "Call"
	readonly function: CallFunctionOver<R>
}

/**
 * The closed relational node family over one form of reference (RefKinds): one plain parametric union, so every form
 * of a DAG (live, stated, tabled, edited, folded) has the same kinds with the same fields.
 */
export type NodeOver<R extends RefKinds> =
	| Base<R>
	| Closed<R>
	| Context<R>
	| InputSet<R>
	| Delta<R>
	| MatchRegion<R>
	| Filter<R>
	| ProjectSet<R>
	| SemiJoin<R>
	| AntiJoin<R>
	| MarkJoin<R>
	| Union<R>
	| Intersect<R>
	| Difference<R>
	| Take<R>
	| Group<R>
	| Produce<R>
	| Recursive<R>
	| SelfRef<R>
	| ApproximateNearest<R>
	| OrderedResult<R>
	| Attach<R>
	| Forbid<R>
	| Window<R>
	| OrderedSetAggregate<R>
	| Step<R>
	| Call<R>

/** One kind of the family over one form of reference. */
export type KindOver<K extends RelKind, R extends RefKinds> = Extract<
	NodeOver<R>,
	{ readonly kind: K }
>

/** A node's label: its identifier, a name for outputs, the snapshot and explain, never a key a reader looks it up by. */
export interface Identified {
	readonly id: NodeId
}

/**
 * The closed relational node family.
 *
 * One scoped DAG, not a SQL tree. Every node denotes a set of tuples of its complete heading under native equality,
 * keyed by that heading at least; every fragment its lowering emits delivers that set, without a duplicate elimination
 * only where a proof says its rows are distinct or where it is the operand of the operator that makes it a set
 * (sql/ast.ts SetCore). A fold reads each fact its input matches once, by a key (FoldInput). The family is closed: the
 * 22 public kinds (Window and
 * OrderedSetAggregate are internal lowering nodes produced by R26-R31 and R41, never constructible from the public
 * surface), plus Delta, a ChangeSet's netted delta source for read-backs, and SelfRef, the single
 * feedback reference of a Recursive node, read only inside its step.
 *
 * A node holds its inputs and its expressions themselves: one frozen object, shared by every reader. A frozen node can
 * only hold nodes built before it, so no data edge closes a cycle: SelfRef's back edge is a name (its Recursive is
 * built after it), as are a column reference's node, a premise's node and a key proof's node, which are compared and
 * never followed.
 *
 * NodeMeta is the normative logical metadata, computed by analysis/logical. Its structural fields, the parameters and
 * stored relations a node depends on, are not claims: the one constructor (dag.ts relNode) computes them and no
 * builder states one, as none states an expression's dependencies. A builder that has not run the analysis
 * records `conservativeMeta` for the rest, which claims nothing: no key, cardinality many, every column demanded, and
 * no determinism. Wider is always sound. Physical multiplicity is optimization-only and lives in a
 * separate map (multiplicity.ts).
 */
export type RelNode = NodeOver<LiveRefs> & Identified
export type NodeOf<K extends RelKind> = Extract<RelNode, { readonly kind: K }>

/**
 * A node that tests each row of its left side for a row of its right side meeting it under its condition
 * (conditionOf): a semi-join keeps the rows some right row meets, an anti-join the rows none meets, and a mark join
 * keeps every row beside whether one does. Each is one EXISTS a left row (lower/conservative/semi-join/exists.ts).
 */
export type ExistenceTest = NodeOf<"SemiJoin"> | NodeOf<"AntiJoin"> | NodeOf<"MarkJoin">

/**
 * The classes of a match region's variables under its equalities: each variable's class, named by the least variable id
 * in it, so two variables are of one class exactly when a chain of the region's equalities equates them.
 */
export const regionVarClasses = (region: {
	readonly equalities: ReadonlyArray<{ readonly a: VarDecl; readonly b: VarDecl }>
}): ((v: VarDecl) => VarId) => {
	const parent = new Map<VarId, VarId>()
	const find = (v: VarId): VarId => {
		let at = v
		for (let up = parent.get(at); up !== undefined && up !== at; up = parent.get(at)) {
			at = up
		}
		return at
	}
	for (const e of region.equalities) {
		const [a, b] = [find(e.a.id), find(e.b.id)]
		if (a !== b) {
			parent.set(a < b ? b : a, a < b ? a : b)
		}
	}
	return (v) => find(v.id)
}

/**
 * The type `source` stores its column `name` at in an installed table, its field's column type (ir/physical.ts
 * fieldColumnType): an ordinary relation's Base, its table created at that type, and a derived relation's, its stored
 * table created with each column at that type too (sql/ast.ts CreateStoredTable StoredTableColumn, built from its
 * heading by physical/derived/objects.ts, checked installed by test/support/catalog/verify.ts storedColumnProblems);
 * undefined for a world's context source, whose column is its claim's cast, and every node a statement computes.
 */
export const storedColumnType = (source: RelNode, name: FieldName): ScalarType | undefined =>
	source.kind === "Base" && source.relationKind !== "world"
		? source.heading.find((c) => c.name === name)?.type
		: undefined

/**
 * The type every value of variable `v`'s class (regionVarClasses) is stored at in `node`: the type of the
 * stored columns its bindings read, where every one is an installed table's (storedColumnType), all of one type, and
 * no member of the class takes a correlation's value; undefined otherwise. Any binding of such a class spells the
 * class's value at one PostgreSQL type (ir/physical.ts fieldColumnType), so a reader may read whichever binding it
 * reads first (lower/conservative/match-region RegionParts targetsIn, lower/shapes/semi-join drivenSemiJoin) with no cast the other did not need.
 */
export const storedClassType = (
	node: NodeOf<"MatchRegion">,
	v: VarDecl
): ScalarType | undefined => {
	const classOf = regionVarClasses(node)
	const at = classOf(v)
	if (node.correlated.some((c) => classOf(c.var) === at)) {
		return undefined
	}
	const types = node.occurrences.flatMap((o) =>
		o.bindings.flatMap((b) => (classOf(b.var) === at ? [storedColumnType(o.source, b.column)] : []))
	)
	const [first, ...rest] = types
	return first !== undefined && rest.every((t) => t !== undefined && sameScalarType(t, first))
		? first
		: undefined
}

/**
 * A node as a builder states it (DagBuilder.node, relNode): its body over built inputs and the metadata it
 * claims (conservativeMeta claims nothing); its identifier is minted and its structural fields computed.
 */
export type NodeSpec = NodeOver<SpecRefs>

/** The outside form of a node, every reference an identifier (dag.ts toTable). */
export type TableNode = NodeOver<TableRefs> & Identified

/**
 * The node a rewrite edits in place: its body over the editor's cells and the metadata it states. An in-place redefine
 * is `cell.current = …`, which every reader of the cell sees.
 */
export type EditNode = NodeOver<EditRefs>

/**
 * One node of an editor (dag.ts cellFold, finishCells): its label, fixed, and its current body, which a rewrite
 * replaces in place. A rewrite holding a cell keeps its identity across edits, as an identifier did.
 */
export interface Cell {
	readonly id: NodeId
	current: EditNode
}

/** A DAG's roots: any number of them, or, for a query's DAG, at least one (Rooted). */
export type Roots = ReadonlyArray<RelNode>
export type Rooted = NonEmptyReadonlyArray<RelNode>

/** One scoped DAG: its roots, which hold every node it has. */
export interface RelDag {
	readonly roots: Roots
}

/**
 * A DAG grizzle's builders and editors assembled: every node built by the one constructor (dag.ts relNode), so its
 * structural fields are the computed ones, every label one construction minted once, and every name a node holds (a
 * column reference's node, a SelfRef's Recursive) a node in its scope. dag.ts mints it where a construction assembles
 * one, and nothing else does. The tests' strict re-reader checks every rule again over its table
 * (test/support/oracle/dag-validate.ts).
 */
export type ValidDag = RelDag & { readonly [validDagBrand]: true }
declare const validDagBrand: unique symbol

/**
 * A query's DAG: valid, with the query's root, `root`, first among its roots (the others are the read-backs a write's
 * DAG roots beside it). dag.ts mints it where its roots are stated (rooted), `root` read off them there once.
 */
export type RootedDag = ValidDag & { readonly root: RelNode }

/**
 * The outside form of a DAG (dag.ts toTable, normalizeDag): its roots' labels, and every node and expression it holds
 * keyed by label, each reference an identifier. Insertion order carries no meaning.
 */
export interface DagTable {
	readonly roots: ReadonlyArray<NodeId>
	readonly nodes: Readonly<Record<NodeId, TableNode>>
	readonly exprs: Readonly<Record<ExprId, TableExpr>>
}

/**
 * How a structural map (mapNode) restates every reference a node holds but its data edges, which it yields: its
 * expressions, its region's references to its variables and the variables it declares, the labels it holds (its
 * occurrences', its scope's, and the node names of a SelfRef's feedback and a certificate's premises), and its metadata.
 * A map that renames variables maps a declaration and every reference to it to one value.
 */
export interface RefMap<R extends RefKinds, S extends RefKinds> {
	readonly expr: (expr: R["expr"]) => S["expr"]
	readonly var: (ref: R["var"]) => S["var"]
	readonly decl: (decl: VarDecl) => VarDecl
	readonly occurrence: (id: OccurrenceId) => OccurrenceId
	readonly scope: (id: ScopeId) => ScopeId
	readonly name: (id: NodeId) => NodeId
	readonly meta: (meta: R["meta"]) => S["meta"]
}

const same = <A>(a: A): A => a

/** The map that restates every reference as it is: a RefMap between any two forms that agree on the references. */
export const keptRefs = {
	expr: same,
	var: same,
	decl: same,
	occurrence: same,
	scope: same,
	name: same,
	meta: same
} as const

/** A node's stated metadata: its claims, its structural fields left behind. */
export const metaSpecOf = (meta: MetaSpec): MetaSpec => ({
	logicalKeys: meta.logicalKeys,
	card: meta.card,
	context: meta.context
})

const mapPremise = (p: Premise, name: (id: NodeId) => NodeId): Premise =>
	p.kind === "node" ? { kind: "node", node: name(p.node) } : p

/**
 * A union's heading group with each arm yielded, in arm order, and the value sent back in its place.
 *
 * @yields each arm of the group, in arm order, the value sent back standing in its place
 */
function* mapGroup<N, M>(g: HeadingGroupOver<N>): Generator<N, HeadingGroupOver<M>, M> {
	const [first, ...rest] = g.arms
	const head: M = yield first
	const tail: Array<M> = []
	for (const arm of rest) {
		const value: M = yield arm
		tail.push(value)
	}
	return { heading: g.heading, arms: [head, ...tail] }
}

/**
 * Every reference a node holds, restated in one fixed structural order: the kind's fields in declaration order, then the
 * metadata. Each data edge is yielded, and the value sent back stands in its place; every other reference is restated
 * by `m`, called in the same order. Traversal, folding, tabling, renaming and normalizing are all built on this one
 * generator, so they agree on what a node references and in what order (dag.ts normalizeDag numbers by first
 * occurrence in it).
 *
 * @yields each data edge of the node, in its structural order, the value sent back standing in its place
 */
export function* mapNode<R extends RefKinds, S extends RefKinds>(
	n: NodeOver<R>,
	m: RefMap<R, S>
): Generator<R["node"], NodeOver<S>, S["node"]> {
	switch (n.kind) {
		case "Base":
			return { ...n, occurrence: m.occurrence(n.occurrence), meta: m.meta(n.meta) }
		case "Closed":
		case "Context":
		case "Delta":
		case "InputSet":
			return { ...n, meta: m.meta(n.meta) }
		case "MatchRegion": {
			const scope = m.scope(n.scope)
			const vars = n.vars.map((v) => m.decl(v))
			const occurrences: Array<OccurrenceOver<S["node"], S["expr"], S["var"]>> = []
			for (const o of n.occurrences) {
				const id = m.occurrence(o.id)
				const source: S["node"] = yield o.source
				const bindings = o.bindings.map((b) => ({ column: b.column, var: m.var(b.var) }))
				const constants = o.constants.map((c) => ({ column: c.column, expr: m.expr(c.expr) }))
				occurrences.push({ id, source, bindings, constants })
			}
			const equalities = n.equalities.map((e) => {
				const a = m.var(e.a)
				return { a, b: m.var(e.b) }
			})
			const correlated = n.correlated.map((c) => {
				const v = m.var(c.var)
				return { var: v, expr: m.expr(c.expr) }
			})
			return { ...n, scope, vars, occurrences, equalities, correlated, meta: m.meta(n.meta) }
		}
		case "Filter": {
			const input: S["node"] = yield n.input
			return { ...n, input, pred: m.expr(n.pred), meta: m.meta(n.meta) }
		}
		case "ProjectSet": {
			const input: S["node"] = yield n.input
			const out = n.out.map((o) => ({ name: o.name, expr: m.expr(o.expr) }))
			return { ...n, input, out, meta: m.meta(n.meta) }
		}
		case "SemiJoin":
		case "MarkJoin":
		case "AntiJoin": {
			const left: S["node"] = yield n.left
			const right: S["node"] = yield n.right
			const on = n.on.map((e) => m.expr(e))
			return { ...n, left, right, on, meta: m.meta(n.meta) }
		}
		case "Intersect":
		case "Difference": {
			const left: S["node"] = yield n.left
			const right: S["node"] = yield n.right
			return { ...n, left, right, meta: m.meta(n.meta) }
		}
		case "Union": {
			const [first, ...rest] = n.groups
			const head = yield* mapGroup<R["node"], S["node"]>(first)
			const tail: Array<HeadingGroupOver<S["node"]>> = []
			for (const g of rest) {
				tail.push(yield* mapGroup<R["node"], S["node"]>(g))
			}
			return { ...n, groups: [head, ...tail], meta: m.meta(n.meta) }
		}
		case "Take": {
			const input: S["node"] = yield n.input
			const correlation = n.correlation.map((c) => ({ column: c.column, expr: m.expr(c.expr) }))
			return { ...n, input, correlation, meta: m.meta(n.meta) }
		}
		case "Group": {
			const input: S["node"] = yield n.input
			const bound: FoldInput = {
				columns: n.bound.columns,
				keyed: n.bound.keyed.map((k) => ({ occurrence: m.occurrence(k.occurrence), key: k.key })),
				repeats: n.bound.repeats
			}
			const aggs = n.aggs.map((a) => mapAggregate(a, (e) => m.expr(e)))
			const over: FoldOverOf<S["expr"]> =
				n.over.kind === "groups"
					? n.over
					: {
							...n.over,
							keys: n.over.keys.map((k) => ({ column: k.column, expr: m.expr(k.expr) }))
						}
			return { ...n, input, bound, over, aggs, meta: m.meta(n.meta) }
		}
		case "Produce": {
			const input: S["node"] = yield n.input
			return n.producer === "rangePack"
				? { ...n, input, args: [m.expr(n.args[0])], meta: m.meta(n.meta) }
				: { ...n, input, args: [m.expr(n.args[0]), m.expr(n.args[1])], meta: m.meta(n.meta) }
		}
		case "Recursive": {
			const base: S["node"] = yield n.base
			const step: S["node"] = yield n.step
			const self: S["node"] = yield n.self
			const premises = n.termination.premises.map((p) => mapPremise(p, m.name))
			return {
				...n,
				base,
				step,
				self,
				termination: { ...n.termination, premises },
				meta: m.meta(n.meta)
			}
		}
		case "SelfRef":
			return { ...n, recursive: m.name(n.recursive), meta: m.meta(n.meta) }
		case "ApproximateNearest": {
			const source: S["node"] = yield n.source
			return { ...n, source, meta: m.meta(n.meta) }
		}
		case "OrderedResult":
		case "Step": {
			const input: S["node"] = yield n.input
			return { ...n, input, meta: m.meta(n.meta) }
		}
		case "Attach": {
			const parent: S["node"] = yield n.parent
			const child: S["node"] = yield n.child
			return { ...n, parent, child, meta: m.meta(n.meta) }
		}
		case "Forbid": {
			const violation: S["node"] = yield n.violation
			return { ...n, violation, meta: m.meta(n.meta) }
		}
		case "Window": {
			const input: S["node"] = yield n.input
			return { ...n, ...mapWindowCall(n, (e) => m.expr(e)), input, meta: m.meta(n.meta) }
		}
		case "OrderedSetAggregate": {
			const input: S["node"] = yield n.input
			const fractions = n.fractions.map((e) => m.expr(e))
			return { ...n, input, fractions, meta: m.meta(n.meta) }
		}
		case "Call": {
			const called = n.function
			const value = (v: CallValueOver<R["expr"]>): CallValueOver<S["expr"]> => ({
				expr: m.expr(v.expr),
				type: v.type
			})
			const mapped = function* (
				args: ReadonlyArray<CallArg<R>>
			): Generator<R["node"], ReadonlyArray<CallArg<S>>, S["node"]> {
				const out: Array<CallArg<S>> = []
				for (const a of args) {
					if (a.kind === "value") {
						out.push({ ...a, expr: m.expr(a.expr) })
					} else {
						const rows: S["node"] = yield a.rows
						out.push({ kind: "rows", name: a.name, rows, columns: a.columns })
					}
				}
				return out
			}
			const meta = m.meta(n.meta)
			switch (called.kind) {
				case "declared":
				case "field":
					return { ...n, function: { ...called, args: yield* mapped(called.args) }, meta }
				case "split":
					return {
						...n,
						function: { kind: called.kind, split: mapSplitCall(called.split, (e) => m.expr(e)) },
						meta
					}
				case "series":
					return {
						...n,
						function: { kind: called.kind, low: value(called.low), high: value(called.high) },
						meta
					}
				case "arm":
					return {
						...n,
						function: { kind: called.kind, handle: called.handle, value: value(called.value) },
						meta
					}
			}
		}
	}
}

/** The references of form `R` with its data edges read as `A`: a node of that form rebuilt over new inputs. */
export interface WithNode<R extends RefKinds, A> extends RefKinds {
	readonly node: A
	readonly expr: R["expr"]
	readonly var: R["var"]
	readonly meta: R["meta"]
}

/**
 * A node of any form with each data edge yielded in structural order (mapNode's, edgesOf's) and the value sent back
 * standing in its place, every other field the node's own: only a container that holds an edge (a region's occurrence,
 * a union's heading group, a call's rows argument) is built anew, and each of its other fields is shared too. A rebuild
 * of a node over its inputs' values (a fold's, an editor's finish) reads it, so a body allocates only what the edges
 * change and the one constructor's freeze (dag.ts relNode) stops at every part it shares, frozen when it was built;
 * restating every reference as itself (mapNode over keptRefs) copied each container of the node and every record in
 * one.
 *
 * @yields each data edge of the node, in structural order, the value sent back standing in its place
 */
export function* replacedEdges<R extends RefKinds, A>(
	n: NodeOver<R>
): Generator<R["node"], NodeOver<WithNode<R, A>>, A> {
	switch (n.kind) {
		case "Base":
		case "Closed":
		case "Context":
		case "Delta":
		case "InputSet":
		case "SelfRef":
			return n
		case "MatchRegion": {
			const occurrences: Array<OccurrenceOver<A, R["expr"], R["var"]>> = []
			for (const o of n.occurrences) {
				const source: A = yield o.source
				occurrences.push({ ...o, source })
			}
			return { ...n, occurrences }
		}
		case "Filter":
		case "ProjectSet":
		case "Take":
		case "Group":
		case "Produce":
		case "OrderedResult":
		case "Step":
		case "Window":
		case "OrderedSetAggregate": {
			const input: A = yield n.input
			return { ...n, input }
		}
		case "SemiJoin":
		case "MarkJoin":
		case "AntiJoin":
		case "Intersect":
		case "Difference": {
			const left: A = yield n.left
			const right: A = yield n.right
			return { ...n, left, right }
		}
		case "Union": {
			const [first, ...rest] = n.groups
			const head = yield* mapGroup<R["node"], A>(first)
			const tail: Array<HeadingGroupOver<A>> = []
			for (const g of rest) {
				tail.push(yield* mapGroup<R["node"], A>(g))
			}
			return { ...n, groups: [head, ...tail] }
		}
		case "Recursive": {
			const base: A = yield n.base
			const step: A = yield n.step
			const self: A = yield n.self
			return { ...n, base, step, self }
		}
		case "ApproximateNearest": {
			const source: A = yield n.source
			return { ...n, source }
		}
		case "Attach": {
			const parent: A = yield n.parent
			const child: A = yield n.child
			return { ...n, parent, child }
		}
		case "Forbid": {
			const violation: A = yield n.violation
			return { ...n, violation }
		}
		case "Call": {
			const called = n.function
			switch (called.kind) {
				case "declared":
				case "field": {
					if (valueArgsOnly(called.args)) {
						return { ...n, function: { ...called, args: called.args } }
					}
					const args: Array<CallArg<WithNode<R, A>>> = []
					for (const a of called.args) {
						if (a.kind === "value") {
							args.push(a)
						} else {
							const rows: A = yield a.rows
							args.push({ ...a, rows })
						}
					}
					return { ...n, function: { ...called, args } }
				}
				case "split":
				case "series":
				case "arm":
					return { ...n, function: called }
			}
		}
	}
}

/** Whether every argument of a call is a value, so its arguments hold no edge and a rebuild of it shares them. */
const valueArgsOnly = <R extends RefKinds>(
	args: ReadonlyArray<CallArg<R>>
): args is ReadonlyArray<Extract<CallArg<R>, { readonly kind: "value" }>> =>
	args.every((a) => a.kind === "value")

/**
 * Every data edge of a node, in structural order (mapNode's), repeats kept: one per input position, as the lowering
 * reads it. A SelfRef's feedback is a name, no edge; a Recursive's base, step and SelfRef are its edges.
 */
export const edgesOf = <N>(n: NodeOver<EdgeRefs<N>>): ReadonlyArray<N> => {
	switch (n.kind) {
		case "Base":
		case "Closed":
		case "Context":
		case "InputSet":
		case "Delta":
		case "SelfRef":
			return []
		case "MatchRegion":
			return n.occurrences.map((o) => o.source)
		case "Filter":
		case "ProjectSet":
		case "Take":
		case "Group":
		case "Produce":
		case "OrderedResult":
		case "Window":
		case "OrderedSetAggregate":
		case "Step":
			return [n.input]
		case "SemiJoin":
		case "AntiJoin":
		case "MarkJoin":
		case "Intersect":
		case "Difference":
			return [n.left, n.right]
		case "Union":
			return n.groups.flatMap((g) => g.arms)
		case "Recursive":
			return [n.base, n.step, n.self]
		case "ApproximateNearest":
			return [n.source]
		case "Attach":
			return [n.parent, n.child]
		case "Forbid":
			return [n.violation]
		case "Call":
			return callArgs(n.function).flatMap((a) => (a.kind === "rows" ? [a.rows] : []))
	}
}

/** The data inputs of a node, in structural order without repeats: its edges themselves where it has one or none. */
export const inputsOf = <N>(n: NodeOver<EdgeRefs<N>>): ReadonlyArray<N> => {
	const edges = edgesOf(n)
	return edges.length < 2 ? edges : [...new Set(edges)]
}

/** The bound relation parameters the queries rooted at `roots` read (InputSetInput `bound`), each by the carrier its
 * one evaluation is held in. */
export const boundParamsRead = (roots: ReadonlyArray<RelNode>): ReadonlySet<ParamId> => {
	const out = new Set<ParamId>()
	const seen = new Set<RelNode>()
	const queue = [...roots]
	for (const node of queue) {
		if (seen.has(node)) {
			continue
		}
		seen.add(node)
		if (node.kind === "InputSet" && node.input.kind === "bound") {
			out.add(node.input.param)
		}
		for (const input of inputsOf(node)) {
			queue.push(input)
		}
	}
	return out
}

const noScopeExprs: ReadonlyArray<never> = Object.freeze([])

/**
 * A region's expressions, which it evaluates in its own scope: each occurrence's constants in occurrence order, then its
 * correlated variables'; the one shared empty list where it has none, most regions' case.
 */
const regionExprs = <E>(
	n: Extract<NodeOver<ExprRefs<E>>, { readonly kind: "MatchRegion" }>
): ReadonlyArray<E> => {
	const out: Array<E> = []
	for (const o of n.occurrences) {
		for (const c of o.constants) {
			out.push(c.expr)
		}
	}
	for (const c of n.correlated) {
		out.push(c.expr)
	}
	return out.length === 0 ? noScopeExprs : out
}

/**
 * The expressions a node holds itself, in structural order (mapNode's), repeats kept: its scope expressions, its row
 * expressions or its condition's conjuncts, since no kind holds two of them (scopeExprs, rowExprsOf, conditionOf).
 */
export const exprsOf = <E>(n: NodeOver<ExprRefs<E>>): ReadonlyArray<E> => {
	const scope = scopeExprs(n)
	if (scope.length > 0) {
		return scope
	}
	const rows = rowExprsOf(n)
	return rows !== undefined ? rows.exprs : (conditionOf(n)?.on ?? noScopeExprs)
}

/**
 * A semi-, anti- or mark join's two sides and its condition's conjuncts, each over those sides' columns alone
 * (SemiJoin).
 */
export interface Condition<N, E> {
	readonly left: N
	readonly right: N
	readonly on: ReadonlyArray<E>
}

/**
 * The condition a semi-, anti- or mark join holds over its two sides, with them; none for a kind that holds no such
 * condition.
 * Each conjunct reads columns of the two sides alone: the one constructor refuses any other (dag.ts relNode), so a
 * conjunct's column of neither side is no node's.
 */
export const conditionOf = <N, E>(n: NodeOver<EdgeExprRefs<N, E>>): Condition<N, E> | undefined =>
	n.kind === "SemiJoin" || n.kind === "AntiJoin" || n.kind === "MarkJoin"
		? { left: n.left, right: n.right, on: n.on }
		: undefined

/** A node of any form read for its data edges and its expressions both (EdgeRefs, ExprRefs). */
interface EdgeExprRefs<N, E> extends RefKinds {
	readonly node: N
	readonly expr: E
}

/** The one input a node evaluates its row expressions over, and those expressions, in structural order (rowExprsOf). */
export interface RowExprs<N, E> {
	readonly input: N
	readonly exprs: ReadonlyArray<E>
}

/**
 * The expressions a node evaluates over its one input's rows, with that input: a filter's predicate, a projection's
 * outputs, a group's aggregates' arguments and filters, a producer's arguments, a window's arguments and filter, an
 * ordered-set aggregate's fractions; none for a kind that holds no such expression. Each reads that input's rows alone,
 * since outer values enter a node only through its scope expressions (scopeExprs), which are every other kind's
 * expressions: the one constructor refuses a row expression that reads any other node (dag.ts relNode), so a reader of
 * one (logical/props.ts filterDependencies) reads every column it names as its input's.
 */
export const rowExprsOf = <N, E>(n: NodeOver<EdgeExprRefs<N, E>>): RowExprs<N, E> | undefined => {
	switch (n.kind) {
		case "Base":
		case "Closed":
		case "Context":
		case "InputSet":
		case "Delta":
		case "MatchRegion":
		case "Take":
		case "Call":
		case "SemiJoin":
		case "AntiJoin":
		case "MarkJoin":
		case "Union":
		case "Intersect":
		case "Difference":
		case "Recursive":
		case "SelfRef":
		case "ApproximateNearest":
		case "OrderedResult":
		case "Attach":
		case "Forbid":
		case "Step":
			return undefined
		case "Filter":
			return { input: n.input, exprs: [n.pred] }
		case "ProjectSet":
			return { input: n.input, exprs: n.out.map((o) => o.expr) }
		case "Group":
			return {
				input: n.input,
				exprs: n.aggs.flatMap(aggregateExprs)
			}
		case "Produce":
			return { input: n.input, exprs: n.args }
		case "Window":
			return { input: n.input, exprs: windowExprs(n) }
		case "OrderedSetAggregate":
			return { input: n.input, exprs: n.fractions }
	}
}

/** A call's value arguments' expressions, in argument order. */
const callValues = <E>(
	args: ReadonlyArray<{ readonly kind: "value"; readonly expr: E } | { readonly kind: "rows" }>
): ReadonlyArray<E> => args.flatMap((a) => (a.kind === "value" ? [a.expr] : []))

/**
 * The labels a node's scope expressions (scopeExprs) name in a column reference, each expression's dependencies in turn
 * (ir/expr.ts deps.nodes): the nodes it reads laterally.
 */
export const scopeLabels = <E extends { readonly deps: { readonly nodes: ReadonlyArray<NodeId> } }>(
	n: NodeOver<ExprRefs<E>>
): ReadonlyArray<NodeId> => {
	const scope = scopeExprs(n)
	return scope.length === 0 ? noScopeExprs : scope.flatMap((e) => e.deps.nodes)
}

/**
 * The parameters a node's own fields name, beside its expressions': an InputSet's placeholder (a membership's row has
 * none), a take's parameter bound, an approximate search's bindings and a certificate's parameter premises.
 */
export const fieldParams = (n: NodeOver<RefKinds>): ReadonlyArray<ParamId> => {
	switch (n.kind) {
		case "InputSet":
			return inputPlaceholders(n.input)
		case "Take":
			return n.bound.kind === "param" ? [n.bound.param] : []
		case "ApproximateNearest":
			return n.params
		case "Recursive":
			return n.termination.premises.flatMap((p) => (p.kind === "param" ? [p.param] : []))
		case "Base":
		case "Closed":
		case "Context":
		case "Delta":
		case "MatchRegion":
		case "Filter":
		case "ProjectSet":
		case "SemiJoin":
		case "AntiJoin":
		case "MarkJoin":
		case "Union":
		case "Intersect":
		case "Difference":
		case "Group":
		case "Produce":
		case "SelfRef":
		case "OrderedResult":
		case "Attach":
		case "Forbid":
		case "Window":
		case "OrderedSetAggregate":
		case "Step":
		case "Call":
			return []
	}
}

/**
 * The columns a node holds at an outer value for each evaluation, each with that value: a take's correlation, the rows
 * it ranks; a total fold's keys (FoldOver), its group's; none for any other node.
 */
export const correlationOf = <E>(n: NodeOver<ExprRefs<E>>): ReadonlyArray<CorrelationOver<E>> =>
	n.kind === "Take"
		? n.correlation
		: n.kind === "Group" && n.over.kind === "total"
			? n.over.keys
			: []

/**
 * The expressions a node evaluates in its own scope, the only ones outer values enter it through: a region's constants
 * and correlated variables, evaluated with the whole region in scope, a take's correlation and a total fold's keys
 * (FoldOver). A column reference one
 * of them makes may name any node in scope there: the region itself, another occurrence's source, or a node of an
 * enclosing scope; and a call's value arguments, which read the scope the call stands in. Every other expression a node
 * evaluates reads its input's rows alone. The
 * scope rule (dag.ts nodeScopes) and demand analysis's lateral reads are both read from these.
 */
export const scopeExprs = <E>(n: NodeOver<ExprRefs<E>>): ReadonlyArray<E> => {
	switch (n.kind) {
		case "MatchRegion":
			return regionExprs(n)
		case "Take":
		case "Group": {
			const correlation = correlationOf(n)
			return correlation.length === 0 ? noScopeExprs : correlation.map((c) => c.expr)
		}
		case "Call":
			return callValues(callArgs(n.function))
		case "Base":
		case "Closed":
		case "Context":
		case "InputSet":
		case "Delta":
		case "Filter":
		case "ProjectSet":
		case "SemiJoin":
		case "AntiJoin":
		case "MarkJoin":
		case "Union":
		case "Intersect":
		case "Difference":
		case "Produce":
		case "Recursive":
		case "SelfRef":
		case "ApproximateNearest":
		case "OrderedResult":
		case "Attach":
		case "Forbid":
		case "Window":
		case "OrderedSetAggregate":
		case "Step":
			return noScopeExprs
	}
}

/**
 * What a node's rows need of its inputs' rows, kind by kind, the one statement of a node's row support every reader of
 * emptiness reads (`emptiedBy`, logical/needs.ts needsOf):
 *
 * - `every`: a row only of a row of each input, so one row whatever its inputs hold where it has none: a region of its
 *   occurrences' sources; a semi-join and an intersection
 *   both sides; an anti-join, a mark join and a difference their left side; a stage that reads one input's rows alone (a
 *   filter, a step, a projection, a take, an order, a window, a producer, an approximate search's source, a grouped fold,
 *   a keyed ordered-set aggregate) its input; an attachment its parent and a law its violation, each delivering its
 *   input's rows with something more. A grouped fold of no key is no exception: it groups by its input's present column
 *   (lower/conservative/group groupingOf), so over no row it is none.
 * - `any`: a row of any input: a union's arms; a recursive relation's base and step, its least fixpoint empty where its
 *   base is and one step over nothing derives nothing.
 * - `free`: rows whatever its inputs hold: a stored or derived relation, a context, a delta, a declared function's call
 *   (which may return rows where its rows arguments hold none), a closed relation of rows, a membership's one fact, a
 *   total fold (FoldOverOf `total`), one row at every evaluation, and an ordered-set aggregate of no key, whose rewrite's
 *   SQL aggregates without a GROUP BY.
 * - `input`: the facts a call's input states, a relation parameter's or a member slot's (ir/needs.ts NeededInput).
 * - `none`: no row ever: a closed relation of no row, and a self-reference, of no row by the induction over its
 *   recursion's support (its fixpoint is empty where its base is and its step over an empty self-reference derives
 *   none).
 */
export type RowSupport<N> =
	| { readonly kind: "every"; readonly inputs: ReadonlyArray<N> }
	| { readonly kind: "any"; readonly inputs: NonEmptyReadonlyArray<N> }
	| { readonly kind: "free" }
	| { readonly kind: "input"; readonly input: NeededInput }
	| { readonly kind: "none" }

const free = { kind: "free" } as const
const none = { kind: "none" } as const
const every = <N>(inputs: ReadonlyArray<N>): RowSupport<N> => ({ kind: "every", inputs })

/** A node's row support (RowSupport), read off its kind and its own fields alone. */
export const rowSupport = <N>(n: NodeOver<EdgeRefs<N>>): RowSupport<N> => {
	switch (n.kind) {
		case "MatchRegion":
			return every(n.occurrences.map((o) => o.source))
		case "SemiJoin":
		case "Intersect":
			return every([n.left, n.right])
		case "AntiJoin":
		case "MarkJoin":
		case "Difference":
			return every([n.left])
		case "Filter":
		case "Step":
		case "ProjectSet":
		case "Take":
		case "OrderedResult":
		case "Window":
		case "Produce":
			return every([n.input])
		case "Group":
			return n.over.kind === "total" ? free : every([n.input])
		case "OrderedSetAggregate":
			return isNonEmpty(n.keys) ? every([n.input]) : free
		case "ApproximateNearest":
			return every([n.source])
		case "Attach":
			return every([n.parent])
		case "Forbid":
			return every([n.violation])
		case "Union":
			return { kind: "any", inputs: unionArms(n.groups) }
		case "Recursive":
			return { kind: "any", inputs: [n.base, n.step] }
		case "InputSet":
			switch (n.input.kind) {
				case "declared":
					return { kind: "input", input: { kind: "declared", param: n.input.param } }
				case "member":
					return { kind: "input", input: { kind: "member", slot: n.input.slot } }
				case "row":
				case "bound":
					return free
			}
		case "Base":
		case "Context":
		case "Delta":
		case "Call":
			return free
		case "Closed":
			return isNonEmpty(n.rows) ? free : none
		case "SelfRef":
			return none
	}
}

/**
 * The inputs whose emptiness empties `n`, `empty` judging each, or none where no empty input empties it, read off its
 * row support (`rowSupport`): the empty inputs of a node that needs a row of each (`every`), each once; every input of
 * one that needs a row of any (`any`) where all are empty. A node whose rows are free of its inputs, a call's input or
 * of no row is emptied by no input: an empty closed relation is the empty relation itself, which every reader tests
 * first, and a self-reference is of no row only by the induction over its recursion's support, which no rewrite reads.
 * The simplifier makes the empty relation of what it proves empty (lower/optimize/simplify `empty`), keeping a node that
 * shapes a delivery (simplify shapesNoDelivery, replaceable), and every later reader of emptiness reads this one rule
 * (lower/optimize/cte-policy provedEmpty).
 */
export const emptiedBy = <N>(
	n: NodeOver<EdgeRefs<N>>,
	empty: (input: N) => boolean
): ReadonlyArray<N> | undefined => {
	const support = rowSupport(n)
	switch (support.kind) {
		case "every": {
			const emptied = [...new Set(support.inputs.filter(empty))]
			return isNonEmpty(emptied) ? emptied : undefined
		}
		case "any":
			return support.inputs.every(empty) ? support.inputs : undefined
		case "free":
		case "input":
		case "none":
			return undefined
	}
}

/**
 * How a node's rows are some of one input's rows under that input's heading: every row unchanged, which a delivering
 * node passes on with something more (an ordered result its order, an attachment its child's statement, a law its
 * violation check, deliveredInput) and a navigation's step reads apart, or some rows, which a test of each row (a filter, the left side of a semi-join, anti-join,
 * intersection or difference) or an order's bound (a take, a page) keeps.
 */
export interface KeptRows<N> {
	readonly input: N
	readonly keeps: "every" | "some"
}

/**
 * The kept-rows rule, the one every walk down a node's delivered rows follows: a column of a kept row is its input's,
 * so a literal, a refinement, an attachment, a key or a column's origin read through the node is the input's. Every
 * other node computes its rows: its heading is not one input's (a projection, a group, a producer, a window, an
 * ordered set), its rows are several inputs' (a union, whose arms each walk reads as it needs), it reads none (a
 * source), or its rows are a sealed source of their own (an approximate search, whose consumers read its candidates,
 * never its source's rows).
 */
export const keptRowsOf = <N>(n: NodeOver<EdgeRefs<N>>): KeptRows<N> | undefined => {
	switch (n.kind) {
		case "OrderedResult":
			return { input: n.input, keeps: "every" }
		case "Attach":
			return { input: n.parent, keeps: "every" }
		case "Forbid":
			return { input: n.violation, keeps: "every" }
		case "Step":
			return { input: n.input, keeps: "every" }
		case "Filter":
		case "Take":
			return { input: n.input, keeps: "some" }
		case "SemiJoin":
		case "AntiJoin":
		case "Intersect":
		case "Difference":
			return { input: n.left, keeps: "some" }
		case "Base":
		case "Closed":
		case "Context":
		case "InputSet":
		case "Delta":
		case "MatchRegion":
		case "ProjectSet":
		case "MarkJoin":
		case "Union":
		case "Group":
		case "Produce":
		case "Recursive":
		case "SelfRef":
		case "ApproximateNearest":
		case "Window":
		case "OrderedSetAggregate":
		case "Call":
			return undefined
	}
}

/**
 * The input a delivering node passes on unchanged with something more: an ordered result its order, an attachment its
 * child's statement, a law's query its violation check. A step keeps every row too (keptRowsOf), but it delivers
 * nothing: it is a navigation's barrier inside a query, never a delivery's wrapper.
 */
export const deliveredInput = <N>(n: NodeOver<EdgeRefs<N>>): N | undefined => {
	switch (n.kind) {
		case "OrderedResult":
			return n.input
		case "Attach":
			return n.parent
		case "Forbid":
			return n.violation
		case "Base":
		case "Closed":
		case "Context":
		case "InputSet":
		case "Delta":
		case "MatchRegion":
		case "Filter":
		case "ProjectSet":
		case "Take":
		case "SemiJoin":
		case "MarkJoin":
		case "AntiJoin":
		case "Union":
		case "Intersect":
		case "Difference":
		case "Group":
		case "Produce":
		case "Recursive":
		case "SelfRef":
		case "ApproximateNearest":
		case "Window":
		case "OrderedSetAggregate":
		case "Step":
		case "Call":
			return undefined
	}
}
