import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { ColumnPair, NodeOf, RelNode } from "#compiler/ir/rel.ts"
import {
	type ColumnEqualities,
	columnIn,
	type Env,
	equalitiesOver,
	equalTo,
	freshCtes,
	headingTargets,
	heldEnv,
	heldUnder,
	holdsInside,
	type InputSource,
	type LowerContext,
	noRestriction,
	restrictedEnv,
	withLeading
} from "#compiler/lower/conservative/context.ts"
import { keySetCore, type RowKeys } from "#compiler/lower/conservative/keys.ts"
import type { AtLeft } from "#compiler/lower/conservative/semi-join/exists.ts"
import { headingRead } from "#compiler/lower/conservative/step/index.ts"
import { pushedInto } from "#compiler/lower/shapes/share/keyed.ts"
import type { Select } from "#compiler/sql/ast.ts"
import { col, conjunction, derived, select, targetAs } from "#compiler/sql/build.ts"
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
				undefined
			)
		),
		keysAlias,
		false
	)
	const read = readPerDrivingRow(
		cx,
		env,
		node.left,
		pairs.map((p) => ({ column: p.left, value: equalTo(col(keysAlias, p.column)) })),
		origin
	)
	return select(
		cx.setOf(node, headingTargets(node.heading, read.map), [keySet, read.item], undefined)
	)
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
	const placed = atRowWalk(node, env, restriction)
	const source = cx.source(node, placed.env)
	const heading = cx.narrowing.heading(node)
	const kept = equalitiesOver(
		cx,
		heading,
		source.map,
		restriction.filter((e) => !placed.held.includes(e))
	)
	return cx.wrapAs(
		withLeading(
			headingRead(heading, source.map, source.item, conjunction(kept.conditions), kept.among),
			placed.ctes
		),
		heading,
		origin,
		true
	)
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
export const atRowWalk: AtLeft = (node, env, restriction) => {
	const holding = freshCtes<RelNode>()
	const placed = pushedInto(node, restriction, "held", holding)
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
	return { env: within, held: heldUnder(within, node, restriction), ctes: holding.ctes }
}
