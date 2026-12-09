/**
 * What page-law.test.ts reads: its box of runs PostgreSQL 19.0 measured of scans the page law keys by an arm of an OR
 * (page-law.ts `excludesEarlierArms`), by a GiST search's candidates (`paidOf`), by a partial index's predicate
 * (`conditioned`) or by the rows a SubPlan of its filter tested (`admitted`), each as EXPLAIN (ANALYZE, BUFFERS,
 * VERBOSE, TIMING OFF, SETTINGS, FORMAT JSON) EXECUTE printed its generic plan, the keys its reader never reads left
 * out. Each was measured on a scratch PostgreSQL 19.0 (lane G-SERVE) over app.t (a, b, e) keyed by a, 20000 rows in 109
 * heap pages, its pages in shared buffers, beside a B-tree of b and one of e, each of height 2: b is 1 at every tenth
 * row, 2000 rows, and e is 1 at those and at 20 more, 2020 rows, and 2 at 2000 others, each of b other than 1. Each
 * run's settings leave its scan one path.
 *
 * - `overlap`: grizzle's read of `b = $1 OR e = $3` by its arms (sql/bind.ts Binder `#armed`), as it prints it, at b
 *   and e 1: the first arm's Index Scan of t_b returns its 2000 rows in 112 pages, and the second's of t_e matches
 *   2020, of which its exclusion of the first, `(b = $1) IS NOT TRUE`, removes the 2000 the first returned, and
 *   returns 20 in 112 pages, within the 2 × (1 × 2 + 2020) its matches key it by, past the 2 × (1 × 2 + 20) of the
 *   rows it returns.
 * - `partial`: a scan of t_e at e 2 whose filter is an arm's exclusion beside a condition of its own, `a % 1000 = 5`,
 *   which removes 1980 of the 2000 rows it matched, none an earlier arm's: 113 pages for 20 rows, an index whose
 *   condition leaves its rows unbound.
 * - `sweep`: a Seq Scan whose filter is an arm's exclusion alone, `(a > 20) IS NOT TRUE`: 109 pages for 20 rows, a
 *   sweep for a few rows no index condition reads.
 *
 * And runs of a GiST search (page-law.ts `paidOf`) and of a scan through a partial index (`conditioned`), measured on
 * PostgreSQL 19.0 (lane S-LOWER) over app.g (a, r) keyed by a, r an int4range, 20000 rows in 128 heap pages, its pages
 * in shared buffers, its key's B-tree and a GiST index of r, g_r, each of height 2: r is [0, 1000000) at every tenth
 * row, 2000 rows, each holding the probe [100000, 120000); [100000 + a, 100000 + a + 5) inside it at the 20 rows a ≡ 5
 * (mod 1000); and a short range past it at every other row.
 *
 * - `descent`: an Allen arm's read, `r && $1 AND NOT ($1 &< r)` (a disjunct of mask 3358, its range's other atom
 *   rechecked, sql/bind.ts OneAccess `rechecks`), at the probe: the Index Scan of g_r descends to the 2020 entries
 *   `&&` holds, its filter removes the 2000 wide ones, which end past the probe, and returns 20 in 163 pages, within the
 *   2 × (1 × 2 + 2020) its candidates key it by, past the 2 × (1 × 2 + 20) of the rows it returns.
 * - `predicate`: a scan through g_p, a partial B-tree of a at `a % 10 = 0` of height 2 and 8 pages built for it, the
 *   outer input of a Hash Join of app.g at that condition to two of its keys, 10 and 20: the planner drops the
 *   condition the index's predicate implies (createplan.c create_indexscan_plan), so the plan prints none of the scan,
 *   which returns the predicate's 2000 rows in 135 pages, within the 2 × (1 × 2 + 2000) of its own conditions, past the
 *   2 × (2 × 2 + 2) of the Hash Join's keying, a search a row of its other input.
 *
 * And runs of a B-tree's scan the outer input of an existence test (page-law.ts `admitted`), measured on PostgreSQL
 * 19.0 (lane S-LOWER) over app.t as above, each an Index Scan of t_b at b 1 that matches its 2000 rows in 112 pages of
 * its own, the existence test `NOT EXISTS (SELECT 1 FROM (SELECT r3.a FROM app.t AS r3 WHERE r3.a = r1.a OFFSET 0) AS
 * r2(a))`, a SubPlan of app.t's key that finds every row:
 *
 * - `existence`: `b = $1` beside the existence test, which its SubPlan runs once for each of the 2000 rows, removing
 *   each: the scan returns none, within the 2 × (1 × 2 + 2000) of the rows its SubPlan tested, past the
 *   2 × (1 × 2 + 0) of the rows it returns.
 * - `waste`: the same scan, its filter a condition of its own row, `a % 1000 = 5`, which none of the 2000 meets, in
 *   place of the existence test: 112 pages for no row, past 2 × (1 × 2 + 0).
 * - `beside`: the existence test beside a condition of its own row, `a % 1000 = 0`, which PostgreSQL tests first
 *   (createplan.c order_qual_clauses): 20 of the 2000 meet it, the SubPlan tests those 20, and the scan returns none,
 *   past the 2 × (1 × 2 + 20) of the rows its own conditions admitted.
 *
 * And a run of an index walk asked every row (page-law.ts `conditioned`), measured on PostgreSQL 19.0 (lane S-LOWER2)
 * over app.t as above, its pages in shared buffers:
 *
 * - `walk`: the existence test alone, its rows ordered by b with no Sort (`enable_sort` off), an Index Scan of t_b that
 *   no condition bounds, its SubPlan testing each of the 20000 rows it walks and removing every one: 891 pages of its
 *   own, past the 109 of its heap, the bound of a read asked every row, which a Seq Scan of app.t reads; a filter that
 *   runs only a SubPlan conditions none of the scan's own row, so the walk is a whole read, never keyed by the 20000
 *   rows its SubPlan tested.
 */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Option, Result } from "effect"
