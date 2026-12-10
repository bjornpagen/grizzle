/**
 * The plan laws read PostgreSQL's plans as PostgreSQL 19 prints them (test/support/advice.ts): its generated advice and
 * its feedback on the supplied, each scan's index condition, filter and join conditions by column, and every node it
 * disabled, so a law finds exactly the failures each measured mutant of a carried plan makes, and none in a plan that
 * holds.
 *
 * - **Property:** over a box of plans PostgreSQL 19.0 made for grizzle's statement shapes under their scope's advice
 *   (advice.fixtures.ts), Laws 1 to 3 find, for each, the problems the specification states: none for a probe under its
 *   whole advice, nor with its key's equality by an extension's operator, nor for a scope of two statements, a
 *   FROM-less EXISTS over a probe or a write target read by the tuple id a probe found; for the probe's index item
 *   dropped, the tie's index (Laws 1 and 2); none for a sibling index named, f2, which it does not store, a residual
 *   filter Law 2 admits (INDEXES' rule: the budget holds the rows it reads); for the probe printed as a plain join, doc
 *   in a join's condition (Law 2), the Join Filter's equality told even where its plan claims the read bound without
 *   doc; for a correlated EXISTS PostgreSQL flattens, a join grizzle never named (Laws 1 and 2); for an alias two
 *   statements share, its items conflicting and matched twice (Laws 1 and 3); for an index advised for a read no index
 *   condition serves, its seq scan disabled (Law 1); none for a whole view read at two levels, its body's one alias at
 *   each, each read judged by its own scan's range table entry (Laws 2 and 3); none for a world view's UNION read past
 *   an arm PostgreSQL proved empty, each scan judged by the target PostgreSQL's generated advice names it by, where
 *   pg_overexplain prints its entry a subplan behind (Law 2); none for a read of a system catalog, which grizzle
 *   carries nothing for; for a flight whose advice reached no transaction, a plan under no advice (Law 1); none for the
 *   probe beside an equality of two of its row's own columns, which no index condition holds, and for it re-checking a
 *   binding in its filter, the column in its filter (Law 2); for doc and node joined as a set join by a hash, node on
 *   its inner side, in a keyed scope, the binding lost to it (Law 2), and none for the same plan in a whole scope, a
 *   data step's, joined by a hash by design, nor in a keyed scope whose plan derives node whole in an item it hashes,
 *   as an attachment's child no key prefix binds, but the binding lost where it derives doc and node in one item, their
 *   join inside it (Law 2); none for a keyed scope whose plan hashes an item it derives whole above the join of its
 *   parents, the Hash Cond naming a column a parent's read binds in its index condition, the item's pairing with its
 *   parents by design, but the parent's binding lost where its parents' own join beneath the hash pairs them in a Join
 *   Filter (Law 2); none for a key lookup of node at its whole key driving a nested loop whose Join Filter re-checks
 *   its one row against an unnest's, but the binding lost where its plan claims no key lookup (Law 2); for the set join
 *   whose doc read is an InitPlan of its Hash Join, printed before its outer side, the binding lost to its hash, each
 *   side read by its Parent Relationship (Law 2); and for a range join printed as a nested loop, its Join Filter
 *   `e.period <@ r.period`, a binding lost to a plain join (Law 2). And over a box of runs PostgreSQL 19.0 measured of a
 *   bitmap read, its pages in shared buffers, the budget finds none for an EXISTS
 *   stopped at its first row, a semi join's four loops each stopped at its match, each reading the block its read
 *   stream pins ahead past the Heap Blocks it prints, and a whole read, which reads none past them; and for the EXISTS
 *   over its relation evicted, whose stream reads farther ahead once a read waits, the pages past its bound; and over runs of an index scan of
 *   sk_ab on (a, b), none for a probe by arrays of a and b, a descent an element of a's, and for a read by an array of
 *   b alone, a skip scan descending once for each value of a, its descents past one an evaluation.
 * - **Oracle:** the specification: each plan's problems, stated, from the measurements of e1 to e3, lanes LAWS and
 *   LAWS2, and lane G-SERVE's of the bitmap read's runs on PostgreSQL 19.
 * - **Box, exhausted:** the twenty-nine cases, the plain join's plan under two claims, the set join's under four
 *   scopes, the hashed item's statement under two join orders of its parents, the key lookup's under two claims; and
 *   the six runs.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type AdviceCase,
	adviceBox,
	adviceCases,
	type BudgetCase,
	budgetBox,
	budgetCases,
	budgetProblemsOf,
	problemsOf
} from "#test/unit/support/advice.fixtures.ts"

/** The problems the laws find with each case, by the specification. */
const expected: { readonly [C in AdviceCase]: ReadonlyArray<string> } = {
	probe: [],
	dropped: [
		"the flight, the probe: PostgreSQL planned INDEX_SCAN(n@s public.node_doc_f1), which grizzle does not carry",
		"the flight: n@s.f2 is bound, read outside its index condition and in its filter of its Index Scan of n using node_doc_f1"
	],
	sibling: [],
	plain: [
		"the flight: its Nested Loop filters d.doc = n.doc after joining, a binding of a stored read no index condition holds",
		"the flight: n.doc is bound, read outside its index condition and in a join's condition of its Index Scan of n using node_pkey"
	],
	unclaimed: [
		"the flight: its Nested Loop filters d.doc = n.doc after joining, a binding of a stored read no index condition holds"
	],
	flattened: [
		"the flight, the EXISTS: PostgreSQL planned JOIN_ORDER(d n) at a level grizzle did not name",
		"the flight, the EXISTS: PostgreSQL planned NESTED_LOOP_PLAIN(n) at a level grizzle did not name",
		"the flight, the EXISTS: PostgreSQL planned INDEX_SCAN(n public.node_doc_f1) at a level grizzle did not name",
		"the flight: its Nested Loop filters d.doc = n.doc after joining, a binding of a stored read no index condition holds",
		"the flight: the read n@exists_1 is scanned 0 times",
		"the flight: INDEX_SCAN(n@exists_1 public.node_pkey) is matched in 0 of its statements",
		"the flight: NO_GATHER(n@exists_1) is matched in 0 of its statements"
	],
	qualified: [],
	reused: [
		"the flight, the doc read: INDEX_SCAN(r1 public.doc_pkey) matched, conflicting, failed",
		"the flight, the doc read: INDEX_SCAN(r1 public.node_pkey) matched, conflicting, failed",
		"the flight, the doc read: PostgreSQL planned SEQ_SCAN(r1), which grizzle does not carry",
		"the flight, the doc read: grizzle carries INDEX_SCAN(r1 public.doc_pkey), which PostgreSQL did not plan",
		"the flight, the doc read: grizzle carries INDEX_SCAN(r1 public.node_pkey), which PostgreSQL did not plan",
		"the flight, the node read: INDEX_SCAN(r1 public.doc_pkey) matched, conflicting, failed",
		"the flight, the node read: INDEX_SCAN(r1 public.node_pkey) matched, conflicting, failed",
		"the flight, the node read: PostgreSQL planned INDEX_SCAN(r1 public.node_doc_f1), which grizzle does not carry",
		"the flight, the node read: grizzle carries INDEX_SCAN(r1 public.doc_pkey), which PostgreSQL did not plan",
		"the flight, the node read: grizzle carries INDEX_SCAN(r1 public.node_pkey), which PostgreSQL did not plan",
		"the flight: the read r1 is scanned 2 times",
		"the flight: 2 items are r1",
		"the flight: INDEX_SCAN(r1 public.doc_pkey) is matched in 2 of its statements (the doc read, the node read)",
		"the flight: NO_GATHER(r1) is matched in 2 of its statements (the doc read, the node read)",
		"the flight: INDEX_SCAN(r1 public.node_pkey) is matched in 2 of its statements (the doc read, the node read)"
	],
	scope: [],
	result: [],
	tid: [],
	unchosen: [
		"the flight, the delete: grizzle carries NO_GATHER(r7), of a Gather PostgreSQL has no partial path to choose",
		"the flight, the delete: grizzle carries NO_GATHER(r8), of a Gather PostgreSQL has no partial path to choose",
		"the flight, the delete: grizzle carries NO_GATHER(r9), of a Gather PostgreSQL has no partial path to choose",
		"the flight, the delete: grizzle carries NO_GATHER(r10@r8), of a Gather PostgreSQL has no partial path to choose"
	],
	disabled: [
		"the flight, the read by v: INDEX_SCAN(n public.node_doc_f1) matched, failed",
		"the flight, the read by v: PostgreSQL planned SEQ_SCAN(n), which grizzle does not carry",
		"the flight, the read by v: grizzle carries INDEX_SCAN(n public.node_doc_f1), which PostgreSQL did not plan",
		"the flight, the read by v: its Seq Scan of n is disabled"
	],
	views: [],
	dummy: [],
	emptied: [],
	catalog: [],
	related: [],
	rechecked: [
		"the flight: n@s.f2 is bound, read in its filter of its Index Scan of n using node_pkey"
	],
	hashed: [
		"the flight: its Hash Join pairs d.doc = n.doc as a set join, a stored read on its inner side that its outer side binds, which no index condition holds"
	],
	filled: [],
	derived: [],
	within: [
		"the flight: its Hash Join pairs d.doc = n.doc as a set join, a stored read on its inner side that its outer side binds, which no index condition holds"
	],
	parented: [],
	beneath: [
		"the flight: its Nested Loop filters d.doc = n.doc after joining, a binding of a stored read no index condition holds",
		"the flight: n.doc is bound, read outside its index condition and in a join's condition of its Seq Scan of n",
		"the flight: n.f1 is bound, read outside its index condition and in its filter of its Seq Scan of n",
		"the flight: n.f2 is bound, read outside its index condition and in its filter of its Seq Scan of n"
	],
	lookup: [],
	unkeyed: [
		"the flight: its Nested Loop filters n.v = u.x after joining, a binding of a stored read no index condition holds"
	],
	lifted: [
		"the flight: its Hash Join pairs d.doc = n.doc as a set join, a stored read on its inner side that its outer side binds, which no index condition holds"
	],
	ranged: [
		"the flight: its Nested Loop filters e.period <@ r.period after joining, a binding of a stored read no index condition holds"
	],
	unadvised: [
		"the flight: its vehicle holds no INDEX_SCAN(r1 public.doc_pkey)",
		"the flight: its vehicle holds no NO_GATHER(r1)",
		"the flight, the doc read: planned under no advice",
		"the flight, the doc read: PostgreSQL planned SEQ_SCAN(r1), which grizzle does not carry",
		"the flight, the doc read: PostgreSQL planned NO_GATHER(r1), which grizzle does not carry",
		"the flight: r1.doc is bound, read outside its index condition and in its filter of its Seq Scan of r1",
		"the flight: INDEX_SCAN(r1 public.doc_pkey) is matched in 0 of its statements",
		"the flight: NO_GATHER(r1) is matched in 0 of its statements"
	]
}

