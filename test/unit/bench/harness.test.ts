/**
 * The bench harness's pure parts, each against an oracle:
 *
 * - The harness's caller-side retry retries exactly what grizzle classifies as a TransientFailure, up to its policy:
 *   a model of the documented classification judges generated scripts of attempts.
 * - Every gate of the catalog has exactly one bench file, in its owner's directory: an audit of the real tree.
 * - A node's figure, printed as its average over its loops, is read as the totals that print it: a model of C's printf
 *   rounding judges generated counts.
 * - A node's own pages are its buffers less those of each node run within it, its inputs and each InitPlan its own
 *   expressions read wherever it hangs: the specification, stated of each node of runs PostgreSQL 19.0 measured.
 * - A plan's read work counts each row its scans read, and each a CTE's scans read again past the rows its plan
 *   yielded: the specification, stated of runs PostgreSQL 19.0 measured.
 *
 * Each property states its oracle and requires the situations its oracle tells apart.
 */

import { word } from "@bjornpagen/testing/dictionary"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Number as Num, Record as Rec } from "effect"

import { gateOwner, ownerDirectories } from "#bench/harness/rules.ts"

import { assert, unorderedEqual } from "@bjornpagen/testing/assert"
import { catalogIds } from "#test/unit/bench/harness.dictionary.ts"
import {
	admittedOf,
	countedCases,
	type CountedFeature,
	type CteRunCase,
	cteRunBox,
	cteRunCases,
	gatesNeed,
	initPlanBox,
	type InitPlanCase,
	initPlanCases,
	modelOf,
	ownPagesOf,
	printsAlike,
	ranOf,
	readWorkOf,
	reasonOf,
	rechecksNone,
	retriedCases,
	type RetryFeature,
	tiedToTheEven,
	unnamedIndexFails,
	unprintedOf
} from "#test/unit/bench/harness.fixtures.ts"

/**
 * Outcomes, retries and loads retry exactly what grizzle classifies as a TransientFailure, up to the caller's policy,
 * the last attempt standing.
 *
 * Budget: its suite's count before the conversion (unit/bench/retries: 400 independent cases and 0 steered, Vitest at
 * grizzle 4ca3036a).
 */
export const outcomesRetriesAndLoadsRetryExactlyWhatGrizzleClassifiesAsATransientFailureUpToTheCallersPolicyTheLastAttemptStanding =
	property.explore(retriedCases, {
		needs: {},
		situations: [
			"committed at once",
			"committed after a retry",
			"the policy ran out",
			"a refusal ended it",
			"a deadlock retried",
			"a unique violation not retried",
			"labelled"
		] satisfies ReadonlyArray<Reached<RetryFeature>>,
		check: (_, c: Case<RetryFeature>) => (r) =>
			Effect.map(ranOf(r), (ran) => {
				const model = modelOf(r)
				assert.deepEqual(ran, model)
				if (ran.outcome.kind === "committed") {
					c.note(ran.attempts === 1 ? "committed at once" : "committed after a retry")
				} else if (reasonOf(Arr.getUnsafe(r.steps, ran.attempts - 1)) === undefined) {
					c.note("a refusal ended it")
				} else {
					c.note("the policy ran out")
				}
				for (const [i, step] of Arr.take(r.steps, ran.attempts).entries()) {
					if (step.kind === "refused" && (step.code === "23505" || step.code === "23P01")) {
						c.note("a unique violation not retried")
					}
					if (step.kind === "refused" && step.code === "40P01" && i < ran.attempts - 1) {
						c.note("a deadlock retried")
					}
				}
				if (Arr.some(ran.retries, (d) => d.label !== undefined)) {
					c.note("labelled")
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "a model of grizzle's documented TransientFailure classification over scripted attempts"
		},
		budget: { floor: 100, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/errors/execution.ts",
				original: "\t\t? new TransientFailure({ reason: new Deadlock(), error })\n",
				replacement: "\t\t? undefined\n",
				why: "A deadlock's 40P01 is read as no TransientFailure: the harness ends an operation at its deadlock where the model retries it, and the property fails."
			}
		]
	})

/** The gate catalog gives every catalog gate exactly one bench file, in its owner's directory. */
export const theGateCatalogGivesEveryCatalogGateExactlyOneBenchFileInItsOwnersDirectory =
	property.exhaust(finite(word(catalogIds)), {
		needs: { gatesNeed },
		situations: ["query", "write"] satisfies ReadonlyArray<Reached<"query" | "write">>,
		check:
			({ gatesNeed }, c: Case<"query" | "write">) =>
			(id) =>
				Effect.gen(function* () {
					const { path, discovered, listed } = yield* gatesNeed
					yield* Effect.sync(() => {
						c.note(gateOwner(id))
						const covering = Arr.filter(discovered, (d) => Arr.contains(d.gate.gates, id))
						assert.equal(covering.length, 1, id)
						for (const d of covering) {
							assert.ok(
								Arr.contains(ownerDirectories[gateOwner(id)], path.dirname(d.file)),
								`${d.file} covers ${id}`
							)
							unorderedEqual(
								Rec.keys(d.gate.options(true)),
								Rec.keys(d.gate.options(false)),
								d.file
							)
						}
						assert.deepEqual(
							Arr.filter(
								Arr.flatMap(discovered, (d) => d.gate.gates),
								(gate) => !listed.has(gate)
							),
							[]
						)
					})
				}),
		oracle: {
			kind: "specification",
			name: "one bench file a gate, in its owner's directory, its sizes alike at both scales"
		},
		box: "every gate of the catalog, against the bench files under the owners' directories",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/registry.ts",
				original:
					'export const storedOnly = (t: ScalarType): boolean => capsOf(t).every((c) => c === "storage")',
				replacement:
					'export const storedOnly = (t: ScalarType): boolean => capsOf(t).every((c) => c !== "storage")',
				why: "Operator mutant (comparison) at packages/engine/src/scalar/registry.ts:53 in storedOnly: `===` becomes `!==`; the property fails (lane CATCH, grizzle 0baff5d6)."
			}
		]
	})

