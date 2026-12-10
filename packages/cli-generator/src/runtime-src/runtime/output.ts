import { regex } from "arkregex"
import type { PlatformError, Scope } from "effect"
import {
	Array as Arr,
	Bytes,
	Cause,
	Config,
	Console,
	Context,
	Data,
	Duration,
	Effect,
	FileSystem,
	Formatter,
	Layer,
	Option,
	Order,
	Path,
	Predicate,
	Record as Rec,
	Redacted,
	Ref,
	Result,
	Runtime,
	Sink,
	Stdio,
	Stream,
	String as Str
} from "effect"
import type { Command, HelpDoc } from "effect/cli"
import { CliError, CliOutput, Flag, GlobalFlag } from "effect/cli"
import { Headers, HttpClientRequest, Url, UrlParams } from "effect/http"
import type { HttpClientResponse } from "effect/http"
import {
	ApiResponseError,
	CredentialMissing,
	eventJson,
	flagSubject,
	notJson,
	OutputError,
	RedirectRefused,
	requestSubject,
	ResponseStreamError,
	StreamEventError,
	TransportError,
	uncapped as noRetryCap,
	UsageError,
	wholeStream
} from "#domain/errors.ts"
import type { RequestId, RetryCap } from "#domain/errors.ts"
import type { Credential, Placeholder, SecurityRequirement } from "#runtime/auth.ts"
import {
	allowCredentialsForBaseUrl,
	attach,
	attachPlaceholders,
	credentialOrigins,
	evaluate,
	placeholder,
	plaintextWarning,
	presentsCertificate,
	preview,
	Schemes,
	sensitiveHeaderNames,
	withheldCertificateClause
} from "#runtime/auth.ts"
import {
	baseUrlSetting,
	requestUrl,
	resolve,
	select,
	serverSetting,
	Servers,
	serverVariableSetting
} from "#runtime/base-url.ts"
import type { ServerLevel } from "#runtime/base-url.ts"
import {
	decodedQueryName,
	decodeWholeNumber,
	querySeparator,
	decideRetry,
	redirectLoop,
	requestHeaderValue,
	RetryAfterCap,
	byBackoff,
	serverDelay,
	retryBudget,
	retryLabel,
	retryTransform,
	stopRetrying,
	sendOrder,
	setUserAgent,
	Transport,
	verboseSetting,
	verboseTransform,
	withUserAgent,
	wouldRetry
} from "#runtime/client.ts"
import type { RetryDecision } from "#runtime/client.ts"
import { asCliError, printStderr } from "#runtime/input.ts"
import type { MediaDeclaration } from "#runtime/negotiate.ts"
import { accept as acceptValue, dispatchResponse } from "#runtime/negotiate.ts"
import type { BodyMedia, MediaChoice } from "#runtime/negotiate.ts"
import type { ScrubEntry } from "#runtime/redact.ts"
import {
	dropTrailingFragment,
	encoder,
	queryWireForm,
	redactedPlaceholder,
	RunCredentials,
	scrub as scrubValues,
	scrubAround
} from "#runtime/redact.ts"
import {
	classify,
	isBodiless,
	mapClientError,
	matchResponse,
	toApiResponseError
} from "#runtime/response.ts"
import type { RequestIdHeader } from "#runtime/response.ts"
import {
	compactJsonText,
	jsonSeqRecords,
	ndjsonRecords,
	sequentialCodecOf
} from "#runtime/sequential.ts"
import type { EventContract, EventFailed, EventTable, StopAt } from "#runtime/sse.ts"
import { eventStream, hasLifecycle, openContract, readsState, StopPoint } from "#runtime/sse.ts"
import { utf8Chunks, utf8Text } from "#runtime/utf8.ts"

/**
 * The default of `--max-record-bytes` (runtime/output.ts MaxRecordBytes): the most UTF-8 bytes one record of a
 * sequential response (an SSE event, an NDJSON or JSON Lines line, a JSON text sequence item) may hold before the run
 * fails with exit 5. The operator sets another with the flag.
 *
 * @limitKind provisional
 * @owner the generated CLI's sequential response reader (runtime/sequential.ts, runtime/sse.ts)
 * @unit bytes
 * @scope the default bound on one record of one sequential response a generated CLI reads, held in memory until the
 *   record ends
 * @guards a server that never ends a record (no newline, no blank line) would grow the one record's buffer until the
 *   CLI runs out of memory, worst under --follow, which reads a live stream for as long as it lasts
 * @measure record the largest single records the corpus APIs' streams send (OpenAI's and Stripe's streamed events, a
 *   Kubernetes watch, GitHub's event stream) and keep a bound with its headroom over the largest stated
 * @origin planner choice P6 (docs/project.md names no number), written with no evidence
 * @recorded 2026-11-16
 */
export const defaultMaxRecordBytes = 16 * 1024 * 1024

/**
 * `--output <path>` writes the response body to a file; `-` writes it to stdout.
 */
export const OutputPath = GlobalFlag.Setting("output")({
	flag: Flag.String("output").pipe(
		Flag.optional,
		Flag.withDescription("Write the response body to <path>, or to stdout when <path> is -")
	)
})

/**
 * `--force` lets `--output <path>` replace an existing file.
 */
export const Force = GlobalFlag.Setting("force")({
	flag: Flag.Boolean("force").pipe(
		Flag.withDescription("Replace an existing --output file"),
		Flag.withDefault(false)
	)
})

/**
 * `--raw` writes a sequential response (SSE, NDJSON/JSONL, JSON-seq) as the bytes received
 * instead of one JSON value per line (design 4.6).
 */
export const Raw = GlobalFlag.Setting("raw")({
	flag: Flag.Boolean("raw").pipe(
		Flag.withDescription("Write a streamed response as the bytes received, not one item per line"),
		Flag.withDefault(false)
	)
})

const isPositive = (n: number): boolean => n >= 1

const recordBytesRangeMessage = (): string => "must be 1 or more"

/**
 * `--max-record-bytes` bounds one record of a sequential response, in UTF-8 bytes; its default is the runtime's
 * `defaultMaxRecordBytes`.
 */
export const MaxRecordBytes = GlobalFlag.Setting("max-record-bytes")({
	flag: Flag.Int("max-record-bytes").pipe(
		Flag.filter(isPositive, recordBytesRangeMessage),
		Flag.withDescription("Largest record of a streamed response, in bytes"),
		Flag.withDefault(defaultMaxRecordBytes)
	)
})

const errorFormats = ["text", "json"] as const

/**
 * How errors render on stderr (design 7.4): `text` lines, or one `json` object.
 */
export type ErrorFormat = (typeof errorFormats)[number]

/**
 * `--error-format text|json`. The flag holds only the operator's choice; `recordRun` applies the
 * fallbacks, because the env name needs the prefix the root supplies.
 */
export const errorFormatSetting = GlobalFlag.Setting("error-format")({
	flag: Flag.Literals("error-format", errorFormats).pipe(
		Flag.withDescription("Print errors as text lines or as one JSON object"),
		Flag.optional
	)
})

/**
 * `--dry-run` prints the request `send` would send, with every credential replaced, and sends
 * nothing (design 4.6, D-OUT3).
 */
export const dryRunSetting = GlobalFlag.Setting("dry-run")({
	flag: Flag.Boolean("dry-run").pipe(
		Flag.withDescription("Print the request with credentials replaced instead of sending it"),
		Flag.withDefault(false)
	)
})

/**
 * `--help` without effect's `-h` alias. A flag value that starts with "-" lexes as short options,
 * so with `-h` registered, `--hostname -bad_.host-` would run help and exit 0 with no request
 * sent; without it the value is a usage error (exit 2). It runs effect's built-in help.
 */
export const HelpFlag: GlobalFlag.Action<boolean> = GlobalFlag.Action({
	flag: Flag.Boolean("help").pipe(
		Flag.withDescription("Show help information"),
		Flag.withDefault(false)
	),
	run: GlobalFlag.Help.run
})

/**
 * `--version` without effect's `-v` alias, for the reason `HelpFlag` drops `-h`.
 */
export const VersionFlag: GlobalFlag.Action<boolean> = GlobalFlag.Action({
	flag: Flag.Boolean("version").pipe(
		Flag.withDescription("Show version information"),
		Flag.withDefault(false)
	),
	run: GlobalFlag.Version.run
})

/**
 * The generated CLI's built-in global flags (design 4.3), in precedence order: every effect
 * default but `--wizard`, with help and version carrying no short alias. `bin.ts` provides them
 * through `CliConfig.layer`.
 */
export const builtIns = [
	HelpFlag,
	VersionFlag,
	GlobalFlag.Completions,
	GlobalFlag.LogLevel
] as const

/**
 * How to pass a flag value that starts with "-": the line of the root help's last section,
 * `FLAG VALUES`.
 */
export const dashValueEscape = 'Write a flag value that starts with "-" as --flag=-value'

/**
 * A response body: the media key it dispatched to and its bytes, not yet read.
 */
export interface ResponseBody<E, R = never> {
	readonly media: BodyMedia
	readonly bytes: Stream.Stream<Uint8Array, E, R>
}

/**
 * A text-family media type. It captures nothing, and its case-insensitive literals are too many for arkregex to type,
 * so it is compiled untyped (`regex.as`).
 */
const textMediaType: Readonly<RegExp> = regex.as(
	"^(?:text/|application/(?:json|xml|x-www-form-urlencoded)\\b|[^;]*\\+(?:json|xml)\\b)",
	"iu"
)

/**
 * Whether the media type is text-family. Unrecognized media types count as binary.
 */
const isText = (mediaType: string): boolean => textMediaType.test(Str.trim(mediaType))

/**
 * Whether a platform failure's cause is Node's `EPIPE`: the reader of the pipe went away.
 */
const isEpipe = (cause: unknown): boolean =>
	Predicate.hasProperty(cause, "code") && cause.code === "EPIPE"

const isBrokenPipe = (error: PlatformError.PlatformError): boolean =>
	error.reason._tag === "Unknown" && isEpipe(error.reason.cause)

const stdoutPath = "-"

/**
 * The reader went away: stop streaming, report success (design 13.1 R5).
 */
class StdoutClosed extends Data.TaggedError("StdoutClosed") {}

const stdoutFailure = (failure: PlatformError.PlatformError): OutputError | StdoutClosed =>
	isBrokenPipe(failure)
		? new StdoutClosed()
		: new OutputError({ path: stdoutPath, reason: "write" })

const toStdout = <E, R>(
	body: Stream.Stream<Uint8Array, E, R>
): Effect.Effect<void, E | OutputError, R | Stdio.Stdio> =>
	Effect.gen(function* step1() {
		const stdio = yield* Stdio.Stdio
		const sink = Sink.mapError(stdio.stdout(), stdoutFailure)

		yield* Stream.run(body, sink)
	}).pipe(Effect.catchTag("StdoutClosed", () => Effect.void))

const writeError = (path: string) => () => new OutputError({ path, reason: "write" })

/**
 * Refuse an existing `--output` target with `OutputError` exists. `send` runs it before the
 * request is sent, so a refusal never discards the answer of a request that took effect (a POST's
 * one-time id or secret); `toFile` runs it again, and its `link` still refuses a path created after
 * both checks.
 */
const refuseExisting = (target: string): Effect.Effect<void, OutputError, FileSystem.FileSystem> =>
	Effect.gen(function* checkTarget() {
		const fs = yield* FileSystem.FileSystem

		if (yield* fs.exists(target).pipe(Effect.mapError(writeError(target)))) {
			return yield* new OutputError({ path: target, reason: "exists" })
		}
	})

/**
 * Write the body to a temp file `makeTempFile` puts in a fresh sibling directory of `target`, then move it into place:
 * with `force` by rename, else by link, which fails on an existing path, so a racing creator is never overwritten.
 * Removing the temp file's directory, however the write ends, removes both.
 */
