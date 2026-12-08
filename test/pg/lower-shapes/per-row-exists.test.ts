/**
 * An existence test read once per row of its reader reads the stored relations of its right side at that row, each at
 * most once per row, never a set of their rows the statement derives once and scans again for each (lower/optimize/
 * cte-policy rule 5b). The boxes some pair of boxes lies below, the second box's key between the first's and the outer
 * box's, are a semi-join whose right side is the product of the two boxes, tested for each outer box. Rule 5b once
 * materialized that right side as a CTE of the statement, the product of every box with every box, which the EXISTS of
 * each outer box scanned from its first row until a pair met that box: under boxes stored in descending key order each
 * outer box's first pair lay past every pair of the boxes above it, and the rows touched grew with the cube of the
 * boxes (1,000 boxes: 25.5 s, 1.58M temp blocks read, 502M rows touched). Now the EXISTS reads the first box's relation
 * and probes the second by its key between the first's and the outer box's, for each outer box at most the boxes
 * stored per node (1,000 boxes descending: 254 ms, 504,500 rows touched). The first box binds no column of its own, so
 * each outer box's test reads its relation from its first row until a box at or below the outer box's: the square of
 * the boxes, not their sum, and serving's token 3, the same test beside a box read in order and taken first, is past
 * 30 s at 16,700 boxes stored descending, as it was.
 *
 * On PostgreSQL 19, over 400 to 1,000 boxes stored in ascending or descending key order, every table in each pg_class
 * state (test/support/advice.ts PgClassState), the read as a served Db of the full world runs it, under the advice it
 * carries.
 *
 * Oracle: the host's boxes, every box, the pair of a box with itself lying at it, and a bound: the rows the plan's
 * nodes touch over their loops, those they return and those their filters remove, at most the boxes stored for each
 * node and outer box, where the product touched the square of them for each; and the plan laws over the read's flight
 * (test/support/advice.ts servedRun).
 *
 * Features: boxes stored in descending key order; every table in each pg_class state.
 */
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	boxedGen,
	type PerRowExistsFeature,
	perRowExistsTemplate,
	runBelow
} from "#test/pg/lower-shapes/per-row-exists.fixtures.ts"
import { pgClassStates } from "#test/support/advice.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * The boxes some pair of boxes lies below are read in rows linear in the boxes for each outer box, its test a read of
 * the first box's relation and a probe of the second's at the outer box's key.
 *
 * Its budget, measured:
 *
 * @limitKind measured
 * @owner test/pg/lower-shapes/per-row-exists.test.ts, this property's search
 * @unit cases of the rotating stream; the floor stream runs a quarter of them, rounded up
 * @scope one search of this property in one run; the steered phase's cases, its cap, run only while a required
 *   situation is pending
 * @evidence `TEST_SEED=2219874524 pnpm exec toolchain-test kills test/pg/lower-shapes/existence-witness.test.ts
 *   test/pg/lower-shapes/row-sites.test.ts test/pg/lower-shapes/per-row-exists.test.ts` at this budget, its kill's
 *   verdict printed with where its witnesses went red (judgedLine with the red's headline, a local print), in
 *   ~/.cache/grizzle/S-PUSH-tmp/x-kills.log
 * @observed 2026-12-08, 19:45 to 19:50 UTC
 * @environment metis-box, Ubuntu 26.04.1 on arm64, 64 cores and 494 GiB at load 31 to 34; PostgreSQL 19.0; Node
 *   26.13.1; grizzle at 5be7fcab with lane S-PUSH's change, vendor/toolchain at 24178bf
 * @workload its kill applied alone and judged on the property's witnesses: its floor stream and its steered phase,
 *   which no run seed moves
 * @result its kill went red on the first case of its floor stream (seed 0x399089f0), 761 boxes stored in descending
 *   key order, never vacuumed: the product's scans touched past the bound
 * @decision 1, the least a generative search draws, whose floor stream holds that one case; no headroom: a kill its
 *   witnesses stop killing fails the kill gate, which measures it again
 * @revalidate a change of its space, situations or kill, of its label (the floor stream's seed), or of the runner's
 *   floor rule
 */
export const theBoxesSomePairOfBoxesLiesBelowAreReadInRowsLinearInTheBoxesForEachOuterBox =
	property.explore(boxedGen, {
		needs: { stored: Substrate.rolledBack(perRowExistsTemplate) },
		situations: [
			"stored in descending key order",
			...Arr.map(pgClassStates, (s) => `with every table ${s}` as const)
		] satisfies ReadonlyArray<PerRowExistsFeature>,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.flatMap(stored, (clone) => runBelow(clone, drawn, c)),
		oracle: {
			kind: "universal",
			name: "the host's boxes, and bound: the rows the plan's nodes touch over their loops at most the boxes stored for each node and outer box"
		},
		budget: { floor: 1, steered: 40 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
				original:
					"\t\tif (references < 2) {\n\t\t\tcontinue\n\t\t}\n\t\tconst cost = costClass(node)\n",
				replacement:
					'\t\tconst perRow =\n\t\t\tnode.kind !== "Recursive" &&\n\t\t\td.order.some((n) => (n.kind === "SemiJoin" || n.kind === "AntiJoin") && n.right === node)\n\t\tif (references < 2 && !perRow) {\n\t\t\tcontinue\n\t\t}\n\t\tconst cost = perRow && costClass(node) === "join" ? "expensive" : costClass(node)\n',
				why: "A semi-join's right side read once is a CTE of the statement, as rule 5b made it: the product of the two boxes is derived once and scanned from its first row for each outer box, and the rows touched grow with the cube of the boxes."
			}
		]
	})
