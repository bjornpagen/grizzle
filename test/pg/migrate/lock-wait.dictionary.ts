import { dictionary } from "@bjornpagen/testing/dictionary"

/**
 * How a migrate run meets a stray holder (lock-wait.test.ts): of a table its file locks NOWAIT, waited out, the holder
 * ending within the run's lock wait, or past its wait, refused naming the holder; or of the ledger itself, a session
 * reading it, waited out while every Db transaction's fence (ACCESS SHARE NOWAIT) taken meanwhile is granted.
 */
export const waits = dictionary([
	"waited out",
	"past its wait",
	"the ledger held, the fence served"
] as const)