const toFile = <E, R>(
	body: Stream.Stream<Uint8Array, E, R>,
	target: string,
	force: boolean
): Effect.Effect<void, E | OutputError, R | FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* step2() {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const failWrite = writeError(target)

		if (!force) {
			yield* refuseExisting(target)
		}

		const temp = yield* fs
			.makeTempFile({ directory: path.dirname(target), prefix: ".output-", suffix: ".tmp" })
			.pipe(Effect.mapError(failWrite))

		return yield* Effect.gen(function* step3() {
			yield* Stream.run(body, fs.sink(temp).pipe(Sink.mapError(failWrite)))

			yield* force
				? fs.rename(temp, target).pipe(Effect.mapError(failWrite))
				: fs
						.link(temp, target)
						.pipe(
							Effect.mapError((error) =>
								error.reason._tag === "AlreadyExists"
									? new OutputError({ path: target, reason: "exists" })
									: failWrite()
							)
						)
		}).pipe(
			Effect.ensuring(
				Effect.ignore(fs.remove(path.dirname(temp), { force: true, recursive: true }))
			)
		)
	})

/**
 * A record framer: one record's text per element, without a line terminator.
 */
type Framer = (
	maxRecordBytes: number
) => <E, R>(
	body: Stream.Stream<Uint8Array, E, R>
) => Stream.Stream<string, E | ResponseStreamError, R>

/**
 * The record framers of the sequential codecs that frame records (design 4.6, 5); `text/event-stream` is read by
 * events (`eventStream`).
 */
const framers: Readonly<Record<"jsonseq" | "ndjson", Framer>> = {
	jsonseq: jsonSeqRecords,
	ndjson: ndjsonRecords
}

/**
 * Whether a body of this media type is printed as text: text-family (`isText`) or a sequential type
 * (`sequentialCodecOf`). The binary terminal guard and the `--dry-run` body both decide by it.
 */
const printsAsText = (mediaType: string): boolean =>
	isText(mediaType) || sequentialCodecOf(mediaType) !== undefined

/** Whether a response body prints as text: dispatched to a key that does (`printsAsText`); an undispatched one is binary. */
const bodyPrintsAsText = (media: BodyMedia): boolean =>
	media._tag === "Dispatched" && printsAsText(media.key)

const rawRequested = Raw.pipe(Effect.serviceOption, Effect.map(Option.getOrElse(() => false)))

const recordBound = MaxRecordBytes.pipe(
	Effect.serviceOption,
	Effect.map(Option.getOrElse(() => defaultMaxRecordBytes))
)

/**
 * Each record as one LF-terminated line, its own chunk, so the sink writes it as it arrives.
 */
const asLines = <E, R>(records: Stream.Stream<string, E, R>): Stream.Stream<Uint8Array, E, R> =>
	records.pipe(
		Stream.map((record) => `${record}\n`),
		Stream.encodeText
	)

/**
 * What a command reads of an SSE response: the event contract its matched media key names, and where it stops.
 */
interface EventPlan {
	readonly contract: EventContract
	readonly stopAt: StopAt
}

/**
 * The plan of an SSE response whose media key names no contract: every event an item printed as text, read to the end
 * of the body.
 */
const openPlan: EventPlan = { contract: openContract, stopAt: "ready" }

/**
 * The bytes a 2xx response writes, and whether they are binary, by its matched media key (design 4.6): an SSE body one
 * JSON line per event under its event plan (`eventStream`), stopping at the plan's stop point, or under `--raw` the
 * bytes received to that point; an NDJSON or JSON-seq body one compact JSON line per record; each event or record
 * bounded by `--max-record-bytes`. Under `--raw`, an SSE body whose contract names no role, and any other type, are the
 * bytes received; only a type that does not print as text (`printsAsText`) is binary.
 */
const responseBytes = <E, R>(response: ResponseBody<E, R>, plan: EventPlan) =>
	Effect.gen(function* framedBytes() {
		const raw = yield* rawRequested
		const maxRecordBytes = yield* recordBound
		const codec =
			response.media._tag === "Dispatched" ? sequentialCodecOf(response.media.key) : undefined
		const asReceived = { binary: !bodyPrintsAsText(response.media), bytes: response.bytes }
		if (codec === "sse" && !(raw && !hasLifecycle(plan.contract))) {
			return {
				binary: false,
				bytes: eventStream({
					contract: plan.contract,
					maxRecordBytes,
					output: raw ? "bytes" : "lines",
					stopAt: plan.stopAt
				})(response.bytes)
			}
		}

		return codec === undefined || codec === "sse" || raw
			? asReceived
			: { binary: false, bytes: response.bytes.pipe(framers[codec](maxRecordBytes), asLines) }
	})

/**
 * The destination the output settings name: with `--output <path>` a temp sibling renamed into
 * place (an existing path is refused unless `--force`), else stdout (`--output -` is stdout).
 * `binary` refuses a terminal before the body is read unless `--output -` is given. EPIPE on
 * stdout stops the stream and succeeds.
 */
const writeStream = <E, R>(
	bytes: Stream.Stream<Uint8Array, E, R>,
	binary: boolean
): Effect.Effect<
	void,
	E | OutputError | UsageError,
	| R
	| FileSystem.FileSystem
	| GlobalFlag.Setting.Identifier<"force">
	| GlobalFlag.Setting.Identifier<"output">
	| Path.Path
	| Stdio.Stdio
> =>
	Effect.gen(function* step4() {
		const output = yield* OutputPath
		const force = yield* Force
		const target = Option.getOrUndefined(output)

		if (target !== undefined && target !== stdoutPath) {
			return yield* toFile(bytes, target, force)
		}

		if (target === undefined && binary) {
			const stdio = yield* Stdio.Stdio

			if (yield* stdio.stdoutIsTerminal) {
				return yield* new UsageError({
					subject: flagSubject("output"),
					message:
						"refusing to write binary output to a terminal; use --output <path> or --output -"
				})
			}
		}

		return yield* toStdout(bytes)
	})

/**
 * Write a response body as received to its destination: stdout, or with `--output <path>` a temp
 * sibling renamed into place (an existing path is refused unless `--force`). `--output -` is
 * stdout. Binary media to a terminal is refused before the body is read unless `--output -` is
 * given; the sequential types (`printsAsText`) are text, so their raw bytes (`--raw`) are not.
 * EPIPE on stdout stops the stream and succeeds.
 */
export const writeBody = <E, R>(response: ResponseBody<E, R>) =>
	writeStream(response.bytes, !bodyPrintsAsText(response.media))

/**
 * Write a 2xx response body by its matched media key (`responseBytes`), an SSE body under
 * `openPlan`. Sequential lines are text, so the binary terminal guard does not apply to them.
 */
export const writeResponse = <E, R>(response: ResponseBody<E, R>) =>
	Effect.flatMap(responseBytes(response, openPlan), (framed) =>
		writeStream(framed.bytes, framed.binary)
	)

/**
 * C0 except LF and TAB, DEL, C1, format characters (bidi controls among them), U+2028, U+2029 and
 * lone surrogates: the set the help text removes at generation (design 7.4).
 */
const unsafeText: Readonly<RegExp> = regex(
	"(?![\\n\\t])[\\p{Cc}\\p{Cf}\\p{Cs}\\u2028\\u2029]",
	"gu"
)

/**
 * Remove the characters that can drive a terminal or hide text. LF and TAB stay.
 */
export const sanitize: (text: string) => string = Str.replaceAll(unsafeText, "")

/**
 * Credential values scrubbed, then the text sanitized, then scrubbed again (design 7.4, audit
 * S2), so neither a credential holding a removed character nor one split by them survives: an error body as it is
 * printed, whole.
 */
export const scrubbedAndSanitized = (text: string, credentials: readonly ScrubEntry[]): string =>
	scrubAround(text, credentials, sanitize)

/**
 * A failure event's JSON data as `--error-format json` prints it, a JSON value: the compact text scrubbed and sanitized
 * as an error body is, when the result is still one JSON text; none otherwise, where only the data's text is printed.
 */
const jsonData = (text: string, credentials: readonly ScrubEntry[]): Option.Option<string> =>
	compactJsonText(scrubbedAndSanitized(text, credentials))

/**
 * Read an error response body whole for `ApiResponseError.body`, as text, scrubbed, sanitized and scrubbed again. An
 * error body is the server's answer to this run, read to its end as the success body is, and printed in full. A body
 * whose bytes are no UTF-8 fails with `invalidText`: it has no text to print.
 */
export const readErrorBody = <E, R>(
	body: Stream.Stream<Uint8Array, E, R>,
	credentials: readonly ScrubEntry[]
): Effect.Effect<string, E | ResponseStreamError, R> =>
	body.pipe(
		Stream.mkUint8Array,
		Effect.flatMap((read) =>
			Option.match(Option.fromUndefinedOr(utf8Text(read)), {
				onNone: () =>
					Effect.fail(new ResponseStreamError({ item: wholeStream, reason: "invalidText" })),
				onSome: (text) => Effect.succeed(scrubbedAndSanitized(text, credentials))
			})
		)
	)

/**
 * The errors the runtime raises by design (design 7.1), the errors `send` fails with, each rendered through
 * `renderError`.
 */
export type KnownError =
	| ApiResponseError
	| CredentialMissing
	| OutputError
	| RedirectRefused
	| ResponseStreamError
	| StreamEventError
	| TransportError
	| UsageError

const isKnownError = (error: unknown): error is KnownError =>
	error instanceof ApiResponseError ||
	error instanceof CredentialMissing ||
	error instanceof OutputError ||
	error instanceof RedirectRefused ||
	error instanceof ResponseStreamError ||
	error instanceof StreamEventError ||
	error instanceof TransportError ||
	error instanceof UsageError

const lineBreaks: Readonly<RegExp> = regex("[\\n\\t]+", "gu")

const oneLine: (text: string) => string = Str.replaceAll(lineBreaks, " ")

const singleLine = (text: string, credentials: readonly ScrubEntry[]): string =>
	oneLine(scrubbedAndSanitized(text, credentials))

/**
 * The sentence a message carries when the failed request is one D-AD7 would retry (SM-16):
 * running it again is safe. After a request D-AD7 would not retry, no message carries it.
 */
export const retryHint = "The request is idempotent, so running the command again is safe."

/**
 * The sentence a failure event's message carries when the event said retrying is safe: the server's own word that the
 * request took no effect.
 */
export const eventRetryHint =
	"The server reported that the request took no effect, so running the command again is safe."

/**
 * The sentence the text form adds when retrying stopped because the server's `Retry-After`
 * exceeded the `--timeout` cap (design 7.4, m3 P14).
 */
const cappedSentence = (seconds: number): string =>
	`Retrying stopped: the server's Retry-After of ${seconds} second${seconds === 1 ? "" : "s"} ` +
	"exceeds the --timeout cap."

/**
 * The failures of an exchange with the server, the errors a retry hint may follow (SM-16).
 */
const isExchangeFailure = (error: KnownError): boolean =>
	error._tag === "ApiResponseError" ||
	error._tag === "TransportError" ||
	error._tag === "ResponseStreamError"

/**
 * The sentence a known error carries after its message: for a failure event, `eventRetryHint` when the event said
 * retrying is safe, whatever the method; for another exchange failure, `retryHint` when `methodRetried`, the method
 * `send` recorded being one D-AD7 would retry.
 */
const hintOf = (error: KnownError, methodRetried: boolean): Option.Option<string> => {
	if (error._tag === "StreamEventError") {
		return error.retrySafe ? Option.some(eventRetryHint) : Option.none()
	}

	return methodRetried && isExchangeFailure(error) ? Option.some(retryHint) : Option.none()
}

/**
 * The body a known error carries: an `ApiResponseError`'s body or a `StreamEventError`'s event data, scrubbed and
 * sanitized; empty for every other error.
 */
const errorBodyOf = (error: KnownError, credentials: readonly ScrubEntry[]): string => {
	if (error._tag === "ApiResponseError") {
		return scrubbedAndSanitized(error.body, credentials)
	}

	return error._tag === "StreamEventError" ? scrubbedAndSanitized(error.data, credentials) : ""
}

/**
 * The text printed on stderr for a known error (design 7.4): `Error: <message>`; for an
 * `ApiResponseError` whose retrying stopped at the cap, the sentence naming the server's
 * `Retry-After`; its hint (`hintOf`); for an `ApiResponseError` then `Request ID: <id>` when set;
 * then the body (`errorBodyOf`, omitted when empty). Every part is scrubbed and sanitized again
 * here, because the error may come from anywhere.
 */
