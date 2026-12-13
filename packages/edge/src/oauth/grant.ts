import {
	isArray,
	isObject,
	safeInteger,
	type Json,
	type JsonObject,
	jsonArray,
	jsonNumber,
	jsonObject
} from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Clock, Effect, Result, String as Str } from "effect"
import type { HttpClient } from "effect/http"
import { RequestRefused } from "#edge/errors.ts"
import {
	type BackendAnswer,
	backendCall,
	type ClerkBackend,
	verifierUnavailable
} from "#edge/oauth/backend.ts"
import type { ProtectedResource } from "#edge/oauth/resource.ts"

/**
 * A person's OAuth grant as Clerk's Backend API verified it and the MCP endpoint held it to its resource: the Clerk user
 * it acts for, the client it was issued to, the resources it was issued for (RFC 8707, its `aud`), the scopes it holds
 * and the time it expires, in whole seconds since the epoch.
 */
interface Grant {
	readonly subject: string
	readonly clientId: string
	readonly audiences: Arr.NonEmptyReadonlyArray<string>
	readonly scopes: ReadonlyArray<string>
	readonly expiresAt: number
}

/**
 * The prefix of Clerk's opaque OAuth access tokens, the only grants an MCP endpoint admits: Clerk verifies an opaque
 * token on every call, so a grant revoked in Clerk stops at its next call. Clerk's other credentials are refused unread:
 * a session token (a browser's, `azp`-bound, no audience: MCP 2026-07-28 "MCP servers MUST NOT accept or transit any
 * other tokens"), an access token of the JWT format (which no one can revoke before it expires), an API key (`ak_`) and
 * an M2M token (`mt_`).
 *
 * @see @clerk/backend 3.31.1 tokens/machine.ts `OAUTH_TOKEN_PREFIX`
 */
const opaqueGrantPrefix = "oat_"

const invalid = (detail: string): RequestRefused =>
	new RequestRefused({ kind: "unauthenticated", detail })

const expired = (detail: string): RequestRefused =>
	new RequestRefused({ kind: "tokenExpired", detail })

const text = (body: JsonObject, member: string): string | undefined => {
	const value = body.members.get(member)
	return typeof value === "string" ? value : undefined
}

/** A scope-token's character (RFC 6749 §3.3): a visible ASCII character but `"` and `\\`, never a space. */
const isScopeCharacter = (c: string): boolean =>
	c === "!" || (c >= "#" && c <= "[") || (c >= "]" && c <= "~")

/** A scope-token: non-empty, of scope-token characters, so a `scope` claim of them joined by spaces reads back alike. */
const isScopeToken = (scope: string): boolean =>
	scope !== "" && Arr.every(Array.from(scope), isScopeCharacter)

/** A member's texts: its array, each item a text; an absent member read as `absent`. */
const textsAt = (
	body: JsonObject,
	member: string,
	absent: "empty" | "malformed"
): ReadonlyArray<string> | undefined => {
	const value = body.members.get(member)
	if (value === undefined) {
		return absent === "empty" ? [] : undefined
	}
	return isArray(value) && Arr.every(value.items, (item) => typeof item === "string")
		? Arr.filter(value.items, (item): item is string => typeof item === "string")
		: undefined
}

/**
 * A grant's expiration as Clerk states it: milliseconds since the epoch, a safe integer; `never` for JSON's null, a
 * grant Clerk bounds by no expiry; or none where it is anything else, which is no Clerk answer.
 */
const expirationOf = (
	value: Json
): { readonly kind: "at"; readonly millis: number } | { readonly kind: "never" } | undefined => {
	if (typeof value === "object" && value.tag === "JsonNull") {
		return { kind: "never" }
	}
	const millis = safeInteger(value)
	return millis === undefined ? undefined : { kind: "at", millis }
}

/**
 * What `POST /v1/oauth_applications/access_tokens/verify` answered, read as a grant held to `resource` at `nowSeconds`,
 * each check the edge's own, never Clerk's flags alone:
 *
 * - `aud` absent, as Clerk writes it for a grant naming no resource: the empty set;
 * - `404`, Clerk holding no token by it: refused (`invalid_token`); any other status, or a body that is not Clerk's
 *   token, is the verifier unavailable (503), since it says nothing of the token (Clerk's OpenAPI lists 200, 400, 404);
 * - `{ active: false }`, or `expired`, or an `expiration` (milliseconds) not past now: expired (`invalid_token`); a
 *   200 holding `active` of any other value, a `subject` empty, a scope that is no scope-token (so a space in one could
 *   not pass for two in `scope`) or an `expiration` neither null nor a safe integer is no Clerk answer (503);
 * - `revoked`: refused; an `expiration` of null, a grant bounded by no expiry, refused: an MCP endpoint holds every grant to an
 *   expiry (RFC 9068 §2.2 `exp` REQUIRED);
 * - an `act` (a token exchange's, RFC 8693 §4.1: someone acting as the subject): refused, no MCP endpoint admits a delegate;
 * - its subject is stated as Clerk states it: whether it is a Clerk user (`user_`) is the role's typed claims' to decide
 *   (a role refusing it answers 403 forbidden), never a second check here;
 * - an `aud` not holding the resource's URI: refused, a grant issued for another resource (RFC 8707 §2; MCP "MUST only
 *   accept tokens specifically intended for themselves");
 * - a required scope it does not hold: `insufficientScope` (403, RFC 6750 §3.1).
 */
