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
 * EXPLAIN's averages over a node's loops, which PostgreSQL rounds, so each is the totals its print admits
 * (bench/harness/explain.ts admittedTotals), and the law refuses only what they prove, a second increment past twice
 * the first for every count they admit (test/support/growth.ts admitsLinearGrowth): no threshold chosen, no clock.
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
 * Past the moves, the shapes that edit each owner's items in place (move-cost.fixtures.ts shapes) reach the reads no
 * move reached, each a correlated subquery once: a redrawn row read each column an updated member sets by COALESCE of a
 * scalar subquery of the updated rows at its key (items put in place), and each owner column a put owner sets by one of
 * the owner's put rows at its group (owners and items put); each touched group whether the stratum's additions recount
 * it by an EXISTS of the deferring facts at its group (owners put); a put member's row merged with a refill's read each
 * column by a subquery of the refill's rows at its key, and the refill each copy it carries by one of the root's rows
 * at the owner's group (owners and items put); and the removals' recount each recounted column by COALESCE of a
 * subquery of the last members at the owner's key (items deleted), each PostgreSQL's SubPlan at a loop per row. Each
 * now reads its rows once: the redrawn rows and the touched groups one GROUP BY each of their own rows and the rows
 * that overlay them, the updated members', the put owners' and the deferring facts', each column the first of its rows'
 * by where they stand (write/family/removals.ts overlaid, deferringFacts); and the refilled and the recounted rows one
 * GROUP BY of every source's rows at their stored rows (keyset.ts mergedSources). Owners put also found the appends'
 * arms over the put owners reading them under one alias, which the structural audit refuses; each reads them under its
 * own (write/family/additions.ts).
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
import { admitsLinearGrowth } from "#test/support/growth.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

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
							admitsLinearGrowth([n.read, twice.read, four.read]),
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
			name: "linear growth: over n, 2n and 4n moved members, a cost of a fixed part and a part per member increments over the second step exactly twice what it increments over the first, and a quadratic one four times, refused only where every count EXPLAIN's rounded averages admit breaks it"
		},
		box: "each shape at n, 2n and 4n owners' members moved, each size on a fresh installation of 8,192 owners of three members each, at n of 128 and of 256",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/family/removals.ts",
				original:
					'\tconst kept = binary("-", storedCount, { ...countStar(), filter: col(t0, touched.removed) })\n',
				replacement:
					'\tconst t1 = w.cx.supply.relation(internal("touched removed"))\n\tconst kept = binary("-", storedCount, {\n\t\tkind: "subquery",\n\t\tquery: simpleSelect(\n\t\t\t[target(countStar())],\n\t\t\t[cteRefAs(touched.name, t1)],\n\t\t\tand([sameGroupExprs(w.names, family, tGroup, t1, touched.group), col(t1, touched.removed)])\n\t\t)\n\t})\n',
				why: "Each touched group's kept count is a scalar subquery of the touched rows at the group, as it was: PostgreSQL scans every touched row again for each group, the square of the members moved."
			},
			{
				file: "packages/engine/src/write/family/written.ts",
				original:
					"\t\t\t\tmapNonEmpty(held.sets, (s): Assignment => ({ column: s.column, value: col(h, s.value) }))\n",
				replacement:
					'\t\t\t\tmapNonEmpty(held.sets, (s): Assignment => {\n\t\t\t\t\tconst h2 = w.cx.supply.relation(internal("seamed row"))\n\t\t\t\t\treturn {\n\t\t\t\t\t\tcolumn: s.column,\n\t\t\t\t\t\tvalue: {\n\t\t\t\t\t\t\tkind: "subquery",\n\t\t\t\t\t\t\tquery: select(\n\t\t\t\t\t\t\t\tprovedCore(\n\t\t\t\t\t\t\t\t\t"keyed",\n\t\t\t\t\t\t\t\t\t[target(col(h2, s.value))],\n\t\t\t\t\t\t\t\t\t[cteRefAs(held.name, h2)],\n\t\t\t\t\t\t\t\t\tand(joinedAtKey(w, name, t, { name: held.name, at: h2 }, held.keys))\n\t\t\t\t\t\t\t\t)\n\t\t\t\t\t\t\t)\n\t\t\t\t\t\t}\n\t\t\t\t\t}\n\t\t\t\t})\n',
				why: "The seam UPDATE reads each row's successor by a scalar subquery of the seam rows at its key, as it read the groups: PostgreSQL scans every seam row again for each row it sets, the square of the members moved."
			},
			{
				file: "packages/engine/src/write/family/removals.ts",
				original:
					"\t\t\t\t\t\t\t\t\t\t: firstByTag(w, valueAt(i), col(d, tag), orderOf(c.key), c.type),\n",
				replacement:
					'\t\t\t\t\t\t\t\t\t\t: ((s: string, first: Shaped): Expr =>\n\t\t\t\t\t\t\t\t\t\t\t\t({ kind: "coalesce", args: [\n\t\t\t\t\t\t\t\t\t\t\t\t\t{\n\t\t\t\t\t\t\t\t\t\t\t\t\t\tkind: "subquery",\n\t\t\t\t\t\t\t\t\t\t\t\t\t\tquery: simpleSelect(\n\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t[target(col(s, columnAt(first, c.key)))],\n\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t[cteRefAs(first.name, s)],\n\t\t\t\t\t\t\t\t\t\t\t\t\t\t\tand(mapNonEmpty(member.layout.key, (k, j) => eq(col(s, columnAt(first, k.key)), valueAt(j))))\n\t\t\t\t\t\t\t\t\t\t\t\t\t\t)\n\t\t\t\t\t\t\t\t\t\t\t\t\t},\n\t\t\t\t\t\t\t\t\t\t\t\t\tfirstByTag(w, valueAt(i), col(d, tag), orderOf(c.key), c.type)\n\t\t\t\t\t\t\t\t\t\t\t\t] }))(w.cx.supply.relation(internal("final drawn")), defined(sources[0], "a written source")),\n',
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
				original: '\tcteRefAs(barrier, w.cx.supply.relation(internal("after deletions")))\n',
				replacement: '\tcteRefAs(barrier, barrier + " after deletions")\n',
				why: "Every write after a statement's deletions reads their barrier under one alias, as a member's re-insert and its update in place once did: lines moved defines the alias twice, which the structural audit refuses."
			},
			{
				file: "packages/engine/src/write/family/removals.ts",
				original: "\t\t\t\t\tconst reached: UpdatedRow = { at: (k) => col(x, columnAt(u, k)) }\n",
				replacement:
					'\t\t\t\t\tconst reached: UpdatedRow = {\n\t\t\t\t\t\tat: (k): Expr => {\n\t\t\t\t\t\t\tconst y = w.cx.supply.relation(internal("updated at key"))\n\t\t\t\t\t\t\treturn {\n\t\t\t\t\t\t\t\tkind: "subquery",\n\t\t\t\t\t\t\t\tquery: simpleSelect(\n\t\t\t\t\t\t\t\t\t[target(col(y, columnAt(u, k)))],\n\t\t\t\t\t\t\t\t\t[cteRefAs(u.name, y)],\n\t\t\t\t\t\t\t\t\tand(\n\t\t\t\t\t\t\t\t\t\tmapNonEmpty(member.relation.primary.fields, (f) =>\n\t\t\t\t\t\t\t\t\t\t\teq(col(y, columnAt(u, fieldColumnKey(f))), col(x, columnAt(u, fieldColumnKey(f))))\n\t\t\t\t\t\t\t\t\t\t)\n\t\t\t\t\t\t\t\t\t)\n\t\t\t\t\t\t\t\t)\n\t\t\t\t\t\t\t}\n\t\t\t\t\t\t}\n\t\t\t\t\t}\n',
				why: "Each updated member's row reads its value of each column by a scalar subquery of the updated rows at its key, as a redrawn row once read each column it does not draw by COALESCE of such a subquery and the stored value: PostgreSQL scans every updated row again for each, the square of the members put in place (items put in place)."
			},
			{
				file: "packages/engine/src/write/family/removals.ts",
				original: "\t\t\t...[...groups.fields].map(([k, f]) => [k, col(g, f.column)] as const)\n",
				replacement:
					'\t\t\t...[...groups.fields].map(([k, f]) => {\n\t\t\t\tif (facts === undefined || !facts.columns.has(k)) {\n\t\t\t\t\treturn [k, col(g, f.column)] as const\n\t\t\t\t}\n\t\t\t\tconst fx = w.cx.supply.relation(internal("put owner fact"))\n\t\t\t\tconst value: Expr = {\n\t\t\t\t\tkind: "coalesce",\n\t\t\t\t\targs: [\n\t\t\t\t\t\t{\n\t\t\t\t\t\t\tkind: "subquery",\n\t\t\t\t\t\t\tquery: simpleSelect(\n\t\t\t\t\t\t\t\t[target(col(fx, columnAt(facts, k)))],\n\t\t\t\t\t\t\t\t[cteRefAs(facts.name, fx)],\n\t\t\t\t\t\t\t\tand(\n\t\t\t\t\t\t\t\t\tmapNonEmpty(family.group, (gr, i) =>\n\t\t\t\t\t\t\t\t\t\teq(\n\t\t\t\t\t\t\t\t\t\t\tcol(fx, columnAt(facts, fieldColumnKey(gr.owner))),\n\t\t\t\t\t\t\t\t\t\t\tcol(g, defined(groups.group[i], "a group column"))\n\t\t\t\t\t\t\t\t\t\t)\n\t\t\t\t\t\t\t\t\t)\n\t\t\t\t\t\t\t\t)\n\t\t\t\t\t\t\t)\n\t\t\t\t\t\t},\n\t\t\t\t\t\tcol(g, f.column)\n\t\t\t\t\t]\n\t\t\t\t}\n\t\t\t\treturn [k, value] as const\n\t\t\t})\n',
				why: "A redrawn row reads each field of its owner the owner's put states by a scalar subquery of the owner's put rows at its group, as it once read its put owner's column by COALESCE of such a subquery and its stored copy: PostgreSQL scans every put owner again for each redrawn row, the square of the owners put (owners and items put)."
			},
			{
				file: "packages/engine/src/write/family/removals.ts",
				original: "\t\t\t\t\t\t\t\t\ttargetAs(recounted, groups.recounted),\n",
				replacement:
					'\t\t\t\t\t\t\t\t\ttargetAs(\n\t\t\t\t\t\t\t\t\t\tand([\n\t\t\t\t\t\t\t\t\t\t\trecounted,\n\t\t\t\t\t\t\t\t\t\t\t...deferringFacts(w, member, family, deferred).map((d) =>\n\t\t\t\t\t\t\t\t\t\t\t\tnotExists(\n\t\t\t\t\t\t\t\t\t\t\t\t\tsimpleSelect(\n\t\t\t\t\t\t\t\t\t\t\t\t\t\t[target(one)],\n\t\t\t\t\t\t\t\t\t\t\t\t\t\t[d.from],\n\t\t\t\t\t\t\t\t\t\t\t\t\t\tand([\n\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t...(d.where === undefined ? [] : [d.where]),\n\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t...mapNonEmpty(d.keys, (key, i) => eq(key, defined(tGroup[i], "a group key")))\n\t\t\t\t\t\t\t\t\t\t\t\t\t\t])\n\t\t\t\t\t\t\t\t\t\t\t\t\t)\n\t\t\t\t\t\t\t\t\t\t\t\t)\n\t\t\t\t\t\t\t\t\t\t\t)\n\t\t\t\t\t\t\t\t\t\t]),\n\t\t\t\t\t\t\t\t\t\tgroups.recounted\n\t\t\t\t\t\t\t\t\t),\n',
				why: "Each touched group reads whether the stratum defers its recount by a NOT EXISTS of the deferring facts at its group, as it once read an EXISTS of them: PostgreSQL reads every deferring fact again for each group, the square of the owners put (owners put)."
			},
			{
				file: "packages/engine/src/write/family/removals.ts",
				original:
					"\t\t\t\t\t\t\tcell === undefined ? col(s, installed(w, name, c.column)) : col(k, cell.column),\n",
				replacement:
					'\t\t\t\t\t\t\tcell === undefined\n\t\t\t\t\t\t\t\t? col(s, installed(w, name, c.column))\n\t\t\t\t\t\t\t\t: ((k2: string): Expr => ({\n\t\t\t\t\t\t\t\t\t\tkind: "subquery",\n\t\t\t\t\t\t\t\t\t\tquery: simpleSelect([target(col(k2, cell.column))], [cteRefAs(keyset.name, k2)], keyedAt(w, k2, keyset, s))\n\t\t\t\t\t\t\t\t\t}))(w.cx.supply.relation(internal("refilled at key"))),\n',
				why: "Each refilled row reads its value of each column a source draws by a scalar subquery of the merged sources at its key, as a merged row once read each by a subquery of its source: PostgreSQL scans every source row again for each refilled row, the square of the members a refill reaches (owners and items put)."
			},
			{
				file: "packages/engine/src/write/family/removals.ts",
				original:
					'\t\t\tvalue: (_, column) => col(k, defined(cells.get(column), "a recounted column\'s cell").column)\n',
				replacement:
					'\t\t\tvalue: (_, column) =>\n\t\t\t\t((k2: string): Expr => ({\n\t\t\t\t\tkind: "subquery",\n\t\t\t\t\tquery: simpleSelect(\n\t\t\t\t\t\t[target(col(k2, defined(cells.get(column), "a recounted column\'s cell").column))],\n\t\t\t\t\t\t[cteRefAs(keyset.name, k2)],\n\t\t\t\t\t\tkeyedAt(w, k2, keyset, o)\n\t\t\t\t\t)\n\t\t\t\t}))(w.cx.supply.relation(internal("recounted at owner")))\n',
				why: "Each recounted owner reads each recounted column by a scalar subquery of its families' last members at its key, as it once read COALESCE of such a subquery and the stored column: PostgreSQL scans every last member again for each owner it recounts, the square of the groups recounted (items deleted)."
			},
			{
				file: "packages/engine/src/write/family/removals.ts",
				original: "\t\t\treturn first === undefined || isKeyColumn(relation, c.key)\n",
				replacement: "\t\t\treturn first === undefined\n",
				why: "A refilled row reads each field of its key a put states as the first of its sources' values by their tags, the put's and the way's, not as the stored row's own, a value that binds no stored row's field: the rows the put and the refill both reach then bind no world, and the write of owners and items put fails, out of shared memory."
			},
			{
				file: "packages/engine/src/write/family/additions.ts",
				original: '\t\t\t\tconst p = w.cx.supply.relation(internal("put owner"))\n',
				replacement: '\t\t\t\tconst p = facts.name + " put owner"\n',
				why: "Every arm over the put owners' rows reads them under one alias, as the appends' last members once did: owners put defines the alias twice, which the structural audit refuses."
			},
			{
				file: "packages/engine/src/program/isolation/borrows.ts",
				original: "\t\t...served.relations()\n",
				replacement: "\t\t...[]\n",
				why: "Generate records the served writes of the relations a role holds a privilege on alone, as it once did: an Owner's put, which writes the rows of each family Owner owns, writes Book and Line, which no role is granted, so the runtime compile of the installed ChangeSet, reading its writes through the same ServedWrites, finds them unrecorded and refuses the lawful write as UnrecordedWrite."
			}
		]
	})