import { type IndexMethods, indexMethods, parsePlan } from "#bench/harness/explain.ts"
import { type RelationPages, scanProblems } from "#test/pg/physical/page-law.ts"

export const armCases = [
	"overlap",
	"partial",
	"sweep",
	"descent",
	"predicate",
	"existence",
	"waste",
	"beside",
	"walk"
] as const

export type ArmCase = (typeof armCases)[number]

export const armBox: Gen<ArmCase> = (source) => source.draw(element(armCases))

/** The counters each measured node and each run's planning printed 0 of: every one but its shared hits and reads. */
const untouched: { readonly [counter: string]: number } = {
	"Shared Dirtied Blocks": 0,
	"Shared Written Blocks": 0,
	"Local Hit Blocks": 0,
	"Local Read Blocks": 0,
	"Local Dirtied Blocks": 0,
	"Local Written Blocks": 0,
	"Temp Read Blocks": 0,
	"Temp Written Blocks": 0
}

/** The settings of the runs through an index: every path but an index scan disabled, no worker. */
const indexScansAlone: { readonly [setting: string]: string } = {
	plan_cache_mode: "force_generic_plan",
	enable_seqscan: "off",
	enable_bitmapscan: "off",
	max_parallel_workers_per_gather: "0"
}

/** The settings of the walk: those of the index scans, and no Sort, so its order is the walk's. */
const walkSettings: { readonly [setting: string]: string } = {
	...indexScansAlone,
	enable_sort: "off"
}

/** The settings of the sweep: every path but a Seq Scan disabled, no worker. */
const seqScansAlone: { readonly [setting: string]: string } = {
	plan_cache_mode: "force_generic_plan",
	enable_indexscan: "off",
	enable_bitmapscan: "off",
	max_parallel_workers_per_gather: "0"
}

