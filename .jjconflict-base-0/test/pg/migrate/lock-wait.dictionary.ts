import { dictionary } from "@bjornpagen/testing/dictionary"

/**
 * How a migrate run meets a stray holder of a table its file locks NOWAIT (lock-wait.test.ts): waited out, the holder
 * ending within the run's lock wait, or past its wait, refused naming the holder.
 */
export const waits = dictionary(["waited out", "past its wait"] as const)
