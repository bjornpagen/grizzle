import { Array as Arr, Data, Effect, Option, Record as Rec, Stream, String as Str } from "effect"
import type { HttpHandler } from "#http/handler.ts"

/**
 * nodeListener(handler): a fetch-style handler mounted on Node's servers, `http.createServer(nodeListener(handler))`,
 * `https.createServer(options, ...)`, or node:http2's `createServer` or `createSecureServer` through their
 * compatibility API. It reads only what the two APIs' requests and responses share (NodeRequest, NodeResponse), so it
 * imports no Node module.
 */

/**
 * What nodeListener reads of a request of node:http or node:http2's compatibility API: its body and its headers, and
 * its method and its target, which node:http's IncomingMessage types as a server's request alone holds (`method?:
 * string | undefined`, `url?: string | undefined`, @types/node http.d.ts), so nodeListener reads each as the foreign
 * value it is (textOf).
 */
export interface NodeRequest extends AsyncIterable<Uint8Array> {
	/** The request's headers as received, name then value; node:http2's pseudo-headers (`:path`) among them. */
	readonly rawHeaders: ReadonlyArray<string>
}

/** A member of a request read as the text it holds, its method or its target, or none where it holds no text. */
const textOf = (value: unknown): Option.Option<string> =>
	typeof value === "string" ? Option.some(value) : Option.none()

/** What nodeListener writes of a response of node:http or node:http2's compatibility API. */
export interface NodeResponse {
	writeHead(statusCode: number, headers: Readonly<Record<string, string>>): unknown
	/** Writes a chunk: false when the connection's buffer is full, until it drains. */
	write(chunk: Uint8Array): boolean
	end(): unknown
	/** Ends the response's connection, or its HTTP/2 stream, at once: the answer cannot be finished. */
	destroy(): unknown
	once(event: "close" | "drain", listener: () => void): unknown
}

/** An answer that failed as it was made or read: it cannot be finished. */
class Unanswered extends Data.TaggedError("Unanswered")<{ readonly cause: unknown }> {}

/**
 * The origin a request's target is written after. A Node request holds its target alone (`/web/member/posts`), and the
 * handler routes by path and query alone (request.ts requestLine), so the origin is a name no host holds (RFC 2606).
 */
const origin = "http://grizzle.invalid"

/**
 * A request's target as the URL a handler reads, in origin-form alone (RFC 9112 section 3.2.1): a path, beginning with a
 * slash, and its query, written after the origin as it stands, never resolved against it, so a target beginning `//`
 * names no authority and stays a path, whose first segment is empty and which no route serves; none for any other form
 * (absolute-form, authority-form, asterisk-form), which a server of routes never answers.
 */
const originForm = (target: string): Option.Option<URL> =>
	Str.startsWith("/")(target)
		? Option.liftThrowable(() => new URL(`${origin}${target}`))()
		: Option.none()

/** The methods whose requests Fetch builds with no body, whatever the request held. */
const bodiless: ReadonlySet<string> = new Set(["GET", "HEAD"])

/**
 * The entries each header takes in a Node request's `rawHeaders`, its name then its value, by Node's "HTTP" docs
 * (https://nodejs.org/api/http.html#messagerawheaders): "The keys and values are in the same list. It is not a list of
 * tuples. So, the even-numbered offsets are key values, and the odd-numbered offsets are the associated values."
 *
 * @formatConstant Node's rawHeaders: each header its name, then its value
 */
const rawHeaderEntries = 2

/**
 * The headers of a Node request as Fetch holds them: each name and value as received, but node:http2's
 * pseudo-headers, which Fetch's request holds as its method and URL.
 */
const fetchHeaders = (raw: ReadonlyArray<string>): Headers => {
	const headers = new Headers()
	for (const [name, value] of Arr.chunksOf(raw, rawHeaderEntries)) {
		if (value !== undefined && !Str.startsWith(":")(name)) {
			headers.append(name, value)
		}
	}
	return headers
}