/**
 * The settings of the predicate's run: every path but an index scan disabled, an index-only scan among them, every join
 * but a Hash Join, no worker.
 */
const hashJoinedIndexScan: { readonly [setting: string]: string } = {
	plan_cache_mode: "force_generic_plan",
	enable_seqscan: "off",
	enable_bitmapscan: "off",
	enable_indexonlyscan: "off",
	enable_nestloop: "off",
	enable_mergejoin: "off",
	max_parallel_workers_per_gather: "0"
}

/** The OR read by its arms (`armCases` `overlap`). */
const overlapRun: unknown = [
	{
		Plan: {
			"Node Type": "Append",
			"Parallel Aware": false,
			"Startup Cost": 0.29,
			"Total Cost": 16.64,
			"Plan Rows": 2,
			"Plan Width": 4,
			"Actual Rows": 2020,
			"Actual Loops": 1,
			"Shared Hit Blocks": 224,
			"Shared Read Blocks": 0,
			...untouched,
			Plans: [
				{
					"Node Type": "Subquery Scan",
					"Parent Relationship": "Member",
					"Parallel Aware": false,
					Alias: "r2",
					"Startup Cost": 0.29,
					"Total Cost": 8.31,
					"Plan Rows": 1,
					"Plan Width": 4,
					"Actual Rows": 2000,
					"Actual Loops": 1,
					"Shared Hit Blocks": 112,
					"Shared Read Blocks": 0,
					...untouched,
					Plans: [
						{
							"Node Type": "Index Scan",
							"Parent Relationship": "Subquery",
							"Parallel Aware": false,
							"Scan Direction": "Forward",
							"Index Name": "t_b",
							"Relation Name": "t",
							Schema: "app",
							Alias: "r3",
							"Startup Cost": 0.29,
							"Total Cost": 8.3,
							"Plan Rows": 1,
							"Plan Width": 12,
							"Actual Rows": 2000,
							"Actual Loops": 1,
							"Index Cond": "(r3.b = $1)",
							"Rows Removed by Index Recheck": 0,
							"Index Searches": 1,
							"Shared Hit Blocks": 112,
							"Shared Read Blocks": 0,
							...untouched
						}
					]
				},
				{
					"Node Type": "Subquery Scan",
					"Parent Relationship": "Member",
					"Parallel Aware": false,
					Alias: "r4",
					"Startup Cost": 0.29,
					"Total Cost": 8.32,
					"Plan Rows": 1,
					"Plan Width": 4,
					"Actual Rows": 20,
					"Actual Loops": 1,
					"Shared Hit Blocks": 112,
					"Shared Read Blocks": 0,
					...untouched,
					Plans: [
						{
							"Node Type": "Index Scan",
							"Parent Relationship": "Subquery",
							"Parallel Aware": false,
							"Scan Direction": "Forward",
							"Index Name": "t_e",
							"Relation Name": "t",
							Schema: "app",
							Alias: "r5",
							"Startup Cost": 0.29,
							"Total Cost": 8.31,
							"Plan Rows": 1,
							"Plan Width": 12,
							"Actual Rows": 20,
							"Actual Loops": 1,
							"Index Cond": "(r5.e = $3)",
							"Rows Removed by Index Recheck": 0,
							Filter: "((r5.b = $1) IS NOT TRUE)",
							"Rows Removed by Filter": 2000,
							"Index Searches": 1,
							"Shared Hit Blocks": 112,
							"Shared Read Blocks": 0,
							...untouched
						}
					]
				}
			]
		},
		Settings: indexScansAlone,
		Planning: {
			"Shared Hit Blocks": 6,
			"Shared Read Blocks": 0,
			...untouched
		},
		"Planning Time": 0.216,
		Triggers: [],
		"Execution Time": 0.637
	}
]

