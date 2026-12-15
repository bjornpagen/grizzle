/**
 * The names the codemod derives for the laws v1 left unnamed (an inclusion's, a key's, a series' membership), each one
 * PostgreSQL holds whole: its longest name is NAMEDATALEN - 1 = 63 bytes, and a longer one it cuts. A name is read off
 * the source, `From_a_b_in_To_c_d`; where it does not fit, the target's attributes are dropped (`From_a_b_in_To`), then
 * the source's too (`From_in_To`), then every word of its relations is abbreviated to the most letters that fit.
 * Never a hash, never a cut: a name that cannot fit is the caller's gap. One derivation, which rewrite.ts emits by and
 * the hand ports' renames (tools fit-law-names) are computed by.
 */

import { regex } from "arkregex"

/** PostgreSQL's longest name in bytes, NAMEDATALEN - 1 (src/include/pg_config_manual.h NAMEDATALEN 64). */
export const NAME_BYTES = 63

/** A run of non-word characters, one underscore in a name. */
export const NON_WORD_RUN = regex("[^\\w]+", "gu")

/** Underscores at a name's edges, none in a name. */
export const EDGE_UNDERSCORES = regex("^_+|_+$", "gu")

/** A word of a relation's name in CamelCase: an upper-case run with its lower-case tail, or a digit run. */
const NAME_WORD = regex("[A-Z]+[a-z]*|[a-z]+|[0-9]+", "gu")

/** A name as a law's name spells it: each run of non-word characters one underscore, none at the edges. */
export const wordOf = (text: string): string =>
	text.replaceAll(NON_WORD_RUN, "_").replaceAll(EDGE_UNDERSCORES, "")

/** A name's words (`AdaptivePoolItem`: Adaptive, Pool, Item). */
const wordsOf = (name: string): ReadonlyArray<string> => [...name.matchAll(NAME_WORD)].map((m) => m[0])

/** `name` with each of its words cut to its first `letters` letters (`AdaptivePoolItem`, 3: `AdaPooIte`). */
const abbreviatedTo = (name: string, letters: number): string =>
	name
		.split("_")
		.map((part) =>
			wordsOf(part)
				.map((w) => w.slice(0, letters))
				.join("")
		)
		.join("_")

/**
 * The abbreviations of names, longest first: each word of every name cut to the same number of letters, from one fewer
 * than the longest word down to one, so the first that fits keeps the most of each word.
 */
const abbreviations = (
	names: ReadonlyArray<string>,
	spell: (abbreviated: ReadonlyArray<string>) => string
): ReadonlyArray<string> => {
	const longest = Math.max(0, ...names.flatMap((n) => wordsOf(n).map((w) => w.length)))
	return Array.from({ length: Math.max(0, longest - 1) }, (_, i) =>
		spell(names.map((n) => abbreviatedTo(n, longest - 1 - i)))
	)
}

/** A law side's relation and attributes, as a derived name spells them (attributes `_`-joined, maybe none). */
export interface Side {
	readonly relation: string
	readonly attributes: string
}

const joined = (...parts: ReadonlyArray<string>): string => parts.filter((x) => x !== "").join("_")

/** An inclusion's names, longest first: `From_a_in_To_b`, then shorter as the module doc says. */
export const inclusionNames = (f: Side, t: Side): ReadonlyArray<string> => [
	joined(f.relation, f.attributes, "in", t.relation, t.attributes),
	joined(f.relation, f.attributes, "in", t.relation),
	joined(f.relation, "in", t.relation),
	...abbreviations([f.relation, t.relation], ([a = "", b = ""]) => joined(a, "in", b))
]

/** A key's names, longest first: `R_a_b_key`, `R_key`, then R's words abbreviated. */
export const keyNames = (side: Side): ReadonlyArray<string> => [
	joined(side.relation, side.attributes, "key"),
	joined(side.relation, "key"),
	...abbreviations([side.relation], ([a = ""]) => joined(a, "key"))
]

/**
 * The first of `candidates` whose name in a module, its repeat numbered (`_2`, ...), fits NAME_BYTES, recorded in
 * `used` (the module's names so far); undefined where none fits.
 */
export const fittedName = (
	candidates: ReadonlyArray<string>,
	used: Map<string, number>
): string | undefined => {
	const numbered = (c: string): string => {
		const seen = used.get(c) ?? 0
		return seen === 0 ? c : `${c}_${seen + 1}`
	}
	const base = candidates.find((c) => Buffer.byteLength(numbered(c)) <= NAME_BYTES)
	if (base === undefined) {
		return undefined
	}
	const name = numbered(base)
	used.set(base, (used.get(base) ?? 0) + 1)
	return name
}
