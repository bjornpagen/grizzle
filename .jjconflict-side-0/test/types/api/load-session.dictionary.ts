import { dictionary } from "@bjornpagen/testing/dictionary"
import { loadSessionBoxItems } from "#test/types/api/load-session.ts"

/** The box: what a caller holding a LoadSession may hand apply, and what it may read off the handle. */
export const loadSessionBox = dictionary(loadSessionBoxItems)