export const renderError = (
	error: KnownError,
	credentials: readonly ScrubEntry[],
	methodRetried: boolean
): string => {
	const capped =
		error._tag === "ApiResponseError" && error.retryCap._tag === "Capped"
			? [cappedSentence(error.retryCap.seconds)]
			: []
	const requestId =
		error._tag === "ApiResponseError" && error.requestId._tag === "Identified"
			? [`Request ID: ${singleLine(error.requestId.id, credentials)}`]
			: []
	const body = errorBodyOf(error, credentials)

	return Arr.join(
		[
			`Error: ${singleLine(error[CliError.userMessage], credentials)}`,
			...capped,
			...Option.toArray(hintOf(error, methodRetried)),
			...requestId,
			...(body === "" ? [] : [body])
		],
		"\n"
	)
}

const base = CliOutput.defaultFormatter({ colors: false })

const invalidValueMessage = (error: CliError.InvalidValue): string => {
	const subject = error.kind === "flag" ? `flag --${error.option}` : `argument <${error.option}>`

	return `Invalid value for ${subject}. Run with --help for usage.`
}

const valueFreeMessage = (error: CliError.CliError): string =>
	error._tag === "InvalidValue" ? invalidValueMessage(error) : base.formatCliError(error)

const errorsText = (messages: readonly string[]): string =>
	messages.length === 0
		? ""
		: `\nERROR${messages.length === 1 ? "" : "S"}\n${Arr.join(
				Arr.map(messages, (message) => `  ${message}`),
				"\n"
			)}`

/**
 * Renders a `CliError.InvalidValue` by its kind and the flag it names (its option field) only: its `value` is the raw flag text
 * and its `expected` can quote it (design 7.5, SM-3). Everything else renders as the default
 * formatter does, without colors.
 */
export const valueFreeFormatter: CliOutput.Formatter = {
	formatCliError: valueFreeMessage,
	formatError: (error) => errorsText([valueFreeMessage(error)]),
	formatErrors: (errors) => errorsText(Arr.map(errors, valueFreeMessage)),
	formatHelpDoc: base.formatHelpDoc,
	formatVersion: base.formatVersion
}

/**
 * Exit 70: a failure no error class names, a defect in the program. It is already printed.
 */
export class InternalError extends Data.TaggedError("InternalError") {
	override readonly [Runtime.errorExitCode] = 70

	override readonly [Runtime.errorReported] = false
}

/**
 * What a defect says of itself: the defect when it is a string, else its `message` when that is a string.
 */
const defectMessage = (defect: unknown): Option.Option<string> => {
	if (Predicate.isString(defect)) {
		return Option.some(defect)
	}

	return Predicate.hasProperty(defect, "message") && Predicate.isString(defect.message)
		? Option.some(defect.message)
		: Option.none()
}

const rawMessage = (error: CliError.CliError): string =>
	error._tag === "InvalidValue" ? invalidValueMessage(error) : error.message

/**
 * The text printed on stderr for a `CliError`, or `undefined` when there is nothing to print:
 * help with no parse errors, which `Command.run` has already presented. It has the layout of
 * `valueFreeFormatter`, so an `InvalidValue` shows its kind and option, never its value; other
 * messages stay raw, because the default formatter escapes C0 characters into text that no longer
 * matches a credential holding them (audit S2). The caller scrubs and sanitizes the result.
 */
const renderCliError = (error: CliError.CliError): string | undefined => {
	const errors = error._tag === "ShowHelp" ? error.errors : [error]

	return errors.length === 0 ? undefined : errorsText(Arr.map(errors, rawMessage))
}

/**
 * Print already scrubbed text, then fail again with `error` marked reported, so its exit code
 * stands and nothing renders it a second time.
 */
const reportOnce = <E extends object>(
	text: string,
	error: E
): Effect.Effect<never, E, Stdio.Stdio> =>
	printStderr(text).pipe(
		Effect.andThen(Effect.fail(Object.assign(error, { [Runtime.errorReported]: false })))
	)

/**
 * What the run recorded for its error rendering (design 7.4 revision 31b): the effective format, `Recorded` once
 * `recordRun` ran; the retry-hint input, `Sent` once `send` reached the client; and the implicit help `presenter` held
 * back until the run's outcome decides whether it prints, `Held` until it is taken.
 */
export interface RunRecordState {
	readonly format:
		| { readonly _tag: "Unrecorded" }
		| { readonly _tag: "Recorded"; readonly format: ErrorFormat }
	readonly help: { readonly _tag: "Unheld" } | { readonly _tag: "Held"; readonly text: string }
	readonly sent:
		| { readonly _tag: "Unsent" }
		| { readonly _tag: "Sent"; readonly idempotencyKey: boolean; readonly method: string }
}

/** A run's record before anything is recorded. */
export const freshRecord: RunRecordState = {
	format: { _tag: "Unrecorded" },
	help: { _tag: "Unheld" },
	sent: { _tag: "Unsent" }
}

/**
 * The run-scoped error-rendering record, provided outside the final catch like `RunCredentials`.
 * Every reader and writer takes it with `Effect.serviceOption`; without it the documented default
 * applies: format `text` (or, in `finalCatch`, `<PREFIX>_ERROR_FORMAT`) and no retry hint.
 */
export class RunRecord extends Context.Service<RunRecord, Ref.Ref<RunRecordState>>()(
	"@bjornpagen/grizzle-cli-generator/runtime-src/runtime/output/RunRecord"
) {}

/**
 * A fresh record per run: nothing recorded yet.
 */
export const runRecordLayer: Layer.Layer<RunRecord> = Layer.effect(RunRecord)(Ref.make(freshRecord))

const errorFormatName = (envPrefix: string): string => `${envPrefix}_ERROR_FORMAT`

/**
 * `<envPrefix>_ERROR_FORMAT`, read by that explicit name (memo 6f21e261), then `text`. A value
 * other than `text` or `json` is a `UsageError` naming the variable, never the value.
 */
const envErrorFormat = Effect.fnUntraced(function* readErrorFormat(envPrefix: string) {
	const name = errorFormatName(envPrefix)
	const invalid = new UsageError({
		subject: flagSubject(name),
		message: `${name} must be text or json`
	})
	const env = yield* Config.option(Config.Literals(errorFormats, name)).pipe(
		Effect.mapError(() => invalid)
	)

	return Option.getOrElse(env, () => "text" as const)
})

/**
 * The operator's `--error-format`, if the root registers the setting and the flag was given.
 */
const flagErrorFormat = errorFormatSetting.pipe(Effect.serviceOption, Effect.map(Option.flatten))

/**
 * Record the run's effective error format (design 7.4 revision 31b): `--error-format`, then
 * `<envPrefix>_ERROR_FORMAT`, then `text`. A generated command runs it after argument parsing and
 * before its handler's first step that can fail, so an error raised before `send` renders in that
 * format. Without `RunRecord` it does nothing.
 */
export const recordRun = Effect.fnUntraced(function* recordRunFormat(envPrefix: string) {
	const record = yield* Effect.serviceOption(RunRecord)
	if (Option.isNone(record)) {
		return
	}

	const flag = yield* flagErrorFormat
	const format = Option.isSome(flag) ? flag.value : yield* envErrorFormat(envPrefix)
	yield* Ref.update(record.value, (state): RunRecordState => ({
		...state,
		format: { _tag: "Recorded", format }
	}))
})

/**
 * The retry-hint input `send` adds to `RunRecord` before the request reaches the client: the
 * method and whether an `Idempotency-Key` header was sent, read before the attach step, as
 * `retryTransform` reads it.
 */
const recordSent = (request: HttpClientRequest.HttpClientRequest): Effect.Effect<void> =>
	RunRecord.pipe(
		Effect.serviceOption,
		Effect.flatMap(
			Option.match({
				onNone: () => Effect.void,
				onSome: (record) =>
					Ref.update(record, (state): RunRecordState => ({
						...state,
						sent: {
							_tag: "Sent",
							idempotencyKey: Headers.has(request.headers, "idempotency-key"),
							method: request.method
						}
					}))
			})
		)
	)

/**
 * How the final catch renders this run's error: the format and whether a retry hint applies.
 */
interface Rendering {
	readonly format: ErrorFormat
	readonly hint: boolean
}

/**
 * The format a parse-time error renders in, when nothing was recorded: `json` when
 * `<envPrefix>_ERROR_FORMAT` is `json`, text otherwise (design 7.4).
 */
const parseTimeFormat = (envPrefix: string): Effect.Effect<ErrorFormat> =>
	Config.option(Config.String(errorFormatName(envPrefix))).pipe(
		Effect.map((env): ErrorFormat => (Option.getOrUndefined(env) === "json" ? "json" : "text")),
		Effect.orElseSucceed((): ErrorFormat => "text")
	)

/**
 * The run's rendering from `RunRecord`: the recorded format, else the parse-time format of
 * `envPrefix`; the hint when `send` recorded a method D-AD7 would retry (`wouldRetry`).
 */
const runRendering = Effect.fnUntraced(function* readRendering(envPrefix: string) {
	const record = yield* Effect.serviceOption(RunRecord)
	const state = Option.isSome(record) ? yield* Ref.get(record.value) : freshRecord
	const parseTime = yield* parseTimeFormat(envPrefix)
	const rendering: Rendering = {
		format: state.format._tag === "Recorded" ? state.format.format : parseTime,
		hint: state.sent._tag === "Sent" && wouldRetry(state.sent.method, state.sent.idempotencyKey)
	}

	return rendering
})

const recordedCredentials: Effect.Effect<readonly ScrubEntry[], never, RunCredentials> =
	RunCredentials.pipe(Effect.service, Effect.flatMap(Ref.get))

/**
 * What the `--error-format json` object carries of the error's body: nothing, for an empty body; the body, printed as
 * `body`, a string; or, for a failure event whose contract says its data is JSON, that JSON text, printed as `data`,
 * the value it is.
 */
type Carried =
	| Readonly<{ _tag: "Bodiless" }>
	| Readonly<{ _tag: "Body"; text: string }>
	| Readonly<{ _tag: "Data"; json: string }>

/**
 * What the `--error-format json` object says of the error beyond its kind and message (design 7.4): nothing, for a
 * class that carries no operation; the operation; or, for an `ApiResponseError`, the operation, the matched key, the
 * status, the request id and the capped `Retry-After`.
 */
type ErrorDetail =
	| Readonly<{ _tag: "Plain" }>
	| Readonly<{ _tag: "Operation"; operation: string }>
	| Readonly<{
			_tag: "Api"
			matched: string
			operation: string
			requestId: RequestId
			retryCap: RetryCap
			status: number
	  }>

/** The fields of the `--error-format json` object. */
interface ErrorFields {
	readonly carried: Carried
	readonly detail: ErrorDetail
	readonly kind: string
	readonly message: string
}

type JsonMember = readonly [string, string | number]

/** The members the error's detail states: each field it holds, a request id or cap only where it has one. */
const detailMembers = (detail: ErrorDetail): ReadonlyArray<JsonMember> => {
	switch (detail._tag) {
		case "Plain":
			return []
		case "Operation":
			return [["operation", detail.operation]]
		case "Api":
			return [
				["matched", detail.matched],
				["operation", detail.operation],
				["status", detail.status],
				...(detail.requestId._tag === "Identified"
					? [["requestId", detail.requestId.id] as const]
					: []),
				...(detail.retryCap._tag === "Capped"
					? [["retryAfter", detail.retryCap.seconds] as const]
					: [])
			]
	}
}

const byKey = Order.mapInput(Order.String, (member: JsonMember) => member[0])

/**
 * One line holding `{"error":{...}}`, keys alphabetical, written by Effect's writer of JSON (`Formatter.formatJson`),
 * JSON.stringify's text of a value of strings and numbers. Every string arrives scrubbed and sanitized; the JSON
 * escaping covers the characters sanitizing keeps (design 7.4, C5). `data`, already one compact JSON text, is written
 * as it is, first, so its numbers and key order stay as the server sent them.
 */
const jsonLine = (fields: ErrorFields): string => {
	const { carried } = fields
	const members: ReadonlyArray<JsonMember> = Arr.sort(
		[
			...(carried._tag === "Body" ? [["body", carried.text] as const] : []),
			["kind", fields.kind],
			["message", fields.message],
			...detailMembers(fields.detail)
		],
		byKey
	)
	const text = Formatter.formatJson(Rec.fromEntries(members))

	return carried._tag === "Data"
		? `{"error":{"data":${carried.json},${Str.slice(1)(text)}}`
		: `{"error":${text}}`
}

