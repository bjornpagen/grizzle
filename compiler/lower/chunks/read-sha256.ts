import { readByteaHex } from "./read-bytea-hex.ts"

/** A SHA-256 digest's bytea text: exactly 32 bytes. */
export const readSha256 = (cell: string): Uint8Array => {
	const bytes = readByteaHex(cell)
	if (bytes.length !== 32) {
		throw new RangeError(`a SHA-256 digest is 32 bytes, not ${bytes.length}`)
	}
	return bytes
}
