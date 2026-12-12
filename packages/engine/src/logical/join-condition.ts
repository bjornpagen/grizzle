/**
 * A semi- or anti-join's condition (ir/rel.ts SemiJoin): one predicate over its two sides, held as its conjuncts. An
 * equality of a column of each side, under the native equality of the left's carrier, is a conjunct as any other; a
 * reader that seeks one side by the other (an index probe, a key carried across, a demanded column) reads those
 * equalities as the column pairs they equate (pairsOf), and a conjunct of any other form, a theta conjunct, stays a
 * condition its lowering evaluates beside them.
 */

import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import type { FieldName } from "#compiler/core/field-name.ts"
import type { NodeId } from "#compiler/core/ids.ts"
import { exprClosure, type ExprSpec, type ScalarExpr, storedColumn } from "#compiler/ir/expr.ts"
import type { ColumnPair, Heading } from "#compiler/ir/rel.ts"
import { baseOf } from "#compiler/ir/scalar.ts"
import { carrierEquality } from "#compiler/scalar/compute/registry.ts"
import { plainType } from "#compiler/scalar/native.ts"

/** A side of a semi- or anti-join as its condition reads it: its label and its heading. */
interface Side {
	readonly id: NodeId
	readonly heading: Heading
}

/** The column `name` of `side`'s heading, which holds it. */
const columnOf = (side: Side, name: FieldName) =>
	defined(
		side.heading.find((c) => c.name === name),
		`a condition's column ${name} of ${side.id}, in its heading`
	)

/**
 * The conjunct `left.l = right.r`: the native equality of the left column's carrier (scalar/compute/registry.ts
 * carrierEquality) over the two columns, each read at its own type, built by `expr`.
 */
export const pairConjunct = (
	expr: (spec: ExprSpec) => ScalarExpr,
	left: Side,
	l: FieldName,
	right: Side,
	r: FieldName
): ScalarExpr => {
	const a = columnOf(left, l)
	const b = columnOf(right, r)
	return expr({
		kind: "op",
		form: "fixed",
		op: carrierEquality(baseOf(a.type).carrier),
		args: [
			expr(storedColumn(left.id, a.name, a.type)),
			expr(storedColumn(right.id, b.name, b.type))
		],
		type: plainType("bool"),
		nonNull: "strict",
		volatility: "immutable"
	})
}

/** The conjuncts equating each pair of `pairs`, in order (pairConjunct). */
export const pairConjuncts = (
	expr: (spec: ExprSpec) => ScalarExpr,
	left: Side,
	right: Side,
	pairs: ReadonlyArray<ColumnPair>
): ReadonlyArray<ScalarExpr> => pairs.map((p) => pairConjunct(expr, left, p.left, right, p.right))

/** The column `e` reads of `node`, where `e` is a column reference to it. */
const columnAt = (e: ScalarExpr, node: NodeId): FieldName | undefined =>
	e.kind === "column" && e.column.node === node ? e.column.name : undefined

/**
 * The pair of columns a conjunct equates, where it is an equality of a column of `left` and one of `right`, in either
 * order, under the native equality of its first operand's carrier; undefined for any other conjunct.
 */
export const pairOf = (e: ScalarExpr, left: NodeId, right: NodeId): ColumnPair | undefined => {
	if (e.kind !== "op" || e.args.length !== 2) {
		return undefined
	}
	const [a, b] = e.args
	if (a === undefined || b === undefined || e.op !== carrierEquality(baseOf(a.type).carrier)) {
		return undefined
	}
	const at = (l: ScalarExpr, r: ScalarExpr): ColumnPair | undefined => {
		const ln = columnAt(l, left)
		const rn = columnAt(r, right)
		return ln === undefined || rn === undefined ? undefined : { left: ln, right: rn }
	}
	return at(a, b) ?? at(b, a)
}

/** The column pairs among a condition's conjuncts, in order (pairOf); every other conjunct left out. */
export const pairsOf = (
	on: ReadonlyArray<ScalarExpr>,
	left: NodeId,
	right: NodeId
): ReadonlyArray<ColumnPair> =>
	on.flatMap((e) => {
		const p = pairOf(e, left, right)
		return p === undefined ? [] : [p]
	})

/** The column pairs a condition is, where every conjunct is one (pairOf); undefined where a conjunct is not. */
export const onlyPairsOf = (
	on: ReadonlyArray<ScalarExpr>,
	left: NodeId,
	right: NodeId
): ReadonlyArray<ColumnPair> | undefined => {
	const pairs = pairsOf(on, left, right)
	return pairs.length === on.length ? pairs : undefined
}

/** The columns of `node` a condition's conjuncts read, each once, in the order they are first read. */
export const conditionColumns = (
	on: ReadonlyArray<ScalarExpr>,
	node: NodeId
): ReadonlyArray<FieldName> => {
	const columns = new Set<FieldName>()
	for (const e of exprClosure(on)) {
		const name = columnAt(e, node)
		if (name !== undefined) {
			columns.add(name)
		}
	}
	return [...columns]
}

/**
 * The sides of a condition between `left` and `right` whose columns it matches as patterns: a relation parameter's
 * Text.patternColumn read as a match's pattern (ir/expr.ts `callMatch` whose pattern operand is a column of the side).
 */
export const patternSidesOf = (
	on: ReadonlyArray<ScalarExpr>,
	left: NodeId,
	right: NodeId
): ReadonlySet<"left" | "right"> =>
	new Set(
		exprClosure(on).flatMap((e) => {
			if (e.kind !== "op" || e.form !== "callMatch") {
				return []
			}
			const pattern = e.args[1]
			return pattern?.kind !== "column"
				? []
				: pattern.column.node === right
					? (["right"] as const)
					: pattern.column.node === left
						? (["left"] as const)
						: []
		})
	)

/** The columns of `node` a condition matches as patterns (patternSidesOf), each once, in the order first matched. */
export const patternColumnsOf = (
	on: ReadonlyArray<ScalarExpr>,
	node: NodeId
): ReadonlyArray<FieldName> => [
	...new Set(
		exprClosure(on).flatMap((e) => {
			if (e.kind !== "op" || e.form !== "callMatch") {
				return []
			}
			const pattern = e.args[1]
			return pattern?.kind === "column" && pattern.column.node === node ? [pattern.column.name] : []
		})
	)
]
