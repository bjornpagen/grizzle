import { regex } from "arkregex"
import {
	Array as Arr,
	Context,
	Data,
	Effect,
	FileSystem,
	Formatter,
	JsonPointer,
	Layer,
	Option,
	Predicate,
	Record as Rec,
	Redacted,
	Ref,
	Result,
	Stdio,
	Stream,
	String as Str
} from "effect"
import { Argument, CliError, Flag } from "effect/cli"
import { Base64, Base64Url } from "effect/encoding"
import { HttpBody } from "effect/http"
import { flagSubject, requestSubject, UsageError } from "#domain/errors.ts"
import { InvalidJsonText, type JsonReviver, parseJson, parseRevivedJson } from "#runtime/json.ts"
import type { MediaDeclaration } from "#runtime/negotiate.ts"
import * as Negotiate from "#runtime/negotiate.ts"
import type { JsonType, LimitKeyword, ReadIssues, Reader, Refusal } from "#runtime/read.ts"
import type { Secret } from "#runtime/redact.ts"
import { RunCredentials, encoder } from "#runtime/redact.ts"
import type { Json, JsonObject } from "#runtime/serialize.ts"
import { utf8Text } from "#runtime/utf8.ts"

/**
 * Writes one line to stderr and ignores a failure to write it: a diagnostic never fails the run.
 * The one stderr writer of the runtime.
 */
export const printStderr = (text: string): Effect.Effect<void, never, Stdio.Stdio> =>
	Effect.gen(function* printLine() {
		const stdio = yield* Stdio.Stdio

		yield* Stream.run(Stream.make(`${text}\n`), stdio.stderr())
	}).pipe(Effect.ignore)

const bodyFileName = "body-file"

/**
 * The whole request body a whole-body flag states: none, the text `--body` gives, the file `--body-file` names, or
 * stdin, which `--body-file -` names.
 */
export type BodySource =
	| { readonly _tag: "Unstated" }
	| { readonly _tag: "Text"; readonly text: string }
	| { readonly _tag: "File"; readonly path: string }
	| { readonly _tag: "Stdin" }

/** What `--body` states: no body, or its text. */
export type TextSource = Extract<BodySource, { readonly _tag: "Unstated" | "Text" }>

/** What `--body-file` states: no body, a file, or stdin. */
export type FileSource = Extract<BodySource, { readonly _tag: "Unstated" | "File" | "Stdin" }>

/** A whole-body flag the operator left out, or one a command does not have. */
export const unstated: { readonly _tag: "Unstated" } = { _tag: "Unstated" }

/** Whether a whole-body flag states a body: the operator gave it. */
export const stated = (source: BodySource): boolean => source._tag !== "Unstated"

/** The text `--body` gives. */
export const bodyText = (text: string): TextSource => ({ _tag: "Text", text })

/** The file `--body-file` names: stdin for `-`, which `Flag.String` keeps literal. */
export const bodyFileAt = (path: string): FileSource =>
	path !== "-" ? { _tag: "File", path } : { _tag: "Stdin" }

/**
 * Whole request body as text; field flags override it.
 */
export const bodyFlag = Flag.String("body").pipe(
	Flag.optional,
	Flag.map(Option.match({ onNone: (): TextSource => unstated, onSome: bodyText })),
	Flag.withDescription("Whole request body; field flags override it")
)

/**
 * Whole request body from a file, or from stdin when the value is `-`.
 */
export const bodyFileFlag = Flag.String(bodyFileName).pipe(
	Flag.withMetavar("path|-"),
	Flag.optional,
	Flag.map(Option.match({ onNone: (): FileSource => unstated, onSome: bodyFileAt })),
	Flag.withDescription("Whole request body from a file or stdin")
)

/** A body the operator's bytes make, read from a file or stdin as it streams. */
type LoadedBody = Effect.Effect<
	HttpBody.HttpBody,
	UsageError,
	FileSystem.FileSystem | Stdio.Stdio | StdinClaim
>

/** The two whole-body flags of a command, as it parsed them. */
interface WholeBody {
	readonly body: TextSource
	readonly bodyFile: FileSource
}

/**
 * A byte bound on a binary body: none, or the schema's `maxLength`, which counts its octets (MED-21).
 */
export type ByteLimit =
	| { readonly _tag: "Unbounded" }
	| { readonly _tag: "AtMost"; readonly bytes: number }

/** A binary body whose schema states no `maxLength`. */
export const unbounded: ByteLimit = { _tag: "Unbounded" }

/** A binary body of at most `bytes` octets. */
export const atMost = (bytes: number): ByteLimit => ({ _tag: "AtMost", bytes })

/**
 * A structured (form-urlencoded) body's input: `NoInput` when the operator gave no body source and no field flag, which
 * only an optional body settles on and sends as no body, or the `Merged` JSON value its encoder writes.
 */
export type FormInput =
	| { readonly _tag: "NoInput" }
	| { readonly _tag: "Merged"; readonly value: Json }

/** A structured body with no input. */
export const noInput: FormInput = { _tag: "NoInput" }

/** A structured body's merged value. */
export const mergedInput = (value: Json): FormInput => ({ _tag: "Merged", value })

/**
 * The invocation's single stdin claim (design 4.5, C1). `claim` succeeds once per layer and then
 * refuses every later claimant with a `UsageError` that names flags only.
 */
export class StdinClaim extends Context.Service<
	StdinClaim,
	{ readonly claim: (flag: string) => Effect.Effect<void, UsageError> }
>()("@bjornpagen/grizzle-cli-generator/runtime-src/runtime/input/StdinClaim") {}

/**
 * A fresh claim for one invocation. The root `services` layer provides it once.
 */
export const stdinClaimLayer: Layer.Layer<StdinClaim> = Layer.effect(
	StdinClaim,
	Effect.gen(function* build() {
		const holder = yield* Ref.make(Option.none<string>())

		return {
			claim: (flag) =>
				Ref.modify(holder, (held) =>
					Option.isSome(held) ? [held, held] : [Option.none<string>(), Option.some(flag)]
				).pipe(
					Effect.flatMap((first) =>
						Option.isSome(first)
							? Effect.fail(
									new UsageError({
										subject: flagSubject(flag),
										message: `--${flag}: standard input is already read by --${first.value}`
									})
								)
							: Effect.void
					)
				)
		}
	})
)

const usage = (flag: string, cause: string): UsageError =>
	new UsageError({ subject: flagSubject(flag), message: `--${flag}: ${cause}` })

const cannotReadIn = (flag: string): UsageError => usage(flag, "cannot read the file or stdin")

const cannotRead = (): UsageError => cannotReadIn(bodyFileName)

/**
 * A binary body past the `maxLength` its schema declares (MED-21): the API's own bound, named as the schema states it.
 */
const overLimit = (limit: number): UsageError =>
	usage(bodyFileName, `the body is over ${limit} bytes, the schema's maxLength`)

