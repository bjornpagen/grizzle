import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { FieldName } from "#compiler/core/field-name.ts"
import {
	type ColumnPair,
	type NodeOf,
	type RelNode,
	storedClassType,
	storedColumnType
} from "#compiler/ir/rel.ts"
import { equalityIsIdentity, type ScalarType, sameScalarType } from "#compiler/ir/scalar.ts"
import {
	type ColumnEqualities,
	columnIn,
	type Env,
	equalitiesOver,
	equalTo,
	headingTargets,
	heldCtes,
	heldEnv,
	heldUnder,
	holdsInside,
	type InputSource,
	type LowerContext,
	noRestriction,
	restrictedEnv
} from "#compiler/lower/conservative/context.ts"
import { keySetCore, type RowKeys } from "#compiler/lower/conservative/keys.ts"
import type { AtLeft } from "#compiler/lower/conservative/semi-join/exists.ts"
import { headingRead } from "#compiler/lower/conservative/step/index.ts"
import { pushedInto } from "#compiler/lower/shapes/share/keyed.ts"
import type { Select } from "#compiler/sql/ast.ts"
import { col, derived, select, targetAs } from "#compiler/sql/build.ts"
import type { NameOrigin } from "#compiler/sql/naming.ts"

/**
 * A semi-join its right side drives at `on`, the column pairs its condition is (cte-policy semiJoinDriven): the right
 * side's keys at those pairs, a key set (conservative/keys.ts keySetCore) under what `keys` proves of the right side's
 * rows there, and for each key the left side at its values, read apart (step fencedRead, a
 * LATERAL subquery with an OFFSET PostgreSQL neither pulls up nor reorders), each value carried into the nodes under
 * the left side that read it (share/keyed.ts pushedInto), its region's chain led by the longest declared-key prefix
 * the key binds:
 *
 *   SELECT l.* FROM (SELECT [DISTINCT] r.k1, ... FROM <right> AS r) AS k,
 *     LATERAL (SELECT ... FROM <left at k> AS l WHERE l.k1 = k.k1 ... OFFSET 0) AS l
 *
 * Each left row matches the one key of its own values, so the keys, each once, keep the semi-join's rows, each once
 * where the left side holds it once: a stage's latest attempts beside the sitting's existence test read the sitting's
 * stage's item sessions by (child, stage), then their attempts by their key, where the test's EXISTS left PostgreSQL to
 * read the child's every attempt first.
 */
export const drivenSemiJoin = (
	cx: LowerContext,
	env: Env,
	node: NodeOf<"SemiJoin">,
	on: NonEmptyReadonlyArray<ColumnPair>,
	keys: RowKeys
): Select => {
	const origin = { kind: "node", node: node.id } as const
	const right = cx.source(node.right, env)
	const keysAlias = cx.relationAlias(origin)
	const pairs = mapNonEmpty(on, (p) => ({ ...p, column: cx.supply.column(origin) }))
	const keySet = derived(
		select(
			keySetCore(
				keys(on.map((p) => p.right)),
				mapNonEmpty(pairs, (p) => targetAs(columnIn(right.map, p.right), p.column)),
				[right.item],
				[]
			)
		),
		keysAlias
	)
	const read = readPerDrivingRow(
		cx,
		env,
		node.left,
		pairs.map((p) => ({ column: p.left, value: equalTo(col(keysAlias, p.column)) })),
		origin
	)
	const driving = new Map(
		pairs.flatMap((p) =>
			spelledByDriver(node, p) ? [[p.left, col(keysAlias, p.column)] as const] : []
		)
	)
	return select(
		cx.setOf(
			node,
			headingTargets(node.heading, new Map([...read.map, ...driving])),
			[keySet, read.item],
			[]
		)
	)
}

