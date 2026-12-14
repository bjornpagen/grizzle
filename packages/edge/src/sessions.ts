import type { JsonObject } from "@bjornpagen/grizzle-text/json"
import { Effect } from "effect"
import type { Signature } from "effect/crypto"
import type { HttpClient } from "effect/http"
import { bearerToken, type ClerkKeys, verifyClerkSession } from "#edge/clerk.ts"
import type { RequestRefused } from "#edge/errors.ts"
import { attestedMemberships, principalPayload } from "#edge/oauth/attest.ts"
import type { ClerkBackend } from "#edge/oauth/backend.ts"
import { grantClaims, verifyGrant } from "#edge/oauth/grant.ts"
import type { ProtectedResource } from "#edge/oauth/resource.ts"

/**
 * Where a request's caller comes from: the payload every endpoint's role decodes its claims from (oauth/attest.ts
 * principalPayload: the credential's verified claims beside the server's attestation), or the refusal of the request.
 * Each kind of endpoint admits its own credential: an HTTP endpoint a Clerk session token; an MCP endpoint, an OAuth
 * 2.1 protected resource, a Clerk OAuth grant issued for its resource alone (MCP 2026-07-28 basic/authorization, "MCP
 * servers MUST NOT accept or transit any other tokens"). A host serves with one source for its whole life: a
 * production host's is Clerk's (clerkSessions), the only source `mount` takes; the oracle's test host (oracle.ts) has
 * its own entry and its own.
 */
export interface Sessions<R> {
	readonly endpoint: (request: Request) => Effect.Effect<JsonObject, RequestRefused, R>
	readonly mcp: (
		request: Request,
		resource: ProtectedResource
	) => Effect.Effect<JsonObject, RequestRefused, R>
}

/** What Clerk's sessions read: the session token's keys, the Backend API, and the Organizations it attests. */
export interface ClerkSources {
	readonly keys: ClerkKeys
	readonly backend: ClerkBackend
	readonly organizations: ReadonlyArray<string>
}

/**
 * A Clerk session token's payload as every endpoint's role reads it: the token verified networkless (clerk.ts
 * verifyClerkSession), then its user's memberships attested (oauth/attest.ts). The one reader of a session token: an
 * HTTP endpoint's caller (clerkSessions) and a host's own (mount.ts sessionPrincipal) both pass here.
 */
export const sessionPayload = (
	sources: ClerkSources,
	token: string
): Effect.Effect<JsonObject, RequestRefused, Signature.Signature | HttpClient.HttpClient> =>
	Effect.gen(function* () {
		const session = yield* verifyClerkSession(sources.keys, token)
		const memberships = yield* attestedMemberships(
			sources.backend,
			sources.organizations,
			session.subject
		)
		return principalPayload(session.payload, memberships)
	})

/**
 * Clerk's sessions: the request's `Authorization: Bearer` token, verified as its endpoint's credential (a session token
 * networkless, clerk.ts verifyClerkSession; a grant by the Backend API, oauth/grant.ts verifyGrant), then its user's
 * memberships attested (oauth/attest.ts), every call.
 */
export const clerkSessions = (
	sources: ClerkSources
): Sessions<Signature.Signature | HttpClient.HttpClient> => ({
	endpoint: (request) =>
		Effect.flatMap(bearerToken(request.headers.get("authorization")), (token) =>
			sessionPayload(sources, token)
		),
	mcp: (request, resource) =>
		Effect.gen(function* () {
			const token = yield* bearerToken(request.headers.get("authorization"))
			const grant = yield* verifyGrant(sources.backend, resource, token)
			const memberships = yield* attestedMemberships(
				sources.backend,
				sources.organizations,
				grant.subject
			)
			return principalPayload(grantClaims(grant, resource), memberships)
		})
})
