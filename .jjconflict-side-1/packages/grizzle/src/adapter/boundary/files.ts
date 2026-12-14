/**
 * The files a command reads as texts, each as its chunks (grizzle-text TextChunks), never as one string: a file read a
 * block at a time as UTF-8 (readText), and a file held to a text by their bytes as the file's are read (matchesFile). A file
 * grizzle writes may be longer than any string V8 builds (a served file), and one string as long as a whole file, once
 * built, is one allocation the heap must find room for.
 */
import {
	ByteMatch,
	type BytesParting,
	ChunkWriter,
	chunkBytes,
	type TextChunks
} from "@bjornpagen/grizzle-text/chunks"
import { utf8Chunks, type WellFormedText } from "@bjornpagen/grizzle-text/decode"
import { type Cause, Data, Effect, FileSystem, type PlatformError, Stream } from "effect"

/** The file at `path` holds bytes that are no UTF-8: every file grizzle reads is UTF-8 text, read as its bytes are. */
export class NotUtf8 extends Data.TaggedError("NotUtf8")<{ readonly path: string }> {
	override get message(): string {
		return `${this.path} is not UTF-8 text`
	}
}

/**
 * A file's text read a block at a time as its chunks (grizzle-text TextChunks), each block decoded as it is read by a
 * fatal UTF-8 decoder (grizzle-text utf8Chunks: a sequence a block cuts carried into the next, every byte read as it is,
 * a byte order mark among them), so no string of the whole file is ever built and a byte that is no UTF-8 is refused
 * (NotUtf8), never replaced.
 */
export const readText = (
	path: string
): Effect.Effect<TextChunks, NotUtf8 | PlatformError.PlatformError, FileSystem.FileSystem> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const decoder = utf8Chunks()
		const out = new ChunkWriter()
		/** A piece the decoder read, appended: a byte that is no UTF-8 reads none, NotUtf8. */
		const append = (piece: WellFormedText) => Effect.sync(() => out.append(piece))
		const decoded = <A>(piece: Effect.Effect<A, Cause.NoSuchElementError>) =>
			Effect.mapError(piece, () => new NotUtf8({ path }))
		yield* fs
			.stream(path)
			.pipe(
				Stream.runForEach((block) =>
					Effect.fromNullishOr(decoder.chunk(block)).pipe(decoded, Effect.flatMap(append))
				)
			)
		yield* Effect.fromNullishOr(decoder.end()).pipe(decoded, Effect.flatMap(append))
		return out.chunks()
	})

/**
 * Where the file at `path` parts from `text` (grizzle-text BytesParting): its bytes, read a block at a time, held to the
 * text's UTF-8, encoded a chunk at a time as the file's bytes reach it (ByteMatch), so neither is ever held whole.
 */
export const matchesFile = (
	path: string,
	text: TextChunks
): Effect.Effect<BytesParting, PlatformError.PlatformError, FileSystem.FileSystem> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const match = new ByteMatch(chunkBytes(text))
		yield* fs.stream(path).pipe(Stream.runForEach((block) => Effect.sync(() => match.next(block))))
		return match.end()
	})
