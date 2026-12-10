import { regex } from "arkregex"
import type { FileSystem, Stdio } from "effect"
import { Array as Arr, Bytes, Effect, Option, pipe, Stream, String as Str } from "effect"
import { Base64, Hex } from "effect/encoding"
import { HttpBody } from "effect/http"
import { flagSubject, requestSubject, UsageError } from "#domain/errors.ts"
import type { StdinClaim } from "#runtime/input.ts"
import { stdinOrFile } from "#runtime/input.ts"
import { encoder } from "#runtime/redact.ts"

/**
 * How a part's bytes travel: as they are, or base64 encoded under one `Content-Transfer-Encoding: base64` header
 * (R34: the type admits no other transfer encoding).
 */
export type ContentEncoding = { readonly _tag: "Identity" } | { readonly _tag: "Base64" }

/** A part's bytes as they are. */
export const identity: ContentEncoding = { _tag: "Identity" }

/** A part's bytes base64 encoded. */
export const base64: ContentEncoding = { _tag: "Base64" }

/** A part's header lines, in order, none for a part that declares none. */
export type HeaderLines = readonly (readonly [name: string, value: string])[]

/**
 * Per-part encoding facts from an OpenAPI Encoding Object, already resolved by the caller: the transfer encoding, the
 * one `Content-Type` and the header lines.
 */
export interface PartEncoding {
	readonly contentEncoding: ContentEncoding
	readonly contentType: string
	readonly headers: HeaderLines
}

/**
 * The `Content-Disposition` a part's name gives: none (`Unnamed`, a `multipart/mixed` part, whose names the writer
 * ignores), a field name (`Named`), or a field name and the filename of a file part (`File`). A `multipart/form-data`
 * part needs a name.
 */
export type Disposition =
	| { readonly _tag: "Unnamed" }
	| { readonly _tag: "Named"; readonly name: string }
	| { readonly _tag: "File"; readonly filename: string; readonly name: string }

/** A part with no name. */
export const unnamed: { readonly _tag: "Unnamed" } = { _tag: "Unnamed" }

/** A part named `name`. */
export const named = (name: string): { readonly _tag: "Named"; readonly name: string } => ({
	_tag: "Named",
	name
})

/** A file part named `name`, its file named `filename`. */
export const fileNamed = (name: string, filename: string): Disposition => ({
	_tag: "File",
	filename,
	name
})

/**
 * A part with a body.
 */
export interface LeafPart extends PartEncoding {
	readonly body: Stream.Stream<Uint8Array, unknown> | Uint8Array
	readonly disposition: Disposition
}

/**
 * A part whose body is itself a multipart body: the one permitted nesting level. It has no file, so no filename.
 */
export interface NestedPart {
	readonly disposition: Exclude<Disposition, { readonly _tag: "File" }>
	readonly headers: HeaderLines
	readonly kind: "form-data" | "mixed"
	readonly parts: readonly LeafPart[]
}

export type Part = LeafPart | NestedPart

type Kind = NestedPart["kind"]

const crlf = "\r\n"

/**
 * Every lone CR or lone LF, which a CRLF pair does not contain.
 */
const loneNewline: Readonly<RegExp> = regex("\r(?!\n)|(?<!\r)\n", "gu")

const isNested = (part: Part): part is NestedPart => "parts" in part

/**
 * 16 CSPRNG bytes as hex after a fixed prefix: 54 characters, inside RFC 2046's limit of 70.
 */
const randomBoundary = (): string => {
	const bytes = crypto.getRandomValues(new Uint8Array(16))

	return `----EffectFormBoundary${Hex.encode(bytes)}`
}

/**
 * The WHATWG multipart/form-data escape: LF `%0A`, CR `%0D`, quote `%22`. A name's lone CR or LF
 * becomes CRLF first; a filename is never normalized.
 */
const escapeQuoted = (value: string, isName: boolean): string =>
	pipe(
		isName ? Str.replace(loneNewline, crlf)(value) : value,
		Str.replaceAll("\n", "%0A"),
		Str.replaceAll("\r", "%0D"),
		Str.replaceAll('"', "%22")
	)

const refuse = (message: string) => new UsageError({ subject: requestSubject, message })

const splitsHeader = (value: string): boolean =>
	Str.includes("\r")(value) || Str.includes("\n")(value) || Str.includes("\u0000")(value)

/**
 * The first reason a part cannot be written, or null. Refuses CR, LF and NUL in every header
 * name and value and content type (design 6.1) and an unnamed form-data part; the type admits no
 * content encoding but `base64` (R34). A reason never repeats a value. A nested part's content
 * type is the writer's own.
 */
