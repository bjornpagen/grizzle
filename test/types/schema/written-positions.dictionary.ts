import { dictionary } from "@bjornpagen/testing/dictionary"
import { writtenPositionsBoxItems } from "#test/types/schema/written-positions.ts"

/** The box: a field of a writing of its own, and the value type of its values, at each value type's position. */
export const writtenPositionsBox = dictionary(writtenPositionsBoxItems)
