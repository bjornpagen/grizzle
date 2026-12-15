import { nonEmpty } from "@bjornpagen/testing/assert"
import { dictionary, word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { descFixturesItems, embeddingItems } from "#test/unit/dev/desc-canonical.fixtures.ts"

/** Every description fixture of the repository, a box: each is its own canonical text, on every run. */
export const descFixtures = finite(
	word(dictionary(nonEmpty(descFixturesItems, "the repository holds description fixtures")))
)

/** Every file embedding a description, a box: each description it embeds states the current format version. */
export const embeddingFiles = finite(
	word(dictionary(nonEmpty(embeddingItems, "the repository embeds descriptions")))
)