/** What the JSON object says of `error` beyond its kind and message, its texts on one line each. */
const detailOf = (error: KnownError, credentials: readonly ScrubEntry[]): ErrorDetail => {
	switch (error._tag) {
		case "ApiResponseError":
			return {
				_tag: "Api",
				matched: error.matched,
				operation: singleLine(error.operation, credentials),
				requestId:
					error.requestId._tag === "Identified"
						? { _tag: "Identified", id: singleLine(error.requestId.id, credentials) }
						: error.requestId,
				retryCap: error.retryCap,
				status: error.status
			}
		case "CredentialMissing":
		case "StreamEventError":
			return { _tag: "Operation", operation: singleLine(error.operation, credentials) }
		case "OutputError":
		case "RedirectRefused":
		case "ResponseStreamError":
		case "TransportError":
		case "UsageError":
			return { _tag: "Plain" }
	}
}

const terminalPunctuation: Readonly<RegExp> = regex("[.!?]$", "u")

/**
 * The JSON `message`, then the hint as a second sentence: a period unless the message already
 * ends in terminal punctuation, a space, then the hint. The text form keeps the hint on its own
 * line after the `Error:` line.
 */
const withHint = (message: string, error: KnownError, methodRetried: boolean): string =>
	Option.match(hintOf(error, methodRetried), {
		onNone: () => message,
		onSome: (sentence) =>
			`${terminalPunctuation.test(message) ? message : `${message}.`} ${sentence}`
	})

/**
 * The JSON object for a known error: `operation` only for the classes that carry one, the body
 * (`errorBodyOf`, when not empty) or, for a failure event whose data is JSON, that data as `data`, and for an
 * `ApiResponseError` its status, matched key, request id and capped `Retry-After` (design 7.4, m3 P14, P15).
 */
const renderErrorJson = (
	error: KnownError,
	credentials: readonly ScrubEntry[],
	methodRetried: boolean
): string => {
	const body = errorBodyOf(error, credentials)
	const data = error._tag === "StreamEventError" ? error.dataJson : notJson

	return jsonLine({
		carried:
			data._tag === "Json"
				? { _tag: "Data", json: data.text }
				: body === ""
					? { _tag: "Bodiless" }
					: { _tag: "Body", text: body },
		detail: detailOf(error, credentials),
		kind: error._tag,
		message: withHint(singleLine(error[CliError.userMessage], credentials), error, methodRetried)
	})
}

/**
 * The JSON object for a parse-time `CliError`, value-free as `renderCliError` is, or `undefined`
 * when there is nothing to print. `kind` is the one parse error's tag, or the failure's own tag
 * when help carries several.
 */
const renderCliErrorJson = (
	error: CliError.CliError,
	credentials: readonly ScrubEntry[]
): string | undefined => {
	const errors = error._tag === "ShowHelp" ? error.errors : [error]
	const [only] = errors

	return only === undefined
		? undefined
		: jsonLine({
				carried: { _tag: "Bodiless" },
				detail: { _tag: "Plain" },
				kind: errors.length === 1 ? only._tag : error._tag,
				message: Arr.join(
					Arr.map(errors, (each) => singleLine(rawMessage(each), credentials)),
					"; "
				)
			})
}

/**
 * Take the implicit help `presenter` held in `RunRecord`, if any, and print it on stderr unless
 * `drop` is set. Taking it clears it, so it prints at most once.
 */
const flushHeldHelp = (drop: boolean): Effect.Effect<void> =>
	RunRecord.pipe(
		Effect.serviceOption,
		Effect.flatMap((record) =>
			Option.isNone(record)
				? Effect.void
				: record.value.pipe(
						Ref.modify((state): [RunRecordState["help"], RunRecordState] => [
							state.help,
							{ ...state, help: { _tag: "Unheld" } }
						]),
						Effect.flatMap((help) =>
							help._tag === "Unheld" || drop ? Effect.void : Console.error(help.text)
						)
					)
		)
	)

/**
 * Render a failed run's cause once, in the run's format (`finalCatch`). The help `presenter` held goes before a text
 * parse error and is dropped before a json one, since the json form is one object on stderr (design 7.4).
 */
const renderCause = <E>(
	cause: Cause.Cause<E>,
	credentials: readonly ScrubEntry[],
	rendering: Rendering
): Effect.Effect<never, E | InternalError, Stdio.Stdio> => {
	const failure = Cause.findErrorOption(cause)
	const json = rendering.format === "json"

	if (Cause.hasInterruptsOnly(cause)) {
		return Effect.failCause(cause)
	}

	if (Option.isSome(failure) && CliError.isCliError(failure.value)) {
		const raw = renderCliError(failure.value)
		const text = raw === undefined ? undefined : scrubbedAndSanitized(raw, credentials)
		const rendered = json ? renderCliErrorJson(failure.value, credentials) : text
		const help = flushHeldHelp(json && rendered !== undefined)

		return Effect.andThen(
			help,
			rendered === undefined ? Effect.failCause(cause) : reportOnce(rendered, failure.value)
		)
	}

	if (Option.isSome(failure) && isKnownError(failure.value)) {
		const error = failure.value
		const rendered = json
			? renderErrorJson(error, credentials, rendering.hint)
			: renderError(error, credentials, rendering.hint)

		return reportOnce(rendered, error)
	}

	const line = singleLine(
		cause.pipe(
			Cause.squash,
			defectMessage,
			Option.getOrElse(() => "unknown failure")
		),
		credentials
	)
	const rendered = json
		? jsonLine({
				carried: { _tag: "Bodiless" },
				detail: { _tag: "Plain" },
				kind: "Internal",
				message: `${line}; internal error, please report`
			})
		: `Error: ${line}\ninternal error, please report`

	return printStderr(rendered).pipe(Effect.andThen(Effect.fail(new InternalError())))
}

/**
 * The final catch around `Command.run` (design 7.4), the only error renderer: the CLI runs
 * `Command.run` with `renderErrors: false`. A known error is rendered once and fails again as
 * itself, so its exit code stands; a `CliError` parse error is rendered once, value-free; help and
 * interruption pass through; anything else prints one scrubbed line and "internal error, please
 * report" and fails with `InternalError`, exit 70. Exit codes do not depend on the format.
 * `credentials` are the values to scrub that the caller holds; `RunCredentials`, provided outside
 * the catch, adds the credentials the command handler evaluated and its secret-file values.
 *
 * The format is the one `recordRun` put in `RunRecord`; when nothing was recorded (a parse-time
 * error), `json` when `<envPrefix>_ERROR_FORMAT` is `json`, else text, `options.envPrefix` being
 * the prefix the generated entry always names. `json` prints one `{"error":{...}}` object per
 * error. An exchange failure carries `retryHint` when the method `send` recorded is one D-AD7
 * would retry. Without `RunRecord` nothing is recorded and no hint applies.
 */
export const finalCatch =
	(credentials: readonly ScrubEntry[], options: { readonly envPrefix: string }) =>
	<A, E, R>(
		effect: Effect.Effect<A, E, R>
	): Effect.Effect<A, E | InternalError, R | RunCredentials | Stdio.Stdio> =>
		Effect.catchCause(effect, (cause) =>
			Effect.gen(function* renderFailure() {
				const recorded = yield* recordedCredentials
				const rendering = yield* runRendering(options.envPrefix)

				return yield* renderCause(cause, [...credentials, ...recorded], rendering)
			})
		)

/**
 * Where help, version and invalid-invocation output go. Requested help and the
 * version are the answer, so they go to stdout; implicit help (a group run without a
 * subcommand) and an invalid invocation explain a run that did nothing, so they go to stderr.
 * The text comes from the `CliOutput.Formatter` in context and is sanitized before it is printed.
 *
 * With `renderErrors: false`, `Command.run` presents a parse error as implicit help too, before
 * the final catch knows the error format. With `RunRecord` in context the implicit help is held
 * there instead of printed: `exitForHelp` prints it when the help carries no errors, and
 * `finalCatch` prints it before a text error and drops it before a json object (design 7.4: one
 * object). Without `RunRecord` it prints at once.
 */
export const presenter: CliOutput.Presenter = {
	present: (event) =>
		Effect.gen(function* present() {
			const format = yield* CliOutput.Formatter

			if (event._tag === "Version") {
				yield* Console.log(sanitize(format.formatVersion(event.name, event.version)))

				return
			}

			const help = sanitize(format.formatHelpDoc(event.helpDoc))

			if (event._tag === "InvalidInvocation") {
				yield* Console.error(help)
				yield* Console.error(sanitize(format.formatErrors(event.errors)))

				return
			}

			if (event.reason === "Requested") {
				yield* Console.log(help)

				return
			}

			const record = yield* Effect.serviceOption(RunRecord)
			yield* Option.isNone(record)
				? Console.error(help)
				: Ref.update(record.value, (state): RunRecordState => ({
						...state,
						help: { _tag: "Held", text: help }
					}))
		})
}

/**
 * Exit code of an invocation that does not parse.
 */
const invalidInvocationExitCode = 2

const isShowHelp = (error: unknown): error is CliError.ShowHelp =>
	CliError.isCliError(error) && error._tag === "ShowHelp"

/**
 * Maps `CliError.ShowHelp` to the entry's exit status. Help with parse errors fails again as
 * itself with exit 2, so `finalCatch` renders its errors once (and the help `presenter` held);
 * help without errors succeeds, exit 0, after printing the help `presenter` held, if any. Other
 * failures pass through. Apply it inside `finalCatch`.
 */
export const exitForHelp = <E, R>(effect: Effect.Effect<void, E, R>): Effect.Effect<void, E, R> =>
	Effect.catchIf(
		effect,
		(error): error is E & CliError.ShowHelp => isShowHelp(error),
		(help) =>
			help.errors.length === 0
				? flushHeldHelp(false)
				: Effect.fail(Object.assign(help, { [Runtime.errorExitCode]: invalidInvocationExitCode }))
	)

/**
 * The notes a generated command adds to its help (design 4.6): a note per argument and per flag,
 * keyed by its visible name, and the ordered sections printed after FLAGS.
 */
export interface HelpNotes {
	readonly arguments: { readonly [name: string]: string }
	readonly flags: { readonly [name: string]: string }
	readonly sections: readonly (readonly [label: string, text: string])[]
}

/**
 * The `Command.annotate` key under which a generated command carries its help notes.
 */
export class Help extends Context.Service<Help, HelpNotes>()(
	"@bjornpagen/grizzle-cli-generator/runtime-src/runtime/output/Help"
) {}

const helpBase = CliOutput.defaultFormatter({ colors: false, globalFlags: "summary" })

/**
 * One row of a help table: its flag or argument, its description, and, for a row the command's help notes name, its
 * parenthesized note.
 */
type HelpRow =
	| { readonly _tag: "Plain"; readonly left: string; readonly description: string }
	| {
			readonly _tag: "Noted"
			readonly left: string
			readonly description: string
			readonly note: string
	  }

/**
 * @formatConstant effect/cli 4.1.4's help table (CliOutput.ts renderTable): each row starts two spaces in.
 */
const indent = 2

/**
 * @formatConstant effect/cli 4.1.4's help table (CliOutput.ts renderTable): its first column is its widest cell plus
 * four.
 */
const columnGap = 4

/**
 * @formatConstant effect/cli 4.1.4's help table (CliOutput.ts, `renderTable(argRows, 25)`): the ARGUMENTS table caps
 * its first column at 25 columns; the FLAGS table does not.
 */
const argumentColumnCap = 25

/**
 * The cap of a table whose first column has none, the FLAGS tables': the identity of `Math.min`.
 */
const uncapped = Number.POSITIVE_INFINITY

const cellWidth = CliOutput.displayWidth

const padTo = (text: string, width: number): string =>
	text + Str.repeat(width - cellWidth(text))(" ")

/**
 * A table of rows, laid out as effect's `renderTable` lays out two columns (first column as wide
 * as its widest cell plus 4, capped at `cap`, never closer than one space to its description),
 * plus a third column of parenthesized notes. The notes column starts at the same character in
 * every row that has a note: the widest description end among those rows plus 4, as
 * `expected/help.txt` measures it (the long `--body` descriptions, which carry no note, do not
 * widen it). A row without a note has no trailing spaces.
 */