/** The scan of an exclusion beside a condition of its own (`armCases` `partial`). */
const partialRun: unknown = [
	{
		Plan: {
			"Node Type": "Index Scan",
			"Parallel Aware": false,
			"Scan Direction": "Forward",
			"Index Name": "t_e",
			"Relation Name": "t",
			Schema: "app",
			Alias: "r5",
			"Startup Cost": 0.29,
			"Total Cost": 8.31,
			"Plan Rows": 1,
			"Plan Width": 4,
			"Actual Rows": 20,
			"Actual Loops": 1,
			"Index Cond": "(r5.e = $3)",
			"Rows Removed by Index Recheck": 0,
			Filter: "(((r5.b = $1) IS NOT TRUE) AND ((r5.a % $2) = 5))",
			"Rows Removed by Filter": 1980,
			"Index Searches": 1,
			"Shared Hit Blocks": 113,
			"Shared Read Blocks": 0,
			...untouched
		},
		Settings: indexScansAlone,
		Planning: {
			"Shared Hit Blocks": 6,
			"Shared Read Blocks": 0,
			...untouched
		},
		"Planning Time": 0.064,
		Triggers: [],
		"Execution Time": 0.376
	}
]

/** The sweep of an exclusion alone (`armCases` `sweep`). */
const sweepRun: unknown = [
	{
		Plan: {
			"Node Type": "Seq Scan",
			"Parallel Aware": false,
			"Relation Name": "t",
			Schema: "app",
			Alias: "r5",
			"Startup Cost": 0,
			"Total Cost": 359,
			"Plan Rows": 13333,
			"Plan Width": 4,
			"Actual Rows": 20,
			"Actual Loops": 1,
			Filter: "((r5.a > $1) IS NOT TRUE)",
			"Rows Removed by Filter": 19980,
			"Shared Hit Blocks": 109,
			"Shared Read Blocks": 0,
			...untouched
		},
		Settings: seqScansAlone,
		Planning: {
			"Shared Hit Blocks": 0,
			"Shared Read Blocks": 0,
			...untouched
		},
		"Planning Time": 0.018,
		Triggers: [],
		"Execution Time": 0.523
	}
]

/** The GiST search of an Allen arm, its range's other atom its filter (`armCases` `descent`). */
const descentRun: unknown = [
	{
		Plan: {
			"Node Type": "Index Scan",
			"Parallel Aware": false,
			"Scan Direction": "Forward",
			"Index Name": "g_r",
			"Relation Name": "g",
			Schema: "app",
			Alias: "r1",
			"Startup Cost": 0.15,
			"Total Cost": 460.15,
			"Plan Rows": 133,
			"Plan Width": 4,
			"Actual Rows": 20,
			"Actual Loops": 1,
			"Index Cond": "(r1.r && $1)",
			"Rows Removed by Index Recheck": 0,
			Filter: "(NOT ($1 &< r1.r))",
			"Rows Removed by Filter": 2000,
			"Index Searches": 1,
			"Shared Hit Blocks": 163,
			"Shared Read Blocks": 0,
			...untouched
		},
		Settings: indexScansAlone,
		Planning: {
			"Shared Hit Blocks": 0,
			"Shared Read Blocks": 0,
			...untouched
		},
		"Planning Time": 0.006,
		Triggers: [],
		"Execution Time": 0.296
	}
]

