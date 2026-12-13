/** What workload.test.ts reads: its space of patterns, and its situations. */

import { array, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"

export type PatternSituation =
	| "an escaped code point"
	| "a negated class"
	| "alternatives"
	| "a shorthand class"

/** A lowercase letter's code point, a draw's plain literal. */
const letter: Gen<number> = int(0x61, 0x7a)

/** A literal: a letter, or a code point written `\u{...}` (past ASCII, on either side of the surrogates). */
const literalGen: Gen<string> = weighted([
	[3, (source) => String.fromCodePoint(source.draw(letter))],
	[
		1,
		(source) =>
			`\\u{${source
				.draw(
					weighted([
						[1, int(0x80, 0xd7ff)],
						[1, int(0xe000, 0x10ffff)]
					])
				)
				.toString(16)}}`
	]
])

/** A class: a range of letters, negated or not, or a shorthand class (`\d`, `\w`). */
const classGen: Gen<string> = weighted([
	[
		2,
		(source) => {
			const low = source.draw(letter)
			const high = low + source.draw(int(0, 0x7a - low))
			const negated = source.draw(int(0, 1)) === 1 ? "^" : ""
			return `[${negated}${String.fromCodePoint(low)}-${String.fromCodePoint(high)}]`
		}
	],
	[1, (source) => (source.draw(int(0, 1)) === 1 ? "\\d" : "\\w")]
])

/** A quantifier: none, `?`, `*`, `+`, `{n}` or `{n,m}`. */
const quantifierGen: Gen<string> = weighted([
	[3, () => ""],
	[1, () => "?"],
	[1, () => "*"],
	[1, () => "+"],
	[1, (source) => `{${String(source.draw(int(0, 3)))}}`],
	[
		1,
		(source) => {
			const low = source.draw(int(0, 3))
			return `{${String(low)},${String(low + source.draw(int(0, 3)))}}`
		}
	]
])

/** An atom with its quantifier: a literal, a class, or a group of alternatives of literals. */
const atomGen: Gen<string> = (source) => {
	const atom = source.draw(
		weighted([
			[3, literalGen],
			[2, classGen],
			[
				1,
				(inner) =>
					`(?:${Arr.join(
						Arr.map(
							inner.draw(array(array(literalGen, { min: 1, max: 3 }), { min: 2, max: 3 })),
							(arm) => Arr.join(arm, "")
						),
						"|"
					)})`
			]
		])
	)
	return `${atom}${source.draw(quantifierGen)}`
}

/** An anchored pattern of up to six atoms, the shape every JSON Schema pattern grizzle states has. */
export const patternGen: Gen<string> = (source) =>
	`^${Arr.join(source.draw(array(atomGen, { min: 1, max: 6 })), "")}$`
