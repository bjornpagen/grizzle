/** A whole PGCOPY binary stream of its tuples (copyTuple's): the signature, flags and extension length, the tuples, the trailer. */
export const copyStream = (tuples: ReadonlyArray<Uint8Array>): ReadonlyArray<Uint8Array> => [
	Uint8Array.of(
		0x50,
		0x47,
		0x43,
		0x4f,
		0x50,
		0x59,
		0x0a,
		0xff,
		0x0d,
		0x0a,
		0x00,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0
	),
	...tuples,
	Uint8Array.of(0xff, 0xff)
]
