/**
 * What advice.test.ts reads: its box of plans PostgreSQL 19.0 printed for grizzle's statement shapes, each under the
 * advice a scope carries, and the scope each was planned in. Every plan was measured on a private cluster (lane LAWS,
 * ~/.cache/grizzle/ADVICE e1-e3 and LAWS' l3-l4): tables doc (doc) and node (doc, f1, f2) beside node's index on
 * (doc, f1), counted empty (vacuumed by a second session while their load was open), so every path costs about a row
 * and the planner breaks each tie by the latest index. Each scan's range table entry and each plan's range table
 * (pg_overexplain's RANGE_TABLE: an entry's index, alias and subplan) were measured again on such a cluster, each
 * statement under its case's advice, its scans those of the plan recorded (lane LAWS2). Keys the laws never read are
 * left out. And its box of runs PostgreSQL 19.0 measured (`budgetCases`), of a bitmap read and of an index scan of a
 * two-column B-tree, which the budget reads, each as EXPLAIN ANALYZE printed it, the keys its reader never reads left
 * out.
 */

import { defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Option, Result } from "effect"
import { type IndexMethods, parsePlan } from "#bench/harness/explain.ts"
import {
	type AdvisedPlan,
	advisedPlanOf,
	type BoundRead,
	budgetOver,
	type LawScope,
	lawsOver,
	type ScopeStatement
} from "#test/support/advice.ts"

/** a probe under its whole advice, counted empty (PostgreSQL 19.0, EXPLAIN (GENERIC_PLAN, COSTS OFF, PLAN_ADVICE, VERBOSE, RANGE_TABLE, FORMAT JSON)). */
const probePlan: unknown = [
	{
		Plan: {
			"Node Type": "Nested Loop",
			Disabled: false,
			Plans: [
				{
					"Node Type": "Seq Scan",
					"Parent Relationship": "Outer",
					"Relation Name": "doc",
					Alias: "d",
					"Scan RTI": 1,
					Disabled: false,
					Filter: "(d.owner = $1)"
				},
				{
					"Node Type": "Limit",
					"Parent Relationship": "Inner",
					Disabled: false,
					Plans: [
						{
							"Node Type": "Index Scan",
							"Parent Relationship": "Outer",
							"Index Name": "node_pkey",
							"Relation Name": "node",
							Alias: "n",
							"Scan RTI": 4,
							Disabled: false,
							"Index Cond": "((n.doc = d.doc) AND (n.f1 = 1) AND (n.f2 = $2))"
						}
					]
				}
			]
		},
		"Supplied Plan Advice":
			"SEQ_SCAN(d) /* matched */\nINDEX_SCAN(n@s public.node_pkey) /* matched */\nJOIN_ORDER(d s) /* matched */\nNESTED_LOOP_PLAIN(s) /* matched */\nNO_GATHER(d) /* matched */\nNO_GATHER(s) /* matched */\nNO_GATHER(n@s) /* matched */\n",
		"Generated Plan Advice":
			"JOIN_ORDER(d s)\nNESTED_LOOP_PLAIN(s)\nSEQ_SCAN(d)\nINDEX_SCAN(n@s public.node_pkey)\nNO_GATHER(d s n@s)",
		"Range Table": [
			{ RTI: 1, Alias: "d ()" },
			{ RTI: 2, Alias: "s ()" },
			{ RTI: 3, Eref: "unnamed_join (doc, owner, v)" },
			{ RTI: 4, Subplan: "s", Alias: "n ()" }
		]
	}
]

/** the same probe, its scan's item dropped: the tie's index (PostgreSQL 19.0, EXPLAIN (GENERIC_PLAN, COSTS OFF, PLAN_ADVICE, VERBOSE, RANGE_TABLE, FORMAT JSON)). */
const droppedPlan: unknown = [
	{
		Plan: {
			"Node Type": "Nested Loop",
			Disabled: false,
			Plans: [
				{
					"Node Type": "Seq Scan",
					"Parent Relationship": "Outer",
					"Relation Name": "doc",
					Alias: "d",
					"Scan RTI": 1,
					Disabled: false,
					Filter: "(d.owner = $1)"
				},
				{
					"Node Type": "Limit",
					"Parent Relationship": "Inner",
					Disabled: false,
					Plans: [
						{
							"Node Type": "Index Scan",
							"Parent Relationship": "Outer",
							"Index Name": "node_doc_f1",
							"Relation Name": "node",
							Alias: "n",
							"Scan RTI": 4,
							Disabled: false,
							"Index Cond": "((n.doc = d.doc) AND (n.f1 = 1))",
							Filter: "(n.f2 = $2)"
						}
					]
				}
			]
		},
		"Supplied Plan Advice":
			"SEQ_SCAN(d) /* matched */\nJOIN_ORDER(d s) /* matched */\nNESTED_LOOP_PLAIN(s) /* matched */\nNO_GATHER(d) /* matched */\nNO_GATHER(s) /* matched */\nNO_GATHER(n@s) /* matched */\n",
		"Generated Plan Advice":
			"JOIN_ORDER(d s)\nNESTED_LOOP_PLAIN(s)\nSEQ_SCAN(d)\nINDEX_SCAN(n@s public.node_doc_f1)\nNO_GATHER(d s n@s)",
		"Range Table": [
			{ RTI: 1, Alias: "d ()" },
			{ RTI: 2, Alias: "s ()" },
			{ RTI: 3, Eref: "unnamed_join (doc, owner, v)" },
			{ RTI: 4, Subplan: "s", Alias: "n ()" }
		]
	}
]

/** the same probe advised through the sibling (doc, f1) (PostgreSQL 19.0, EXPLAIN (GENERIC_PLAN, COSTS OFF, PLAN_ADVICE, VERBOSE, RANGE_TABLE, FORMAT JSON)). */
const siblingPlan: unknown = [
	{
		Plan: {
			"Node Type": "Nested Loop",
			Disabled: false,
			Plans: [
				{
					"Node Type": "Seq Scan",
					"Parent Relationship": "Outer",
					"Relation Name": "doc",
					Alias: "d",
					"Scan RTI": 1,
					Disabled: false,
					Filter: "(d.owner = $1)"
				},
				{
					"Node Type": "Limit",
					"Parent Relationship": "Inner",
					Disabled: false,
					Plans: [
						{
							"Node Type": "Index Scan",
							"Parent Relationship": "Outer",
							"Index Name": "node_doc_f1",
							"Relation Name": "node",
							Alias: "n",
							"Scan RTI": 4,
							Disabled: false,
							"Index Cond": "((n.doc = d.doc) AND (n.f1 = 1))",
							Filter: "(n.f2 = $2)"
						}
					]
				}
			]
		},
		"Supplied Plan Advice":
			"SEQ_SCAN(d) /* matched */\nINDEX_SCAN(n@s public.node_doc_f1) /* matched */\nJOIN_ORDER(d s) /* matched */\nNESTED_LOOP_PLAIN(s) /* matched */\nNO_GATHER(d) /* matched */\nNO_GATHER(s) /* matched */\nNO_GATHER(n@s) /* matched */\n",
		"Generated Plan Advice":
			"JOIN_ORDER(d s)\nNESTED_LOOP_PLAIN(s)\nSEQ_SCAN(d)\nINDEX_SCAN(n@s public.node_doc_f1)\nNO_GATHER(d s n@s)",
		"Range Table": [
			{ RTI: 1, Alias: "d ()" },
			{ RTI: 2, Alias: "s ()" },
			{ RTI: 3, Eref: "unnamed_join (doc, owner, v)" },
			{ RTI: 4, Subplan: "s", Alias: "n ()" }
		]
	}
]

/** The probe's plan, its index scan's filter `filter` (the probe as PostgreSQL 19.0 prints it, every bound column an
 * index condition, and the filter a match binding one variable at two fields leaves beside them). */
const filteredProbe = (filter: string): unknown => [
	{
		Plan: {
			"Node Type": "Nested Loop",
			Disabled: false,
			Plans: [
				{
					"Node Type": "Seq Scan",
					"Parent Relationship": "Outer",
					"Relation Name": "doc",
					Alias: "d",
					"Scan RTI": 1,
					Disabled: false,
					Filter: "(d.owner = $1)"
				},
				{
					"Node Type": "Limit",
					"Parent Relationship": "Inner",
					Disabled: false,
					Plans: [
						{
							"Node Type": "Index Scan",
							"Parent Relationship": "Outer",
							"Index Name": "node_pkey",
							"Relation Name": "node",
							Alias: "n",
							"Scan RTI": 4,
							Disabled: false,
							"Index Cond": "((n.doc = d.doc) AND (n.f1 = 1) AND (n.f2 = $2))",
							Filter: filter
						}
					]
				}
			]
		},
		"Supplied Plan Advice":
			"SEQ_SCAN(d) /* matched */\nINDEX_SCAN(n@s public.node_pkey) /* matched */\nJOIN_ORDER(d s) /* matched */\nNESTED_LOOP_PLAIN(s) /* matched */\nNO_GATHER(d) /* matched */\nNO_GATHER(s) /* matched */\nNO_GATHER(n@s) /* matched */\n",
		"Generated Plan Advice":
			"JOIN_ORDER(d s)\nNESTED_LOOP_PLAIN(s)\nSEQ_SCAN(d)\nINDEX_SCAN(n@s public.node_pkey)\nNO_GATHER(d s n@s)",
		"Range Table": [
			{ RTI: 1, Alias: "d ()" },
			{ RTI: 2, Alias: "s ()" },
			{ RTI: 3, Eref: "unnamed_join (doc, owner, v)" },
			{ RTI: 4, Subplan: "s", Alias: "n ()" }
		]
	}
]

/** The probe, its node also equating f2 with v, one variable at two fields: a relation of the row's own columns. */
const relatedPlan = filteredProbe("((n.f2)::smallint = (n.v)::smallint)")

/** The probe, its node re-checking f2's binding in its filter beside that equality. */
const recheckedPlan = filteredProbe("((n.f2 = $2) AND ((n.f2)::smallint = (n.v)::smallint))")

/** the probe's read printed as a plain join, under the whole advice (PostgreSQL 19.0, EXPLAIN (GENERIC_PLAN, COSTS OFF, PLAN_ADVICE, VERBOSE, RANGE_TABLE, FORMAT JSON)). */
const plainPlan: unknown = [
	{
		Plan: {
			"Node Type": "Nested Loop",
			Disabled: false,
			"Join Filter": "(d.doc = n.doc)",
			Plans: [
				{
					"Node Type": "Seq Scan",
					"Parent Relationship": "Outer",
					"Relation Name": "doc",
					Alias: "d",
					"Scan RTI": 1,
					Disabled: false,
					Filter: "(d.owner = $1)"
				},
				{
					"Node Type": "Index Scan",
					"Parent Relationship": "Inner",
					"Index Name": "node_pkey",
					"Relation Name": "node",
					Alias: "n",
					"Scan RTI": 2,
					Disabled: false,
					"Index Cond": "((n.f1 = 1) AND (n.f2 = $2))"
				}
			]
		},
		"Supplied Plan Advice":
			"SEQ_SCAN(d) /* matched */\nINDEX_SCAN(n public.node_pkey) /* matched */\nJOIN_ORDER(d n) /* matched */\nNESTED_LOOP_PLAIN(n) /* matched */\nNO_GATHER(d) /* matched */\nNO_GATHER(n) /* matched */\n",
		"Generated Plan Advice":
			"JOIN_ORDER(d n)\nNESTED_LOOP_PLAIN(n)\nSEQ_SCAN(d)\nINDEX_SCAN(n public.node_pkey)\nNO_GATHER(d n)",
		"Range Table": [
			{ RTI: 1, Alias: "d ()" },
			{ RTI: 2, Alias: "n ()" },
			{ RTI: 3, Eref: "unnamed_join (doc, owner, doc, f1, f2, v)" }
		]
	}
]

