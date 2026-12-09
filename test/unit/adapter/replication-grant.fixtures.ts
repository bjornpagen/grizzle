/** What replication-grant.test.ts reads: its cases and the failures each answers. */

import { ConnectionLost, DriverFailure, ServerError } from "#adapter/errors/failures.ts"
import type { ServerReport } from "#adapter/migrate/errors.ts"
import { type Sqlstate, sqlstates } from "#compiler/core/sqlstate.ts"

import type { GrantCase } from "#test/unit/adapter/replication-grant.dictionary.ts"

/** The server's report of `sqlstate`, naming nothing else. */
const serverError = (sqlstate: Sqlstate): ServerError =>
	new ServerError({
		sqlstate,
		message: `refused with ${sqlstate}`,
		constraint: undefined,
		schema: undefined,
		table: undefined,
		column: undefined,
		dataType: undefined,
		detail: undefined,
		hint: undefined
	})

/** What a case's step answers: the block's refusal, its answer; or a flight's failure, the session's. */
type GrantFailure =
	| { readonly kind: "answer"; readonly error: ServerError }
	| { readonly kind: "flight"; readonly error: ConnectionLost | DriverFailure }

export const grantFailureOf = (drawn: GrantCase): GrantFailure => {
	switch (drawn) {
		case "a block refused":
			return { kind: "answer", error: serverError(sqlstates.insufficientPrivilege) }
		case "a session lost":
			return {
				kind: "flight",
				error: new ConnectionLost({ operation: "query", ended: { by: "transport" } })
			}
		case "a session ended by the server":
			return {
				kind: "flight",
				error: new ConnectionLost({
					operation: "query",
					ended: { by: "server", error: serverError(sqlstates.adminShutdown) }
				})
			}
		case "pg's refusal":
			return { kind: "flight", error: new DriverFailure({ operation: "query" }) }
	}
}

/** The server's report of a failure: its own report, a session's ending's, or none. */
export const reportOf = (error: ServerError | ConnectionLost | DriverFailure): ServerReport => {
	switch (error._tag) {
		case "ServerError":
			return { by: "server", error }
		case "ConnectionLost":
			return error.ended.by === "server" ? error.ended : { by: "none" }
		case "DriverFailure":
			return { by: "none" }
	}
}