const notAFile = (): UsageError =>
	usage(bodyFileName, `is not a regular file; for a pipe use --${bodyFileName} -`)

/**
 * A body past the `maxLength` its schema declares stopped there.
 */
class OverLimit extends Data.TaggedError("OverLimit") {}

/**
 * A read whose source failed; the cause stays out of the message.
 */
export class ReadFailed extends Data.TaggedError("ReadFailed") {}

/**
 * `source` bounded to `limit` bytes: a source failure becomes `ReadFailed`, and the chunk that
 * crosses the limit becomes `OverLimit`.
 */
const bounded = (
	source: Stream.Stream<Uint8Array, unknown>,
	limit: number
): Stream.Stream<Uint8Array, OverLimit | ReadFailed> =>
	source.pipe(
		Stream.mapError((): OverLimit | ReadFailed => new ReadFailed()),
		Stream.limitBytes(limit, (): Stream.Stream<Uint8Array, OverLimit | ReadFailed> =>
			Stream.fail(new OverLimit())
		)
	)

/**
 * Every byte of `source`, joined: a value the operator gives as a file or on stdin, read to its end. A source failure
 * becomes `ReadFailed`, which the caller maps to its own message.
 */
export const readAll = (
	source: Stream.Stream<Uint8Array, unknown>
): Effect.Effect<Uint8Array, ReadFailed> =>
	Stream.mkUint8Array(source.pipe(Stream.mapError(() => new ReadFailed())))

/**
 * Decodes `bytes` as UTF-8 by the runtime's one decoder (`#runtime/utf8.ts`, grizzle-text's decode.ts): bytes that are
 * no UTF-8 fail with `invalid`, and a byte order mark stays a character.
 */
export const decodeUtf8 = (
	bytes: Uint8Array,
	invalid: UsageError
): Effect.Effect<string, UsageError> =>
	Effect.fromOption(Option.fromUndefinedOr(utf8Text(bytes)), () => invalid)

/**
 * The source behind a `--<flag> <path|->` value: stdin for `-`, after claiming it for `flag`, or
 * whatever `openFile` returns for a path. Callers differ in what a path needs (`multipart.ts`
 * checks it first) and in what follows (collect or stream).
 */
export const stdinOrFile = (
	flag: string,
	path: string,
	openFile: (
		fs: FileSystem.FileSystem
	) => Effect.Effect<Stream.Stream<Uint8Array, unknown>, UsageError>
): Effect.Effect<
	Stream.Stream<Uint8Array, unknown>,
	UsageError,
	FileSystem.FileSystem | Stdio.Stdio | StdinClaim
> =>
	path === "-"
		? Effect.service(StdinClaim).pipe(
				Effect.flatMap((claim) => claim.claim(flag)),
				Effect.flatMap(() => Effect.service(Stdio.Stdio)),
				Effect.map((stdio) => stdio.stdin)
			)
		: FileSystem.FileSystem.pipe(Effect.service, Effect.flatMap(openFile))

/**
 * A path read whole, or stdin for `-` under the one stdin claim, failing in `flag`.
 */
const readFlagFile = (
	path: string,
	flag: string
): Effect.Effect<Uint8Array, UsageError, FileSystem.FileSystem | Stdio.Stdio | StdinClaim> =>
	stdinOrFile(flag, path, (fs) => Effect.succeed(fs.stream(path))).pipe(
		Effect.flatMap((source) =>
			readAll(source).pipe(Effect.catchTag("ReadFailed", () => Effect.fail(cannotReadIn(flag))))
		)
	)

/**
 * Reads `--body-file` into memory whole, for a body the runtime parses (JSON, form): a file by path, or stdin for `-`
 * (which takes the one stdin claim). Failures name the flag, never the path or the file-system cause (design 4.6).
 */
export const readBodyFile = (
	path: string
): Effect.Effect<Uint8Array, UsageError, FileSystem.FileSystem | Stdio.Stdio | StdinClaim> =>
	readFlagFile(path, bodyFileName)

/**
 * A body stream that counts the bytes it yields against its schema's `maxLength`, so a file that grows past its stat
 * size still stops there; the send step sees a `UsageError`.
 */
const limited = (
	body: HttpBody.HttpBody,
	limit: number
): Effect.Effect<HttpBody.HttpBody, UsageError> => {
	if (body._tag !== "Stream") {
		return Effect.succeed(body)
	}

	return (body.contentLength ?? 0) > limit
		? Effect.fail(overLimit(limit))
		: Effect.succeed(
				HttpBody.stream(
					bounded(body.stream, limit).pipe(
						Stream.catchTags({
							OverLimit: () => Stream.fail(overLimit(limit)),
							ReadFailed: () => Stream.fail(cannotRead())
						})
					),
					body.contentType,
					body.contentLength
				)
			)
}

/**
 * A regular file as a body. Only a regular file is accepted. It is opened once here, so a missing
 * read permission fails at flag time, then streamed with its size as `Content-Length`. A directory
 * is refused, and so is a pipe or device (a FIFO, `<(cmd)`): it has no size to trust, and the
 * platform file system reads by position, which a pipe refuses. Such input goes through `-`
 * instead. `limit` is the schema's `maxLength` the file is counted against, if it states one.
 */
const openFile = (
	path: string,
	limit: ByteLimit
): Effect.Effect<HttpBody.HttpBody, UsageError, FileSystem.FileSystem> =>
	Effect.gen(function* open() {
		const fs = yield* FileSystem.FileSystem
		const info = yield* fs.stat(path).pipe(Effect.mapError(cannotRead))

		if (info.type !== "File") {
			return yield* notAFile()
		}

		if (limit._tag === "AtMost" && info.size > BigInt(limit.bytes)) {
			return yield* overLimit(limit.bytes)
		}

		yield* fs.open(path, { flag: "r" }).pipe(Effect.scoped, Effect.mapError(cannotRead))

		const opened = HttpBody.file(path).pipe(
			Effect.provideService(FileSystem.FileSystem, fs),
			Effect.mapError(cannotRead)
		)

		return yield* boundedBy(opened, limit)
	})

/** A body under its byte bound: counted against it as it streams, or as it is when it has none. */
const boundedBy = <R>(
	body: Effect.Effect<HttpBody.HttpBody, UsageError, R>,
	limit: ByteLimit
): Effect.Effect<HttpBody.HttpBody, UsageError, R> => {
	switch (limit._tag) {
		case "Unbounded": {
			return body
		}
		case "AtMost": {
			return Effect.flatMap(body, (opened) => limited(opened, limit.bytes))
		}
	}
}

/**
 * `--body-file -` as a chunked body with no length: stdin under the one stdin claim, streamed as
 * it arrives and never collected. A read failure is a `UsageError` naming the flag.
 */