/**
 * a key lookup of node at its whole key, (doc, f1, f2) at the statement's values, driving a nested loop over the rows
 * of an unnest of a parameter, its Join Filter re-checking n.v against each (PostgreSQL 19.0, EXPLAIN (GENERIC_PLAN,
 * COSTS OFF, PLAN_ADVICE, VERBOSE, RANGE_TABLE, FORMAT JSON), lane G-SERVE, on tables of the box's shape).
 */
const lookupPlan: unknown = [
	{
		Plan: {
			"Node Type": "Nested Loop",
			Disabled: false,
			"Join Filter": "(n.v = u.x)",
			Plans: [
				{
					"Node Type": "Index Scan",
					"Parent Relationship": "Outer",
					"Index Name": "node_pkey",
					"Relation Name": "node",
					Alias: "n",
					"Scan RTI": 1,
					Disabled: false,
					"Index Cond": "((n.doc = $1) AND (n.f1 = 1) AND (n.f2 = $2))"
				},
				{
					"Node Type": "Function Scan",
					"Parent Relationship": "Inner",
					Alias: "u",
					"Scan RTI": 2,
					Disabled: false
				}
			]
		},
		"Supplied Plan Advice":
			"INDEX_SCAN(n public.node_pkey) /* matched */\nJOIN_ORDER(n u) /* matched */\nNESTED_LOOP_PLAIN(u) /* matched */\nNO_GATHER(n) /* matched */\n",
		"Generated Plan Advice":
			"JOIN_ORDER(n u)\nNESTED_LOOP_PLAIN(u)\nINDEX_SCAN(n public.node_pkey)\nNO_GATHER(n u)",
		"Range Table": [
			{ RTI: 1, Alias: "n ()" },
			{ RTI: 2, Alias: "u (x)" },
			{ RTI: 3, Eref: "unnamed_join (doc, f1, f2, v, x)" }
		]
	}
]

/**
 * a set join of doc and node by doc, node hashed whole on its inner side, under HASH_JOIN(n) (PostgreSQL 19.0, EXPLAIN
 * (GENERIC_PLAN, COSTS OFF, PLAN_ADVICE, VERBOSE, RANGE_TABLE, FORMAT JSON), lane PHYS, on tables of the box's shape).
 */
const hashedPlan: unknown = [
	{
		Plan: {
			"Node Type": "Hash Join",
			Disabled: false,
			"Hash Cond": "(d.doc = n.doc)",
			Plans: [
				{
					"Node Type": "Seq Scan",
					"Parent Relationship": "Outer",
					"Relation Name": "doc",
					Alias: "d",
					"Scan RTI": 1,
					Disabled: false,
					Filter: "(d.owner = $1)"
				},
				{
					"Node Type": "Hash",
					"Parent Relationship": "Inner",
					Disabled: false,
					Plans: [
						{
							"Node Type": "Seq Scan",
							"Parent Relationship": "Outer",
							"Relation Name": "node",
							Alias: "n",
							"Scan RTI": 2,
							Disabled: false
						}
					]
				}
			]
		},
		"Supplied Plan Advice":
			"SEQ_SCAN(d) /* matched */\nSEQ_SCAN(n) /* matched */\nJOIN_ORDER(d n) /* matched */\nHASH_JOIN(n) /* matched */\nNO_GATHER(d) /* matched */\nNO_GATHER(n) /* matched */\n",
		"Generated Plan Advice": "JOIN_ORDER(d n)\nHASH_JOIN(n)\nSEQ_SCAN(d n)\nNO_GATHER(d n)",
		"Range Table": [
			{ RTI: 1, Alias: "d ()" },
			{ RTI: 2, Alias: "n ()" },
			{ RTI: 3, Eref: "unnamed_join (doc, owner, doc, f1, f2, v)" }
		]
	}
]

/** The range table of the hashed item's statement: d, n, and w's DISTINCT over m, the subquery PostgreSQL elides. */
const itemRangeTable: ReadonlyArray<unknown> = [
	{ RTI: 1, Alias: "d ()" },
	{ RTI: 2, Alias: "n ()" },
	{ RTI: 3, Eref: "unnamed_join (doc, owner, doc, f1, f2, v)" },
	{ RTI: 4, Alias: "w ()" },
	{ RTI: 5, Eref: "unnamed_join (doc, owner, doc, f1, f2, v, doc)" },
	{ RTI: 6, Subplan: "w", Alias: "m ()" }
]

/** The item's hash, its join's inner side: w's DISTINCT over m, derived whole, hashed beneath the join of its parents d and n. */
const itemHash: unknown = {
	"Node Type": "Hash",
	"Parent Relationship": "Inner",
	Disabled: false,
	Plans: [
		{
			"Node Type": "Unique",
			"Parent Relationship": "Outer",
			Disabled: false,
			Plans: [
				{
					"Node Type": "Sort",
					"Parent Relationship": "Outer",
					Disabled: false,
					Plans: [
						{
							"Node Type": "Seq Scan",
							"Parent Relationship": "Outer",
							"Relation Name": "node",
							Alias: "m",
							"Scan RTI": 6,
							Disabled: false,
							Filter: "(m.f1 = 2)"
						}
					]
				}
			]
		}
	]
}

/**
 * w's DISTINCT over m derived whole and hashed, its parents d and n, n probed at d's doc, the Hash Cond pairing the
 * item with n.doc, the first of the equal parents' columns PostgreSQL names (PostgreSQL 19.0, EXPLAIN (GENERIC_PLAN,
 * COSTS OFF, PLAN_ADVICE, VERBOSE, RANGE_TABLE, FORMAT JSON), lane S-LOWER, on tables of the box's shape).
 */
const parentedPlan: unknown = [
	{
		Plan: {
			"Node Type": "Hash Join",
			Disabled: false,
			"Hash Cond": "(n.doc = m.doc)",
			Plans: [
				{
					"Node Type": "Nested Loop",
					"Parent Relationship": "Outer",
					Disabled: false,
					Plans: [
						{
							"Node Type": "Seq Scan",
							"Parent Relationship": "Outer",
							"Relation Name": "doc",
							Alias: "d",
							"Scan RTI": 1,
							Disabled: false,
							Filter: "(d.owner = $1)"
						},
						{
							"Node Type": "Index Scan",
							"Parent Relationship": "Inner",
							"Index Name": "node_pkey",
							"Relation Name": "node",
							Alias: "n",
							"Scan RTI": 2,
							Disabled: false,
							"Index Cond": "((n.doc = d.doc) AND (n.f1 = 1) AND (n.f2 = $2))"
						}
					]
				},
				itemHash
			]
		},
		"Supplied Plan Advice":
			"SEQ_SCAN(m@w) /* matched */\nSEQ_SCAN(d) /* matched */\nINDEX_SCAN(n public.node_pkey) /* matched */\nJOIN_ORDER(d n w) /* matched */\nNESTED_LOOP_PLAIN(n) /* matched */\nHASH_JOIN(w) /* matched */\nNO_GATHER(d) /* matched */\nNO_GATHER(n) /* matched */\nNO_GATHER(w) /* matched */\nNO_GATHER(m@w) /* matched */\n",
		"Generated Plan Advice":
			"JOIN_ORDER(d n w)\nNESTED_LOOP_PLAIN(n)\nHASH_JOIN(w)\nSEQ_SCAN(m@w d)\nINDEX_SCAN(n public.node_pkey)\nNO_GATHER(d n w m@w)",
		"Range Table": itemRangeTable
	}
]

/**
 * The same statement, its parents joined n before d, both read whole, by a nested loop whose Join Filter pairs
 * d.doc = n.doc beneath the item's hash (PostgreSQL 19.0, EXPLAIN (GENERIC_PLAN, COSTS OFF, PLAN_ADVICE, VERBOSE,
 * RANGE_TABLE, FORMAT JSON), lane S-LOWER, on tables of the box's shape).
 */
const beneathPlan: unknown = [
	{
		Plan: {
			"Node Type": "Hash Join",
			Disabled: false,
			"Hash Cond": "(n.doc = m.doc)",
			Plans: [
				{
					"Node Type": "Nested Loop",
					"Parent Relationship": "Outer",
					Disabled: false,
					"Join Filter": "(d.doc = n.doc)",
					Plans: [
						{
							"Node Type": "Seq Scan",
							"Parent Relationship": "Outer",
							"Relation Name": "node",
							Alias: "n",
							"Scan RTI": 2,
							Disabled: false,
							Filter: "((n.f1 = 1) AND (n.f2 = $2))"
						},
						{
							"Node Type": "Seq Scan",
							"Parent Relationship": "Inner",
							"Relation Name": "doc",
							Alias: "d",
							"Scan RTI": 1,
							Disabled: false,
							Filter: "(d.owner = $1)"
						}
					]
				},
				itemHash
			]
		},
		"Supplied Plan Advice":
			"SEQ_SCAN(m@w) /* matched */\nSEQ_SCAN(n) /* matched */\nSEQ_SCAN(d) /* matched */\nJOIN_ORDER(n d w) /* matched */\nNESTED_LOOP_PLAIN(d) /* matched */\nHASH_JOIN(w) /* matched */\nNO_GATHER(d) /* matched */\nNO_GATHER(n) /* matched */\nNO_GATHER(w) /* matched */\nNO_GATHER(m@w) /* matched */\n",
		"Generated Plan Advice":
			"JOIN_ORDER(n d w)\nNESTED_LOOP_PLAIN(d)\nHASH_JOIN(w)\nSEQ_SCAN(m@w n d)\nNO_GATHER(d n w m@w)",
		"Range Table": itemRangeTable
	}
]

/**
 * the set join of doc and node by doc, node hashed whole on its inner side, under HASH_JOIN(n), its doc read at an
 * uncorrelated scalar sub-query, which PostgreSQL plans as an InitPlan of the query level's top node, the Hash Join, and
 * EXPLAIN prints first among its children, before its outer side (PostgreSQL 19.0, explain.c ExplainNode; EXPLAIN
 * (GENERIC_PLAN, COSTS OFF, PLAN_ADVICE, VERBOSE, RANGE_TABLE, FORMAT JSON), lane R2-JUDGE, on tables of the box's
 * shape counted empty).
 */
const liftedPlan: unknown = [
	{
		Plan: {
			"Node Type": "Hash Join",
			Disabled: false,
			"Hash Cond": "(d.doc = n.doc)",
			Plans: [
				{
					"Node Type": "Result",
					"Parent Relationship": "InitPlan",
					"Subplan Name": "InitPlan expr_1",
					Disabled: false
				},
				{
					"Node Type": "Seq Scan",
					"Parent Relationship": "Outer",
					"Relation Name": "doc",
					Schema: "public",
					Alias: "d",
					Disabled: false,
					Filter: "(d.owner = (InitPlan expr_1).col1)",
					"Scan RTI": 1
				},
				{
					"Node Type": "Hash",
					"Parent Relationship": "Inner",
					Disabled: false,
					Plans: [
						{
							"Node Type": "Seq Scan",
							"Parent Relationship": "Outer",
							"Relation Name": "node",
							Schema: "public",
							Alias: "n",
							Disabled: false,
							"Scan RTI": 2
						}
					]
				}
			]
		},
		"Supplied Plan Advice":
			"SEQ_SCAN(d) /* matched */\nSEQ_SCAN(n) /* matched */\nJOIN_ORDER(d n) /* matched */\nHASH_JOIN(n) /* matched */\nNO_GATHER(d) /* matched */\nNO_GATHER(n) /* matched */\n",
		"Generated Plan Advice":
			'JOIN_ORDER(d n)\nHASH_JOIN(n)\nSEQ_SCAN(d n)\nNO_GATHER(d n "*RESULT*"@expr_1)',
		"Range Table": [
			{ RTI: 1, Alias: "d ()" },
			{ RTI: 2, Alias: "n ()" },
			{ RTI: 3, Eref: "unnamed_join (doc, owner, v, doc, f1, f2, v)" },
			{ RTI: 4, Subplan: "expr_1", Eref: '"*RESULT*" ()' }
		]
	}
]

