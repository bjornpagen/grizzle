import { dictionary } from "@bjornpagen/testing/dictionary"
import { wholeWritesBoxItems } from "#test/types/schema/whole-writes.ts"

/** The box: each relation's whole write, over a schema whose mutable names are known and over one naming one at run time. */
export const wholeWritesBox = dictionary(wholeWritesBoxItems)
