/**
 * A workload's read derives each derived relation it joins once per statement (sql/bind.ts Binder derivedEntry,
 * lower/shapes attach and region), whatever PostgreSQL estimates. On PostgreSQL 19, over a ledger shaped as edullm's
 * QTI ledger (read-once.fixtures.ts): every XML element of every package one row of one table, the typed LOM views over
 * the manifests (a package's head, its status, its classification terms, each term a join of eight elements), the
 * current packages and every item of each under each term, and edullm's `sets`, each term a current package states with
 * how many current packages state it and how many items its item set holds.
 *
 * - **once**: packages stored, then as many again and more, the idea terms growing with them, each load standing the
 *   tables in a drawn pg_class state (test/support/advice.ts PgClassState: never vacuumed, counted empty, analyzed,
 *   skewed, large), each read run under the advice it carries once the plan laws hold over it: the terms read (`sets`)
 *   answers
 *   the host's count of every term's packages and items, the heads read (`versions`'s classifications) every current
 *   package with its three terms, and every scan either plan runs more than once, of a stored relation or of a CTE it
 *   derived once, handles fewer rows a run than there are packages, so its work grows with what it reads, not with its
 *   square, and the heads read reads each stored row at most twice. A parallel scan's leader and workers are one run of
 *   it. Before the plan was carried as advice, an installation whose sizes counted no row was outside the envelope
 *   (R1): there every estimate was one row and PostgreSQL read the classifications' eight elements by unparameterized
 *   inner scans, 2.5 s at 150 packages, 12.7 s at 450, where any counted state read them in 37 ms. Before a derived
 *   relation a region joins was derived once (rule 5b then, sql/bind.ts Binder derivedEntry now) it stood as the inner
 *   side of a nested loop PostgreSQL re-derived for each outer row, and the attachment's fold restricted ItemSet to
 *   each term inside its grouping, deriving it once per term: edullm's `sets` took six minutes at 206 packages. A
 *   derived set joined as a set would be scanned whole for each row of the region's other occurrences, or their join
 *   derived again for each of its rows, so the region reads the rest of itself once per row of the set, LATERAL by its
 *   values (lower/shapes/region keyedByOnce). An attachment's child no fold is read for each parent key inside, never
 *   joined beside its parents' keys, where PostgreSQL derived `versions`'s classifications of every package once per
 *   head (40 s at 183 heads); under declared statistics joined beside them they read 4.61 to 7.15 times the rows stored
 *   in every counted state, where read inside each head at most 1.79 times, and plan 4.7 times as long. The one rescan
 *   left is the items attachment's, the terms' folds scanned for each term, which grows with the square of the terms,
 *   in memory, never of a stored row. An existence test is read at each row that tests it, no CTE of the statement
 *   (cte-policy rule 5b): without the MATERIALIZED CTE rule 5b made of one, since deleted, PostgreSQL plans these reads
 *   within the bound under every counted state (lane S-PUSH's run at its deletion: 361 cases, every situation). Nor
 *   does this property kill the region's chain from a set derived once: without it these reads' SQL does not change, no
 *   region of theirs being past the collapse limit (each state's plans measured on a cluster of our own).
 */