/**
 * a plain join of era and event, event's period within era's, which the binder binds as a probe: printed as a nested loop
 * whose Join Filter states the range's `<@` between the two reads' columns, both scanned whole (PostgreSQL 19.0, EXPLAIN
 * (GENERIC_PLAN, COSTS OFF, PLAN_ADVICE, VERBOSE, RANGE_TABLE, FORMAT JSON), lane R2-JUDGE, era (era, period) and event
 * (event, era, period), period an int8range, counted empty).
 */
const rangedPlan: unknown = [
	{
		Plan: {
			"Node Type": "Nested Loop",
			Disabled: false,
			"Join Filter": "(e.period <@ r.period)",
			Plans: [
				{
					"Node Type": "Seq Scan",
					"Parent Relationship": "Outer",
					"Relation Name": "era",
					Schema: "public",
					Alias: "r",
					Disabled: false,
					Filter: "(r.era = $1)",
					"Scan RTI": 1
				},
				{
					"Node Type": "Seq Scan",
					"Parent Relationship": "Inner",
					"Relation Name": "event",
					Schema: "public",
					Alias: "e",
					Disabled: false,
					"Scan RTI": 2
				}
			]
		},
		"Supplied Plan Advice":
			"SEQ_SCAN(r) /* matched */\nSEQ_SCAN(e) /* matched */\nJOIN_ORDER(r e) /* matched */\nNESTED_LOOP_PLAIN(e) /* matched */\nNO_GATHER(r) /* matched */\nNO_GATHER(e) /* matched */\n",
		"Generated Plan Advice": "JOIN_ORDER(r e)\nNESTED_LOOP_PLAIN(e)\nSEQ_SCAN(r e)\nNO_GATHER(r e)",
		"Range Table": [
			{ RTI: 1, Alias: "r ()" },
			{ RTI: 2, Alias: "e ()" },
			{ RTI: 3, Eref: "unnamed_join (era, period, event, era, period)" }
		]
	}
]

/** a correlated EXISTS (... LIMIT 1), flattened into a semi-join (PostgreSQL 19.0, EXPLAIN (GENERIC_PLAN, COSTS OFF, PLAN_ADVICE, VERBOSE, RANGE_TABLE, FORMAT JSON)). */
const flattenedPlan: unknown = [
	{
		Plan: {
			"Node Type": "Nested Loop",
			Disabled: false,
			"Join Filter": "(d.doc = n.doc)",
			Plans: [
				{
					"Node Type": "Seq Scan",
					"Parent Relationship": "Outer",
					"Relation Name": "doc",
					Alias: "d",
					"Scan RTI": 1,
					Disabled: false,
					Filter: "(d.owner = $1)"
				},
				{
					"Node Type": "Index Scan",
					"Parent Relationship": "Inner",
					"Index Name": "node_doc_f1",
					"Relation Name": "node",
					Alias: "n",
					"Scan RTI": 2,
					Disabled: false,
					"Index Cond": "(n.f1 = 1)",
					Filter: "(n.f2 = 2)"
				}
			]
		},
		"Supplied Plan Advice":
			"SEQ_SCAN(d) /* matched */\nINDEX_SCAN(n@exists_1 public.node_pkey) /* not matched */\nNO_GATHER(d) /* matched */\nNO_GATHER(n@exists_1) /* not matched */\n",
		"Generated Plan Advice":
			"JOIN_ORDER(d n)\nNESTED_LOOP_PLAIN(n)\nSEQ_SCAN(d)\nINDEX_SCAN(n public.node_doc_f1)\nNO_GATHER(d n)",
		"Range Table": [
			{ RTI: 1, Alias: "d ()" },
			{ RTI: 2, Alias: "n ()" }
		]
	}
]

/** the first of two statements whose alias r1 names doc (PostgreSQL 19.0, EXPLAIN (GENERIC_PLAN, COSTS OFF, PLAN_ADVICE, VERBOSE, RANGE_TABLE, FORMAT JSON)). */
const reusedFirstPlan: unknown = [
	{
		Plan: {
			"Node Type": "Seq Scan",
			"Relation Name": "doc",
			Alias: "r1",
			"Scan RTI": 1,
			Disabled: false,
			Filter: "(r1.doc = $1)"
		},
		"Supplied Plan Advice":
			"INDEX_SCAN(r1 public.doc_pkey) /* matched, conflicting, failed */\nINDEX_SCAN(r1 public.node_pkey) /* matched, conflicting, failed */\nNO_GATHER(r1) /* matched */\nNO_GATHER(r1) /* matched */\n",
		"Generated Plan Advice": "SEQ_SCAN(r1)\nNO_GATHER(r1)",
		"Range Table": [{ RTI: 1, Alias: "r1 ()" }]
	}
]

/** the second, whose r1 names node (PostgreSQL 19.0, EXPLAIN (GENERIC_PLAN, COSTS OFF, PLAN_ADVICE, VERBOSE, RANGE_TABLE, FORMAT JSON)). */
const reusedSecondPlan: unknown = [
	{
		Plan: {
			"Node Type": "Index Scan",
			"Index Name": "node_doc_f1",
			"Relation Name": "node",
			Alias: "r1",
			"Scan RTI": 1,
			Disabled: false,
			"Index Cond": "((r1.doc = $1) AND (r1.f1 = $2))",
			Filter: "(r1.f2 = $3)"
		},
		"Supplied Plan Advice":
			"INDEX_SCAN(r1 public.doc_pkey) /* matched, conflicting, failed */\nINDEX_SCAN(r1 public.node_pkey) /* matched, conflicting, failed */\nNO_GATHER(r1) /* matched */\nNO_GATHER(r1) /* matched */\n",
		"Generated Plan Advice": "INDEX_SCAN(r1 public.node_doc_f1)\nNO_GATHER(r1)",
		"Range Table": [{ RTI: 1, Alias: "r1 ()" }]
	}
]

/** the first statement of a scope of two (PostgreSQL 19.0, EXPLAIN (GENERIC_PLAN, COSTS OFF, PLAN_ADVICE, VERBOSE, RANGE_TABLE, FORMAT JSON)). */
const scopeFirstPlan: unknown = [
	{
		Plan: {
			"Node Type": "Index Scan",
			"Index Name": "doc_pkey",
			"Relation Name": "doc",
			Alias: "r1",
			"Scan RTI": 1,
			Disabled: false,
			"Index Cond": "(r1.doc = $1)"
		},
		"Supplied Plan Advice":
			"INDEX_SCAN(r1 public.doc_pkey) /* matched */\nSEQ_SCAN(r2) /* not matched */\nINDEX_SCAN(r3@r4 public.node_pkey) /* not matched */\nNO_GATHER(r1) /* matched */\nNO_GATHER(r2) /* not matched */\nNO_GATHER(r3@r4) /* not matched */\n",
		"Generated Plan Advice": "INDEX_SCAN(r1 public.doc_pkey)\nNO_GATHER(r1)",
		"Range Table": [{ RTI: 1, Alias: "r1 ()" }]
	}
]

/** the second, its EXISTS over a probe r4 (PostgreSQL 19.0, EXPLAIN (GENERIC_PLAN, COSTS OFF, PLAN_ADVICE, VERBOSE, RANGE_TABLE, FORMAT JSON)). */
const scopeSecondPlan: unknown = [
	{
		Plan: {
			"Node Type": "Seq Scan",
			"Relation Name": "doc",
			Alias: "r2",
			"Scan RTI": 1,
			Disabled: false,
			Filter: "((r2.owner = $1) AND EXISTS(SubPlan exists_1))",
			Plans: [
				{
					"Node Type": "Subquery Scan",
					"Parent Relationship": "SubPlan",
					"Subplan Name": "SubPlan exists_1",
					Alias: "r4",
					"Scan RTI": 2,
					Disabled: false,
					Plans: [
						{
							"Node Type": "Limit",
							"Parent Relationship": "Subquery",
							Disabled: false,
							Plans: [
								{
									"Node Type": "Index Scan",
									"Parent Relationship": "Outer",
									"Index Name": "node_pkey",
									"Relation Name": "node",
									Alias: "r3",
									"Scan RTI": 3,
									Disabled: false,
									"Index Cond":
										"((r3.doc = r2.doc) AND (r3.f1 = '1'::bigint) AND (r3.f2 = '2'::bigint))"
								}
							]
						}
					]
				}
			]
		},
		"Supplied Plan Advice":
			"INDEX_SCAN(r1 public.doc_pkey) /* not matched */\nSEQ_SCAN(r2) /* matched */\nINDEX_SCAN(r3@r4 public.node_pkey) /* matched */\nNO_GATHER(r1) /* not matched */\nNO_GATHER(r2) /* matched */\nNO_GATHER(r3@r4) /* matched */\n",
		"Generated Plan Advice":
			"SEQ_SCAN(r2)\nINDEX_SCAN(r3@r4 public.node_pkey)\nNO_GATHER(r2 r4@exists_1 r3@r4)",
		"Range Table": [
			{ RTI: 1, Alias: "r2 ()" },
			{ RTI: 2, Subplan: "exists_1", Alias: "r4 ()" },
			{ RTI: 3, Subplan: "r4", Alias: "r3 ()" }
		]
	}
]

/** a FROM-less EXISTS over a probe (PostgreSQL 19.0, EXPLAIN (GENERIC_PLAN, COSTS OFF, PLAN_ADVICE, VERBOSE, RANGE_TABLE, FORMAT JSON)). */
const resultPlan: unknown = [
	{
		Plan: {
			"Node Type": "Result",
			Disabled: false,
			Plans: [
				{
					"Node Type": "Limit",
					"Parent Relationship": "InitPlan",
					"Subplan Name": "InitPlan exists_1",
					Disabled: false,
					Plans: [
						{
							"Node Type": "Index Scan",
							"Parent Relationship": "Outer",
							"Index Name": "node_pkey",
							"Relation Name": "node",
							Alias: "r5",
							"Scan RTI": 3,
							Disabled: false,
							"Index Cond": "((r5.doc = $1) AND (r5.f1 = $2) AND (r5.f2 = $3))"
						}
					]
				}
			]
		},
		"Supplied Plan Advice":
			"INDEX_SCAN(r5@r6 public.node_pkey) /* matched */\nNO_GATHER(r5@r6) /* matched */\n",
		"Generated Plan Advice":
			'INDEX_SCAN(r5@r6 public.node_pkey)\nNO_GATHER("*RESULT*" r6@exists_1 r5@r6)',
		"Range Table": [
			{ RTI: 1, Eref: '"*RESULT*" ()' },
			{ RTI: 2, Subplan: "exists_1", Alias: "r6 ()" },
			{ RTI: 3, Subplan: "r6", Alias: "r5 ()" }
		]
	}
]

/** a DELETE whose target is read by the tuple id a probe found (PostgreSQL 19.0, EXPLAIN (GENERIC_PLAN, COSTS OFF, PLAN_ADVICE, VERBOSE, RANGE_TABLE, FORMAT JSON)), its feedback on the advice `supplied` printed. */
const tidPlanUnder = (supplied: string): unknown => [
	{
		Plan: {
			"Node Type": "ModifyTable",
			"Relation Name": "node",
			Alias: "r9",
			"Scan RTI": 1,
			Disabled: false,
			Plans: [
				{
					"Node Type": "Nested Loop",
					"Parent Relationship": "Outer",
					Disabled: false,
					Plans: [
						{
							"Node Type": "Nested Loop",
							"Parent Relationship": "Outer",
							Disabled: false,
							Plans: [
								{
									"Node Type": "Function Scan",
									"Parent Relationship": "Outer",
									Alias: "r7",
									Disabled: false
								},
								{
									"Node Type": "Subquery Scan",
									"Parent Relationship": "Inner",
									Alias: "r8",
									"Scan RTI": 3,
									Disabled: false,
									Plans: [
										{
											"Node Type": "Limit",
											"Parent Relationship": "Subquery",
											Disabled: false,
											Plans: [
												{
													"Node Type": "Index Scan",
													"Parent Relationship": "Outer",
													"Index Name": "node_pkey",
													"Relation Name": "node",
													Alias: "r10",
													"Scan RTI": 5,
													Disabled: false,
													"Index Cond":
														"((r10.doc = r7.doc) AND (r10.f1 = r7.f1) AND (r10.f2 = r7.f2))"
												}
											]
										}
									]
								}
							]
						},
						{
							"Node Type": "Tid Scan",
							"Parent Relationship": "Inner",
							"Relation Name": "node",
							Alias: "r9",
							"Scan RTI": 1,
							Disabled: false,
							"TID Cond": "(r9.ctid = r8.tid)"
						}
					]
				}
			]
		},
		"Supplied Plan Advice": supplied,
		"Generated Plan Advice":
			"JOIN_ORDER(r7 r8 r9)\nNESTED_LOOP_PLAIN(r8 r9)\nINDEX_SCAN(r10@r8 public.node_pkey)\nTID_SCAN(r9)\nNO_GATHER(r9 r7 r8 r10@r8)",
		"Range Table": [
			{ RTI: 1, Alias: "r9 ()" },
			{ RTI: 2, Alias: "r7 (doc, f1, f2)" },
			{ RTI: 3, Alias: "r8 ()" },
			{ RTI: 4, Eref: "unnamed_join (doc, f1, f2, tid)" },
			{ RTI: 5, Subplan: "r8", Alias: "r10 ()" }
		]
	}
]