/** Each plan's problems are the ones the specification states. */
export const theLawsFindExactlyTheFailuresOfEachMeasuredPlan = property.exhaust(finite(adviceBox), {
	needs: {},
	situations: adviceCases satisfies ReadonlyArray<Reached<AdviceCase>>,
	check: (_, k: Case<AdviceCase>) => (c) =>
		Effect.sync(() => {
			assert.deepEqual(problemsOf(c), expected[c], `the laws over ${c}`)
			k.note(c)
		}),
	oracle: {
		kind: "specification",
		name: "each measured plan's problems under Laws 1 to 3, stated"
	},
	box: "the plans PostgreSQL 19.0 made for a probe, its mutants, a scope of two statements, a FROM-less EXISTS, a tuple-id target, a disabled scan, a whole view read at two levels, and at a level and beneath one proven empty, a world view's UNION read past an arm PostgreSQL proved empty, a catalog read, a flight under no advice, the probe beside an equality of its row's own columns, alone and with its binding re-checked, and a set join by a hash in a keyed scope, in a whole one, in a keyed one that derives its inner read whole and in one that derives both its sides in one item, an item derived whole hashed above the join of its parents and that join beneath it a nested loop, and a key lookup's nested loop re-checking its one row in a Join Filter, claimed a key lookup and claimed none, the set join under an InitPlan of its Hash Join, and a range join by a nested loop's Join Filter",
	kept: [],
	kills: [
		{
			file: "test/support/advice.ts",
			original: "targets.has(Option.match(r.plan, { onNone: () => r.alias, onSome: (p) =>",
			replacement:
				'targets.has(Option.match(r.plan, { onNone: () => r.alias, onSome: (p) => Option.getOrUndefined(Arr.findFirst([...targets], Str.startsWith(r.alias + "@"))) ??',
			why: "An atom's relation counted grizzle's where its alias names an item at any level: beneath an empty level PostgreSQL names \"BOOL\"@r4, a whole view's alias grizzle reads at r1 alone, and Law 1 calls its NO_GATHER one grizzle does not carry (serving's c7-shobj)."
		},
		{
			file: "test/support/advice.ts",
			original: "\t\treturn at(n.filter) > at(n.unindexed)\n",
			replacement: "\t\treturn false\n",
			why: "A bound column read in a scan's filter passes Law 2 whatever reads it there: the probe re-checking f2's binding in its filter beside an equality of the row's own columns passes."
		},
		{
			file: "test/support/advice.ts",
			original: "return left ? !right : right",
			replacement: "return left ? true : right",
			why: "An equality of two of a row's own columns is read as a conjunct an index could hold: the probe beside `bool = jsonb_insert`, bound at bool alone, is read as reading its bound column again in its filter (Law 2)."
		},
		{
			file: "test/support/advice.ts",
			original: '(x.feedback.match === "matched" && x.feedback.flags.length === 0)',
			replacement: 'x.feedback.match === "matched"',
			why: "An atom PostgreSQL matched but flagged is taken as applied: an alias two statements share, whose items are conflicting and failed, passes Law 1 (e3 P7, G10)."
		},
		{
			file: "test/support/advice.ts",
			original: "targets.has(Option.match(r.plan, { onNone: () => r.alias, onSome: (p) =>",
			replacement:
				"targets.has(r.alias) || targets.has(Option.match(r.plan, { onNone: () => r.alias, onSome: (p) =>",
			why: "A target at a level PostgreSQL named is read as grizzle's: the NO_GATHER of a probe at its sublink's level, which no carried advice can name, fails Law 1 for a sound EXISTS over a probe."
		},
		{
			file: "test/support/advice.ts",
			original: 'indexCond: columnsAt(o, ["Index Cond", "TID Cond"]),',
			replacement: 'indexCond: columnsAt(o, ["Index Cond"]),',
			why: "A TID scan's condition is no index condition: a write target read by the tuple id its probe found reads its ctid unbound."
		},
		{
			file: "test/support/advice.ts",
			original: "\t\treturn matchedIn.length === 1",
			replacement: "\t\treturn matchedIn.length >= 1",
			why: "An atom matched in two statements of its scope passes Law 3: an alias two statements share goes unseen there."
		},
		{
			file: "test/support/advice.ts",
			original: "\t\treturn matchedIn.length === 1\n",
			replacement: "\t\treturn matchedIn.length <= 1\n",
			why: "An atom of a scope's advice matched in none of its statements passes Law 3, as a scope of the statements one call sent let it: a flattened EXISTS's carried INDEX_SCAN(n@exists_1 public.node_pkey), which no statement meets, goes unseen, as the carrier read's NO_GATHER(r33@r29) did."
		},
		{
			file: "test/support/advice.ts",
			original: '\t\t\tif (scope.reading === "whole") {\n',
			replacement: "\t\t\tif (false) {\n",
			why: "A whole scope's set joins held to a keyed binding's: a data step's join by a hash, its binding's by design, O(n + m), is refused as a binding lost to a set join (check-cost's data steps, X40)."
		},
		{
			file: "test/support/advice.ts",
			original:
				"(bound.has(a.alias) && before.has(b.alias)) || (bound.has(b.alias) && before.has(a.alias))",
			replacement: "false",
			why: "A hash join that hashes a stored read on its inner side by a column its outer side binds is read as no lost binding: a keyed read bound as a set join, the whole table hashed for each statement, passes Law 2."
		},
		{
			file: "test/support/advice.ts",
			original: "(m) => m.stored && !Option.exists(m.target, (t) => designed.has(t))",
			replacement: "(m) => m.stored",
			why: "A stored read the join hashes in an item its plan derives whole is held to a probe's binding: node, derived whole in an item of its own and hashed, as an attachment's child no key prefix binds, is refused as a binding lost to a set join (lane S-ATTACH's probe at main 4995fc8f)."
		},
		{
			file: "test/support/advice.ts",
			original:
				"\t\t\t\tArr.some(d, (t) => inside.has(t)) && !Arr.some(d, (t) => outside.has(t))\n",
			replacement: "\t\t\t\tArr.some(d, (t) => inside.has(t))\n",
			why: "Every item a plan derives whole that a join's inner side reads is read as one it hashes from outside it: doc and node, derived in one item and joined by a hash inside it, a probe's binding lost to a set join, pass Law 2."
		},
		{
			file: "test/support/advice.ts",
			original:
				"\t\t\t\tArr.some(d, (t) => inside.has(t)) && !Arr.some(d, (t) => outside.has(t))\n",
			replacement: "\t\t\t\t!Arr.some(d, (t) => outside.has(t))\n",
			why: "Every join whose outer side reads nothing of an item derived whole is read as that item's hash, its inner side reading the item or not: the parents' nested loop beneath the item's hash, its Join Filter pairing d.doc = n.doc, is read as the item's pairing by design, and n.doc, bound and read in that condition, is no binding lost there (`beneath`)."
		},
		{
			file: "test/support/advice.ts",
			original: "? [...d, ...outside]",
			replacement: "? d",
			why: "A column a parent's read binds is a binding lost wherever the hash pairing the item with its parents names it: n.doc, bound in n's index condition at d's doc and named by the Hash Cond that pairs w's DISTINCT with n, fails Law 2, as rebound-keys' SESSION.child did at every case since main 5ab43329 (`parented`)."
		},
		{
			file: "test/support/advice.ts",
			original: "storedAliases.has(a.alias) || storedAliases.has(b.alias)",
			replacement: "false",
			why: "An equality a nested loop's Join Filter states between a stored read's column and another's is read as no lost binding: a keyed read printed as a plain join, its binding claimed nowhere, passes Law 2 (e3 P1)."
		},
		{
			file: "test/support/advice.ts",
			original:
				"n.stored && !Option.exists(n.target, (t) => keyed.has(t)) ? Option.toArray(n.alias) : []",
			replacement: "n.stored ? Option.toArray(n.alias) : []",
			why: "A key lookup's read is held to a probe's binding of its other columns: node read at its whole key, its one row re-checked by a nested loop's Join Filter against an unnest's rows, is refused as a binding lost to a plain join, where a probe of it would descend for each row."
		},
		{
			file: "test/support/advice.ts",
			original: "(r.keyed ? [r.target] : [])",
			replacement: "[r.target]",
			why: "Every read is taken as a key lookup's, one row at most: node claimed bound at (doc, f1, f2) by an equality lookup, its rows filtered against an unnest's after joining, passes Law 2."
		},
		{
			file: "test/support/advice.ts",
			original: "const stored = read.stores.includes(column)",
			replacement: "const stored = true",
			why: "Every column a read binds held to its index condition, one its index does not store among them: the sibling's f2, a residual filter on the rows (doc, f1) reach, is refused, where Law 2 admits it and the budget holds the rows (INDEXES' rule)."
		},
		{
			file: "test/support/advice.ts",
			original: "Option.contains(n.target, read.target) &&",
			replacement: "Option.contains(n.alias, read.alias) &&",
			why: "A read's scan found by the alias EXPLAIN displays, not its range table entry's target: a whole view read at two levels, displayed v1 and v1_1, has its second read judged by its first's scan, f2 outside an index condition that holds it."
		},
		{
			file: "test/support/advice.ts",
			original: "\t\t\t\tonly !== undefined && others.length === 0\n",
			replacement: "\t\t\t\tonly !== undefined && others.length === 0 && others.length > 0\n",
			why: "Each scan's target read off pg_overexplain's range table alone: past the arm PostgreSQL proved empty it prints v1n3 at setop_1, a subplan behind pg_plan_advice's v1n3@v1n2, and the reader of Emptied's one read is scanned 0 times (Law 2)."
		},
		{
			file: "test/support/advice.ts",
			original: '\t...repeated(scope.label, "items", scope.targets),',
			replacement:
				'\t...repeated(scope.label, "items", Arr.map(scope.targets, (t) => Str.split(t, "@")[0])),',
			why: "Two items sharing an alias counted as one target: a whole view read at two levels, v1@r4 and v1@r6, its body's one alias at each, fails Law 3."
		},
		{
			file: "test/support/advice.ts",
			original: "\t\t\t(a) => !Arr.some(a.relations, (r) => catalog.has(r.alias))\n",
			replacement: "\t\t\t() => true\n",
			why: "A system catalog's read, its plan item's scan `catalog`, is held to advice grizzle never carries for it: PostgreSQL's own index of pg_class fails Law 1 for a catalog read, which stays cost-chosen."
		},
		{
			file: "test/support/advice.ts",
			original: 'disabled: o["Disabled"] === true,',
			replacement: "disabled: false,",
			why: "A node the planner disabled, a path the advice forbade that nothing could replace, passes Law 1 unread."
		},
		{
			file: "test/support/advice.ts",
			original: 'return [side("Outer"), side("Inner")]',
			replacement:
				"const [outer = [], inner = []] = Arr.map(n.children, (c) => [...lawNodes(c)]); return [outer, inner]",
			why: "A join's sides read by the place EXPLAIN prints them at: the set join whose doc read is an InitPlan of the Hash Join, printed before its outer side, reads the InitPlan as its outer side and doc as its inner, and the binding lost to its hash passes Law 2."
		},
		{
			file: "test/support/advice.ts",
			original: "left.alias === right.alias ? [] : [{ left, operator: top.operator, right }]",
			replacement:
				'left.alias === right.alias || top.operator !== "=" ? [] : [{ left, operator: top.operator, right }]',
			why: "A join's filter read for its equalities alone: the range join, its binding of event by era's period lost to a nested loop's Join Filter `e.period <@ r.period`, passes Law 2."
		}
	]
})

