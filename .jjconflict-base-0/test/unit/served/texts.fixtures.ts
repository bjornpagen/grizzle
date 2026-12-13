/** What the property of texts.test.ts reads: its space and helpers. */

import { isAsciiDigits } from "@bjornpagen/grizzle-text/text"
import { array, element, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, String as Str } from "effect"
import { type Json, writeCanonicalJson } from "#compiler/core/canonical.ts"
import { builtText, internTexts, textsJson, textsTable } from "#compiler/served/texts.ts"
import { succeeded } from "#test/support/assert.ts"
import { chunked, jsonOf } from "#test/support/chunked.ts"

/** A JSON value's canonical text, as a served file writes it. */
const jsonText = (value: Json): string =>
	succeeded(writeCanonicalJson(value), "a JSON value's text")

/** A token of a drawn text: a run no reading splits, an alias by its index, a parenthesis, or a quote. */
type Token =
	| Readonly<{ kind: "plain"; text: string }>
	| Readonly<{ kind: "alias"; index: number }>
	| Readonly<{ kind: "open" }>
	| Readonly<{ kind: "close" }>
	| Readonly<{ kind: "quote"; text: string }>

export type Feature =
	| "a composition under renamed aliases"
	| "a composition printed three times or more"
	| "a text repeated"
	| "an unmatched parenthesis"
	| "a quote left open"
	| "a doubled quote"
	| "a text beginning with ~"
	| "a quoted identifier that is no alias"

const plain: Gen<string> = element([" ", "SELECT ", "~", "x", ", ", " AND ", "$1", "r1"] as const)

const token: Gen<Token> = weighted<Token>([
	[4, (s) => ({ kind: "plain", text: s.draw(plain) })],
	[3, (s) => ({ kind: "alias", index: s.draw(int(0, 3)) })],
	[2, () => ({ kind: "open" })],
	[2, () => ({ kind: "close" })],
	[
		1,
		(s) => ({
			kind: "quote",
			text: s.draw(element(["'it''s'", '"a""b"', '"R1"', '"x"', "'"] as const))
		})
	]
])

/** A drawn composition, a statement around it twice, and the alias names each copy is printed under. */
interface Sketch {
	readonly composition: ReadonlyArray<Token>
	readonly wrappers: ReadonlyArray<ReadonlyArray<Token>>
	readonly copies: number
	readonly repeated: boolean
}

/** A run with no parenthesis and no quote: its plain runs and aliases alone. */
const plainToken: Gen<Token> = weighted<Token>([
	[4, (s) => ({ kind: "plain", text: s.draw(plain) })],
	[3, (s) => ({ kind: "alias", index: s.draw(int(0, 3)) })]
])

/**
 * A sketch drawn free, or one composition of plain runs and aliases printed three or four times under one plain
 * wrapper, the copies a compile's counter numbers apart.
 */
export const sketch: Gen<Sketch> = weighted<Sketch>([
	[
		1,
		(s) => ({
			composition: s.draw(array(token, { min: 0, max: 40 })),
			wrappers: s.draw(array(array(token, { min: 0, max: 6 }), { min: 1, max: 3 })),
			copies: s.draw(int(1, 4)),
			repeated: s.draw(int(0, 1)) === 1
		})
	],
	[
		1,
		(s) => ({
			composition: s.draw(array(plainToken, { min: 20, max: 40 })),
			wrappers: [s.draw(array(plainToken, { min: 0, max: 6 }))],
			copies: s.draw(int(3, 4)),
			repeated: s.draw(int(0, 1)) === 1
		})
	]
])

/** `tokens` spelled with alias `i` named by `names(i)`. */
const spelled = (tokens: ReadonlyArray<Token>, names: (index: number) => string): string =>
	Arr.join(
		Arr.map(tokens, (t) => {
			switch (t.kind) {
				case "plain":
				case "quote":
					return t.text
				case "alias":
					return `"${names(t.index)}"`
				case "open":
					return "("
				case "close":
					return ")"
			}
		}),
		""
	)

/**
 * The texts a sketch spells: each copy of the composition, inside parentheses, between a wrapper's two halves, under
 * aliases numbered from a counter each copy moves on, as a compile prints them; the first text again where repeated.
 */
