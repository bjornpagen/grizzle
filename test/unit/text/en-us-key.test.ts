/**
 * Aurora's en_US.UTF-8 order as bytes (packages/text/src/collation/en-us.ts enUsKey), held to Aurora's own answers.
 *
 * - Property: over every pair of the kept sample (en-us-key.fixtures.ts), the keys compare (bytewise, a prefix first) as
 *   Aurora's PostgreSQL compared the texts under its database collation. Oracle: Aurora itself, its signs read on a
 *   read-only clone of the upstream database.
 *
 * Features: pairs Aurora orders apart from their bytes and as them; a pair of one text; an empty text; a text holding a
 * contraction; a text holding a letter of a forward script (Cyrillic, Han) right after a character of a backward one
 * (Latin, the common punctuation and digits), which Aurora's strcoll reads twice at the second pass.
 */

import { enUsKey } from "@bjornpagen/grizzle-text/collation/en-us"
import { enUsContractions } from "@bjornpagen/grizzle-text/collation/en-us.generated"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { type AuroraPair, auroraPairs } from "#test/unit/text/en-us-key.fixtures.ts"

type KeySituation =
	| "Aurora orders the pair apart from their bytes"
	| "Aurora orders the pair as their bytes"
	| "a pair of one text"
	| "an empty text"
	| "a text holding a contraction"
	| "a forward letter right after a backward character"

/** The sign of a below b, bytewise, a prefix first: 1 below, -1 above, 0 equal. */
const signOf = (a: Uint8Array, b: Uint8Array): -1 | 0 | 1 => {
	const n = Math.min(a.length, b.length)
	for (let k = 0; k < n; k += 1) {
		const x = a[k] ?? 0
		const y = b[k] ?? 0
		if (x !== y) {
			return x < y ? 1 : -1
		}
	}
	return a.length === b.length ? 0 : a.length < b.length ? 1 : -1
}

const encoder = new TextEncoder()

/** A letter of a forward script right after a Latin or common character. */
const forwardAfterBackward =
	/[\p{Script=Latin}\p{Script=Common}][\p{Script=Cyrillic}\p{Script=Han}]/u

const notesOf = ([a, b, sign]: AuroraPair): ReadonlyArray<KeySituation> => [
	signOf(encoder.encode(a), encoder.encode(b)) === sign
		? "Aurora orders the pair as their bytes"
		: "Aurora orders the pair apart from their bytes",
	...(a === b ? ["a pair of one text" as const] : []),
	...(a === "" || b === "" ? ["an empty text" as const] : []),
	...(enUsContractions.some(([c]) => a.includes(c) || b.includes(c))
		? ["a text holding a contraction" as const]
		: []),
	...(forwardAfterBackward.test(a) || forwardAfterBackward.test(b)
		? ["a forward letter right after a backward character" as const]
		: [])
]

/** The keys of every kept pair compare as Aurora compared the texts. */
export const theKeysOfEveryKeptPairCompareAsAuroraComparedTheTexts = property.exhaust(
	finite(element(auroraPairs)),
	{
		needs: {},
		situations: [
			"Aurora orders the pair apart from their bytes",
			"Aurora orders the pair as their bytes",
			"a pair of one text",
			"an empty text",
			"a text holding a contraction",
			"a forward letter right after a backward character"
		] satisfies ReadonlyArray<Reached<KeySituation>>,
		check: (_, c: Case<KeySituation>) => (pair: AuroraPair) =>
			Effect.sync(() => {
				for (const note of notesOf(pair)) {
					c.note(note)
				}
				const [a, b, sign] = pair
				assert.equal(
					signOf(enUsKey(a), enUsKey(b)),
					sign,
					`${JSON.stringify(a)} against ${JSON.stringify(b)}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "Aurora's own signs of a < b under its en_US.UTF-8 database collation, read on a clone of the upstream database"
		},
		box: "every pair of the kept sample of Aurora's answers",
		show: ([a, b]) => `${JSON.stringify(a)} against ${JSON.stringify(b)}`,
		kept: [],
		kills: [
			{
				file: "packages/text/src/collation/en-us.ts",
				original:
					"const twice = p >= 1 && !backward(it.rule, p) && i > 0 && backward(items[i - 1]?.rule ?? 0, p)",
				replacement: "const twice = false",
				why: "Aurora's strcoll reads a forward item right after a backward one twice at a pass from the second on (Amazon's patch 0137); a key that reads it once orders such pairs as upstream glibc would, not as Aurora."
			},
			{
				file: "packages/text/src/collation/en-us.ts",
				original: "\t\t\tfor (let k = end - 1; k >= i; k -= 1) {",
				replacement: "\t\t\tfor (let k = i; k < end; k += 1) {",
				why: "A backward rule's run is compared last item first (Latin's accents at the second pass); a key that keeps it in order misorders texts differing in two accents."
			},
			{
				file: "packages/text/src/collation/en-us.ts",
				original: "\t\t\t\t\t\tout.push(...varint(v), ...w, 1)",
				replacement: "\t\t\t\t\t\tout.push(...w, 1)",
				why: "Pass 3 compares each punctuation item's position (how many items it follows) before its weight; a key without the position orders 'a-b' and 'ab-' alike."
			},
			{
				file: "packages/text/src/collation/en-us.ts",
				original: "\tconst bytes = encoder.encode(text)\n",
				replacement: "\tconst bytes = new Uint8Array(0)\n",
				why: "PostgreSQL breaks a strcoll tie by the texts' bytes; a key without them holds texts strcoll ties equal."
			}
		]
	}
)