const renderRows = (rows: Arr.NonEmptyReadonlyArray<HelpRow>, cap: number): string => {
	const widest = Arr.max(
		Arr.map(rows, (row) => cellWidth(row.left)),
		Order.Number
	)
	const column = Math.min(widest + columnGap, cap)
	const leftWidth = (row: HelpRow): number => Math.max(column, cellWidth(row.left) + 1)
	const noteColumn =
		Arr.reduce(rows, 0, (end, row) =>
			row._tag === "Noted"
				? Math.max(end, indent + leftWidth(row) + cellWidth(row.description))
				: end
		) + columnGap

	return Arr.join(
		Arr.map(rows, (row) => {
			const text =
				row._tag === "Noted"
					? `${padTo(row.description, noteColumn - indent - leftWidth(row))}(${row.note})`
					: row.description

			return Str.trimEnd(`${Str.repeat(indent)(" ")}${padTo(row.left, leftWidth(row))}${text}`)
		}),
		"\n"
	)
}

/** A row, noted when `notes` names its flag or argument. */
const helpRow = (
	left: string,
	description: string,
	notes: { readonly [name: string]: string },
	name: string
): HelpRow =>
	Option.match(Rec.get(notes, name), {
		onNone: (): HelpRow => ({ _tag: "Plain", description, left }),
		onSome: (note): HelpRow => ({ _tag: "Noted", description, left, note })
	})

const argumentRow = (arg: HelpDoc.ArgDoc, notes: HelpNotes): HelpRow =>
	helpRow(
		`${arg.name}${arg.variadic ? "..." : ""} ${arg.type}`,
		Option.getOrElse(arg.description, () => "") + (arg.required ? "" : " (optional)"),
		notes.arguments,
		arg.name
	)

const flagRow = (flag: HelpDoc.FlagDoc, notes: HelpNotes): HelpRow =>
	helpRow(
		`${Arr.join([`--${flag.name}`, ...flag.aliases], ", ")}${flag.type === "boolean" ? "" : ` ${flag.type}`}`,
		Option.getOrElse(flag.description, () => ""),
		notes.flags,
		flag.name
	)

const declaresGlobalFlags = (doc: HelpDoc.HelpDoc): boolean =>
	doc.commandPath === undefined ||
	(doc.globalFlagsScope ?? doc.commandPath.slice(0, 1)).length === doc.commandPath.length

/**
 * The notes-bearing layout applies to a leaf command that points at the global flags rather than
 * declaring them. Anything else prints as the default formatter prints it, so no part of the
 * document (subcommands, examples, the global flag table) is dropped.
 */
const isNotesLayout = (doc: HelpDoc.HelpDoc): boolean =>
	(doc.subcommands ?? []).length === 0 &&
	(doc.examples ?? []).length === 0 &&
	!declaresGlobalFlags(doc)

const renderNotedHelp = (doc: HelpDoc.HelpDoc, notes: HelpNotes): string => {
	const blocks: string[][] = []
	const table = (title: string, rows: readonly HelpRow[], cap: number): void => {
		if (Arr.isReadonlyArrayNonEmpty(rows)) {
			blocks.push([title, renderRows(rows, cap)])
		}
	}

	if (doc.description !== "") {
		blocks.push(["DESCRIPTION", `  ${doc.description}`])
	}

	blocks.push(["USAGE", `  ${doc.usage}`])
	table(
		"ARGUMENTS",
		Arr.map(doc.args ?? [], (arg) => argumentRow(arg, notes)),
		argumentColumnCap
	)
	table(
		"FLAGS",
		Arr.map(doc.flags, (flag) => flagRow(flag, notes)),
		uncapped
	)
	table(
		"INHERITED FLAGS",
		Arr.map(doc.inheritedFlags ?? [], (flag) => flagRow(flag, notes)),
		uncapped
	)

	const labelWidth =
		Arr.reduce(notes.sections, 0, (widest, [label]) => Math.max(widest, cellWidth(label))) + 1

	if (notes.sections.length > 0) {
		blocks.push(Arr.map(notes.sections, ([label, text]) => `${padTo(label, labelWidth)}${text}`))
	}

	if ((doc.globalFlags ?? []).length > 0) {
		const scope = doc.globalFlagsScope ?? doc.commandPath?.slice(0, 1) ?? []

		blocks.push([`Run '${Arr.join(scope, " ")} --help' for global flags`])
	}

	return Arr.join(
		Arr.map(blocks, (lines) => Arr.join(lines, "\n")),
		"\n\n"
	)
}

/**
 * The command a help document's path names in the tree under `root`: the root when the path starts at its name, then
 * each next name among the commands of the subcommand groups of the command before it.
 */
const findCommand = (
	root: Command.Command.Any,
	path: readonly string[]
): Option.Option<Command.Command.Any> =>
	Arr.reduce(
		Arr.drop(path, 1),
		path[0] === root.name ? Option.some(root) : Option.none(),
		(node, name) =>
			Option.flatMap(node, (parent) =>
				Arr.findFirst(
					Arr.flatMap(parent.subcommands, (group) => group.commands),
					(child) => child.name === name
				)
			)
	)

const helpNotesOf = (
	root: Command.Command.Any,
	path: readonly string[]
): Option.Option<HelpNotes> =>
	Option.flatMap(findCommand(root, path), (command) => Context.getOption(command.annotations, Help))

const isRootHelp = (doc: HelpDoc.HelpDoc): boolean => (doc.commandPath ?? []).length <= 1

/**
 * The help formatter for a command tree (design 4.6). A command that carries `Output.Help` prints
 * its DESCRIPTION, USAGE, ARGUMENTS and FLAGS with a third column of notes, then its sections,
 * then the pointer to the global flags. Any other command prints as effect's default formatter
 * prints it, without colors and with global flags as a pointer. Root help ends with a
 * `FLAG VALUES` section holding `dashValueEscape`, apart from SUBCOMMANDS so nothing reading that
 * list sees it. Errors render through `valueFreeFormatter`.
 */
export const formatter = (root: Command.Command.Any): CliOutput.Formatter => ({
	formatCliError: valueFreeFormatter.formatCliError,
	formatError: valueFreeFormatter.formatError,
	formatErrors: valueFreeFormatter.formatErrors,
	formatHelpDoc: (doc) => {
		const text = Option.match(helpNotesOf(root, doc.commandPath ?? []), {
			onNone: () => helpBase.formatHelpDoc(doc),
			onSome: (notes) =>
				isNotesLayout(doc) ? renderNotedHelp(doc, notes) : helpBase.formatHelpDoc(doc)
		})

		return isRootHelp(doc) ? `${Str.trimEnd(text)}\n\nFLAG VALUES\n  ${dashValueEscape}` : text
	},
	formatVersion: valueFreeFormatter.formatVersion
})

/**
 * What `send` reads of an operation's emitted meta (`api/<group>.ts`): its display name (its `operationId`, else its
 * method and path template), its method, path template and origin, its declared media, its security requirement, the
 * request-id header chosen at generation, and the servers it reads (the root's, or its operation's or path item's
 * override). `deprecated` writes a notice for an operation the document marks deprecated. `requiredHeaders` lists, by
 * response key, the required headers a case declares, a key for each case that declares one. `sensitiveHeaders` lists
 * the header parameters and multipart part headers the document marks sensitive (a password schema or
 * `x-sensitive: true`), which `--dry-run` and `--verbose` redact (`sensitiveHeaderNames`). `events` holds, by response
 * key and then media key, the event contract of each `text/event-stream` alternative whose `itemSchema` names events.
 */
export interface OperationMeta {
	readonly deprecated: boolean
	readonly displayName: string
	readonly events: EventTable
	readonly media: MediaDeclaration
	readonly method: string
	readonly origin: { readonly document: string; readonly pointer: string }
	readonly pathTemplate: string
	readonly requestIdHeader: RequestIdHeader
	readonly requiredHeaders: Readonly<Record<string, readonly string[]>>
	readonly security: SecurityRequirement
	readonly sensitiveHeaders: readonly string[]
	readonly servers: ServerLevel
}

/**
 * The client policy input `bin.ts` provides: the `User-Agent` name and version (design 6.2).
 */
export class ClientPolicy extends Context.Service<
	ClientPolicy,
	{
		readonly binName: string
		readonly version: string
	}
>()("@bjornpagen/grizzle-cli-generator/runtime-src/runtime/output/ClientPolicy") {}

/**
 * The builder's URL is its path and serialized query; `requestUrl` takes them apart.
 */
const splitTarget = (target: string): readonly [path: string, query: string] =>
	Option.match(Str.indexOf("?")(target), {
		onNone: () => [target, ""],
		onSome: (at) => [Str.slice(0, at)(target), Str.slice(at + 1)(target)]
	})

/**
 * The one stderr notice of design 6.4 (F:R1): a configured header credential or the `mutualTLS`
 * client certificate is withheld from an unbound operator-chosen base URL. One line: the withheld
 * header schemes with the flag that sends them, then the certificate clause, which says the flag
 * does not extend to it (m3.md P19). It never names a value, a path or certificate material.
 */
const withheldNotice = (headers: readonly Credential[], certificate: boolean): string => {
	const schemes = Arr.join(Arr.dedupe(Arr.map(headers, (credential) => credential.scheme)), ", ")
	const clauses = [
		...(headers.length > 0
			? [
					`not sending credentials (${schemes}) to an unbound base URL; ` +
						"--allow-credentials-for-base-url sends them"
				]
			: []),
		...(certificate ? [withheldCertificateClause] : [])
	]

	return sanitize(`Notice: ${Arr.join(clauses, "; ")}`)
}

/**
 * The refusal of an idle timeout that is not whole seconds, 1 or more, naming where it came from
 * and never the value.
 */
const invalidIdleTimeout = (source: string): UsageError =>
	new UsageError({
		subject: flagSubject(source),
		message: `${source} must be a whole number of seconds, 1 or more`
	})

/**
 * Whole seconds, 1 or more, from the text `source` gave.
 */
const parseIdleTimeout = (raw: string, source: string): Effect.Effect<number, UsageError> =>
	decodeWholeNumber(raw).pipe(
		Effect.mapError(() => invalidIdleTimeout(source)),
		Effect.filterOrFail(
			(seconds) => seconds >= 1,
			() => invalidIdleTimeout(source)
		)
	)

/**
 * `--idle-timeout <seconds>`: the longest wait for a response body's next chunk. An idle timeout is
 * a fact of the operator's network path and its proxies, so only the operator sets it; the flag
 * holds only the operator's value and `effectiveIdleTimeout` reads the environment after it.
 */
export const idleTimeoutSetting = GlobalFlag.Setting("idle-timeout")({
	flag: Flag.String("idle-timeout").pipe(
		Flag.withMetavar("seconds"),
		Flag.withDescription("Longest wait for a response body's next chunk; none when absent"),
		Flag.mapEffect((raw) =>
			parseIdleTimeout(raw, "--idle-timeout").pipe(Effect.mapError(asCliError))
		),
		Flag.optional
	)
})

/**
 * The effective stream idle timeout in seconds: `--idle-timeout`, then `<envPrefix>_IDLE_TIMEOUT`
 * read by that explicit name (as `base-url.ts` reads `<PREFIX>_BASE_URL`), else none, so a body
 * waits as long as its server takes and a followed stream lives on the server's heartbeats. No
 * author default or built-in number stands in for the operator's. The value is whole seconds, 1 or
 * more; anything else is a `UsageError` naming the flag or the variable, never the value. An
 * unprefixed `IDLE_TIMEOUT` is never read.
 */
export const effectiveIdleTimeout = (envPrefix: string): Effect.Effect<IdleLimit, UsageError> =>
	Effect.gen(function* resolveIdleTimeout() {
		const setting = yield* Effect.serviceOption(idleTimeoutSetting)
		const flag = Option.flatten(setting)
		if (Option.isSome(flag)) {
			return idleSeconds(flag.value)
		}

		const name = `${envPrefix}_IDLE_TIMEOUT`
		const env = yield* Config.option(Config.String(name)).pipe(
			Effect.mapError(() => invalidIdleTimeout(name))
		)

		if (Option.isNone(env)) {
			return waitsOnServer
		}

		const seconds = yield* parseIdleTimeout(env.value, name)

		return idleSeconds(seconds)
	})

