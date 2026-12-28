import { utf8Text } from "@bjornpagen/grizzle-text/decode"
import {
	isObject,
	type Json,
	type JsonObject,
	readJson,
	safeInteger
} from "@bjornpagen/grizzle-text/json"
import { regex } from "arkregex"
import { Array as Arr, Clock, Effect, Layer, Result, String as Str } from "effect"
import { SecureRandom, Signature } from "effect/crypto"
import { JoseError, Jwk, Jws } from "effect/jose"
import { RequestRefused } from "#edge/errors.ts"

/**
 * How the edge verifies a Clerk session token, networkless (clerk.com/docs/backend-requests/manual-jwt):
 *
 * - `issuer`: the instance's Frontend API URL, which every token's `iss` must equal (`https://clerk.<domain>` in
 *   production, `https://<slug>.clerk.accounts.dev` in development);
 * - `jwtKey`: the Worker's secret holding the instance's JWKS public key as PEM (the Dashboard's "JWKS
 *   Public Key", Clerk's `CLERK_JWT_KEY`); while Clerk rotates, both keys' PEM blocks;
 * - `authorizedParties`: the origins that may have minted the token, one of which its `azp` must be;
 * - `tokenLifetimeSeconds`: the instance's session token lifetime (the Dashboard's "Token lifetime"), which no token's
 *   `exp − iat` may pass;
 * - `backend`: whether the deployment reaches the instance's Backend API (ClerkBackendConfig).
 */
export interface ClerkConfig<Env> {
	readonly issuer: string
	readonly jwtKey: (env: Env) => string
	readonly authorizedParties: Arr.NonEmptyReadonlyArray<string>
	readonly tokenLifetimeSeconds: number
	readonly backend: ClerkBackendConfig<Env>
}

/**
 * An Organization whose memberships a deployment attests: its Clerk id, and which role a membership of it attests:
 *
 * - `held`: Clerk's role key as Clerk holds it, so whoever Clerk makes an admin there is attested `org:admin`;
 * - `member`: `org:member`, Clerk's default role for a member, whatever role Clerk holds, so no membership of the
 *   Organization, an admin's included, is ever attested `org:admin`, and no configuration can state it so.
 */
export interface AttestedOrganization {
	readonly id: string
	readonly role: "held" | "member"
}

/**
 * Whether a deployment reaches its Clerk instance's Backend API, one of two:
 *
 * - `None`: it reaches none and holds no secret key. Its callers are session tokens of roles that read `token` claims
 *   alone, verified networkless; it serves no MCP endpoint and no role reading attested memberships (mount.ts mount) and
 *   admits no grant and no attested role (mount.ts callerPrincipal).
 * - `Api`: `apiUrl`, the Backend API (`https://api.clerk.com`), and `secretKey`, the Worker's secret holding the
 *   instance's secret key (Clerk's `CLERK_SECRET_KEY`), by which an MCP endpoint's grants are verified and callers
 *   attested (oauth/backend.ts); `organizations`, the Organizations whose memberships every caller's attestation
 *   states (oauth/attest.ts), each once, the first one a caller's role admits being the one it is called as
 *   (authorize.ts callerOf); none, and no caller is attested any.
 */
export type ClerkBackendConfig<Env> =
	| { readonly tag: "None" }
	| {
			readonly tag: "Api"
			readonly apiUrl: string
			readonly secretKey: (env: Env) => string
			readonly organizations: ReadonlyArray<AttestedOrganization>
	  }

/** The tag of a Clerk Backend API configuration: `None` or `Api`. */
export type ClerkBackendTag = ClerkBackendConfig<never>["tag"]

/** A Clerk configuration that reaches the Backend API: what verifying a grant needs. */
export interface ClerkApi<Env> {
	readonly backend: Extract<ClerkBackendConfig<Env>, { readonly tag: "Api" }>
}

/** What one request's verification reads: the config, with the key secret's text the Worker's env holds. */
export interface ClerkKeys {
	readonly issuer: string
	readonly pem: string
	readonly authorizedParties: ReadonlyArray<string>
	readonly tokenLifetimeSeconds: number
}

/**
 * A verified Clerk session: the Clerk user it is for, when its token expires (RFC 7519 `exp`, Unix seconds), and its
 * token's whole payload, which a role's claims read.
 */
interface ClerkSession {
	readonly subject: string
	readonly expiresAtSeconds: number
	readonly payload: JsonObject
}

