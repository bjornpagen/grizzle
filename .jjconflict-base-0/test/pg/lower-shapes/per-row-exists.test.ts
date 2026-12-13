/**
 * An existence test read once per row of its reader reads the stored relations of its right side at that row, each at
 * most once per row, never a set of their rows the statement derives once and scans again for each (lower/optimize/
 * cte-policy rule 5b). The boxes some pair of boxes lies below, the second box's key between the first's and the outer
 * box's, are a semi-join whose right side is the product of the two boxes, tested for each outer box. Rule 5b once
 * materialized that right side as a CTE of the statement, the product of every box with every box, which the EXISTS of
 * each outer box scanned from its first row until a pair met that box: under boxes stored in descending key order each
 * outer box's first pair lay past every pair of the boxes above it, and the rows touched grew with the cube of the
 * boxes (1,000 boxes: 25.5 s, 1.58M temp blocks read, 502M rows touched). Then the EXISTS read the first box's
 * relation and probed the second by its key between the first's and the outer box's; the first box binds no column of
 * its own, so each outer box's test read its relation from its first row until a box at or below the outer box's, the
 * square of the boxes (1,000 boxes descending: 254 ms, 504,500 rows touched), and serving's token 3, the same test
 * beside a box read in order and taken first, was past 30 s at 16,700 boxes stored descending.
 *
 * The test's conditions bound the first box's key only through the second's, `high.k >= low.k AND high.k <= outer.k`,
 * which implies `low.k <= outer.k` (sql/bind.ts orderingOf); its read takes that bound as a range of its key, stated in
 * its conditions, so each outer box's test reads each relation from its least key and stops at its first row, one row
 * per node and outer box (1,000 boxes descending: 28 ms, 6,000 rows touched; token 3: 231 ms, 83,503 rows touched).
 *
 * The second box's read is a derived table the test joins to the first's by `high.k >= low.k` alone, a range no hash
 * class serves, so it is read per row of the first box, the range pushed into its read, where its key's index holds it
 * (sql/bind.ts derivedEntry, `#hashes`). Joined as a set it was derived whole, and PostgreSQL's Nested Loop filtered the
 * range after joining, a binding no index condition held (kept: 400 boxes stored descending, every table never
 * vacuumed).
 *
 * On PostgreSQL 19, over 400 to 1,000 boxes stored in ascending or descending key order, every table in each pg_class
 * state (test/support/advice.ts PgClassState), the read as a served Db of the full world runs it, under the advice it
 * carries.
 *
 * Oracle: the host's boxes, every box, the pair of a box with itself lying at it, and a bound: the rows the plan's
 * nodes touch over their loops, those they return and those their filters remove, at most the boxes stored for each
 * node, one for each outer box, where the product touched the square of them for each and the first box's whole read
 * the boxes stored before it; and the plan laws over the read's flight (test/support/advice.ts servedRun).
 *
 * Features: boxes stored in descending key order; every table in each pg_class state.
 */
import { property, ReplayToken } from "@bjornpagen/testing/property"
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
 * The boxes some pair of boxes lies below are read in rows linear in the boxes, each outer box's test a range of the
 * first box's key at or below the outer box's and a probe of the second's between them.
 *
 * Its budget, measured:
 *
 * @limitKind measured
 * @owner test/pg/lower-shapes/per-row-exists.test.ts, this property's search
 * @unit cases of the rotating stream; the floor stream runs a quarter of them, rounded up
 * @scope one search of this property in one run; the steered phase's cases, its cap, run only while a required
 *   situation is pending
 * @evidence `TEST_SEED=2219874524 node_modules/.bin/toolchain-test kills test/pg/lower-shapes/per-row-exists.test.ts` at
 *   this budget, its kills' verdicts printed with where their witnesses went red (judgedLine with the red's headline,
 *   a local print), in ~/.cache/grizzle/S-PUSH-tmp/hashfix/g/kills.log
 * @observed 2026-12-09, 11:38 UTC
 * @environment metis-box, Ubuntu 26.04.1 on arm64, 64 cores and 494 GiB at load 122 to 131; PostgreSQL 19.0; Node
 *   26.13.1; grizzle at 5f504e70 with lane S-PUSH's change, vendor/toolchain at 436562a
 * @workload its kills each applied alone and judged on the property's witnesses: its kept case, its floor stream and
 *   its steered phase, which no run seed moves
 * @result its 3 kills went red on its kept case, 400 boxes stored in descending key order, every table never
 *   vacuumed: the product's scans touched 32,322,000 rows past the bound of 2,800, the first box's read from its first
 *   row 81,800 past 2,400, and the second box's read joined as a set filtered its range after joining, a binding no
 *   index condition held
 * @decision 1, the least a generative search draws, whose floor stream holds that one case; no headroom: a kill its
 *   witnesses stop killing fails the kill gate, which measures it again
 * @revalidate a change of its space, situations or kill, of its label (the floor stream's seed), or of the runner's
 *   floor rule
 */
export const theBoxesSomePairOfBoxesLiesBelowAreReadInRowsLinearInTheBoxes = property.explore(
	boxedGen,
	{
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
			name: "the host's boxes, and bound: the rows the plan's nodes touch over their loops at most the boxes stored for each node, one for each outer box"
		},
		budget: { floor: 1, steered: 40 },
		kept: [
			{
				token: ReplayToken(
					"test/pg/lower-shapes/per-row-exists.test.ts#theBoxesSomePairOfBoxesLiesBelowAreReadInRowsLinearInTheBoxes:-:0.0.0"
				),
				reason:
					"400 boxes stored descending, every table never vacuumed (lane S-PUSH's fuzz at main 26aa5737): the second box's read, a derived table joined to the first's by `high.k >= low.k` alone, was set-joined, sql/bind.ts #hashes judging the range hashed, so PostgreSQL's Nested Loop filtered BOX_2.k >= BOX_1.k after joining, a binding no index condition held (the plan laws' Law 2)",
				since: "2026-12-09"
			}
		],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
				original:
					"\t\tif (references < 2) {\n\t\t\tcontinue\n\t\t}\n\t\tconst cost = costClass(node)\n",
				replacement:
					'\t\tconst perRow =\n\t\t\tnode.kind !== "Recursive" &&\n\t\t\td.order.some((n) => (n.kind === "SemiJoin" || n.kind === "AntiJoin") && n.right === node)\n\t\tif (references < 2 && !perRow) {\n\t\t\tcontinue\n\t\t}\n\t\tconst cost = perRow && costClass(node) === "join" ? "expensive" : costClass(node)\n',
				why: "A semi-join's right side read once is a CTE of the statement, as rule 5b made it: the product of the two boxes is derived once and scanned from its first row for each outer box, and the rows touched grow with the cube of the boxes."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\tconst offered = ordering.implied(written, before)\n",
				replacement: "\t\tconst offered: ReadonlyArray<Expr> = []\n",
				why: "A read's range is its own conjuncts' alone again: the first box's read, bounded only through the second's key, reads from its first row until a box at or below the outer box's, under boxes stored descending every box stored before it for each outer box, the square of the boxes."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\t\tif (c.kind !== "binary" || c.op !== "=") {\n\t\t\treturn false\n\t\t}\n',
				replacement: '\t\tif (c.kind !== "binary" || c.op !== "=") {\n\t\t\treturn true\n\t\t}\n',
				why: "A hash class is judged to serve every conjunct but an `=`, a range among them: the second box's read, joined to the first's by a range alone, is joined as a set, derived whole, and PostgreSQL's Nested Loop filters the range after joining, a binding no index condition holds."
			}
		]
	}
)
