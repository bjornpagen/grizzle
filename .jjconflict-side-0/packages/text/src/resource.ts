/**
 * An OAuth protected resource as its declaration states it (RFC 9728): the resource's canonical https URI, the
 * authorization servers that issue its tokens, the scopes every token must hold, and the metadata document's path, which
 * RFC 9728 §3.1 derives from the resource's own. Each URI is read once and refused unless it is already canonical,
 * never rewritten: `https`, a lowercase DNS host whose last label is no number, no userinfo, no port, a path of plain
 * segments with no `.` or `..` segment and no trailing `/`, no query and no fragment. So one resource has one spelling,
 * which a token's `aud`, a challenge's `resource_metadata` and the metadata document's `resource` all compare by its
 * text. It constructs no RegExp and no URL, so a browser runs it as a server does.
 *
 * @see {@link https://www.rfc-editor.org/rfc/rfc9728#section-3.1 | RFC 9728, §3.1 Protected Resource Metadata Request}
 * @see {@link https://www.rfc-editor.org/rfc/rfc6749#section-3.3 | RFC 6749, §3.3 Access Token Scope}
 */

import type { NonEmptyReadonlyArray } from "#text/base/nonempty.ts"
import * as Result from "#text/base/result.ts"

declare const httpsUriBrand: unique symbol

/** A canonical https URI (see the header): minted by `parseHttpsUri` alone, which reads every rule of it. */
export type HttpsUri = string & { readonly [httpsUriBrand]: true }

declare const scopeBrand: unique symbol

/** An OAuth scope token (RFC 6749 §3.3), never `offline_access`: minted by `parseScope` alone. */
export type OAuthScope = string & { readonly [scopeBrand]: true }

/** Why a text is no canonical https URI, by the first rule it breaks, read left to right. */
export type HttpsUriFault =
	| "scheme"
	| "userinfo"
	| "port"
	| "host"
	| "query"
	| "fragment"
	| "segment"
	| "dotSegment"
	| "trailingSlash"

/** Why a text is no scope a resource may require. */
export type ScopeFault = "malformed" | "offlineAccess"

/**
 * A canonical https URI read (parseHttpsUri): itself, its origin (`https://` and its host) and its path, empty for the
 * origin itself, else `/` and its segments.
 */
export interface ParsedHttpsUri {
	readonly uri: HttpsUri
	readonly origin: string
	readonly path: string
}

/** The scheme and the separator every canonical URI starts with. */
const httpsPrefix = "https://"

/** A lowercase ASCII letter or a digit, a DNS label's first and last character. */
const isLabelEnd = (c: string): boolean => (c >= "a" && c <= "z") || (c >= "0" && c <= "9")

/** A DNS label (RFC 1123 §2.1, lowercase): letters, digits and `-`, never first or last. */
const isLabel = (label: string): boolean => {
	const first = label.at(0)
	const last = label.at(-1)
	return (
		first !== undefined &&
		last !== undefined &&
		isLabelEnd(first) &&
		isLabelEnd(last) &&
		Array.from(label).every((c) => isLabelEnd(c) || c === "-")
	)
}

/** An ASCII digit, `0` to `9`. */
const isDigit = (c: string): boolean => c >= "0" && c <= "9"

/** A lowercase hexadecimal digit. */
const isHexDigit = (c: string): boolean => isDigit(c) || (c >= "a" && c <= "f")

/**
 * A label WHATWG's URL parser reads as a number (its "ends in a number checker"): all digits, or `0x` and hex digits.
 * A host whose last label is one is an IPv4 address to every browser and server (`https://0` is `https://0.0.0.0`), so
 * no DNS host ends in one, and one that does is no canonical host.
 */
const isNumberLabel = (label: string): boolean =>
	Array.from(label).every(isDigit) ||
	(label.startsWith("0x") && Array.from(label.slice(2)).every(isHexDigit))

/** An unreserved character of RFC 3986 §2.3, the only character a canonical segment holds. */
const isUnreserved = (c: string): boolean =>
	(c >= "a" && c <= "z") ||
	(c >= "A" && c <= "Z") ||
	(c >= "0" && c <= "9") ||
	c === "-" ||
	c === "." ||
	c === "_" ||
	c === "~"

