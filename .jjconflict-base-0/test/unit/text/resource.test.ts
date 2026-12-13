/**
 * An OAuth protected resource's declaration read (packages/text/src/resource.ts): canonical https URIs, scopes, and the
 * metadata document's path RFC 9728 §3.1 derives from the resource's.
 *
 * - Property: over URIs drawn by their parts (a host of one to three DNS labels, the last holding a letter, a path of
 *   none to three unreserved segments), parseHttpsUri reads the text as canonical, its origin and path the parts', and
 *   WHATWG's URL parser reads the same scheme, host and path with no query or fragment; and the text spoiled by any one
 *   rule (the scheme in capitals, a userinfo, a port, a capital in the host, a host ending in a number, a query, a
 *   fragment, a trailing `/`, a `..` segment, an empty segment) is refused by that rule. Oracle: the parts the text was
 *   written from, and WHATWG URL, a second implementation.
 *
 * - Property: over drawn resources (a URI, one or two authorization servers, one to three scope tokens),
 *   parseProtectedResource reads each part as drawn, its metadata path `/.well-known/oauth-protected-resource` and the
 *   resource's path and its metadata URL the origin and that path; and refuses a server or scope stated twice,
 *   `offline_access` among the scopes, and a resource under `/.well-known`, each by its own fault. Oracle: the parts,
 *   and RFC 9728 §3.1's rule.
 *
 * Features: an origin alone, a path, a refusal of each rule, a refused scope, a scope twice, a server twice, a resource
 * under the well-known prefix.
 */

import { parseHttpsUri, parseProtectedResource } from "@bjornpagen/grizzle-text/resource"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { int, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	type ResourceParts,
	resourcePartsGen,
	spoilCount,
	spoiledText,
	type UriParts,
	uriPartsGen,
	uriText
} from "#test/unit/text/resource.fixtures.ts"

type UriFeature = "an origin alone" | "a path" | "a refusal"

/** A URI's parts, and the way its text is spoiled: `spoilCount` for none. */
const uriCaseGen: Gen<{ readonly parts: UriParts; readonly way: number }> = (source) => ({
	parts: source.draw(uriPartsGen),
	way: source.draw(int(0, spoilCount))
})

/** parseHttpsUri reads every canonical URI as its parts and refuses each spoiled one by the rule it breaks. */
export const parseHttpsUriReadsEveryCanonicalUriAsItsPartsAndRefusesEachSpoiledOneByItsRule =
	property.explore(uriCaseGen, {
		needs: {},
		situations: ["an origin alone", "a path", "a refusal"] satisfies ReadonlyArray<
			Reached<UriFeature>
		>,
		check:
			(_, c: Case<UriFeature>) =>
			({ parts, way }) =>
				Effect.sync(() => {
					if (way < spoilCount) {
						const spoiled = spoiledText(parts, way)
						const read = parseHttpsUri(spoiled.text)
						assert.ok(!read.ok, `${spoiled.text} is refused`)
						assert.equal(read.error, spoiled.fault, spoiled.text)
						c.note("a refusal")
						return
					}
					const text = uriText(parts)
					const read = parseHttpsUri(text)
					assert.ok(read.ok, `${text} is canonical`)
					assert.equal<string>(read.value.uri, text, "the URI is its text")
					assert.equal(read.value.origin, `https://${parts.host}`, "its origin")
					assert.equal(read.value.path, parts.path, "its path")
					const url = new URL(text)
					assert.equal(url.protocol, "https:", "WHATWG reads its scheme")
					assert.equal(url.host, parts.host, "WHATWG reads its host")
					assert.equal(url.pathname, parts.path === "" ? "/" : parts.path, "WHATWG reads its path")
					assert.equal(url.search, "", "WHATWG reads no query")
					assert.equal(url.hash, "", "WHATWG reads no fragment")
					c.note(parts.path === "" ? "an origin alone" : "a path")
				}),
		oracle: {
			kind: "second-implementation",
			name: "the parts each text is written from, and WHATWG URL"
		},
		budget: { floor: 300, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/text/src/resource.ts",
				original: '\tif (path.endsWith("/")) {\n\t\treturn Result.err("trailingSlash")\n\t}\n',
				replacement: "",
				why: "A trailing slash is read as an empty last segment, not as its own rule."
			},
			{
				file: "packages/text/src/resource.ts",
				original: '\tif (host.includes(":")) {\n\t\treturn Result.err("port")\n\t}\n',
				replacement: "",
				why: "A port is read as part of the host, so a resource stated with :443 is refused as a host."
			},
			{
				file: "packages/text/src/resource.ts",
				original: '\tif (after.includes("#")) {\n\t\treturn Result.err("fragment")\n\t}\n',
				replacement: "",
				why: "A fragment is admitted into the path's text."
			},
			{
				file: "packages/text/src/resource.ts",
				original: ' || isNumberLabel(host.slice(host.lastIndexOf(".") + 1))',
				replacement: "",
				why: "A host ending in a number, which WHATWG reads as an IPv4 address, is admitted as a DNS host."
			}
		]
	})

