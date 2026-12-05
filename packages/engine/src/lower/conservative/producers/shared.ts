import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { ScalarExpr } from "#compiler/ir/expr.ts"
import type { Heading, NodeOf, ProducerNode } from "#compiler/ir/rel.ts"
import { baseOf, isRangeCarrier, type RangeCarrier } from "#compiler/ir/scalar.ts"
import {
	columnIn,
	type ColumnMap,
	type Env,
	factSetCore,
	type LowerContext,
	refuseStep,
	targetFacts
} from "#compiler/lower/conservative/context.ts"
import { lowerExpr } from "#compiler/lower/conservative/expr/index.ts"
import type {
	BuiltinFunctionName,
	Expr,
	FromItem,
	OperandSelect,
	Target
} from "#compiler/sql/ast.ts"
import { keyedSet, provedCore, select, simpleSelect, target } from "#compiler/sql/build.ts"

/**
 * How the produced heading's rows are a set: a set of facts by their identity (`distinct`, producedQuery); a plain core
 * whose targets key the sets it reads, by the
 * producer's construction (`keyed`, a pack's grouped key and the disjoint components of one multirange); a plain core
 * under the physical analysis's proof that they are unique (`certified`); or a plain core whose rows may repeat
 * (`operand`), which stands only where the node is realized plain because its consumers make its rows a set, as any
 * plain node's query does (shapes/index.ts withoutBoundary). A plain core claims no proof nothing made.
 */
export type ProducedRows = "distinct" | "keyed" | "certified" | "operand"

/**
 * How a pack's contributions, the carried columns and the range range_agg folds, are a set: SELECT DISTINCT over its
 * input, or a plain read of an input that is a set, keyed by them (`keyed`), as the physical analysis proves where it
 * keys that input by the carried columns and the range. range_agg folds keyed rows, never a projection's repeats.
 */
export type Contributions = "distinct" | "keyed"

/** Which set boundaries a producer's lowering emits; only a pack has contributions. */
export interface ProducerForm {
	readonly produced: ProducedRows
	readonly contributions: Contributions
}

/**
 * The conservative baseline: every boundary.
 *
 * What the range producers share: the form a lowering takes, the range arguments, and the carried columns.
 *
 * A producer is evaluated once per binding of its input, the complete bound tuple of the rule, and yields zero or more
 * facts of its carried columns and the produced range. The conservative lowering closes every producer with a set
 * boundary over the produced heading, its facts' (producedQuery `distinct`): different bindings can yield the same
 * piece. The optimized lowering (lower/shapes/ranges) reuses the same builders and drops a boundary only where the
 * physical facts prove its rows a set without it, or where the node's consumers make them one, so both artifacts spell
 * every producer alike apart from their set boundaries.
 */
export const conservativeProducerForm: ProducerForm = {
	produced: "distinct",
	contributions: "distinct"
}

/**
 * SELECT <targets> FROM <from> [WHERE <where>] over the produced heading `heading`, each target its column at its
 * position, a set as `rows` states or an operand; `distinct`, a set of facts by their identity (context.ts factSetCore),
 * a carried float's -0 and +0 two of them.
 */
export const producedQuery = (
	rows: ProducedRows,
	heading: Heading,
	targets: NonEmptyReadonlyArray<Target>,
	from: ReadonlyArray<FromItem>,
	where: Expr | undefined
): OperandSelect => {
	switch (rows) {
		case "distinct":
			return select(factSetCore(targetFacts(heading, targets), from, where))
		case "keyed":
			return select(keyedSet(targets, from, where, "a producer's rows keyed by its construction"))
		case "certified":
			return select(provedCore("certified", targets, from, where))
		case "operand":
			return simpleSelect(targets, from, where)
	}
}

/**
 * The range carrier of the range expression `e`, or MalformedDescription: the checker builds every producer argument as
 * a range, and validation checks only that it reads the producer's input.
 */
const rangeCarrierOf = (e: ScalarExpr, at: string): RangeCarrier => {
	const carrier = e.type.carrier
	if (!isRangeCarrier(carrier)) {
		return refuseStep(
			"MalformedDescription",
			at,
			`a range argument of the producer, not a value of ${carrier}`
		)
	}
	return carrier
}

/** A unary producer's range argument lowered where `scope` is in scope. */
export const rangeArgument = (
	cx: LowerContext,
	node: ProducerNode<"rangePack">,
	scope: Env,
	at: string
): { readonly arg: Expr; readonly carrier: RangeCarrier } => {
	const [a] = node.args
	const carrier = rangeCarrierOf(a, at)
	return { arg: lowerExpr(cx, a, scope), carrier }
}

/** A binary producer's range arguments lowered where `scope` is in scope, both of one range carrier. */
export const rangeArguments = (
	cx: LowerContext,
	node: ProducerNode<"rangeIntersection" | "rangeDifference">,
	scope: Env,
	at: string
): { readonly args: readonly [Expr, Expr]; readonly carrier: RangeCarrier } => {
	const [a, b] = node.args
	const carrier = rangeCarrierOf(a, at)
	if (rangeCarrierOf(b, at) !== carrier) {
		return refuseStep("MalformedDescription", at, `ranges of one range type for ${node.producer}`)
	}
	const left = lowerExpr(cx, a, scope)
	const right = lowerExpr(cx, b, scope)
	return { args: [left, right], carrier }
}

/** The range constructor over each endpoint carrier, with its default bounds, start included and end excluded. */
const rangeConstructors = {
	int4: "int4range",
	int8: "int8range",
	date: "daterange"
} as const satisfies Readonly<Record<string, BuiltinFunctionName>>

/**
 * A range from its ends' arguments lowered where `scope` is in scope, two endpoints of one carrier, and the range
 * constructor of that carrier, or MalformedDescription: the checker builds both as endpoints of one range type.
 */
export const endpointArguments = (
	cx: LowerContext,
	node: ProducerNode<"rangeFromEnds">,
	scope: Env,
	at: string
): {
	readonly args: readonly [Expr, Expr]
	readonly constructor: (typeof rangeConstructors)[keyof typeof rangeConstructors]
} => {
	const [a, b] = node.args
	const carrier = baseOf(a.type).carrier
	if (carrier !== "int4" && carrier !== "int8" && carrier !== "date") {
		return refuseStep(
			"MalformedDescription",
			at,
			`a range endpoint of the producer, not a value of ${carrier}`
		)
	}
	if (baseOf(b.type).carrier !== carrier) {
		return refuseStep("MalformedDescription", at, `endpoints of one type for ${node.producer}`)
	}
	return {
		args: [lowerExpr(cx, a, scope), lowerExpr(cx, b, scope)],
		constructor: rangeConstructors[carrier]
	}
}

/**
 * The targets of the carried columns, columns of the input, read from `map`: the produced heading is the carried
 * columns, then the produced range (valid DAG).
 */
export const carriedTargets = (node: NodeOf<"Produce">, map: ColumnMap): ReadonlyArray<Target> =>
	node.carried.map((name) => target(columnIn(map, name)))
