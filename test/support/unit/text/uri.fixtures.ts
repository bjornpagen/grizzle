/**
 * What URI reference resolution's properties read: RFC 3986 §5.4's examples, and drawn bases and references, which the
 * host's resolver (uri.test.ts) and the library function's SQL (test/pg/compute/resolve-reference.test.ts) are held to
 * RFC 3986 read by other means over (test/support/oracle/evaluate/uri.ts); and drawn percent-encoded paths, whose
 * decoded path the host's decodedPath (uri.test.ts) and the library function's SQL
 * (test/pg/compute/decoded-path.test.ts) are held to.
 */

import { array, element, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { Array as Arr, Option, String as Str } from "effect"
import { decodedPathOf, partsOf } from "#test/support/oracle/evaluate/uri.ts"

export type UriFeature =
	| "a reference with a scheme"
	| "a reference with an authority"
	| "a reference with an empty path"
	| "a reference with an absolute path"
	| "a reference with a relative path"
	| "a dot segment"
	| "a .. past the root"
	| "an undefined query against a base's"
	| "the RFC's example base"
	| "a percent-encoded dot"
	| "a .. after a dot-led empty segment"

/** The RFC's example base (§5.4). */
const rfcBase = "http://a/b/c/d;p?q"

/**
 * RFC 3986 §5.4's 42 examples, each a reference against the example base and its target: §5.4.1's 23 normal ones and
 * §5.4.2's 19 abnormal ones, the last the strict resolver's reading of a reference that states the base's own scheme.
 *
 * @see {@link https://www.rfc-editor.org/rfc/rfc3986#section-5.4 | RFC 3986, §5.4 Reference Resolution Examples}
 */
const examples: Arr.NonEmptyReadonlyArray<readonly [reference: string, target: string]> = [
	["g:h", "g:h"],
	["g", "http://a/b/c/g"],
	["./g", "http://a/b/c/g"],
	["g/", "http://a/b/c/g/"],
	["/g", "http://a/g"],
	["//g", "http://g"],
	["?y", "http://a/b/c/d;p?y"],
	["g?y", "http://a/b/c/g?y"],
	["#s", "http://a/b/c/d;p?q#s"],
	["g#s", "http://a/b/c/g#s"],
	["g?y#s", "http://a/b/c/g?y#s"],
	[";x", "http://a/b/c/;x"],
	["g;x", "http://a/b/c/g;x"],
	["g;x?y#s", "http://a/b/c/g;x?y#s"],
	["", "http://a/b/c/d;p?q"],
	[".", "http://a/b/c/"],
	["./", "http://a/b/c/"],
	["..", "http://a/b/"],
	["../", "http://a/b/"],
	["../g", "http://a/b/g"],
	["../..", "http://a/"],
	["../../", "http://a/"],
	["../../g", "http://a/g"],
	["../../../g", "http://a/g"],
	["../../../../g", "http://a/g"],
	["/./g", "http://a/g"],
	["/../g", "http://a/g"],
	["g.", "http://a/b/c/g."],
	[".g", "http://a/b/c/.g"],
	["g..", "http://a/b/c/g.."],
	["..g", "http://a/b/c/..g"],
	["./../g", "http://a/b/g"],
	["./g/.", "http://a/b/c/g/"],
	["g/./h", "http://a/b/c/g/h"],
	["g/../h", "http://a/b/c/h"],
	["g;x=1/./y", "http://a/b/c/g;x=1/y"],
	["g;x=1/../y", "http://a/b/c/y"],
	["g?y/./x", "http://a/b/c/g?y/./x"],
	["g?y/../x", "http://a/b/c/g?y/../x"],
	["g#s/./x", "http://a/b/c/g#s/./x"],
	["g#s/../x", "http://a/b/c/g#s/../x"],
	["http:g", "http:g"]
]

export const rfcExamples: Arr.NonEmptyReadonlyArray<{
	readonly base: string
	readonly reference: string
	readonly target: string
}> = Arr.map(examples, ([reference, target]) => ({ base: rfcBase, reference, target }))

/** A path's segment: empty, a dot segment, a name, a name of dots, or percent-encoded dots, which are no dot segment. */
const segment = element([
	"",
	".",
	"..",
	"g",
	"g;x",
	"h",
	"g.",
	"..g",
	"%2E",
	"%2E%2E",
	".%2e"
] as const)

/**
 * A path of up to four drawn segments, `/` between them, absolute or relative, or a relative one a `.` or `..` leads
 * before an empty segment, which the RFC's walk writes as a root (`.//..`).
 */
const pathGen: Gen<string> = weighted([
	[
		3,
		(source) => {
			const segments = Arr.join(source.draw(array(segment, { min: 0, max: 4 })), "/")
			return source.draw(element([false, true])) ? `/${segments}` : segments
		}
	],
	[
		1,
		(source) =>
			`${source.draw(element([".", ".."] as const))}//${Arr.join(source.draw(array(segment, { min: 1, max: 3 })), "/")}`
	]
])

/**
 * Whether a relative path's leading `.` and `..` segments stand before an empty one, and a later `..` steps back up
 * from it: the depth over the segments after it, the empty one a step down, reaches it again.
 */
const dotLedEmptyThenUp = (path: string): boolean => {
	let rest = path
	let led = false
	for (;;) {
		const dots = Str.startsWith("./")(rest) ? 2 : Str.startsWith("../")(rest) ? 3 : 0
		if (dots === 0) {
			break
		}
		rest = Str.slice(dots)(rest)
		led = true
	}
	if (!led || !Str.startsWith("/")(rest)) {
		return false
	}
	let depth = 1
	for (const segment of Str.split(Str.slice(1)(rest), "/")) {
		depth += segment === ".." ? -1 : segment === "." ? 0 : 1
		if (depth === 0) {
			return true
		}
	}
	return false
}

/** A base: the RFC's own, or a drawn absolute URI. */
const baseGen: Gen<string> = weighted([
	[1, element([rfcBase] as const)],
	[
		3,
		(source) =>
			`${source.draw(element(["http", "foo"] as const))}:${source.draw(element(["//a", "//a:80", "//", ""] as const))}${source.draw(pathGen)}${source.draw(element(["", "?q", "?"] as const))}`
	]
])

/** One component of a reference: stated as one of `stated`, or not, three times in four. */
const component = (stated: Arr.NonEmptyReadonlyArray<string>): Gen<string> =>
	weighted([
		[3, element([""] as const)],
		[1, element(stated)]
	])

const schemeGen = component(["g:", "http:"])
const authorityGen = component(["//g", "//"])
const queryGen = component(["?y", "?"])
const fragmentGen = component(["#s", "#"])

/** A reference: each component stated or not. */
const referenceGen: Gen<string> = (source) =>
	Arr.join(
		[
			source.draw(schemeGen),
			source.draw(authorityGen),
			source.draw(pathGen),
			source.draw(queryGen),
			source.draw(fragmentGen)
		],
		""
	)

/** The situations a reference against a base reaches, read from their texts. */
export const referenceFeatures = (base: string, reference: string): ReadonlyArray<UriFeature> => {
	const r = partsOf(reference)
	const reached: ReadonlyArray<readonly [UriFeature, boolean]> = [
		["a reference with a scheme", r.scheme !== undefined],
		["a reference with an authority", r.scheme === undefined && r.authority !== undefined],
		[
			"a reference with an empty path",
			r.scheme === undefined && r.authority === undefined && r.path === ""
		],
		["a reference with an absolute path", Str.startsWith("/")(r.path)],
		["a reference with a relative path", r.path !== "" && !Str.startsWith("/")(r.path)],
		["a dot segment", Str.includes("./")(reference) || Str.endsWith(".")(r.path)],
		["a .. past the root", Str.includes("../..")(reference) || Str.startsWith("/..")(r.path)],
		["an undefined query against a base's", r.query === undefined && Str.includes("?")(base)],
		["the RFC's example base", base === rfcBase],
		["a percent-encoded dot", Str.includes("%2")(reference) || Str.includes("%2")(base)],
		["a .. after a dot-led empty segment", r.scheme !== undefined && dotLedEmptyThenUp(r.path)]
	]
	return Arr.flatMap(reached, ([f, holds]) => (holds ? [f] : []))
}

/** A case: a base, a reference, and the situations it reaches. */
export const referenceCaseGen: Gen<{
	readonly base: string
	readonly reference: string
	readonly features: ReadonlyArray<UriFeature>
}> = (source) => {
	const base = source.draw(baseGen)
	const reference = source.draw(referenceGen)
	return { base, reference, features: referenceFeatures(base, reference) }
}

/** What a token of a written path is, which the situations a case reaches read. */
type TokenKind =
	| "literal"
	| "escape"
	| "wide escape"
	| "ill-formed"
	| "broken run"
	| "escaped slash"
	| "escaped NUL"
	| "written dots"
	| "stray percent"

interface Token {
	readonly kind: TokenKind
	readonly text: string
}

/** Characters written as themselves: a letter, a slash, a dot, a space, é, a character beyond the BMP and a `?`. */
const literals = ["a", "/", ".", " ", "é", "😀", "?"] as const

/** Code points written as escapes of their UTF-8: one to four octets, the ends of each width among them. */
const escaped = [
	0x20, 0x41, 0x2e, 0x7f, 0x80, 0xe9, 0x7ff, 0x800, 0x20ac, 0xfffd, 0x10000, 0x1f600, 0x10ffff
] as const

/**
 * Octets that spell no UTF-8: a lone continuation, truncated leads of each width, overlong forms of each width, a
 * surrogate, past U+10FFFF and octets no UTF-8 holds.
 */
const illFormed = [
	"%80",
	"%BF",
	"%C3",
	"%E2%82",
	"%F0%9F%98",
	"%C0%80",
	"%C1%BF",
	"%E0%80%80",
	"%E0%9F%BF",
	"%ED%A0%80",
	"%F0%80%80%80",
	"%F0%8F%BF%BF",
	"%F4%90%80%80",
	"%F5%80%80%80",
	"%FF"
] as const

/** A lead escape and the continuation escapes it needs, a literal between them, which ends the lead's run. */
const brokenRuns = ["%C3a%A9", "%E2%82a%AC", "%F0%9F/%98%80"] as const

/** A `%` that begins no `%HH`: at the end, before one digit, or before no hex digit. */
const strays = ["%", "%4", "%zz", "%G1"] as const

/** Segments of dots alone with one written `%2E`, each between slashes. */
const dotted = ["/%2E/", "/%2e/", "/.%2E/", "/%2E%2E/"] as const

/** An octet as `%HH`, its hex digits upper or lower case. */
const escapeOf = (octet: number, lower: boolean): string => {
	const hex = Str.padStart(2, "0")(octet.toString(16))
	return `%${lower ? hex : Str.toUpperCase(hex)}`
}

/** A code point's UTF-8 octets, as `TextEncoder` writes them. */
const octetsOf = (point: number): ReadonlyArray<number> =>
	Arr.fromIterable(new TextEncoder().encode(String.fromCodePoint(point)))

/** A token that spells its own characters: a literal, or an escape of a code point's UTF-8. */
const plainGen: Gen<Token> = weighted<Token>([
	[1, (s) => ({ kind: "literal", text: s.draw(element(literals)) })],
	[
		1,
		(s) => {
			const point = s.draw(element(escaped))
			const lower = s.draw(element([false, true]))
			return {
				kind: point > 0xffff ? "wide escape" : "escape",
				text: Arr.join(
					Arr.map(octetsOf(point), (o) => escapeOf(o, lower)),
					""
				)
			}
		}
	]
])

/** A token RFC 3986 gives the path no decoding for, most often octets that are no UTF-8. */
const refusedGen: Gen<Token> = weighted<Token>([
	[4, (s) => ({ kind: "ill-formed", text: s.draw(element(illFormed)) })],
	[2, (s) => ({ kind: "broken run", text: s.draw(element(brokenRuns)) })],
	[1, (s) => ({ kind: "escaped slash", text: s.draw(element(["%2F", "%2f"])) })],
	[1, () => ({ kind: "escaped NUL", text: "%00" })],
	[1, (s) => ({ kind: "written dots", text: s.draw(element(dotted)) })],
	[1, (s) => ({ kind: "stray percent", text: s.draw(element(strays)) })]
])

/** A written path: its tokens, up to five plain ones and, half the time, one refused token among them. */
export interface DrawnPath {
	readonly tokens: ReadonlyArray<Token>
}

/** A path's text, its tokens in order. */
export const pathTextOf = (path: DrawnPath): string =>
	Arr.join(
		Arr.map(path.tokens, (t) => t.text),
		""
	)

/** A written path drawn: up to five plain tokens and, half the time, one refused token at a drawn place among them. */
export const encodedPathGen: Gen<DrawnPath> = (s) => {
	const plain = s.draw(array(plainGen, { min: 0, max: 5 }))
	if (!s.draw(element([false, true]))) {
		return { tokens: plain }
	}
	const at = s.draw(int(0, plain.length))
	return { tokens: [...plain.slice(0, at), s.draw(refusedGen), ...plain.slice(at)] }
}

export type PathFeature =
	| "the empty path"
	| "a path decoded"
	| "an escape beyond the BMP decoded"
	| "an escape run broken by a literal"
	| "ill-formed UTF-8 refused"
	| "an escaped slash refused"
	| "an escaped NUL refused"
	| "a written dot segment refused"
	| "a stray percent refused"

/** The situations a drawn path reaches, by whether the oracle decodes it (decodedPathOf). */
export const drawnPathFeatures = (path: DrawnPath): ReadonlyArray<PathFeature> => {
	const kinds = new Set(Arr.map(path.tokens, (t) => t.kind))
	const decoded = Option.isSome(decodedPathOf(pathTextOf(path)))
	return [
		...(path.tokens.length === 0 ? ["the empty path" as const] : []),
		...(decoded ? ["a path decoded" as const] : []),
		...(decoded && kinds.has("wide escape") ? ["an escape beyond the BMP decoded" as const] : []),
		...(kinds.has("broken run") ? ["an escape run broken by a literal" as const] : []),
		...(kinds.has("ill-formed") && !decoded ? ["ill-formed UTF-8 refused" as const] : []),
		...(kinds.has("escaped slash") ? ["an escaped slash refused" as const] : []),
		...(kinds.has("escaped NUL") ? ["an escaped NUL refused" as const] : []),
		...(kinds.has("written dots") ? ["a written dot segment refused" as const] : []),
		...(kinds.has("stray percent") && !decoded ? ["a stray percent refused" as const] : [])
	]
}
