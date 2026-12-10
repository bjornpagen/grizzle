/**
 * URI reference resolution as RFC 3986 states it (§5.2): a reference read against a base URI gives its target, the
 * reference's components where it states them and the base's where it does not, its path merged with the base's and
 * its dot segments removed, then recomposed (§5.3). It is the strict resolver: a reference with a scheme is that
 * scheme's, even the base's own. Every step is the RFC's pseudocode, by its names, over a string read by its own scan
 * of the components Appendix B's expression splits a reference into, so it constructs no RegExp and runs wherever
 * JavaScript does, a browser included. Beside it, resolution within a base (resolveWithin): the same resolution, which
 * answers a reference whose `..` segments climb past its path's root, where the RFC clamps them at it, as above the base;
 * and the path a percent-encoded path spells (decodedPath, §2.1 and §2.5), the host's twin of the library function the
 * engine installs for r.decodedPath, which is held to it.
 *
 * @see {@link https://www.rfc-editor.org/rfc/rfc3986#section-5.2 | RFC 3986, §5.2 Relative Resolution}
 */

import { utf8Text } from "#text/decode.ts"

/**
 * A component a reference may leave out (§5.2.1): stated, its text, or unstated, which the resolver tells apart from one
 * stated empty, as `?` and `#` with nothing after them state one.
 */
type Part = { readonly kind: "stated"; readonly text: string } | { readonly kind: "unstated" }

const unstated: Part = { kind: "unstated" }

const stated = (text: string): Part => ({ kind: "stated", text })

/** A part as recomposition writes it (§5.3): its text between `before` and `after`, or nothing where it is unstated. */
const written = (part: Part, before: string, after: string): string =>
	part.kind === "stated" ? `${before}${part.text}${after}` : ""

/** A reference's five components (§3, as Appendix B splits them), its path always stated, the rest Parts. */
interface Components {
	readonly scheme: Part
	readonly authority: Part
	readonly path: string
	readonly query: Part
	readonly fragment: Part
}

/**
 * The components of a reference, split as Appendix B's expression splits it,
 * `^(([^:/?#]+):)?(//([^/?#]*))?([^?#]*)(\?([^#]*))?(#(.*))?`: a scheme of no `:`, `/`, `?` or `#` before the first `:`,
 * an authority after `//` up to the next `/`, `?` or `#`, the path up to `?` or `#`, the query after `?` up to `#` and
 * the fragment after `#`. Every string splits so.
 */
const componentsOf = (reference: string): Components => {
	const hash = reference.indexOf("#")
	const fragment = hash < 0 ? unstated : stated(reference.slice(hash + 1))
	const beforeFragment = hash < 0 ? reference : reference.slice(0, hash)
	const mark = beforeFragment.indexOf("?")
	const query = mark < 0 ? unstated : stated(beforeFragment.slice(mark + 1))
	const hierarchical = mark < 0 ? beforeFragment : beforeFragment.slice(0, mark)
	const colon = hierarchical.indexOf(":")
	let firstDelimiter = hierarchical.length
	for (const delimiter of ["/", "?", "#"]) {
		const at = hierarchical.indexOf(delimiter)
		if (at >= 0 && at < firstDelimiter) {
			firstDelimiter = at
		}
	}
	const schemed = colon > 0 && colon < firstDelimiter
	const scheme = schemed ? stated(hierarchical.slice(0, colon)) : unstated
	const afterScheme = schemed ? hierarchical.slice(colon + 1) : hierarchical
	if (!afterScheme.startsWith("//")) {
		return { scheme, authority: unstated, path: afterScheme, query, fragment }
	}
	const slash = afterScheme.indexOf("/", 2)
	const end = slash < 0 ? afterScheme.length : slash
	return {
		scheme,
		authority: stated(afterScheme.slice(2, end)),
		path: afterScheme.slice(end),
		query,
		fragment
	}
}

/**
 * A path with its dot segments removed (`walked`): the path remove_dot_segments gives, and how many of its `..` segments
 * climbed past its root, each one that found no segment before it to remove, which the RFC drops.
 */
interface Walked {
	readonly path: string
	readonly climbed: number
}