/**
 * The most bytes a session token may hold. Clerk delivers a browser's session token in its `__session` cookie, and a
 * cookie's name, value and attributes are at most 4,096 bytes (RFC 6265 section 6.1, the least a user agent must
 * keep), so no Clerk session token is longer; a longer Authorization value is refused before any decoding.
 *
 * @limitKind derived
 * @owner the edge's Clerk verifier (packages/edge/src/clerk.ts)
 * @unit bytes of the bearer token's text
 * @scope each request's Authorization header
 * @guards decoding and verifying a token of any size an attacker sends (effect/jose's Jws: "Bound untrusted token
 *   length before verification")
 * @origin RFC 6265 section 6.1's 4,096 bytes per cookie, Clerk's session token travelling in one
 */
const maxTokenBytes = 4096

/**
 * The clock skew a token's `exp` and `nbf` are allowed: Clerk's own default (`clockSkewInMs`, 5,000,
 * clerk.com/docs/references/backend/verify-token).
 *
 * @limitKind derived
 * @owner the edge's Clerk verifier (packages/edge/src/clerk.ts)
 * @unit seconds
 * @scope each token's validity window
 * @guards refusing a token minted a moment ahead of the Worker's clock
 * @origin @clerk/backend verifyToken's default clockSkewInMs
 */
const clockSkewSeconds = 5

/** The cryptography the verifier runs on: Web Crypto, which Workers and Node both hold. */
export const clerkCrypto: Layer.Layer<Signature.Signature> = Signature.layerWebCrypto.pipe(
	Layer.provide(SecureRandom.layerWebCrypto)
)

const pemBlock = regex("-----BEGIN PUBLIC KEY-----[A-Za-z0-9+/=\\s]+-----END PUBLIC KEY-----", "g")

/** The PEM blocks of a secret's text, each one public key. */
const pemBlocks = (text: string): ReadonlyArray<string> =>
	Arr.map(Arr.fromIterable(Str.matchAll(pemBlock)(text)), (match) => match[0])

const unauthenticated = (detail: string): RequestRefused =>
	new RequestRefused({ kind: "unauthenticated", detail })

/**
 * The keys a secret's text holds, each imported for RS256 alone (Clerk signs RS256; a token of another algorithm is
 * refused by Jws.verify, which takes the key's algorithm). Imported per request: an SPKI import is one WebCrypto call,
 * and a Worker holds no state across requests here.
 */
const keysOf = (secret: string): Effect.Effect<ReadonlyArray<Jwk.PublicKey>, RequestRefused> => {
	const blocks = pemBlocks(secret)
	return blocks.length === 0
		? Effect.fail(unauthenticated("the Clerk JWT key secret holds no PEM public key"))
		: Effect.forEach(blocks, (pem) => Jwk.importSpki(pem, "RS256")).pipe(
				Effect.mapError((error) =>
					unauthenticated(
						`the Clerk JWT key secret holds a key that does not import: ${error.message}`
					)
				)
			)
}

/** A Bearer credential (RFC 6750 §2.1): the scheme, any case (RFC 9110 §11.1), one or more spaces, a token68. */
const token68 = regex("^[Bb][Ee][Aa][Rr][Ee][Rr] +([A-Za-z0-9._~+/-]+=*)$")

/**
 * The bearer token of a request's Authorization header (RFC 6750 §2.1): no header is `noToken` (a challenge with no
 * error code, §3.1); a header that holds no Bearer token68 (another scheme, an empty or malformed token, two headers
 * joined) is a token refused, `unauthenticated` (`invalid_token`).
 */
export const bearerToken = (
	authorization: string | null
): Effect.Effect<string, RequestRefused> => {
	if (authorization === null) {
		return Effect.fail(
			new RequestRefused({ kind: "noToken", detail: "no Authorization: Bearer token" })
		)
	}
	const token = token68.exec(authorization)?.[1]
	return token === undefined
		? Effect.fail(unauthenticated("the Authorization header holds no Bearer token"))
		: Effect.succeed(token)
}

/** A token within a Clerk session token's bound, or the refusal of a longer one before any decoding. */
const bounded = (token: string): Effect.Effect<string, RequestRefused> =>
	token.length > maxTokenBytes
		? Effect.fail(
				unauthenticated(
					`the bearer token holds ${token.length} bytes, past a Clerk session token's ${maxTokenBytes}`
				)
			)
		: Effect.succeed(token)

/** The payload a signature covers, read strictly: UTF-8, one JSON object, no key twice. */
const payloadOf = (bytes: Uint8Array): Result.Result<JsonObject, RequestRefused> => {
	const text = utf8Text(bytes)
	if (text === undefined) {
		return Result.fail(unauthenticated("the token's payload is not UTF-8"))
	}
	const read = readJson(text)
	return read.tag === "Read" && isObject(read.value)
		? Result.succeed(read.value)
		: Result.fail(unauthenticated("the token's payload is no JSON object of distinct keys"))
}

