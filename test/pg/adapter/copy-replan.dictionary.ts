import { dictionary } from "@bjornpagen/testing/dictionary"

/** The staged calls after a read's first planning (copy-replan.test.ts): warm ones, or ones after a rolled-back flight. */
export const replanCalls = dictionary(["warm staged calls", "after a rolled-back flight"] as const)

/**
 * How many staged commits of a session holding a login's most stages pass while another backend runs one statement
 * (copy-replan.test.ts): one, a call's own, and three, the margin kept under the overflow measured at seven to eight.
 */
export const laggedCommits = dictionary(["one staged commit", "three staged commits"] as const)
