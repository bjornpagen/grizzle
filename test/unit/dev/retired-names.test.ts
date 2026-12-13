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
import { Effect } from "effect"
import { allowanceKeys, treeFiles, verbs } from "#test/unit/dev/retired-names.dictionary.ts"
import {
	retiredUsesOf,
	staleAllowanceOf,
	tableRetires
} from "#test/unit/dev/retired-names.fixtures.ts"

/** No file of the tree spells a retired term outside the allowances. */
export const noFileSpellsARetiredTerm = property.exhaust(treeFiles, {
	box: "every file of the tree the law reads: the packages, the tests, the docs, the scripts, the compiler and the root's documents and configurations",
	needs: { checkout: Checkout.dir },
	situations: [],
	check: (resources) => (file) =>
		Effect.gen(function* () {
			const checkout = yield* resources.checkout
			const uses = yield* retiredUsesOf(checkout, file)
			assert.deepEqual(uses, [])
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