/**
 * A request's body as a web stream: ReadableStream.from's algorithm (the Streams Standard's ReadableStreamFromIterable)
 * over the request's async iterator, written with the constructor every lib declares, where it called
 * ReadableStream.from, which Node declares and the DOM's lib does not, so a consumer typechecking this module under the
 * DOM's lib found no `from`. Each pull takes the iterator's next chunk, closing the stream once it is done, its high-water
 * mark 0 so nothing is read before the handler reads; a cancel returns the iterator with its reason, as
 * ReadableStream.from does.
 */
const bodyOf = (request: NodeRequest): ReadableStream<Uint8Array> => {
	const iterator = request[Symbol.asyncIterator]()
	return new ReadableStream<Uint8Array>(
		{
			pull: (controller) =>
				iterator.next().then((next) => {
					if (next.done === true) {
						controller.close()
					} else {
						controller.enqueue(next.value)
					}
				}),
			cancel: (reason: unknown) => iterator.return?.(reason).then(() => undefined)
		},
		{ highWaterMark: 0 }
	)
}

/**
 * A Node request as Fetch's, aborted by `signal`: its method, its target in origin-form (originForm), its headers, and
 * its body, a stream of its chunks, for a method that holds one. A request without a method or a target, which a
 * server's never is, one whose target is in another form, and one Fetch refuses (a method it forbids, such as TRACE)
 * are none.
 */
const fetchRequest = (request: NodeRequest, signal: AbortSignal): Option.Option<Request> => {
	const stated: Option.Option<string> = "method" in request ? textOf(request.method) : Option.none()
	const target: Option.Option<string> = "url" in request ? textOf(request.url) : Option.none()
	return Option.flatMap(
		Option.all({ method: stated, url: Option.flatMap(target, originForm) }),
		({ method, url }) =>
			Option.liftThrowable(
				() =>
					new Request(url, {
						method,
						headers: fetchHeaders(request.rawHeaders),
						...(bodiless.has(method)
							? {}
							: {
									body: bodyOf(request),
									duplex: "half"
								}),
						signal
					})
			)()
	)
}

/** Writes `chunk`, then waits for the connection to drain when its buffer is full: the answer's backpressure. */
const written = (response: NodeResponse, chunk: Uint8Array): Effect.Effect<void> =>
	Effect.callback<void>((resume) => {
		if (response.write(chunk)) {
			resume(Effect.void)
		} else {
			response.once("drain", () => resume(Effect.void))
		}
	})

/**
 * `answer` written to `response`: its status and headers, then its body's chunks as the connection takes them, then
 * its end. A body that fails ends the connection instead, so the client never reads a cut answer as a whole one.
 */
const writeAnswer = (answer: Response, response: NodeResponse): Effect.Effect<void> =>
	Effect.gen(function* () {
		response.writeHead(answer.status, Rec.fromEntries(answer.headers.entries()))
		const body: ReadableStream<Uint8Array> | null = answer.body
		if (body !== null) {
			yield* Stream.runForEach(
				Stream.fromReadableStream({
					evaluate: () => body,
					onError: (cause) => new Unanswered({ cause })
				}),
				(chunk) => written(response, chunk)
			)
		}
		response.end()
	}).pipe(Effect.catch(() => Effect.sync(() => response.destroy())))

/**
 * The listener of `handler` (see the header): each request built as Fetch's (fetchRequest), its signal aborted and its
 * answer's writing interrupted when the response closes, so a client that goes away ends its call; and its answer
 * written as the connection takes it (writeAnswer). A request Fetch cannot hold, or a handler that fails, ends the
 * connection.
 */
export const nodeListener =
	(handler: HttpHandler) =>
	(request: NodeRequest, response: NodeResponse): void => {
		const closed = new AbortController()
		const answering = fetchRequest(request, closed.signal).pipe(
			Option.match({
				onNone: () => Effect.sync(() => response.destroy()),
				onSome: (built) =>
					Effect.flatMap(
						Effect.tryPromise({
							try: () => handler(built),
							catch: (cause) => new Unanswered({ cause })
						}),
						(answer) => writeAnswer(answer, response)
					).pipe(Effect.catch(() => Effect.sync(() => response.destroy())))
			}),
			Effect.runFork
		)
		response.once("close", () => {
			closed.abort()
			answering.interruptUnsafe()
		})
	}