const grantOf = (
	answer: BackendAnswer,
	resource: ProtectedResource,
	nowSeconds: number
): Result.Result<Grant, RequestRefused> => {
	const operation = "oauth_applications/access_tokens/verify"
	if (answer.kind === "unanswered") {
		return Result.fail(verifierUnavailable(operation, answer.detail))
	}
	if (answer.status === 404) {
		return Result.fail(invalid("Clerk holds no OAuth access token by the bearer"))
	}
	if (answer.status !== 200 || !isObject(answer.body)) {
		return Result.fail(verifierUnavailable(operation, `status ${answer.status}`))
	}
	const body = answer.body
	const active = body.members.get("active")
	if (active === false) {
		return Result.fail(expired("the OAuth access token is no longer active"))
	}
	if (active !== undefined) {
		return Result.fail(verifierUnavailable(operation, "a 200 whose `active` is not Clerk's"))
	}
	const subject = text(body, "subject")
	const clientId = text(body, "client_id")
	const scopes = textsAt(body, "scopes", "malformed")
	const audiences = textsAt(body, "aud", "empty")
	const revoked = body.members.get("revoked")
	const isExpired = body.members.get("expired")
	const stated = body.members.get("expiration")
	const expiration = stated === undefined ? undefined : expirationOf(stated)
	if (
		subject === undefined ||
		subject === "" ||
		clientId === undefined ||
		scopes === undefined ||
		!Arr.every(scopes, isScopeToken) ||
		audiences === undefined ||
		typeof revoked !== "boolean" ||
		typeof isExpired !== "boolean" ||
		expiration === undefined
	) {
		return Result.fail(
			verifierUnavailable(operation, "a 200 whose body is not Clerk's access token")
		)
	}
	if (revoked) {
		return Result.fail(invalid("the OAuth access token was revoked"))
	}
	if (expiration.kind === "never") {
		return Result.fail(invalid("the OAuth access token is bounded by no expiry"))
	}
	const expiresAt = Math.floor(expiration.millis / 1000)
	if (isExpired || expiresAt <= nowSeconds) {
		return Result.fail(expired("the OAuth access token has expired"))
	}
	if (body.members.has("act")) {
		return Result.fail(invalid("the OAuth access token acts for another party (act)"))
	}
	if (!Arr.isReadonlyArrayNonEmpty(audiences) || !Arr.contains(audiences, resource.uri)) {
		return Result.fail(invalid(`the OAuth access token was not issued for ${resource.uri}`))
	}
	const missing = Arr.filter(resource.scopes, (scope) => !Arr.contains(scopes, scope))
	if (missing.length > 0) {
		return Result.fail(
			new RequestRefused({
				kind: "insufficientScope",
				detail: `the grant lacks the scope ${Arr.join(missing, " ")}`
			})
		)
	}
	return Result.succeed({ subject, clientId, audiences, scopes, expiresAt })
}

/**
 * A bearer verified as a person's grant for `resource`: an opaque Clerk OAuth access token, else refused unread; then
 * verified by Clerk's Backend API, on every call, and held to the resource (grantOf) against the host's clock.
 */
export const verifyGrant = (
	backend: ClerkBackend,
	resource: ProtectedResource,
	token: string
): Effect.Effect<Grant, RequestRefused, HttpClient.HttpClient> =>
	Effect.gen(function* () {
		if (token.length === opaqueGrantPrefix.length || !Str.startsWith(opaqueGrantPrefix)(token)) {
			return yield* invalid("the bearer is no Clerk OAuth access token (oat_)")
		}
		const answer = yield* backendCall(backend, {
			method: "POST",
			path: "oauth_applications/access_tokens/verify",
			query: [],
			body: { kind: "json", json: jsonObject([["access_token", token]]) }
		})
		const now = yield* Clock.currentTimeMillis
		return yield* Effect.fromResult(grantOf(answer, resource, Math.floor(now / 1000)))
	})

/**
 * A grant's claims as its token states them, in RFC 9068 §2.2's names: `iss` (the resource's authorization server,
 * whose Backend API verified it), `sub`, `aud`, `scope` (space-separated), `exp` and `client_id`.
 */
export const grantClaims = (grant: Grant, resource: ProtectedResource): JsonObject =>
	jsonObject([
		["iss", resource.authorizationServers[0]],
		["sub", grant.subject],
		["aud", jsonArray(grant.audiences)],
		["scope", Arr.join(grant.scopes, " ")],
		["exp", jsonNumber(String(grant.expiresAt))],
		["client_id", grant.clientId]
	])
