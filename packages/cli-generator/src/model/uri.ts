import { Array as Arr, Option, Result, String as Str } from "effect"
import { Url } from "effect/http"

/**
 * Resolves a URI reference against a base (RFC 3986 section 5.2 through WHATWG `URL`). `None` when
 * the result is not a URI, for example a relative path against a `urn:` base.
 */
export const resolveUri = (reference: string, base: string): Option.Option<string> =>
	Url.fromString(reference, base).pipe(
		Result.getSuccess,
		Option.map((url) => url.href)
	)

/**
 * Splits a URI reference at its first `#` into the resource part and the fragment, `None` when the
 * reference has no `#`. A `#` inside the fragment stays in the fragment.
 */
export const splitFragment = (
	uri: string
): readonly [resource: string, fragment: Option.Option<string>] =>
	Option.match(Str.indexOf("#")(uri), {
		onNone: () => [uri, Option.none()],
		onSome: (hash) => [Str.slice(0, hash)(uri), Option.some(Str.slice(hash + 1)(uri))]
	})

/**
 * Drops the fragment, so the result names a resource (RFC 3986 section 5.2.1).
 */
export const stripFragment = (uri: string): string => splitFragment(uri)[0]

/**
 * A retrieval URI in normal form with its fragment stripped: the resource a document is in the set
 * as.
 */
export const retrievalBase = (retrieval: string): string =>
	resolveUri(retrieval, retrieval).pipe(
		Option.getOrElse(() => retrieval),
		stripFragment
	)

/**
 * A document's resource as its label reads it, parsed once from its URI by scheme: a `file:` URL by its path's
 * segments; `stdin:`, the standard input `generate -` reads; a URL of a real origin (`https:`, `http:`) by its origin
 * and path's segments; any other URI (`urn:` and the like) by its scheme and opaque path; or a text no URL parser reads.
 */
type Resource =
	| Readonly<{ kind: "file"; segments: Arr.NonEmptyReadonlyArray<string> }>
	| Readonly<{ kind: "stdin" }>
	| Readonly<{ kind: "remote"; origin: string; segments: readonly string[] }>
	| Readonly<{ kind: "opaque"; text: string }>
	| Readonly<{ kind: "unparsed" }>

const resourceOf = (uri: string): Resource =>
	Result.match(Url.fromString(uri), {
		onFailure: (): Resource => ({ kind: "unparsed" }),
		onSuccess: (url): Resource => {
			const segments = Str.split("/")(url.pathname)

			switch (url.protocol) {
				case "file:":
					return { kind: "file", segments }
				case "stdin:":
					return { kind: "stdin" }
				default:
					return url.origin === "null"
						? { kind: "opaque", text: `${url.protocol}${url.pathname}` }
						: { kind: "remote", origin: url.origin, segments }
			}
		}
	})

/** The path from the directory of `from`'s last segment to `to`, by `..` and segments. */
const relativePath = (from: readonly string[], to: readonly string[]): string => {
	const directory = Arr.dropRight(from, 1)
	const common = Arr.takeWhile(
		Arr.zip(directory, Arr.dropRight(to, 1)),
		([left, right]) => left === right
	).length

	return Arr.join(
		[...Arr.map(Arr.drop(directory, common), () => ".."), ...Arr.drop(to, common)],
		"/"
	)
}

/**
 * A document's label in generated output (C8), with no credentials, query or fragment, and never a host path: a file
 * is labelled by its path relative to a file entry's directory, else (the entry read from standard input or fetched)
 * by its file name alone; a fetched document by its path relative to an entry of its own origin, else by its origin
 * and path; standard input as `stdin:`; any other URI by its scheme and path; and a text no URL parser reads as
 * `<unparsed-document>`, so the raw text never reaches generated output. A generation so reads alike from any
 * directory its inputs sit in.
 */
export const documentLabel = (entry: string, document: string): string => {
	const base = resourceOf(entry)
	const target = resourceOf(document)

	switch (target.kind) {
		case "file":
			return base.kind === "file"
				? relativePath(base.segments, target.segments)
				: Arr.lastNonEmpty(target.segments)
		case "remote":
			return base.kind === "remote" && base.origin === target.origin
				? relativePath(base.segments, target.segments)
				: `${target.origin}${Arr.join(target.segments, "/")}`
		case "stdin":
			return "stdin:"
		case "opaque":
			return target.text
		case "unparsed":
			return "<unparsed-document>"
	}
}