/** The scan through a partial index its predicate conditions, a Hash Join's outer input (`armCases` `predicate`). */
const predicateRun: unknown = [
	{
		Plan: {
			"Node Type": "Hash Join",
			"Parallel Aware": false,
			"Join Type": "Inner",
			"Startup Cost": 0.33,
			"Total Cost": 10.21,
			"Plan Rows": 1,
			"Plan Width": 18,
			"Actual Rows": 2,
			"Actual Loops": 1,
			"Hash Cond": '(r1.a = "*VALUES*".column1)',
			"Shared Hit Blocks": 135,
			"Shared Read Blocks": 0,
			...untouched,
			Plans: [
				{
					"Node Type": "Index Scan",
					"Parent Relationship": "Outer",
					"Parallel Aware": false,
					"Scan Direction": "Forward",
					"Index Name": "g_p",
					"Relation Name": "g",
					Schema: "app",
					Alias: "r1",
					"Startup Cost": 0.28,
					"Total Cost": 9.78,
					"Plan Rows": 100,
					"Plan Width": 18,
					"Actual Rows": 2000,
					"Actual Loops": 1,
					"Index Searches": 1,
					"Shared Hit Blocks": 135,
					"Shared Read Blocks": 0,
					...untouched
				},
				{
					"Node Type": "Hash",
					"Parent Relationship": "Inner",
					"Parallel Aware": false,
					"Startup Cost": 0.03,
					"Total Cost": 0.03,
					"Plan Rows": 2,
					"Plan Width": 4,
					"Actual Rows": 2,
					"Actual Loops": 1,
					"Hash Buckets": 1024,
					"Hash Batches": 1,
					"Peak Memory Usage": 9,
					"Shared Hit Blocks": 0,
					"Shared Read Blocks": 0,
					...untouched,
					Plans: [
						{
							"Node Type": "Values Scan",
							"Parent Relationship": "Outer",
							"Parallel Aware": false,
							Alias: "*VALUES*",
							"Startup Cost": 0,
							"Total Cost": 0.03,
							"Plan Rows": 2,
							"Plan Width": 4,
							"Actual Rows": 2,
							"Actual Loops": 1,
							"Shared Hit Blocks": 0,
							"Shared Read Blocks": 0,
							...untouched
						}
					]
				}
			]
		},
		Settings: hashJoinedIndexScan,
		Planning: {
			"Shared Hit Blocks": 0,
			"Shared Read Blocks": 0,
			...untouched
		},
		"Planning Time": 0.003,
		Triggers: [],
		"Execution Time": 0.23
	}
]

/** The existence test of each row a B-tree's scan matched, its SubPlan removing every one (`armCases` `existence`). */
const existenceRun: unknown = [
	{
		Plan: {
			"Node Type": "Index Scan",
			"Parallel Aware": false,
			"Scan Direction": "Forward",
			"Index Name": "t_b",
			"Relation Name": "t",
			Schema: "app",
			Alias: "r1",
			"Startup Cost": 0.29,
			"Total Cost": 43543.04,
			"Plan Rows": 5000,
			"Plan Width": 4,
			"Actual Rows": 0,
			"Actual Loops": 1,
			"Index Cond": "(r1.b = $1)",
			"Rows Removed by Index Recheck": 0,
			Filter: "(NOT EXISTS(SubPlan exists_1))",
			"Rows Removed by Filter": 2000,
			"Index Searches": 1,
			"Shared Hit Blocks": 4113,
			"Shared Read Blocks": 0,
			...untouched,
			Plans: [
				{
					"Node Type": "Subquery Scan",
					"Parent Relationship": "SubPlan",
					"Subplan Name": "SubPlan exists_1",
					"Parallel Aware": false,
					Alias: "r2",
					"Startup Cost": 0.29,
					"Total Cost": 4.31,
					"Plan Rows": 1,
					"Plan Width": 0,
					"Actual Rows": 1,
					"Actual Loops": 2000,
					"Shared Hit Blocks": 4001,
					"Shared Read Blocks": 0,
					...untouched,
					Plans: [
						{
							"Node Type": "Index Only Scan",
							"Parent Relationship": "Subquery",
							"Parallel Aware": false,
							"Scan Direction": "Forward",
							"Index Name": "t_pkey",
							"Relation Name": "t",
							Schema: "app",
							Alias: "r3",
							"Startup Cost": 0.29,
							"Total Cost": 4.3,
							"Plan Rows": 1,
							"Plan Width": 4,
							"Actual Rows": 1,
							"Actual Loops": 2000,
							"Index Cond": "(r3.a = r1.a)",
							"Rows Removed by Index Recheck": 0,
							"Heap Fetches": 0,
							"Index Searches": 2000,
							"Shared Hit Blocks": 4001,
							"Shared Read Blocks": 0,
							...untouched
						}
					]
				}
			]
		},
		Settings: indexScansAlone,
		Planning: {
			"Shared Hit Blocks": 0,
			"Shared Read Blocks": 0,
			...untouched
		},
		"Planning Time": 0.003,
		Triggers: [],
		"Execution Time": 1.203
	}
]