type ResourceFeature =
	| "read"
	| "a refused scope"
	| "a scope twice"
	| "a server twice"
	| "under the well-known prefix"

/** A resource's parts, and the way its declaration is spoiled: 0 for none. */
const resourceCaseGen: Gen<{ readonly parts: ResourceParts; readonly way: number }> = (source) => ({
	parts: source.draw(resourcePartsGen),
	way: source.draw(int(0, 4))
})

/** The declaration of a resource's parts spoiled the `way`-th way, and the fault kind it is refused by, none for 0. */
const declared = (
	parts: ResourceParts,
	way: number
): {
	readonly input: Parameters<typeof parseProtectedResource>[0]
	readonly refused: ResourceFeature
} => {
	const [server, ...servers] = Arr.map(parts.servers, uriText)
	const [scope, ...scopes] = parts.scopes
	const uri = uriText(parts.resource)
	const base = {
		uri,
		authorizationServers: [server ?? uri, ...servers] as const,
		scopes: [scope ?? "profile", ...scopes] as const
	}
	switch (way) {
		case 1:
			return {
				input: { ...base, scopes: [...base.scopes, "offline_access"] },
				refused: "a refused scope"
			}
		case 2:
			return {
				input: { ...base, scopes: [...base.scopes, base.scopes[0]] },
				refused: "a scope twice"
			}
		case 3:
			return {
				input: {
					...base,
					authorizationServers: [...base.authorizationServers, base.authorizationServers[0]]
				},
				refused: "a server twice"
			}
		case 4:
			return {
				input: { ...base, uri: `https://${parts.resource.host}/.well-known${parts.resource.path}` },
				refused: "under the well-known prefix"
			}
		default:
			return { input: base, refused: "read" }
	}
}

/** The fault kind each refusal of a resource's declaration is read by. */
const faultKinds = {
	read: "none",
	"a refused scope": "scope",
	"a scope twice": "scopeTwice",
	"a server twice": "authorizationServerTwice",
	"under the well-known prefix": "wellKnown"
} as const

/** Whether a list of texts states one twice. */
const statesTwice = (texts: ReadonlyArray<string>): boolean => new Set(texts).size < texts.length

/**
 * parseProtectedResource reads each drawn resource as drawn, its metadata at the path RFC 9728 derives, and refuses each
 * spoiled declaration by its own fault.
 */
export const parseProtectedResourceReadsEachResourceAndDerivesItsMetadataPath = property.explore(
	resourceCaseGen,
	{
		needs: {},
		situations: [
			"read",
			"a refused scope",
			"a scope twice",
			"a server twice",
			"under the well-known prefix"
		] satisfies ReadonlyArray<Reached<ResourceFeature>>,
		check:
			(_, c: Case<ResourceFeature>) =>
			({ parts, way }) =>
				Effect.sync(() => {
					const { input, refused } = declared(parts, way)
					const read = parseProtectedResource(input)
					const drawnTwice =
						statesTwice(parts.scopes) || statesTwice(Arr.map(parts.servers, uriText))
					if (refused !== "read") {
						assert.ok(!read.ok, `the declaration ${refused} is refused`)
						if (!drawnTwice || refused === "under the well-known prefix") {
							assert.equal(read.error.kind, faultKinds[refused], "by its own fault")
						}
						c.note(refused)
						return
					}
					if (drawnTwice) {
						assert.ok(!read.ok, "a declaration stating a part twice is refused")
						return
					}
					assert.ok(read.ok, "the declaration is read")
					const { path, host } = parts.resource
					assert.equal<string>(read.value.uri, input.uri, "its URI")
					assert.equal(
						read.value.metadataPath,
						`/.well-known/oauth-protected-resource${path}`,
						"its metadata path, RFC 9728 §3.1's"
					)
					assert.equal<string>(
						read.value.metadataUrl,
						`https://${host}/.well-known/oauth-protected-resource${path}`,
						"its metadata URL"
					)
					assert.deepEqual(
						Arr.map(read.value.scopes, (scope): string => scope),
						[...input.scopes],
						"its scopes"
					)
					assert.deepEqual(
						Arr.map(read.value.authorizationServers, (server): string => server),
						[...input.authorizationServers],
						"its authorization servers"
					)
					c.note("read")
				}),
		oracle: { kind: "specification", name: "the drawn parts and RFC 9728 §3.1's metadata path" },
		budget: { floor: 300, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/text/src/resource.ts",
				original: "\tconst metadataPath = `",
				replacement: "\tconst metadataPath = metadataSuffix // `",
				why: "The metadata path drops the resource's own path, so two resources of one host share one document."
			},
			{
				file: "packages/text/src/resource.ts",
				original: '\tif (text === offlineAccess) {\n\t\treturn Result.err("offlineAccess")\n\t}\n',
				replacement: "",
				why: "A resource may require offline_access, which asks every token to outlive its person's session."
			},
			{
				file: "packages/text/src/resource.ts",
				original: "\tconst scope = twice(scopes.value)",
				replacement: "\tconst scope = twice([])",
				why: "A scope stated twice is admitted."
			}
		]
	}
)
