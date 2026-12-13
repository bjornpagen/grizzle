import { nonEmpty } from "@bjornpagen/testing/assert"
import { dictionary, word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { citingFilesItems, proseFilesItems } from "#test/unit/dev/references.fixtures.ts"

/** Every file of grizzle's own that may cite a document, a box: none may cite one grizzle does not keep, on every run. */
export const citingFiles = finite(
	word(
		dictionary(nonEmpty(citingFilesItems, "the repository holds files that may cite a document"))
	)
)

/** Every prose file of the tree, a box: each must be one grizzle keeps, on every run. */
export const proseFiles = finite(
	word(dictionary(nonEmpty(proseFilesItems, "the repository holds its README and AGENTS.md")))
)
