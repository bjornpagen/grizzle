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
import { Array as Arr, DateTime, Effect, Option, Result, String as Str } from "effect"
import type { HttpClient } from "effect/http"
import { textClaim } from "#edge/clerk.ts"
import { RequestRefused } from "#edge/errors.ts"
import {
	type BackendAnswer,
	backendCall,
	type ClerkBackend,
	verifierUnavailable
} from "#edge/oauth/backend.ts"
import { isScopeToken, type ProtectedResource } from "#edge/oauth/resource.ts"

/**
 * A person's OAuth grant as Clerk's Backend API verified it and the MCP endpoint held it to its resource: the Clerk user
 * it acts for, the client it was issued to, the resources it was issued for (RFC 8707, its `aud`), the scopes it holds
 * and the instant it expires, parsed once at Clerk's wire boundary into a typed `DateTime.Utc`.
 */
interface Grant {
	readonly subject: string
	readonly clientId: string
	readonly audiences: Arr.NonEmptyReadonlyArray<string>
	readonly scopes: ReadonlyArray<string>
	readonly expiresAt: DateTime.Utc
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
export const opaqueGrantPrefix = "oat_"

const invalid = (detail: string): RequestRefused =>
	new RequestRefused({ kind: "unauthenticated", detail })

const expired = (detail: string): RequestRefused =>
	new RequestRefused({ kind: "tokenExpired", detail })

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
 * Parses a Unix timestamp in whole seconds at Clerk's Backend API wire boundary into a typed `DateTime.Utc` instant,
 * refusing anything outside ECMAScript's valid instant range (`DateTime.make`) so neither a malformed field nor a
 * millisecond-scaled overflow constructs an invalid instant.
 *
 * Clerk's `POST /v1/oauth_applications/access_tokens/verify` (`verifyOAuthAccessToken`) returns `expiration`,
 * `created_at` and `updated_at` in Unix seconds (e.g. `1716883200`), matching `@clerk/backend`'s
 * `IdPOAuthAccessToken` ("The Unix timestamp (in seconds) when the access token expires").
 *
 * @see https://github.com/clerk/openapi-specs/blob/main/bapi/2025-11-10.yml (`verifyOAuthAccessToken`: `expiration`, `type: number`, `nullable: true`, `example: 1716883200`)
 * @see https://clerk.com/docs/reference/backend-api (`POST /v1/oauth_applications/access_tokens/verify`)
 */
const clerkUnixSeconds = (value: Json): DateTime.Utc | undefined => {
	const seconds = safeInteger(value)
	if (seconds === undefined) {
		return undefined
	}
	const instant = DateTime.fromEpochSeconds(seconds)
	return Option.getOrUndefined(DateTime.make(instant.epochMilliseconds))
}

/**
 * A grant's expiration as Clerk's Backend API states it (`POST /v1/oauth_applications/access_tokens/verify`): a typed
 * `DateTime.Utc` instant decoded from whole Unix seconds; `never` for JSON's null, a grant Clerk bounds by no expiry;
 * or none where it is anything else, which is no Clerk answer.
 */
const expirationOf = (
	value: Json
):
	| { readonly kind: "at"; readonly instant: DateTime.Utc }
	| { readonly kind: "never" }
	| undefined => {
	if (typeof value === "object" && value.tag === "JsonNull") {
		return { kind: "never" }
	}
	const instant = clerkUnixSeconds(value)
	return instant === undefined ? undefined : { kind: "at", instant }
}

/**
 * What `POST /v1/oauth_applications/access_tokens/verify` answered, read as a grant held to `resource` at `now`,
 * each check the edge's own, never Clerk's flags alone:
 *
 * - `aud` absent, as Clerk writes it for a grant naming no resource: the empty set;
 * - `404`, Clerk holding no token by it: refused (`invalid_token`); any other status, or a body that is not Clerk's
 *   token, is the verifier unavailable (503), since it says nothing of the token (Clerk's OpenAPI lists 200, 400, 404);
 * - `{ active: false }`, or `expired`, or an `expiration` (Unix seconds, decoded to `DateTime.Utc`) not past `now`:
 *   expired (`invalid_token`); a 200 holding `active` of any other value, a `subject` empty, a scope that is no
 *   scope-token (so a space in one could not pass for two in `scope`) or an `expiration` neither null nor a valid Unix
 *   seconds timestamp is no Clerk answer (503);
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
	now: DateTime.Utc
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
	const subject = textClaim(body, "subject")
	const clientId = textClaim(body, "client_id")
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
		clientId === "" ||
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
	const expiresAt = expiration.instant
	if (isExpired || DateTime.isLessThanOrEqualTo(expiresAt, now)) {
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
		const now = yield* DateTime.now
		return yield* Effect.fromResult(grantOf(answer, resource, now))
	})

/**
 * A grant's claims as its token states them, in RFC 9068 §2.2's names: `iss` (the resource's authorization server,
 * whose Backend API verified it), `sub`, `aud`, `scope` (space-separated), `exp` (RFC 7519 §2 NumericDate, Unix
 * seconds) and `client_id`.
 */
export const grantClaims = (grant: Grant, resource: ProtectedResource): JsonObject =>
	jsonObject([
		["iss", resource.authorizationServers[0]],
		["sub", grant.subject],
		["aud", jsonArray(grant.audiences)],
		["scope", Arr.join(grant.scopes, " ")],
		["exp", jsonNumber(String(DateTime.toEpochSeconds(grant.expiresAt)))],
		["client_id", grant.clientId]
	])
