import { nonEmpty } from "@bjornpagen/testing/assert"
import { dictionary, word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { descFixturesItems, inlineDescItems } from "#test/unit/dev/desc-canonical.fixtures.ts"

/** Every description fixture of the repository, a box: each is its own canonical text, on every run. */
export const descFixtures = finite(
	word(dictionary(nonEmpty(descFixturesItems, "the repository holds description fixtures")))
)

/** Every Idris source of compiler/ stating a description inline, a box: each states the current format version. */
export const inlineDescSources = finite(
	word(dictionary(nonEmpty(inlineDescItems, "the compiler's tests state descriptions inline")))
)
