import { type Json, jsonArray, jsonObject } from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Result, String as Str } from "effect"

/**
 * An MCP endpoint as an OAuth 2.1 protected resource (MCP 2026-07-28 basic/authorization; RFC 9728): its resource
 * identifier, the canonical URI a client names in its RFC 8707 `resource` parameter and a grant's `aud` must hold; the
 * path and URL of its metadata document (RFC 9728 §3.1: `/.well-known/oauth-protected-resource` inserted between the
 * host and the resource's path); the authorization servers that issue its grants (the Clerk instance's issuer); and
 * the scopes every grant must hold, never `offline_access` (MCP 2026-07-28: "MCP Servers SHOULD NOT include
 * `offline_access` in `WWW-Authenticate` scope or Protected Resource Metadata `scopes_supported`").
 *
 * Made by `protectedResource` alone, which reads the URI and every scope, so a value of this type names one canonical
 * resource whose path routes its calls and whose metadata URL is derived, never declared.
 */
export interface ProtectedResource {
	readonly uri: string
	readonly path: string
	readonly metadataPath: string
	readonly metadataUrl: string
	readonly authorizationServers: Arr.NonEmptyReadonlyArray<string>
	readonly scopes: Arr.NonEmptyReadonlyArray<string>
}

/**
 * What an MCP endpoint's deployment states of its protected resource: its URI, whole, the one Clerk issues grants for
 * (a client's RFC 8707 `resource`, which no route shape of grizzle's may change), and the scopes every grant must hold.
 */
export interface ResourceDeclaration {
	readonly uri: string
	readonly scopes: Arr.NonEmptyReadonlyArray<string>
}

/**
 * A deployment's MCP endpoints as protected resources: the authorization server that issues every grant (the Clerk
 * instance's issuer), and each MCP endpoint's declaration, by its name, every MCP endpoint of the module once.
 */
export interface McpResources {
	readonly authorizationServer: string
	readonly endpoints: { readonly [mcp: string]: ResourceDeclaration }
}

/** The well-known suffix of a protected resource's metadata (RFC 9728 §3). */
const metadataPrefix = "/.well-known/oauth-protected-resource"

/** A URL read once, or why the text is none. */
const parsed = (text: string): Result.Result<URL, string> => {
	const url = URL.parse(text)
	return url === null ? Result.fail(`${text} is no URL`) : Result.succeed(url)
}

/**
 * `text` when it is a canonical https origin: `https`, a host, a port only where it is not 443, no userinfo, no path,
 * no query and no `#` part, written exactly as WHATWG's URL serializes its origin (a lowercase host, no default port,
 * no trailing `/`): a Clerk instance's issuer, its Frontend API origin. Its success is the URL read, parsed once, which
 * a reader of its port or host (apps.ts isCspOrigin) reads rather than parsing the text again.
 */
export const canonicalOrigin = (text: string): Result.Result<URL, string> =>
	Result.flatMap(parsed(text), (url) =>
		url.protocol === "https:" && url.username === "" && url.password === "" && url.origin === text
			? Result.succeed(url)
			: Result.fail(
					`${text} is no canonical https origin (https, a lowercase host, no default port, userinfo, path, query or # part)`
				)
	)

/**
 * `text` when it is a canonical https resource URI (MCP Canonical Server URI; RFC 8707 §2): a canonical origin and a
 * path written exactly as WHATWG's URL serializes it (no `.` or `..` segment, no needless escape), no trailing `/`
 * (MCP: "SHOULD consistently use the form without the trailing slash"), no query, no `#` part, and outside
 * `/.well-known/`, where its metadata would be another resource's path. One resource has one spelling, which a grant's
 * `aud`, a challenge's `resource_metadata` and the metadata's `resource` compare by its text (RFC 9728 §3.3:
 * "identical"). Its path, `""` for an origin alone.
 */
const canonicalResource = (text: string): Result.Result<string, string> =>
	Result.flatMap(parsed(text), (url) => {
		const path = url.pathname === "/" ? "" : url.pathname
		return url.protocol === "https:" &&
			url.username === "" &&
			url.password === "" &&
			url.search === "" &&
			url.hash === "" &&
			`${url.origin}${path}` === text &&
			!Str.endsWith("/")(path) &&
			path !== "/.well-known" &&
			!Str.startsWith("/.well-known/")(path)
			? Result.succeed(path)
			: Result.fail(
					`${text} is no canonical https resource URI (https, a lowercase host, no default port, userinfo, query, # part or trailing /, outside /.well-known)`
				)
	})

