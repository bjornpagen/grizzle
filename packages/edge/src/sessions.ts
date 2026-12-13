import type { JsonObject } from "@bjornpagen/grizzle-text/json"
import { Effect } from "effect"
import type { Signature } from "effect/crypto"
import { bearerToken, type ClerkKeys, verifyClerkSession } from "#edge/clerk.ts"
import type { RequestRefused } from "#edge/errors.ts"

/**
 * Where a request's session comes from: the payload every endpoint's role decodes its claims from, verified, or the
 * refusal of the request (401). A host serves with one source for its whole life: a production host's is Clerk's
 * (clerkSessions), the only source `mount` takes; the oracle's test host (oracle.ts) has its own entry and its own.
 */
export interface Sessions<R> {
	readonly verify: (request: Request) => Effect.Effect<JsonObject, RequestRefused, R>
}

/** Clerk's sessions: the request's `Authorization: Bearer` token, verified (clerk.ts verifyClerkSession). */
export const clerkSessions = (keys: ClerkKeys): Sessions<Signature.Signature> => ({
	verify: (request) =>
		bearerToken(request.headers.get("authorization")).pipe(
			Effect.flatMap((token) => verifyClerkSession(keys, token)),
			Effect.map((session) => session.payload)
		)
})