/** Why a path, empty or `/` and its segments, is no canonical path; none where it is one. */
const pathFault = (path: string): Result.Result<string, HttpsUriFault> => {
	if (path === "") {
		return Result.ok(path)
	}
	if (path.endsWith("/")) {
		return Result.err("trailingSlash")
	}
	for (const segment of path.slice(1).split("/")) {
		if (segment === "." || segment === "..") {
			return Result.err("dotSegment")
		}
		if (segment === "" || !Array.from(segment).every(isUnreserved)) {
			return Result.err("segment")
		}
	}
	return Result.ok(path)
}

/**
 * The one unchecked mint of HttpsUri, for a text parseHttpsUri has read whole: its caller, which reads every rule
 * first, is the proof.
 */
const provedUri: (text: string) => asserts text is HttpsUri = () => undefined

/**
 * `text` read as a canonical https URI (see the header), or the first rule it breaks: its scheme `https`, lowercase;
 * then its authority, up to the first `/`, `?` or `#`, holding no `@` (userinfo) and no `:` (port), and a host of DNS
 * labels joined by `.`, the last no number; then no query and no fragment; then its path.
 */
export const parseHttpsUri = (text: string): Result.Result<ParsedHttpsUri, HttpsUriFault> => {
	if (!text.startsWith(httpsPrefix)) {
		return Result.err("scheme")
	}
	const rest = text.slice(httpsPrefix.length)
	const end = ["/", "?", "#"].reduce((first, c) => {
		const at = rest.indexOf(c)
		return at >= 0 && at < first ? at : first
	}, rest.length)
	const host = rest.slice(0, end)
	if (host.includes("@")) {
		return Result.err("userinfo")
	}
	if (host.includes(":")) {
		return Result.err("port")
	}
	if (!host.split(".").every(isLabel) || isNumberLabel(host.slice(host.lastIndexOf(".") + 1))) {
		return Result.err("host")
	}
	const after = rest.slice(end)
	if (after.includes("?")) {
		return Result.err("query")
	}
	if (after.includes("#")) {
		return Result.err("fragment")
	}
	return Result.map(pathFault(after), (path) => {
		provedUri(text)
		return { uri: text, origin: `${httpsPrefix}${host}`, path }
	})
}

/** The scope a token holds to be refreshed without its person, which a resource never requires. */
const offlineAccess = "offline_access"

/**
 * A scope-token's character (RFC 6749 §3.3): `%x21 / %x23-5B / %x5D-7E`, a visible ASCII character but `"` and `\`.
 */
const isScopeCharacter = (c: string): boolean =>
	c === "!" || (c >= "#" && c <= "[") || (c >= "]" && c <= "~")

/**
 * The one unchecked mint of OAuthScope, for a text parseScope has read whole: its caller, which reads every rule
 * first, is the proof.
 */
const provedScope: (text: string) => asserts text is OAuthScope = () => undefined

/** `text` read as a scope a resource requires (RFC 6749 §3.3), or why it is none. */
export const parseScope = (text: string): Result.Result<OAuthScope, ScopeFault> => {
	if (text === "" || !Array.from(text).every(isScopeCharacter)) {
		return Result.err("malformed")
	}
	if (text === offlineAccess) {
		return Result.err("offlineAccess")
	}
	provedScope(text)
	return Result.ok(text)
}

/**
 * A protected resource read (parseProtectedResource): its canonical URI, its origin and path, the path and URL of its
 * metadata document (RFC 9728 §3.1, `/.well-known/oauth-protected-resource` and the resource's path), its
 * authorization servers and the scopes every token must hold, each once, in their declared order.
 */
export interface ProtectedResource {
	readonly uri: HttpsUri
	readonly origin: string
	readonly path: string
	readonly metadataPath: string
	readonly metadataUrl: HttpsUri
	readonly authorizationServers: NonEmptyReadonlyArray<HttpsUri>
	readonly scopes: NonEmptyReadonlyArray<OAuthScope>
}

/** A protected resource as its declaration states it, each text as written. */
export interface ProtectedResourceInput {
	readonly uri: string
	readonly authorizationServers: NonEmptyReadonlyArray<string>
	readonly scopes: NonEmptyReadonlyArray<string>
}