export const textsOf = (sketch: Sketch): ReadonlyArray<string> => {
	const texts: Array<string> = []
	for (let copy = 0; copy < sketch.copies; copy += 1) {
		const wrapper = sketch.wrappers[copy % sketch.wrappers.length] ?? []
		const base = 100 * (copy + 1)
		const names = (i: number): string => `r${String(base + i)}`
		texts.push(
			`${spelled(wrapper, names)}(${spelled(sketch.composition, names)})${spelled(wrapper, (i) => `c${String(i)}`)}`
		)
	}
	return sketch.repeated && texts[0] !== undefined ? [...texts, texts[0]] : texts
}

/** Whether `tokens` hold no quote and their parentheses match: a run every alias of which a reading takes as a hole. */
const plainly = (tokens: ReadonlyArray<Token>): boolean => {
	let depth = 0
	for (const t of tokens) {
		if (t.kind === "quote" || depth < 0) {
			return false
		}
		depth += t.kind === "open" ? 1 : t.kind === "close" ? -1 : 0
	}
	return depth === 0
}

/**
 * Whether a sketch's texts are its composition printed under one wrapper, each alias a hole: so they read alike up to
 * their aliases' names.
 */
export const alikeUpToAliases = (sketch: Sketch): boolean =>
	sketch.wrappers.length === 1 && plainly(sketch.composition) && Arr.every(sketch.wrappers, plainly)

/** Notes the features a sketch's texts reach. */
export const noteFeatures = (
	sketch: Sketch,
	texts: ReadonlyArray<string>,
	c: Case<Feature>
): void => {
	if (
		sketch.copies > 1 &&
		alikeUpToAliases(sketch) &&
		Arr.some(sketch.composition, (t) => t.kind === "alias")
	) {
		c.note("a composition under renamed aliases")
		if (sketch.copies > 2) {
			c.note("a composition printed three times or more")
		}
	}
	if (sketch.repeated) {
		c.note("a text repeated")
	}
	for (const text of texts) {
		if (Str.startsWith("~")(text)) {
			c.note("a text beginning with ~")
		}
		if (Str.includes("''")(text) || Str.includes('""')(text)) {
			c.note("a doubled quote")
		}
		if (Str.includes('"R1"')(text) || Str.includes('"x"')(text)) {
			c.note("a quoted identifier that is no alias")
		}
		let depth = 0
		for (const ch of text) {
			depth += ch === "(" ? 1 : ch === ")" ? -1 : 0
		}
		if (depth !== 0) {
			c.note("an unmatched parenthesis")
		}
		if (Str.split("'")(text).length % 2 === 0) {
			c.note("a quote left open")
		}
	}
}

/** Whether `part`, a quoted identifier's text, is an alias: a lowercase letter, then digits. */
const isAlias = (part: string): boolean =>
	part.length > 1 &&
	Str.includes(part[0] ?? "")("abcdefghijklmnopqrstuvwxyz") &&
	isAsciiDigits(part, 1, part.length)

/** A text's aliases, distinct, as its use names them. */
const aliasCount = (text: string): number =>
	new Set(Arr.filter(Str.split('"')(text), (part, i) => i % 2 === 1 && isAlias(part))).size

/**
 * A sketch's texts written as a served file writes them (served/texts.ts) and read back as a load reads them: each text
 * whose form does not build it back, the bytes written (the table's JSON and each form), and, where the texts read alike
 * up to their aliases, the bound they are written within: twice one text's JSON, and a use per text naming its aliases.
 */
export const judged = (
	texts: ReadonlyArray<string>,
	alike: boolean
): {
	readonly unbuilt: ReadonlyArray<string>
	readonly written: number
	readonly bound: number
	readonly fault: string
} => {
	const interned = internTexts(texts)
	const tableJson = jsonText(textsJson(interned.table))
	const table = textsTable(jsonOf(chunked(tableJson)))
	if ("what" in table) {
		return { unbuilt: texts, written: 0, bound: 0, fault: table.what }
	}
	let written = tableJson.length
	const unbuilt: Array<string> = []
	for (const text of texts) {
		const form = interned.formOf(text)
		const back = typeof form === "string" ? form : builtText(table, form.use)
		if (back !== text) {
			unbuilt.push(text)
		}
		written += typeof form === "string" ? jsonText(form).length : form.use.length + 5
	}
	const [first] = texts
	const bound =
		alike && first !== undefined
			? 2 * jsonText(first).length +
				Arr.reduce(texts, 0, (sum, text) => sum + 5 * aliasCount(text) + 16)
			: Number.POSITIVE_INFINITY
	return { unbuilt, written, bound, fault: "" }
}
