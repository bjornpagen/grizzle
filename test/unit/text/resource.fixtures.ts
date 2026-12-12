/** What resource.test.ts reads: canonical https URIs drawn by their parts, each spoiled by at most one broken rule. */

import type { HttpsUriFault } from "@bjornpagen/grizzle-text/resource"
import { array, characterOf, type Gen, int, string } from "@bjornpagen/testing/gen"
import { Array as Arr, String as Str } from "effect"

/** A text's code points, each whole, a roster the fixture writes and never leaves empty. */
const codePoints = (text: string): Arr.NonEmptyReadonlyArray<string> => {
	const points = Arr.fromIterable(text)
	if (!Arr.isReadonlyArrayNonEmpty(points)) {
		throw new Error("a roster of at least one character")
	}
	return points
}

/** A DNS label's characters: lowercase letters and digits, the only ones a label may start or end with. */
const labelEnds = codePoints("abcz09")

/** The characters a drawn segment is made of: unreserved ones of every class, a dot among them. */
const segmentCharacters = codePoints("aZ09-._~")

/** A scope token's characters: `!`, `#`, a letter, a digit, `[`, `]`, `~` and `_`, never `"`, `\` or a space. */
const scopeCharacters = codePoints("!#aZ09[]~_")

/** A DNS label: one to five of its end characters, an inner `-` where it is three or more long. */
const labelGen: Gen<string> = (source) => {
	const label = source.draw(string(characterOf(labelEnds), { min: 1, max: 5 }))
	return label.length >= 3 && source.draw(int(0, 1)) === 0
		? `${Str.slice(0, 1)(label)}-${Str.slice(2)(label)}`
		: label
}

/**
 * A host's last label: a DNS label holding a letter, as a label of digits alone ends the host in a number, which WHATWG
 * reads as an IPv4 address.
 */
const lastLabelGen: Gen<string> = (source) => {
	const label = source.draw(labelGen)
	return Arr.every(Arr.fromIterable(label), (c) => c >= "0" && c <= "9") ? `${label}a` : label
}

/** A segment of one to four unreserved characters that is no dot segment. */
const segmentGen: Gen<string> = (source) => {
	const segment = source.draw(string(characterOf(segmentCharacters), { min: 1, max: 4 }))
	return segment === "." || segment === ".." ? `${segment}x` : segment
}

/**
 * A canonical https URI's parts: its host, one to three labels, the last holding a letter, and its path, none to three
 * segments.
 */
export interface UriParts {
	readonly host: string
	readonly path: string
}

export const uriPartsGen: Gen<UriParts> = (source) => ({
	host: Arr.join(
		Arr.append(source.draw(array(labelGen, { min: 0, max: 2 })), source.draw(lastLabelGen)),
		"."
	),
	path: Arr.join(
		Arr.map(source.draw(array(segmentGen, { min: 0, max: 3 })), (segment) => `/${segment}`),
		""
	)
})

/** The text of a URI's parts, as its one canonical spelling. */
export const uriText = (parts: UriParts): string => `https://${parts.host}${parts.path}`

/**
 * One rule a URI's text is spoiled by, the fault it breaks with, and the text spoiled: the scheme spelled in capitals,
 * a userinfo, a port, a capital in the host, a host ending in a number, a query, a fragment, a trailing `/`, a `..`
 * segment, an empty segment.
 */
interface Spoiled {
	readonly fault: HttpsUriFault
	readonly text: string
}

/** The number of ways a text is spoiled (spoiledText), each a rule of its own. */
export const spoilCount = 10

/** The canonical text of `parts` spoiled the `way`-th way (Spoiled), counted from 0. */
export const spoiledText = (parts: UriParts, way: number): Spoiled => {
	const { host, path } = parts
	switch (way) {
		case 0:
			return { fault: "scheme", text: `HTTPS://${host}${path}` }
		case 1:
			return { fault: "userinfo", text: `https://user@${host}${path}` }
		case 2:
			return { fault: "port", text: `https://${host}:443${path}` }
		case 3:
			return { fault: "host", text: `https://${Str.toUpperCase(host)}Q${path}` }
		case 4:
			return { fault: "query", text: `https://${host}${path}?q` }
		case 5:
			return { fault: "fragment", text: `https://${host}${path}#f` }
		case 6:
			return { fault: "trailingSlash", text: `https://${host}${path}/` }
		case 7:
			return { fault: "dotSegment", text: `https://${host}${path}/../x` }
		case 8:
			return { fault: "host", text: `https://${host}.0x1f${path}` }
		default:
			return { fault: "segment", text: `https://${host}${path}//x` }
	}
}

/** A scope token of one to six of its characters. */
const scopeGen: Gen<string> = string(characterOf(scopeCharacters), { min: 1, max: 6 })

/** A protected resource's parts: its own URI's, one or two authorization servers' and one to three scopes. */
export interface ResourceParts {
	readonly resource: UriParts
	readonly servers: ReadonlyArray<UriParts>
	readonly scopes: ReadonlyArray<string>
}

export const resourcePartsGen: Gen<ResourceParts> = (source) => ({
	resource: source.draw(uriPartsGen),
	servers: source.draw(array(uriPartsGen, { min: 1, max: 2 })),
	scopes: source.draw(array(scopeGen, { min: 1, max: 3 }))
})
