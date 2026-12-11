/**
 * The normalization boundaries grizzle proves a generated text's NFC by (grizzle-text nfc.ts boundaryBefore and
 * boundaryAfter, nfc.generated.ts), held to what they claim over the running Node's normalization, Unicode 17 as
 * PostgreSQL 19's is_normalized reads it:
 * - before: for a drawn code point c of boundaryBefore and a drawn text p in NFC, p joined to c normalizes to p joined
 *   to c, so the NFC of a text joined before c is the NFCs of the two joined;
 * - after: for a drawn code point c of boundaryAfter and a drawn text s in NFC, c joined to s normalizes to c joined to
 *   s;
 * - the committed runs are the generator's (scripts/gen/unicode/generate.ts nfcRunsOfRunningNode), so a Node of
 *   another Unicode fails it until the table is regenerated (`node scripts/gen/unicode/main.ts`).
 *
 * The texts are drawn where NFC turns: Latin letters and the combining marks after them, the Hangul jamo and
 * syllables, the Indic and Kirat Rai vowel signs that compose with a preceding letter, and every code point at random.
 * Oracle: the running Node's String.prototype.normalize.
 */

import {
	boundaryAfter,
	boundaryAfterRuns,
	boundaryBefore,
	boundaryBeforeRuns
} from "@bjornpagen/grizzle-text/nfc"
import { has } from "@bjornpagen/grizzle-text/regex/charset"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { array, codePoint, element, type Gen, map, weighted } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Function, Option, String as Str } from "effect"
import { nfcRunsOfRunningNode } from "#scripts/gen/unicode/generate.ts"

/** The generator's runs over the running Node, read once. */
const generated = Function.memoize((_: typeof boundaryBefore) => nfcRunsOfRunningNode())

/** A code point where NFC turns, or any. */
const scalar: Gen<string> = weighted([
	[2, codePoint(0x41, 0x7a)],
	[2, codePoint(0xc0, 0x17f)],
	[3, codePoint(0x300, 0x36f)],
	[2, codePoint(0x1100, 0x11ff)],
	[1, codePoint(0xac00, 0xd7a3)],
	[1, element(["क", "़", "େ", "ା", "െ", "ാ", "゙", "\u{16d63}", "\u{16d67}"])],
	[1, codePoint(0, 0xd7ff)],
	[1, codePoint(0xe000, 0x2ffff)]
])

/** A text of up to four such code points, in NFC. */
const nfcText: Gen<string> = map(array(scalar, { min: 0, max: 4 }), (cs) =>
	Str.normalize("NFC")(Arr.join(cs, ""))
)

/** A drawn code point that the sets hold, the text it joins, and which side it stands on. */
interface BoundaryCase {
	readonly point: number
	readonly text: string
}

const caseGen: Gen<BoundaryCase> = (source) => ({
	point: source.draw(map(scalar, (c) => Option.getOrElse(Str.codePointAt(0)(c), () => 0))),
	text: source.draw(nfcText)
})

type BoundaryFeature = "a boundary before" | "a boundary after" | "no boundary"

/**
 * A text in NFC joined before a code point of boundaryBefore, or after one of boundaryAfter, normalizes to the two
 * joined; and the committed runs are the running Node's.
 */
export const aTextJoinedAtANormalizationBoundaryStaysInNfcAndTheCommittedBoundariesAreTheRunningNodes =
	property.explore(caseGen, {
		needs: {},
		situations: ["a boundary before", "a boundary after", "no boundary"] satisfies ReadonlyArray<
			Reached<BoundaryFeature>
		>,
		check: (_, k: Case<BoundaryFeature>) => (c) =>
			Effect.sync(() => {
				const point = String.fromCodePoint(c.point)
				/** Every combining mark of U+0300-U+036F, each in NFC, and code points that compose with a letter before them. */
				const after = [
					...Arr.map(Arr.range(0x300, 0x36f), (m) => Str.normalize("NFC")(String.fromCodePoint(m))),
					"\u1161",
					"\u11a8",
					"\u3099",
					"\u0b3e",
					"\u{16d67}"
				]
				/** Texts in NFC a code point composes with or reorders after: letters, a jamo, a syllable, a vowel sign's base. */
				const before = [
					"a",
					"e",
					"<",
					"\u1100",
					"\uac00",
					"\u0b47",
					"\u0915",
					"\u{16d63}",
					"a\u0316"
				]
				if (has(boundaryBefore, c.point)) {
					for (const p of before) {
						assert.equal(
							Str.normalize("NFC")(`${p}${point}`),
							`${p}${point}`,
							`U+${c.point.toString(16)} after ${Formatter.format(p)}: a boundary before it`
						)
					}
					assert.equal(
						Str.normalize("NFC")(`${c.text}${point}`),
						`${c.text}${point}`,
						`U+${c.point.toString(16)} after ${Formatter.format(c.text)}: a boundary before it`
					)
					k.note("a boundary before")
				} else {
					k.note("no boundary")
				}
				if (has(boundaryAfter, c.point)) {
					for (const m of after) {
						assert.equal(
							Str.normalize("NFC")(`${point}${m}`),
							`${point}${m}`,
							`U+${c.point.toString(16)} before ${Formatter.format(m)}: a boundary after it`
						)
					}
					assert.equal(
						Str.normalize("NFC")(`${point}${c.text}`),
						`${point}${c.text}`,
						`U+${c.point.toString(16)} before ${Formatter.format(c.text)}: a boundary after it`
					)
					k.note("a boundary after")
				}
				const runs = generated(boundaryBefore)
				assert.equal(
					boundaryBeforeRuns,
					runs.before,
					"the committed runs before are the generator's"
				)
				assert.equal(boundaryAfterRuns, runs.after, "the committed runs after are the generator's")
			}),
		oracle: { kind: "specification", name: "the running Node's String.prototype.normalize" },
		kept: [],
		kills: [
			{
				file: "packages/text/src/nfc.ts",
				original: "export const boundaryAfter: CharSet = setOf(boundaryAfterRuns)",
				replacement: "export const boundaryAfter: CharSet = setOf(boundaryBeforeRuns)",
				why: "A letter is taken for a code point a text has a boundary after, though a combining mark after it composes with it."
			},
			{
				file: "scripts/gen/unicode/generate.ts",
				original: "\t\t\tisStarter(head) &&\n\t\t\t!seconds.has(head)\n",
				replacement: "\t\t\tisStarter(head)\n",
				why: "A Hangul vowel or a vowel sign that composes with the letter before it is taken for a boundary before it."
			}
		]
	})
