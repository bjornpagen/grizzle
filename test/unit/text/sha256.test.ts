/**
 * SHA-256, HMAC-SHA-256 and the framing of byte fields in ECMAScript alone (packages/text/src/sha256.ts and
 * framing.ts), which a package that loads no node builtin digests with.
 *
 * - Property: over drawn messages, from empty to several blocks, their lengths steered at each place the padding can
 *   end (inside the last block, filling it to the byte, spilling into a second), and drawn keys, shorter than a block,
 *   exactly one, and longer, sha256 is WebCrypto's SHA-256 and hmacSha256 WebCrypto's HMAC-SHA-256, byte for byte.
 *   Oracle: a second implementation, the platform's, through WebCrypto (crypto.subtle).
 * - Property: drawn lists of drawn fields, the empty list and empty fields among them, frame to each field's length as
 *   an 8-byte big-endian word, then its bytes, in order. Oracle: a second implementation, Buffer's writeBigUInt64BE and
 *   concat.
 *
 * Features: each place a message's padding ends, a message of several blocks, each kind of key.
 */

import { framed } from "@bjornpagen/grizzle-text/framing"
import { hmacSha256, sha256 } from "@bjornpagen/grizzle-text/sha256"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { array, bytes, type Gen, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"

/** A SHA-256 block's bytes, which the cases' lengths are drawn about. */
const blockBytes = 64

type DigestSituation =
	| "padding inside the last block"
	| "padding filling the last block"
	| "padding spilling into a second block"
	| "several whole blocks"
	| "a key shorter than a block"
	| "a key of exactly a block"
	| "a key longer than a block"

/** A case: a message, and a key its HMAC is taken under. */
interface DigestCase {
	readonly message: Uint8Array<ArrayBuffer>
	readonly key: Uint8Array<ArrayBuffer>
}

/**
 * A message of up to four blocks and a remainder, the remainder drawn at each place the padding ends (55 bytes fill
 * the last block, 56 to 63 spill into a second), and a key below, at or above a block.
 */
const digestCaseGen: Gen<DigestCase> = (source) => {
	const blocks = source.draw(int(0, 4))
	const rest = source.draw(int(0, blockBytes - 1))
	const keyLength = source.draw(int(0, 2 * blockBytes + 3))
	return {
		message: Uint8Array.from(
			source.draw(bytes({ min: blocks * blockBytes + rest, max: blocks * blockBytes + rest }))
		),
		key: Uint8Array.from(source.draw(bytes({ min: keyLength, max: keyLength })))
	}
}

/** The bytes padding writes after a message's last byte: the 0x80 byte and the 8-byte length. */
const paddingBytes = 9

const notesOf = (k: DigestCase): ReadonlyArray<DigestSituation> => {
	const rest = k.message.length % blockBytes
	const padding: DigestSituation =
		rest + paddingBytes < blockBytes
			? "padding inside the last block"
			: rest + paddingBytes === blockBytes
				? "padding filling the last block"
				: "padding spilling into a second block"
	const key: DigestSituation =
		k.key.length < blockBytes
			? "a key shorter than a block"
			: k.key.length === blockBytes
				? "a key of exactly a block"
				: "a key longer than a block"
	return [
		padding,
		key,
		...(k.message.length >= 2 * blockBytes ? ["several whole blocks" as const] : [])
	]
}

/** Bytes as lowercase hex, as the oracles and the documents state a digest. */
const hexOf = (b: Uint8Array): string => Buffer.from(b).toString("hex")

/** WebCrypto's SHA-256 of `message`, in hex. */
const subtleSha256 = (message: Uint8Array<ArrayBuffer>) =>
	Effect.map(
		Effect.promise(() => crypto.subtle.digest("SHA-256", message)),
		(digest) => hexOf(new Uint8Array(digest))
	)

/** WebCrypto's HMAC-SHA-256 of `message` under `key`, in hex. */
const subtleHmac = (key: Uint8Array<ArrayBuffer>, message: Uint8Array<ArrayBuffer>) =>
	Effect.map(
		Effect.flatMap(
			Effect.promise(() =>
				crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
			),
			(imported) => Effect.promise(() => crypto.subtle.sign("HMAC", imported, message))
		),
		(tag) => hexOf(new Uint8Array(tag))
	)

/** sha256 is WebCrypto's SHA-256, and hmacSha256 its HMAC-SHA-256, of every drawn message and key. */
export const sha256AndHmacSha256AreWebCryptosOfEveryMessageAndKey = property.explore(
	digestCaseGen,
	{
		needs: {},
		situations: [
			"padding inside the last block",
			"padding filling the last block",
			"padding spilling into a second block",
			"several whole blocks",
			"a key shorter than a block",
			"a key of exactly a block",
			"a key longer than a block"
		] satisfies ReadonlyArray<Reached<DigestSituation>>,
		check: (_, c: Case<DigestSituation>) => (k: DigestCase) =>
			Effect.gen(function* () {
				for (const note of notesOf(k)) {
					c.note(note)
				}
				const at = `a message of ${String(k.message.length)} bytes under a key of ${String(k.key.length)}`
				const digest = yield* subtleSha256(k.message)
				const tag = yield* subtleHmac(k.key, k.message)
				assert.equal(hexOf(sha256(k.message)), digest, at)
				assert.equal(hexOf(hmacSha256(k.key, k.message)), tag, at)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the platform's SHA-256 and HMAC-SHA-256, through WebCrypto"
		},
		kept: [],
		kills: [
			{
				file: "packages/text/src/sha256.ts",
				original: "rest + block.end > block.bytes ?",
				replacement: "rest + block.end >= block.bytes ?",
				why: "A message whose padding fills its last block to the byte is padded into a second block, so its digest is another message's."
			},
			{
				file: "packages/text/src/sha256.ts",
				original: "\t\tconst s1 = rotr(w2, 17) ^ rotr(w2, 19) ^ (w2 >>> 10)",
				replacement: "\t\tconst s1 = rotr(w2, 17) ^ rotr(w2, 19) ^ (w2 << 10)",
				why: "The schedule's σ1 shifts left where FIPS 180-4 shifts right, so every digest is wrong."
			},
			{
				file: "packages/text/src/sha256.ts",
				original: "\tpadded.set(key.length > block.bytes ? sha256(key) : key)",
				replacement: "\tpadded.set(key.length > block.bytes ? key.subarray(0, block.bytes) : key)",
				why: "A key longer than a block is cut to a block where RFC 2104 hashes it first, so its HMAC is a shorter key's."
			},
			{
				file: "packages/text/src/sha256.ts",
				original: "\ttailView.setUint32(tail.length - 4, (hashed % highWordBytes) * 8)",
				replacement: "\ttailView.setUint32(tail.length - 4, hashed % highWordBytes)",
				why: "The padding writes the message's length in bytes where FIPS 180-4 writes it in bits, so every digest is another message's."
			},
			{
				file: "packages/text/src/sha256.ts",
				original: "\tconst inner = padded.map((byte) => byte ^ 0x36)",
				replacement: "\tconst inner = padded.map((byte) => byte ^ 0x5c)",
				why: "The inner pad is the outer one, so no HMAC is RFC 2104's."
			}
		]
	}
)

type FrameSituation = "no field" | "an empty field" | "several fields"

/** A list of up to four fields of up to twenty bytes. */
const fieldsGen: Gen<ReadonlyArray<Uint8Array>> = array(bytes({ min: 0, max: 20 }), {
	min: 0,
	max: 4
})

/** The framing, written again by Buffer: each field's length as a big-endian 64-bit word, then the field. */
const bufferFramed = (fields: ReadonlyArray<Uint8Array>): string =>
	Buffer.concat(
		Arr.flatMap(fields, (field) => {
			const length = Buffer.alloc(8)
			length.writeBigUInt64BE(BigInt(field.length))
			return [length, field]
		})
	).toString("hex")

/** Every list of fields frames to each field's length, 8 bytes big-endian, then its bytes, in order. */
export const fieldsFrameToEachLengthThenItsBytesInOrder = property.explore(fieldsGen, {
	needs: {},
	situations: ["no field", "an empty field", "several fields"] satisfies ReadonlyArray<
		Reached<FrameSituation>
	>,
	check: (_, c: Case<FrameSituation>) => (fields: ReadonlyArray<Uint8Array>) =>
		Effect.sync(() => {
			if (fields.length === 0) {
				c.note("no field")
			}
			if (fields.length > 1) {
				c.note("several fields")
			}
			if (Arr.some(fields, (field) => field.length === 0)) {
				c.note("an empty field")
			}
			assert.equal(hexOf(framed(fields)), bufferFramed(fields), `fields ${String(fields.length)}`)
		}),
	oracle: { kind: "second-implementation", name: "Buffer's writeBigUInt64BE and concat" },
	kept: [],
	kills: [
		{
			file: "packages/text/src/framing.ts",
			original: "\t\tview.setBigUint64(at, BigInt(field.length))",
			replacement: "\t\tview.setBigUint64(at, BigInt(field.length), true)",
			why: "A field's length is written little-endian, so the framing is another's and its digests name other fields."
		}
	]
})
