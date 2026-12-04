/**
 * The cost of moving a family's members grows linearly with the members moved, on PostgreSQL 19: a ChangeSet deleting a
 * member of each of k owners' groups and putting another of each into another owner's group (write/family/removals.ts,
 * write/family/additions.ts), at k of n, 2n and 4n. Each owner holds three members of the family a case moves
 * (move-cost.fixtures.ts shapes): its items, a counted family whose members copy their owner's v; its books, each a
 * member of two counted families at once, its owner's and its shelf's; or its lines, a sequence. An even owner's member
 * 1 is deleted, so its group ends at its member 0, whose successor the removals set (write/family/written.ts
 * seamUpdate), and an odd owner's member 0, so its member 1 is drawn again into slot 0 (write/family/removals.ts
 * redraw); each owner's member 2 moves to the owner 4,096 on, appended past that group's last member, whose successor
 * the additions set.
 *
 * Property, for each shape: the rows the write's statements read and pair (rowsScannedAndPaired,
 * bench/harness/explain.ts: every scan's rows over all of its loops, and every pair a join examined past its keys, the
 * same whichever sort, hash or merge the planner chooses for a step) grow no faster than linearly with k: over k of n,
 * 2n and 4n, the increment over the second step, twice as wide as the first, is at most twice the increment over the
 * first. The bound is derived, not tuned: the check is exact for a linear cost, a·k + b incrementing by a·n and then by
 * 2a·n, Δ(4n − 2n) = 2·Δ(2n − n), whatever the sign of its fixed part, and a quadratic one shows four times, c·k²
 * incrementing by 3c·n² and then by 12c·n², past the bound by 6c·n² at every size. The figures are read back from
 * EXPLAIN's averages over a node's loops, which PostgreSQL rounds, so each is known within its slack
 * (rowsScannedAndPairedSlack, derived from the digits EXPLAIN prints), and the law holds the second increment to twice
 * the first within the slack the three figures add: no threshold chosen, no clock.
 *
 * Its red, G-PUT's plan of test/pg/write/carrier-keys' items moved at 1,024 owners: the removals statement read each
 * touched group's kept count and least changed slot by scalar subqueries of the touched rows at each touched row,
 * every touched row scanned each time, SubPlans at 2,048 loops removing 2,046 rows each, and the seam UPDATE read each
 * seam's successor by a scalar subquery of the groups at each row it set, SubPlans at 1,024 loops removing 1,023 each.
 * Past those, the removals statement read each written row's drawn values by a scalar subquery of its drawing family's
 * scan for each column, and its movers anti joined the removed rows within its loop over the touched groups, every
 * removed row read again for each group. Each now reads its rows once: the touched groups one GROUP BY of the touched
 * rows joined to their owner at its key, a counted family's first drawn slot its least touched slot no further than its
 * kept count; the seams one join of each family's seam rows to their stored rows at their key, several families' merged
 * by one GROUP BY (write/family/keyset.ts mergedSources); a member's written rows one GROUP BY of every source's rows,
 * each column's value the first of its sources' (keyset.ts firstByTag); and each kept member tests the removed rows at
 * its group and key, so the anti join stands above the join of groups and members. Lines moved also found every write
 * after the deletions reading their barrier under one alias, which the structural audit refuses; each reads it under its
 * own (write/family/removals.ts afterDeletions).
 *
 * The box, exhausted: each shape at a smallest n of 128 and of 256 owners, 8,192 owners stored, three members each, so
 * a stored relation read whole is never the cheaper plan at any size the law measures. Every size is measured on a
 * fresh installation that no ANALYZE has run on when the write begins: autovacuum is off on each of its tables before
 * its stored state is written, and the case checks that none ran (pg_stat_user_tables). Each size's write is applied
 * once, its statements each under EXPLAIN (ANALYZE, BUFFERS, SETTINGS, FORMAT JSON) in its place, its transaction ended
 * by ROLLBACK (bench/write/support/writes.ts explainedChange), and every statement of it passes the structural audit
 * (test/support/write-audit.ts), which refuses NULL and outer joins. The oracle is the law itself; test/pg/write's
 * fill-order and swarm properties and the write oracle judge the rows such writes leave.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	costOf,
	costText,
	features,
	type Shape,
	sketchGen
} from "#test/pg/write/move-cost/move-cost.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/**
 * Whether figures `f` at n, 2n and 4n, each within its slack `e` of the true count, grow no faster than linearly: the
 * true counts' second increment is at most twice their first, so the figures' is at most twice theirs plus the slack
 * the three add, e(4n) + 3·e(2n) + 2·e(n).
 */
const linear = (
	[f1, f2, f4]: readonly [number, number, number],
	[e1, e2, e4]: readonly [number, number, number]
): boolean => f4 - f2 - 2 * (f2 - f1) <= e4 + 3 * e2 + 2 * e1

