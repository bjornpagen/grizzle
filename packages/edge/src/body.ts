import { utf8Text } from "@bjornpagen/grizzle-text/decode"
import { type Json, jsonObject, readJson } from "@bjornpagen/grizzle-text/json"
import { Effect, Result } from "effect"
import { RequestRefused } from "#edge/errors.ts"

/**
 * A request's body, read to its end only while it holds at most `maxBytes` bytes: a longer body is refused as
 * `inputTooLarge` as soon as its bytes pass the bound, its stream cancelled, so no Worker buffers more than a program's
 * input may hold, whatever Content-Length states or omits.
 */
const boundedBody = (
	request: Request,
	maxBytes: number
): Effect.Effect<Uint8Array, RequestRefused> =>
	Effect.gen(function* () {
		const body: ReadableStream<Uint8Array> | null = request.body
		if (body === null) {
			return new Uint8Array(0)
		}
		const reader = body.getReader()
		const chunks: Array<Uint8Array> = []
		let length = 0
		let read: ChunkRead = yield* readChunk(reader)
		while (!read.done) {
			length += read.value.byteLength
			if (length > maxBytes) {
				yield* Effect.promise(() => reader.cancel().catch(() => undefined))
				return yield* new RequestRefused({
					kind: "inputTooLarge",
					detail: `the body holds more than the ${maxBytes} bytes the endpoint's input may`
				})
			}
			chunks.push(read.value)
			read = yield* readChunk(reader)
		}
		const bytes = new Uint8Array(length)
		let at = 0
		for (const chunk of chunks) {
			bytes.set(chunk, at)
			at += chunk.byteLength
		}
		return bytes
	})

/** One read of a body's stream: a chunk, or its end. */
type ChunkRead = Awaited<ReturnType<ReadableStreamDefaultReader<Uint8Array>["read"]>>

const readChunk = (
	reader: ReadableStreamDefaultReader<Uint8Array>
): Effect.Effect<ChunkRead, RequestRefused> =>
	Effect.tryPromise({
		try: () => reader.read(),
		catch: () =>
			new RequestRefused({ kind: "input", detail: "the request's body broke while it was read" })
	})

/** A body's JSON value: its bytes UTF-8 and one JSON text, no object holding a key twice (json.ts readJson). */
const jsonBody = (bytes: Uint8Array): Result.Result<Json, RequestRefused> => {
	const text = utf8Text(bytes)
	if (text === undefined) {
		return Result.fail(new RequestRefused({ kind: "input", detail: "the body is not UTF-8" }))
	}
	const read = readJson(text)
	return read.tag === "Read"
		? Result.succeed(read.value)
		: Result.fail(
				new RequestRefused({
					kind: "input",
					detail: `the body is no JSON text: ${read.fault.fault} at ${read.fault.at}`
				})
			)
}

/** A request's JSON body, at most `maxBytes` bytes. */
export const requestJson = (
	request: Request,
	maxBytes: number
): Effect.Effect<Json, RequestRefused> =>
	Effect.flatMap(boundedBody(request, maxBytes), (bytes) => Effect.fromResult(jsonBody(bytes)))

/** A request's JSON body, at most `maxBytes` bytes, accepting an empty 0-byte body as `{}`. */
export const requestJsonOrEmpty = (
	request: Request,
	maxBytes: number
): Effect.Effect<Json, RequestRefused> =>
	Effect.flatMap(boundedBody(request, maxBytes), (bytes) =>
		bytes.byteLength === 0 ? Effect.succeed(jsonObject([])) : Effect.fromResult(jsonBody(bytes))
	)