import { property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	type ReadOnceFeature,
	readOnceGen,
	readOnceTemplate,
	runReadOnce
} from "#test/pg/lower-shapes/read-once.fixtures.ts"
import { pgClassStates } from "#test/support/advice.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A workload's read of derived relations reads each scan's rows once per row it joins them to, never every package's
 * again for each, however many packages are stored and however many terms they state.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 *
 * Its budget, measured (fastcycle's cull):
 *
 * @limitKind measured
 * @owner test/pg/lower-shapes/read-once.test.ts, this property's search
 * @unit cases of the rotating stream; the floor stream runs a quarter of them, rounded up
 * @scope one search of this property in one run; the steered phase's cases, its cap, run only while a required
 *   situation is pending
 * @evidence `TEST_SEED=2219874524 node_modules/.bin/toolchain-test kills test/pg/lower-shapes/read-once.test.ts` at its budget
 *   before, the runner's, runs 150 and steered 200, each kill's verdict printed with where its witnesses went red
 *   (judgedLine with the red's headline, a local print), in ~/.cache/grizzle-release/CULL-COMPUTE/kills-current.log;
 *   this budget run by path in run-budgets.log there
 * @observed 2026-11-23, 04:00 to 06:00 UTC
 * @environment cassowary, Ubuntu 26.04 on arm64 in AWS, 64 cores and 247 GiB at load 440 to 530; PostgreSQL 19 in
 *   memory (the family grizzle-m-cull-compute); Node 26.13.1; grizzle at dbcb09929 with lane CULL-COMPUTE's cull,
 *   vendor/toolchain at 2cc4817
 * @workload each declared kill applied alone and judged on the property's witnesses: its kept cases, its floor stream
 *   and its steered phase, which no run seed moves
 * @result its 2 kills went red on case 0 of its floor stream and case 4 of its floor stream, in the order it declares
 *   them
 * @decision the least runs whose floor stream, a quarter of them rounded up, holds its first 5 cases: 17; no headroom:
 *   a kill its witnesses stop killing fails the kill gate, which measures it again
 * @revalidate a change of its space, situations, kept cases or kills, of its label (the floor stream's seed), or of the
 *   runner's floor rule
 */
export const aWorkloadReadDerivesEachDerivedRelationOncePerStatementSoNoScanReadsEveryPackageForEachRowItJoins =
	property.explore(readOnceGen, {
		needs: { ledger: Substrate.rolledBack(readOnceTemplate) },
		situations: [
			"a package taken away",
			"every package current",
			...Arr.map(pgClassStates, (state) => `every table ${state}` as const)
		] satisfies ReadonlyArray<ReadOnceFeature>,
		check:
			({ ledger }, c) =>
			(drawn) =>
				Effect.flatMap(ledger, ({ connection, value }) =>
					runReadOnce(value.installed, connection, drawn, c)
				),
		oracle: {
			kind: "universal",
			name: "the host's count of every term's current packages and items and of every current package's terms, and bound: every scan either read runs more than once, of a stored relation or of a CTE it derived, reads fewer rows a run than the packages stored, at two sizes, in each pg_class state, a parallel scan's processes one run"
		},
		budget: { floor: 5, steered: 200 },
		kept: [
			{
				token: ReplayToken(
					"test/pg/lower-shapes/read-once.test.ts#aWorkloadReadDerivesEachDerivedRelationOncePerStatementSoNoScanReadsEveryPackageForEachRowItJoins:7f.0:0.0.0.0.0.0.0.0.0"
				),
				reason:
					'the read of the terms joins nine items at one level, past join_collapse_limit, so its first eight are a problem of their own leading the ninth; PostgreSQL\'s generated advice unrolls an outer-deep join whatever its problems (pgpa_join.c pgpa_unroll_join), JOIN_ORDER("DOC"@r37 r39@r37 … r53@r37), where grizzle carried JOIN_ORDER(("DOC"@r37 … r51@r37) r53@r37), a join order PostgreSQL did not plan (the plan laws)',
				since: "2026-12-09"
			}
		],
		kills: [
			{
				file: "packages/engine/src/sql/advice.ts",
				original:
					'\t\ttree.first.kind === "item" ? at(tree.first.item) : treeOrder(tree.first.tree, at),\n',
				replacement: "\t\torderText(tree.first, at),\n",
				why: "A problem leading the next is parenthesized in the join order: the read of the terms, nine items at one level, carries JOIN_ORDER((DOC … r51) r53), which PostgreSQL's generated advice, outer-deep, never states."
			},
			{
				file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
				original: '\t\t\t? { kind: "perKey" }\n\t\t\t: { kind: "whole" }\n',
				replacement: '\t\t\t? { kind: "perKey" }\n\t\t\t: { kind: "perKey" }\n',
				why: "A child no declared-key prefix binds is read per parent key: the items attachment reads each term's ItemSet through its purpose's value, which no key of Node leads with, every package's node scanned again for each term."
			},

			{
				file: "packages/engine/src/lower/shapes/attach/index.ts",
				original:
					"\t\t\t\tconst source = cx.apart(child, env)\n\t\t\t\treturn {\n\t\t\t\t\tfrom: [parent.item, source.item],\n\t\t\t\t\tchild: source.map,\n\t\t\t\t\twhere: correlationEqualities(cx, attach, child.heading, source.map, parentMap)\n\t\t\t\t}\n",
				replacement:
					"\t\t\t\tconst source = cx.wrapAs(keyedRows(cx, attach, env, parentMap, attach.correlation), child.heading, origin, true)\n\t\t\t\treturn { from: [parent.item, source.item], child: source.map, where: [] }\n",
				why: "A child no declared-key prefix binds is read with its correlation pushed in, LATERAL at each parent key: the items attachment derives each term's ItemSet again for every term, through its purpose's value, which no key of Node leads with, every package's node scanned again for each."
			}
		]
	})
