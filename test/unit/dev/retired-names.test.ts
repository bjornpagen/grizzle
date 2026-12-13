/**
 * No file of the tree spells a retired grizzle term (retired-names.table.ts): each concept has one name per layer, the
 * semantic layer's or PostgreSQL's, and the term it replaced stands nowhere, in code, tests, comments, scripts or
 * configuration. The word list is generated from the table's `retired` cells (retired-names.fixtures.ts), so the table
 * and the law cannot drift. An ordinary English use of a retired word stands only by an allowance that names its file,
 * its phrase and why, and an allowance that no longer admits a use fails, as does a verb the table no longer retires.
 *
 * Oracle: the specification, the name table of retired-names.table.ts, read over the checkout's files.
 */
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { allowanceKeys, treeFiles, verbs } from "#test/unit/dev/retired-names.dictionary.ts"
import {
	retiredUsesOf,
	staleAllowanceOf,
	tableRetires,
	treeFilesItems
} from "#test/unit/dev/retired-names.fixtures.ts"

/**
 * The CPU the scan of the whole tree may spend, its one evaluation: every file read, split into words and looked up
 * once against the table's index. The bound from first principles is one pass over the tree's words with a hash lookup
 * each, milliseconds; a scan that checks each term at every position again (19 s on 245 files, retired-names before
 * its index) fails it.
 *
 * @limitKind measured
 * @owner the retired-names law (test/unit/dev/retired-names.test.ts)
 * @unit milliseconds of CPU, the runner's case deadline over one batched evaluation
 * @scope the one evaluation of noFileSpellsARetiredTerm, every file of the tree in one batch
 * @evidence 202 ms of user CPU for the whole tree's scan, 245 files, read by process.cpuUsage around retiredUsesOf
 *   over treeFilesItems in one Node process, where the scan before its index took 19,228 ms over the same tree for the
 *   same hits, line for line (lane NEXT-CUT, its workspace at next 9a17e91c and its change)
 * @observed 2026-12-13
 * @environment metis-box, 64 arm64 CPUs, Node 26.15
 * @decision about ten times the measure, the cache contention a loaded machine adds to user CPU (the testing
 *   library's cpu.ts: 3.6 times) with the tree's growth beside it, far below the quadratic scan's seconds
 * @revalidate the tree's words grow past twice today's, or the scan's index changes
 */
const scanBudgetMillis = 2_000

/**
 * No file of the tree spells a retired term outside the allowances. Every file is checked in one batch, each a case,
 * so a failure names its file and, beside it, every hit of the whole tree, which a run reports at once.
 */
export const noFileSpellsARetiredTerm = property.exhaustBatched(treeFiles, {
	box: "every file of the tree the law reads: the packages, the tests, the scripts, the compiler and the root's README, AGENTS.md and configurations",
	needs: { checkout: Checkout.dir },
	situations: [],
	batchSize: treeFilesItems.length,
	caseDeadline: scanBudgetMillis,
	checkAll:
		({ checkout }) =>
		(files) =>
			Effect.gen(function* () {
				const tree = yield* checkout
				const uses = yield* Effect.forEach(files, ([file]) => retiredUsesOf(tree, file))
				const every = Arr.flatten(uses)
				const report = `the batch's every retired term, ${every.length} in all (the batch is the whole tree):\n${Arr.join(every, "\n")}`
				return Arr.map(uses, (own) =>
					Effect.sync(() => {
						assert.deepEqual(own, [], report)
					})
				)
			}),
	oracle: {
		kind: "specification",
		name: "the name table's retired terms, read over the checkout's files"
	},
	show: (file) => file,
	kept: [],
	kills: [
		{
			file: "packages/text/src/codepoints.ts",
			original: "/** Whether the set holds the code point: a binary search over its intervals. */",
			replacement:
				"/** Whether the set holds the code point, its witness: a binary search over its intervals. */",
			why: "A comment names a violating row by the retired word witness, where the semantic layer says counterexample."
		}
	]
})

/** Every allowance admits a use its file still holds: a phrase of a retired term, which its file spells. */
export const everyAllowanceAdmitsAUseItsFileStillHolds = property.exhaust(allowanceKeys, {
	box: "every allowance of an ordinary use of a retired word, by its file and phrase",
	needs: { checkout: Checkout.dir },
	situations: [],
	check: (resources) => (key) =>
		Effect.gen(function* () {
			const checkout = yield* resources.checkout
			const stale = yield* staleAllowanceOf(checkout, key)
			assert.deepEqual(stale, [])
		}),
	oracle: {
		kind: "specification",
		name: "each allowance's phrase as its file holds it, and the table's retired terms"
	},
	show: (key) => key,
	kept: [],
	kills: [
		{
			file: "tsconfig.json",
			original: '\t\t\t\t\t"promiseRaceInEffect": "error",\n',
			replacement: "",
			why: "The file drops the one use an allowance names, leaving the allowance admitting nothing."
		}
	]
})

/** Every verb kept from the law is one the table retires. */
export const everyOrdinaryVerbIsOneTheTableRetires = property.exhaust(verbs, {
	box: "every retired verb the law cannot read as the concept",
	needs: {},
	situations: [],
	check: () => (verb) =>
		Effect.sync(() => assert.ok(tableRetires(verb), `the table retires no "${verb}"`)),
	oracle: { kind: "specification", name: "the name table's retired terms" },
	show: (verb) => verb,
	kept: [],
	kills: [
		{
			file: "test/unit/dev/retired-names.table.ts",
			original: 'retired: "rule; match; where; find"',
			replacement: 'retired: "rule; where; find"',
			why: "The table stops retiring a verb the law still keeps from it, which would hide nothing and stay listed."
		}
	]
})
