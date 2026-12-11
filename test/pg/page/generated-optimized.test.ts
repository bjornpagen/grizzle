/**
 * The page runtime on generated ordered queries, through the optimized artifact, which the page compiler builds and the
 * runtime runs (generated.ts states the property).
 *
 * Oracle: the conservative lowering's complete sorted distinct result D, which the windows of each walk cut, each
 * window's attachments D's children of its delivered rows.
 *
 * Features: generated.ts's PageFeature, every required one.
 */
import { type Budget, ReplayToken } from "@bjornpagen/testing/property"
import { generatedProperty } from "#test/pg/page/generated.ts"

/**
 * Its search budget: 1 run of its rotating stream, so a floor of 1 (a quarter of the runs, rounded up), and at most
 * 1,136 steered cases, the phase that runs only while a required situation is unreached. Its witnesses, the floor and
 * the steered phase, are fixed by its identity, so every run seed reaches its situations and judges its kills alike.
 *
 * @limitKind measured
 * @owner test/pg/page/generated-optimized.test.ts's property, its search
 * @unit cases: the rotating stream's runs, and the steered phase's most
 * @scope one run of the property, on any run seed: its kept cases, its floor, its steered phase and its rotating stream
 * @evidence ~/.cache/grizzle/CULL-PAGEREC-notes, its first measurement: kills0.log, `toolchain-test kills
 *   test/pg/recursion test/pg/page/generated-optimized.test.ts` at the pre-conversion budgets, each kill's first red
 *   witness printed by a local line in the kills command's report, never committed; m1run.log and m2run.log with their
 *   run records m1run.json and m2run.json, `toolchain-test run` of the module at the budgets in @workload, every kill
 *   judged after its search and none answered by a cached verdict; final1.log and final1.json, the same at this budget
 *   under a verdict cache of its own. ~/.cache/grizzle/PAGEORDER-notes, its revalidation once the generator drew every
 *   heterogeneous union keyed by its groups' shared fields and the pair of heading groups and several pages by
 *   position was required: red.log, the property red at 58fc1a9a2 on a keyless union's page, refused; run3-green.log and
 *   run3-green.json, `toolchain-test run` of the module at this budget; kills.log, `toolchain-test kills` of it, no kill
 *   answered by a cached verdict; never committed. Each run under TEST_SEED=2219874524, its budget rewritten for the
 *   run where @workload names another. ~/.cache/grizzle/G-LAWS-logs, its revalidation once PAGE-NEGZERO-DISTINCT kept
 *   the case of a relation parameter of a real's 0 and -0 and added two kills: pg47.log, `toolchain-test run` of the module beside
 *   the PostgreSQL tests the change reaches, at this budget; kills47.log, `toolchain-test kills` of it, no kill answered
 *   by a cached verdict; never committed
 * @observed 2026-11-23 03:27 to 04:39 UTC; revalidated 2026-11-24 22:18 UTC to 2026-11-25 00:50 UTC, and 2026-12-05
 *   21:43 to 22:00 UTC
 * @environment cassowary, Ubuntu 26.04 on arm64 in AWS, 64 cores and 247 GiB, shared with other lanes' runs (1-minute
 *   load 390 to 550, 380 to 640 at the revalidation, and 235 as the second ended); PostgreSQL 19.0, the in-memory
 *   family grizzle-m-cull-pagerec, two members settled by toolchain-pg settle, and lane PAGEORDER's family at the
 *   revalidation; grizzle f87b2aaab with test/pg/page's cull, revalidated on 58fc1a9a2 with lane PAGEORDER's generator,
 *   and on 6c693bc0 with PAGE-NEGZERO-DISTINCT; vendor/toolchain 2cc4817, then 0f61f2e, then a50b73b0; Node 26.13.1
 * @workload this property at { runs, steered } of { 2000, 2000 }, its pre-conversion budget (test/pg/page/generated.ts
 *   at fa10bca50), then { 1, 2000 }, { 61, 2000 }; at each revalidation { 1, 1136 }
 * @result At { 2000, 2000 }, 2501 cases at f1bf91a2f's gate, two of its kills went red on its kept case and the third
 *   on floor case 487. Green, every required situation reached by a witness, and every kill killed at { 1, 2000 }
 *   (1,139 cases, 1,136 steered); { 61, 2000 } (1,213 cases, 1,136 steered); and at { 1, 1136 } again under a verdict
 *   cache of its own (final1). At the revalidation, { 1, 1136 }: green, every required situation reached by a witness,
 *   the pair among them (1,139 cases, 1,136 steered), and 3 of 3 kills killed. At the second, { 1, 1136 }: green, every
 *   required situation reached by a witness (882 independent cases, 34 situations, 1,136 steered), and 5 of 5 kills
 *   killed. Worker CPU is a loaded machine's and not compared
 * @decision runs 1 and steered 1,136, the fewest cases measured: from a floor of 1 or 16 the steered phase reaches
 *   every situation in 1,136 cases, the pair within them; two kills are red on its kept case at every budget, and the
 *   third, the heterogeneous union's positioned window, within the witnesses at every budget measured, a witness of the
 *   pair paging such a union by position past its first page. The steered phase stops once every situation is reached,
 *   so its cap costs no case beyond those it runs. No headroom: a run that reaches fewer situations says which
 * @revalidate a red naming an unreached situation; a kill added or changed; an edit to the property's identity (its
 *   file or name), its generator or its situations; the runner's floor and steering (the toolchain's runner/search.ts,
 *   random.ts and limits.ts)
 */