const stdinBody: Effect.Effect<HttpBody.HttpBody, UsageError, Stdio.Stdio | StdinClaim> =
	Effect.service(StdinClaim).pipe(
		Effect.flatMap((claim) => claim.claim(bodyFileName)),
		Effect.flatMap(() => Effect.service(Stdio.Stdio)),
		Effect.map((stdio) => HttpBody.stream(stdio.stdin.pipe(Stream.mapError(cannotRead))))
	)

/**
 * A binary request body from `--body-file` only (design 6.3 Binary). A regular file streams through
 * its size as `Content-Length`; stdin (`-`) streams chunked under the one stdin claim, with no
 * `Content-Length`. Neither is held in memory. Where the body schema states a `maxLength` (`maxBytes`, MED-21), both
 * count their bytes against it as they stream, so a longer body fails the send with a `UsageError` naming
 * `--body-file` and that bound, never the content or the path; an unreadable stdin fails the same way. `--body` is
 * refused, and so is `--body` together with `--body-file`. With neither flag a required body is a `UsageError` naming
 * `--body-file` and an optional one is empty.
 */
export const binaryBody = (
	options: WholeBody & { readonly limit: ByteLimit; readonly required: boolean }
): LoadedBody =>
	Effect.flatMap(wholeBodyOf(options), (source): LoadedBody => {
		switch (source._tag) {
			case "Text": {
				return Effect.fail(usage("body", `this request body is binary; use --${bodyFileName}`))
			}
			case "Unstated": {
				return absentBody(options.required)
			}
			case "Stdin": {
				return boundedBy(stdinBody, options.limit)
			}
			case "File": {
				return openFile(source.path, options.limit)
			}
		}
	})

/**
 * The one whole body two whole-body flags state: `--body` together with `--body-file` is refused, naming `--body`.
 */
const wholeBodyOf = (options: WholeBody): Effect.Effect<BodySource, UsageError> =>
	options.body._tag === "Text" && stated(options.bodyFile)
		? Effect.fail(usage("body", `cannot be used with --${bodyFileName}`))
		: Effect.succeed(options.body._tag === "Text" ? options.body : options.bodyFile)

/** A body neither whole-body flag states: a `UsageError` naming `--body-file` when it is required, else empty. */
const absentBody = (required: boolean): Effect.Effect<HttpBody.HttpBody, UsageError> =>
	required
		? Effect.fail(usage(bodyFileName, `this request needs a body; use --${bodyFileName}`))
		: Effect.succeed(HttpBody.empty)

/**
 * A sequential request body (NDJSON, JSON Lines, JSON-seq; design 6.3 Sequential uploads) or a text
 * body, exactly as the operator gives it: `--body` is the text as given; a `--body-file` regular
 * file streams with its size as `Content-Length`; `-` streams stdin chunked under the one stdin
 * claim. The bytes are never parsed, re-framed, buffered whole or asserted against a schema. The
 * caller sets the declared media type as `Content-Type`. `--body` together with `--body-file` is
 * refused. With neither flag a required body is a `UsageError` and an optional one is empty.
 */
export const sequentialBody = (options: WholeBody & { readonly required: boolean }): LoadedBody =>
	Effect.flatMap(wholeBodyOf(options), (source): LoadedBody => {
		switch (source._tag) {
			case "Text": {
				return Effect.succeed(HttpBody.text(source.text))
			}
			case "Unstated": {
				return absentBody(options.required)
			}
			case "Stdin": {
				return stdinBody
			}
			case "File": {
				return openFile(source.path, unbounded)
			}
		}
	})

/**
 * A JSON number kept as its source text. A field flag for an `integer` or `number` property passes
 * the operator's text this way; a merged body marks any number whose text `JSON.parse` would
 * change (digits past 2^53, `1.50`, `1e2`). `jsonText` writes it as its text, unchanged; a text
 * outside the JSON number grammar is refused before the writer meets it.
 */
export class JsonNumber {
	readonly text: string

	constructor(text: string) {
		this.text = text
	}
}

const jsonNumberGrammar: Readonly<RegExp> = regex(
	"^-?(?:0|[1-9]\\d*)(?:\\.\\d+)?(?:[eE][+-]?\\d+)?$",
	"u"
)

/**
 * Whether `text` is a JSON number (RFC 8259 section 6). A `JsonNumber` is sent as its text, so a
 * text outside this grammar is refused before it reaches the wire.
 */
export const isJsonNumberText = (text: string): boolean => jsonNumberGrammar.test(text)

/**
 * JSON `null` as the runtime carries it: a value of its own beside `JsonNumber`, so `undefined` is
 * the one absence a parameter, member or field has. Its JSON form is `null`.
 */
export class JsonNull {
	toJSON(): null {
		return null
	}
}

/**
 * The one JSON `null` every parse revives.
 */
export const jsonNull = new JsonNull()

/**
 * One step of writing a JSON text: a value still to write, or text already composed.
 */
type JsonStep = Readonly<{ value: Json }> | Readonly<{ text: string }>

/**
 * A container's steps in order, each child after the separator and name before it, between its brackets.
 */
const childSteps = (value: Json): Option.Option<readonly JsonStep[]> => {
	if (Arr.isArray<Json>(value)) {
		return Option.some([
			{ text: "[" },
			...Arr.flatMap(value, (item, index): readonly JsonStep[] =>
				index === 0 ? [{ value: item }] : [{ text: "," }, { value: item }]
			),
			{ text: "]" }
		])
	}

	if (isJsonObject(value)) {
		return Option.some([
			{ text: "{" },
			...Arr.flatMap(Rec.toEntries(value), ([key, member], index): readonly JsonStep[] => [
				{ text: `${index === 0 ? "" : ","}${Formatter.formatJson(key)}:` },
				{ value: member }
			]),
			{ text: "}" }
		])
	}

	return Option.none()
}

/**
 * A scalar's JSON text: a `JsonNumber` as its digits, `JsonNull` as `null`, anything else as `Formatter.formatJson`
 * writes it.
 */
const leafText = (value: Json): string => {
	if (value instanceof JsonNumber) {
		return value.text
	}

	return value instanceof JsonNull ? "null" : Formatter.formatJson(value)
}

/**
 * The compact JSON text of `value`, as `JSON.stringify` writes it, with a `JsonNumber` as its
 * digit text and `JsonNull` as `null`. Effect writes JSON only through `JSON.stringify`, which has
 * no raw number of its own, so the runtime composes the text and writes each name and leaf through
 * `Formatter.formatJson`; members keep their own-key order. The walk keeps its own stack, so no
 * nesting the parse admitted overflows it.
 */
export const jsonText = (value: Json): string => {
	const parts: string[] = []
	const pending: JsonStep[] = [{ value }]
	for (let step = pending.pop(); step !== undefined; step = pending.pop()) {
		if ("text" in step) {
			parts.push(step.text)
		} else {
			const children = childSteps(step.value)
			if (Option.isSome(children)) {
				for (const child of Arr.reverse(children.value)) {
					pending.push(child)
				}
			} else {
				parts.push(leafText(step.value))
			}
		}
	}

	return Arr.join(parts, "")
}