/** The scan whose filter, a condition of its own row, removes every row its index matched (`armCases` `waste`). */
const wasteRun: unknown = [
	{
		Plan: {
			"Node Type": "Index Scan",
			"Parallel Aware": false,
			"Scan Direction": "Forward",
			"Index Name": "t_b",
			"Relation Name": "t",
			Schema: "app",
			Alias: "r1",
			"Startup Cost": 0.29,
			"Total Cost": 443.04,
			"Plan Rows": 50,
			"Plan Width": 4,
			"Actual Rows": 0,
			"Actual Loops": 1,
			"Index Cond": "(r1.b = $1)",
			"Rows Removed by Index Recheck": 0,
			Filter: "((r1.a % $2) = 5)",
			"Rows Removed by Filter": 2000,
			"Index Searches": 1,
			"Shared Hit Blocks": 112,
			"Shared Read Blocks": 0,
			...untouched
		},
		Settings: indexScansAlone,
		Planning: {
			"Shared Hit Blocks": 0,
			"Shared Read Blocks": 0,
			...untouched
		},
		"Planning Time": 0.003,
		Triggers: [],
		"Execution Time": 0.157
	}
]

/** The existence test beside a condition of the scan's own row, tested first (`armCases` `beside`). */
const besideRun: unknown = [
	{
		Plan: {
			"Node Type": "Index Scan",
			"Parallel Aware": false,
			"Scan Direction": "Forward",
			"Index Name": "t_b",
			"Relation Name": "t",
			Schema: "app",
			Alias: "r1",
			"Startup Cost": 0.29,
			"Total Cost": 43593.04,
			"Plan Rows": 25,
			"Plan Width": 4,
			"Actual Rows": 0,
			"Actual Loops": 1,
			"Index Cond": "(r1.b = $1)",
			"Rows Removed by Index Recheck": 0,
			Filter: "(((r1.a % $2) = 0) AND (NOT EXISTS(SubPlan exists_1)))",
			"Rows Removed by Filter": 2000,
			"Index Searches": 1,
			"Shared Hit Blocks": 153,
			"Shared Read Blocks": 0,
			...untouched,
			Plans: [
				{
					"Node Type": "Subquery Scan",
					"Parent Relationship": "SubPlan",
					"Subplan Name": "SubPlan exists_1",
					"Parallel Aware": false,
					Alias: "r2",
					"Startup Cost": 0.29,
					"Total Cost": 4.31,
					"Plan Rows": 1,
					"Plan Width": 0,
					"Actual Rows": 1,
					"Actual Loops": 20,
					"Shared Hit Blocks": 41,
					"Shared Read Blocks": 0,
					...untouched,
					Plans: [
						{
							"Node Type": "Index Only Scan",
							"Parent Relationship": "Subquery",
							"Parallel Aware": false,
							"Scan Direction": "Forward",
							"Index Name": "t_pkey",
							"Relation Name": "t",
							Schema: "app",
							Alias: "r3",
							"Startup Cost": 0.29,
							"Total Cost": 4.3,
							"Plan Rows": 1,
							"Plan Width": 4,
							"Actual Rows": 1,
							"Actual Loops": 20,
							"Index Cond": "(r3.a = r1.a)",
							"Rows Removed by Index Recheck": 0,
							"Heap Fetches": 0,
							"Index Searches": 20,
							"Shared Hit Blocks": 41,
							"Shared Read Blocks": 0,
							...untouched
						}
					]
				}
			]
		},
		Settings: indexScansAlone,
		Planning: {
			"Shared Hit Blocks": 0,
			"Shared Read Blocks": 0,
			...untouched
		},
		"Planning Time": 0.003,
		Triggers: [],
		"Execution Time": 0.174
	}
]

