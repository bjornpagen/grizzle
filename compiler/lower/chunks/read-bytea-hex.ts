/** A bytea's text in hex output (`\x`, then two hex digits a byte; bytea_output = hex) as its bytes. */
export const readByteaHex = (cell: string): Uint8Array => {
	if (!/^\\x(?:[0-9a-f]{2})*$/.test(cell)) {
		throw new RangeError("bytea is in hex output, \\x and its digits")
	}
	return Uint8Array.fromHex(cell.slice(2))
}
