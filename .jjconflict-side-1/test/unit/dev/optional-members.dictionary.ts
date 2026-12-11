import { nonEmpty } from "@bjornpagen/testing/assert"
import { dictionary, word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { sourcePackagesItems } from "#test/unit/dev/optional-members.fixtures.ts"

/** Every package with a source, a box: none may hold an Option-typed member, on every run. */
export const sourcePackages = finite(
	word(dictionary(nonEmpty(sourcePackagesItems, "the repository's packages hold sources")))
)
