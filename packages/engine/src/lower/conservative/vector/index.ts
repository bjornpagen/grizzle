import { isNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { refuse, refuseWith } from "#compiler/core/canonical.ts"
import type { SourceLoc } from "#compiler/core/loc.ts"
import { type FactOrderColumn, factOrderItems } from "#compiler/ir/compare.ts"
import { describeOp, type ScalarExpr } from "#compiler/ir/expr.ts"
import { baseOf, type ScalarType } from "#compiler/ir/scalar.ts"
import {
	columnIn,
	factSetCore,
	headingFacts,
	type Lowerers,
	type NodeLowerer
} from "#compiler/lower/conservative/context.ts"
import { admitsArity, nativeOp, operandCarriers } from "#compiler/scalar/compute/registry.ts"
import type { BinaryOperator, Expr } from "#compiler/sql/ast.ts"
import { and, arrayOf, lit, qualifiedCall, select, rowCount } from "#compiler/sql/build.ts"

/**
 * The extension's functions this lowering emits, by scalar operation.
 *
 * pgvector in the conservative lowering.
 *
 * Two things lower here.
 *
 * Every scalar operation over a vector, for queries and for persistent expressions alike (physical/ddl/expr.ts), so
 * a CHECK and a query spell one native tree. Each is qualified by the installation's vector schema, which is resolved
 * at installation and never assumed to be on the search_path:
 *
 * - Distance.cosine is the extension's function, `"vector_ext"."cosine_distance"(a, b)`, wherever it appears:
 *   in a projection, a filter, an order, a fold. The `<=>` operator is never emitted here: only approximateNearest's
 *   optimized lowering spells it, because the HNSW opclass advertises that operator as its ordering operation and an
 *   operator-ordered SELECT can take the ANN path once an index exists. The function computes the
 *   identical native arithmetic and no index can order by it. Both operands are vectors of one dimension count,
 *   which the builder checks and this lowering checks again for a Description from a JavaScript caller.
 * - The comparisons are the extension's operators, `a OPERATOR("vector_ext".=) b`, its B-tree equality and order of
 *   stored float32 components. BETWEEN and IN resolve their operators by name through the search_path, so over
 *   vectors BETWEEN is spelled by the comparisons it stands for, `a >= lo AND a <= hi`, each qualified, and IN as the
 *   `= ANY` PostgreSQL parses an IN list of constants into (parse_expr.c transformAExprIn), at the qualified operator
 *   (`memberArray`): `a OPERATOR("vector_ext".=) ANY ('{"[0,1]","[1,0]"}'::"vector_ext"."vector"(2)[])`, a membership
 *   as a builtin IN list is one (sql/bind.ts bindingBy), which an index on `a` seeks each member of, and an IN of one
 *   member the equality with it. LEAST and GREATEST compare through the type's default B-tree opclass, which needs no
 *   name lookup, and stay one construct.
 *
 * The ApproximateNearest node, whose conservative form is the exact top-k of its sealed source: the source is
 * a set of its facts (context.ts factSetCore), then ordered by the score column ascending, the cosine distance the
 * checker traced `by` to, then by every other heading column ascending, and then by each float's zero sign (ir/compare.ts
 * factOrderItems), so the choice of k facts is a function of the source alone and never rests on a key; LIMIT takes
 * `take`. It is the complete exact candidate set an approximate retrieval may underfill or miss
 * neighbours of, the baseline the optimized `<=>` lowering is measured against for recall, never its substitute: its
 * ORDER BY names the score column the source computed with cosine_distance, so no HNSW index can drive it.
 */
export const vectorFunctions = { cosineDistance: "cosine_distance", norm: "vector_norm" } as const

const qualifiedBinary = (op: BinaryOperator, left: Expr, right: Expr, schema: string): Expr => ({
	kind: "binary",
	op,
	left,
	right,
	schema
})

/**
 * The array of an IN's members over vectors (lowerVectorOp `in`), each a vector literal (lower/conservative/expr
 * lowerLiteral, pgvector's input text): one text-format array literal of their texts, each between double quotes, a
 * backslash or double quote inside after a backslash (array_in), cast to the array of their type, so `vector_in` reads
 * each text as its literal reads it. An IN's members are literals (ir/desc.ts `in`), so a member of any other form is a
 * malformed description.
 */
const memberArray = (members: NonEmptyReadonlyArray<Expr>, at: SourceLoc): Expr => {
	const texts = members.map((m) =>
		m.kind === "literal" && m.value.kind === "text" ? m.value.value : undefined
	)
	const [first] = members
	const type = first.kind === "literal" ? arrayOf(first.type) : undefined
	if (type === undefined || !texts.every((t) => t !== undefined)) {
		return refuse(
			"MalformedDescription",
			at,
			"the members of an IN over vectors, each a vector literal"
		)
	}
	const elements = texts.map((t) => `"${t.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`)
	return lit.text(`{${elements.join(",")}}`, type)
}

/** The dimension count of a vector-valued type, or undefined for a type of any other carrier. */
const vectorDims = (t: ScalarType): number | undefined => {
	const base = baseOf(t)
	return base.carrier === "vector" ? base.typmod.dims : undefined
}

/** The SQL of one scalar operation whose operands or result are vectors, qualified by `vectorSchema`. */
export const lowerVectorOp = (
	expr: ScalarExpr & { readonly kind: "op" },
	args: ReadonlyArray<Expr>,
	at: SourceLoc,
	vectorSchema: string
): Expr => {
	const native = nativeOp(expr.op)
	if (native === undefined) {
		return refuseWith({
			_tag: "UnsupportedOperation",
			at: at,
			capability: {
				kind: "lowering",
				gap: { kind: "vector", vector: { kind: "catalogue", op: describeOp(expr.op) } }
			}
		})
	}
	const dims = expr.args.map((a) => vectorDims(a.type))
	if (
		!operandCarriers(native.operands).every((c) => c === "vector") ||
		!dims.every((d) => d !== undefined)
	) {
		return refuseWith({
			_tag: "UnsupportedOperation",
			at: at,
			capability: {
				kind: "lowering",
				gap: {
					kind: "vector",
					vector: {
						kind: "operands",
						op: describeOp(expr.op),
						carriers: expr.args.map((a) => baseOf(a.type).carrier)
					}
				}
			}
		})
	}
	if (!admitsArity(native.operands, args.length)) {
		return refuse("MalformedDescription", at, `the operands of ${describeOp(expr.op)}`)
	}
	const [first, ...rest] = dims
	if (first === undefined || !rest.every((d) => d === first)) {
		return refuseWith({
			_tag: "UnsupportedOperation",
			at: at,
			capability: { kind: "lowering", gap: { kind: "vector", vector: { kind: "dimensions" } } }
		})
	}
	const sql = native.sql
	const [a, b] = args
	const operands = (): readonly [Expr, Expr] => {
		if (a === undefined || b === undefined) {
			return refuse("MalformedDescription", at, `the operands of ${describeOp(expr.op)}`)
		}
		return [a, b]
	}
	switch (sql.kind) {
		case "function": {
			if (native.fn !== "cosineDistance" || sql.owner !== "vector") {
				return refuseWith({
					_tag: "UnsupportedOperation",
					at: at,
					capability: {
						kind: "lowering",
						gap: { kind: "vector", vector: { kind: "function", name: sql.name } }
					}
				})
			}
			return qualifiedCall(
				{
					kind: "qualified",
					schema: vectorSchema,
					name: vectorFunctions.cosineDistance,
					volatility: "IMMUTABLE"
				},
				operands()
			)
		}
		case "infix":
			if (sql.owner !== "vector") {
				return refuseWith({
					_tag: "UnsupportedOperation",
					at: at,
					capability: {
						kind: "lowering",
						gap: { kind: "vector", vector: { kind: "operator", name: sql.op } }
					}
				})
			}
			return qualifiedBinary(sql.op, ...operands(), vectorSchema)
		case "between": {
			const [x, low, high] = args
			if (x === undefined || low === undefined || high === undefined) {
				return refuse("MalformedDescription", at, `the operands of ${describeOp(expr.op)}`)
			}
			return and([
				qualifiedBinary(">=", x, low, vectorSchema),
				qualifiedBinary("<=", x, high, vectorSchema)
			])
		}
		case "in": {
			const [x, ...list] = args
			if (x === undefined) {
				return refuse("MalformedDescription", at, "the operand of an IN")
			}
			if (!isNonEmpty(list)) {
				return lit.bool(false)
			}
			const [only, second] = list
			return second === undefined
				? qualifiedBinary("=", x, only, vectorSchema)
				: { kind: "equalsAny", expr: x, array: memberArray(list, at), schema: vectorSchema }
		}
		case "least":
		case "greatest": {
			const [x, ...more] = args
			if (x === undefined) {
				return refuse("MalformedDescription", at, `the operands of ${describeOp(expr.op)}`)
			}
			return { kind: sql.kind, args: [x, ...more] }
		}
		case "prefix":
		case "cast":
		case "and":
		case "or":
		case "not":
		case "difference":
		case "subset":
		case "disjoint":
		case "adjoin":
		case "endsWith":
		case "contains":
		case "collapse":
		case "lowerAscii":
		case "parseFloat8":
		case "parseNumeric":
		case "floatBits":
		case "utf16Length":
		case "library":
		case "zoneLibrary":
		case "epochDay":
		case "dateOfEpochDay":
		case "canonical":
		case "searchPart":
		case "textSearch":
			return refuseWith({
				_tag: "UnsupportedOperation",
				at: at,
				capability: {
					kind: "lowering",
					gap: { kind: "vector", vector: { kind: "sql", op: describeOp(expr.op) } }
				}
			})
	}
}

/**
 * ApproximateNearest in the baseline: the source's first k facts by its score, a double precision column of the heading,
 * which is the source's (valid DAG), then by every other column, a fact order (ir/compare.ts factOrderItems).
 */
const lowerApproximateNearest: NodeLowerer<"ApproximateNearest"> = (node, cx, env) => {
	const input = cx.source(node.source, env)
	const items = factOrderItems(
		[
			...node.heading.filter((c) => c.name === node.score),
			...node.heading.filter((c) => c.name !== node.score)
		].map((c): FactOrderColumn => ({
			expr: columnIn(input.map, c.name),
			type: c.type,
			direction: "asc"
		}))
	)
	return {
		...select(factSetCore(headingFacts(node.heading, input.map), [input.item], undefined)),
		orderBy: items,
		limit: rowCount(cx.boundExpr(node.take))
	}
}

/** This kind's entry of the conservative kind table (dispatch.ts). */
export const approximateNearestLowering: Lowerers<"ApproximateNearest"> = {
	ApproximateNearest: lowerApproximateNearest
}