/**
 * A scope-token (RFC 6749 §3.3): non-empty, each character `%x21 / %x23-5B / %x5D-7E`, a visible ASCII character but
 * `"` and `\`, never a space, so a scope stands inside a challenge's quoted `scope` parameter as written and a `scope`
 * claim of several, joined by spaces, reads back alike.
 */
export const isScopeToken = (scope: string): boolean =>
	scope !== "" &&
	Arr.every(Array.from(scope), (c) => c === "!" || (c >= "#" && c <= "[") || (c >= "]" && c <= "~"))

/** `text` as a scope every grant must hold: a scope-token, never `offline_access`. */
const requiredScope = (text: string): Result.Result<string, string> =>
	!isScopeToken(text)
		? Result.fail(`the scope "${text}" is no OAuth scope-token (RFC 6749 §3.3)`)
		: text === "offline_access"
			? Result.fail("offline_access is a client's to ask for, never a resource's to require")
			: Result.succeed(text)

/**
 * The protected resource `declared` names, its grants issued by `authorizationServer`, or why it names none: the URI a
 * canonical https resource URI, the authorization server a canonical https origin (a Clerk instance's issuer is its
 * Frontend API origin), each scope a scope-token stated once.
 */
export const protectedResource = (
	declared: ResourceDeclaration,
	authorizationServer: string
): Result.Result<ProtectedResource, string> =>
	Result.gen(function* () {
		const path = yield* canonicalResource(declared.uri)
		const server = (yield* canonicalOrigin(authorizationServer)).origin
		const [first, ...rest] = declared.scopes
		const scopes: Arr.NonEmptyReadonlyArray<string> = [
			yield* requiredScope(first),
			...(yield* Result.all(Arr.map(rest, requiredScope)))
		]
		if (Arr.dedupe(scopes).length !== scopes.length) {
			return yield* Result.fail(`a scope of ${Arr.join(scopes, " ")} is stated twice`)
		}
		const origin = new URL(declared.uri).origin
		return {
			uri: declared.uri,
			path: path === "" ? "/" : path,
			metadataPath: `${metadataPrefix}${path}`,
			metadataUrl: `${origin}${metadataPrefix}${path}`,
			authorizationServers: [server],
			scopes
		}
	})

/**
 * The resource's metadata document (RFC 9728 §2): `resource`, REQUIRED; `authorization_servers`, which MCP requires to
 * hold at least one; `scopes_supported`; `bearer_methods_supported`, the Authorization header alone (MCP: "Access tokens
 * MUST NOT be included in the URI query string"). Answered with 200 and `application/json` (§3.2), its members all
 * non-empty ("Parameters with zero values MUST be omitted").
 */
export const metadataDocument = (resource: ProtectedResource): Json =>
	jsonObject([
		["resource", resource.uri],
		["authorization_servers", jsonArray(resource.authorizationServers)],
		["scopes_supported", jsonArray(resource.scopes)],
		["bearer_methods_supported", jsonArray(["header"])]
	])

/**
 * Why a bearer challenge is made (RFC 6750 §3.1): `none`, no token was presented (no error code, §3.1: "the resource
 * server SHOULD NOT include an error code"); `invalid_token`, a token refused (expired, revoked, for another resource,
 * malformed); `insufficient_scope`, a grant lacking a scope the resource requires.
 */
export type ChallengeError = "none" | "invalid_token" | "insufficient_scope"

/**
 * The `WWW-Authenticate` value of a challenge at the resource: Bearer, its metadata URL (RFC 9728 §5.1
 * `resource_metadata`), the scopes every grant must hold (RFC 6750 §3 `scope`; MCP: "servers SHOULD include all scopes
 * required for the current operation in a single challenge"), and its error where there is one. Every value is a URL or
 * scope-tokens, which hold no `"` or `\`, so each quoted string is written as is.
 */
export const challenge = (resource: ProtectedResource, error: ChallengeError): string =>
	Arr.join(
		[
			`Bearer resource_metadata="${resource.metadataUrl}"`,
			`scope="${Arr.join(resource.scopes, " ")}"`,
			...(error === "none" ? [] : [`error="${error}"`])
		],
		", "
	)
