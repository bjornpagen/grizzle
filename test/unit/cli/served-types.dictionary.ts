import { dictionary, word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { jsReadingItems } from "#test/unit/cli/served-types.fixtures.ts"

/** Every way a program's compiler options read JavaScript, each a case of the served module's type cost. */
export const jsReadings = finite(word(dictionary(jsReadingItems)))
