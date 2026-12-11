/**
 * SHA-256 (FIPS 180-4) and HMAC-SHA-256 (RFC 2104) in ECMAScript alone: synchronous, with no platform builtin, so a
 * package that loads no `node:crypto` and cannot await WebCrypto, a browser's or an effect-free grader's, digests bytes
 * as PostgreSQL's `sha256(bytea)` and node:crypto do. A message is read a block at a time where it lies, never copied
 * whole: only its last block or two, which the padding ends, are written into a buffer of their own.
 *
 * @see {@link https://csrc.nist.gov/pubs/fips/180-4/upd1/final | FIPS 180-4, Secure Hash Standard}
 * @see {@link https://www.rfc-editor.org/rfc/rfc2104 | RFC 2104, HMAC}
 */

/**
 * The first 32 bits of the fractional parts of the cube roots of the first 64 primes (FIPS 180-4 §4.2.2), as signed
 * 32-bit words.
 *
 * @formatConstant FIPS 180-4 §4.2.2: SHA-256's 64 round constants
 */
const roundConstants = Int32Array.of(
	0x428a2f98,
	0x71374491,
	0xb5c0fbcf,
	0xe9b5dba5,
	0x3956c25b,
	0x59f111f1,
	0x923f82a4,
	0xab1c5ed5,
	0xd807aa98,
	0x12835b01,
	0x243185be,
	0x550c7dc3,
	0x72be5d74,
	0x80deb1fe,
	0x9bdc06a7,
	0xc19bf174,
	0xe49b69c1,
	0xefbe4786,
	0x0fc19dc6,
	0x240ca1cc,
	0x2de92c6f,
	0x4a7484aa,
	0x5cb0a9dc,
	0x76f988da,
	0x983e5152,
	0xa831c66d,
	0xb00327c8,
	0xbf597fc7,
	0xc6e00bf3,
	0xd5a79147,
	0x06ca6351,
	0x14292967,
	0x27b70a85,
	0x2e1b2138,
	0x4d2c6dfc,
	0x53380d13,
	0x650a7354,
	0x766a0abb,
	0x81c2c92e,
	0x92722c85,
	0xa2bfe8a1,
	0xa81a664b,
	0xc24b8b70,
	0xc76c51a3,
	0xd192e819,
	0xd6990624,
	0xf40e3585,
	0x106aa070,
	0x19a4c116,
	0x1e376c08,
	0x2748774c,
	0x34b0bcb5,
	0x391c0cb3,
	0x4ed8aa4a,
	0x5b9cca4f,
	0x682e6ff3,
	0x748f82ee,
	0x78a5636f,
	0x84c87814,
	0x8cc70208,
	0x90befffa,
	0xa4506ceb,
	0xbef9a3f7,
	0xc67178f2
)

/**
 * The first 32 bits of the fractional parts of the square roots of the first 8 primes (FIPS 180-4 §5.3.3): the hash's
 * words before its first block.
 *
 * @formatConstant FIPS 180-4 §5.3.3: SHA-256's initial hash value
 */
const initialHash = Int32Array.of(
	0x6a09e667,
	0xbb67ae85,
	0x3c6ef372,
	0xa54ff53a,
	0x510e527f,
	0x9b05688c,
	0x1f83d9ab,
	0x5be0cd19
)

/**
 * SHA-256's block, and the bytes its padding ends a message with: the 0x80 byte, then the message's length in bits as
 * a 64-bit big-endian word.
 *
 * @formatConstant FIPS 180-4 §5.1.1 and §5.2.1: a 512-bit block, a 64-bit length
 */
const block = { bytes: 64, end: 9 } as const

/** The bytes of a SHA-256 digest: its eight 32-bit words. */
const digestBytes = 32

/** `x` rotated right by `n` bits, as a 32-bit word (FIPS 180-4 §3.2, ROTR). */
const rotr = (x: number, n: number): number => (x >>> n) | (x << (32 - n))

/**
 * The block of `view` at `at` compressed into `hash` (FIPS 180-4 §6.2.2): its message schedule written into `schedule`,
 * then the 64 rounds over the working variables, held in locals, so a block allocates nothing.
 */
