/**
 * Every citation of a document resolves, and none cites a document grizzle does not keep. The code is the single source
 * of truth: grizzle keeps README.md and the skill it ships (SKILL.md), cited by heading, `DOC "Heading"`
 * (references.fixtures.ts), and no other document, so a citation of a page of docs/ or of CONTRIBUTING fails where it
 * stands, and the rule it pointed at stands in the code it governs. A heading renamed leaves every citation of it
 * pointing nowhere: here each citation names exactly one heading of its document, and none is written in another
 * spelling, so a citation that goes stale fails where it stands.
 *
 * Oracle: the documents themselves, their markdown headings as the checkout holds them, and the documents grizzle keeps.
 */
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { citingFiles } from "#test/unit/dev/references.dictionary.ts"
import { citationProblems } from "#test/unit/dev/references.fixtures.ts"

/**
 * Every citation of a document by heading names exactly one heading of its document, in the one spelling, and no file
 * cites a document grizzle does not keep.
 */
export const everyCitationOfADocumentByHeadingNamesExactlyOneHeadingOfItsDocument =
	property.exhaust(citingFiles, {
		box: "every file that may cite a document: grizzle's packages, tests, benchmarks and scripts, AGENTS.md, the README, SKILL.md and the root's configurations",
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
			name: "the documents' own headings, as the checkout holds them"
		},
		show: (file) => file,
		kept: [],
		kills: [
			{
				file: "README.md",
				original: "## Install\n",
				replacement: "## Installing\n",
				why: 'A heading renamed while the sources still cite it, README "Install": a citation to a missing heading.'
			},
			{
				file: "packages/engine/src/core/errors.ts",
				original: "the installation installs no domain ",
				replacement: "the installation installs no domain (docs/schema.md) ",
				why: "A comment points at a deleted page for its rule rather than stating it."
			}
		]
	})
