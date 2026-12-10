import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { appendNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { unwrap } from "#compiler/core/canonical.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import type { ScalarExpr } from "#compiler/ir/expr.ts"
import {
	type AggregateCallOver,
	type CountedOver,
	countedEvery,
	type HeadingColumn,
	mapAggregateCall,
	type NodeOf
} from "#compiler/ir/rel.ts"
import { baseOf } from "#compiler/ir/scalar.ts"
import {
	type ColumnMap,
	columnIn,
	type Env,
	extendEnv,
	type InputSource,
	type LowerContext,
	type Lowerers,
	type NodeLowerer,
	namedMap,
	nodeLabel
} from "#compiler/lower/conservative/context.ts"
import { lowerExpr, lowerLiteral } from "#compiler/lower/conservative/expr/index.ts"
import {
	exactNumeric,
	roundToFloat,
	signedZeroOf
} from "#compiler/lower/conservative/expr/total.ts"
import { columnType } from "#compiler/runtime/lower/columns.ts"
import {
	type AggregateOverload,
	callOverload,
	type ExactCarrier
} from "#compiler/scalar/aggregate.ts"
import { excludesZero } from "#compiler/scalar/compute/typing.ts"
import type { Call, Expr, FromSource, WindowSpec } from "#compiler/sql/ast.ts"
import {
	binary,
	call,
	cast,
	col,
	core,
	countStar,
	derived,
	eq,
	floatType,
	keyedRead,
	lit,
	operandSelect,
	select,
	target,
	types
} from "#compiler/sql/build.ts"
import { namedQuery } from "#compiler/sql/naming.ts"

type Aggregate = NodeOf<"Group">["aggs"][number]

/** An aggregate of one argument's argument, which every lowering but count's reads. */
const argumentOf = (args: ReadonlyArray<Expr>): Expr => defined(args[0], "an aggregate's argument")

/** A float type's zero of one sign, a literal of its SQL type. */
const zeroOf = (float: "float4" | "float8", negative: boolean): Expr =>
	lit.float(negative ? -0 : 0, floatType(float))

/**
 * What an aggregate's argument proves of a float's -0, which a float's zero work reads (aggregateExpr): `unsigned`, that
 * it holds none, no argument or a term whose own form proves it (holdsNoNegativeZero), so a float's zeros are one value
 * there, its native extreme is IEEE 754-2019's and its zero total +0; or `signed`, nothing, so a float's extreme and
 * zero total read their zero's sign off its rows. Only a float's lowerings read it: no other type has two zeros.
 */
export type ArgumentZeros = "signed" | "unsigned"

/** The carriers of an integer, whose one zero a cast to a float takes to +0. */
const integerCarriers: ReadonlySet<string> = new Set(["int2", "int4", "int8", "exactInteger"])

/**
 * Whether a float term holds no -0, by its own form: its type holds no zero (scalar/compute/typing.ts excludesZero, a
 * domain whose predicate excludes it); it is a cast of an integer, whose one zero is +0; a literal other than -0; or
 * a Logic.cond whose two values hold none.
 */
const holdsNoNegativeZero = (e: ScalarExpr): boolean => {
	if (excludesZero(e.type)) {
		return true
	}
	if (e.kind === "literal") {
		return !(e.value.kind === "floatSpecial" && e.value.value === "-0")
	}
	if (e.kind === "cast") {
		return integerCarriers.has(baseOf(e.args[0].type).carrier)
	}
	return e.kind === "cond" && holdsNoNegativeZero(e.args[1]) && holdsNoNegativeZero(e.args[2])
}

/** What an aggregate's argument proves of a float's -0 (ArgumentZeros): count's none, as it reads no value. */
export const argumentZeros = (agg: AggregateCallOver<ScalarExpr>): ArgumentZeros =>
	agg.fn === "count" || holdsNoNegativeZero(agg.args[0]) ? "unsigned" : "signed"

/**
 * IEEE 754's sum, over an argument's rows, of `zero` where the argument is zero and of `other` where it is not: a zero
 * whose sign is the rows', in any order. -0 is the sum's identity, so `other` -0 sums the zeros alone, -0 exactly when
 * each is -0; +0 absorbs -0, so `other` +0 is -0 exactly when every row is -0. It reads zeros alone, and never
 * overflows.
 */
const zerosSum = (
	float: "float4" | "float8",
	arg: Expr,
	zero: Expr,
	other: Expr,
	window: WindowSpec | undefined
): Expr => ({
	...call("sum", [
		{
			kind: "case",
			whens: [{ when: eq(arg, zeroOf(float, false)), result: zero }],
			else: other
		}
	]),
	over: window
})

/**
 * The zero of a float sum or mean that is zero: -0 exactly when every row is -0, as IEEE 754's sum of them is, and
 * JavaScript's Math.sumPrecise: a +0 or any nonzero value makes it +0. An argument that holds no -0 (ArgumentZeros)
 * has +0 alone, with no sum.
 */
const signedZero = (
	float: "float4" | "float8",
	arg: Expr,
	zeros: ArgumentZeros,
	window: WindowSpec | undefined
): Expr =>
	zeros === "unsigned"
		? zeroOf(float, false)
		: zerosSum(float, arg, arg, zeroOf(float, false), window)

/**
 * A float's min or max over its rows with IEEE 754-2019's zero (scalar/aggregate.ts signedExtreme): the native extreme,
 * and where it is zero the least zero -0 when any row's is, the greatest +0 when any row's is, read off the IEEE sum of
 * the rows' zeros, negated for min: CASE WHEN min(x) = 0 THEN -sum(CASE WHEN x = 0 THEN -x ELSE -0 END) ELSE min(x)
 * END. An argument that holds no -0 (ArgumentZeros) has one zero, so its native extreme is IEEE 754-2019's.
 */
const signedExtremeOf = (
	fn: "min" | "max",
	float: "float4" | "float8",
	arg: Expr,
	zeros: ArgumentZeros,
	window: WindowSpec | undefined
): Expr => {
	const native: Expr = { ...call(fn, [arg]), over: window }
	if (zeros === "unsigned") {
		return native
	}
	const negated = (e: Expr): Expr => ({ kind: "negate", expr: e })
	const zero =
		fn === "max"
			? zerosSum(float, arg, arg, zeroOf(float, true), window)
			: negated(zerosSum(float, arg, negated(arg), zeroOf(float, true), window))
	return {
		kind: "case",
		whens: [{ when: eq(native, zeroOf(float, false)), result: zero }],
		else: native
	}
}

/**
 * An exact sum's numeric total as its result: a float's rounded once to its carrier as IEEE 754 rounds, ±Infinity past
 * the largest finite value, a zero total of its rows' signs (total.ts roundToFloat, signedZero); money's the exact
 * amount itself, exact money, which no sum overflows.
 */
const roundedSum = (
	total: Expr,
	exact: ExactCarrier,
	arg: Expr,
	zeros: ArgumentZeros,
	window: WindowSpec | undefined
): Expr => {
	switch (exact) {
		case "float4":
		case "float8":
			return roundToFloat(total, exact, signedZero(exact, arg, zeros, window))
		case "money":
			return total
	}
}

/**
 * An exact mean: the exact total, its display scale trimmed because numeric_div reads it (registry.ts OperandReading),
 * over the count, rounded once to double precision as IEEE 754 rounds; one below half the least subnormal the zero of
 * its sign, the total's, and a mean of a zero total, or of a positive one too small, its rows' signs' (cast to double
 * precision from a real's), +0 wherever a row is nonzero (total.ts signedZeroOf).
 */
const roundedMean = (
	total: Expr,
	count: Expr,
	exact: "float4" | "float8",
	arg: Expr,
	zeros: ArgumentZeros,
	window: WindowSpec | undefined
): Expr =>
	roundToFloat(
		binary("/", call("trim_scale", [total]), count),
		"float8",
		signedZeroOf(total, "float8", cast(signedZero(exact, arg, zeros, window), types.double))
	)

/**
 * The contributions each row of a fold stands for (ir/rel.ts FoldInput repeats): the product of its repeats, exactly,
 * as numeric, which no product of counts overflows; none where it has none.
 */
const weightOf = (repeats: ReadonlyArray<Expr>): Expr | undefined => {
	const [first, ...rest] = repeats
	return first === undefined
		? undefined
		: rest.reduce((product, r) => binary("*", product, r), cast(first, types.numeric))
}

/**
 * count(*) under `window`, of the rows `counted` names (CountedOver), over rows each standing for the product of
 * `repeats` many contributions (ir/rel.ts FoldInput), none for a window's: the sum of that product over those rows, zero
 * where none holds, as count's bigint; with no repeats, count(*) itself.
 */
export const countOf = (
	counted: CountedOver<Expr>,
	window: WindowSpec | undefined,
	repeats: ReadonlyArray<Expr>
): Expr => {
	const weight = weightOf(repeats)
	if (weight === undefined) {
		return {
			...countStar(),
			filter: counted.kind === "every" ? undefined : counted.predicate,
			over: window
		}
	}
	const weighed: Expr =
		counted.kind === "every"
			? weight
			: {
					kind: "case",
					whens: [{ when: counted.predicate, result: weight }],
					else: lit.int(0, types.numeric)
				}
	return cast({ ...call("sum", [weighed]), over: window }, types.bigint)
}

/**
 * An aggregate's SQL as its overload's lowering states it (scalar/aggregate.ts AggregateLowering): the one place an
 * overload becomes SQL, which every emitter calls, a grouped fold with no window and a running fold with its window.
 * Each aggregate call it writes takes `window` as its OVER, and count(*) counts what its call counts (CountedOver), the one
 * filtered aggregate. A
 * float's zero work is done only where its argument may hold -0 (`zeros`, argumentZeros).
 *
 * Each row stands for the product of `repeats` many contributions (ir/rel.ts FoldInput), none for a window's, and a
 * count and a sum weigh each row by it (weightOf): a count is the sum of the weights (countOf), a sum the sum of each
 * term times its row's weight, exact, a float's or money's rounded once after it; a mean is that sum over that count,
 * the operands numeric_avg divides over the rows repeated, its total's display scale trimmed where it is a float's; a
 * min, a max, bool_and and bool_or read each value once, as many times as it repeats.
 */
export const aggregateExpr = (
	overload: AggregateOverload,
	aggregated: AggregateCallOver<Expr>,
	window: WindowSpec | undefined,
	zeros: ArgumentZeros,
	repeats: ReadonlyArray<Expr>
): Expr => {
	const args = aggregated.args
	const over = (c: Call): Call => ({ ...c, over: window })
	const weight = weightOf(repeats)
	const weighted = (terms: ReadonlyArray<Expr>): ReadonlyArray<Expr> =>
		weight === undefined ? terms : terms.map((t) => binary("*", t, weight))
	/**
	 * The native call over `terms`: a count's and a sum's over the rows weighed, a mean's, with repeats, the weighed sum
	 * over the weighed count, as numeric_avg divides them, and a min's, a max's, bool_and's and bool_or's as it is.
	 */
	const nativeCall = (terms: ReadonlyArray<Expr>): Expr => {
		switch (aggregated.fn) {
			case "count":
				return countOf(aggregated.counted, window, repeats)
			case "sum":
				return over(call(overload.sql, weighted(terms)))
			case "avg":
				return weight === undefined
					? over(call(overload.sql, terms))
					: binary("/", over(call("sum", weighted(terms))), countOf(countedEvery, window, repeats))
			case "min":
			case "max":
			case "boolAnd":
			case "boolOr":
				return over(call(overload.sql, terms))
		}
	}
	/** The exact sum of the arguments' exact values, which a sum or a mean over a float or money rounds once. */
	const exactTotal = (exact: ExactCarrier): Call =>
		over(call("sum", weighted(args.map((a) => exactNumeric(a, exact)))))
	const lowering = overload.lowering
	switch (lowering.kind) {
		case "native":
			return nativeCall(args)
		case "widened":
			return nativeCall(args.map((a) => cast(a, types.bigint)))
		case "scaleFree":
			return nativeCall(args.map((a) => call("trim_scale", [a])))
		case "exactSum":
			return roundedSum(exactTotal(lowering.exact), lowering.exact, argumentOf(args), zeros, window)
		case "exactMean":
			return roundedMean(
				exactTotal(lowering.exact),
				countOf(countedEvery, window, repeats),
				lowering.exact,
				argumentOf(args),
				zeros,
				window
			)
		case "signedExtreme":
			return signedExtremeOf(lowering.fn, lowering.float, argumentOf(args), zeros, window)
	}
}

/** The overload of a Group's aggregate over its arguments' types, refused where PostgreSQL defines none. */
export const groupAggregateOverload = (agg: Aggregate, at: string): AggregateOverload => {
	return unwrap(callOverload(agg, SourceLoc(at, [])))
}

const aggregateCall = (
	cx: LowerContext,
	agg: Aggregate,
	scope: Env,
	at: string,
	repeats: ReadonlyArray<Expr>
): Expr =>
	aggregateExpr(
		groupAggregateOverload(agg, at),
		mapAggregateCall(agg, (a) => lowerExpr(cx, a, scope)),
		undefined,
		argumentZeros(agg),
		repeats
	)

/** The columns of a fold's repeats (ir/rel.ts FoldInput) as it reads its input (GroupRead). */
export const repeatsOf = (node: NodeOf<"Group">, read: GroupRead): ReadonlyArray<Expr> =>
	node.bound.repeats.map((r) => columnIn(read.bound, r))

/**
 * Group: fold the input's rows, grouped by the nonaggregate head terms.
 *
 *   SELECT r2.c2, sum(r2.c3) FROM (<input>) AS r2(c1, c2, c3) GROUP BY r2.c2
 *
 * The bound tuple B is a key of the input (ir/rel.ts FoldInput): every fact the rule matches is read by a key the
 * bindings hold, so the input, a set over its heading as every conservative fragment is, holds one row per value of B,
 * and each row is one contribution. An aggregate-only group has no key, so the input is read through B and one more
 * column, the constant private group key `true`, one row per input row, and the fold groups by that column: an empty
 * input creates no group and no NULL-bearing aggregate row. No literal is a GROUP BY item; the constant is a column its
 * input carries.
 *
 * Boolean min and max are bool_and and bool_or over actual groups; count is count(*), and only count is
 * filtered. Each aggregate is its overload's lowering (aggregateExpr), so it is a function of its contributions, one
 * per keyed row, in any order, or of a fold with repeats (ir/rel.ts FoldInput) as many per keyed row as their product.
 */
const lowerGroup: NodeLowerer<"Group"> = (node, cx, env) => {
	const input = cx.source(node.input, env)
	const read = groupRead(node, cx, env, input, "evaluation")
	/**
	 * The aggregates read the bound tuple only, and each heading column is a key, its value (GroupRead keys), or an
	 * aggregate (valid DAG), read through the input's node id.
	 */
	const scope = extendEnv(env, [[node.input.id, read.bound]])
	const aggOf = new Map(node.aggs.map((a) => [a.name, a]))
	const repeats = repeatsOf(node, read)
	const targets = node.heading.map((c) =>
		target(
			node.keys.includes(c.name)
				? columnIn(read.keys, c.name)
				: foldedValue(
						cx,
						node,
						read,
						c,
						aggregateCall(cx, columnIn(aggOf, c.name), scope, nodeLabel(node), repeats)
					)
		)
	)
	return select({
		...core(
			targets.length === 0 ? [target(lit.bool(true))] : targets,
			[read.from],
			groupMembers(read)
		),
		...groupingOf(node, read)
	})
}

/**
 * What a fold reads, and the value it delivers under each key column (`keys`): for a fold with group keys, its input as
 * it is, each key its input's column; for a total fold (ir/rel.ts FoldOver) read at an evaluation, its input's rows
 * whose key columns hold the keys' outer values (`members`), each key its outer value, lowered in the scope the fold
 * stands in, so read whatever its input holds there; for an aggregate-only fold, its input through B and the carried
 * constant group key, `present`, after it, one row per input row since B is a key of it, and a bound tuple of no field
 * has none.
 */
export type GroupRead =
	| {
			readonly kind: "keyed"
			readonly from: FromSource
			readonly bound: ColumnMap
			readonly keys: ColumnMap
	  }
	| {
			readonly kind: "total"
			readonly from: FromSource
			readonly bound: ColumnMap
			readonly keys: ColumnMap
			readonly members: ReadonlyArray<Expr>
	  }
	| {
			readonly kind: "aggregateOnly"
			readonly from: FromSource
			readonly bound: ColumnMap
			readonly keys: ColumnMap
			readonly present: Expr
	  }

/** The key values of a fold of no key. */
const noKeys: ColumnMap = new Map()

/**
 * Where a fold is read (GroupRead): at an evaluation of the scope it stands in (`evaluation`), a total fold its group
 * at its keys' outer values; or once for every evaluation at once (`whole`), a total fold every group its input holds,
 * as a grouped fold's, which its attachment joins to its parents, giving each parent with none the identities
 * (lower/shapes/attach pipelinedAttachment `whole`).
 */
export type FoldAt = "evaluation" | "whole"

/** What fold `node` reads of its input `input` in scope `env`, read at `at` (GroupRead). */
export const groupRead = (
	node: NodeOf<"Group">,
	cx: LowerContext,
	env: Env,
	input: InputSource,
	at: FoldAt
): GroupRead => {
	if (node.over.kind === "total" && at === "evaluation") {
		const keys = node.over.keys.map((k) => ({
			column: k.column,
			value: lowerExpr(cx, k.expr, env)
		}))
		return {
			kind: "total",
			from: input.item,
			bound: input.map,
			keys: new Map(keys.map((k) => [k.column, k.value])),
			members: keys.map((k) =>
				cx.equal(columnType(node.heading, k.column), columnIn(input.map, k.column), k.value)
			)
		}
	}
	if (node.keys.length > 0) {
		return { kind: "keyed", from: input.item, bound: input.map, keys: input.map }
	}
	const targets = appendNonEmpty(
		node.bound.columns.map((name) => target(columnIn(input.map, name))),
		target(lit.bool(true))
	)
	const origin = { kind: "node", node: node.id } as const
	const boundColumns = cx.freshColumns(node.bound.columns, origin)
	const presentColumn = cx.supply.column(origin)
	const alias = cx.relationAlias(origin)
	return {
		kind: "aggregateOnly",
		from: derived(
			namedQuery(operandSelect(keyedRead(targets, [input.item], [])), [
				...boundColumns.map((b) => b.column),
				presentColumn
			]),
			alias,
			false
		),
		bound: namedMap(alias, boundColumns),
		keys: noKeys,
		present: col(alias, presentColumn)
	}
}

/**
 * How a fold over `read` groups its rows: by its keys; aggregate-only, by the carried constant, into one row where its
 * input has any; or, total (ir/rel.ts FoldOver), not at all, one row each evaluation, every key its outer value, which
 * an ungrouped select may read beside its aggregates.
 */
export const groupingOf = (
	node: NodeOf<"Group">,
	read: GroupRead
): { readonly rows: "grouped" | "oneRow"; readonly groupBy: ReadonlyArray<Expr> } => {
	switch (read.kind) {
		case "total":
			return { rows: "oneRow", groupBy: [] }
		case "aggregateOnly":
			return { rows: "oneRow", groupBy: [read.present] }
		case "keyed":
			return { rows: "grouped", groupBy: node.keys.map((k) => columnIn(read.keys, k)) }
	}
}

/** The conditions a fold's read keeps its input's rows at: a total fold's at an evaluation, its group (`members`). */
export const groupMembers = (read: GroupRead): ReadonlyArray<Expr> =>
	read.kind === "total" ? read.members : []

/**
 * The identity of the aggregate a total fold delivers under `column` (ir/rel.ts FoldOver), as a literal of its type: its
 * value over no row.
 */
export const foldIdentity = (
	cx: LowerContext,
	node: NodeOf<"Group">,
	column: HeadingColumn
): Expr => {
	const identities = node.over.kind === "total" ? node.over.identities : []
	const identity = defined(
		identities.find((i) => i.name === column.name),
		`the identity of ${column.name}, an aggregate of a total fold`
	)
	return lowerLiteral(cx.names, identity.value, column.type)
}

/**
 * An aggregate of fold `node` as its read `read` delivers it under `column`: its call `value`, or, read at an
 * evaluation of a total fold, coalesce(value, identity) (ir/rel.ts FoldOver), its identity over no row, for every
 * aggregate alike (count's never applies, since count over no row is its zero already).
 */
export const foldedValue = (
	cx: LowerContext,
	node: NodeOf<"Group">,
	read: GroupRead,
	column: HeadingColumn,
	value: Expr
): Expr =>
	read.kind === "total"
		? { kind: "coalesce", args: [value, foldIdentity(cx, node, column)] }
		: value

/** This kind's entry of the conservative kind table (dispatch.ts). */
export const groupLowering: Lowerers<"Group"> = { Group: lowerGroup }
