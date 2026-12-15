import { type Json, type JsonObject, jsonArray, jsonObject } from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Number as Num, Record as Rec, Result, String as Str } from "effect"
import type { CspSource, McpCsp, McpDocument, McpResource, McpToolUi } from "#edge/generated.ts"
import { canonicalOrigin } from "#edge/oauth/resource.ts"

/** The MCP Apps view's MIME type (ext-apps specification 2026-01-26). */
const appMimeType = "text/html;profile=mcp-app"

/** A resource as an MCP endpoint serves it: its URI, its listing and its contents, each fixed at mount. */
export interface MountedResource {
	readonly kind: McpResource["kind"]
	readonly uri: string
	readonly listing: JsonObject
	readonly contents: Json
}

/**
 * Whether a CSP source is an origin as grizzle reads one (the reading MCP-APPS fixed for compile and serve alike): an
 * https URL of a DNS host, no address, no credentials, no path, query or hash, and no port (443 is https's own), in
 * its canonical spelling.
 */
export const isCspOrigin = (text: string): boolean => {
	const origin = canonicalOrigin(text)
	return (
		Result.isSuccess(origin) && origin.success.port === "" && isDnsHost(origin.success.hostname)
	)
}

const isLdh = (c: string): boolean => (c >= "a" && c <= "z") || (c >= "0" && c <= "9") || c === "-"

/**
 * Whether a host is a DNS name as RFC 1123 spells one: at most 253 characters, at least two labels, each 1 to 63
 * letters, digits or hyphens (lower case, as URL leaves it), no hyphen first or last, and a last label not all digits,
 * so no IPv4 address in any spelling, no empty label, no wildcard, delimiter or quote passes (URL's own host parsing
 * checks neither hyphens nor lengths, and admits `*`, `;`, `,` and `'`).
 */
const isDnsHost = (host: string): boolean => {
	const labels = Str.split(".")(host)
	const last = Arr.lastNonEmpty(labels)
	return (
		host.length <= 253 &&
		labels.length >= 2 &&
		Arr.every(
			labels,
			(label) =>
				Num.between({ minimum: 1, maximum: 63 })(label.length) &&
				Arr.every(Arr.fromIterable(label), isLdh) &&
				!Str.startsWith("-")(label) &&
				!Str.endsWith("-")(label)
		) &&
		!Arr.every(Arr.fromIterable(last), (c) => c >= "0" && c <= "9")
	)
}

/** A resource's URI: `ui://<login>/<name>` for an app, `grizzle://<login>/<name>` for a text. */
const resourceUri = (login: string, resource: McpResource): string =>
	`${resource.kind === "app" ? "ui" : "grizzle"}://${login}/${resource.name}`

/** The fatal UTF-8 reader of a document: a byte order mark is kept, and bytes that are not UTF-8 are refused. */
const utf8Document = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })

/**
 * A document's bytes as the text the edge serves: its base64 read in its one spelling, then its bytes read as UTF-8
 * whole, so the text's UTF-8 is exactly the bytes the build wrote (the JSON answer encodes it back to them); or why
 * not, which is no engine's output.
 */
const documentText = (document: McpDocument): Result.Result<string, string> => {
	const bytes = Result.try({
		try: () => Uint8Array.fromBase64(document.base64),
		catch: () => "is no base64"
	})
	if (Result.isFailure(bytes) || bytes.success.toBase64() !== document.base64) {
		return Result.fail("is no base64 in its one spelling")
	}
	return Result.try({
		try: () => utf8Document.decode(bytes.success),
		catch: () => "is no well-formed UTF-8"
	})
}

/** Whether a text is an HTML5 document: its doctype first, after any whitespace. */
const isHtmlDocument = (html: string): boolean =>
	Str.startsWith("<!doctype html>")(Str.toLowerCase(Str.trimStart(html)))

const lists = ["connectDomains", "resourceDomains", "frameDomains", "baseUriDomains"] as const

/**
 * An app's CSP with its settings bound (`settings`, the mount's): each list's origins, a setting's by its binding, each
 * origin once; or why it cannot be bound: a source that is no origin, a setting the mount leaves unbound, or one bound
 * to no origin.
 */
const boundCsp = (
	app: string,
	csp: McpCsp,
	settings: { readonly [name: string]: string }
): Result.Result<ReadonlyArray<readonly [string, ReadonlyArray<string>]>, string> => {
	const bound: Array<readonly [string, ReadonlyArray<string>]> = []
	for (const list of lists) {
		const origins: Array<string> = []
		for (const source of csp[list]) {
			const origin = originOf(source, settings)
			if (Result.isFailure(origin)) {
				return Result.fail(`app ${app}'s ${list}: ${origin.failure}`)
			}
			if (!origins.includes(origin.success)) {
				origins.push(origin.success)
			}
		}
		bound.push([list, origins])
	}
	return Result.succeed(bound)
}

