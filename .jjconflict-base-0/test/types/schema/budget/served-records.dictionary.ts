import { dictionary, word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { servedGrowthItems, servedShapesItems } from "#test/types/schema/budget/served-records.ts"

/** Every shape of a unit of served records, each a case of the served records' cost gate. */
export const servedRecords = finite(word(dictionary(servedShapesItems)))

/** Every shape's units in one level, one role and one login, each a dimension of the served records' growth gate. */
export const servedGrowth = finite(word(dictionary(servedGrowthItems)))
