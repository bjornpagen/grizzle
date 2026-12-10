/**
 * The closed roster replication-grant.test.ts exhausts: every way the grant's one step fails, as grantReplicationRight
 * (adapter/migrate/live.ts) meets it: an answer, the server's refusal of the block, or a flight's failure (wire/batch.ts
 * ApartFailure), the session lost by the transport, ended by the server, or refused by pg.
 */

import { dictionary } from "@bjornpagen/testing/dictionary"

/** A way the grant's one step fails. */
export type GrantCase =
	| "a block refused"
	| "a session lost"
	| "a session ended by the server"
	| "pg's refusal"

/** Every way the grant's one step fails (GrantCase). */
export const grantCases = dictionary<GrantCase>([
	"a block refused",
	"a session lost",
	"a session ended by the server",
	"pg's refusal"
])