/**
 * Text encodings a base64 body property takes (RFC 4648 section 4 and 5), padding kept for both.
 */
export type FieldEncoding = "base64" | "base64url"

/**
 * A field flag whose value is a path, or `-` for stdin, to a file the runtime reads and encodes
 * into the property at its pointer. `flag` is the flag's name, the only thing a failure names.
 */
export class FileField {
	readonly encoding: FieldEncoding
	readonly flag: string
	readonly path: string

	constructor(options: {
		readonly encoding: FieldEncoding
		readonly flag: string
		readonly path: string
	}) {
		this.encoding = options.encoding
		this.flag = options.flag
		this.path = options.path
	}
}

/**
 * A secret-file field flag's value (design 13.1 R4): a path, or `-` for stdin, to the value of a
 * `format: password` string property. The runtime reads it whole, holds it `Redacted` until the
 * body is serialized, and records it so every error path scrubs it. `flag` is the flag's name: the
 * only thing a failure names, and the label its placeholder carries.
 */
export class SecretField {
	readonly flag: string
	readonly path: string

	constructor(options: { readonly flag: string; readonly path: string }) {
		this.flag = options.flag
		this.path = options.path
	}
}

/**
 * The help of a secret flag of a property that states no description: the note that the value is read from a file or
 * stdin.
 */
export const secretFileNote = "Read the value from a file or stdin (-); it is never echoed"

/**
 * The help of a secret flag of a property that states `description`: the description, then the secret-file note.
 */
export const secretHelp = (description: string): string => `${description} ${secretFileNote}`

/**
 * A secret-file field flag, `--<prop>-file <path|->`. `Flag.String` keeps `-` literal; the value
 * is a path, so argv never holds the secret. `help` is `secretHelp` of the property's description, or
 * `secretFileNote` where it states none.
 */
export const secretFileFlag = (name: string, help: string) =>
	Flag.String(name).pipe(Flag.withMetavar("path|-"), Flag.optional, Flag.withDescription(help))

/**
 * A multipart `format: password` part's flag, `--<part> <path|->` (ruling DR4): a file part, so
 * argv holds a path, never the secret. `help` is as for `secretFileFlag`. The caller adds the
 * presence step (`Flag.optional`, or `Flag.atLeast` for a repeated part); a read failure names
 * the flag, never the path (`Multipart.fileBody`).
 */
export const secretPartFlag = (name: string, help: string) =>
	Flag.String(name).pipe(Flag.withMetavar("path|-"), Flag.withDescription(help))

/**
 * What a body field's flag gives: nothing, so the member stands as the body states it (`Kept`), or a value, a repeated
 * flag's every value among them, which overrides it (`Overridden`).
 */
export type FieldValue =
	| { readonly _tag: "Kept" }
	| { readonly _tag: "Overridden"; readonly value: Json | FileField | SecretField }

/** A field whose flag the operator did not give. */
export const keptField: FieldValue = { _tag: "Kept" }

/** A field whose flag gives `value`. */
export const overriddenField = (value: Json | FileField | SecretField): FieldValue => ({
	_tag: "Overridden",
	value
})

/** A repeated field flag's values: the member kept where none is given, else the list overriding it. */
export const repeatedField = (values: readonly Json[]): FieldValue =>
	Arr.isReadonlyArrayNonEmpty(values) ? overriddenField(values) : keptField

/** Each body field's value by its RFC 6901 pointer from the body root. */
export type Fields = Readonly<Record<string, FieldValue>>

/**
 * A JSON object a merge writes members into: one it made itself (bare), or a revived one, which a parse copies with no
 * prototype (bareCopy).
 */
type MergedObject = { [key: string]: Json }

/**
 * Whether `value` is a revived JSON leaf: `JsonNull`, a boolean, a number, a string or a `JsonNumber`.
 */
const isJsonLeaf = (value: unknown): boolean =>
	value instanceof JsonNull ||
	Predicate.isBoolean(value) ||
	Predicate.isNumber(value) ||
	Predicate.isString(value) ||
	value instanceof JsonNumber

/**
 * Whether `value` is a revived JSON value: what a reviver returns at every level. The walk keeps its own stack, so no
 * nesting the parse admitted overflows it.
 */
const isJson = (value: unknown): value is Json => {
	const pending: unknown[] = [value]
	while (pending.length > 0) {
		const current = pending.pop()
		if (!isJsonLeaf(current)) {
			if (!Predicate.isObjectOrArray(current)) {
				return false
			}

			for (const child of Arr.isArray(current) ? current : Rec.values(current)) {
				pending.push(child)
			}
		}
	}

	return true
}

const int64Digits: Readonly<RegExp> = regex("^-?(?:0|[1-9]\\d*)$", "u")

/**
 * An `int64` field flag's value as a `JsonNumber`, checked against the same digit pattern a merged
 * body is. A non-digit text is a `UsageError` naming the flag only, never the text.
 */
export const jsonNumber = (digits: string, flag: string): Effect.Effect<JsonNumber, UsageError> =>
	int64Digits.test(digits)
		? Effect.succeed(new JsonNumber(digits))
		: Effect.fail(usage(flag, "an integer field is not a digit string"))

/**
 * A flag's `mapEffect` fails in `CliError`; the `UsageError` rides as the cause with its own
 * message.
 */
export const asCliError = (error: UsageError): CliError.CliError =>
	CliError.UserError.make({ cause: error, userMessage: error.message })

/**
 * The flag for an `int64` field: its digit string parsed to a `JsonNumber`, so a later merge writes
 * the digits unchanged. Help labels it `integer`. A non-digit value fails the flag with an error
 * that names `--name` and never the value.
 */
export const int64Flag = (name: string) =>
	Flag.String(name).pipe(
		Flag.withMetavar("integer"),
		Flag.mapEffect((raw) => jsonNumber(raw, name).pipe(Effect.mapError(asCliError)))
	)

/**
 * The scalar type an `integer` or `number` parameter's text is checked against (design 6.1).
 */
export type NumericKind = "integer" | "number"

const numericGrammar: Readonly<Record<NumericKind, (text: string) => boolean>> = {
	integer: (text: string) => int64Digits.test(text),
	number: isJsonNumberText
}

const numericCause: Readonly<Record<NumericKind, string>> = {
	integer: "is not an integer",
	number: "is not a JSON number"
}

/**
 * The one check behind `numericFlag` and `numericArgument`: the text unchanged, or a value-free
 * error built by `refuse` from the cause.
 */
const numericText =
	(kind: NumericKind, refuse: (cause: string) => UsageError) =>
	(text: string): Effect.Effect<string, CliError.CliError> =>
		numericGrammar[kind](text)
			? Effect.succeed(text)
			: refuse(numericCause[kind]).pipe(asCliError, Effect.fail)

