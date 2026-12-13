/**
 * No file cites a document grizzle does not keep. The code is the single source of truth: a rule stands in the code it
 * governs (a type, a check, a comment at its site), never in a page a comment points at, so a citation of a page of
 * docs/ or of CONTRIBUTING, which no longer exist, fails where it stands (references.fixtures.ts).
 *
 * Oracle: the specification, the documents grizzle keeps (README.md, AGENTS.md and the agent skills), read over the
 * checkout's files.
 */
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { citingFiles, proseFiles } from "#test/unit/dev/references.dictionary.ts"
import { citationProblems, keptProse } from "#test/unit/dev/references.fixtures.ts"

/** No file of grizzle's own cites a page of docs/ or CONTRIBUTING. */
export const noFileCitesADocumentGrizzleDoesNotKeep = property.exhaust(citingFiles, {
	box: "every file of grizzle's own that may cite a document: its packages, tests, scripts, compiler, AGENTS.md, the README and the root's configurations",
	needs: { checkout: Checkout.dir },
	situations: [],
	check: (resources) => (file) =>
		Effect.gen(function* () {
			const checkout = yield* resources.checkout
			const problems = yield* citationProblems(checkout, file)
			assert.deepEqual(problems, [])
		}),
	oracle: {
		kind: "specification",
		name: "the documents grizzle keeps: README.md, AGENTS.md and the agent skills"
	},
	show: (file) => file,
	kept: [],
	kills: [
		{
			file: "packages/schema/src/desc.ts",
			original: "/** Where one node was built: its preorder index,",
			replacement: "/** Where one node was built: its preorder index (docs/desc.md),",
			why: "A comment points at a deleted page for its rule rather than stating it."
		}
	]
})

/**
 * No prose file stands beside the ones grizzle keeps: a markdown or text file of the tree is the README, AGENTS.md, an
 * agent skill, an upstream patch draft, the research archive or a test's fixture, so no documentation grows back.
 */
export const noProseFileStandsBesideTheOnesGrizzleKeeps = property.exhaust(proseFiles, {
	box: "every markdown or text file of the tree, outside vendor/, upstream/, research/ and installed packages",
	needs: {},
	situations: [],
	check: () => (file) =>
		Effect.sync(() =>
			assert.ok(
				keptProse(file),
				`${file} is documentation grizzle does not keep: state its rule in the code it governs`
			)
		),
	oracle: {
		kind: "specification",
		name: "the documents grizzle keeps: README.md, AGENTS.md, the agent skills, upstream/ and test fixtures"
	},
	show: (file) => file,
	kept: [],
	kills: [
		{
			file: "test/unit/dev/references.fixtures.ts",
			original: '"^(?:README\\\\.md|AGENTS\\\\.md)$|',
			replacement: '"^(?:README\\\\.md)$|',
			why: "AGENTS.md read as documentation grizzle does not keep: the law refuses a prose file outside the kept set."
		}
	]
})
