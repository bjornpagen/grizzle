/**
 * No file of the tree spells a retired grizzle term (docs/names.md): each concept has one name per layer, the semantic
 * layer's or PostgreSQL's, and the term it replaced stands nowhere, in code, docs, tests, comments, scripts or
 * configuration. The word list is generated from the table's first column (retired-names.fixtures.ts), so the table
 * and the law cannot drift. An ordinary English use of a retired word stands only by an allowance that names its file,
 * its phrase and why, and an allowance that no longer admits a use fails, as does a verb the table no longer retires.
 *
 * Oracle: the specification, docs/names.md's table, read over the checkout's files.
 */
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { allowanceKeys, treeFiles, verbs } from "#test/unit/dev/retired-names.dictionary.ts"
import {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	allowanceKeysItems,
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	allowanceKeysItems,
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	allowanceKeysItems,
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	allowanceKeysItems,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * No file of the tree spells a retired term outside the allowances. Every file is checked in one batch, each a case,
 * so a failure names its file and, beside it, every hit of the whole tree, which a run reports at once.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * No file of the tree spells a retired term outside the allowances. Every file is a case; a failing batch names its
 * file and, beside it, every hit of the whole tree, scanned again then, so a run that stops at its first failing batch
 * still reports every batch's hits (the runner may cut the box into several batches, and the 15 Dec census of 13,977
 * hits stayed hidden behind the first one's 72).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 */
export const noFileSpellsARetiredTerm = property.exhaustBatched(treeFiles, {
	box: "every file of the tree the law reads: the packages, the tests, the docs, the scripts, the compiler and the root's documents and configurations",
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				const every = Arr.flatten(uses)
				const report = `the batch's every retired term, ${every.length} in all (the batch is the whole tree):\n${Arr.join(every, "\n")}`
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				const failing = Arr.some(uses, Arr.isReadonlyArrayNonEmpty)
				const census = failing
					? Arr.flatten(yield* Effect.forEach(treeFilesItems, (file) => retiredUsesOf(tree, file)))
					: []
				const report = `the tree's every retired term, ${census.length} in all, every batch's and not this batch's alone:\n${Arr.join(census, "\n")}`
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				return Arr.map(uses, (own) =>
					Effect.sync(() => {
						assert.deepEqual(own, [], report)
					})
				)
			}),
	oracle: {
		kind: "specification",
		name: "docs/names.md's table of retired terms, read over the checkout's files"
	},
	show: (file) => file,
	kept: [],
	kills: [
		{
			file: "packages/text/src/codepoints.ts",
			original: "/** Whether the set holds the code point: a binary search over its intervals. */",
			replacement:
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				"/** Whether the set holds the code point, its witness: a binary search over its intervals. */",
			why: "A comment names a violating row by the retired word witness, where the semantic layer says counterexample."
=======
				"/** Whether the set holds the code point, its upkeep none: a binary search over its intervals. */",
			why: "A comment names incremental maintenance by the retired word upkeep, where the semantic layer says delta rule."
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
				"/** Whether the set holds the code point, its upkeep none: a binary search over its intervals. */",
			why: "A comment names incremental maintenance by the retired word upkeep, where the semantic layer says delta rule."
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				"/** Whether the set holds the code point, its upkeep none: a binary search over its intervals. */",
			why: "A comment names incremental maintenance by the retired word upkeep, where the semantic layer says delta rule."
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				"/** Whether the set holds the code point, its upkeep none: a binary search over its intervals. */",
			why: "A comment names incremental maintenance by the retired word upkeep, where the semantic layer says delta rule."
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		}
	]
})

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** Every allowance admits a use its file still holds: a phrase of a retired term, which its file spells. */
=======
/** Every allowance admits a use its file still holds: a phrase of a retired term, which its file spells. A failure
 * reports every stale allowance of the table, not the first alone. */
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
/** Every allowance admits a use its file still holds: a phrase of a retired term, which its file spells. A failure
 * reports every stale allowance of the table, not the first alone. */
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
/** Every allowance admits a use its file still holds: a phrase of a retired term, which its file spells. A failure
 * reports every stale allowance of the table, not the first alone. */
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
/** Every allowance admits a use its file still holds: a phrase of a retired term, which its file spells. A failure
 * reports every stale allowance of the table, not the first alone. */
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export const everyAllowanceAdmitsAUseItsFileStillHolds = property.exhaust(allowanceKeys, {
	box: "every allowance of an ordinary use of a retired word, by its file and phrase",
	needs: { checkout: Checkout.dir },
	situations: [],
	check: (resources) => (key) =>
		Effect.gen(function* () {
			const checkout = yield* resources.checkout
			const stale = yield* staleAllowanceOf(checkout, key)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			assert.deepEqual(stale, [])
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			const census = Arr.isReadonlyArrayNonEmpty(stale)
				? Arr.flatten(
						yield* Effect.forEach(allowanceKeysItems, (k) => staleAllowanceOf(checkout, k))
					)
				: []
			assert.deepEqual(
				stale,
				[],
				`every stale allowance, ${census.length} in all, not this one alone:\n${Arr.join(census, "\n")}`
			)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		}),
	oracle: {
		kind: "specification",
		name: "each allowance's phrase as its file holds it, and the table's retired terms"
	},
	show: (key) => key,
	kept: [],
	kills: [
		{
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			file: "tsconfig.json",
			original: '\t\t\t\t\t"promiseRaceInEffect": "error",\n',
			replacement: "",
=======
			file: "scripts/land-push.sh",
			original: '\t\t\tif [ "$(git -C "$top/$p" rev-parse --show-toplevel)" != "$top/$p" ]; then\n',
			replacement: '\t\t\tif [ "$(git -C "$top/$p" rev-parse --absolute-git-dir)" != "$top/$p" ]; then\n',
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			file: "scripts/land-push.sh",
			original: '\t\t\tif [ "$(git -C "$top/$p" rev-parse --show-toplevel)" != "$top/$p" ]; then\n',
			replacement:
				'\t\t\tif [ "$(git -C "$top/$p" rev-parse --absolute-git-dir)" != "$top/$p" ]; then\n',
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
	oracle: { kind: "specification", name: "docs/names.md's table of retired terms" },
	show: (verb) => verb,
	kept: [],
	kills: [
		{
			file: "docs/names.md",
			original: "| rule; match; where; find |",
			replacement: "| rule; where; find |",
			why: "The table stops retiring a verb the law still keeps from it, which would hide nothing and stay listed."
		}
	]
})