const encodingProblem = (part: Part): string | null => {
	for (const [name, value] of part.headers) {
		if (splitsHeader(name) || splitsHeader(value)) {
			return "a multipart part header contains a CR, LF or NUL character"
		}
	}

	return !isNested(part) && splitsHeader(part.contentType)
		? "a multipart part content type contains a CR, LF or NUL character"
		: null
}

const partsProblem = (kind: Kind, parts: readonly Part[]): string | null => {
	for (const part of parts) {
		const problem =
			kind === "form-data" && part.disposition._tag === "Unnamed"
				? "a multipart/form-data part needs a name"
				: encodingProblem(part)

		if (problem !== null) {
			return problem
		}

		const nestedProblem = isNested(part) ? partsProblem(part.kind, part.parts) : null

		if (nestedProblem !== null) {
			return nestedProblem
		}
	}

	return null
}

/**
 * A form-data part's `Content-Disposition` line, none for an unnamed part or under `mixed`.
 */
const dispositionLine = (kind: Kind, disposition: Disposition): string => {
	if (kind === "mixed") {
		return ""
	}

	switch (disposition._tag) {
		case "Unnamed": {
			return ""
		}
		case "Named": {
			return `Content-Disposition: form-data; name="${escapeQuoted(disposition.name, true)}"\r\n`
		}
		case "File": {
			return `Content-Disposition: form-data; name="${escapeQuoted(disposition.name, true)}"; filename="${escapeQuoted(disposition.filename, false)}"\r\n`
		}
	}
}

/**
 * A part's head: its disposition and header lines, then `contentLines`: a leaf's transfer encoding and `Content-Type`,
 * or a nested part's `Content-Type`, the writer's own.
 */
const partHead = (boundary: string, kind: Kind, part: Part, contentLines: string): Uint8Array => {
	let head = `--${boundary}\r\n${dispositionLine(kind, part.disposition)}`

	for (const [name, value] of part.headers) {
		head += `${name}: ${value}\r\n`
	}

	return encoder.encode(`${head}${contentLines}\r\n`)
}

/** A leaf part's transfer encoding and `Content-Type` lines. */
const leafLines = (part: LeafPart): string =>
	`${part.contentEncoding._tag === "Base64" ? "Content-Transfer-Encoding: base64\r\n" : ""}Content-Type: ${part.contentType}\r\n`

const bodyStream = (body: LeafPart["body"]): Stream.Stream<Uint8Array, unknown> =>
	body instanceof Uint8Array ? Stream.succeed(body) : body

/**
 * Streams `source` base64-encoded with padding and no line breaks. Only whole 3-byte groups are
 * encoded per chunk, so no chunk boundary falls inside a quantum; the 0 to 2 leftover bytes are
 * carried and encoded, padded, when the source ends.
 */
const base64Stream = (
	source: Stream.Stream<Uint8Array, unknown>
): Stream.Stream<Uint8Array, unknown> =>
	source.pipe(
		Stream.mapAccum(
			() => new Uint8Array(0),
			(carry: Uint8Array, chunk: Uint8Array) => {
				const joined = Bytes.concat([carry, chunk])

				const whole = joined.length - (joined.length % 3)

				return [
					joined.slice(whole),
					whole === 0 ? [] : [encoder.encode(Base64.encode(joined.subarray(0, whole)))]
				] as const
			},
			{
				onHalt: (carry) => (carry.length === 0 ? [] : [encoder.encode(Base64.encode(carry))])
			}
		)
	)

const leafBody = (part: LeafPart): Stream.Stream<Uint8Array, unknown> =>
	part.contentEncoding._tag === "Base64"
		? base64Stream(bodyStream(part.body))
		: bodyStream(part.body)

/**
 * The body as a re-runnable stream: running it again reopens every file part. Every nested part
 * takes a fresh CSPRNG boundary of its own. `terminator` is the text after the close delimiter:
 * CRLF at the top level, nothing inside a part.
 */
const encode = (
	parts: readonly Part[],
	kind: Kind,
	boundary: string,
	terminator: string
): Stream.Stream<Uint8Array, unknown> =>
	Stream.fromIterable(parts).pipe(
		Stream.flatMap((part) => {
			if (isNested(part)) {
				const inner = randomBoundary()

				return Stream.succeed(
					partHead(
						boundary,
						kind,
						part,
						`Content-Type: multipart/${part.kind}; boundary=${inner}\r\n`
					)
				).pipe(
					Stream.concat(encode(part.parts, part.kind, inner, "")),
					Stream.concat(Stream.succeed(encoder.encode(crlf)))
				)
			}

			return Stream.succeed(partHead(boundary, kind, part, leafLines(part))).pipe(
				Stream.concat(leafBody(part)),
				Stream.concat(Stream.succeed(encoder.encode(crlf)))
			)
		}),
		Stream.concat(Stream.succeed(encoder.encode(`--${boundary}--${terminator}`)))
	)

