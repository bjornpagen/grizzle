import { enUsKey } from "@bjornpagen/grizzle-text/collation/en-us"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { isWellFormedText } from "@bjornpagen/grizzle-text/decode"
import { nominal } from "#compiler/core/brand.ts"
import { sameBytes } from "#compiler/core/digest.ts"
import type { ValueFault } from "#compiler/core/errors.ts"

declare const enUsKeyBrand: unique symbol

/**
 * A text's sort key under Aurora's en_US.UTF-8, as the host holds it: its bytes, a Uint8Array over a buffer of its own,
 * the enUsAl2Key carrier's host type (ir/scalar.ts EnUsKeyType). Two keys compare, byte by byte and a prefix first, as
 * Aurora's PostgreSQL (glibc 2.26-59.amzn2's en_US.UTF-8, then the texts' bytes on a tie) compared their texts. It is
 * minted by the key of a text (`EnUsAl2Key.ofText`), as Text.enUsAl2Key computes it in PostgreSQL, and by a read of a
 * key column. A key is an array, so `===` compares which array holds it: two keys are compared by `EnUsAl2Key.compare`
 * and `EnUsAl2Key.equals` alone.
 */
export type EnUsAl2Key = Uint8Array<ArrayBuffer> & { readonly [enUsKeyBrand]: true }

const mintKey = nominal<Uint8Array<ArrayBuffer>, EnUsAl2Key>()

/**
 * The key of a text, as Text.enUsAl2Key computes it in PostgreSQL (@bjornpagen/grizzle-text/collation/en-us enUsKey);
 * or textSurrogate for a text with an unpaired surrogate, which no PostgreSQL text holds.
 */
const ofText = (text: string): Result.Result<EnUsAl2Key, ValueFault> =>
	isWellFormedText(text) ? Result.ok(mintKey(Uint8Array.from(enUsKey(text)))) : Result.err("textSurrogate")

/** The order of two keys, which is their texts' under Aurora's en_US.UTF-8: -1 below, 0 one, 1 above. */
const compare = (a: EnUsAl2Key, b: EnUsAl2Key): -1 | 0 | 1 => {
	const n = Math.min(a.length, b.length)
	for (let k = 0; k < n; k += 1) {
		const x = a[k] ?? 0
		const y = b[k] ?? 0
		if (x !== y) {
			return x < y ? -1 : 1
		}
	}
	return a.length === b.length ? 0 : a.length < b.length ? -1 : 1
}

/** Whether two keys are one: the same bytes, which only one text's key holds. */
const equals = (a: EnUsAl2Key, b: EnUsAl2Key): boolean => sameBytes(a, b)

/** The sort key operations, beside the EnUsAl2Key type of the same name: a text's key, and two keys' order and equality. */
export const EnUsAl2Key = Object.freeze({ ofText, compare, equals })