const tidSupplied =
	"INDEX_SCAN(r10@r8 public.node_pkey) /* matched */\nTID_SCAN(r9) /* matched */\nJOIN_ORDER(r7 r8 r9) /* matched */\nNESTED_LOOP_PLAIN(r8) /* matched */\nNESTED_LOOP_PLAIN(r9) /* matched */\n"

/** The DELETE's plan under its advice. */
const tidPlan = tidPlanUnder(tidSupplied)

/** The DELETE's plan under its advice and a NO_GATHER of each of its relations, a choice no partial path gives PostgreSQL. */
const unchosenPlan = tidPlanUnder(
	`${tidSupplied}NO_GATHER(r7) /* matched */\nNO_GATHER(r8) /* matched */\nNO_GATHER(r9) /* matched */\nNO_GATHER(r10@r8) /* matched */\n`
)

/** a statement planned under no advice (PostgreSQL 19.0, EXPLAIN (GENERIC_PLAN, COSTS OFF, PLAN_ADVICE, VERBOSE, RANGE_TABLE, FORMAT JSON)). */
const unadvisedPlan: unknown = [
	{
		Plan: {
			"Node Type": "Seq Scan",
			"Relation Name": "doc",
			Alias: "r1",
			"Scan RTI": 1,
			Disabled: false,
			Filter: "(r1.doc = $1)"
		},
		"Generated Plan Advice": "SEQ_SCAN(r1)\nNO_GATHER(r1)",
		"Range Table": [{ RTI: 1, Alias: "r1 ()" }]
	}
]

/** The probe, its key's equality on f2 by an extension's operator, printed by its schema as PostgreSQL prints an operator outside the search path (serving's red at e42937e8b, a vector key), its range table the probe's. */
const qualifiedPlan: unknown = [
	{
		Plan: {
			"Node Type": "Nested Loop",
			Disabled: false,
			Plans: [
				{
					"Node Type": "Seq Scan",
					"Parent Relationship": "Outer",
					"Relation Name": "doc",
					Alias: "d",
					"Scan RTI": 1,
					Disabled: false,
					Filter: "(d.owner = $1)"
				},
				{
					"Node Type": "Limit",
					"Parent Relationship": "Inner",
					Disabled: false,
					Plans: [
						{
							"Node Type": "Index Scan",
							"Parent Relationship": "Outer",
							"Index Name": "node_pkey",
							"Relation Name": "node",
							Alias: "n",
							"Scan RTI": 4,
							Disabled: false,
							"Index Cond": '((n.doc = d.doc) AND (n.f1 = 1) AND (n.f2 OPERATOR("ext".=) $2))'
						}
					]
				}
			]
		},
		"Supplied Plan Advice":
			"SEQ_SCAN(d) /* matched */\nINDEX_SCAN(n@s public.node_pkey) /* matched */\nJOIN_ORDER(d s) /* matched */\nNESTED_LOOP_PLAIN(s) /* matched */\nNO_GATHER(d) /* matched */\nNO_GATHER(s) /* matched */\nNO_GATHER(n@s) /* matched */\n",
		"Generated Plan Advice":
			"JOIN_ORDER(d s)\nNESTED_LOOP_PLAIN(s)\nSEQ_SCAN(d)\nINDEX_SCAN(n@s public.node_pkey)\nNO_GATHER(d s n@s)",
		"Range Table": [
			{ RTI: 1, Alias: "d ()" },
			{ RTI: 2, Alias: "s ()" },
			{ RTI: 3, Eref: "unnamed_join (doc, owner, v)" },
			{ RTI: 4, Subplan: "s", Alias: "n ()" }
		]
	}
]

/** An index advised for a read no index condition serves: its seq scan disabled (PostgreSQL 19.0, EXPLAIN (GENERIC_PLAN, COSTS OFF, PLAN_ADVICE, VERBOSE, RANGE_TABLE, FORMAT JSON)). */
const disabledPlan: unknown = [
	{
		Plan: {
			"Node Type": "Seq Scan",
			"Relation Name": "node",
			Alias: "n",
			"Scan RTI": 1,
			Disabled: true,
			Filter: "(n.v = $1)"
		},
		"Supplied Plan Advice":
			"INDEX_SCAN(n public.node_doc_f1) /* matched, failed */\nNO_GATHER(n) /* matched */\n",
		"Generated Plan Advice": "SEQ_SCAN(n)\nNO_GATHER(n)",
		"Range Table": [{ RTI: 1, Alias: "n ()" }]
	}
]

/**
 * A whole view read at a level and again beneath a level both grizzle and PostgreSQL prove empty (`WHERE false`), its
 * body's one alias, `"BOOL"`, at each: CTE r1 reads bool as `"BOOL"@r1` beside a LATERAL r4 whose query, empty, reads
 * bool again, so PostgreSQL plans r4 a dummy and names its range-table entries in its generated advice, `"BOOL"@r4` and
 * r6@r4 among them, which grizzle plans no item of (PostgreSQL 19.0, serving's c7-shobj read, lane G-SERVE2).
 */
const dummyPlan: unknown = [
	{
		Plan: {
			"Node Type": "Sort",
			Disabled: false,
			Plans: [
				{
					"Node Type": "Aggregate",
					"Parent Relationship": "InitPlan",
					"Subplan Name": "CTE r1",
					Disabled: false,
					Plans: [
						{
							"Node Type": "Nested Loop",
							"Parent Relationship": "Outer",
							"Join Type": "Inner",
							Disabled: false,
							Plans: [
								{
									"Node Type": "Seq Scan",
									"Parent Relationship": "Outer",
									"Relation Name": "bool",
									Schema: "public",
									Alias: "BOOL",
									Disabled: false,
									"Scan RTI": 6
								},
								{
									"Node Type": "Aggregate",
									"Parent Relationship": "Inner",
									Disabled: false,
									Plans: [
										{
											"Node Type": "Result",
											"Parent Relationship": "Outer",
											Disabled: false,
											"One-Time Filter": "false"
										}
									]
								}
							]
						}
					]
				},
				{
					"Node Type": "CTE Scan",
					"Parent Relationship": "Outer",
					"CTE Name": "r1",
					Alias: "r10",
					Disabled: false,
					"Scan RTI": 1
				}
			]
		},
		"Supplied Plan Advice":
			'SEQ_SCAN("BOOL"@r1) /* matched */\nJOIN_ORDER("BOOL"@r1 r4@r1) /* matched */\nNESTED_LOOP_PLAIN(r4@r1) /* matched */\nNO_GATHER("BOOL"@r1) /* matched */\nNO_GATHER(r4@r1) /* matched */\n',
		"Generated Plan Advice":
			'JOIN_ORDER("BOOL"@r1 r4@r1)\nNESTED_LOOP_PLAIN(r4@r1)\nSEQ_SCAN("BOOL"@r1)\nNO_GATHER(r10 r4@r1 "BOOL"@r1 r6@r4 "BOOL"@r4)',
		"Range Table": [
			{ RTI: 1, Alias: "r10 ()" },
			{ RTI: 3, Alias: "r4 (c38)" },
			{ RTI: 6, Alias: '"BOOL" ()' },
			{ RTI: 8, Alias: "r6 (c10)" },
			{ RTI: 10, Alias: '"BOOL" ()' }
		]
	}
]

/**
 * A read of one whole view at two levels, a view wn over node whose body names node v1 (CREATE VIEW wn AS SELECT ... FROM
 * node AS v1), as a role's whole view's does: targets v1@r4 and v1@r6, which EXPLAIN displays as v1 and v1_1, the first
 * bound at (doc, f1) through node_doc_f1, the second at (doc, f1, f2) through node_pkey (PostgreSQL 19.0, EXPLAIN
 * (GENERIC_PLAN, COSTS OFF, PLAN_ADVICE, VERBOSE, RANGE_TABLE, FORMAT JSON), lane LAWS2).
 */
const viewsPlan: unknown = [
	{
		Plan: {
			"Node Type": "Seq Scan",
			"Relation Name": "doc",
			Alias: "r1",
			"Scan RTI": 1,
			Disabled: false,
			Filter: "((r1.owner = $1) AND EXISTS(SubPlan exists_1) AND EXISTS(SubPlan exists_2))",
			Plans: [
				{
					"Node Type": "Limit",
					"Parent Relationship": "SubPlan",
					Disabled: false,
					Plans: [
						{
							"Node Type": "Index Scan",
							"Parent Relationship": "Outer",
							"Index Name": "node_doc_f1",
							"Relation Name": "node",
							Alias: "v1",
							"Scan RTI": 4,
							Disabled: false,
							"Index Cond": "((v1.doc = r1.doc) AND (v1.f1 = '1'::bigint))"
						}
					]
				},
				{
					"Node Type": "Limit",
					"Parent Relationship": "SubPlan",
					Disabled: false,
					Plans: [
						{
							"Node Type": "Index Scan",
							"Parent Relationship": "Outer",
							"Index Name": "node_pkey",
							"Relation Name": "node",
							Alias: "v1_1",
							"Scan RTI": 7,
							Disabled: false,
							"Index Cond":
								"((v1_1.doc = r1.doc) AND (v1_1.f1 = '2'::bigint) AND (v1_1.f2 = '3'::bigint))"
						}
					]
				}
			]
		},
		"Supplied Plan Advice":
			"SEQ_SCAN(r1) /* matched */\nINDEX_SCAN(v1@r4 public.node_doc_f1) /* matched */\nINDEX_SCAN(v1@r6 public.node_pkey) /* matched */\nNO_GATHER(r1) /* matched */\nNO_GATHER(v1@r4) /* matched */\nNO_GATHER(v1@r6) /* matched */\n",
		"Generated Plan Advice":
			"SEQ_SCAN(r1)\nINDEX_SCAN(v1@r4 public.node_doc_f1 v1@r6 public.node_pkey)\nNO_GATHER(r1 r4@exists_1 v1@r4 r6@exists_2 v1@r6)",
		"Range Table": [
			{ RTI: 1, Alias: "r1 ()" },
			{ RTI: 2, Subplan: "exists_1", Alias: "r4 ()" },
			{ RTI: 3, Subplan: "r4", Alias: "r3 ()" },
			{ RTI: 4, Subplan: "r4", Alias: "v1 ()" },
			{ RTI: 5, Subplan: "exists_2", Alias: "r6 ()" },
			{ RTI: 6, Subplan: "r6", Alias: "r5 ()" },
			{ RTI: 7, Subplan: "r6", Alias: "v1 ()" }
		]
	}
]

