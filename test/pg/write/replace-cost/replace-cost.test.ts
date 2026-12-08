/**
 * The cost of replacing a stored unit grows linearly with the unit, on PostgreSQL 19: a ChangeSet deleting a stored
 * unit whole and inserting it again in one stratum (write/delete/unit.ts), edullm's re-publish of a package, at units of
 * n, 2n and 4n rows. The unit is a Doc owning a tree of nodes as its counted family's members (qti-pie's and edullm's
 * shape, a test's tree of instances), an ordered family of lines, and a counted family of tags, each family one group
 * of the unit's size. The tree is a complete tree of four children a node, numbered in breadth-first order, so each node
 * has a path from its root and siblings before it; or a root with every other node its child, so every node has every
 * other as a sibling. The unit is replaced by the same value, every row kept and none written, or with its first child,
 * its first line or its first tag changed, which breaks the kept rows of a tree behind that node, of a sequence behind
 * that line, and of a counted group with that tag.
 *
 * Property, for each situation and tree: the rows the write's statements read and pair (rowsScannedAndPaired,
 * bench/harness/explain.ts: every scan's rows over all of its loops, and every pair a join examined past its keys, the
 * same whichever sort, hash or merge the planner chooses for a step) grow no faster than linearly with the unit, and so
 * do the unit delete's alone, the write's statements that delete, and its borrow statement's and guard's alone, the two
 * that write no row (`borrowed`): over n, 2n and 4n, the increment over the second step, twice as wide as the first, is
 * at most twice the increment over the first. A cost of a fixed part and a part per
 * row, a·n + b, increments by a·n and then by 2a·n, exactly twice, whatever the sign of its fixed part: a unit of n
 * nodes holds n − 1 children, so a read of each node's parent finds n − 1 rows, 99, 199 and 399, which no ratio of
 * sizes admits, since a negative fixed part more than doubles; a cost with any term above linear increments by more than
 * twice, at every size. The figures are read back from EXPLAIN's averages over a node's loops, which PostgreSQL rounds
 * (199 rows over 200 loops print as 0.99 a loop, read back as 198), so each figure is known within its slack
 * (rowsScannedAndPairedSlack, derived from the digits EXPLAIN prints), and the law holds the second increment to twice
 * the first within the slack the three figures add: no threshold chosen, no clock. A kept-row judgement that reads a
 * row's group, its earlier siblings or its path once per row grows by more, as does a nested loop pairing each row
 * with every row of the unit, its pairs counted as the inner side hands them up at each loop. The unit's placements
 * cross: each a member of its Doc's counted family and of its assembly's, so a replace beside a new Doc placing one of
 * the unit's assemblies keeps none of the unit's placements, every group reached across the crossing (write/delete/
 * unit.ts wholeAcross), whose walk reads each broken group once, its members once a group, where a walk over the broken
 * rows read a group again for every row of it, the square of the unit. The replace's borrow statement and the guard
 * beside it (write/borrow/statement.ts) read the unit's rows at the keys the write names, each by a lookup at its key's
 * sources, the arm's last item (write/borrow/plan.ts siteValues), which the binder makes one index probe of the
 * looked-up relation for each key the sources drive: each statement reads, for each lookup, the rows its keys find,
 * here the unit's placements by their doc and by their assembly, 2n rows. A lookup read ahead of its sources read its
 * relation whole, the second unit's rows beside the unit's, once for each key its sources handed it, while its keys
 * were their source rows: the census's red (replay 1.0.0) read 673,000, 1,373,200 and 2,893,600 rows by the borrow
 * statement and 653,000, 1,293,200 and 2,573,600 by its guard at 100, 200 and 400 rows a family, where each now reads
 * 200, 400 and 800. A held or learned lookup driven by its keys' source rows, each of the unit's members carrying its
 * owner's key, probes once a member and reads the unit at each probe, its square: the census's second red (replay
 * 1.0.0, its first child changed in a complete tree) read 41,305, 162,605 and 645,205 rows by the borrow statement and
 * guard together, where a lookup driven by its keys as a set (siteValues, ArmReader keySet), one probe a distinct key,
 * reads 1,305, 2,605 and 5,205. A lookup read ahead of the set of its keys has no item before it to be sought at, so
 * the binder reads its relation whole and joins it to the keys by a hash: a cost linear in the units, which the law
 * of growth admits, but one that grows with the unit beside the replaced one, which the write leaves alone, where a
 * lookup sought at its keys reads none of it. Its first child changed in a complete tree at 100 rows a family, such a
 * lookup's borrow statement and guard read and paired 26,905 rows beside 3,200 rows a family and 14,105 beside 1,600.
 * So the borrow statement and guard are measured at n beside half the second unit too, and read there the rows they
 * read beside the whole of it, within the slack the two figures add: what they read is constant in the size of the
 * unit beside.
 * The borrow statement is ungrouped, so each aggregate of its arms' keys stands under a COALESCE whose last argument is
 * the empty array of its type, the array it hands the borrow function and records for the guard where its arms find no
 * key, as the structural audit asks of an aggregate an empty input makes NULL. The pages the statements read and
 * the temp they wrote are reported beside the rows, unjudged. Every size is measured on a fresh installation that no
 * ANALYZE has run on when the write begins: autovacuum is off on each of its tables before the unit a case stores first
 * is committed, so no analyze races the write however long the case waits, and the case checks that the installation
 * and the store ran none of their own (pg_stat_user_tables). Every statement of the write passes the structural audit
 * (test/support/write-audit.ts), which refuses NULL and outer joins.
 *
 * The box, exhausted: each situation in each tree at a smallest size n of 100 and of 200 rows, the unit stored beside a
 * second unit of 3,200 rows a family that the write leaves alone (`beside`), and at n beside one of 1,600. Each size's
 * write is applied once, its statements each under EXPLAIN (ANALYZE, BUFFERS, SETTINGS, FORMAT JSON) in its place, its
 * transaction ended by ROLLBACK (bench/write/support/writes.ts explainedChange). The oracle is the law itself;
 * test/pg/write/whole judges the rows the same statements write and keep against a model of the units.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	beside,
	costOf,
	costText,
	type Feature,
	features,
	sketchGen
} from "#test/pg/write/replace-cost/replace-cost.fixtures.ts"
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

/**
 * The rows replacing a stored unit reads grow no faster than linearly with the unit, and its borrow statement and guard
 * read none of the unit beside it.
 */