/**
 * How long a response body's read waits for its next chunk: as long as its server takes, or the whole seconds of the
 * effective idle timeout.
 */
export type IdleLimit =
	| { readonly _tag: "WaitsOnServer" }
	| { readonly _tag: "Seconds"; readonly seconds: number }

const waitsOnServer: IdleLimit = { _tag: "WaitsOnServer" }

const idleSeconds = (seconds: number): IdleLimit => ({ _tag: "Seconds", seconds })

/**
 * A response body read that fails part-way is a truncated body (exit 5). Under an idle timeout, a
 * read that waits longer than `idle` allows for its next chunk fails `idleTimeout` (exit 5; design
 * 9 I5). `Stream.timeoutOrElse` with a failure, because `Stream.timeout` ends a stalled stream
 * successfully. A bodiless response (`isBodiless`) is the empty body and is never read.
 */
const bodyOf = (
	response: HttpClientResponse.HttpClientResponse,
	idle: IdleLimit
): Stream.Stream<Uint8Array, ResponseStreamError> => {
	if (isBodiless(response)) {
		return Stream.empty
	}

	const body = response.stream.pipe(
		Stream.mapError(() => new ResponseStreamError({ item: wholeStream, reason: "truncated" }))
	)

	switch (idle._tag) {
		case "WaitsOnServer": {
			return body
		}
		case "Seconds": {
			return body.pipe(
				Stream.timeoutOrElse({
					duration: Duration.seconds(idle.seconds),
					orElse: () =>
						Stream.fail(new ResponseStreamError({ item: wholeStream, reason: "idleTimeout" }))
				})
			)
		}
	}
}

/**
 * The event plan of a 2xx response: the contract the operation's meta names for its response key
 * and the media key it dispatched to, else `openContract`, read to `stopAt`.
 */
const eventPlanOf = (
	meta: OperationMeta,
	status: number,
	media: BodyMedia,
	stopAt: StopAt
): EventPlan => ({
	contract:
		media._tag === "Dispatched"
			? Rec.get(meta.events, matchResponse(meta.media.responses, status)).pipe(
					Option.flatMap((byMedia) => Rec.get(byMedia, media.key)),
					Option.getOrElse(() => openContract)
				)
			: openContract,
	stopAt
})

/**
 * The `StreamEventError` of a stream that ended at a failure event: its data scrubbed of the run's recorded values and
 * sanitized, as an error body is, and, where its contract says the data is JSON, that data as a JSON text
 * (`jsonData`).
 */
const streamEventError = (
	operation: string,
	failed: EventFailed,
	scrubbed: readonly ScrubEntry[]
): StreamEventError =>
	new StreamEventError({
		data: scrubbedAndSanitized(failed.data, scrubbed),
		dataJson:
			failed.json._tag === "Json"
				? Option.match(jsonData(failed.json.text, scrubbed), {
						onNone: () => notJson,
						onSome: eventJson
					})
				: notJson,
		event: failed.event,
		itemIndex: failed.itemIndex,
		operation,
		retrySafe: failed.retrySafe
	})

const declaredMedia = (meta: OperationMeta, status: number): readonly string[] => {
	const key = matchResponse(meta.media.responses, status)

	return Rec.get(meta.media.responses, key).pipe(
		Option.flatMap(Option.fromNullishOr),
		Option.getOrElse((): readonly string[] => [])
	)
}

/**
 * One stderr warning per required header the matched case declares and the response lacks, in
 * document order (HDR-03). Names are matched case-insensitively and only the name is printed,
 * never a value; an undeclared status matches no case and checks nothing.
 */
const warnMissingHeaders = (
	meta: OperationMeta,
	response: HttpClientResponse.HttpClientResponse
): Effect.Effect<void, never, Stdio.Stdio> => {
	const key = matchResponse(meta.media.responses, response.status)
	const required = Rec.get(meta.requiredHeaders, key).pipe(
		Option.getOrElse((): readonly string[] => [])
	)

	return Effect.forEach(
		Arr.filter(required, (name) => Option.isNone(Headers.get(response.headers, name))),
		(name) => printStderr(`Warning: the response is missing the required header ${name}`),
		{ discard: true }
	)
}

/**
 * Under `--verbose`, one stderr notice that a 2xx response's media type matches no declared key
 * of its status, so its bytes are written as received (design 6.6). The type is the response's
 * `Content-Type` through `scrub`, or `none` when it has none.
 */
const undeclaredMediaNotice = (
	operation: string,
	response: HttpClientResponse.HttpClientResponse,
	scrub: (text: string) => string
): Effect.Effect<void, never, Stdio.Stdio> =>
	Effect.gen(function* noticeUndeclaredMedia() {
		const verbose = yield* Effect.serviceOption(verboseSetting)
		if (!Option.getOrElse(verbose, () => false)) {
			return
		}

		const type = Option.match(Headers.get(response.headers, "content-type"), {
			onNone: () => "none",
			onSome: scrub
		})
		yield* printStderr(
			oneLine(
				`Notice: ${operation} returned ${response.status} with the undeclared media type ` +
					`${type}; writing its bytes as received`
			)
		)
	})

const crlf = encoder.encode("\r\n")

const headEnd = encoder.encode("\r\n\r\n")

const closingDashes = encoder.encode("--")

/**
 * Whether `needle` occurs in `haystack` at `at`.
 */
const matchesAt = (haystack: Uint8Array, needle: Uint8Array, at: number): boolean =>
	needle.every((byte, offset) => haystack[at + offset] === byte)

/**
 * The first index of `needle` in `haystack`, if it occurs there.
 */
const indexOfBytes = (haystack: Uint8Array, needle: Uint8Array): Option.Option<number> => {
	for (let at = 0; at + needle.length <= haystack.length; at += 1) {
		if (matchesAt(haystack, needle, at)) {
			return Option.some(at)
		}
	}

	return Option.none()
}

/**
 * What a multipart delimiter that `bytes` holds at `at` ends with, if it ends there: CRLF, which starts a part's head,
 * or `--`, which closes the body.
 */
const delimiterEndAt = (bytes: Uint8Array, at: number): Option.Option<"\r\n" | "--"> => {
	if (matchesAt(bytes, crlf, at)) {
		return Option.some("\r\n")
	}

	return matchesAt(bytes, closingDashes, at) ? Option.some("--") : Option.none()
}

/**
 * A multipart media type up to the `;` that starts its first parameter.
 */
const multipartType = regex("^multipart/[^;]+;", "iu")

/**
 * A `boundary` parameter, its value bare or quoted.
 */
const boundaryParameter = regex(
	'^\\s*boundary=(?<quote>"?)(?<boundary>[^";\\r\\n]+)\\k<quote>',
	"iu"
)

/**
 * The boundary of a multipart media type whose first parameter is `boundary`.
 */
const boundaryOf = (mediaType: string): string | undefined => {
	const type = Str.trim(mediaType)
	const head = multipartType.exec(type)

	return head === null
		? undefined
		: boundaryParameter.exec(Str.slice(head[0].length)(type))?.groups.boundary
}

const partFilename = regex(';\\s*filename="(?<filename>[^"]*)"', "u")

const partContentType = regex("^content-type:\\s*(?<type>[^\\r\\n]*)$", "imu")

const unchanged = (text: string): string => text

/**
 * A part head with the value of each field whose name `names` lists replaced by `<redacted>`.
 */
const redactPartHead = (head: string, names: readonly (string | RegExp)[]): string =>
	Arr.join(
		Arr.map(Str.split("\r\n")(head), (field) =>
			Option.match(Str.indexOf(":")(field), {
				onNone: () => field,
				onSome: (colon) => {
					const name = Str.slice(0, colon)(field)

					return Headers.isRedactedName(Str.trim(name), names)
						? `${name}: ${redactedPlaceholder()}`
						: field
				}
			})
		),
		"\r\n"
	)

/**
 * One piece of the `--dry-run` body's view: its bytes, or the refusal of a body whose text it cannot show. The view's
 * stream ends at its first refusal (`Effect.fromResult`).
 */
type Piece = Result.Result<Uint8Array, UsageError>

/**
 * The refusal of a request body whose text `--dry-run` would show, a text-labeled body or a multipart head, where its
 * bytes are no UTF-8: it is printed as no other text than the bytes hold.
 */
const notTextBody = (): UsageError =>
	new UsageError({ subject: requestSubject, message: "the request body is not UTF-8 text" })

/**
 * `notTextBody` as the piece that ends the view.
 */
const notText = (): Piece => Result.fail(notTextBody())

/**
 * The recorded-value scrub over text that arrives in chunks, for the `--dry-run` body: each piece
 * is emitted scrubbed (`scrub`) once it ends with no proper prefix of any recorded form, found by
 * `dropTrailingFragment` repeated until it holds, so every occurrence lies whole inside one emitted
 * piece, as a scrub of the whole text would find it. What it holds back is shorter than the longest
 * form, so memory stays bound. The text is decoded as UTF-8 across chunk ends.
 */
class StreamScrubber {
	private readonly decoder = utf8Chunks()
	private pending = ""
	private readonly recorded: readonly ScrubEntry[]

	constructor(recorded: readonly ScrubEntry[]) {
		this.recorded = recorded
	}

	push(chunk: Uint8Array): readonly Piece[] {
		return Option.match(Option.fromUndefinedOr(this.decoder.chunk(chunk)), {
			onNone: () => [notText()],
			onSome: (decoded) => {
				const text = this.pending + decoded
				let safe = text
				let shorter = dropTrailingFragment(safe, this.recorded, unchanged)
				while (shorter.length < safe.length) {
					safe = shorter
					shorter = dropTrailingFragment(safe, this.recorded, unchanged)
				}

				this.pending = Str.slice(safe.length)(text)

				return this.emit(safe)
			}
		})
	}

	end(): readonly Piece[] {
		return Option.match(Option.fromUndefinedOr(this.decoder.end()), {
			onNone: () => [notText()],
			onSome: (decoded) => {
				const rest = this.pending + decoded
				this.pending = ""

				return this.emit(rest)
			}
		})
	}

	private emit(text: string): readonly Piece[] {
		return text === "" ? [] : [Result.succeed(encoder.encode(scrubValues(text, this.recorded)))]
	}
}

const scrubStream =
	(recorded: readonly ScrubEntry[]) =>
	<E, R>(body: Stream.Stream<Uint8Array, E, R>): Stream.Stream<Uint8Array, E | UsageError, R> =>
		body.pipe(
			Stream.mapAccum(
				() => new StreamScrubber(recorded),
				(scrubber, chunk: Uint8Array) => [scrubber, scrubber.push(chunk)] as const,
				{ onHalt: (scrubber) => scrubber.end() }
			),
			Stream.mapEffect(Effect.fromResult)
		)

/**
 * The `--dry-run` view of a multipart body (design 4.6), as a streaming state machine over the
 * bytes the writer produced: delimiters, part heads and text parts as given, the heads and text
 * through the recorded-value scrub (`StreamScrubber`), and in a head the value of each field whose
 * name `names` lists as `<redacted>`; a file part's content
 * (one with a `filename`) as `<file <basename>, N bytes>`, and any other part with a binary content
 * type as `<binary part, N bytes>`, counted, never held. One nested multipart level is walked with
 * its own boundary. Every delimiter is read as CRLF `--<boundary>`, so a CRLF is put before the
 * first one and left out of the output.
 */
/**
 * How the summary shows the part it reads: as text, none of it read yet (`Unread`) or read through its scrubber
 * (`Text`), or summarized by `label`, its bytes only counted (`Summarized`).
 */
type PartShown =
	| { readonly _tag: "Unread" }
	| { readonly _tag: "Text"; readonly scrubber: StreamScrubber }
	| { readonly _tag: "Summarized"; readonly label: string }

/** A part shown as text, none of it read yet. */
const unread: PartShown = { _tag: "Unread" }

class MultipartSummary {
	private readonly boundaries: string[]
	private counted = 0
	private first = true
	private mode: "content" | "epilogue" | "head" = "content"
	private readonly names: readonly (string | RegExp)[]
	private pending: Uint8Array = crlf
	private readonly recorded: readonly ScrubEntry[]
	private shown: PartShown = unread

