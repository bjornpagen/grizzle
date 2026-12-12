import { dictionary } from "@bjornpagen/testing/dictionary"

/** The staged calls after a read's first planning (copy-replan.test.ts): warm ones, or ones after a rolled-back flight. */
export const replanCalls = dictionary(["warm staged calls", "after a rolled-back flight"] as const)
