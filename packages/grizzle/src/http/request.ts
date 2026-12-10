import { utf8Text } from "@bjornpagen/grizzle-text/decode"
import { Array as Arr, Effect, Option, Result, Stream, String as Str } from "effect"
import type { ServedDbContext } from "#adapter/db/context.ts"
import { anonymous, type Credential, parseToken } from "#adapter/db/token.ts"
import { doorCaused, doorRefusal } from "#adapter/live/call-error.ts"
import type { CallErrorOf, FailureOf } from "#compiler/live/index.ts"
import { messageMaxBytes, trustedJson, wireHeader } from "#compiler/plan/runtime.ts"

/**
 * What the handler reads of a request, each read once at the boundary into what its call takes: the request line it
 * is routed by, the bearer token it opens its Db with, and its body's JSON value, which the member's wire admits as the
 * call's input (live/wire.ts admitInput).
 */

/**
 * The request line a request is routed by (routes.ts routeLine): its method and its target, the URL's path and query
 * as the request holds them, so a route is found by one lookup and another method or any query finds none.
 */
export const requestLine = (request: Request): string => {
	const url = new URL(request.url)
	return `${request.method} ${url.pathname}${url.search}`
}

/** The Authorization scheme of a bearer token and the space that ends it, in lower case. */
const bearerScheme = "bearer "

/**
 * The credential of a request's Authorization header (RFC 6750 section 2.1): none without the header; else the bearer
 * token after `Bearer` and one or more spaces, the scheme in any case, parsed as every door parses a token
 * (db/token.ts parseToken, as Db.open's options are), so in process and over HTTP the same tokens are accepted; any
 * other header is a refused token.
 */
export const authorizationCredential = (
	request: Request
): Result.Result<Credential, CallErrorOf<"tokenRefused">> => {
	const header = request.headers.get("authorization")
	if (header === null) {
		return Result.succeed(anonymous)
	}
	const text = Arr.join(
		Arr.dropWhile(Arr.fromIterable(Str.slice(bearerScheme.length)(header)), (c) => c === " "),
		""
	)
	const refused = doorRefusal("TokenUnreadable", "the Authorization header holds no bearer token68")
	return Str.toLowerCase(Str.slice(0, bearerScheme.length)(header)) === bearerScheme
		? Result.mapBoth(parseToken(text), {
				onFailure: () => refused,
				onSuccess: (token): Credential => ({ kind: "bearer", token })
			})
		: Result.fail(refused)
}

/**
 * That a request names the wire of the member it calls, by the digest generate computed of the member's form
 * (live/wire.ts MemberWire digest), which a client holding the login's OpenAPI document sends as `grizzle-wire`: a
 * request naming none is a refused input, and one naming another form is stale, so a client never decodes an answer
 * by a form the server no longer serves. Both are answered before the Db opens.
 */
export const wireNamed = (
	request: Request,
	digest: string
): Result.Result<void, FailureOf<"door">> =>
	Option.match(Option.fromNullishOr(request.headers.get(wireHeader)), {
		onNone: () => Result.fail(doorCaused("WireAbsent", `the call names no ${wireHeader} digest`)),
		onSome: (named) =>
			named === digest
				? Result.void
				: Result.fail(
						doorCaused(
							"WireOther",
							`the call's ${wireHeader} digest names a form of its program the server no longer serves`
						)
					)
	})

/** The refusal of a body that is no JSON text as written, in UTF-8 (RFC 8259). */
const noJson = () => doorCaused("BodyNoJson", "the body is no JSON text in UTF-8")

/** The refusal of a body whose stream failed as it was read. */
const unreadable = () => doorCaused("BodyUnreadable", "the body could not be read")

/** The refusal of a body longer than any message PostgreSQL reads (messageMaxBytes), cut off where it passed it. */
const overlong = () =>
	doorCaused(
		"BodyUnreadable",
		`the body is longer than ${messageMaxBytes} bytes, the longest message PostgreSQL reads`
	)

/**
 * A body's bytes as they arrive, each chunk held, never more than messageMaxBytes in all: the longest message
 * PostgreSQL reads, the bound grizzle states on what a client sends its database, so a server holds no more of one
 * request's body than of one message to PostgreSQL. The chunk that passes the bound refuses the body there, and the
 * stream is cancelled, its rest never read; a request with no body holds no bytes.
 */
const boundedBytes = (
	body: ReadableStream<Uint8Array> | null
): Effect.Effect<Uint8Array, FailureOf<"door">> =>
	body === null
		? Effect.succeed(new Uint8Array(0))
		: Stream.fromReadableStream({ evaluate: () => body, onError: unreadable }).pipe(
				Stream.runFoldEffect(
					(): { readonly chunks: Array<Uint8Array>; length: number } => ({ chunks: [], length: 0 }),
					(held, chunk) => {
						held.length += chunk.length
						held.chunks.push(chunk)
						return held.length > messageMaxBytes ? Effect.fail(overlong()) : Effect.succeed(held)
					}
				),
				Effect.map(({ chunks, length }) => {
					const bytes = new Uint8Array(length)
					let at = 0
					for (const chunk of chunks) {
						bytes.set(chunk, at)
						at += chunk.length
					}
					return bytes
				})
			)

/** A call opened for its verified principal, `ctx` (db/served.ts servedContext), and its body's JSON value. */
export interface OpenedBody {
	readonly ctx: ServedDbContext
	readonly json: unknown
}

/**
 * The body of a request whose principal is opened, `ctx` (db/served.ts servedContext: its token verified and its
 * claims read), read as it streams (boundedBytes) and parsed as JSON once, beside `ctx`: a body is read only for an
 * opened principal, so a request whose token is refused reads none of its body. A body that cannot be read, is longer
 * than messageMaxBytes, is not UTF-8 or is not JSON text as written is a refused input. Its bytes are read as the UTF-8
 * they are (grizzle-text utf8.ts), so a body that begins with a byte order mark is no JSON text and is refused, never
 * read as the JSON after the mark: a body is the JSON it spells, and grizzle's clients send none. Its value is admitted
 * against the member's input by its wire, never here.
 */
export const bodyJson = (
	ctx: ServedDbContext,
	request: Request
): Effect.Effect<OpenedBody, FailureOf<"door">> =>
	Effect.flatMap(boundedBytes(request.body), (bytes) => {
		const text = utf8Text(bytes)
		return text === undefined
			? Effect.fail(noJson())
			: Effect.try({
					try: (): OpenedBody => ({ ctx, json: trustedJson<unknown>(text) }),
					catch: noJson
				})
	})