export const theRowsReplacingAStoredUnitReadsGrowNoFasterThanLinearlyWithTheUnit = property.exhaust(
	finite(sketchGen),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: features satisfies ReadonlyArray<Reached<Feature>>,
		check:
			({ substrate }, c: Case<Feature>) =>
			(sketch) =>
				Effect.provideServiceEffect(
					Effect.gen(function* () {
						const [n, twice, four, apart] = yield* Effect.all([
							costOf(sketch.situation, sketch.tree, sketch.n, beside),
							costOf(sketch.situation, sketch.tree, 2 * sketch.n, beside),
							costOf(sketch.situation, sketch.tree, 4 * sketch.n, beside),
							costOf(sketch.situation, sketch.tree, sketch.n, beside / 2)
						])
						c.note(`${sketch.situation} in ${sketch.tree}`)
						for (const at of [n, twice, four, apart]) {
							assert.equal(
								at.analyzed,
								0,
								`${sketch.situation}: the installation measured at ${at.cost.rows} rows a family beside ${at.cost.beside} was analyzed`
							)
						}
						const sizes = Arr.join(Arr.map([n.cost, twice.cost, four.cost], costText), "; ")
						assert.ok(
							linear(
								[n.cost.read, twice.cost.read, four.cost.read],
								[n.cost.readSlack, twice.cost.readSlack, four.cost.readSlack]
							),
							`${sketch.situation} in ${sketch.tree}: its unit delete reads rows faster than linearly: ${sizes}`
						)
						assert.ok(
							linear(
								[n.cost.borrowed, twice.cost.borrowed, four.cost.borrowed],
								[n.cost.borrowedSlack, twice.cost.borrowedSlack, four.cost.borrowedSlack]
							),
							`${sketch.situation} in ${sketch.tree}: its borrow statement and guard read rows faster than linearly: ${sizes}`
						)
						assert.ok(
							Math.abs(n.cost.borrowed - apart.cost.borrowed) <=
								n.cost.borrowedSlack + apart.cost.borrowedSlack,
							`${sketch.situation} in ${sketch.tree}: its borrow statement and guard read rows of the unit beside it: ${costText(n.cost)}; ${costText(apart.cost)}`
						)
						assert.ok(
							linear(
								[n.cost.written, twice.cost.written, four.cost.written],
								[n.cost.writtenSlack, twice.cost.writtenSlack, four.cost.writtenSlack]
							),
							`${sketch.situation} in ${sketch.tree}: its replace reads rows faster than linearly: ${sizes}`
						)
					}),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "specification",
			name: "linear growth: over n, 2n and 4n rows, a cost of a fixed part and a part per row increments over the second step exactly twice what it increments over the first, whatever the sign of its fixed part, and a cost above linear by more, within the slack EXPLAIN's rounded averages leave each figure; and the rows the borrow statement and guard read at n the same beside half the unit beside, within the slack of the two figures, the rows a lookup finds at its keys"
		},
		box: "each situation of the box at units of n, 2n and 4n nodes, lines and tags, each size on a fresh installation, at n of 100 and of 200, and at n beside half the unit beside",
		kept: [
			{
				token: ReplayToken(
					"test/pg/write/replace-cost/replace-cost.test.ts#theRowsReplacingAStoredUnitReadsGrowNoFasterThanLinearlyWithTheUnit:-:1.0.0"
				),
				reason:
					"census 3 RED 18: the unit delete read 5,696, 11,394 and 22,798 rows at 100, 200 and 400 rows a family, which a ratio of sizes refused (2 rows past double): each node's parent read finds n − 1 rows, a negative fixed part, and EXPLAIN's two-decimal averages read 199 rows over 200 loops back as 198 and 399 over 400 as 400",
				since: "2026-11-29"
			},
			{
				token: ReplayToken(
					"test/pg/write/replace-cost/replace-cost.test.ts#theRowsReplacingAStoredUnitReadsGrowNoFasterThanLinearlyWithTheUnit:-:4.0.0"
				),
				reason:
					"the crossing (write/delete/unit.ts wholeAcross): Doc 1 and its assemblies replaced identically beside a new Doc placing Doc 1's first assembly read 30,908, 101,810 and 363,614 rows at 100, 200 and 400 placements, the walk over broken rows reading the Doc's whole group of placements again for every placement of it, until the walk went over groups",
				since: "2026-11-30"
			}
		],
		kills: [
			{
				file: "packages/engine/src/write/delete/unit.ts",
				original: "and([eq(col(x, f), tagOf(tag)), eq(rowOf(at), col(x, t))])",
				replacement: "eq(col(x, f), tagOf(tag))",
				why: "The walk of the broken groups fetches every owner of a family at each broken group of it, where it fetches the group's own at its tuple id: each step pairs every broken group with every owner and every owner's members, so the crossing's unit delete reads the square of the unit."
			},
			{
				file: "packages/engine/src/write/delete/unit.ts",
				original:
					"\tconst returnings = mapNonEmpty(unitRelations(units, below), (relation): FamilyReturning => {\n",
				replacement:
					"\tconst returnings = mapNonEmpty([...unitRelations(units, below), ...unitRelations(units, below)], (relation): FamilyReturning => {\n",
				why: "The unit delete deletes each relation's rows by two DELETEs, a CTE of each in its statement: the replace's unit deletes Doc's and Asm's rows twice over where one set-based DELETE of each deletes them."
			},
			{
				file: "packages/engine/src/write/borrow/plan.ts",
				original: "\t\t\t\tfrom: [...reader.from, made.item],\n",
				replacement: "\t\t\t\tfrom: [made.item, ...reader.from],\n",
				why: "A borrow's lookup is its arm's first item, ahead of the derived table of its keys, which no item before it binds: the binder reads the looked-up relation whole and joins it to the keys by a hash, the unit beside among it, its first child changed in a complete tree at 100 rows a family read and paired 26,905 rows by the borrow statement and guard beside 3,200 rows a family and 14,105 beside 1,600."
			},
			{
				file: "packages/engine/src/write/borrow/statement.ts",
				original:
					'\tconst [ids, exclusive] = [\n\t\tfirstNonNull([taken.ids, lit.text("{}", arrayType(types.bigint))]),\n\t\tfirstNonNull([taken.exclusive, lit.text("{}", arrayType(types.boolean))])\n\t]\n',
				replacement: "\tconst [ids, exclusive] = [taken.ids, taken.exclusive]\n",
				why: "The recorded borrow statement hands the borrow function and its guard's settings each aggregate as it is, NULL where its arms find no key: an aggregate in an ungrouped query, which the structural audit refuses."
			}
		]
	}
)