/**
 * Whether a column of a driven semi-join's left side is spelled by the right-side key it is paired with (`pair`): where
 * each side holds its column as a stored column of one type (storedType) whose equality is identity (ir/scalar.ts
 * equalityIsIdentity), the two hold one value of one PostgreSQL type in every row the semi-join delivers, so every
 * reader of the column, the ORDER BY of the order it is delivered in among them, reads the key set's, the outer side,
 * whose index scan PostgreSQL orders the rows by, never the fenced LATERAL's copy, whose equality PostgreSQL cannot see
 * through the OFFSET and so sorts by again. A float's, whose equal values differ in their zero's sign, keeps the left
 * side's own, and so does a column either side computes or stores at another type, which a reader would cast.
 */
const spelledByDriver = (node: NodeOf<"SemiJoin">, pair: ColumnPair): boolean => {
	const left = storedType(node.left, pair.left)
	const right = storedType(node.right, pair.right)
	return (
		left !== undefined &&
		right !== undefined &&
		equalityIsIdentity(left) &&
		sameScalarType(left, right)
	)
}

/**
 * The type a side of a semi-join holds its column `name` at as a stored column: an installed table's own
 * (ir/rel.ts storedColumnType), or a region's whose every binding of the column's class is one (storedClassType);
 * undefined for any other node.
 */
const storedType = (node: RelNode, name: FieldName): ScalarType | undefined => {
	if (node.kind !== "MatchRegion") {
		return storedColumnType(node, name)
	}
	const v = node.vars.find((x) => x.name === name)
	return v === undefined ? undefined : storedClassType(node, v)
}

/**
 * `node` read once per row of a driving set, each column of `restriction` equal to the driving row's value, apart (step
 * fencedRead, a LATERAL subquery with an OFFSET PostgreSQL neither pulls up nor reorders), each value carried into the
 * nodes under it that read it (atRowWalk), its region's chain led by the longest declared-key prefix the values bind: a
 * driven semi-join's left side at its right side's keys (drivenSemiJoin), and a page's rows at its window's driver rows
 * (lower/shapes/page/rows.ts drivenRows).
 */
export const readPerDrivingRow = (
	cx: LowerContext,
	env: Env,
	node: RelNode,
	restriction: ColumnEqualities,
	origin: NameOrigin
): InputSource => {
	const heading = cx.narrowing.heading(node)
	const query = cx.lateralQuery((inside) => {
		const placed = atRowWalk(inside, node, env, restriction)
		const source = inside.source(node, placed.env)
		const kept = equalitiesOver(
			inside,
			heading,
			source.map,
			restriction.filter((e) => !placed.held.includes(e))
		)
		return inside.leadRowCtes(
			headingRead(heading, source.map, source.item, kept.conditions, kept.among),
			placed.ctes
		)
	})
	return cx.wrapLateral(query, heading, origin, true)
}

/**
 * A node read at `restriction` as a row site reads it, each column at its value or among its values: `env` with the
 * node at them, held inside it where its lowering places a restriction there (context.ts holdsInside), and every node
 * under it the restriction reaches (share/keyed.ts pushedInto) lowered there at them, never read from a set the
 * statement derives once; the entries the node or a node under it holds so (context.ts heldUnder, `held`), which the
 * site then states no more; and the CTEs the site's query holds for the nodes under it read twice at them, defined at
 * their first read (context.ts restrictedRead). A driven semi-join's left side per right-side key, a page's rows per
 * driver row, and an existence test's right side at its left side's values (semi-join/exists.ts AtLeft), are read
 * so.
 */
export const atRowWalk: AtLeft = (cx: LowerContext, node, env, restriction) => {
	const holding = cx.openRowCtes()
	const placed = pushedInto(cx, node, restriction, "held", holding)
	const within = heldEnv(
		restrictedEnv(
			env,
			new Map([
				[node, holdsInside(node, restriction) ? restriction : noRestriction],
				...placed.restricted
			])
		),
		placed.held
	)
	return { env: within, held: heldUnder(within, node, restriction), ctes: heldCtes(holding) }
}