/** A claim that must be a safe integer, or none where the payload holds no such. */
const integerClaim = (payload: JsonObject, claim: string): number | undefined => {
	const value = payload.members.get(claim)
	return value === undefined ? undefined : safeInteger(value)
}

/** A member that must be a text: a token's claim, or a Backend API answer's member (oauth/grant.ts). */
export const textClaim = (payload: JsonObject, claim: string): string | undefined => {
	const value: Json | undefined = payload.members.get(claim)
	return typeof value === "string" ? value : undefined
}

/**
 * Checks a verified payload's claims (clerk.com/docs/backend-requests/manual-jwt): `iss` the instance's; `azp` one of
 * the authorized parties; `sts` `active` (a `pending` session, an organization still to choose, Clerk's
 * authenticateRequest treats as signed out); no `act` claim (RFC 8693 impersonation/delegation refused); `sub` a text;
 * `exp`, `nbf` and `iat` safe integers, now inside
 * [nbf − skew, exp + skew), `exp − iat` at most the instance's token lifetime and `iat` not past now + skew, so no
 * token, however minted, is good for longer than one lifetime from now. An expired or not yet valid token is
 * `tokenExpired`, a fresh one may pass; every other failure is `unauthenticated`.
 */
const checkClaims = (
	keys: ClerkKeys,
	payload: JsonObject,
	nowSeconds: number
): Result.Result<
	{ readonly subject: string; readonly expiresAtSeconds: number },
	RequestRefused
> => {
	if (textClaim(payload, "iss") !== keys.issuer) {
		return Result.fail(unauthenticated("the token's issuer is not the instance's"))
	}
	const azp = textClaim(payload, "azp")
	if (azp === undefined || !Arr.contains(keys.authorizedParties, azp)) {
		return Result.fail(unauthenticated("the token's authorized party is none of the edge's"))
	}
	if (textClaim(payload, "sts") !== "active") {
		return Result.fail(unauthenticated("the session is not active"))
	}
	if (payload.members.has("act")) {
		return Result.fail(unauthenticated("the session token acts for another party (act)"))
	}
	const subject = textClaim(payload, "sub")
	if (subject === undefined) {
		return Result.fail(unauthenticated("the token names no subject"))
	}
	const exp = integerClaim(payload, "exp")
	const nbf = integerClaim(payload, "nbf")
	const iat = integerClaim(payload, "iat")
	if (exp === undefined || nbf === undefined || iat === undefined) {
		return Result.fail(unauthenticated("the token's exp, nbf and iat are not all integers"))
	}
	if (exp - iat > keys.tokenLifetimeSeconds || exp < nbf || iat > nowSeconds + clockSkewSeconds) {
		return Result.fail(
			unauthenticated(
				"the token's window is longer than the instance's token lifetime, or it was issued in the future"
			)
		)
	}
	if (nowSeconds >= exp + clockSkewSeconds || nowSeconds < nbf - clockSkewSeconds) {
		return Result.fail(
			new RequestRefused({ kind: "tokenExpired", detail: "the token is expired or not yet valid" })
		)
	}
	return Result.succeed({ subject, expiresAtSeconds: exp })
}

/** Whether a JOSE failure is a signature that is not this key's, so the next key of a rotation is tried. */
const otherKey = (error: JoseError.JoseError): boolean =>
	error.reason._tag === "SignatureVerificationFailed"

/**
 * Verifies a Clerk session token: RS256 by one of the secret's keys, its payload read strictly, its claims checked
 * (checkClaims) against the Worker's clock: the session's subject and payload.
 */
export const verifyClerkSession = (
	keys: ClerkKeys,
	token: string
): Effect.Effect<ClerkSession, RequestRefused, Signature.Signature> =>
	Effect.gen(function* () {
		yield* bounded(token)
		const imported = yield* keysOf(keys.pem)
		const verifyBy = (
			rest: ReadonlyArray<Jwk.PublicKey>
		): Effect.Effect<Jws.Verified, RequestRefused, Signature.Signature> => {
			const [key, ...others] = rest
			return key === undefined
				? Effect.fail(unauthenticated("the token is signed by no key of the Clerk instance"))
				: Jws.verify(token, key).pipe(
						Effect.catch((error) =>
							otherKey(error) ? verifyBy(others) : Effect.fail(unauthenticated(error.message))
						)
					)
		}
		const verified = yield* verifyBy(imported)
		const payload = yield* Effect.fromResult(payloadOf(verified.payload))
		const now = yield* Clock.currentTimeMillis
		const checked = yield* Effect.fromResult(checkClaims(keys, payload, Math.floor(now / 1000)))
		return {
			subject: checked.subject,
			expiresAtSeconds: checked.expiresAtSeconds,
			payload
		}
	})