/**
 * remove_dot_segments (§5.2.4): the path's `.` and `..` segments interpreted and removed, by the RFC's own loop over
 * an input buffer and an output buffer, steps A to E, counting each `..` that steps up past no segment: a leading
 * `../` or `..` (steps A and D, which only a relative path's start meets, no segment yet passed), or a `/../` or `/..`
 * (step C) with no segment passed and not yet stepped up from. The segments passed are counted (`depth`), not read
 * from the output, which cannot tell them: a relative path that step A leaves at a `/` holds an empty segment before
 * it, which the RFC's output writes as no segment and its `/` as a root (`.//..` passes the empty segment and steps
 * back up from it, a walk that climbs nothing). Only a literal `.` or `..` is a dot segment, `%2E` and `%2E%2E` none.
 */
const walked = (path: string): Walked => {
	let input = path
	let output = ""
	let climbed = 0
	let depth = 0
	/** The output with its last segment removed, a step up from the last segment passed, or a climb past none. */
	const up = (): string => {
		if (depth === 0) {
			climbed += 1
		} else {
			depth -= 1
		}
		return output.slice(0, Math.max(0, output.lastIndexOf("/")))
	}
	/** A leading `../` or `./` removed (step A), the empty segment it leaves before a `/` passed. */
	const leading = (dots: number): void => {
		input = input.slice(dots + 1)
		if (input.startsWith("/")) {
			depth += 1
		}
	}
	while (input.length > 0) {
		if (input.startsWith("../")) {
			leading(2)
			climbed += 1
		} else if (input.startsWith("./")) {
			leading(1)
		} else if (input.startsWith("/./")) {
			input = input.slice(2)
		} else if (input === "/.") {
			input = "/"
		} else if (input.startsWith("/../")) {
			input = input.slice(3)
			output = up()
		} else if (input === "/..") {
			input = "/"
			output = up()
		} else if (input === "..") {
			input = ""
			climbed += 1
		} else if (input === ".") {
			input = ""
		} else {
			const next = input.indexOf("/", input.startsWith("/") ? 1 : 0)
			const end = next < 0 ? input.length : next
			output += input.slice(0, end)
			input = input.slice(end)
			depth += 1
		}
	}
	return { path: output, climbed }
}

/** remove_dot_segments (§5.2.4): the path's `.` and `..` segments interpreted and removed (`walked`). */
export const removeDotSegments = (path: string): string => walked(path).path

/** merge (§5.2.3): a relative path against the base's, after the base's last `/`, or after `/` for an empty one. */
const merge = (base: Components, path: string): string => {
	if (base.authority.kind === "stated" && base.path === "") {
		return `/${path}`
	}
	const slash = base.path.lastIndexOf("/")
	return slash < 0 ? path : `${base.path.slice(0, slash + 1)}${path}`
}

/** Component recomposition (§5.3). */
const recomposed = (t: Components): string =>
	`${written(t.scheme, "", ":")}${written(t.authority, "//", "")}${t.path}${written(t.query, "?", "")}${written(t.fragment, "#", "")}`

/**
 * The target of `reference` resolved against `base` (§5.2.2, Transform References, strict), and how many `..` segments
 * of the path its dot segments were removed from climbed past that path's root (`walked`), none where no path is
 * walked: the RFC's pseudocode, each branch its own.
 */
const resolution = (
	base: string,
	reference: string
): { readonly target: string; readonly climbed: number } => {
	const b = componentsOf(base)
	const r = componentsOf(reference)
	if (r.scheme.kind === "stated") {
		const path = walked(r.path)
		return { target: recomposed({ ...r, path: path.path }), climbed: path.climbed }
	}
	if (r.authority.kind === "stated") {
		const path = walked(r.path)
		return {
			target: recomposed({ ...r, scheme: b.scheme, path: path.path }),
			climbed: path.climbed
		}
	}
	if (r.path === "") {
		return {
			target: recomposed({
				scheme: b.scheme,
				authority: b.authority,
				path: b.path,
				query: r.query.kind === "stated" ? r.query : b.query,
				fragment: r.fragment
			}),
			climbed: 0
		}
	}
	const path = walked(r.path.startsWith("/") ? r.path : merge(b, r.path))
	return {
		target: recomposed({
			scheme: b.scheme,
			authority: b.authority,
			path: path.path,
			query: r.query,
			fragment: r.fragment
		}),
		climbed: path.climbed
	}
}

