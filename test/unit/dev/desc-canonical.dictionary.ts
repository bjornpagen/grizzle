import { nonEmpty } from "@bjornpagen/testing/assert"
import { dictionary, word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { descFixturesItems } from "#test/unit/dev/desc-canonical.fixtures.ts"

/** Every description fixture of the repository, a box: each is its own canonical text, on every run. */
export const descFixtures = finite(
	word(dictionary(nonEmpty(descFixturesItems, "the repository holds description fixtures")))
)
