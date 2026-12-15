import { nonEmpty } from "@bjornpagen/testing/assert"
import { dictionary, word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boundedModulesItems } from "#test/unit/dev/string-bound.fixtures.ts"

/**
 * Every Idris module of the compiler's packages and every module a bound names, a box: each holds exactly its bound,
 * on every run.
 */
export const boundedModules = finite(
	word(dictionary(nonEmpty(boundedModulesItems, "the compiler's packages hold Idris modules")))
)