/** The walk of t_b asked every row, its SubPlan removing each (`armCases` `walk`). */
const walkRun: unknown = [
	{
		Plan: {
			"Node Type": "Index Scan",
			"Parallel Aware": false,
			"Scan Direction": "Forward",
			"Index Name": "t_b",
			"Relation Name": "t",
			Schema: "app",
			Alias: "r1",
			"Startup Cost": 0.29,
			"Total Cost": 167107.17,
			"Plan Rows": 10000,
			"Plan Width": 8,
			"Actual Rows": 0,
			"Actual Loops": 1,
			Filter: "(NOT EXISTS(SubPlan exists_1))",
			"Rows Removed by Filter": 20000,
			"Index Searches": 1,
			"Shared Hit Blocks": 40893,
			"Shared Read Blocks": 0,
			Plans: [
				{
					"Node Type": "Subquery Scan",
					"Parent Relationship": "SubPlan",
					"Subplan Name": "SubPlan exists_1",
					"Parallel Aware": false,
					Alias: "r2",
					"Startup Cost": 0.29,
					"Total Cost": 8.31,
					"Plan Rows": 1,
					"Plan Width": 0,
					"Actual Rows": 1,
					"Actual Loops": 20000,
					"Shared Hit Blocks": 40002,
					"Shared Read Blocks": 0,
					Plans: [
						{
							"Node Type": "Index Only Scan",
							"Parent Relationship": "Subquery",
							"Parallel Aware": false,
							"Scan Direction": "Forward",
							"Index Name": "t_pkey",
							"Relation Name": "t",
							Schema: "app",
							Alias: "r3",
							"Startup Cost": 0.29,
							"Total Cost": 8.3,
							"Plan Rows": 1,
							"Plan Width": 4,
							"Actual Rows": 1,
							"Actual Loops": 20000,
							"Index Cond": "(r3.a = r1.a)",
							"Rows Removed by Index Recheck": 0,
							"Heap Fetches": 20,
							"Index Searches": 20000,
							"Shared Hit Blocks": 40002,
							"Shared Read Blocks": 0,
							...untouched
						}
					],
					...untouched
				}
			],
			...untouched
		},
		Settings: walkSettings,
		Planning: {
			"Shared Hit Blocks": 0,
			"Shared Read Blocks": 0,
			...untouched
		},
		"Planning Time": 0.004,
		Triggers: [],
		"Execution Time": 15.537
	}
]

/** Each case's run and the label its problems are named after. */
const runs: { readonly [C in ArmCase]: readonly [string, unknown] } = {
	overlap: ["the arms of the OR", overlapRun],
	partial: ["the partial read", partialRun],
	sweep: ["the sweep", sweepRun],
	descent: ["the descent", descentRun],
	predicate: ["the predicate read", predicateRun],
	existence: ["the existence test", existenceRun],
	waste: ["the wasted read", wasteRun],
	beside: ["the existence beside a condition", besideRun],
	walk: ["the walk", walkRun]
}

/**
 * The relations the runs were measured over, as each run's scratch database installed them: app.t (a, b, e) keyed by a,
 * beside B-trees t_b of b and t_e of e; app.g (a, r) keyed by a, r an int4range, beside g_r, a GiST index of r, and
 * g_p, a partial B-tree of a at `a % 10 = 0`. The page law reads each index's method, and whether it is partial or
 * GiST, from the catalog these statements install (`measuredCatalog`), so no run names an index its catalog lacks.
 */
