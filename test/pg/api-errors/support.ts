import { Effect } from "effect"
import type { ServedSeal } from "#compiler/plan/serve.ts"
import { leaseOf } from "#test/support/deadline.ts"
import { defaultPool, poolFor, rowsOn } from "#test/support/pg/adapter/support.ts"
import type { Credentials } from "#test/support/substrate/session.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { makeTap } from "#test/support/wire-tap.ts"

/**
 * Shared parts of the public-API error matrix (test/pg/api-errors): a tapped pool of one warmed session, which a served
 * Db's context runs its members on, so a window of the tap holds one call's traffic and a refusal before any SQL sends
 * no frontend message.
 *
 * The pool of one session for `credentials`, its login's, warmed, and its tap.
 */
export const tappedPool = (credentials: Credentials, seal: ServedSeal) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const tap = makeTap(substrate.cluster)
		const pool = yield* poolFor(credentials, {
			...defaultPool,
			seal,
			transport: { kind: "given", transport: tap.transport },
			pool: { kind: "kept", max: 1 }
		})
		yield* leaseOf(pool).pipe(
			Effect.flatMap((session) => rowsOn(session, "SELECT 'warm'::text", [])),
			Effect.scoped,
			Effect.orDie
		)
		return { pool, tap }
	})
