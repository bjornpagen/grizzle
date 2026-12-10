import { dictionary } from "@bjornpagen/testing/dictionary"
import { keyRefusalsBoxItems } from "#test/types/api/key-refusals.ts"

/** The box: each key refusal's producer arm, a fault's arm and the subject's structure. */
export const keyRefusalsBox = dictionary(keyRefusalsBoxItems)