/**
 * The flag for an `integer` or `number` parameter or field: its text checked against the JSON
 * integer or number grammar and returned unchanged, so `9007199254740993` and `1.50` reach the wire
 * as given. Help labels it with its `kind`. A text outside the grammar fails the flag with an error
 * that names `--name` and never the text.
 */
export const numericFlag = (name: string, kind: NumericKind) =>
	Flag.String(name).pipe(
		Flag.withMetavar(kind),
		Flag.mapEffect(numericText(kind, (cause) => usage(name, cause)))
	)

/**
 * The positional argument for an `integer` or `number` path parameter, checked and labelled as
 * `numericFlag` is. A text outside the grammar fails with an error that names `<name>` and never
 * the text.
 */
export const numericArgument = (name: string, kind: NumericKind) =>
	Argument.String(name).pipe(
		Argument.withMetavar(kind),
		Argument.mapEffect(
			numericText(
				kind,
				(cause) => new UsageError({ subject: requestSubject, message: `<${name}>: ${cause}` })
			)
		)
	)

/**
 * The one stderr notice for a given deprecated parameter: it names the flag or argument, never a
 * value, and passes the value on unchanged. An absent optional flag is `None` and an absent
 * repeated one is empty; neither prints.
 */
const noticeDeprecated =
	(label: string) =>
	<A>(value: A): Effect.Effect<A, never, Stdio.Stdio> => {
		const omitted =
			(Option.isOption(value) && Option.isNone(value)) || (Arr.isArray(value) && value.length === 0)

		return omitted
			? Effect.succeed(value)
			: printStderr(`Notice: the parameter ${label} is deprecated`).pipe(Effect.as(value))
	}

/**
 * A deprecated parameter's flag (PRM-07): one stderr notice naming `--name` when the operator gives
 * the flag, however often, and none when it is absent; the value is unchanged. It applies outside
 * the `Flag.optional` or `Flag.atLeast` wrapper, which only then has settled whether a value was
 * given.
 */
export const deprecated =
	(name: string) =>
	<A>(self: Flag.Flag<A>): Flag.Flag<A> =>
		self.pipe(Flag.mapEffect(noticeDeprecated(`--${name}`)))

/**
 * The positional argument twin of `deprecated` for a deprecated path parameter: the notice names
 * `<name>`, never the value.
 */
export const deprecatedArgument =
	(name: string) =>
	<A>(self: Argument.Argument<A>): Argument.Argument<A> =>
		self.pipe(Argument.mapEffect(noticeDeprecated(`<${name}>`)))

/** Whether a JSON value is an object: not an array, a `JsonNumber` or `JsonNull`. */
export const isJsonObject = (value: Json): value is JsonObject =>
	Predicate.isObject(value) &&
	!Arr.isArray<Json>(value) &&
	!(value instanceof JsonNumber) &&
	!(value instanceof JsonNull)

/** Whether a JSON value of a merge's tree is an object, which the merge writes members into (MergedObject). */
const isMergedObject = (value: Json): value is MergedObject => isJsonObject(value)

/**
 * A fresh object with no prototype, so `__proto__`, `constructor` and `prototype` are ordinary own
 * keys.
 */
const bare = (): MergedObject => {
	const fresh: MergedObject = {}
	Reflect.setPrototypeOf(fresh, null)

	return fresh
}

/**
 * A copy of `source` with no prototype.
 */
const bareCopy = (source: object): MergedObject => Object.assign(bare(), source)

/**
 * The reviver of operator JSON: `null` as `JsonNull`, a number whose digits `JSON.parse` would change as its source
 * text, and an object, its members already revived, as a copy with no prototype.
 */
const revive: JsonReviver = (_key, value, context) => {
	if (value === null) {
		return jsonNull
	}

	if (Predicate.isNumber(value)) {
		return context._tag === "Sourced" && String(value) !== context.source
			? new JsonNumber(context.source)
			: value
	}

	return Predicate.isObject(value) && !Arr.isArray(value) ? bareCopy(value) : value
}

/**
 * The reviver of a JSON field value: it keeps only integers whose digits `JSON.parse` would
 * change, since `1.50` and `1e2` decode to the same number. A number that overflows (`1e400`)
 * decodes to Infinity, which `JSON.stringify` would send as `null`; it throws here, and the
 * parse's failure turns that into a value-free one.
 */
const reviveIntegers: JsonReviver = (key, value, context) => {
	if (Predicate.isNumber(value) && !Number.isFinite(value)) {
		throw new RangeError("a JSON number is not finite")
	}

	return Predicate.isNumber(value) &&
		context._tag === "Sourced" &&
		!int64Digits.test(context.source)
		? value
		: revive(key, value, context)
}

/**
 * Decodes operator JSON text whose values `reviver` revives, read as the revived node every level of it is.
 */
const revivedDecoder =
	(reviver: JsonReviver) =>
	(text: string): Effect.Effect<Json, InvalidJsonText> =>
		Effect.fromResult(
			parseRevivedJson(text, reviver).pipe(Result.filterOrFail(isJson, () => new InvalidJsonText()))
		)

const decodeRevived = revivedDecoder(revive)

const decodeIntegers = revivedDecoder(reviveIntegers)

const decodePlain = (text: string): Effect.Effect<unknown, InvalidJsonText> =>
	Effect.fromResult(parseJson(text))

/**
 * The one parse behind `jsonFlag` and `jsonArgument`: the decoded value, or the value-free error
 * `failure` builds.
 */
const parsedJson =
	(failure: () => CliError.CliError) =>
	(raw: string): Effect.Effect<Json, CliError.CliError> =>
		Effect.mapError(decodeIntegers(raw), failure)

/**
 * The flag for a JSON-valued field: its text parsed with the number-preserving parse `mergeBody`
 * uses (digits past 2^53 stay a `JsonNumber`, objects have no prototype). A text that is not JSON
 * or holds a number that is not finite fails the flag with an error that names `--name` and never
 * the text.
 */
export const jsonFlag = (name: string) =>
	Flag.String(name).pipe(
		Flag.mapEffect(parsedJson(() => asCliError(usage(name, "is not valid JSON"))))
	)

/**
 * The positional argument twin of `jsonFlag` for an object-schema path parameter: its text parsed
 * the same way. A text that is not JSON fails with an error that names `<name>` and never the text.
 */
export const jsonArgument = (name: string) =>
	Argument.String(name).pipe(
		Argument.mapEffect(
			parsedJson(() =>
				asCliError(
					new UsageError({ subject: requestSubject, message: `<${name}>: is not valid JSON` })
				)
			)
		)
	)

const segmentsOf = (pointer: string): Option.Option<Arr.NonEmptyReadonlyArray<string>> =>
	Str.startsWith("/")(pointer)
		? Option.some(
				Arr.map(Str.split("/")(Str.slice(1)(pointer)), (token) => JsonPointer.unescapeToken(token))
			)
		: Option.none()

