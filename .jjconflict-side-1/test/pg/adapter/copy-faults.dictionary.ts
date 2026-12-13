import { dictionary } from "@bjornpagen/testing/dictionary"

/**
 * Where a COPY's own stream throws (copy-faults.test.ts): at its first piece, before a byte of its data is written,
 * or deep in its rows, after the pump has waited for the socket to drain.
 */
export const streamThrows = dictionary([
	"a throw at the first piece",
	"a throw after a drain"
] as const)

/**
 * How the server ends a COPY whose backend waits mid-COPY (copy-faults.test.ts): its backend terminated from another
 * session, its statement_timeout, its lock_timeout, or a CancelRequest.
 */
export const serverEnds = dictionary([
	"the backend terminated",
	"statement_timeout",
	"lock_timeout",
	"a cancel"
] as const)