const measuredOver = [
	"CREATE SCHEMA IF NOT EXISTS app",
	"CREATE TABLE IF NOT EXISTS app.t (a int4 PRIMARY KEY, b int4, e int4)",
	"CREATE INDEX IF NOT EXISTS t_b ON app.t (b)",
	"CREATE INDEX IF NOT EXISTS t_e ON app.t (e)",
	"CREATE TABLE IF NOT EXISTS app.g (a int4 PRIMARY KEY, r int4range)",
	"CREATE INDEX IF NOT EXISTS g_r ON app.g USING gist (r)",
	"CREATE INDEX IF NOT EXISTS g_p ON app.g (a) WHERE a % 10 = 0"
] as const

/**
 * What the runs' measured pages were: app.t's 109 heap pages, app.g's 128, every index of each of height 2. The
 * catalog an empty installation holds has no pages to read them from, so they stay the measurement's.
 */
const measuredPages: ReadonlyMap<string, { readonly heap: number; readonly height: number }> =
	new Map([
		['"app"."t"', { heap: 109, height: 2 }],
		['"app"."g"', { heap: 128, height: 2 }]
	])

/** The catalog the runs are judged over: each index's method, and each relation's pages, partial and GiST indexes. */
export interface MeasuredCatalog {
	readonly methods: IndexMethods
	readonly pages: ReadonlyMap<string, RelationPages>
}

/** A statement's rows of values on a connection: what the catalog is read through. */
type Values<E> = (
	sql: string,
	params: ReadonlyArray<unknown>
) => Effect.Effect<ReadonlyArray<ReadonlyArray<unknown>>, E>

/**
 * The runs' relations installed (`measuredOver`) and read back from pg_index and pg_am: every index's method, by the
 * harness's own reader (explain.ts indexMethods), and each relation's partial and GiST indexes beside its measured pages.
 */
export const measuredCatalog = <E>(values: Values<E>): Effect.Effect<MeasuredCatalog, E> =>
	Effect.gen(function* () {
		for (const ddl of measuredOver) {
			yield* values(ddl, [])
		}
		const methods = yield* indexMethods(values)
		/** The app schema's indexes, each by its relation as a plan's scan qualifies it, its name and its method. */
		const listed = (where: string) =>
			Effect.map(
				values(
					"SELECT '\"' || n.nspname || '\".\"' || t.relname || '\"', c.relname::text, a.amname::text " +
						"FROM pg_catalog.pg_index AS i JOIN pg_catalog.pg_class AS c ON c.oid = i.indexrelid " +
						"JOIN pg_catalog.pg_class AS t ON t.oid = i.indrelid JOIN pg_catalog.pg_namespace AS n ON n.oid = t.relnamespace " +
						`JOIN pg_catalog.pg_am AS a ON a.oid = c.relam WHERE n.nspname = 'app'${where}`,
					[]
				),
				Arr.map(([relation, index, method]) => ({
					relation: String(relation),
					index: String(index),
					method: String(method)
				}))
			)
		const indexes = yield* listed("")
		const partials = yield* listed(" AND i.indpred IS NOT NULL")
		const pages = new Map(
			Arr.map(
				[...measuredPages],
				([relation, { heap, height }]): readonly [string, RelationPages] => {
					const own = Arr.filter(indexes, (x) => x.relation === relation)
					return [
						relation,
						{
							heap,
							height: Option.some(height),
							partial: new Set(
								Arr.map(
									Arr.filter(partials, (x) => x.relation === relation),
									(x) => x.index
								)
							),
							gist: new Set(
								Arr.map(
									Arr.filter(own, (x) => x.method === "gist"),
									(x) => x.index
								)
							)
						}
					]
				}
			)
		)
		return { methods, pages }
	})

/** The problems the page law finds with a case's run over the catalog it was measured on, no scan of it a catalog's. */
export const armProblemsOf = (c: ArmCase, catalog: MeasuredCatalog): ReadonlyArray<string> => {
	const [label, run] = runs[c]
	return scanProblems(
		Result.getOrThrow(parsePlan(run, catalog.methods)).plan,
		label,
		new Set(),
		catalog.pages
	)
}
