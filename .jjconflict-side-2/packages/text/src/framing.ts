/**
 * The one framing of a list of byte fields for a digest: each field its byte length as 8 bytes, big-endian, then its
 * bytes. The length before each field makes it injective: no two lists of fields frame to the same bytes, so a digest
 * of a framing names its fields, in order, and nothing else. It imports nothing and runs wherever JavaScript does.
 */

/**
 * The bytes a field's length is written in: a 64-bit unsigned word, which holds every length a Uint8Array has.
 *
 * @formatConstant a field's length as a 64-bit big-endian word
 */
const lengthBytes = 8

/** `fields` framed: each its byte length, 8 bytes big-endian, then its bytes, in one fresh array. */
export const framed = (fields: ReadonlyArray<Uint8Array>): Uint8Array<ArrayBuffer> => {
	const bytes = new Uint8Array(fields.reduce((n, field) => n + lengthBytes + field.length, 0))
	const view = new DataView(bytes.buffer)
	let at = 0
	for (const field of fields) {
		view.setBigUint64(at, BigInt(field.length))
		bytes.set(field, at + lengthBytes)
		at += lengthBytes + field.length
	}
	return bytes
}
