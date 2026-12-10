/**
 * Reference props' join-condition.ts (test/support/reference-props/props.ts): the readers of a semi- or anti-join's
 * condition, logical/join-condition.ts pairsOf and onlyPairsOf as they stood beside it, a second implementation on
 * purpose. oxlint.config.ts refuses test/support/reference-props every import of a #compiler/logical module, so that
 * the props oracle reads none of the modules the props rewrite changes and holds the analysis to what it was, not to
 * itself: a fault in the engine's reading of a condition's pairs, a semi-join's paired dependencies or an anti-join's
 * absence, then differs from the reference's reading, where one module both read would share it and pass unseen. The
 * reference evaluator reads its existence tests' pairs here too (oracle/reference/evaluate.ts planExistence), refused
 * the logical modules alike. Test-only.
 */
import type { FieldName } from "#compiler/core/field-name.ts"
import type { NodeId } from "#compiler/core/ids.ts"
import type { ScalarExpr } from "#compiler/ir/expr.ts"
import type { ColumnPair } from "#compiler/ir/rel.ts"
import { baseOf } from "#compiler/ir/scalar.ts"
import { carrierEquality } from "#compiler/scalar/compute/registry.ts"

/** The column `e` reads of `node`, where `e` is a column reference to it. */
const columnAt = (e: ScalarExpr, node: NodeId): FieldName | undefined =>
	e.kind === "column" && e.column.node === node ? e.column.name : undefined

/**
 * The pair of columns a conjunct equates, where it is an equality of a column of `left` and one of `right`, in either
 * order, under the native equality of its first operand's carrier; undefined for any other conjunct.
 */
const pairOf = (e: ScalarExpr, left: NodeId, right: NodeId): ColumnPair | undefined => {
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
