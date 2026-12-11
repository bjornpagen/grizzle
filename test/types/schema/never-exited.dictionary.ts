import { dictionary } from "@bjornpagen/testing/dictionary"
import { neverExitedBoxItems } from "#test/types/schema/never-exited.ts"

/** The box: empty(name, exited(R)) over open, closed and range-keyed relations, and the writes of a schema keeping R. */
export const neverExitedBox = dictionary(neverExitedBoxItems)