const write = (kind: Kind, parts: readonly Part[]): Effect.Effect<HttpBody.Stream, UsageError> => {
	const problem = partsProblem(kind, parts)

	if (problem !== null) {
		return Effect.fail(refuse(problem))
	}

	const boundary = randomBoundary()

	return Effect.succeed(
		HttpBody.stream(encode(parts, kind, boundary, crlf), `multipart/${kind}; boundary=${boundary}`)
	)
}

/**
 * A `multipart/form-data` request body as one `HttpBody.stream`, under a CSPRNG boundary. Refuses
 * before any bytes exist.
 */
export const formData = (parts: readonly Part[]): Effect.Effect<HttpBody.Stream, UsageError> =>
	write("form-data", parts)

/**
 * A `multipart/mixed` request body, for 3.2 positional parts, under a CSPRNG boundary.
 */
export const mixed = (parts: readonly Part[]): Effect.Effect<HttpBody.Stream, UsageError> =>
	write("mixed", parts)

/**
 * `-` names stdin, so its part uses the part name; otherwise the basename of the path. A path with
 * no basename (a trailing separator) also uses the part name.
 */
/**
 * A path separator, POSIX or Windows.
 */
const pathSeparator: Readonly<RegExp> = regex("[/\\\\]", "u")

export const partFilename = (path: string, partName: string): string => {
	if (path === "-") {
		return partName
	}

	const base = Arr.lastNonEmpty(Str.split(pathSeparator)(path))

	return base === "" ? partName : base
}

/**
 * The rule of a positional body's parts past its position rules (3.2 `itemEncoding`): none, so no part may follow
 * them, or one every later part takes.
 */
export type ItemEncoding =
	| { readonly _tag: "NoItem" }
	| { readonly _tag: "Item"; readonly encoding: PartEncoding }

/** A positional body with no item rule. */
export const noItem: ItemEncoding = { _tag: "NoItem" }

/** A positional body whose later parts take `encoding`. */
export const itemRule = (encoding: PartEncoding): ItemEncoding => ({ _tag: "Item", encoding })

/**
 * 3.2 positional parts: element `i` takes `prefixEncoding[i]`, later elements take the item rule, each unnamed. A
 * part past the position rules with no item rule is a defect: the caller refused its count first.
 */
export const positionalParts = (
	bodies: readonly LeafPart["body"][],
	encodings: { readonly item: ItemEncoding; readonly prefixEncoding: readonly PartEncoding[] }
): Effect.Effect<readonly LeafPart[]> =>
	Effect.forEach(bodies, (body, index) =>
		Arr.get(encodings.prefixEncoding, index).pipe(
			Option.orElse(() =>
				encodings.item._tag === "Item" ? Option.some(encodings.item.encoding) : Option.none()
			),
			Option.match({
				onNone: () => Effect.die(new Error("mixed: a positional part has no rule")),
				onSome: (encoding) => Effect.succeed<LeafPart>({ ...encoding, body, disposition: unnamed })
			})
		)
	)

const partUsage = (flag: string, cause: string) =>
	new UsageError({ subject: flagSubject(flag), message: `--${flag}: ${cause}` })

/**
 * A file part's path, checked before any request as `--body-file`'s is: it exists, is a regular
 * file and is readable. A pipe or device has no size to trust and goes through `-`. Failures name
 * the flag, never the path or the file-system cause.
 */
const checkedPath = (
	fs: FileSystem.FileSystem,
	flag: string,
	path: string
): Effect.Effect<void, UsageError> => {
	const unreadable = () => partUsage(flag, "cannot read the file")

	return fs.stat(path).pipe(
		Effect.mapError(unreadable),
		Effect.filterOrFail(
			(info) => info.type === "File",
			() => partUsage(flag, `is not a regular file; for a pipe use --${flag} -`)
		),
		Effect.andThen(fs.access(path, { readable: true }).pipe(Effect.mapError(unreadable)))
	)
}

/**
 * The bytes of a file part named by `--<flag> <path|->`. `-` takes the invocation's one stdin
 * claim before any read, so a second claimant is refused with a `UsageError` naming both flags.
 * A path is checked first (it exists, is a regular file, is readable), so a bad one is a
 * `UsageError` naming the flag before any request.
 */
export const fileBody = (
	flag: string,
	path: string
): Effect.Effect<
	Stream.Stream<Uint8Array, unknown>,
	UsageError,
	FileSystem.FileSystem | Stdio.Stdio | StdinClaim
> => stdinOrFile(flag, path, (fs) => Effect.as(checkedPath(fs, flag, path), fs.stream(path)))