/** A read of a system catalog, pg_class by its oid, which grizzle carries nothing for (PostgreSQL 19.0, EXPLAIN (GENERIC_PLAN, COSTS OFF, PLAN_ADVICE, VERBOSE, RANGE_TABLE, FORMAT JSON), lane LAWS2). */
const catalogPlan: unknown = [
	{
		Plan: {
			"Node Type": "Index Scan",
			"Index Name": "pg_class_oid_index",
			"Relation Name": "pg_class",
			Schema: "pg_catalog",
			Alias: "r1",
			"Scan RTI": 1,
			Disabled: false,
			"Index Cond": "(r1.oid = $1)"
		},
		"Generated Plan Advice": "INDEX_SCAN(r1 pg_catalog.pg_class_oid_index)\nNO_GATHER(r1)",
		"Range Table": [{ RTI: 1, Alias: "r1 ()" }]
	}
]

/**
 * A reader's read by id of a world view whose body is a UNION of Item's kind 1 and of an arm its own conditions prove
 * empty (kind 2 and kind 3), which PostgreSQL plans as a dummy subplan, flattening its relation alone: pg_overexplain
 * prints each entry after it a subplan behind pg_plan_advice's naming, v1n2 at v1n4 and v1n3 at setop_1 (PostgreSQL
 * 19.0, EXPLAIN (GENERIC_PLAN, COSTS OFF, PLAN_ADVICE, VERBOSE, RANGE_TABLE, FORMAT JSON), lane S-ATTACH's probe at main
 * 21ce89d8, empty-arm.fixtures.ts's Emptied; Item's schema and its key's index named here public and item_pkey).
 */
const emptiedPlan: unknown = [
	{
		Plan: {
			"Node Type": "Sort",
			Disabled: false,
			Plans: [
				{
					"Node Type": "Subquery Scan",
					"Parent Relationship": "Outer",
					Alias: "r1",
					"Scan RTI": 1,
					Disabled: false,
					Plans: [
						{
							"Node Type": "Subquery Scan",
							"Parent Relationship": "Subquery",
							Alias: "v1n1",
							"Scan RTI": 2,
							Disabled: false,
							Plans: [
								{
									"Node Type": "Unique",
									"Parent Relationship": "Subquery",
									Disabled: false,
									Plans: [
										{
											"Node Type": "Sort",
											"Parent Relationship": "Outer",
											Disabled: false,
											Plans: [
												{
													"Node Type": "Subquery Scan",
													"Parent Relationship": "Outer",
													Alias: "v1n2",
													"Scan RTI": 6,
													Disabled: false,
													Filter: "(v1n2.c1 = $1)",
													Plans: [
														{
															"Node Type": "Index Scan",
															"Parent Relationship": "Subquery",
															"Index Name": "item_pkey",
															"Relation Name": "item",
															Schema: "public",
															Alias: "v1n3",
															"Scan RTI": 7,
															Disabled: false,
															"Index Cond": "(v1n3.kind = 1)"
														}
													]
												}
											]
										}
									]
								}
							]
						}
					]
				}
			]
		},
		"Supplied Plan Advice":
			"INDEX_SCAN(v1n3@v1n2 public.item_pkey) /* matched */\nNO_GATHER(v1n3@v1n2) /* matched */\nNO_GATHER(v1n1@r1) /* matched */\nNO_GATHER(r1) /* matched */\n",
		"Generated Plan Advice":
			"INDEX_SCAN(v1n3@v1n2 public.item_pkey)\nNO_GATHER(r1 v1n1@r1 v1n2@setop_1 v1n3@v1n2)",
		"Range Table": [
			{ RTI: 1, Alias: "r1 ()" },
			{ RTI: 2, Subplan: "r1", Alias: "v1n1 (c25, c26, c27)" },
			{ RTI: 3, Subplan: "v1n1", Eref: "unnamed_subquery (c25, c26, c27)" },
			{ RTI: 4, Subplan: "v1n1", Eref: "unnamed_subquery (c25, c26, c27)" },
			{ RTI: 5, Subplan: "setop_2", Alias: "v1n5 ()" },
			{ RTI: 6, Subplan: "v1n4", Alias: "v1n2 (c1, c2, c3)" },
			{ RTI: 7, Subplan: "setop_1", Alias: "v1n3 ()" }
		]
	}
]

/**
 * A case of the box: a plan, or the plans of a scope, of a shape grizzle prints or a mutant of it:
 * - `probe`: a key read of node per doc row, printed as grizzle's probe (`CROSS JOIN LATERAL (... LIMIT 1) s`), under
 *   its whole advice: every bound column an index condition;
 * - `dropped`: the same probe, its scan's INDEX_SCAN item dropped: PostgreSQL breaks the tie by (doc, f1), f2 a filter;
 * - `sibling`: the probe advised through the sibling (doc, f1): obeyed and matched, f2, which the sibling does not
 *   store, a residual filter on what (doc, f1) reach, which Law 2 admits and the budget holds;
 * - `plain`: the probe's read printed as a plain join under the whole advice: doc in the Join Filter (e3 P1);
 * - `unclaimed`: the same plain join, its plan claiming the read bound at (f1, f2) alone, as a binder that made the
 *   keyed read a set join would claim it: only the Join Filter's equality tells the binding lost;
 * - `flattened`: a correlated EXISTS (... LIMIT 1) PostgreSQL flattens into a semi-join (e3 P5);
 * - `qualified`: the probe, its key's equality by an extension's operator, which PostgreSQL prints by its schema
 *   (`OPERATOR("ext".=)`, as a vector key's): bound all the same;
 * - `reused`: a scope of two statements whose alias r1 names doc in one and node in the other;
 * - `scope`: a scope of two statements, the second's EXISTS over a probe r4;
 * - `result`: a FROM-less EXISTS over a probe: NO_GATHER of `"*RESULT*"` and of the probe at the sublink's level are
 *   PostgreSQL's;
 * - `tid`: a DELETE whose target a probe found, read by its tuple id;
 * - `unchosen`: the same DELETE, its advice a NO_GATHER of each of its relations, a choice no write's planning has: Law 1
 *   finds each carried;
 * - `disabled`: an index advised for a read by a column no index holds: PostgreSQL disables the one path left;
 * - `views`: a whole view read at two levels, its body's one alias at each, apart by their levels alone;
 * - `dummy`: a whole view read at a level and beneath a level proven empty, which PostgreSQL names the entries of and
 *   grizzle plans none of: its alias beneath the empty level no target of grizzle's, its alias and that level's name
 *   grizzle's apart;
 * - `emptied`: a world view's UNION read by id, its arm its own conditions prove empty a dummy subplan, pg_overexplain's
 *   range table a subplan behind pg_plan_advice's naming past it: each scan judged by the target the generated advice
 *   names it by;
 * - `catalog`: a read of a system catalog, its plan item `catalog` (the scope's `catalog`), which PostgreSQL plans by its own
 *   costs, grizzle carrying nothing for it;
 * - `unadvised`: a flight that carried its advice to no transaction;
 * - `related`: the probe, its scan's filter an equality of two of the row's own columns, f2 = v, which a match binding
 *   one variable at two fields leaves and no index condition can hold: Law 2 admits it;
 * - `rechecked`: the same, its filter re-checking f2's binding beside it: Law 2 finds f2 in its filter;
 * - `hashed`: doc and node joined by doc as a set join, node hashed whole on its inner side, in a keyed scope: a binding
 *   lost to a set join, which the binder makes a probe (Law 2);
 * - `filled`: the same plan in a whole scope, a data step's, whose reads are whole by design and joined by a hash:
 *   Law 2 admits it;
 * - `derived`: the same plan in a keyed scope whose plan derives node whole in an item of its own and hashes it
 *   (LawScope `derived`), as an attachment's child no declared-key prefix binds is derived once for every parent
 *   (cte-policy attachmentRead `whole`): Law 2 admits it;
 * - `within`: the same plan in a keyed scope whose plan derives doc and node whole in one item, their join inside it: a
 *   binding lost to a set join, as `hashed` (Law 2);
 * - `parented`: a keyed scope whose plan derives w, a DISTINCT over m, whole and hashes it above the join of its
 *   parents d and n, n probed at d's doc, the Hash Cond pairing the item with n.doc, a column n's read binds in its
 *   index condition: the item's pairing with its parents by design, which Law 2 admits;
 * - `beneath`: the same statement, its parents joined n before d, n read whole, by a nested loop whose Join Filter
 *   pairs d.doc = n.doc beneath the item's hash: n's binding lost (Law 2), the item's exemption its own hash's alone;
 * - `lookup`: a key lookup of node at its whole key (BoundRead `keyed`), at the statement's values, driving a nested
 *   loop over an unnest of a parameter, its Join Filter n.v = u.x re-checking the one row it reaches: Law 2 admits it;
 * - `unkeyed`: the same plan, its read claimed bound at (doc, f1, f2) by an equality lookup's search, no key lookup's:
 *   the Join Filter's equality a binding of node lost (Law 2).
 */
export const adviceCases = [
	"probe",
	"dropped",
	"sibling",
	"plain",
	"unclaimed",
	"flattened",
	"qualified",
	"reused",
	"scope",
	"result",
	"tid",
	"unchosen",
	"disabled",
	"views",
	"dummy",
	"emptied",
	"catalog",
	"unadvised",
	"related",
	"rechecked",
	"hashed",
	"filled",
	"derived",
	"within",
	"parented",
	"beneath",
	"lookup",
	"unkeyed",
	"lifted",
	"ranged"
] as const

export type AdviceCase = (typeof adviceCases)[number]

export const adviceBox: Gen<AdviceCase> = (source) => source.draw(element(adviceCases))

/** A plan of the box, read: one PostgreSQL printed is always one the reader reads. */
const read = (cell: unknown): AdvisedPlan => Result.getOrThrow(advisedPlanOf(cell))

/** The probe's statement and its read of node, bound at (doc, f1, f2). */
const probeStatement: ScopeStatement = {
	label: "the probe",
	sql: "SELECT s.v FROM doc d CROSS JOIN LATERAL (SELECT n.v FROM node n WHERE n.doc = d.doc AND n.f1 = 1 AND n.f2 = $2 LIMIT 1) s WHERE d.owner = $1",
	params: 2
}
const nodeRead: BoundRead = {
	alias: "n",
	target: "n@s",
	bound: ["doc", "f1", "f2"],
	loose: [],
	keyed: false,
	stores: ["doc", "f1", "f2"]
}

/**
 * A flight of one statement, carrying `advice`, its plan's items' `targets` and named levels
 * `levels`, its reads `reads`.
 */
const flight = (
	advice: string,
	targets: ReadonlyArray<string>,
	levels: ReadonlyArray<string>,
	reads: ReadonlyArray<BoundRead>,
	statement: ScopeStatement
): LawScope => ({
	label: "the flight",
	reading: "keyed",
	advice,
	targets,
	levels,
	reads,
	catalog: [],
	derived: [],
	statements: [statement],
	vehicle: { kind: "flight", advice }
})

const probeAdvice =
	"JOIN_ORDER(d s) NESTED_LOOP_PLAIN(s) SEQ_SCAN(d) INDEX_SCAN(n@s public.node_pkey) NO_GATHER(d s n@s)"

const hashedAdvice = "JOIN_ORDER(d n) HASH_JOIN(n) SEQ_SCAN(d n) NO_GATHER(d n)"

/** What the reader of Emptied carries: its first arm's read alone. */
const emptiedAdvice =
	"INDEX_SCAN(v1n3@v1n2 public.item_pkey) NO_GATHER(v1n3@v1n2) NO_GATHER(v1n1@r1) NO_GATHER(r1)"

/** The set join's flight: doc and node joined by doc, neither read through an index. */
const hashedFlight = flight(hashedAdvice, ["d", "n"], [], [], {
	label: "the set join",
	sql: "SELECT n.v FROM doc d CROSS JOIN node n WHERE n.doc = d.doc AND d.owner = $1",
	params: 1
})

/**
 * The hashed item's flight under `advice`: w's DISTINCT over m derived whole (`derived`) and hashed, its parents d and
 * n, n read at (doc, f1, f2).
 */
