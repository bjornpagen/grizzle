import { nonEmpty } from "@bjornpagen/testing/assert"
import { dictionary, word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { errorReasonItems } from "#test/unit/docs/error-reasons.fixtures.ts"

/** Every reason a CompileError holds and every reason class a CallError is read from, a box: each named on every run. */
export const errorReasons = finite(
	word(dictionary(nonEmpty(errorReasonItems, "grizzle's errors hold reasons")))
)