const setAt = (root: MergedObject, pointer: string, value: Json): Effect.Effect<void, UsageError> =>
	Option.match(segmentsOf(pointer), {
		onNone: () => Effect.fail(usage("body", "a field has no valid body pointer")),
		onSome: (segments) => {
			let node = root
			for (const segment of Arr.initNonEmpty(segments)) {
				const next = Option.filter(Rec.get(node, segment), isMergedObject)

				if (Option.isSome(next)) {
					node = next.value
				} else {
					const fresh = bare()

					node[segment] = fresh
					node = fresh
				}
			}

			node[Arr.lastNonEmpty(segments)] = value

			return Effect.void
		}
	})

/**
 * Whether every `JsonNumber` of a field value is a JSON number, walked with an explicit stack, so a deep value cannot
 * overflow it. A `JsonNumber` is checked against the JSON number grammar only: whether it is an integer is the flag's
 * check (`int64Flag`, `numericFlag`).
 */
const hasValidNumbers = (root: Json): boolean => {
	const pending: Json[] = [root]

	for (let value = pending.pop(); value !== undefined; value = pending.pop()) {
		if (value instanceof JsonNumber) {
			if (!isJsonNumberText(value.text)) {
				return false
			}
		} else if (Arr.isArray<Json>(value) || isJsonObject(value)) {
			for (const child of Arr.isArray<Json>(value) ? value : Rec.values(value)) {
				pending.push(child)
			}
		}
	}

	return true
}

/**
 * A container of a field value with the empty copy its members are written into.
 */
type Copying =
	| Readonly<{ _tag: "Array"; source: readonly Json[]; target: Json[] }>
	| Readonly<{ _tag: "Object"; source: JsonObject; target: MergedObject }>

/**
 * A container's empty copy (an array, or an object with no prototype), its members left to `pending`, or a scalar
 * itself.
 */
const copyOf = (value: Json, pending: Copying[]): Json => {
	if (Arr.isArray<Json>(value)) {
		const target: Json[] = []
		pending.push({ _tag: "Array", source: value, target })

		return target
	}

	if (!isJsonObject(value)) {
		return value
	}

	const target = bare()
	pending.push({ _tag: "Object", source: value, target })

	return target
}

/**
 * A field value as it enters the body: a deep copy whose objects have no prototype, so a later
 * field flag that writes `__proto__` beneath it sets an own key, as it does everywhere else. The copy keeps its own
 * stack, so a deep value cannot overflow it.
 */
const toNode = (root: Json): Json => {
	const pending: Copying[] = []
	const top = copyOf(root, pending)

	for (let item = pending.pop(); item !== undefined; item = pending.pop()) {
		if (item._tag === "Array") {
			for (const child of item.source) {
				item.target.push(copyOf(child, pending))
			}
		} else {
			for (const [key, child] of Rec.toEntries(item.source)) {
				item.target[key] = copyOf(child, pending)
			}
		}
	}

	return top
}

const encodeBytes = (bytes: Uint8Array, encoding: FieldEncoding): string =>
	encoding === "base64url" ? Base64Url.encodePadded(bytes) : Base64.encode(bytes)

const readEncoded = (
	field: FileField
): Effect.Effect<string, UsageError, FileSystem.FileSystem | Stdio.Stdio | StdinClaim> =>
	readFlagFile(field.path, field.flag).pipe(
		Effect.map((bytes) => encodeBytes(bytes, field.encoding))
	)

const decodeText = (bytes: Uint8Array, flag: string): Effect.Effect<string, UsageError> =>
	decodeUtf8(bytes, usage(flag, "is not valid UTF-8"))

/**
 * Records `secret` for the run when `RunCredentials` is present. It is optional so `mergeBody` and
 * `structuredBody` keep their requirements for callers that pass no secret field; every emitted
 * entry provides it, because `finalCatch` and `send` require it.
 */
const record = (secret: Secret): Effect.Effect<void> =>
	Effect.serviceOption(RunCredentials).pipe(
		Effect.flatMap(
			Option.match({
				onNone: () => Effect.void,
				onSome: (recorded) => Ref.update(recorded, (entries) => [...entries, secret])
			})
		)
	)

/**
 * One trailing `\r?\n`.
 */
const lineEnd: Readonly<RegExp> = regex("\r?\n$", "u")

/**
 * Strips one trailing `\r?\n`: the line end `echo value > file` writes. The one rule for a secret
 * read from a file, shared by credential files (`auth.ts`) and secret-file field flags; a second
 * line end is the value's own.
 */
export const stripLineEnd = (text: string): string => Str.replace(lineEnd, "")(text)

/**
 * A secret-file value: the text, read whole and UTF-8, with one trailing line end stripped (as a
 * credential file), recorded for the run before anything else can fail, and held `Redacted` until
 * the merge writes it.
 */
const readSecret = (
	field: SecretField
): Effect.Effect<Redacted.Redacted, UsageError, FileSystem.FileSystem | Stdio.Stdio | StdinClaim> =>
	readFlagFile(field.path, field.flag).pipe(
		Effect.flatMap((bytes) => decodeText(bytes, field.flag)),
		Effect.map((text) => Redacted.make(stripLineEnd(text))),
		Effect.tap((value) => record({ kind: "secret", label: field.flag, value }))
	)

const sourceOf = (
	options: WholeBody
): Effect.Effect<
	Option.Option<{ readonly bytes: Uint8Array; readonly flag: string }>,
	UsageError,
	FileSystem.FileSystem | Stdio.Stdio | StdinClaim
> =>
	Effect.flatMap(wholeBodyOf(options), (source) => {
		switch (source._tag) {
			case "Text": {
				return Effect.succeedSome({ bytes: encoder.encode(source.text), flag: "body" })
			}
			case "Unstated": {
				return Effect.succeedNone
			}
			case "Stdin": {
				return readFileBytes("-")
			}
			case "File": {
				return readFileBytes(source.path)
			}
		}
	})

/** `--body-file`'s bytes, read whole: a file by path, or stdin for `-`. */
const readFileBytes = (path: string) =>
	readBodyFile(path).pipe(Effect.map((bytes) => Option.some({ bytes, flag: bodyFileName })))

/**
 * The body members that admit one value, by RFC 6901 pointer from the body root, each as its JSON text: the request
 * sends them as it sends a constant parameter, and no flag reads them.
 */
type Constants = Readonly<Record<string, string>>

interface BodyOptions extends WholeBody {
	readonly constants: Constants
	readonly fields: Fields
	readonly required: boolean
	/**
	 * The body schema's reader, which the domain module writes: a closed object (`additionalProperties: false`) refuses
	 * a member no property declares (SCH-13) itself, so no option of the check decides the closure.
	 */
	readonly schema: Reader<unknown>
}

/** What each JSON type is called where a value of another type stands. */
const typeWords: Readonly<Record<JsonType, string>> = {
	string: "a string",
	number: "a number",
	integer: "an integer",
	boolean: "a boolean",
	null: "null",
	array: "an array",
	object: "an object"
}