const itemFlight = (advice: string): LawScope => ({
	...flight(advice, ["d", "n", "w", "m@w"], ["w"], [{ ...nodeRead, target: "n" }], {
		label: "the hashed item",
		sql: "SELECT n.v FROM doc d CROSS JOIN node n CROSS JOIN (SELECT DISTINCT m.doc FROM node m WHERE m.f1 = 2) w WHERE n.doc = d.doc AND n.f1 = 1 AND n.f2 = $2 AND w.doc = n.doc AND d.owner = $1",
		params: 2
	}),
	derived: [["w", "m@w"]]
})

const parentedAdvice =
	"JOIN_ORDER(d n w) NESTED_LOOP_PLAIN(n) HASH_JOIN(w) SEQ_SCAN(m@w d) INDEX_SCAN(n public.node_pkey) NO_GATHER(d n w m@w)"

const beneathAdvice =
	"JOIN_ORDER(n d w) NESTED_LOOP_PLAIN(d) HASH_JOIN(w) SEQ_SCAN(m@w n d) NO_GATHER(d n w m@w)"

/** The set join's flight, its doc read at an uncorrelated scalar sub-query. */
const liftedFlight = flight(hashedAdvice, ["d", "n"], [], [], {
	label: "the set join",
	sql: "SELECT n.v FROM doc d CROSS JOIN node n WHERE n.doc = d.doc AND d.owner = (SELECT $1::int8)",
	params: 1
})

const rangedAdvice = "JOIN_ORDER(r e) NESTED_LOOP_PLAIN(e) SEQ_SCAN(r e) NO_GATHER(r e)"

/** The range join's flight: era and event joined by event's period within era's, neither read through an index. */
const rangedFlight = flight(rangedAdvice, ["r", "e"], [], [], {
	label: "the range join",
	sql: "SELECT e.event FROM era r CROSS JOIN event e WHERE e.period <@ r.period AND r.era = $1",
	params: 1
})

const lookupAdvice =
	"JOIN_ORDER(n u) NESTED_LOOP_PLAIN(u) INDEX_SCAN(n public.node_pkey) NO_GATHER(n)"

/** The key lookup's flight: node read at (doc, f1, f2), by a key lookup where `keyed`, joined to u's rows. */
const lookupFlight = (keyed: boolean): LawScope =>
	flight(lookupAdvice, ["n", "u"], [], [{ ...nodeRead, target: "n", keyed }], {
		label: "the key lookup",
		sql: "SELECT n.v FROM node n CROSS JOIN unnest($3::int[]) u(x) WHERE n.doc = $1 AND n.f1 = 1 AND n.f2 = $2 AND u.x = n.v",
		params: 3
	})

/** What a case planned under its scope: the advice in force, and each statement's plan, in the scope's order. */
interface Planning {
	readonly inForce: string
	readonly plans: ReadonlyArray<AdvisedPlan>
}

/** Each case's scope and the plans PostgreSQL made under it. */
const cases: { readonly [C in AdviceCase]: readonly [LawScope, Planning] } = {
	related: [
		flight(probeAdvice, ["d", "s", "n@s"], ["s"], [nodeRead], probeStatement),
		{ inForce: probeAdvice, plans: [read(relatedPlan)] }
	],
	rechecked: [
		flight(probeAdvice, ["d", "s", "n@s"], ["s"], [nodeRead], probeStatement),
		{ inForce: probeAdvice, plans: [read(recheckedPlan)] }
	],
	probe: [
		flight(probeAdvice, ["d", "s", "n@s"], ["s"], [nodeRead], probeStatement),
		{ inForce: probeAdvice, plans: [read(probePlan)] }
	],
	dropped: [
		flight(
			"JOIN_ORDER(d s) NESTED_LOOP_PLAIN(s) SEQ_SCAN(d) NO_GATHER(d s n@s)",
			["d", "s", "n@s"],
			["s"],
			[nodeRead],
			probeStatement
		),
		{
			inForce: "JOIN_ORDER(d s) NESTED_LOOP_PLAIN(s) SEQ_SCAN(d) NO_GATHER(d s n@s)",
			plans: [read(droppedPlan)]
		}
	],
	sibling: [
		flight(
			"JOIN_ORDER(d s) NESTED_LOOP_PLAIN(s) SEQ_SCAN(d) INDEX_SCAN(n@s public.node_doc_f1) NO_GATHER(d s n@s)",
			["d", "s", "n@s"],
			["s"],
			[{ ...nodeRead, stores: ["doc", "f1"] }],
			probeStatement
		),
		{
			inForce:
				"JOIN_ORDER(d s) NESTED_LOOP_PLAIN(s) SEQ_SCAN(d) INDEX_SCAN(n@s public.node_doc_f1) NO_GATHER(d s n@s)",
			plans: [read(siblingPlan)]
		}
	],
	plain: [
		flight(
			"JOIN_ORDER(d n) NESTED_LOOP_PLAIN(n) SEQ_SCAN(d) INDEX_SCAN(n public.node_pkey) NO_GATHER(d n)",
			["d", "n"],
			[],
			[{ ...nodeRead, target: "n" }],
			{
				label: "the plain join",
				sql: "SELECT n.v FROM doc d JOIN node n ON n.doc = d.doc AND n.f1 = 1 AND n.f2 = $2 WHERE d.owner = $1",
				params: 2
			}
		),
		{
			inForce:
				"JOIN_ORDER(d n) NESTED_LOOP_PLAIN(n) SEQ_SCAN(d) INDEX_SCAN(n public.node_pkey) NO_GATHER(d n)",
			plans: [read(plainPlan)]
		}
	],
	unclaimed: [
		flight(
			"JOIN_ORDER(d n) NESTED_LOOP_PLAIN(n) SEQ_SCAN(d) INDEX_SCAN(n public.node_pkey) NO_GATHER(d n)",
			["d", "n"],
			[],
			[
				{
					alias: "n",
					target: "n",
					bound: ["f1", "f2"],
					loose: [],
					keyed: false,
					stores: ["f1", "f2"]
				}
			],
			{
				label: "the plain join",
				sql: "SELECT n.v FROM doc d JOIN node n ON n.doc = d.doc AND n.f1 = 1 AND n.f2 = $2 WHERE d.owner = $1",
				params: 2
			}
		),
		{
			inForce:
				"JOIN_ORDER(d n) NESTED_LOOP_PLAIN(n) SEQ_SCAN(d) INDEX_SCAN(n public.node_pkey) NO_GATHER(d n)",
			plans: [read(plainPlan)]
		}
	],
	flattened: [
		flight(
			"SEQ_SCAN(d) INDEX_SCAN(n@exists_1 public.node_pkey) NO_GATHER(d n@exists_1)",
			["d", "n@exists_1"],
			["exists_1"],
			[
				{
					alias: "n",
					target: "n@exists_1",
					bound: ["doc", "f1", "f2"],
					loose: [],
					keyed: false,
					stores: ["doc", "f1", "f2"]
				}
			],
			{
				label: "the EXISTS",
				sql: "SELECT d.doc FROM doc d WHERE d.owner = $1 AND EXISTS (SELECT FROM node n WHERE n.doc = d.doc AND n.f1 = 1 AND n.f2 = 2 LIMIT 1)",
				params: 1
			}
		),
		{
			inForce: "SEQ_SCAN(d) INDEX_SCAN(n@exists_1 public.node_pkey) NO_GATHER(d n@exists_1)",
			plans: [read(flattenedPlan)]
		}
	],
	qualified: [
		flight(probeAdvice, ["d", "s", "n@s"], ["s"], [nodeRead], probeStatement),
		{ inForce: probeAdvice, plans: [read(qualifiedPlan)] }
	],
	reused: [
		{
			label: "the flight",
			reading: "keyed",
			advice:
				"INDEX_SCAN(r1 public.doc_pkey) NO_GATHER(r1) INDEX_SCAN(r1 public.node_pkey) NO_GATHER(r1)",
			targets: ["r1", "r1"],
			levels: [],
			reads: [
				{ alias: "r1", target: "r1", bound: ["doc"], loose: [], keyed: false, stores: ["doc"] }
			],
			catalog: [],
			derived: [],
			statements: [
				{
					label: "the doc read",
					sql: "SELECT r1.owner FROM public.doc AS r1 WHERE r1.doc = $1::int8",
					params: 1
				},
				{
					label: "the node read",
					sql: "SELECT r1.v FROM public.node AS r1 WHERE r1.doc = $1::int8 AND r1.f1 = $2::int8 AND r1.f2 = $3::int8",
					params: 3
				}
			],
			vehicle: {
				kind: "flight",
				advice:
					"INDEX_SCAN(r1 public.doc_pkey) NO_GATHER(r1) INDEX_SCAN(r1 public.node_pkey) NO_GATHER(r1)"
			}
		},
		{
			inForce:
				"INDEX_SCAN(r1 public.doc_pkey) NO_GATHER(r1) INDEX_SCAN(r1 public.node_pkey) NO_GATHER(r1)",
			plans: [read(reusedFirstPlan), read(reusedSecondPlan)]
		}
	],
	scope: [
		{
			label: "the flight",
			reading: "keyed",
			advice:
				"INDEX_SCAN(r1 public.doc_pkey) NO_GATHER(r1) SEQ_SCAN(r2) INDEX_SCAN(r3@r4 public.node_pkey) NO_GATHER(r2) NO_GATHER(r3@r4)",
			targets: ["r1", "r2", "r3@r4", "r4"],
			levels: ["r4"],
			reads: [
				{ alias: "r1", target: "r1", bound: ["doc"], loose: [], keyed: false, stores: ["doc"] },
				{
					alias: "r3",
					target: "r3@r4",
					bound: ["doc", "f1", "f2"],
					loose: [],
					keyed: false,
					stores: ["doc", "f1", "f2"]
				}
			],
			catalog: [],
			derived: [],
			statements: [
				{
					label: "the doc read",
					sql: "SELECT r1.owner FROM public.doc AS r1 WHERE r1.doc = $1::int8",
					params: 1
				},
				{
					label: "the owner's docs",
					sql: "SELECT r2.doc FROM public.doc AS r2 WHERE r2.owner = $1::int8 AND EXISTS (SELECT FROM (SELECT r3.v FROM public.node AS r3 WHERE r3.doc = r2.doc AND r3.f1 = 1::int8 AND r3.f2 = 2::int8 LIMIT 1) AS r4)",
					params: 1
				}
			],
			vehicle: {
				kind: "flight",
				advice:
					"INDEX_SCAN(r1 public.doc_pkey) NO_GATHER(r1) SEQ_SCAN(r2) INDEX_SCAN(r3@r4 public.node_pkey) NO_GATHER(r2) NO_GATHER(r3@r4)"
			}
		},
		{
			inForce:
				"INDEX_SCAN(r1 public.doc_pkey) NO_GATHER(r1) SEQ_SCAN(r2) INDEX_SCAN(r3@r4 public.node_pkey) NO_GATHER(r2) NO_GATHER(r3@r4)",
			plans: [read(scopeFirstPlan), read(scopeSecondPlan)]
		}
	],
	result: [
		flight(
			"INDEX_SCAN(r5@r6 public.node_pkey) NO_GATHER(r5@r6)",
			["r5@r6", "r6"],
			["r6"],
			[
				{
					alias: "r5",
					target: "r5@r6",
					bound: ["doc", "f1", "f2"],
					loose: [],
					keyed: false,
					stores: ["doc", "f1", "f2"]
				}
			],
			{
				label: "the EXISTS",
				sql: "SELECT EXISTS (SELECT FROM (SELECT FROM public.node AS r5 WHERE r5.doc = $1::int8 AND r5.f1 = $2::int8 AND r5.f2 = $3::int8 LIMIT 1) AS r6)",
				params: 3
			}
		),
		{ inForce: "INDEX_SCAN(r5@r6 public.node_pkey) NO_GATHER(r5@r6)", plans: [read(resultPlan)] }
	],
	tid: [
		flight(
			"JOIN_ORDER(r7 r8 r9) NESTED_LOOP_PLAIN(r8) NESTED_LOOP_PLAIN(r9) INDEX_SCAN(r10@r8 public.node_pkey) TID_SCAN(r9)",
			["r7", "r8", "r9", "r10@r8"],
			["r8"],
			[
				{
					alias: "r10",
					target: "r10@r8",
					bound: ["doc", "f1", "f2"],
					loose: [],
					keyed: false,
					stores: ["doc", "f1", "f2"]
				},
				{ alias: "r9", target: "r9", bound: ["ctid"], loose: [], keyed: false, stores: ["ctid"] }
			],
			{
				label: "the delete",
				sql: "DELETE FROM public.node AS r9 USING ROWS FROM (pg_catalog.unnest($1::int8[]), pg_catalog.unnest($2::int8[]), pg_catalog.unnest($3::int8[])) AS r7(doc, f1, f2) CROSS JOIN LATERAL (SELECT r10.ctid AS tid FROM public.node AS r10 WHERE r10.doc = r7.doc AND r10.f1 = r7.f1 AND r10.f2 = r7.f2 LIMIT 1) AS r8 WHERE r9.ctid = r8.tid",
				params: 3
			}
		),
		{
			inForce:
				"JOIN_ORDER(r7 r8 r9) NESTED_LOOP_PLAIN(r8) NESTED_LOOP_PLAIN(r9) INDEX_SCAN(r10@r8 public.node_pkey) TID_SCAN(r9)",
			plans: [read(tidPlan)]
		}
	],
	unchosen: [
		flight(
			"JOIN_ORDER(r7 r8 r9) NESTED_LOOP_PLAIN(r8) NESTED_LOOP_PLAIN(r9) INDEX_SCAN(r10@r8 public.node_pkey) TID_SCAN(r9) NO_GATHER(r7 r8 r9 r10@r8)",
			["r7", "r8", "r9", "r10@r8"],
			["r8"],
			[
				{
					alias: "r10",
					target: "r10@r8",
					bound: ["doc", "f1", "f2"],
					loose: [],
					keyed: false,
					stores: ["doc", "f1", "f2"]
				},
				{ alias: "r9", target: "r9", bound: ["ctid"], loose: [], keyed: false, stores: ["ctid"] }
			],
			{
				label: "the delete",
				sql: "DELETE FROM public.node AS r9 USING ROWS FROM (pg_catalog.unnest($1::int8[]), pg_catalog.unnest($2::int8[]), pg_catalog.unnest($3::int8[])) AS r7(doc, f1, f2) CROSS JOIN LATERAL (SELECT r10.ctid AS tid FROM public.node AS r10 WHERE r10.doc = r7.doc AND r10.f1 = r7.f1 AND r10.f2 = r7.f2 LIMIT 1) AS r8 WHERE r9.ctid = r8.tid",
				params: 3
			}
		),
		{
			inForce:
				"JOIN_ORDER(r7 r8 r9) NESTED_LOOP_PLAIN(r8) NESTED_LOOP_PLAIN(r9) INDEX_SCAN(r10@r8 public.node_pkey) TID_SCAN(r9) NO_GATHER(r7 r8 r9 r10@r8)",
			plans: [read(unchosenPlan)]
		}
	],
	disabled: [
		flight("INDEX_SCAN(n public.node_doc_f1) NO_GATHER(n)", ["n"], [], [], {
			label: "the read by v",
			sql: "SELECT n.f1 FROM node n WHERE n.v = $1::text",
			params: 1
		}),
		{ inForce: "INDEX_SCAN(n public.node_doc_f1) NO_GATHER(n)", plans: [read(disabledPlan)] }
	],
	views: [
		{
			label: "the flight",
			reading: "keyed",
			advice:
				"SEQ_SCAN(r1) INDEX_SCAN(v1@r4 public.node_doc_f1) INDEX_SCAN(v1@r6 public.node_pkey) NO_GATHER(r1 v1@r4 v1@r6)",
			targets: ["r1", "r4", "v1@r4", "r6", "v1@r6"],
			levels: ["r4", "r6"],
			reads: [
				{
					alias: "v1",
					target: "v1@r4",
					bound: ["doc", "f1"],
					loose: [],
					keyed: false,
					stores: ["doc", "f1"]
				},
				{
					alias: "v1",
					target: "v1@r6",
					bound: ["doc", "f1", "f2"],
					loose: [],
					keyed: false,
					stores: ["doc", "f1", "f2"]
				}
			],
			catalog: [],
			derived: [],
			statements: [
				{
					label: "the owner's docs",
					sql: "SELECT r1.doc FROM public.doc AS r1 WHERE r1.owner = $1::int8 AND EXISTS (SELECT FROM (SELECT FROM public.wn AS r3 WHERE r3.doc = r1.doc AND r3.f1 = 1::int8 LIMIT 1) AS r4) AND EXISTS (SELECT FROM (SELECT FROM public.wn AS r5 WHERE r5.doc = r1.doc AND r5.f1 = 2::int8 AND r5.f2 = 3::int8 LIMIT 1) AS r6)",
					params: 1
				}
			],
			vehicle: {
				kind: "flight",
				advice:
					"SEQ_SCAN(r1) INDEX_SCAN(v1@r4 public.node_doc_f1) INDEX_SCAN(v1@r6 public.node_pkey) NO_GATHER(r1 v1@r4 v1@r6)"
			}
		},
		{
			inForce:
				"SEQ_SCAN(r1) INDEX_SCAN(v1@r4 public.node_doc_f1) INDEX_SCAN(v1@r6 public.node_pkey) NO_GATHER(r1 v1@r4 v1@r6)",
			plans: [read(viewsPlan)]
		}
	],
	dummy: [
		flight(
			'SEQ_SCAN("BOOL"@r1) JOIN_ORDER("BOOL"@r1 r4@r1) NESTED_LOOP_PLAIN(r4@r1) NO_GATHER("BOOL"@r1) NO_GATHER(r4@r1)',
			["r10", "BOOL@r1", "r4@r1"],
			["r1"],
			[],
			{
				label: "the count",
				sql: "WITH r1(c52) AS MATERIALIZED (SELECT count(*) FROM public.bool AS r3 CROSS JOIN LATERAL ((SELECT DISTINCT r5.tick_0 FROM public.bool AS r5 WHERE false)) AS r4(c38) GROUP BY true) SELECT r10.c52 FROM r1 AS r10",
				params: 0
			}
		),
		{
			inForce:
				'SEQ_SCAN("BOOL"@r1) JOIN_ORDER("BOOL"@r1 r4@r1) NESTED_LOOP_PLAIN(r4@r1) NO_GATHER("BOOL"@r1) NO_GATHER(r4@r1)',
			plans: [read(dummyPlan)]
		}
	],
	emptied: [
		flight(
			emptiedAdvice,
			["v1n3@v1n2", "v1n1@r1", "r1"],
			["v1n2", "r1"],
			[
				{
					alias: "v1n3",
					target: "v1n3@v1n2",
					bound: ["kind"],
					loose: [],
					keyed: false,
					stores: ["kind", "id"]
				}
			],
			{
				label: "Emptied at an id",
				sql: "SELECT r1.kind::text AS kind, r1.w::text AS w FROM reader.emptied AS r1 WHERE r1.id = $1::integer ORDER BY r1.kind, r1.w",
				params: 1
			}
		),
		{ inForce: emptiedAdvice, plans: [read(emptiedPlan)] }
	],
	catalog: [
		{
			...flight("", ["r1"], [], [], {
				label: "the catalog read",
				sql: "SELECT r1.relname FROM pg_catalog.pg_class AS r1 WHERE r1.oid = $1::oid",
				params: 1
			}),
			catalog: ["r1"]
		},
		{ inForce: "", plans: [read(catalogPlan)] }
	],
	hashed: [hashedFlight, { inForce: hashedAdvice, plans: [read(hashedPlan)] }],
	filled: [
		{ ...hashedFlight, reading: "whole" },
		{ inForce: hashedAdvice, plans: [read(hashedPlan)] }
	],
	derived: [
		{ ...hashedFlight, derived: [["n"]] },
		{ inForce: hashedAdvice, plans: [read(hashedPlan)] }
	],
	within: [
		{ ...hashedFlight, derived: [["d", "n"]] },
		{ inForce: hashedAdvice, plans: [read(hashedPlan)] }
	],
	parented: [itemFlight(parentedAdvice), { inForce: parentedAdvice, plans: [read(parentedPlan)] }],
	beneath: [itemFlight(beneathAdvice), { inForce: beneathAdvice, plans: [read(beneathPlan)] }],
	lifted: [liftedFlight, { inForce: hashedAdvice, plans: [read(liftedPlan)] }],
	ranged: [rangedFlight, { inForce: rangedAdvice, plans: [read(rangedPlan)] }],
	lookup: [lookupFlight(true), { inForce: lookupAdvice, plans: [read(lookupPlan)] }],
	unkeyed: [lookupFlight(false), { inForce: lookupAdvice, plans: [read(lookupPlan)] }],
	unadvised: [
		flight(
			"INDEX_SCAN(r1 public.doc_pkey) NO_GATHER(r1)",
			["r1"],
			[],
			[{ alias: "r1", target: "r1", bound: ["doc"], loose: [], keyed: false, stores: ["doc"] }],
			{
				label: "the doc read",
				sql: "SELECT r1.owner FROM public.doc AS r1 WHERE r1.doc = $1::int8",
				params: 1
			}
		),
		{ inForce: "", plans: [read(unadvisedPlan)] }
	]
}

