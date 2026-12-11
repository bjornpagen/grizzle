import { dictionary } from "@bjornpagen/testing/dictionary"
import { signaturesBoxItems } from "#test/types/schema/signatures.ts"

/** The box: a declared function of one argument of each kind of descriptor. */
export const signaturesBox = dictionary(signaturesBoxItems)