	constructor(
		boundary: string,
		recorded: readonly ScrubEntry[],
		names: readonly (string | RegExp)[]
	) {
		this.boundaries = [boundary]
		this.names = names
		this.recorded = recorded
	}

	push(chunk: Uint8Array): readonly Piece[] {
		this.pending = Bytes.concat([this.pending, chunk])

		return this.drain(false)
	}

	end(): readonly Piece[] {
		const out = [...this.drain(true)]
		this.flushText(out)

		return out
	}

	/**
	 * A part's content bytes: text is emitted through the recorded-value scrub; a summarized part is only counted.
	 */
	private content(bytes: Uint8Array, out: Piece[]): void {
		if (this.shown._tag === "Summarized") {
			this.counted += bytes.length

			return
		}

		const scrubber =
			this.shown._tag === "Text" ? this.shown.scrubber : new StreamScrubber(this.recorded)
		this.shown = { _tag: "Text", scrubber }
		for (const piece of scrubber.push(bytes)) {
			out.push(piece)
		}
	}

	private flushText(out: Piece[]): void {
		if (this.shown._tag === "Text") {
			for (const piece of this.shown.scrubber.end()) {
				out.push(piece)
			}
			this.shown = unread
		}
	}

	private closePart(out: Piece[]): void {
		this.flushText(out)
		if (this.shown._tag === "Summarized") {
			out.push(this.scrubbed(`<${this.shown.label}, ${this.counted} bytes>`))
		}

		this.shown = unread
		this.counted = 0
	}

	private scrubbed(text: string): Piece {
		return Result.succeed(encoder.encode(scrubValues(text, this.recorded)))
	}

	private drain(final: boolean): readonly Piece[] {
		const out: Piece[] = []
		let progressed = this.step(final, out)
		while (progressed) {
			progressed = this.step(final, out)
		}

		return out
	}

	/**
	 * One step of the machine: it consumes input or changes mode and returns true, or returns false when it needs more
	 * bytes.
	 */
	private step(final: boolean, out: Piece[]): boolean {
		if (this.mode === "epilogue") {
			this.content(this.pending, out)
			this.pending = new Uint8Array(0)

			return false
		}

		return this.mode === "head" ? this.head(final, out) : this.body(final, out)
	}

	/**
	 * A part head, up to its blank line. A head that opens a nested multipart body keeps its last CRLF in the input,
	 * since that CRLF starts the nested body's first delimiter. A head whose bytes are no UTF-8 is refused, and the
	 * machine stops.
	 */
	private head(final: boolean, out: Piece[]): boolean {
		const found = indexOfBytes(this.pending, headEnd)
		if (Option.isNone(found)) {
			if (final) {
				this.content(this.pending, out)
				this.pending = new Uint8Array(0)
			}

			return false
		}

		const at = found.value
		const head = utf8Text(this.pending.subarray(0, at))
		if (head === undefined) {
			out.push(notText())
			this.pending = new Uint8Array(0)

			return false
		}

		const shown = redactPartHead(head, this.names)
		const contentType = partContentType.exec(head)?.groups.type
		const nested = contentType === undefined ? undefined : boundaryOf(contentType)
		if (nested === undefined) {
			out.push(this.scrubbed(`${shown}\r\n\r\n`))
			this.pending = this.pending.subarray(at + headEnd.length)
			const filename = partFilename.exec(head)?.groups.filename
			if (filename !== undefined) {
				this.shown = { _tag: "Summarized", label: `file ${filename}` }
			} else if (contentType !== undefined && !isText(contentType)) {
				this.shown = { _tag: "Summarized", label: "binary part" }
			}
		} else {
			out.push(this.scrubbed(`${shown}\r\n`))
			this.pending = this.pending.subarray(at + 2)
			this.boundaries.push(nested)
		}

		this.mode = "content"

		return true
	}

	/**
	 * A part's content, up to the next delimiter of the innermost boundary and the two bytes after it. Until both are in
	 * the input it emits all but a tail that may hold the start of a delimiter and those two bytes. A boundary text
	 * followed by neither CRLF nor `--` lies inside a part's content and is no delimiter.
	 */
	private body(final: boolean, out: Piece[]): boolean {
		const boundary = this.boundaries.at(-1) ?? ""
		const delimiter = encoder.encode(`\r\n--${boundary}`)
		const found = indexOfBytes(this.pending, delimiter)
		const complete = Option.filter(found, (at) => at + delimiter.length + 2 <= this.pending.length)
		if (Option.isNone(complete)) {
			const safe = final
				? this.pending.length
				: Option.getOrElse(found, () => Math.max(0, this.pending.length - delimiter.length - 1))

			this.content(this.pending.subarray(0, safe), out)
			this.pending = this.pending.subarray(safe)
			if (final) {
				this.closePart(out)
			}

			return false
		}

		const at = complete.value
		const after = at + delimiter.length
		const ending = delimiterEndAt(this.pending, after)
		if (Option.isNone(ending)) {
			this.content(this.pending.subarray(0, after), out)
			this.pending = this.pending.subarray(after)

			return true
		}

		const next = ending.value

		this.content(this.pending.subarray(0, at), out)
		this.closePart(out)
		out.push(Result.succeed(encoder.encode(`${this.first ? "" : "\r\n"}--${boundary}${next}`)))
		this.first = false
		this.pending = this.pending.subarray(after + 2)
		if (next === "--") {
			this.boundaries.pop()
		}

		if (next === "\r\n") {
			this.mode = "head"
		} else {
			this.mode = this.boundaries.length > 0 ? "content" : "epilogue"
		}

		return true
	}
}

const summarizeMultipart = <E, R>(
	body: Stream.Stream<Uint8Array, E, R>,
	boundary: string,
	recorded: readonly ScrubEntry[],
	names: readonly (string | RegExp)[]
): Stream.Stream<Uint8Array, E | UsageError, R> =>
	body.pipe(
		Stream.mapAccum(
			() => new MultipartSummary(boundary, recorded, names),
			(summary, chunk: Uint8Array) => [summary, summary.push(chunk)] as const,
			{ onHalt: (summary) => summary.end() }
		),
		Stream.mapEffect(Effect.fromResult)
	)

const newline = encoder.encode("\n")

/**
 * End a non-empty body with a newline, so the next prompt starts on its own line.
 */
const endWithNewline = <E, R>(
	body: Stream.Stream<Uint8Array, E, R>
): Stream.Stream<Uint8Array, E, R> =>
	body.pipe(
		Stream.mapAccum(
			() => true,
			(ended: boolean, chunk: Uint8Array) =>
				[chunk.length === 0 ? ended : chunk.at(-1) === newline[0], [chunk]] as const,
			{ onHalt: (ended) => (ended ? [] : [newline]) }
		)
	)

const line = (text: string): Stream.Stream<Uint8Array> => Stream.succeed(encoder.encode(text))

/**
 * The `--dry-run` body (design 4.6, DM3-8): a text body (`printsAsText`: text-family or sequential)
 * as given, with every recorded value replaced (`scrub`, or `StreamScrubber` for a streamed one); a
 * multipart body summarized by `MultipartSummary`, a part header `names` lists redacted; a binary
 * body as `<binary body, N bytes>` from its declared length, or, with no length, which is stdin, as
 * `<binary body from stdin>` (`<body from stdin>` for a text one) without reading it. A file the
 * runtime streams arrives with its size only, so its path cannot be named here. Text whose bytes are no UTF-8 is
 * refused (`notTextBody`).
 */
const dryRunBody = (
	request: HttpClientRequest.HttpClientRequest,
	recorded: readonly ScrubEntry[],
	names: readonly (string | RegExp)[]
): Stream.Stream<Uint8Array, UsageError> => {
	const { body } = request
	if (body._tag === "Empty") {
		return Stream.empty
	}

	const mediaType = Headers.get(request.headers, "content-type").pipe(
		Option.orElse(() => Option.fromUndefinedOr(body.contentType))
	)
	const asText = Option.exists(mediaType, printsAsText)

	if (body._tag === "Uint8Array") {
		return asText
			? Option.match(Option.fromUndefinedOr(utf8Text(body.body)), {
					onNone: () => Stream.fail(notTextBody()),
					onSome: (text) => line(scrubValues(text, recorded))
				})
			: line(`<binary body, ${body.body.length} bytes>`)
	}

	if (body._tag !== "Stream") {
		return line("<binary body>")
	}

	const boundary = mediaType.pipe(Option.flatMapNullishOr(boundaryOf), Option.getOrUndefined)
	if (boundary !== undefined) {
		return summarizeMultipart(
			body.stream.pipe(
				Stream.mapError(
					() => new UsageError({ subject: requestSubject, message: "cannot read the request body" })
				)
			),
			boundary,
			recorded,
			names
		)
	}

	if (body.contentLength === undefined) {
		return line(asText ? "<body from stdin>" : "<binary body from stdin>")
	}

	return asText
		? body.stream.pipe(
				Stream.mapError(
					() => new UsageError({ subject: requestSubject, message: "cannot read the request body" })
				),
				scrubStream(recorded)
			)
		: line(`<binary body, ${body.contentLength} bytes>`)
}

/**
 * The request target as the redirect loop sends it: `urlParams` folded in their `queryWireForm`,
 * a placeholder written as itself, no fragment. A `Redacted` param is a value the runtime holds
 * secret and prints as `<redacted>`; a query value whose decoded name
 * `UrlParams.CurrentRedactedNames` lists is `<redacted>`, unless it is a placeholder.
 */
const dryRunUrl = (
	request: HttpClientRequest.HttpClientRequest,
	placeholders: ReadonlySet<string>,
	names: readonly (string | RegExp)[]
): string => {
	const wire = (value: string | Redacted.Redacted): string => {
		if (Redacted.isRedacted(value)) {
			return redactedPlaceholder()
		}

		return placeholders.has(value) ? value : queryWireForm(value)
	}
	const pairs = Arr.map(
		UrlParams.fromInput(request.urlParams).params,
		([name, value]) => `${queryWireForm(name)}=${wire(value)}`
	)
	const url =
		pairs.length === 0
			? request.url
			: `${request.url}${querySeparator(request.url)}${Arr.join(pairs, "&")}`
	const shown = (part: string): string =>
		Option.match(Str.indexOf("=")(part), {
			onNone: () => part,
			onSome: (equals) =>
				!placeholders.has(Str.slice(equals + 1)(part)) &&
				UrlParams.isRedactedName(decodedQueryName(Str.slice(0, equals)(part)), names)
					? `${Str.slice(0, equals + 1)(part)}${redactedPlaceholder()}`
					: part
		})

	return Option.match(Str.indexOf("?")(url), {
		onNone: () => url,
		onSome: (at) =>
			`${Str.slice(0, at + 1)(url)}${Arr.join(Arr.map(Str.split("&")(Str.slice(at + 1)(url)), shown), "&")}`
	})
}

/**
 * Print the request `send` built instead of sending it (design 4.6 DM3-8, D-OUT3, 7.5): on stdout
 * `METHOD <absolute URL> HTTP/1.1`, the headers in `sendOrder`, a blank line and `dryRunBody`. The
 * request carries `<redacted:<scheme>>` where a credential would go (`attachPlaceholders`); a
 * header value whose name `Headers.CurrentRedactedNames` or `sensitive` lists is `<redacted>`
 * unless it is exactly a placeholder form, and a `Cookie` is redacted pair by pair; every line is
 * scrubbed of the values the run recorded, secret-file values among them, and sanitized.
 */
const printDryRun = (
	request: HttpClientRequest.HttpClientRequest,
	placeholders: readonly Placeholder[],
	recorded: readonly ScrubEntry[],
	sensitive: readonly (string | RegExp)[]
): Effect.Effect<void, OutputError | UsageError, Stdio.Stdio> =>
	Effect.gen(function* dryRun() {
		const written = new Set(Arr.map(placeholders, ({ scheme }) => placeholder(scheme)))
		const headerNames = [...(yield* Effect.service(Headers.CurrentRedactedNames)), ...sensitive]
		const queryNames = yield* Effect.service(UrlParams.CurrentRedactedNames)
		const scrub = (text: string): string => scrubbedAndSanitized(text, recorded)
		const lines = Arr.map(
			[
				`${request.method} ${dryRunUrl(request, written, queryNames)} HTTP/1.1`,
				...Arr.map(
					sendOrder(request.headers),
					([name, value]) =>
						`${name}: ${requestHeaderValue(name, scrub(value), headerNames, queryNames, written)}`
				)
			],
			scrub
		)

		yield* line(`${Arr.join(lines, "\n")}\n\n`).pipe(
			Stream.concat(endWithNewline(dryRunBody(request, recorded, headerNames))),
			toStdout
		)
	})

