import { dictionary } from "@bjornpagen/testing/dictionary"
import { formBytesRoutes, matchBytesRoutes } from "#test/unit/scalar/lexical.fixtures.ts"

/** The box: every route a lexical form's byte bound reaches a parse by. */
export const formBytesBox = dictionary(formBytesRoutes)

/** The box: every route a match of numericText states its bytes by, over each bound of its subject. */
export const matchBytesBox = dictionary(matchBytesRoutes)