/** What each limit keyword expects, worded around its limit. */
const limitWords: Readonly<Record<LimitKeyword, (limit: number) => string>> = {
	minimum: (limit) => `at least ${limit}`,
	maximum: (limit) => `at most ${limit}`,
	exclusiveMinimum: (limit) => `more than ${limit}`,
	exclusiveMaximum: (limit) => `less than ${limit}`,
	multipleOf: (limit) => `a multiple of ${limit}`,
	minLength: (limit) => `at least ${limit} characters`,
	maxLength: (limit) => `at most ${limit} characters`,
	minItems: (limit) => `at least ${limit} items`,
	maxItems: (limit) => `at most ${limit} items`,
	minProperties: (limit) => `at least ${limit} members`,
	maxProperties: (limit) => `at most ${limit} members`
}

/**
 * What the schema expects where a body breaks it, worded by the JSON Schema keyword it breaks: a value of another
 * `type`, not the `const` or no value the `enum` lists, a `required` member missing, a member `additionalProperties`
 * refuses or an item `items` refuses, a value the `false` schema refuses, a limit keyword's bound, repeated
 * `uniqueItems`, no alternative or more than one (`oneOf`), or the reader's own words for a keyword of its own. The
 * body's own value is never in it.
 */
const refusalWords = (refusal: Refusal): string => {
	switch (refusal._tag) {
		case "Type":
			return `expected ${typeWords[refusal.expected]}`
		case "Const":
			return `expected ${Formatter.format(refusal.expected)} (const)`
		case "Enum":
			return `expected one of ${Arr.join(
				Arr.map(refusal.expected, (value) => Formatter.format(value)),
				", "
			)} (enum)`
		case "Required":
			return "a required member is missing (required)"
		case "AdditionalProperties":
			return "a member the schema does not admit (additionalProperties)"
		case "AdditionalItems":
			return "an item the schema does not admit (items)"
		case "False":
			return "a value the schema forbids"
		case "Limit":
			return `expected ${limitWords[refusal.keyword](refusal.limit)} (${refusal.keyword})`
		case "UniqueItems":
			return "expected items that do not repeat (uniqueItems)"
		case "NoAlternative":
			return "expected one of its alternatives"
		case "ManyAlternatives":
			return "more than one alternative matches (oneOf)"
		case "Keyword":
			return refusal.reason
	}
}

/**
 * Where a body the schema refuses fails first, and what the schema expects there: ` at <JSON pointer>: <expectation>`,
 * the pointer RFC 6901's, or `: <expectation>` at the body's root. The value is not printed: a reader's issue holds no
 * input, so a secret in the body stays out of the message.
 */
const whereRefused = (issues: ReadIssues): string => {
	const first = Arr.headNonEmpty(issues)
	const path = Arr.map(first.path, (step) => JsonPointer.escapeToken(String(step)))
	return Arr.isReadonlyArrayEmpty(path)
		? `: ${refusalWords(first.refusal)}`
		: ` at /${Arr.join(path, "/")}: ${refusalWords(first.refusal)}`
}

/**
 * What the merge of the body sources settled on: no body, the operator's bytes as given, or the
 * merged value with its text. Every variant that carries text was asserted against the schema.
 */
type Merged =
	| { readonly _tag: "Empty" }
	| { readonly _tag: "Verbatim"; readonly bytes: Uint8Array; readonly text: string }
	| { readonly _tag: "Merged"; readonly text: string; readonly value: Json }

/**
 * The merge `mergeBody` and `structuredBody` share; `flag` names the source a failure blames, and
 * `parse` is the number-preserving parse that blames it.
 */
const mergeSources = (
	options: BodyOptions
): Effect.Effect<
	{
		readonly merged: Merged
		readonly parse: (text: string) => Effect.Effect<Json, UsageError>
	},
	UsageError,
	FileSystem.FileSystem | Stdio.Stdio | StdinClaim
> =>
	Effect.gen(function* merge() {
		const source = yield* sourceOf(options)
		const flag = Option.match(source, { onNone: () => "body", onSome: (found) => found.flag })
		const overrides = Arr.flatMap(Rec.toEntries(options.fields), ([pointer, field]) =>
			field._tag === "Overridden" ? [[pointer, field.value] as const] : []
		)
		const guarded =
			<A>(decode: (text: string) => Effect.Effect<A, InvalidJsonText>) =>
			(text: string): Effect.Effect<A, UsageError> =>
				Effect.mapError(decode(text), () => usage(flag, "is not valid JSON"))
		const parse = guarded(decodeRevived)
		const settled = (merged: Merged) => ({ merged, parse })
		const assert = (text: string) =>
			Effect.flatMap(guarded(decodePlain)(text), (value) =>
				options.schema(value).pipe(
					Effect.fromResult,
					Effect.mapError((issues) =>
						usage(flag, `the request body does not match its schema${whereRefused(issues)}`)
					)
				)
			)

		if (Option.isNone(source) && overrides.length === 0 && !options.required) {
			return settled({ _tag: "Empty" })
		}

		if (Option.isSome(source) && overrides.length === 0) {
			const text = yield* decodeText(source.value.bytes, flag)

			yield* assert(text)

			return settled({ _tag: "Verbatim", bytes: source.value.bytes, text })
		}

		const base = Option.isSome(source)
			? yield* decodeText(source.value.bytes, flag).pipe(Effect.flatMap(parse))
			: bare()

		if (!isMergedObject(base)) {
			return yield* usage(flag, "must be a JSON object to take field flags")
		}

		for (const [pointer, text] of Rec.toEntries(options.constants)) {
			const constant = yield* parse(text)
			yield* setAt(base, pointer, constant)
		}

		for (const [pointer, override] of overrides) {
			if (override instanceof SecretField) {
				const secret = yield* readSecret(override)

				yield* setAt(base, pointer, Redacted.value(secret))
				continue
			}

			const value = override instanceof FileField ? yield* readEncoded(override) : override
			if (!hasValidNumbers(value)) {
				return yield* usage(flag, "a number field is not a JSON number")
			}

			yield* setAt(base, pointer, toNode(value))
		}

		const text = jsonText(base)

		yield* assert(text)

		return settled({ _tag: "Merged", text, value: base })
	})

/**
 * The JSON request body from `--body` or `--body-file` and the field flags (design 4.5). Field
 * flags are keyed by RFC 6901 pointer from the body root and override the body; the objects they
 * touch have no prototype, so `__proto__`, `constructor` and `prototype` are ordinary own keys.
 * The merged value is asserted against `schema`, never decoded, and the merged value is what is
 * sent. Without a field flag the operator's bytes are sent verbatim. Otherwise the merged value
 * holds the body's constants, its members that admit one value, before the field flags are set; with
 * no input at all a required body is its constants alone (`{}` when it has none, still asserted) and
 * an optional one is empty. Failures name a flag and never a value or a path.
 */
