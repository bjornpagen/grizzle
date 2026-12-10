import { dictionary } from "@bjornpagen/testing/dictionary"
import { partitionBoxItems } from "#test/types/evidence/partition-arms.ts"

/** Every case: each child of rules at the parent's key the one child is stated over. */
export const partitionBox = dictionary(partitionBoxItems)
