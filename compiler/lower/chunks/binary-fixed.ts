/** A fixed-width binary value: `bytes` bytes, written big-endian by `write`. */
export const binaryFixed = (bytes: number, write: (view: DataView) => void): Uint8Array => {
	const out = new Uint8Array(bytes)
	write(new DataView(out.buffer))
	return out
}
