import { dictionary } from "@bjornpagen/testing/dictionary"
import { foldCarriersBoxItems } from "#test/types/schema/fold-carriers.ts"

/** Every cell: each commutative monoid over each step type. */
export const foldCarriersBox = dictionary(foldCarriersBoxItems)