/**
 * The target of `reference` resolved against `base` (§5.2.2, Transform References, strict), recomposed, every `..` that
 * climbs past its path's root dropped, as the RFC states.
 */
export const resolveReference = (base: string, reference: string): string =>
	resolution(base, reference).target

/**
 * A reference resolved within its base: `Within`, its target, the RFC's (resolveReference), where no `..` segment of
 * the path it walks climbs past that path's root; `AboveBase` where some do, `climbed` how many, each a step above the
 * base's root that the RFC's resolution drops, so a hierarchy rooted at the base (a package's entries under its root)
 * holds no target of it.
 */
export type WithinBase =
	| { readonly _tag: "Within"; readonly target: string }
	| { readonly _tag: "AboveBase"; readonly climbed: number }

/**
 * `reference` resolved within `base` (WithinBase): the RFC's resolution (§5.2.2), its target where its walk stays at or
 * below the base's root, or the count of `..` segments that climbed past it, by the one walk resolveReference reads.
 */
export const resolveWithin = (base: string, reference: string): WithinBase => {
	const { target, climbed } = resolution(base, reference)
	return climbed === 0 ? { _tag: "Within", target } : { _tag: "AboveBase", climbed }
}

/** The hex digits, either case. */
const hexDigits = "0123456789abcdefABCDEF"

/** Whether `digits` are two hex digits, either case: the two after a `%` that begins a `%HH` (§2.1). */
const isHexPair = (digits: string): boolean =>
	digits.length === 2 &&
	hexDigits.includes(digits.charAt(0)) &&
	hexDigits.includes(digits.charAt(1))

/** Whether a written segment is made of dots alone, one of them written `%2E`: a dot segment once decoded. */
const isWrittenDots = (segment: string): boolean => {
	const literal = segment.replaceAll("%2E", "").replaceAll("%2e", "")
	return literal.length < segment.length && literal.replaceAll(".", "") === ""
}

/**
 * The path a percent-encoded URI path spells (RFC 3986 §2.1, §2.5), or undefined where it spells none: a `%` that
 * begins no `%HH` (§2.1 gives it no octet), escaped octets that are no UTF-8 (each maximal run of escapes must be
 * well-formed UTF-8 on its own, The Unicode Standard Table 3-7, a literal character, whose own octets are UTF-8, ending
 * a run), an escape of U+0000, which no text holds, or of `/`, which would join two segments (§2.2: an encoded reserved
 * character is data), and a segment made of dots alone of which one is written `%2E`, which would decode to a dot
 * segment the written path does not hold. Every other character stands as written, a literal `/`, `.` or `..` among
 * them. The definition the engine's library function decodedPath (physical/ddl/library.ts) computes in SQL, by the same
 * reading: the text's pieces between its `%`s, the first all literal, every other an escape's two hex digits then a
 * literal, each run of escapes read by the strict UTF-8 reader (utf8.ts utf8Text).
 */
export const decodedPath = (text: string): string | undefined => {
	if (text.split("/").some(isWrittenDots)) {
		return undefined
	}
	const [first = "", ...escapes] = text.split("%")
	let path = first
	let run: number[] = []
	for (const piece of escapes) {
		const digits = piece.slice(0, 2)
		if (!isHexPair(digits)) {
			return undefined
		}
		const octet = Number.parseInt(digits, 16)
		if (octet === 0x00 || octet === 0x2f) {
			return undefined
		}
		run.push(octet)
		if (piece.length > 2) {
			const decoded = utf8Text(Uint8Array.from(run))
			if (decoded === undefined) {
				return undefined
			}
			path += decoded + piece.slice(2)
			run = []
		}
	}
	if (run.length === 0) {
		return path
	}
	const decoded = utf8Text(Uint8Array.from(run))
	return decoded === undefined ? undefined : path + decoded
}