/** The problems the budget finds with each run, by the specification. */
const budgeted: { readonly [C in BudgetCase]: ReadonlyArray<string> } = {
	exists: [],
	semi: [],
	whole: [],
	evicted: [
		"the EXISTS, rs evicted: its Bitmap Heap Scan of rs read 3 pages, past 2 (1 heap blocks and 1 read ahead)"
	],
	skipped: [
		"the read of b: its Index Scan of sk using sk_ab ((sk.b = ANY ('{3,5}'::integer[]))) descended 51 times over 1 evaluations"
	],
	probed: []
}

/**
 * Each run's problems under the budget are the ones the specification states: a bitmap read within the heap blocks it
 * prints and the block its read stream pins ahead an evaluation.
 */
export const theBudgetHoldsEachMeasuredRunToItsPagesAndEachIndexScanToADescentAnEvaluationButAPrefixProbesArrays =
	property.exhaust(finite(budgetBox), {
		needs: {},
		situations: budgetCases satisfies ReadonlyArray<Reached<BudgetCase>>,
		check: (_, k: Case<BudgetCase>) => (c) =>
			Effect.sync(() => {
				assert.deepEqual(budgetProblemsOf(c), budgeted[c], `the budget over ${c}`)
				k.note(c)
			}),
		oracle: {
			kind: "specification",
			name: "each measured run's pages within its heap blocks and a block an evaluation, and its descents one an evaluation but a prefix probe's of arrays, stated"
		},
		box: "the runs PostgreSQL 19.0 measured of a bitmap read: an EXISTS, a semi join of four loops, a whole read, and the EXISTS over its relation evicted; and of an index scan of (a, b): a probe by arrays of a and b, and a skip scan by an array of b alone",
		kept: [],
		kills: [
			{
				file: "test/support/advice.ts",
				original: "\t\t\t\t\texact + lossy + readAhead(facts.node),\n",
				replacement: "\t\t\t\t\texact + lossy,\n",
				why: "A Bitmap Heap Scan held to the Heap Blocks it prints alone: the EXISTS, which reads the block its read stream pins ahead of its first row, is refused as reading 2 pages past 1."
			},
			{
				file: "test/support/advice.ts",
				original: "const readAhead = (n: PlanNode): number => n.actualLoops\n",
				replacement: "const readAhead = (_: PlanNode): number => 1\n",
				why: "One block read ahead a scan, not an evaluation: the semi join, each of its four loops pinning a block ahead of its match, is refused as reading 8 pages past 5."
			},
			{
				file: "test/support/advice.ts",
				original: "const readAhead = (n: PlanNode): number => n.actualLoops\n",
				replacement: "const readAhead = (n: PlanNode): number => 2 * n.actualLoops\n",
				why: "Two blocks read ahead an evaluation: the EXISTS over its relation evicted, its stream reading farther ahead once a read waited, passes, a run the budget holds no allowance for."
			},
			{
				file: "test/support/advice.ts",
				original: "Option.exists(n.indexCond, (c) => bindsPrefix(c, keys))",
				replacement: 'Option.exists(n.indexCond, Str.includes("= ANY ("))',
				why: "Any index condition of an array exempt from the descent bound: the read of b alone through sk_ab on (a, b), a skip scan descending once for each of a's 50 values, passes."
			},
			{
				file: "test/support/advice.ts",
				original: "onSome: (last) => Arr.every(keys.slice(0, last + 1), bound)",
				replacement: "onSome: () => true",
				why: "An array's probe exempt from the descent bound whatever key columns before it its condition leaves unbound: the skip scan of sk_ab by b alone passes."
			}
		]
	})
