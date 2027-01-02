/**
 * On-disk snapshot storage codec (`snapshot.json.gz` compressed, legacy `snapshot.json` plain):
 * newly drafted folders write deterministic RFC 1952 gzip (`MTIME = 0`, `OS = 255`), while existing plain
 * `snapshot.json` folders stay readable without regeneration. Both decode to the exact canonical UTF-8 JSON text
 * before parsing, hashing, contract-ID computation, or engine exchange.
 */

import { gunzipSync, gzipSync } from "node:zlib"
import { utf8Text } from "@bjornpagen/grizzle-text/decode"
import { Predicate, Result } from "effect"

/** Legacy uncompressed snapshot file name inside a committed migration folder. */
export const snapshotPlainName = "snapshot.json"

/** Compressed snapshot file name written by `grizzle migrate new` and `grizzle migrate cross`. */
export const snapshotCompressedName = "snapshot.json.gz"

/** The two on-disk file names a committed migration folder may hold for its snapshot (never both). */
export type SnapshotFileName = typeof snapshotPlainName | typeof snapshotCompressedName

/**
 * Default zlib compression level for `snapshot.json.gz`: ~16× size reduction on 100+ MB snapshots (~500 ms write,
 * ~90 ms read) while keeping every single file well below GitHub's 100 MB per-file ceiling.
 *
 * @limitKind measured
 * @owner packages/cli/src/snapshot-file.ts
 * @unit zlib compression level (1..9)
 * @scope one `snapshot.json.gz` written by `grizzle migrate new` / `grizzle migrate cross`
 * @evidence measured on AlphaTest 82.93 MB snapshot (2027-01-02): level 1 = 7.43 MB (194 ms), level 6 = 5.11 MB
 *   (544 ms write / 91 ms read, 16.2x), level 9 = 5.00 MB (911 ms)
 */
const gzipLevel = 6

const gzipMagic0 = 0x1f
const gzipMagic1 = 0x8b
const gzipHeaderMinBytes = 10
const gzipUnknownOs = 0xff

/** Whether `bytes` begins with the RFC 1952 gzip magic header (`1f 8b`). */
export const isGzipSnapshotBytes = (bytes: Uint8Array): boolean =>
	bytes.byteLength >= 2 && bytes[0] === gzipMagic0 && bytes[1] === gzipMagic1

/**
 * Encodes canonical snapshot JSON text as deterministic RFC 1952 gzip bytes (`MTIME = 0`, `OS = 255`),
 * identical across Linux, macOS, and Windows for the same canonical JSON input.
 */
export const encodeSnapshotBytes = (canonicalText: string): Uint8Array => {
	const encoded = new TextEncoder().encode(canonicalText)
	const gz = gzipSync(encoded, { level: gzipLevel })
	const out = new Uint8Array(gz.byteLength)
	out.set(gz)
	if (out.byteLength >= gzipHeaderMinBytes) {
		out[4] = 0
		out[5] = 0
		out[6] = 0
		out[7] = 0
		out[9] = gzipUnknownOs
	}
	return out
}

const decodeGzipBytes = (bytes: Uint8Array): Result.Result<string, string> => {
	if (bytes.byteLength < gzipHeaderMinBytes || !isGzipSnapshotBytes(bytes)) {
		return Result.fail("not a valid gzip snapshot")
	}
	let raw: Uint8Array
	try {
		const inflated = gunzipSync(bytes)
		raw = new Uint8Array(inflated.buffer, inflated.byteOffset, inflated.byteLength)
	} catch (cause) {
		const detail =
			Predicate.isObject(cause) &&
			Predicate.hasProperty(cause, "message") &&
			typeof cause.message === "string"
				? cause.message
				: String(cause)
		return Result.fail(`corrupt gzip snapshot: ${detail}`)
	}
	const text = utf8Text(raw)
	return text === undefined ? Result.fail("snapshot is not valid UTF-8") : Result.succeed(text)
}

/** Decodes on-disk snapshot bytes according to whether the folder stores `snapshot.json.gz` or plain `snapshot.json`. */
export const decodeSnapshotBytes = (
	bytes: Uint8Array,
	compressed: boolean
): Result.Result<string, string> => {
	if (compressed) {
		return decodeGzipBytes(bytes)
	}
	const text = utf8Text(bytes)
	return text === undefined ? Result.fail("snapshot is not valid UTF-8") : Result.succeed(text)
}

/** Decodes raw snapshot bytes from either `snapshot.json.gz` (gzip magic `1f 8b`) or plain `snapshot.json`. */
export const decodeSnapshotBytesAuto = (bytes: Uint8Array): Result.Result<string, string> =>
	decodeSnapshotBytes(bytes, isGzipSnapshotBytes(bytes))