/** The problems Laws 1 to 3 find with a case. */
export const problemsOf = (c: AdviceCase): ReadonlyArray<string> => {
	const [scope, planning] = cases[c]
	return lawsOver(scope, {
		inForce: planning.inForce,
		statements: Arr.map(scope.statements, (statement, at) => ({
			statement,
			plan: defined(planning.plans[at], `the plan of ${c}'s ${statement.label}`)
		}))
	})
}

/**
 * A case of the budget's box: a run PostgreSQL 19.0 measured (EXPLAIN (ANALYZE, BUFFERS, VERBOSE, TIMING OFF, SETTINGS,
 * FORMAT JSON)) on lane G-SERVE's private cluster of a bitmap read of rs (id, b, pad), 20000 rows of seven values of b,
 * each on every one of its heap pages, through rs_b, its B-tree on b, of height 2, every path but a bitmap's disabled
 * (`bitmapsAlone`), its pages in shared buffers:
 * - `exists`: SELECT EXISTS (SELECT 1 FROM rs WHERE b = 3), its Bitmap Heap Scan stopped at its first row: 2 pages at
 *   Heap Blocks exact=1, the second the block its read stream pinned ahead;
 * - `semi`: four values semi-joined to rs by b, its Bitmap Heap Scan's 4 loops each stopped at its match: 8 pages at
 *   exact=4;
 * - `whole`: count(*) of rs where b >= 0, its Bitmap Heap Scan run to its bitmap's end: 607 pages at exact=607;
 * - `evicted`: the EXISTS over rs evicted first (pg_buffercache_evict_relation), its read waiting on I/O, after which
 *   its stream reads farther ahead: 3 pages at exact=1, past the budget, which holds a run whose shared buffers hold
 *   every page it reads.
 */
export const budgetCases = ["exists", "semi", "whole", "evicted", "skipped", "probed"] as const

export type BudgetCase = (typeof budgetCases)[number]

export const budgetBox: Gen<BudgetCase> = (source) => source.draw(element(budgetCases))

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

/** The settings each run printed: every path but a bitmap's disabled, no worker. */
const bitmapsAlone: { readonly [setting: string]: string } = {
	enable_seqscan: "off",
	enable_indexscan: "off",
	enable_indexonlyscan: "off",
	enable_hashjoin: "off",
	enable_mergejoin: "off",
	max_parallel_workers_per_gather: "0"
}