const compress = (hash: Int32Array, schedule: Int32Array, view: DataView, at: number): void => {
	for (let t = 0; t < 16; t++) {
		schedule[t] = view.getInt32(at + 4 * t)
	}
	for (let t = 16; t < 64; t++) {
		const w15 = schedule[t - 15] ?? 0
		const w2 = schedule[t - 2] ?? 0
		const s0 = rotr(w15, 7) ^ rotr(w15, 18) ^ (w15 >>> 3)
		const s1 = rotr(w2, 17) ^ rotr(w2, 19) ^ (w2 >>> 10)
		schedule[t] = (schedule[t - 16] ?? 0) + s0 + (schedule[t - 7] ?? 0) + s1
	}
	let a = hash[0] ?? 0
	let b = hash[1] ?? 0
	let c = hash[2] ?? 0
	let d = hash[3] ?? 0
	let e = hash[4] ?? 0
	let f = hash[5] ?? 0
	let g = hash[6] ?? 0
	let h = hash[7] ?? 0
	for (let t = 0; t < 64; t++) {
		const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)
		const choice = (e & f) ^ (~e & g)
		const first = (h + s1 + choice + (roundConstants[t] ?? 0) + (schedule[t] ?? 0)) | 0
		const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)
		const majority = (a & b) ^ (a & c) ^ (b & c)
		h = g
		g = f
		f = e
		e = (d + first) | 0
		d = c
		c = b
		b = a
		a = (first + s0 + majority) | 0
	}
	hash[0] = (hash[0] ?? 0) + a
	hash[1] = (hash[1] ?? 0) + b
	hash[2] = (hash[2] ?? 0) + c
	hash[3] = (hash[3] ?? 0) + d
	hash[4] = (hash[4] ?? 0) + e
	hash[5] = (hash[5] ?? 0) + f
	hash[6] = (hash[6] ?? 0) + g
	hash[7] = (hash[7] ?? 0) + h
}

/**
 * The SHA-256 digest of `first`, whole blocks (HMAC's one, a plain digest's none), then `message`, never joined: each whole block of the
 * message compressed where it lies, and its rest padded in a buffer of one block or two, the length in bits of every
 * byte hashed written as two 32-bit words, exact for every length a Uint8Array has.
 */
const digestOf = (
	first: ReadonlyArray<Uint8Array>,
	message: Uint8Array
): Uint8Array<ArrayBuffer> => {
	const hash = Int32Array.from(initialHash)
	const schedule = new Int32Array(64)
	for (const whole of first) {
		compress(hash, schedule, new DataView(whole.buffer, whole.byteOffset, whole.byteLength), 0)
	}
	const view = new DataView(message.buffer, message.byteOffset, message.byteLength)
	const rest = message.length % block.bytes
	const whole = message.length - rest
	for (let at = 0; at < whole; at += block.bytes) {
		compress(hash, schedule, view, at)
	}
	const tail = new Uint8Array(rest + block.end > block.bytes ? 2 * block.bytes : block.bytes)
	tail.set(message.subarray(whole))
	tail[rest] = 0x80
	const tailView = new DataView(tail.buffer)
	const hashed = message.length + first.length * block.bytes
	const highWordBytes = 2 ** 29
	tailView.setUint32(tail.length - 8, Math.floor(hashed / highWordBytes))
	tailView.setUint32(tail.length - 4, (hashed % highWordBytes) * 8)
	for (let at = 0; at < tail.length; at += block.bytes) {
		compress(hash, schedule, tailView, at)
	}
	const digest = new Uint8Array(digestBytes)
	const out = new DataView(digest.buffer)
	for (let word = 0; word < 8; word++) {
		out.setInt32(4 * word, hash[word] ?? 0)
	}
	return digest
}

/** The SHA-256 digest of `message`: its 32 bytes, in a fresh array, as PostgreSQL's `sha256(bytea)` computes them. */
export const sha256 = (message: Uint8Array): Uint8Array<ArrayBuffer> => digestOf([], message)

/**
 * HMAC-SHA-256 of `message` under `key` (RFC 2104): `H((K ⊕ opad) ‖ H((K ⊕ ipad) ‖ message))`, a key longer than a block
 * hashed first, a shorter one padded with zeros, the message read where it lies.
 */
export const hmacSha256 = (key: Uint8Array, message: Uint8Array): Uint8Array<ArrayBuffer> => {
	const padded = new Uint8Array(block.bytes)
	padded.set(key.length > block.bytes ? sha256(key) : key)
	const inner = padded.map((byte) => byte ^ 0x36)
	const outer = padded.map((byte) => byte ^ 0x5c)
	return digestOf([outer], digestOf([inner], message))
}
