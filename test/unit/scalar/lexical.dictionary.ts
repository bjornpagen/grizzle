import { dictionary } from "@bjornpagen/testing/dictionary"
import { formBytesRoutes } from "#test/unit/scalar/lexical.fixtures.ts"

/** The box: every route a lexical form's byte bound reaches a parse by. */
export const formBytesBox = dictionary(formBytesRoutes)