/** The EXISTS's run (`budgetCases` `exists`). */
const existsRun: unknown = [
	{
		Plan: {
			"Node Type": "Result",
			"Startup Cost": 34.65,
			"Total Cost": 34.66,
			"Plan Rows": 1,
			"Plan Width": 1,
			"Actual Rows": 1,
			"Actual Loops": 1,
			"Shared Hit Blocks": 6,
			"Shared Read Blocks": 0,
			...untouched,
			Plans: [
				{
					"Node Type": "Bitmap Heap Scan",
					"Parent Relationship": "InitPlan",
					"Subplan Name": "InitPlan exists_1",
					"Relation Name": "rs",
					Schema: "public",
					Alias: "rs",
					"Startup Cost": 34.43,
					"Total Cost": 677.14,
					"Plan Rows": 2857,
					"Plan Width": 0,
					"Actual Rows": 1,
					"Actual Loops": 1,
					"Recheck Cond": "(rs.b = 3)",
					"Rows Removed by Index Recheck": 0,
					"Exact Heap Blocks": 1,
					"Lossy Heap Blocks": 0,
					"Shared Hit Blocks": 6,
					"Shared Read Blocks": 0,
					...untouched,
					Plans: [
						{
							"Node Type": "Bitmap Index Scan",
							"Parent Relationship": "Outer",
							"Index Name": "rs_b",
							"Startup Cost": 0,
							"Total Cost": 33.72,
							"Plan Rows": 2857,
							"Plan Width": 0,
							"Actual Rows": 2857,
							"Actual Loops": 1,
							"Index Cond": "(rs.b = 3)",
							"Index Searches": 1,
							"Shared Hit Blocks": 4,
							"Shared Read Blocks": 0,
							...untouched
						}
					]
				}
			]
		},
		Settings: bitmapsAlone,
		Planning: { "Shared Hit Blocks": 0, "Shared Read Blocks": 0, ...untouched },
		"Planning Time": 0.015,
		Triggers: [],
		"Execution Time": 0.106
	}
]

/** The semi join's run (`budgetCases` `semi`). */
const semiRun: unknown = [
	{
		Plan: {
			"Node Type": "Nested Loop",
			"Join Type": "Semi",
			"Startup Cost": 32.43,
			"Total Cost": 131.01,
			"Plan Rows": 4,
			"Plan Width": 4,
			"Actual Rows": 4,
			"Actual Loops": 1,
			"Shared Hit Blocks": 25,
			"Shared Read Blocks": 0,
			...untouched,
			Plans: [
				{
					"Node Type": "Values Scan",
					"Parent Relationship": "Outer",
					Alias: "*VALUES*",
					"Startup Cost": 0,
					"Total Cost": 0.05,
					"Plan Rows": 4,
					"Plan Width": 4,
					"Actual Rows": 4,
					"Actual Loops": 1,
					"Shared Hit Blocks": 0,
					"Shared Read Blocks": 0,
					...untouched
				},
				{
					"Node Type": "Bitmap Heap Scan",
					"Parent Relationship": "Inner",
					"Relation Name": "rs",
					Schema: "public",
					Alias: "rs",
					"Startup Cost": 32.43,
					"Total Cost": 447.95,
					"Plan Rows": 2857,
					"Plan Width": 4,
					"Actual Rows": 1,
					"Actual Loops": 4,
					"Recheck Cond": '(rs.b = "*VALUES*".column1)',
					"Rows Removed by Index Recheck": 0,
					"Exact Heap Blocks": 4,
					"Lossy Heap Blocks": 0,
					"Shared Hit Blocks": 25,
					"Shared Read Blocks": 0,
					...untouched,
					Plans: [
						{
							"Node Type": "Bitmap Index Scan",
							"Parent Relationship": "Outer",
							"Index Name": "rs_b",
							"Startup Cost": 0,
							"Total Cost": 31.71,
							"Plan Rows": 2857,
							"Plan Width": 0,
							"Actual Rows": 2857.25,
							"Actual Loops": 4,
							"Index Cond": '(rs.b = "*VALUES*".column1)',
							"Index Searches": 4,
							"Shared Hit Blocks": 17,
							"Shared Read Blocks": 0,
							...untouched
						}
					]
				}
			]
		},
		Settings: bitmapsAlone,
		Planning: { "Shared Hit Blocks": 35, "Shared Read Blocks": 0, ...untouched },
		"Planning Time": 0.08,
		Triggers: [],
		"Execution Time": 0.321
	}
]

/** The whole read's run (`budgetCases` `whole`). */
const wholeRun: unknown = [
	{
		Plan: {
			"Node Type": "Aggregate",
			Strategy: "Plain",
			"Startup Cost": 1134.29,
			"Total Cost": 1134.3,
			"Plan Rows": 1,
			"Plan Width": 8,
			"Actual Rows": 1,
			"Actual Loops": 1,
			"Shared Hit Blocks": 625,
			"Shared Read Blocks": 0,
			...untouched,
			Plans: [
				{
					"Node Type": "Bitmap Heap Scan",
					"Parent Relationship": "Outer",
					"Relation Name": "rs",
					Schema: "public",
					Alias: "rs",
					"Startup Cost": 227.29,
					"Total Cost": 1084.29,
					"Plan Rows": 20000,
					"Plan Width": 0,
					"Actual Rows": 20000,
					"Actual Loops": 1,
					"Recheck Cond": "(rs.b >= 0)",
					"Rows Removed by Index Recheck": 0,
					"Exact Heap Blocks": 607,
					"Lossy Heap Blocks": 0,
					"Shared Hit Blocks": 625,
					"Shared Read Blocks": 0,
					...untouched,
					Plans: [
						{
							"Node Type": "Bitmap Index Scan",
							"Parent Relationship": "Outer",
							"Index Name": "rs_b",
							"Startup Cost": 0,
							"Total Cost": 222.29,
							"Plan Rows": 20000,
							"Plan Width": 0,
							"Actual Rows": 20000,
							"Actual Loops": 1,
							"Index Cond": "(rs.b >= 0)",
							"Index Searches": 1,
							"Shared Hit Blocks": 18,
							"Shared Read Blocks": 0,
							...untouched
						}
					]
				}
			]
		},
		Settings: bitmapsAlone,
		Planning: { "Shared Hit Blocks": 0, "Shared Read Blocks": 0, ...untouched },
		"Planning Time": 0.011,
		Triggers: [],
		"Execution Time": 1.479
	}
]

/** The EXISTS's run over rs evicted (`budgetCases` `evicted`). */
const evictedRun: unknown = [
	{
		Plan: {
			"Node Type": "Result",
			"Startup Cost": 34.65,
			"Total Cost": 34.66,
			"Plan Rows": 1,
			"Plan Width": 1,
			"Actual Rows": 1,
			"Actual Loops": 1,
			"Shared Hit Blocks": 4,
			"Shared Read Blocks": 3,
			...untouched,
			Plans: [
				{
					"Node Type": "Bitmap Heap Scan",
					"Parent Relationship": "InitPlan",
					"Subplan Name": "InitPlan exists_1",
					"Relation Name": "rs",
					Schema: "public",
					Alias: "rs",
					"Startup Cost": 34.43,
					"Total Cost": 677.14,
					"Plan Rows": 2857,
					"Plan Width": 0,
					"Actual Rows": 1,
					"Actual Loops": 1,
					"Recheck Cond": "(rs.b = 3)",
					"Rows Removed by Index Recheck": 0,
					"Exact Heap Blocks": 1,
					"Lossy Heap Blocks": 0,
					"Shared Hit Blocks": 4,
					"Shared Read Blocks": 3,
					...untouched,
					Plans: [
						{
							"Node Type": "Bitmap Index Scan",
							"Parent Relationship": "Outer",
							"Index Name": "rs_b",
							"Startup Cost": 0,
							"Total Cost": 33.72,
							"Plan Rows": 2857,
							"Plan Width": 0,
							"Actual Rows": 2857,
							"Actual Loops": 1,
							"Index Cond": "(rs.b = 3)",
							"Index Searches": 1,
							"Shared Hit Blocks": 4,
							"Shared Read Blocks": 0,
							...untouched
						}
					]
				}
			]
		},
		Settings: bitmapsAlone,
		Planning: { "Shared Hit Blocks": 61, "Shared Read Blocks": 0, ...untouched },
		"Planning Time": 0.185,
		Triggers: [],
		"Execution Time": 0.291
	}
]

/** Each case's run and the label its problems are named after. */
/** The counters a run of sk printed 0 of: every one but its shared hits. */
const hitsAlone: { readonly [counter: string]: number } = { ...untouched, "Shared Read Blocks": 0 }

/** The settings each run of sk printed: every path but an index scan's disabled, no worker. */
const indexAlone: { readonly [setting: string]: string } = {
	enable_seqscan: "off",
	enable_bitmapscan: "off",
	max_parallel_workers_per_gather: "0"
}

/**
 * A run of a read of sk (a, b, c), 100000 rows of 50 values of a and 997 of b, by an array of b alone through sk_ab, its
 * B-tree on (a, b), of height 2: a skip scan, which PostgreSQL 19.0 descends once for each value of a the index holds
 * (EXPLAIN (ANALYZE, BUFFERS, VERBOSE, TIMING OFF, SETTINGS, FORMAT JSON) on lane R2-JUDGE's scratch cluster, every
 * path but an index scan's disabled, its pages in shared buffers).
 */
const skippedRun: unknown = [
	{
		Plan: {
			"Node Type": "Index Scan",
			"Scan Direction": "Forward",
			"Index Name": "sk_ab",
			"Relation Name": "sk",
			Schema: "public",
			Alias: "sk",
			"Startup Cost": 0.29,
			"Total Cost": 991.44,
			"Plan Rows": 200,
			"Plan Width": 4,
			"Actual Rows": 202,
			"Actual Loops": 1,
			"Index Cond": "(sk.b = ANY ('{3,5}'::integer[]))",
			"Rows Removed by Index Recheck": 0,
			"Index Searches": 51,
			"Shared Hit Blocks": 304,
			...hitsAlone
		},
		Settings: indexAlone,
		Planning: { "Shared Hit Blocks": 3, ...hitsAlone },
		"Planning Time": 0.033,
		Triggers: [],
		"Execution Time": 0.167
	}
]

/** The same read by arrays of a and b, a prefix of sk_ab's key columns: a descent an element of a's array. */
const probedRun: unknown = [
	{
		Plan: {
			"Node Type": "Index Scan",
			"Scan Direction": "Forward",
			"Index Name": "sk_ab",
			"Relation Name": "sk",
			Schema: "public",
			Alias: "sk",
			"Startup Cost": 0.29,
			"Total Cost": 73.99,
			"Plan Rows": 12,
			"Plan Width": 4,
			"Actual Rows": 15,
			"Actual Loops": 1,
			"Index Cond":
				"((sk.a = ANY ('{3,5}'::integer[])) AND (sk.b = ANY ('{3,53,103}'::integer[])))",
			"Rows Removed by Index Recheck": 0,
			"Index Searches": 4,
			"Shared Hit Blocks": 23,
			...hitsAlone
		},
		Settings: indexAlone,
		Planning: { "Shared Hit Blocks": 3, ...hitsAlone },
		"Planning Time": 0.027,
		Triggers: [],
		"Execution Time": 0.04
	}
]

const runs: { readonly [C in BudgetCase]: readonly [string, unknown] } = {
	exists: ["the EXISTS", existsRun],
	semi: ["the semi join", semiRun],
	whole: ["the whole read", wholeRun],
	evicted: ["the EXISTS, rs evicted", evictedRun],
	skipped: ["the read of b", skippedRun],
	probed: ["the read of a and b", probedRun]
}

/** The access method of each index the runs scan: rs_b, their one, a B-tree as the database the runs came from built it. */
const runMethods: IndexMethods = new Map([
	["rs_b", "btree"],
	["sk_ab", "btree"]
])

/**
 * The problems the budget finds with a case's run: rs_b, of height 2 on b, and sk_ab, of height 2 on (a, b), its
 * indexes, and no table read whole.
 */
export const budgetProblemsOf = (c: BudgetCase): ReadonlyArray<string> => {
	const [label, run] = runs[c]
	return budgetOver(
		label,
		Result.getOrThrow(parsePlan(run, runMethods)).plan,
		new Map([
			["rs_b", { height: 2, keys: [Option.some("b")] }],
			["sk_ab", { height: 2, keys: [Option.some("a"), Option.some("b")] }]
		]),
		new Map(),
		new Set()
	)
}