/**
 * A node's figure printed as its average over its loops is read as the totals whose average prints it: its own total
 * among them, and no total past one that prints otherwise at either end, a tie printf breaks either way admitted; a
 * count of removed rows it does not print, of a condition it does not hold, as none; the rows a B-tree's recheck
 * removed, which its scan never makes, as none whatever it prints; and a plan whose scan reads an index of no method
 * its database's catalog names, as malformed.
 *
 * Budget: 300 independent cases, each the parse of one printed node; its space is aimed at each of its situations
 * (countedCases), so its steered phase is one case per situation, derived.
 */
export const aNodesFigurePrintedAsItsAverageOverItsLoopsIsReadAsTheTotalsWhoseAveragePrintsIt =
	property.explore(countedCases, {
		needs: {},
		check: (_, k: Case<CountedFeature>) => (c) =>
			Effect.sync(() => {
				const t = admittedOf(c)
				const at = `${c.total} ${c.of} over ${c.loops} loops of a ${c.method} scan, admitted ${t.least} to ${t.most}`
				for (const [count, totals] of unprintedOf(c)) {
					assert.deepEqual(totals, { least: 0, most: 0 }, `${at}: ${count}, unprinted, none`)
				}
				assert.ok(unnamedIndexFails(c), `${at}: read with no method of r_i, malformed`)
				if (rechecksNone(c)) {
					assert.deepEqual(t, { least: 0, most: 0 }, `${at}: a B-tree's recheck, none`)
					k.note("a B-tree's recheck, none whatever it prints")
					return
				}
				assert.ok(
					Num.between(c.total, { minimum: t.least, maximum: t.most }),
					`${at}: its own total among them`
				)
				assert.ok(!printsAlike(c, t.least - 1) && !printsAlike(c, t.most + 1), `${at}: none past`)
				assert.ok(printsAlike(c, t.least) || printsAlike(c, t.least + 1), `${at}: its least`)
				assert.ok(printsAlike(c, t.most) || printsAlike(c, t.most - 1), `${at}: its most`)
				if (c.loops === 0) {
					k.note("never run")
				}
				if (c.loops === 1) {
					k.note("exact at one loop")
				}
				if (c.total > 0 && printsAlike({ ...c, total: 0 }, c.total)) {
					k.note("rounded to nothing")
				}
				if (tiedToTheEven(c)) {
					k.note("a tie broken to the even")
				}
				if (c.loops > 1 && !printsAlike(c, 0)) {
					k.note("rounded over its loops")
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "a model of glibc's printf rounding the double total / loops to the decimals explain.c prints each figure to"
		},
		budget: { floor: 300 },
		kept: [],
		kills: [
			{
				file: "bench/harness/explain.ts",
				original: "\t\tmost: Math.floor(((2 * scaled + 1) * loops) / twice)\n",
				replacement: "\t\tmost: Math.floor((2 * scaled * loops) / twice)\n",
				why: "A figure read as its average times its loops at most: 5 rows over 2300 loops, printed 0.00, are read as none, below their own total."
			},
			{
				file: "bench/harness/explain.ts",
				original: "\t\tleast: Math.max(0, Math.ceil(((2 * scaled - 1) * loops) / twice)),\n",
				replacement: "\t\tleast: Math.max(0, Math.ceil((2 * scaled * loops) / twice)),\n",
				why: "A figure read as its average times its loops at least: a total whose average rounds up to its print, 9 rows over 1000 loops printed 0.01, is read as 10 at least, above its own total."
			},
			{
				file: "bench/harness/explain.ts",
				original: "\t\tleast: Math.max(0, Math.ceil(((2 * scaled - 1) * loops) / twice)),\n",
				replacement: "\t\tleast: Math.ceil(((2 * scaled - 1) * loops) / twice),\n",
				why: "A least past none: a figure printed 0 over hundreds of loops admits a negative total, two and more below any that prints it."
			},
			{
				file: "bench/harness/explain.ts",
				original: '\t\treturned: admittedTotals(num(o, "Actual Rows"), 2, loops),\n',
				replacement: '\t\treturned: admittedTotals(num(o, "Actual Rows"), 0, loops),\n',
				why: "Actual Rows read as printed to no decimals: 0.12 over 8 loops, one row, is read as any total up to 4."
			},
			{
				file: "bench/harness/explain.ts",
				original: "onSome: (printed) => admittedTotals(printed, 0, loops)",
				replacement: "onSome: (printed) => admittedTotals(printed, 2, loops)",
				why: "The rows a condition removed read as printed to two decimals: 5 rows over 3 loops, printed 2, are read as 6 alone."
			},
			{
				file: "bench/harness/explain.ts",
				original: "\t\t\tonNone: () => none,\n",
				replacement: "\t\t\tonNone: () => admittedTotals(0, 0, loops),\n",
				why: "A count a node does not print read as a print of 0: a scan with no filter over 3000 loops is read as having removed up to 1500 rows by it, which a law's bound then grants."
			},
			{
				file: "bench/harness/explain.ts",
				original:
					'removedByIndexRecheck: rechecks(indexMethod) ? removed("Rows Removed by Index Recheck") : none,',
				replacement:
					'removedByIndexRecheck: rechecks(indexMethod) ? removed("Rows Removed by Filter") : none,',
				why: "The rows an index recheck removed read from the filter's count: a recheck that removed rows beside a filter that removed none is read as none."
			},
			{
				file: "bench/harness/explain.ts",
				original:
					'const rechecks = (method: Option.Option<string>): boolean => !Option.contains(method, "btree")',
				replacement: "const rechecks = (method: Option.Option<string>): boolean => true",
				why: "A B-tree read as rechecking: its scan's recheck count printed 0 over 3000 loops is read as up to 1500 rows removed, which a law's bound then grants, though nbtree never marks a row for a recheck."
			},
			{
				file: "bench/harness/explain.ts",
				original:
					'const rechecks = (method: Option.Option<string>): boolean => !Option.contains(method, "btree")',
				replacement: "const rechecks = (method: Option.Option<string>): boolean => false",
				why: "Every index read as never rechecking: a hash or GiST scan whose recheck removed rows is read as having removed none, below its own total."
			},
			{
				file: "bench/harness/explain.ts",
				original: "methods.get(name) ?? fail(`index ",
				replacement: 'methods.get(name) ?? "btree" ?? fail(`index ',
				why: "An index of no method its database names read as a B-tree: a plan read with the methods of another database, or none, is read as one whose every scan rechecks none, where it is malformed."
			},
			{
				file: "bench/harness/explain.ts",
				original: '\t\tremovedByJoinFilter: removed("Rows Removed by Join Filter"),\n',
				replacement: '\t\tremovedByJoinFilter: removed("Rows Removed by Filter"),\n',
				why: "The pairs a join filter removed read from the filter's count: a join filter that removed pairs beside no filter is read as none."
			}
		]
	})

/** The pages each node of each run read itself, by the specification: its buffers less those run within it. */
const ownPagesStated: { readonly [C in InitPlanCase]: ReadonlyArray<readonly [string, number]> } = {
	sorted: [
		["Sort", 0],
		["Index Only Scan of g2", 3],
		["Seq Scan of g1", 128]
	],
	joined: [
		["Nested Loop", 0],
		["Result", 0],
		["Limit", 0],
		["Index Only Scan of g3", 3],
		["Index Only Scan of g1", 3],
		["Index Only Scan of g2", 0]
	]
}

/**
 * A node's own pages are its shared buffers less those of each node run within it: each input it reads rows of, and
 * each InitPlan its own expressions read, wherever the InitPlan hangs, never one hung on it that a node below it runs.
 * One InitPlan two nodes read is counted out of both, the least either read (the inner Index Only Scan of `joined`).
 */
export const aNodesOwnPagesAreItsBuffersLessThoseOfItsInputsAndOfEachInitPlanItsExpressionsReadWhereverItHangs =
	property.exhaust(finite(initPlanBox), {
		needs: {},
		situations: initPlanCases satisfies ReadonlyArray<Reached<InitPlanCase>>,
		check: (_, k: Case<InitPlanCase>) => (c) =>
			Effect.sync(() => {
				assert.deepEqual(ownPagesOf(c), ownPagesStated[c], `the own pages of ${c}`)
				k.note(c)
			}),
		oracle: {
			kind: "specification",
			name: "each measured node's own pages, stated from its buffers and those of the nodes PostgreSQL 19.0 ran within it"
		},
		box: "the runs PostgreSQL 19.0 measured of InitPlans: an EXISTS hung on a Sort that a Seq Scan's filter runs, and a max hung on a Nested Loop that both of its Index Only Scans' conditions read",
		kept: [],
		kills: [
			{
				file: "bench/harness/explain.ts",
				original: "Option.exists(c.subplanName, (name) => n.evaluates.includes(name))",
				replacement: "false",
				why: "An InitPlan's pages counted as the scan's that runs it: `sorted`'s Seq Scan reads 131 pages, its heap's 128 and the EXISTS's 3."
			},
			{
				file: "bench/harness/explain.ts",
				original: '!Option.contains(c.parentRelationship, "InitPlan")',
				replacement: "true",
				why: "An InitPlan counted out of the node it hangs on, whoever runs it: `sorted`'s Sort, whose Seq Scan ran the EXISTS, reads -3 pages, the InitPlan's counted out of it twice."
			},
			{
				file: "bench/harness/explain.ts",
				original: 'Rec.remove(o, "Plans")',
				replacement: "o",
				why: "A node read as running every InitPlan its children's expressions read: `sorted`'s Sort, the EXISTS its Seq Scan's filter reads counted out of it as well, reads -3 pages."
			}
		]
	})

/**
 * Each case's work, stated from the rows its run's scans read: t5's five and t3's three, and those c's CTE Scans read
 * past the five its plan yielded (test/unit/bench/harness.fixtures.ts cteRunCases).
 */
const readWorkStated: { readonly [C in CteRunCase]: number } = {
	hashed: 8,
	unioned: 10,
	looped: 18
}

/**
 * A plan's read work counts each row its scans read once, and each row a CTE's scans read again past the rows its plan
 * yielded, at a later loop or by a second scan; never a row its scans read as the CTE yields it, which the CTE's own
 * scans counted.
 */
export const aPlansReadWorkCountsEachRowItsScansReadAndEachACTEsScansReadAgainPastTheRowsItsPlanYielded =
	property.exhaust(finite(cteRunBox), {
		needs: {},
		situations: cteRunCases satisfies ReadonlyArray<Reached<CteRunCase>>,
		check: (_, k: Case<CteRunCase>) => (c) =>
			Effect.sync(() => {
				assert.equal(readWorkOf(c), readWorkStated[c], `the read work of ${c}`)
				k.note(c)
			}),
		oracle: {
			kind: "specification",
			name: "each measured run's work, stated from the rows its scans read and those its CTE's scans read again"
		},
		box: "the runs PostgreSQL 19.0 measured of a materialized CTE: read once by a Hash Join, by two members of an Append, and at each of a Nested Loop's three outer rows",
		kept: [],
		kills: [
			{
				file: "bench/harness/explain.ts",
				original: "rowsRead(plan) + rowsGenerated(plan) + rowsRescanned(plan)",
				replacement: "rowsRead(plan) + rowsGenerated(plan)",
				why: "The rows a CTE's scans read again uncounted: `looped`'s CTE Scan reads c's five rows at each of three loops, ten of them again, and its work is counted 8."
			},
			{
				file: "bench/harness/explain.ts",
				original: "Math.max(rows - yieldOf(cte), 0)",
				replacement: "rows",
				why: "A CTE's rows counted again as its scans first read them: `hashed`'s one pass of c is counted at t5's Seq Scan and at its CTE Scan, 13."
			},
			{
				file: "bench/harness/explain.ts",
				original: "(read.get(n.cte.value) ?? 0) + scannedRows(n)",
				replacement: "(read.get(n.cte.value) ?? 0) + loopRows(n)",
				why: "A CTE Scan's rows counted at one loop: `looped`'s fifteen rows read as five, none of them again, its work 8."
			}
		]
	})