/** The rows moving a family's members reads grow no faster than linearly with the members moved. */
export const theRowsMovingAFamilysMembersReadsGrowNoFasterThanLinearlyWithTheMembersMoved =
	property.exhaust(finite(sketchGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: features satisfies ReadonlyArray<Reached<Shape>>,
		check:
			({ substrate }, c: Case<Shape>) =>
			(sketch) =>
				Effect.provideServiceEffect(
					Effect.gen(function* () {
						const [n, twice, four] = yield* Effect.all([
							costOf(sketch.shape, sketch.n),
							costOf(sketch.shape, 2 * sketch.n),
							costOf(sketch.shape, 4 * sketch.n)
						])
						c.note(sketch.shape)
						for (const at of [n, twice, four]) {
							assert.equal(
								at.analyzed,
								0,
								`${sketch.shape}: the installation measured at ${at.keys} owners was analyzed`
							)
						}
						assert.ok(
							linear([n.read, twice.read, four.read], [n.slack, twice.slack, four.slack]),
							`${sketch.shape}: its write reads rows faster than linearly: ${Arr.join(
								Arr.map([n, twice, four], costText),
								"; "
							)}`
						)
					}),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "specification",
			name: "linear growth: over n, 2n and 4n moved members, a cost of a fixed part and a part per member increments over the second step exactly twice what it increments over the first, and a quadratic one four times, within the slack EXPLAIN's rounded averages leave each figure"
		},
		box: "each shape at n, 2n and 4n owners' members moved, each size on a fresh installation of 8,192 owners of three members each, at n of 128 and of 256",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/family/removals.ts",
				original:
					'\tconst kept = binary("-", storedCount, { ...countStar(), filter: col(t0, touched.removed) })\n',
				replacement:
					'\tconst t1 = supply.relation(internal("touched removed"))\n\tconst kept = binary("-", storedCount, {\n\t\tkind: "subquery",\n\t\tquery: simpleSelect(\n\t\t\t[target(countStar())],\n\t\t\t[cteRefAs(touched.name, t1)],\n\t\t\tand([sameGroupExprs(w.names, family, tGroup, t1, touched.group), col(t1, touched.removed)])\n\t\t)\n\t})\n',
				why: "Each touched group's kept count is a scalar subquery of the touched rows at the group, as it was: PostgreSQL scans every touched row again for each group, the square of the members moved."
			},
			{
				file: "packages/engine/src/write/family/written.ts",
				original:
					"\t\t\t\tmapNonEmpty(held.sets, (s): Assignment => ({ column: s.column, value: col(h, s.value) }))\n",
				replacement:
					'\t\t\t\tmapNonEmpty(held.sets, (s): Assignment => {\n\t\t\t\t\tconst h2 = supply.relation(internal("seamed row"))\n\t\t\t\t\treturn {\n\t\t\t\t\t\tcolumn: s.column,\n\t\t\t\t\t\tvalue: {\n\t\t\t\t\t\t\tkind: "subquery",\n\t\t\t\t\t\t\tquery: select(\n\t\t\t\t\t\t\t\tprovedCore(\n\t\t\t\t\t\t\t\t\t"keyed",\n\t\t\t\t\t\t\t\t\t[target(col(h2, s.value))],\n\t\t\t\t\t\t\t\t\t[cteRefAs(held.name, h2)],\n\t\t\t\t\t\t\t\t\tand(joinedAtKey(w, supply, name, t, { name: held.name, at: h2 }, held.keys))\n\t\t\t\t\t\t\t\t)\n\t\t\t\t\t\t\t)\n\t\t\t\t\t\t}\n\t\t\t\t\t}\n\t\t\t\t})\n',
				why: "The seam UPDATE reads each row's successor by a scalar subquery of the seam rows at its key, as it read the groups: PostgreSQL scans every seam row again for each row it sets, the square of the members moved."
			},
			{
				file: "packages/engine/src/write/family/removals.ts",
				original:
					"\t\t\t\t\t\t\t\t\t\t: firstByTag(w, valueAt(i), col(d, tag), orderOf(c.key), c.type),\n",
				replacement:
					'\t\t\t\t\t\t\t\t\t\t: ((s: string, first: Shaped): Expr =>\n\t\t\t\t\t\t\t\t\t\t\t\tfirstNonNull([\n\t\t\t\t\t\t\t\t\t\t\t\t\t{\n\t\t\t\t\t\t\t\t\t\t\t\t\t\tkind: "subquery",\n\t\t\t\t\t\t\t\t\t\t\t\t\t\tquery: simpleSelect(\n\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t[target(col(s, columnAt(first, c.key)))],\n\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t[cteRefAs(first.name, s)],\n\t\t\t\t\t\t\t\t\t\t\t\t\t\t\tand(mapNonEmpty(member.layout.key, (k, j) => eq(col(s, columnAt(first, k.key)), valueAt(j))))\n\t\t\t\t\t\t\t\t\t\t\t\t\t\t)\n\t\t\t\t\t\t\t\t\t\t\t\t\t},\n\t\t\t\t\t\t\t\t\t\t\t\t\tfirstByTag(w, valueAt(i), col(d, tag), orderOf(c.key), c.type)\n\t\t\t\t\t\t\t\t\t\t\t\t]))(supply.relation(internal("final drawn")), defined(sources[0], "a written source")),\n',
				why: "Each written row reads its value of each column it does not group by from the first source by a scalar subquery at its key, as its drawn values once were read from the drawing family's scan: PostgreSQL scans every row of that source again for each written row, the square of the members moved."
			},
			{
				file: "packages/engine/src/write/family/removals.ts",
				original:
					"\t\t\t\t\t\tsameGroupExprs(w.names, family, groupOf(x, removed), g, groups.group),\n",
				replacement: "",
				why: "A redraw's kept members test each removed row at their key alone, not at their group as well: PostgreSQL may then anti join the removed rows within its loop over the touched groups, every removed row read again for each group, the square of the members moved."
			},
			{
				file: "packages/engine/src/write/family/removals.ts",
				original: '\tcteRefAs(barrier, supply.relation(internal("after deletions")))\n',
				replacement: '\tcteRefAs(barrier, barrier + " after deletions")\n',
				why: "Every write after a statement's deletions reads their barrier under one alias, as a member's re-insert and its update in place once did: lines moved defines the alias twice, which the structural audit refuses."
			}
		]
	})