const budget: Budget = { floor: 1, steered: 1136 }

/**
 * The page runtime cuts generated ordered queries into windows through the optimized artifact at a drawn size per
 * direction, each case in its one rolled-back transaction on the worker's own clone (oracleProperty).
 */
export const thePageRuntimeCutsGeneratedOrderedQueriesIntoWindowsThroughTheOptimizedArtifact =
	generatedProperty(
		[
			{
				token: ReplayToken(
					"test/pg/page/generated-optimized.test.ts#thePageRuntimeCutsGeneratedOrderedQueriesIntoWindowsThroughTheOptimizedArtifact:-:1.0.0.0.0.0.0.0.0.1.0"
				),
				reason:
					"page/generated-optimized, TEST_SEED=28094260: a nested key set over children keyed within one parent only, read without DISTINCT (generated.ts recordedPageCases)",
				since: "2026-11-11"
			},
			{
				token: ReplayToken(
					"test/pg/page/generated-optimized.test.ts#thePageRuntimeCutsGeneratedOrderedQueriesIntoWindowsThroughTheOptimizedArtifact:-:0.1.b.0.1.1.0.0.0.0.0.0.0.0.0.0.0.2.2.1.3.3.1.2.1.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.b.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.1.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"page/generated-optimized: a match over a relation parameter of a real's 0 and -0, two facts whose values tie on every column, which the windows ordered by value alone left in no order, so D's sort tied them (ir/compare.ts factOrderItems)",
				since: "2026-12-05"
			},
			{
				token: ReplayToken(
					"test/pg/page/generated-optimized.test.ts#thePageRuntimeCutsGeneratedOrderedQueriesIntoWindowsThroughTheOptimizedArtifact:-:0.1.3.0.1.4.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.9.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.3.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.2.2.0.1.3.3.1.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.7.0.0.0.0.0.0.0.0.0.0.0.0.9.a.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.1.2.3.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.3.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.1.0.1.0.0.0.1.1.0.0.1.0.0.0.0.0"
				),
				reason:
					"page/generated-optimized: a heterogeneous union of two heading groups windowed by position, a numeric(5,2) relation of one fact, its rows ordered by x0 descending: a positioned window's group rows came in no stated order (rows.ts positionedGroupRows), PostgreSQL answered them ascending, and the runtime, which merges each group's rows as a list already in the fetch order, refused the window as out of its fetch order",
				since: "2026-12-09"
			},
			{
				token: ReplayToken(
					"test/pg/page/generated-optimized.test.ts#thePageRuntimeCutsGeneratedOrderedQueriesIntoWindowsThroughTheOptimizedArtifact:-:0.2.c.0.1.3.d.1.2.b.3.2.3.6.0.d.2.1.4.3.2.0.1.0.1.0.1.1.1.4.b.3.5.3.2.2.5.1.3.2.a.1.3.1.3.3.5.5.0.0.0.d.0.b.2.a.0.5.0.c.2.6.2.3.f.1.b.1.5.1.9.0.c.3.c.2.a.0.6.0.4.f.3.9.3.8.2.f.1.b.3.2.1.a.2.3.2.1.6.2.0.3.0.3.0.f.2.3.1.5.1.b.0.3.2.1.4.1.1.3.8.2.7.2.e.1.2.2.9.1.3.0.2.4.1.2.2.a.1.0.2.d.3.5.0.e.2.d.0.4.c.1.0.2.5.1.e.2.6.0.4.2.a.1.1.2.3.4.3.d.0.5.2.1.2.7.2.3.0.d.2.8.3.2.e.1.4.2.9.2.0.1.8.3.0.1.3.1.f.3.1.6.b.0.1.0.d.1.a.2.f.0.c.3.2.0.e.0.5.8.3.0.2.1.2.5.2.2.0.5.2.7.3.c.3.3.0.2.8.1.1.3.5.3.1.2.6.2.9.2.e.1.6.5.1.b.3.8.1.a.3.e.0.5.3.d.2.c.0.0.d.1.1.2.e.1.c.3.9.0.a.2.6.0.4.0.7.0.1.4.1.c.3.6.2.7.3.1.3.2.2.f.1.4.3.a.3.6.2.0.2.d.1.1.3.a.0.0.1.c.2.0.2.3.a.0.7.3.6.2.0.0.4.3.a.2.7.3.5.4.0.8.1.a.3.f.3.f.3.e.3.8.3.a.0.7.0.a.0.2.3.1.3.1.1.4.6.a.1.5.2.b.2.7.7.e.0.0.3.a.3.0.4.3.1.6.2.4.1.0.3.0.2.f.1.9.7.f.2.7.3.1.2.4.7.f.1.9.2.a.2.3.5.d.3.1.1.6.3.b.1.6.1.3.1.7.0.d.2.4.5.a.1.7.2.d.3.0.2.c.1.1.7.5.2.0.3.1.0.0.7.2.5.5.c.3.4.2.0.1.6.3.8.0.2.4.0.2.1.1.0.2.7.7.0.1.3.2.2.0.0.8.5.a.0.4.6.2.0.9.2.4.3.1.2.9.2.8.1.8.1.4.3.7.1.1.3.2.5.f.0.6.4.3.0.3.0.0.2.7.7.f.3.5.4.9.0.8.1.b.1.0.0.1.0.0.c.1.3.4.7.1.4.7.c.3.1.6.7.2.4.3.6.1.1.7.1.0.0.3.e.0.1.0.0.4.1.1.7.2.0.0.snb.4e1.k21.ojg.s7m.m.3ac.17dt.b.1.0.0.0.0.0.3.0.0.1.0.0.0.0.3.2.0.2.0.2.0.0.6.1.0.0.1.3.0.0.1.1.1.1.1.1.1.0.5.1.0.1.1.1.1.0.0.7.0.3.6.2.0.0.1.1.0.0.1.1.1.x.k0"
				),
				reason:
					"page/generated-optimized, rotating seed 0xa9936268 case 364: a 5-way cross product of one relation's facts loaded twice, 7,776 rows walked 4 and 7 rows at a time and paged by position under forced parallel plans, held its answer and its window count each under the old request bound of 10,000 while its statements would read 39 million rows, so it spent its 60 s of CPU; a case is bounded by the rows its statements read (generated.ts caseReads) and is skipped",
				since: "2026-12-10"
			},
			{
				token: ReplayToken(
					"test/pg/page/generated-optimized.test.ts#thePageRuntimeCutsGeneratedOrderedQueriesIntoWindowsThroughTheOptimizedArtifact:-:0.3.0.1.7.0.4.1.0.0.0.0.0.0.0.3.0.0.0.j.0.0.0.1.0.3.2.0.0.e.0.0.0.0.0.1.0.0.1.0.0.0.0.0.0.2.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.b.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.8.8.1.1.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.1.0.0.0.0.0.0.1.0.0.1.5.2.3.1.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.1.1.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"page/generated-optimized, seed 0x375167da case 494: an attachment on a real's key over a relation holding its -0 and its 0, one key class under PostgreSQL's equality, whose D kept the parent key -0 where the window delivered the parent 0; the oracle read parent keys as values, so the window's children of 0 were none in D (generated.ts keyValue, attachmentRow)",
				since: "2026-12-10"
			},
			{
				token: ReplayToken(
					"test/pg/page/generated-optimized.test.ts#thePageRuntimeCutsGeneratedOrderedQueriesIntoWindowsThroughTheOptimizedArtifact:-:0.1.7.0.1.1.0.0.0.0.0.0.0.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.b.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.a.3.6.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.8.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"page/generated-optimized, rotating seed 0xcccf3808 case 339: an intersection of a region over a real's key holding its -0, read bare, with a projection of the same relation through its canonical zero, one row of one class of equal rows on each side; the conservative lowering delivered the right's 0 and the optimized artifact the left's -0, as their plans chose, where a set's left delivers its floats' canonical zeros as its right's projection does (oracle/gen/query.ts #mergedArm)",
				since: "2026-12-11"
			}
		],
		[
			{
				file: "packages/engine/src/lower/shapes/page/rows.ts",
				original: "\t\t\treturn take(source, limit, undefined, rowCount(start.offset.value()))",
				replacement: "\t\t\treturn take(source, limit, undefined, unskipped)",
				why: "A positioned window's statement skips no row, so every page is the first; the pages by position fail."
			},
			{
				file: "packages/grizzle/src/adapter/page/execute.ts",
				original: '\t\t\tcase "offset":\n\t\t\t\treturn countParam(position)',
				replacement: '\t\t\tcase "offset":\n\t\t\t\treturn countParam(position + 1)',
				why: "A positioned window binds its offset one past its position, each page one row late; the window at a position fails."
			},
			{
				file: "packages/engine/src/lower/shapes/page/rows.ts",
				original: "\t\toffset: rowCount(spec.offset)\n",
				replacement: '\t\toffset: { kind: "none" }\n',
				why: "A heterogeneous union's positioned window keeps the union's first tuples, not its tuples at the position; its groups' pages by position fail."
			},
			{
				file: "packages/engine/src/ir/compare.ts",
				original:
					'\t\t\t: [\n\t\t\t\t\t{\n\t\t\t\t\t\tcolumn: c,\n\t\t\t\t\t\titem: zeroSignOrder(c.expr, carrier, c.direction === "asc" ? "ASC" : "DESC")\n\t\t\t\t\t}\n\t\t\t\t]',
				replacement: "\t\t\t: []",
				why: "An ORDER BY over facts orders by values alone, so a window cut between a relation's -0 and 0 keeps either, and a walk, whose seeks order -0 first, loses or repeats one; the kept case fails."
			},
			{
				file: "packages/engine/src/lower/shapes/page/seek.ts",
				original:
					'\t\t\t: [{ kind: "zeroSign", direction: comparator.direction, carrier, column, boundary }]',
				replacement: "\t\t\t: []",
				why: "A window's seek reads no zero sign, so past a boundary at -0 it starts past every zero and the walk loses the 0 after it; the kept case fails."
			},
			{
				file: "packages/engine/src/lower/shapes/page/compile.ts",
				original:
					'\t\t\t\t\tconst order = read === "delivered" ? fetchedOrder(source) : unordered\n',
				replacement: "\t\t\t\t\tconst order = unordered\n",
				why: "A positioned window's heading groups deliver their rows of the window in no stated order, which the runtime merges as lists already in the fetch order; a group answered out of that order fails the kept case."
			},
			{
				file: "test/pg/page/generated.ts",
				original:
					"\t\t\t\t\t\tif (caseReads(answer, caseStatements(full.rows.length, sizes)) > readBound) {",
				replacement: "\t\t\t\t\t\tif (caseStatements(full.rows.length, sizes) > readBound) {",
				why: "A case is bounded by its window count alone, never the rows each window reads, so the kept cross product's 5,000 windows over 7,776 rows each run and exhaust the property's CPU; the kept case hangs."
			},
			{
				file: "test/support/oracle/gen/query.ts",
				original: "\t\t\t\tconst left = this.#mergedArm(this.query(s.left))\n",
				replacement: "\t\t\t\tconst left = this.query(s.left)\n",
				why: "An intersection's left delivers a stored -0 as it is, while its right's projection delivers 0, so the two lowerings deliver the one class of equal rows each as its plan chooses; the kept case fails."
			}
		],
		budget
	)
