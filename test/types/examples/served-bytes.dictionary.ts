import { nonEmpty } from "@bjornpagen/testing/assert"
import { dictionary, word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { servedBoundsItems } from "#test/types/examples/served-bytes.fixtures.ts"

/** Every program the README serves with its SQL bound, a box: each must hold to it, on every run. */
export const servedBounds = finite(
	word(dictionary(nonEmpty(servedBoundsItems, "the README serves programs")))
)
