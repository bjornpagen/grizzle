import { dictionary, word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { moduleReadingItems } from "#test/unit/cli/served-types.fixtures.ts"

/** Every way a program's compiler options resolve modules, each a case of the served module's type cost. */
export const moduleReadings = finite(word(dictionary(moduleReadingItems)))
