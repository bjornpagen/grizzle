import type { JsonObject } from "@bjornpagen/grizzle-text/json"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { Effect } from "effect"
import type { Signature } from "effect/crypto"
import type { HttpClient } from "effect/http"
import { bearerToken, type ClerkKeys, verifyClerkSession } from "#edge/clerk.ts"
import type { RequestRefused } from "#edge/errors.ts"
import { attestedMemberships, principalPayload } from "#edge/oauth/attest.ts"
import type { ClerkBackend } from "#edge/oauth/backend.ts"
import { grantClaims, verifyGrant } from "#edge/oauth/grant.ts"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { Effect, Result, String as Str } from "effect"
import type { Signature } from "effect/crypto"
import type { HttpClient } from "effect/http"
import { bearerToken, type ClerkKeys, verifyClerkSession } from "#edge/clerk.ts"
import { RequestRefused } from "#edge/errors.ts"
import { attestedMemberships, principalPayload } from "#edge/oauth/attest.ts"
import type { ClerkBackend } from "#edge/oauth/backend.ts"
import { grantClaims, opaqueGrantPrefix, verifyGrant } from "#edge/oauth/grant.ts"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * A Clerk session token's payload as every endpoint's role reads it: the token verified networkless (clerk.ts
 * verifyClerkSession), then its user's memberships attested (oauth/attest.ts). The one reader of a session token: an
 * HTTP endpoint's caller (clerkSessions) and a host's own (mount.ts callerPrincipal) both pass here.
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
 * A Clerk OAuth grant's payload as every role reads it: the grant verified by the Backend API for `resource` alone
 * (oauth/grant.ts verifyGrant), then its user's memberships attested. The one reader of a grant: an MCP endpoint's caller
 * (clerkSessions) and a host's own (mount.ts callerPrincipal) both pass here.
 */
export const grantPayload = (
	sources: ClerkSources,
	resource: ProtectedResource,
	token: string
): Effect.Effect<JsonObject, RequestRefused, HttpClient.HttpClient> =>
	Effect.gen(function* () {
		const grant = yield* verifyGrant(sources.backend, resource, token)
		const memberships = yield* attestedMemberships(
			sources.backend,
			sources.organizations,
			grant.subject
		)
		return principalPayload(grantClaims(grant, resource), memberships)
	})

/**
 * A presented bearer credential, read once at the boundary by its form: a Clerk session token (a compact JWS, three
 * base64url segments) or a Clerk OAuth access token (opaque, `oat_` and its body). Each kind has its one verifier
 * (sessionPayload, grantPayload); nothing else is a credential.
 */
export type Credential =
	| { readonly kind: "session"; readonly token: string }
	| { readonly kind: "grant"; readonly token: string }

const compactJws = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/

/** `token`'s kind of credential, or its refusal as no Clerk credential (401 `unauthenticated`). */
export const credentialOf = (token: string): Result.Result<Credential, RequestRefused> =>
	Str.startsWith(opaqueGrantPrefix)(token) && token.length > opaqueGrantPrefix.length
		? Result.succeed({ kind: "grant", token })
		: compactJws.test(token)
			? Result.succeed({ kind: "session", token })
			: Result.fail(
					new RequestRefused({
						kind: "unauthenticated",
						detail: "the bearer is no Clerk session token and no Clerk OAuth access token (oat_)"
					})
				)

/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * Clerk's sessions: the request's `Authorization: Bearer` token, verified as its endpoint's credential (a session token
 * networkless, clerk.ts verifyClerkSession; a grant by the Backend API, oauth/grant.ts verifyGrant), then its user's
 * memberships attested (oauth/attest.ts), every call.
 */
export const clerkSessions = (
	sources: ClerkSources
): Sessions<Signature.Signature | HttpClient.HttpClient> => ({
	endpoint: (request) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		Effect.gen(function* () {
			const token = yield* bearerToken(request.headers.get("authorization"))
			const session = yield* verifyClerkSession(sources.keys, token)
			const memberships = yield* attestedMemberships(
				sources.backend,
				sources.organizations,
				session.subject
			)
			return principalPayload(session.payload, memberships)
		}),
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		Effect.flatMap(bearerToken(request.headers.get("authorization")), (token) =>
			sessionPayload(sources, token)
		),
	mcp: (request, resource) =>
		Effect.flatMap(bearerToken(request.headers.get("authorization")), (token) =>
			grantPayload(sources, resource, token)
		)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
})