/**
 * Why a declared protected resource was refused: its URI's fault; a resource at or under the well-known prefix, whose
 * metadata path would be another resource's; an authorization server's URI's fault, at its index; a scope's, at its
 * index; or an authorization server or scope stated twice.
 */
export type ProtectedResourceFault =
	| { readonly kind: "resource"; readonly fault: HttpsUriFault }
	| { readonly kind: "wellKnown" }
	| { readonly kind: "authorizationServer"; readonly at: number; readonly fault: HttpsUriFault }
	| { readonly kind: "authorizationServerTwice"; readonly uri: string }
	| { readonly kind: "scope"; readonly at: number; readonly fault: ScopeFault }
	| { readonly kind: "scopeTwice"; readonly scope: string }

/** The prefix of every well-known URI (RFC 8615), which no resource's path may start at. */
const wellKnown = "/.well-known"

/** The well-known suffix of a protected resource's metadata (RFC 9728 §3.1). */
const metadataSuffix = `${wellKnown}/oauth-protected-resource`

/** The first item stated twice in `items`, by its text; none where each stands once. */
const twice = <A extends string>(items: ReadonlyArray<A>): A | undefined =>
	items.find((item, at) => items.indexOf(item) !== at)

/**
 * Each item of a non-empty list read by `parse`, in order, or the first one's fault with its index: a non-empty list's
 * reading is non-empty.
 */
const eachAt = <A, F>(
	items: NonEmptyReadonlyArray<string>,
	parse: (item: string) => Result.Result<A, F>
): Result.Result<NonEmptyReadonlyArray<A>, { readonly at: number; readonly fault: F }> => {
	const [first, ...rest] = items
	const head = parse(first)
	if (Result.isErr(head)) {
		return Result.err({ at: 0, fault: head.error })
	}
	const read: [A, ...Array<A>] = [head.value]
	for (const [at, item] of rest.entries()) {
		const one = parse(item)
		if (Result.isErr(one)) {
			return Result.err({ at: at + 1, fault: one.error })
		}
		read.push(one.value)
	}
	return Result.ok(read)
}

/**
 * A protected resource's declaration read (ProtectedResource), or the first fault it holds (ProtectedResourceFault):
 * its URI canonical and outside the well-known prefix, each authorization server's URI canonical and stated once, each
 * scope a scope token, never `offline_access`, and stated once. The metadata's path and URL are derived from the
 * resource's, never declared.
 */
export const parseProtectedResource = (
	input: ProtectedResourceInput
): Result.Result<ProtectedResource, ProtectedResourceFault> => {
	const resource = parseHttpsUri(input.uri)
	if (Result.isErr(resource)) {
		return Result.err({ kind: "resource", fault: resource.error })
	}
	const { uri, origin, path } = resource.value
	if (path === wellKnown || path.startsWith(`${wellKnown}/`)) {
		return Result.err({ kind: "wellKnown" })
	}
	const servers = eachAt(input.authorizationServers, (text) =>
		Result.map(parseHttpsUri(text), (read) => read.uri)
	)
	if (Result.isErr(servers)) {
		return Result.err({ kind: "authorizationServer", ...servers.error })
	}
	const server = twice(servers.value)
	if (server !== undefined) {
		return Result.err({ kind: "authorizationServerTwice", uri: server })
	}
	const scopes = eachAt(input.scopes, parseScope)
	if (Result.isErr(scopes)) {
		return Result.err({ kind: "scope", ...scopes.error })
	}
	const scope = twice(scopes.value)
	if (scope !== undefined) {
		return Result.err({ kind: "scopeTwice", scope })
	}
	const metadataPath = `${metadataSuffix}${path}`
	const metadata = parseHttpsUri(`${origin}${metadataPath}`)
	if (Result.isErr(metadata)) {
		return Result.err({ kind: "resource", fault: metadata.error })
	}
	return Result.ok({
		uri,
		origin,
		path,
		metadataPath,
		metadataUrl: metadata.value.uri,
		authorizationServers: servers.value,
		scopes: scopes.value
	})
}
