import { dictionary } from "@bjornpagen/testing/dictionary"

/**
 * How a migration that drops a login is stopped at each point of its folder: interrupted while a statement there waits
 * on a lock another session holds, or refused by a statement there that fails.
 */
export const stops = dictionary(["interrupted", "failed"] as const)
