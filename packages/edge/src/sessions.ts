import type { Encoded } from "@bjornpagen/grizzle-run"
import type { JsonObject } from "@bjornpagen/grizzle-text/json"
import { regex } from "arkregex"
import { Effect, Result, String as Str } from "effect"
import type { Signature } from "effect/crypto"
import type { HttpClient } from "effect/http"
import { tryTokenOnly } from "#edge/authorize.ts"
import { bearerToken, type ClerkKeys, verifyClerkSession } from "#edge/clerk.ts"
import { RequestRefused } from "#edge/errors.ts"
import { attestedMemberships, principalPayload } from "#edge/oauth/attest.ts"
import type { ClerkBackend } from "#edge/oauth/backend.ts"
import { grantClaims, opaqueGrantPrefix, verifyGrant } from "#edge/oauth/grant.ts"
import type { ProtectedResource } from "#edge/oauth/resource.ts"

/**
 * Where a request's caller comes from: for an HTTP endpoint, its verified session decoded by the endpoint's role
 * decoder (attesting memberships only when the decoder reads `attested`); for an MCP endpoint, the payload every role
 * decodes its claims from (oauth/attest.ts principalPayload: the verified grant's claims beside the server's
 * attestation), or the refusal of the request. Each kind of endpoint admits its own credential: an HTTP endpoint a
 * Clerk session token; an MCP endpoint, an OAuth 2.1 protected resource, a Clerk OAuth grant issued for its resource
 * alone (MCP 2026-07-28 basic/authorization, "MCP servers MUST NOT accept or transit any other tokens"). A host serves
 * with one source for its whole life: a production host's is Clerk's (clerkSessions), the only source `mount` takes;
 * the oracle's test host (oracle.ts) has its own entry and its own.
 */
export interface Sessions<R> {
	readonly endpoint: <A>(
		request: Request,
		decode: (payload: JsonObject) => Encoded<A>
	) => Effect.Effect<Encoded<A>, RequestRefused, R>
	readonly mcp: (
		request: Request,
		resource: ProtectedResource
	) => Effect.Effect<JsonObject, RequestRefused, R>
}

/** The Backend API as one request reaches it, and the Organizations it attests (clerk.ts ClerkBackendConfig `Api`). */
interface ApiSources extends ClerkBackend {
	readonly tag: "Api"
	readonly organizations: ReadonlyArray<string>
}

/**
 * What Clerk's sessions read: the session token's keys, and the Backend API where the deployment reaches one
 * (clerk.ts ClerkBackendConfig).
 */
export interface ClerkSources {
	readonly keys: ClerkKeys
	readonly backend: { readonly tag: "None" } | ApiSources
}

/** The refusal of a grant by a deployment that reaches no Backend API, so verifies none. */
const noBackend: RequestRefused = new RequestRefused({
	kind: "unauthenticated",
	detail:
		"this deployment's Clerk configuration states no Backend API (backend None), so it verifies no Clerk OAuth grant"
})

/**
 * A Clerk session token decoded by `decode`: the token verified networkless (clerk.ts verifyClerkSession), then decoded
 * against its token claims alone (authorize.ts tryTokenOnly); only when `decode` reads `attested` are the user's
 * memberships attested from Clerk's Backend API (oauth/attest.ts) and decoded again against `principalPayload`. A role
 * reading `token` alone makes zero Backend API calls. A deployment that reaches no Backend API (`backend: None`)
 * refuses any role that reads `attested` as a configuration defect rather than silently returning empty memberships.
 * The one reader of a session token: an HTTP endpoint's caller (clerkSessions) and a host's own (mount.ts
 * callerPrincipal) both pass here.
 */
export const sessionDecode = <A>(
	sources: ClerkSources,
	token: string,
	decode: (payload: JsonObject) => Encoded<A>
): Effect.Effect<Encoded<A>, RequestRefused, Signature.Signature | HttpClient.HttpClient> =>
	Effect.gen(function* () {
		const session = yield* verifyClerkSession(sources.keys, token)
		const tried = tryTokenOnly(session.payload, decode)
		if (tried.kind === "done") {
			return tried.encoded
		}
		if (sources.backend.tag === "None") {
			return yield* Effect.die(
				new Error(
					"grizzle-edge: the Clerk configuration states no Backend API (backend None), and this role reads attested memberships: state backend Api"
				)
			)
		}
		const memberships = yield* attestedMemberships(
			sources.backend,
			sources.backend.organizations,
			session.subject
		)
		return decode(principalPayload(session.payload, memberships))
	})

/**
 * A Clerk OAuth grant's payload as every role reads it: the grant verified by the Backend API for `resource` alone
 * (oauth/grant.ts verifyGrant), then its user's memberships attested. The one reader of a grant: an MCP endpoint's caller
 * (clerkSessions) and a host's own (mount.ts callerPrincipal) both pass here. A deployment that reaches no Backend API
 * verifies no grant: it refuses every one, `unauthenticated`, and makes no call.
 */
export const grantPayload = (
	sources: ClerkSources,
	resource: ProtectedResource,
	token: string
): Effect.Effect<JsonObject, RequestRefused, HttpClient.HttpClient> =>
	Effect.gen(function* () {
		const backend = sources.backend
		if (backend.tag === "None") {
			return yield* noBackend
		}
		const grant = yield* verifyGrant(backend, resource, token)
		const memberships = yield* attestedMemberships(backend, backend.organizations, grant.subject)
		return principalPayload(grantClaims(grant, resource), memberships)
	})

/**
 * A presented bearer credential, read once at the boundary by its form: a Clerk session token (a compact JWS, three
 * base64url segments) or a Clerk OAuth access token (opaque, `oat_` and its body). Each kind has its one verifier
 * (sessionDecode, grantPayload); nothing else is a credential.
 */
type Credential =
	| { readonly kind: "session"; readonly token: string }
	| { readonly kind: "grant"; readonly token: string }

const compactJws = regex("^[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+$")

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
 * Clerk's sessions: the request's `Authorization: Bearer` token, verified as its endpoint's credential (a session token
 * networkless, clerk.ts verifyClerkSession, attesting memberships only when the role reads `attested`; a grant by the
 * Backend API, oauth/grant.ts verifyGrant, with its user's memberships attested on every call).
 */
export const clerkSessions = (
	sources: ClerkSources
): Sessions<Signature.Signature | HttpClient.HttpClient> => ({
	endpoint: (request, decode) =>
		Effect.flatMap(bearerToken(request.headers.get("authorization")), (token) =>
			sessionDecode(sources, token, decode)
		),
	mcp: (request, resource) =>
		Effect.flatMap(bearerToken(request.headers.get("authorization")), (token) =>
			grantPayload(sources, resource, token)
		)
})

/**
 * The sessions of a caller its application verified itself (mount.ts Direct): an HTTP endpoint's caller is `principal`,
 * the payload a role's claims decode from, read as given; an MCP endpoint's is a Clerk OAuth grant for its resource
 * alone, which no payload is, so it is refused.
 */
export const verifiedSessions = (principal: JsonObject): Sessions<never> => ({
	endpoint: (_request, decode) => Effect.succeed(decode(principal)),
	mcp: () =>
		Effect.fail(
			new RequestRefused({
				kind: "unauthenticated",
				detail: "an MCP endpoint's caller is a Clerk OAuth grant for its resource"
			})
		)
})
