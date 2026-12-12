import { dictionary } from "@bjornpagen/testing/dictionary"

/**
 * The rows a read's cost is measured over, by their size: a served item's reply row, about 10 kB, whose cost is the
 * call's own; and a row of 1 MB, whose cost is its bytes' (read-cost.fixtures.ts bodyLength).
 */
export const rowSizes = dictionary(["10 kB", "1 MB"] as const)
