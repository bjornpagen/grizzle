/**
 * A SHA-256 digest as the host holds it, the host value of grizzle's `sha256` type: its 32 bytes, branded, so a digest
 * is never written where other bytes belong and other bytes never where a digest does. It is minted by the digest of a
 * message (`Sha256.ofBytes`, `Sha256.ofText`, as PostgreSQL's `sha256(bytea)` and Crypto.sha256 compute it), by its hex
 * (`Sha256.fromHex`), and by 32 bytes read as a digest (`Sha256.fromBytes`, the decoder's door). Every value minted is
 * a fresh array of its own.
 *
 * A digest is an array, so `===`, a Set's member and a Map's key compare which array holds it, never its bytes: two
 * reads of one digest are two arrays. Two digests are compared by `Sha256.equals`, and a digest keys a Map or a Set by
 * its hex (`Sha256.toHex`).
 */

import type { WellFormedText } from "#text/decode.ts"
import { sha256 } from "#text/sha256.ts"
import { utf8 } from "#text/utf8.ts"

declare const sha256Brand: unique symbol

export type Sha256 = Uint8Array<ArrayBuffer> & { readonly [sha256Brand]: true }

/** The bytes of a digest. */
const digestBytes = 32

/** Why a text or bytes are no digest: a text that is no digest's hex, or bytes of another length than a digest's. */
export type Sha256Fault = "notDigestHex" | "notDigestLength"

/** A text or bytes read as a digest: the digest, or why they are none. */
export type Sha256Read =
	| { readonly tag: "Read"; readonly value: Sha256 }
	| { readonly tag: "Refused"; readonly fault: Sha256Fault }

const hasDigestLength = (bytes: Uint8Array<ArrayBuffer>): bytes is Sha256 =>
	bytes.length === digestBytes

/** Only a complete 32-byte result can cross the digest boundary. */
class InvalidDigestOutput extends RangeError {}

const minted = (bytes: Uint8Array<ArrayBuffer>): Sha256 => {
	if (!hasDigestLength(bytes)) {
		throw new InvalidDigestOutput("Incomplete SHA-256 digest")
	}
	return bytes
}

const refused = (fault: Sha256Fault): Sha256Read => ({ tag: "Refused", fault })

const isLowerHex = (c: number): boolean => (c >= 0x30 && c <= 0x39) || (c >= 0x61 && c <= 0x66)

/** The digest of `bytes`: their SHA-256, as PostgreSQL's `sha256(bytes)` computes it. */
const ofBytes = (bytes: Uint8Array): Sha256 => minted(sha256(bytes))

/**
 * The digest of a text: the SHA-256 of its UTF-8, as Crypto.sha256 of a text computes it in PostgreSQL. A text with an
 * unpaired surrogate, which no PostgreSQL text holds, is no WellFormedText, so its digest is unwritable.
 */
const ofText = (text: WellFormedText): Sha256 => minted(sha256(utf8(text)))

/** A digest's hex: two lowercase hex digits a byte, 64 in all, as PostgreSQL's `encode(<digest>, 'hex')` spells it. */
const toHex = (digest: Sha256): string => digest.toHex()

/**
 * The digest a hex spells, the inverse of toHex: exactly a lowercase hex digit pair for each of a digest's bytes, so
 * each digest has one hex and each hex one digest; any other text (an uppercase digit, another length) is refused.
 */
const fromHex = (text: string): Sha256Read => {
	if (text.length !== 2 * digestBytes) {
		return refused("notDigestHex")
	}
	for (let at = 0; at < text.length; at++) {
		if (!isLowerHex(text.charCodeAt(at))) {
			return refused("notDigestHex")
		}
	}
	return { tag: "Read", value: minted(Uint8Array.fromHex(text)) }
}

/** 32 bytes read as a digest (a `sha256` column's value), copied into an array of their own; other bytes are refused. */
const fromBytes = (bytes: Uint8Array): Sha256Read =>
	bytes.length === digestBytes
		? { tag: "Read", value: minted(Uint8Array.from(bytes)) }
		: refused("notDigestLength")

/** Whether two digests are one: the same bytes. The one comparison of two digests, never `===`. */
const equals = (a: Sha256, b: Sha256): boolean => {
	for (let at = 0; at < digestBytes; at++) {
		if (a[at] !== b[at]) {
			return false
		}
	}
	return true
}

/** The digest operations, beside the Sha256 type of the same name. */
export const Sha256 = Object.freeze({ ofBytes, ofText, toHex, fromHex, fromBytes, equals })