/**
 * Send one built request (design 4.8): the one path from a `Serialize.Request` to a sink or a typed
 * error, and the only runtime function that sends. In order: the base URL (`--base-url`,
 * `<PREFIX>_BASE_URL`, `--server`, `--server-variable` or the accepted default, from the
 * operation's effective servers: its meta's override, else the root table from `Servers`) joined to
 * the builder's path and query; `Accept` from the declared response media or `accept` (`--accept`),
 * leaving the builder's `Content-Type`; the security requirement evaluated against `Schemes` before
 * any connection (`CredentialMissing`); the plaintext warning of design 13.1 R3, which a run prints once since a
 * generated command sends once, when `--allow-credentials-for-base-url` is what lets credentials reach an
 * `http:` base; the policy client; then response matching, after a stderr warning for each required
 * header the matched case declares and the response lacks. A 2xx streams to the output sink (a
 * bodiless one, `isBodiless`, writes nothing and reads nothing), after the `--verbose` notice for
 * an undeclared media type; an SSE body is read under the event contract the operation's meta
 * names for its response and media keys (`eventPlanOf`), and a failure event it ends at fails
 * with `StreamEventError` after the event is written; any other status fails with `ApiResponseError` carrying the body,
 * read whole and scrubbed of every value the run recorded (its secret-file values, and its
 * credentials, which `send` adds to the record without replacing it, so a secret-file value the
 * body recorded before `send` stays scrubbed: audit ad9f808b F3), and the server's `Retry-After`
 * when retrying stopped at the cap.
 *
 * Header credentials reach the base when its origin is among the credential origins
 * (`credentialOrigins`), which `--allow-credentials-for-base-url` widens to an unbound base; the
 * plaintext warning goes with the flag only when the base is not bound without it. The `mutualTLS`
 * certificate is a credential of the chosen alternative, presented and withheld by that one fact
 * (design 6.5, 9 I3; audit F1), on a hop to one of the operation's bound origins only, which the
 * flag never widens. The selected base URL parses, as its selection validated it.
 *
 * The policy client, innermost first (design D-AD7; audit ad9f808b F5): `verboseTransform` on each
 * transport client the redirect loop sends a hop through, so `--verbose` sees each hop of each
 * attempt as sent; `redirectLoop` (per-hop attach gated by the base's provenance, the direct client
 * for loopback hops, the certified client for the operation's bound origins only, the per-attempt
 * `--timeout`); `retryTransform`, so one attempt is one run of the
 * loop; `withUserAgent`. No transform wraps a response outside `retryTransform`, so the final
 * response is the one `send` reads the `RetryAfterCap` record for. `retryTransform` sees the
 * request before the attach step, so its `Idempotency-Key` test sees only a header parameter the
 * operation declares and the operator supplied, never a credential (design D-AD7). Every line the
 * transforms print passes through the run's scrubber (`scrubbedAndSanitized` over the recorded
 * values). Every body read, the error body's included, is bounded by the stream idle timeout
 * (`effectiveIdleTimeout`, read before anything is sent). The request and every body read
 * run in one scope. Before the client runs, `send` adds the retry-hint input (the method and
 * whether an `Idempotency-Key` header was sent) to `RunRecord`, when one is provided. An existing
 * `--output <path>` without `--force` is refused before the client runs, so the server never acts
 * on a request whose answer would be discarded. Errors are not rendered here: `finalCatch` does.
 *
 * Under `--dry-run` (`dryRunSetting`) the requirement is evaluated by `preview`, which never fails
 * for a missing credential and never prompts, and the built request, with its `User-Agent` and then the
 * chosen alternative's placeholders, in the policy client's order, is printed by `printDryRun`
 * instead of entering the client. The redacted names of the security table
 * (`Auth.redactedNames`) are the entry's to provide, with its other layers.
 */
export const send =
	(meta: OperationMeta, accept: MediaChoice) => (request: HttpClientRequest.HttpClientRequest) =>
		Effect.gen(function* sendRequest() {
			const operation = meta.displayName
			if (meta.deprecated) {
				yield* printStderr(`Notice: the operation ${operation} is deprecated`)
			}

			const { envPrefix, table: rootServers } = yield* Servers
			const servers = meta.servers._tag === "Overridden" ? meta.servers.table : rootServers
			const selection = yield* select(
				{
					baseUrl: yield* baseUrlSetting,
					server: yield* serverSetting,
					serverVariables: yield* serverVariableSetting
				},
				servers
			)
			const baseUrl = yield* resolve(selection, servers)
			const [path, query] = splitTarget(request.url)
			const accepted = yield* acceptValue(meta.media, accept)
			const located = HttpClientRequest.setUrl(request, requestUrl(baseUrl, path, query))
			const built = Option.match(accepted, {
				onNone: () => located,
				onSome: (value) => HttpClientRequest.setHeader(located, "accept", value)
			})

			const dryRunFlag = yield* Effect.serviceOption(dryRunSetting)
			const dryRun = Option.getOrElse(dryRunFlag, () => false)
			const chosen = dryRun
				? yield* preview(meta.security)
				: { credentials: yield* evaluate(operation, meta.security), placeholders: [] }
			const { credentials } = chosen
			const recorded = yield* Effect.service(RunCredentials)
			const scrubbed = yield* Ref.updateAndGet(recorded, (entries) => [...entries, ...credentials])

			const { table: security } = yield* Schemes
			const { origin: baseOrigin } = yield* Url.fromString(baseUrl).pipe(
				Effect.fromResult,
				Effect.orDie
			)
			const gate = {
				allowUnboundBase: yield* allowCredentialsForBaseUrl,
				baseOrigin,
				boundOrigins: servers.boundOrigins,
				provenance: selection.provenance
			}
			const origins = credentialOrigins(gate)
			const bound = credentialOrigins({ ...gate, allowUnboundBase: false })
			const headers = Arr.filter(credentials, ({ definition }) => definition.kind !== "mutualTLS")
			const certificateChosen = headers.length < credentials.length
			const sendsToBase = headers.length > 0 && origins.includes(baseOrigin)
			const headersWithheld = headers.length > 0 && !sendsToBase
			const certificateWithheld = certificateChosen && !bound.includes(baseOrigin)

			if (headersWithheld || certificateWithheld) {
				yield* printStderr(withheldNotice(headersWithheld ? headers : [], certificateWithheld))
			}

			const allowedByFlag = sendsToBase && !bound.includes(baseOrigin)
			yield* Option.match(plaintextWarning(baseUrl, allowedByFlag), {
				onNone: () => Effect.void,
				onSome: (warning) => printStderr(sanitize(warning))
			})

			const policy = yield* ClientPolicy
			const sensitive = sensitiveHeaderNames(meta.sensitiveHeaders)
			if (dryRun) {
				const agent = setUserAgent(policy.binName, policy.version)(built)
				const shown = yield* attachPlaceholders(security, chosen.placeholders, origins)(agent)
				yield* printDryRun(shown, chosen.placeholders, scrubbed, sensitive)

				return
			}

			const output = yield* OutputPath
			const target = Option.getOrUndefined(output)
			if (target !== undefined && target !== stdoutPath && !(yield* Force)) {
				yield* refuseExisting(target)
			}

			const idle = yield* effectiveIdleTimeout(envPrefix)
			const scrub = (text: string): string => scrubbedAndSanitized(text, scrubbed)
			const transport = yield* Transport
			const budget = yield* retryBudget
			const reads = readsState(meta.events)
			const client = redirectLoop(
				attach(security, { credentials, origins }),
				transport,
				(url) => certificateChosen && presentsCertificate(url, servers.boundOrigins),
				verboseTransform(
					scrub,
					sensitive,
					new Set(Arr.map(headers, ({ scheme }) => placeholder(scheme)))
				)
			).pipe(retryTransform(scrub, budget, reads), withUserAgent(policy.binName, policy.version))
			const cap = yield* Ref.make(noRetryCap)
			const table = {
				operation,
				requestIdHeader: meta.requestIdHeader,
				responses: meta.media.responses
			}

			const stopPoint = yield* Effect.serviceOption(StopPoint)
			const stopAt = Option.getOrElse(stopPoint, (): StopAt => "ready")
			const respond = client.execute(built).pipe(
				Effect.catchTag("HttpClientError", mapClientError),
				Effect.tap((response) => warnMissingHeaders(meta, response)),
				Effect.flatMap((response) =>
					classify(table, response, scrubbed).pipe(
						Effect.catchTag("ApiResponseError", () =>
							readErrorBody(bodyOf(response, idle), scrubbed).pipe(
								Effect.catchIf(
									(error) => error.reason !== "idleTimeout",
									() => Effect.succeed("")
								),
								Effect.flatMap((body) =>
									Ref.get(cap).pipe(
										Effect.flatMap((capped) =>
											Effect.fail(toApiResponseError(table, response, body, scrubbed, capped))
										)
									)
								)
							)
						)
					)
				)
			)
			const framedOf = (ok: HttpClientResponse.HttpClientResponse) =>
				Effect.gen(function* frameOk() {
					const media = dispatchResponse(declaredMedia(meta, ok.status), ok.headers)
					if (media._tag === "Undispatched") {
						yield* undeclaredMediaNotice(operation, ok, scrub)
					}

					return yield* responseBytes(
						{ bytes: bodyOf(ok, idle), media },
						eventPlanOf(meta, ok.status, media, stopAt)
					)
				})
			const label = retryLabel(built, scrub)
			/**
			 * The operation called again after its stream failed, its new stream read as a fresh call's, when `decision`
			 * says to go again, after its delay; otherwise a stream that fails with `failure`.
			 */
			const again = (decision: RetryDecision, failure: KnownError) =>
				decision._tag === "Again"
					? Stream.unwrap(
							Effect.gen(function* callAgain() {
								yield* Effect.sleep(decision.delay)
								const next = yield* respond
								if (isBodiless(next)) {
									return Stream.empty
								}

								const framed = yield* framedOf(next)

								return retrying(framed.bytes)
							})
						)
					: Stream.fail(failure)
			/**
			 * The stream as the contract reads its failures: after an `error` event that says retrying is safe, and after a
			 * read's stream is cut by its transport (`truncated`: its body ended, or its connection reset, before its
			 * terminal event or stop point), the operation is called again under the run's budget and its stream read
			 * anew; a write's cut, which may have committed, ends the run.
			 */
			const retrying = <R>(
				bytes: Stream.Stream<Uint8Array, KnownError | EventFailed, R>
			): Stream.Stream<Uint8Array, KnownError, R | Scope.Scope | Stdio.Stdio> =>
				Stream.catchTags(bytes, {
					EventFailed: (failed) =>
						(failed.retrySafe
							? decideRetry(
									budget,
									built,
									label,
									`the ${failed.event} event`,
									failed.reconnect._tag === "Set"
										? serverDelay(Duration.millis(Number(failed.reconnect.digits)))
										: byBackoff
								)
							: Effect.succeed(stopRetrying)
						).pipe(
							Effect.map((decision) =>
								again(decision, streamEventError(operation, failed, scrubbed))
							),
							Stream.unwrap
						),
					ResponseStreamError: (cut) =>
						(reads && cut.reason === "truncated"
							? decideRetry(budget, built, label, "the cut stream", byBackoff)
							: Effect.succeed(stopRetrying)
						).pipe(
							Effect.map((decision) => again(decision, cut)),
							Stream.unwrap
						)
				})

			yield* recordSent(built)
			yield* respond.pipe(
				Effect.flatMap((ok) =>
					isBodiless(ok)
						? Effect.void
						: ok.pipe(
								framedOf,
								Effect.flatMap((framed) => writeStream(retrying(framed.bytes), framed.binary))
							)
				),
				Effect.provideService(RetryAfterCap, cap),
				Effect.scoped
			)
		})
