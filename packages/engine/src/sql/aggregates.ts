/**
 * The aggregates of an expression that a query core's emptiness reaches: the builtin aggregates whose answer over no
 * row is NULL, and a walk that finds each aggregate call whose NULL can reach an expression's value. The printer
 * refuses an ungrouped core's bare array_agg by them (sql/print.ts coreClauses); the test kernel's structural audit
 * refuses every one of them in an ungrouped core.
 */
import {
	type BuiltinFunctionName,
	type Expr,
	type FunctionCall,
	type OrderItem,
	presentItems
} from "#compiler/sql/ast.ts"
import { amongArray } from "#compiler/sql/build.ts"

/** The builtin aggregates that yield NULL over no input row; count is zero there. */
const nullOnEmptyAggregates: ReadonlySet<BuiltinFunctionName> = new Set<BuiltinFunctionName>([
	"sum",
	"avg",
	"min",
	"max",
	"bool_and",
	"bool_or",
	"range_agg",
	"jsonb_agg",
	"percentile_disc",
	"percentile_cont",
	"mode"
])

/**
 * Whether a call, where an ungrouped core reaches it, answers NULL over no row: an aggregate of nullOnEmptyAggregates,
 * or array_agg (sql/ast.ts ArrayAggregateRef), whose stated empty answer, sql/build.ts rowsArray's, the walk below never
 * reaches, standing as it does before a COALESCE's literal.
 */
export const nullOnEmpty = (call: FunctionCall): boolean => {
	switch (call.fn.kind) {
		case "arrayAgg":
			return true
		case "builtin":
			return nullOnEmptyAggregates.has(call.fn.name)
		case "qualified":
			return false
	}
}

/**
 * Calls f on every function call of an expression that is not windowed, which in a query core is an aggregate when
 * it names one, and whose NULL can reach the expression's value: none before a COALESCE's last argument where that is a
 * literal, which no NULL is, so an aggregate's NULL over empty input falls through to it (lower/shapes/share/keyed.ts
 * carries a copy of no row at a driver row as the empty arrays, `coalesce(array_agg(x), '{}')`). Nested queries are not
 * entered: each is a core of its own.
 */
export const forEachAggregateCall = (e: Expr, f: (call: FunctionCall) => void): void => {
	const all = (list: ReadonlyArray<Expr>): void => {
		for (const item of list) {
			forEachAggregateCall(item, f)
		}
	}
	const ordered = (items: ReadonlyArray<OrderItem>): void => {
		all(items.map((item) => item.expr))
	}
	const whens = (branches: ReadonlyArray<{ readonly when: Expr; readonly result: Expr }>): void => {
		for (const branch of branches) {
			all([branch.when, branch.result])
		}
	}
	switch (e.kind) {
		case "column":
		case "excluded":
		case "returning":
		case "param":
		case "clock":
		case "literal":
		case "exists":
		case "subquery":
		case "array":
		case "domainValue":
		case "plVar":
		case "plSpecial":
		case "field":
		case "user":
		case "regclass":
			return
		case "cast":
		case "access":
		case "collate":
		case "negate":
		case "not":
		case "isNotNull":
		case "isTrue":
		case "complement":
		case "lowerAscii":
			forEachAggregateCall(e.expr, f)
			return
		case "attribute":
			forEachAggregateCall(e.record, f)
			return
		case "nullif":
			all([e.expr, e.absent])
			return
		case "subscript":
			all([e.array, e.index])
			return
		case "binary":
			all([e.left, e.right])
			return
		case "and":
		case "or":
		case "greatest":
		case "least":
			all(e.args)
			return
		case "coalesce":
			all(e.args[e.args.length - 1]?.kind === "literal" ? [] : e.args)
			return
		case "between":
			all([e.expr, e.low, e.high])
			return
		case "equalsAny":
			all([e.expr, e.array])
			return
		case "among":
			all([e.among.columns[0].expr, amongArray(e.among)])
			return
		case "inList":
			all([e.expr, ...e.list])
			return
		case "rowCompare":
		case "imageDiffers":
			all(e.pairs.flat())
			return
		case "composite":
			all(presentItems(e.items))
			return
		case "rowJson":
			all(e.items)
			return
		case "case":
			whens(e.whens)
			forEachAggregateCall(e.else, f)
			return
		case "simpleCase":
			forEachAggregateCall(e.operand, f)
			whens(e.whens)
			forEachAggregateCall(e.else, f)
			return
		case "exhaustiveCase":
			forEachAggregateCall(e.operand, f)
			whens(e.whens)
			return
		case "call":
			if (e.over === undefined) {
				f(e)
			}
			all(e.args)
			if (e.star && e.filter !== undefined) {
				forEachAggregateCall(e.filter, f)
			}
			if (!e.star) {
				ordered(e.orderBy)
				ordered(e.withinGroup)
			}
			if (e.over !== undefined) {
				all(e.over.partitionBy)
				ordered(e.over.orderBy)
			}
			return
	}
}
