/** One PGCOPY binary tuple of its fields (none NULL): a field count, then each field's length and bytes. */
export const copyTuple = (fields: ReadonlyArray<Uint8Array>): Uint8Array => {
	const out = new Uint8Array(fields.reduce((n, f) => n + 4 + f.byteLength, 2))
	const view = new DataView(out.buffer)
	view.setInt16(0, fields.length)
	let at = 2
	for (const f of fields) {
		view.setInt32(at, f.byteLength)
		out.set(f, at + 4)
		at += 4 + f.byteLength
	}
	return out
}