export const mergeBody = (
	options: BodyOptions
): Effect.Effect<HttpBody.HttpBody, UsageError, FileSystem.FileSystem | Stdio.Stdio | StdinClaim> =>
	mergeSources(options).pipe(
		Effect.map(({ merged }) => {
			if (merged._tag === "Empty") {
				return HttpBody.empty
			}

			return HttpBody.uint8Array(
				merged._tag === "Verbatim" ? merged.bytes : encoder.encode(merged.text)
			)
		})
	)

/**
 * A structured request body (`application/x-www-form-urlencoded`) as the JSON value its encoder
 * takes, merged from the same sources by the same rules and failures as `mergeBody`. Numbers whose
 * text `JSON.parse` would change stay a `JsonNumber`, and objects have no prototype. With no input
 * an optional body is `NoInput` and a required one is its constants alone (`{}` when it has none).
 */
export const structuredBody = (
	options: BodyOptions
): Effect.Effect<FormInput, UsageError, FileSystem.FileSystem | Stdio.Stdio | StdinClaim> =>
	mergeSources(options).pipe(
		Effect.flatMap(({ merged, parse }) => {
			if (merged._tag === "Empty") {
				return Effect.succeed(noInput)
			}

			return Effect.map(
				merged._tag === "Merged" ? Effect.succeed(merged.value) : parse(merged.text),
				mergedInput
			)
		})
	)

/**
 * The `Content-Type` a declared request media key sends: the key itself, or any concrete string
 * when the key is a range (`image/*`), where the operator names the type.
 */
export type SentType<K> = K extends `${string}*${string}` ? string : K

/**
 * The request body alternative `--content-type` chose (design 6.6): the declared key, the
 * `Content-Type` it sends, and the body value for that key. A union over the keys of `V`, so the
 * key narrows the body.
 */
export type Chosen<V> = {
	readonly [P in keyof V & string]: {
		readonly body: V[P]
		readonly contentType: SentType<P>
		readonly key: P
	}
}[keyof V & string]

/**
 * The body flags of one request media key that do not apply to it, each mapped to whether the
 * operator supplied it.
 */
export type ForeignFlags = Readonly<Record<string, boolean>>

/**
 * One request body alternative as `selectBody` runs it: given the `Content-Type` the negotiation
 * chose, its key, the type it sends and its body.
 */
type Chooser = (contentType: string) => Effect.Effect<unknown, unknown, unknown>

/**
 * The effect a chooser returns.
 */
type Returned<F> = F extends (contentType: string) => infer R ? R : never

/**
 * Each alternative of `A` as the chooser it is, read through its own success, failure and
 * services: what lets the picked alternative keep its key's types.
 */
type Choosers<A> = {
	readonly [K in keyof A]: (
		contentType: string
	) => Effect.Effect<
		Effect.Success<Returned<A[K]>>,
		Effect.Error<Returned<A[K]>>,
		Effect.Services<Returned<A[K]>>
	>
}

/**
 * The alternative of an exact media key (`application/json`): it sends the key itself as its
 * `Content-Type`.
 */
export const exactBody =
	<const K extends string, A, E, R>(key: K, body: Effect.Effect<A, E, R>) =>
	(): Effect.Effect<{ readonly body: A; readonly contentType: K; readonly key: K }, E, R> =>
		Effect.map(body, (value) => ({ body: value, contentType: key, key }))

/**
 * The alternative of a range key (`image/*`): it sends the concrete type the operator named
 * inside the range as its `Content-Type`.
 */
export const rangeBody =
	<const K extends string, A, E, R>(key: K, body: Effect.Effect<A, E, R>) =>
	(
		contentType: string
	): Effect.Effect<{ readonly body: A; readonly contentType: string; readonly key: K }, E, R> =>
		Effect.map(body, (value) => ({ body: value, contentType, key }))

/**
 * The request body for the media key `--content-type` selects (design 6.6). `alternatives` maps
 * each declared request media key to its `exactBody` or `rangeBody`, each over its unevaluated body
 * effect, whose value type is that key's own; only the chosen one is run, so the others' flag
 * refusals never fire and stdin is read at most once. `foreign` lists, for every key, the body flags
 * that do not apply to it, none for a key every body flag applies to: one the operator supplied is a `UsageError` (exit 2) before any alternative
 * runs, so no input is dropped silently. Returns the chosen key, the `Content-Type` to send, and
 * the body: one member of `Chosen`. A key the media declaration lists without an alternative is a
 * defect of the generated code, not of the operator.
 */
export const selectBody = <A extends Choosers<A>>(options: {
	readonly alternatives: A
	readonly chosen: Negotiate.MediaChoice
	readonly foreign: NoInfer<{ readonly [P in keyof A & string]: ForeignFlags }>
	readonly media: MediaDeclaration
}): Effect.Effect<
	Effect.Success<Returned<A[keyof A & string]>>,
	UsageError | Effect.Error<Returned<A[keyof A & string]>>,
	Effect.Services<Returned<A[keyof A & string]>>
> =>
	Effect.gen(function* select() {
		const picked = yield* Negotiate.selectRequestMedia(options.media, options.chosen)
		const declared: Readonly<Record<string, Chooser>> = options.alternatives
		const isAlternative = (key: string): key is keyof A & string => Rec.has(declared, key)
		const { contentType, key } = picked

		if (!isAlternative(key)) {
			return yield* Effect.die(
				new Error("selectBody: a declared request media key has no body alternative")
			)
		}

		const misplaced = Option.map(
			Arr.findFirst(Rec.toEntries(options.foreign[key]), ([, gave]) => gave),
			([flag]) => flag
		)

		if (Option.isSome(misplaced)) {
			return yield* new UsageError({
				subject: flagSubject(misplaced.value),
				message: `--${misplaced.value}: does not apply to --content-type ${key}`
			})
		}

		return yield* options.alternatives[key](contentType)
	})

/**
 * One option flag of a multipart part (design 6.3): its name, whether the operator gave it, and
 * whether a sent part needs it. `--<part>-content-type` is required when its part lists several
 * types (ENC-10).
 */
export type PartOption = readonly [flag: string, given: boolean, required: boolean]

/**
 * Checks a multipart part's option flags against whether the part is sent, before any request: an
 * option given without its part, and a required one missing while the part is sent, are each a
 * `UsageError` naming the option. A given option is never dropped silently.
 */
export const partOptions = (
	part: string,
	sent: boolean,
	options: readonly PartOption[]
): Effect.Effect<void, UsageError> => {
	for (const [flag, gave, required] of options) {
		if (gave && !sent) {
			return Effect.fail(usage(flag, `applies only with --${part}`))
		}

		if (required && sent && !gave) {
			return Effect.fail(usage(flag, `this request needs it when --${part} is given`))
		}
	}

	return Effect.void
}
