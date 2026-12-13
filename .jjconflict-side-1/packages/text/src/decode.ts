/**
 * The one reader of bytes as text for grizzle and every program beside it (oxlint.config.ts refuses a TextDecoder
 * anywhere else), which spells exactly the text the bytes hold, and the well-formed text (`WellFormedText`) every text
 * it reads is. A malformed sequence is refused, never replaced by U+FFFD (`fatal`), and a byte order mark is a
 * character of the text, never stripped (`ignoreBOM`). U+FEFF is a scalar like any other, which a stored text, a JSON
 * body or a token may begin with, and a TextDecoder's defaults would drop it from the start of every decode, so the
 * text read would be another value than the one the bytes hold. It imports nothing and runs wherever JavaScript does, a
 * browser included: the CLI generator carries it into every package it emits as the generated runtime's
 * `runtime/utf8.ts` (packages/cli-generator/src/emit/runtime.ts), where no other module of grizzle-text is, so it is
 * written to the generated runtime's standard, Effect's diagnostics among it. grizzle-text's UTF-8 codec (utf8.ts)
 * writes the texts it reads, and mints the texts it makes by `proved`.
 */

declare const wellFormedBrand: unique symbol

/**
 * A text of Unicode scalar values alone, no lone surrogate: a text UTF-8 writes (utf8.ts `writeUtf8`) and every text a
 * decode of UTF-8 reads (`utf8Text`). Checked by `isWellFormedText` alone, which a boundary that admits a text, or holds
 * one TypeScript cannot prove, reads; and minted unchecked by `proved` alone, where the making of a text is its proof: the strict decoder's every text here, and utf8.ts's JSON.stringify's (`jsonText`) and
 * text written of well-formed pieces (`WellFormedWriter`).
 */
export type WellFormedText = string & { readonly [wellFormedBrand]: true }

/** Whether a text is well-formed (`WellFormedText`): it holds no lone surrogate. */
export const isWellFormedText = (text: string): text is WellFormedText => text.isWellFormed()

/**
 * The one unchecked mint of `WellFormedText`, for a text well-formed by how it was made: read by the strict decoder
 * here, or made by utf8.ts, written by JSON.stringify or of well-formed pieces. Each caller is the proof, so utf8.ts
 * alone imports it (oxlint.config.ts import-doors).
 */
export const proved: (text: string) => asserts text is WellFormedText = () => undefined

/** A decoder that refuses a malformed sequence and keeps a byte order mark (see the header). */
const strict = (): TextDecoder => new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })

/**
 * What `decode` reads, a well-formed text (`proved`), or undefined where it refused the bytes: the TypeError a fatal
 * decoder throws is its one signal (WHATWG Encoding, "decode": a fatal decoder's error "throw a TypeError"), so that
 * alone is a refusal, and any other fault, a string past the platform's longest or a detached buffer, is thrown on.
 */
const readWith = (decode: () => string): WellFormedText | undefined => {
	try {
		const text = decode()
		proved(text)
		return text
	} catch (fault) {
		if (fault instanceof TypeError) {
			return undefined
		}
		throw fault
	}
}

/** The decoder of whole texts: a decode that is not streamed starts afresh, so one serves every call. */
const whole = strict()

/** The text `bytes` spell in UTF-8, every byte read as it is; undefined where they are no UTF-8. */
export const utf8Text = (bytes: Uint8Array): WellFormedText | undefined =>
	readWith(() => whole.decode(bytes))

/**
 * A reader of UTF-8 text that arrives in chunks: each chunk's text, a sequence a chunk boundary cuts carried into the
 * next chunk, and the end, which refuses a sequence the last chunk left cut. Where the bytes are cut changes nothing it
 * reads. It reads until it refuses or ends, and refuses every call after either: no read goes on past a refusal, which
 * is the stream's, nor past the end, a stream's last read, as the start of another stream.
 */
export interface Utf8Chunks {
	readonly chunk: (bytes: Uint8Array) => WellFormedText | undefined
	readonly end: () => WellFormedText | undefined
}

/** A reader of chunked UTF-8 text from its first byte (Utf8Chunks), with a decoder of its own and its state. */
export const utf8Chunks = (): Utf8Chunks => {
	const decoder = strict()
	let state: "reading" | "stopped" = "reading"
	/** The read of `decode` while reading, which stops the reader where it refuses, or at the end (`then`). */
	const read = (decode: () => string, then: "reading" | "stopped"): WellFormedText | undefined => {
		if (state === "stopped") {
			return undefined
		}
		const text = readWith(decode)
		state = text === undefined ? "stopped" : then
		return text
	}
	return {
		chunk: (bytes) => read(() => decoder.decode(bytes, { stream: true }), "reading"),
		end: () => read(() => decoder.decode(), "stopped")
	}
}