const originOf = (
	source: CspSource,
	settings: { readonly [name: string]: string }
): Result.Result<string, string> => {
	if (source.kind === "origin") {
		return isCspOrigin(source.origin)
			? Result.succeed(source.origin)
			: Result.fail(`${source.origin} is no origin`)
	}
	const bound = Rec.has(settings, source.name) ? settings[source.name] : undefined
	if (bound === undefined) {
		return Result.fail(`setting ${source.name} is unbound`)
	}
	return isCspOrigin(bound)
		? Result.succeed(bound)
		: Result.fail(`setting ${source.name} is bound to ${bound}, no origin`)
}

/** The settings any app of `resources` names. */
export const namedSettings = (resources: ReadonlyArray<McpResource>): ReadonlySet<string> =>
	new Set(
		Arr.flatMap(resources, (resource) =>
			resource.kind === "app"
				? Arr.flatMap(lists, (list) =>
						Arr.flatMap(resource.csp[list], (source) =>
							source.kind === "setting" ? [source.name] : []
						)
					)
				: []
		)
	)

/**
 * A resource as mounted, its settings bound, its JSON fixed: an app's `_meta.ui` states its bound CSP (its empty lists
 * left out), its permissions (each asked one as `{}`) and its border (`prefersBorder`, left out where the host
 * decides); or why it cannot be mounted (an app whose HTML is no document, a CSP that cannot be bound).
 */
export const mountedResource = (
	login: string,
	resource: McpResource,
	settings: { readonly [name: string]: string }
): Result.Result<MountedResource, string> => {
	const uri = resourceUri(login, resource)
	if (resource.kind === "text") {
		const listing = jsonObject([
			["uri", uri],
			["name", resource.name],
			["mimeType", "text/plain"]
		])
		return Result.succeed({
			kind: "text",
			uri,
			listing,
			contents: jsonArray([
				jsonObject([
					["uri", uri],
					["mimeType", "text/plain"],
					["text", resource.text]
				])
			])
		})
	}
	const html = documentText(resource.html)
	if (Result.isFailure(html)) {
		return Result.fail(`app ${resource.name}'s document ${html.failure}`)
	}
	if (!isHtmlDocument(html.success)) {
		return Result.fail(`app ${resource.name}'s HTML is no HTML5 document`)
	}
	return Result.map(boundCsp(resource.name, resource.csp, settings), (csp) => {
		const permissions = Arr.filter(
			["camera", "microphone", "geolocation", "clipboardWrite"] as const,
			(permission) => resource.permissions[permission]
		)
		const ui = jsonObject([
			[
				"csp",
				jsonObject(
					Arr.flatMap(csp, ([list, origins]) =>
						origins.length === 0 ? [] : [[list, jsonArray(origins)] as const]
					)
				)
			],
			[
				"permissions",
				jsonObject(Arr.map(permissions, (permission) => [permission, jsonObject([])] as const))
			],
			...(resource.border === "host"
				? []
				: [["prefersBorder", resource.border === "visible"] as const])
		])
		const listing = jsonObject([
			["uri", uri],
			["name", resource.name],
			["mimeType", appMimeType],
			["_meta", jsonObject([["ui", ui]])]
		])
		return {
			kind: "app",
			uri,
			listing,
			contents: jsonArray([
				jsonObject([
					["uri", uri],
					["mimeType", appMimeType],
					["text", html.success],
					["_meta", jsonObject([["ui", ui]])]
				])
			])
		}
	})
}

/** A tool's `_meta.ui` (MCP Apps): an app's resource URI and visibility, a viewless tool's visibility, or none. */
export const toolUi = (login: string, ui: McpToolUi): ReadonlyArray<readonly [string, Json]> => {
	switch (ui.kind) {
		case "none":
			return []
		case "app":
			return [
				[
					"_meta",
					jsonObject([
						[
							"ui",
							jsonObject([
								["resourceUri", `ui://${login}/${ui.resource}`],
								["visibility", jsonArray(ui.visibility)]
							])
						]
					])
				]
			]
		case "viewless":
			return [
				["_meta", jsonObject([["ui", jsonObject([["visibility", jsonArray(ui.visibility)]])]])]
			]
	}
}

/** Whether apps may call a tool: MCP Apps' default for a tool of no ui, else its visibility. */
export const appCallable = (ui: McpToolUi): boolean =>
	ui.kind === "none" || Arr.contains(ui.visibility, "app")
