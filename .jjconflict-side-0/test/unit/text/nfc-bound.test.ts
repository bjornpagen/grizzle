/**
 * The host refuses a text longer than PostgreSQL 19 checks for NFC (core/errors.ts nfcTextMaxBytes) before any SQL.
 *
 * - Witness: validateText admits a text of exactly nfcTextMaxBytes UTF-8 bytes, ASCII or past ASCII, and refuses one
 *   byte more as textBytes. Oracle: specification, the bound derived from PostgreSQL 19.0's unicode_normalize.
 * - The bound itself: 178,956,971, derived from regexTextMaxBytes, PostgreSQL's largest decomposition one allocation
 *   holds, and the decompositions of its Unicode tables (U+01D5 into three code points, U+0308 into one).
 */

import { assert } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, String as Str } from "effect"
import { nfcTextMaxBytes } from "#compiler/core/errors.ts"
import { validateText } from "#compiler/core/text.ts"
import { boundTexts } from "#test/unit/text/nfc-bound.dictionary.ts"

type BoundText = (typeof boundTexts)[number]

/** A text of `bytes` UTF-8 bytes: ASCII, or one ASCII letter then U+00E9s, two bytes each, `bytes` being odd. */
const textOf = (kind: BoundText, bytes: number): string =>
	Str.includes("past ASCII")(kind)
		? Str.repeat(bytes % 2 === 1 ? 1 : 2)("a") + Str.repeat(Math.floor((bytes - 1) / 2))("é")
		: Str.repeat(bytes)("a")

/** The host admits a text of nfcTextMaxBytes bytes and refuses one byte more as textBytes. */
export const theHostAdmitsATextAtTheNfcBoundAndRefusesOneBytePastItAsTextBytes = property.exhaust(
	finite(word(boundTexts)),
	{
		box: "ASCII and a text past ASCII, at nfcTextMaxBytes and one byte past",
		needs: {},
		situations: boundTexts satisfies ReadonlyArray<Reached<BoundText>>,
		check: (_, c: Case<BoundText>) => (kind: BoundText) =>
			Effect.sync(() => {
				assert.equal(
					nfcTextMaxBytes,
					178_956_971,
					"the bound PostgreSQL 19.0's unicode_normalize sets"
				)
				const past = Str.includes("one byte past")(kind)
				const answer = validateText(textOf(kind, nfcTextMaxBytes + (past ? 1 : 0)))
				assert.deepEqual(
					answer.ok ? "admitted" : answer.error,
					past ? "textBytes" : "admitted",
					`a text ${kind} is ${past ? "refused as textBytes" : "admitted"}`
				)
				c.note(kind)
			}),
		oracle: {
			kind: "specification",
			name: "nfcTextMaxBytes, derived from PostgreSQL 19.0's unicode_normalize allocation and its Unicode tables"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/text.ts",
				original: "utf8Length(value) > nfcTextMaxBytes",
				replacement: "utf8Length(value) > nfcTextMaxBytes + 1",
				why: "A text one byte past the bound is admitted, so PostgreSQL's NFC check may fail it mid-write."
			}
		]
	}
)
