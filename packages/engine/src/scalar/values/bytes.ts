import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { sameBytes } from "#compiler/core/digest.ts"
import type { ValueFault } from "#compiler/core/errors.ts"
import { sha256Hex } from "#compiler/core/sha256.ts"
import { byteaMaxLength } from "#compiler/scalar/values/fault.ts"

/**
 * A bytes host value: a Uint8Array over an ArrayBuffer of its own, PostgreSQL's bytea written and read back whole. Every
 * value grizzle hands back is a fresh array over its own buffer, never a view into memory another value shares, so a
 * caller may keep, transfer or change it freely.
 */
export type Bytes = Uint8Array<ArrayBuffer>

/**
 * A bytes value's identity: the SHA-256 digest of its bytes (core/sha256.ts sha256Hex), 64 lowercase hex digits, as
 * PostgreSQL's `encode(sha256(value), 'hex')` spells it. It is all a write statement returns of a bytes column
 * (write/insert/statement.ts returnedColumn), and an admitted value carries its own (`AdmittedBytes`).
 */
export class BytesDigest {
	readonly digest: string
	constructor(digest: string) {
		this.digest = digest
	}
}

/**
 * An admitted bytes value: the caller's array itself, never copied, and the digest of its bytes worked out once at
 * admission, so a fact's identity reads it without reading the bytes again (scalar/values/identity.ts canonicalText);
 * within one write, one digest is one value (`DigestBook`). The one copy grizzle makes of it is its place in its
 * column's binary array (codec/binary.ts bytesSend), which checks the copy against the digest, so a value its caller
 * changed after admission is refused rather than sent. A delivered bytes value read for the host is one too, its digest
 * worked out as it is read (codec/read.ts scalarReader).
 */
export class AdmittedBytes extends BytesDigest {
	readonly bytes: Uint8Array
	constructor(bytes: Uint8Array) {
		super(sha256Hex(bytes))
		this.bytes = bytes
	}
}

/**
 * The encode-time boundary of a bytes value, which reads its length and nothing else: a value that is no Uint8Array, or
 * one over a detached buffer, which reads as no bytes at all, is byteaType; one longer than
 * byteaMaxLength, which no bytea holds, is byteaLength. A value it passes is the caller's array itself, whose bytes
 * are read only once its input is known to fit its statement (write/normalize/normalize.ts), for its digest
 * (`AdmittedBytes`).
 */
export const checkBytes = (value: unknown): Result.Result<Uint8Array, ValueFault> => {
	if (!(value instanceof Uint8Array)) {
		return Result.err("byteaType")
	}
	const buffer: ArrayBufferLike = value.buffer
	if (buffer instanceof ArrayBuffer && buffer.detached) {
		return Result.err("byteaType")
	}
	if (value.length > byteaMaxLength) {
		return Result.err("byteaLength")
	}
	return Result.ok(value)
}

/**
 * A bytes value checked (`checkBytes`) and admitted with its digest; one admitted already is itself, as every carrier's
 * admission takes its own host value as it is, which a nested write's facts meet twice (write/family/nesting.ts).
 */
export const admitBytes = (value: unknown): Result.Result<AdmittedBytes, ValueFault> => {
	if (value instanceof AdmittedBytes) {
		return Result.ok(value)
	}
	const checked = checkBytes(value)
	return checked.ok ? Result.ok(new AdmittedBytes(checked.value)) : checked
}

/** Whether a value is an admitted bytes value (`AdmittedBytes`). */
export const isAdmittedBytes = (value: unknown): value is AdmittedBytes =>
	value instanceof AdmittedBytes

/**
 * The digest of a value a write statement returned for a bytes column (codec/row.ts tupleConverter), or of an admitted
 * one: a value of no digest there is the compiler's defect, since only a bytes column's reader yields one.
 */
export const digestOf = (value: unknown): string => {
	if (!(value instanceof BytesDigest)) {
		defect("a bytea column's value, its digest")
	}
	return value.digest
}

/**
 * The bytes values one write admits, each the one value of its digest there: a value whose digest another value of
 * different bytes already holds is a SHA-256 collision, which its admission refuses (byteaCollision) before any fact is
 * taken as another. So within one write two facts of one identity are one fact, and every site that takes them as one
 * (codec/recordset.ts, write/normalize/normalize.ts, write/family/nesting.ts) compares no bytes. One book is made for
 * each write's normalization (write/normalize/normalize.ts normalizeChangeSet) and dropped with it.
 */
export class DigestBook {
	readonly #held = new Map<string, Uint8Array>()

	/** Whether `value` is the one value of its digest the book holds, which it holds from now on when it held none. */
	holds(value: AdmittedBytes): boolean {
		return this.#holds(value.digest, value.bytes)
	}

	/** Whether `bytes` are the one value of `digest` the book holds, which it holds from now on when it held none. */
	#holds(digest: string, bytes: Uint8Array): boolean {
		const held = this.#held.get(digest)
		if (held === undefined) {
			this.#held.set(digest, bytes)
			return true
		}
		return held === bytes || sameBytes(held, bytes)
	}

	/**
	 * Whether every value `other` holds is the one value of its digest this book holds, each held from now on where it
	 * held none (`holds`): the books of calls admitted apart, joined into the book of the one call they make.
	 */
	absorbs(other: DigestBook): boolean {
		for (const [digest, bytes] of other.#held) {
			if (!this.#holds(digest, bytes)) {
				return false
			}
		}
		return true
	}
}

/**
 * bytea's B-tree order (byteacmp): the first byte that differs decides, unsigned, and a value before every longer value
 * it begins. Only the host reads it, since a bytes value has no ordering capability.
 */
export const compareBytes = (a: Uint8Array, b: Uint8Array): -1 | 0 | 1 => {
	for (const [i, byte] of a.entries()) {
		const other = b[i]
		if (other === undefined) {
			return 1
		}
		if (byte !== other) {
			return byte < other ? -1 : 1
		}
	}
	return a.length < b.length ? -1 : 0
}
