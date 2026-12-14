import { dictionary } from "@bjornpagen/testing/dictionary"

/**
 * How a migrate run meets a stray holder (lock-wait.test.ts): of a table its file locks NOWAIT, waited out, the holder
 * ending within the run's lock wait, or past its wait, refused naming the holder; or of the ledger itself, a session
 * reading it, waited out while every Db transaction's fence (ACCESS SHARE NOWAIT) taken meanwhile is granted; or a
 * login's session reading it, its transaction bounded by its role's stored transaction_timeout, waited for once in the
 * ledger's queue, every fence taken meanwhile refused; or of a table a statement of its file locks waiting, after the
 * ledger's lock, bounded by the rest of the run's lock wait (lock_timeout), refused, never waiting unbounded while it
 * holds the ledger.
 */
export const waits = dictionary([
	"waited out",
	"past its wait",
	"the ledger held, the fence served",
	"the ledger held by a login, queued",
	"a statement's lock bounded"
] as const)
