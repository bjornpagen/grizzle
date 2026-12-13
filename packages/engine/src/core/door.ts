/**
 * The names an MCP door reserves among its login's programs (program/workload/mcp.ts): the tool it reads its resources
 * by, and the program its admission read is served as. No program of a door's login takes either, so the door's
 * catalogue (live/catalogue.ts) and its handler (packages/grizzle mcp) tell each apart from the login's tools by its name.
 */

/** The name of the tool a door reads its resources by. */
export const readResourceTool = "read_resource"

/** The name of the program a door's admission read is served as. */
export const admissionProgram = "admission"

/**
 * The media type of an app resource (MCP Apps): an HTML document the host renders as a view in a sandboxed frame, which
 * calls the server's tools back through the host.
 */
export const appMimeType = "text/html;profile=mcp-app"

/**
 * Who a tool with a view serves (MCP Apps `visibility`): the model and the view, the model alone, or the view alone,
 * whose calls the host makes for it and no model sees.
 */
export type McpVisibility = readonly ["model", "app"] | readonly ["model"] | readonly ["app"]

/**
 * The lists of an app's CSP (MCP Apps `McpUiResourceCsp`), in the spec's order: the origins its view connects to,
 * loads images, scripts, styles, fonts and media from, frames, and takes as its base URI.
 */
export const appCspFields = [
	"connectDomains",
	"resourceDomains",
	"frameDomains",
	"baseUriDomains"
] as const

/** A permission an app's view asks its host for (MCP Apps `permissions`). */
export type McpAppPermission = "camera" | "microphone" | "geolocation" | "clipboardWrite"

/** A list of an app's CSP (appCspFields). */
export type AppCspField = (typeof appCspFields)[number]

/**
 * One source a list of an app's CSP states: an origin as written, or a setting, by its name, which the application
 * binds to an origin when its door's handler is built, so an origin fixed per deployment and read from its config (a
 * signed media origin) is no literal of the schema.
 */
export type CspSource =
	| { readonly kind: "origin"; readonly origin: string }
	| { readonly kind: "setting"; readonly name: string }

/** The schemes each list of an app's CSP takes: a connection's `https` or `wss`, every other's `https`. */
const cspSchemes: { readonly [F in AppCspField]: ReadonlyArray<string> } = {
	connectDomains: ["https", "wss"],
	resourceDomains: ["https"],
	frameDomains: ["https"],
	baseUriDomains: ["https"]
}

/** A host's label: one to 63 of `[a-z0-9-]`, neither first nor last a hyphen. */
const isLabel = (label: string): boolean =>
	label.length >= 1 &&
	label.length <= 63 &&
	!label.startsWith("-") &&
	!label.endsWith("-") &&
	Array.from(label).every((c) => (c >= "a" && c <= "z") || (c >= "0" && c <= "9") || c === "-")

/**
 * A port an origin states: one to five digits, no leading zero, 1 to 65535, never 443, every scheme's here default, so
 * one origin has one spelling.
 */
const isPort = (port: string): boolean =>
	port.length >= 1 &&
	port.length <= 5 &&
	!port.startsWith("0") &&
	Array.from(port).every((c) => c >= "0" && c <= "9") &&
	Number(port) <= 65_535 &&
	port !== "443"

/**
 * The longest name DNS carries, in octets of its wire encoding, a length octet before each label and a zero after the
 * last, so a host's text of n characters takes n + 2.
 *
 * @limitKind published
 * @owner IETF
 * @unit octets of a name's DNS wire encoding
 * @scope a CSP origin's host
 * @constraint compile-time constant
 * @source https://www.rfc-editor.org/rfc/rfc1035#section-2.3.4
 * @quote names 255 octets or less
 * @verified 2026-12-13
 */
const nameOctets = 255

/**
 * Whether `labels` name a DNS host: each a label, at most nameOctets in all as DNS encodes it, the last holding a letter, so no address
 * (`1.2.3.4`, `12345`) and no numeric top-level label reads as one.
 */
const isHost = (labels: ReadonlyArray<string>): boolean => {
	const last = labels.at(-1) ?? ""
	return (
		labels.every(isLabel) &&
		labels.join(".").length + 2 <= nameOctets &&
		Array.from(last).some((c) => c >= "a" && c <= "z")
	)
}

/**
 * Whether `text` is an origin the CSP list `field` takes: one of its schemes (cspSchemes), `://`, a host of lower-case
 * labels naming a DNS host (isHost: no address), its first `*` for every subdomain of the rest, and a port other than
 * 443 where one is stated; no path, query, user or fragment. The one reading of an origin, whether a declaration writes it or a setting binds it.
 */
export const isCspOrigin = (text: string, field: AppCspField): boolean => {
	const scheme = cspSchemes[field].find((s) => text.startsWith(`${s}://`))
	if (scheme === undefined) {
		return false
	}
	const authority = text.slice(scheme.length + 3)
	const colon = authority.indexOf(":")
	const host = colon === -1 ? authority : authority.slice(0, colon)
	if (colon !== -1 && !isPort(authority.slice(colon + 1))) {
		return false
	}
	const labels = host.split(".")
	const [first, ...rest] = labels
	return first === "*" ? rest.length >= 2 && isHost(rest) : isHost(labels)
}

/** Whether `name` is a setting's name: a letter, then letters, digits and `_`. */
export const isSettingName = (name: string): boolean =>
	Array.from(name).every(
		(c, i) =>
			(c >= "a" && c <= "z") ||
			(c >= "A" && c <= "Z") ||
			(i > 0 && ((c >= "0" && c <= "9") || c === "_"))
	) && name.length > 0
