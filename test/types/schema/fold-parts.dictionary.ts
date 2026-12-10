import { dictionary } from "@bjornpagen/testing/dictionary"
import { foldPartsBoxItems } from "#test/types/schema/fold-parts.ts"

/** Every cell: each family kind, each monoid of one plane, and each set of parts, lawful or naming what is fixed. */
export const foldPartsBox = dictionary(foldPartsBoxItems)
