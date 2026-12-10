/** What byte-cut.test.ts reads: a finite language of drawn words, a byte bound, and the texts a builder makes of them. */

import { utf8Length } from "@bjornpagen/grizzle-text/utf8"
import { assert } from "@bjornpagen/testing/assert"
import { array, element, type Gen, int } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { SourceLoc } from "#compiler/core/loc.ts"
import type { TextLanguage } from "#compiler/ir/scalar.ts"
import { str } from "#compiler/public/text.ts"
import { describeField } from "#compiler/scalar/registry.ts"
import { regexField, type RegexText } from "#compiler/text/field.ts"
import { succeeded } from "#test/support/assert.ts"

/**
 * The characters a word is drawn of: two letters of one UTF-8 byte, one of two and one of four, so a byte bound cuts a
 * language unlike a count of characters. None is a pattern's syntax.
 */
const characters = ["a", "b", "é", "😀"] as const

/** A case: a finite language of one to four words of up to three characters, the empty word among them, and a bound. */
interface ByteCutCase {
	readonly words: Arr.NonEmptyReadonlyArray<string>
	readonly bytes: number
}

const wordGen: Gen<string> = (source) =>
	Arr.join(source.draw(array(element(characters), { min: 0, max: 3 })), "")

export const byteCutGen: Gen<ByteCutCase> = (source) => ({
	words: [source.draw(wordGen), ...source.draw(array(wordGen, { min: 0, max: 3 }))],
	bytes: source.draw(int(0, 13))
})

export type ByteCutFeature =
	| "no word within the bound"
	| "some words within it"
	| "every word within it"

/** The text of exactly `words`: their alternation, anchored at both ends, as a str.regex of it. */
const wordsText = (words: Arr.NonEmptyReadonlyArray<string>): RegexText<string> =>
	regexField<string>(`^(?:${Arr.join(words, "|")})$`, ["u"])

/** The words of the case within its bound, each once. */
export const kept = (c: ByteCutCase): ReadonlyArray<string> =>
	Arr.dedupe(Arr.filter(c.words, (w) => utf8Length(w) <= c.bytes))

/** The text of the case's words within its bound, as str.and of str.bytes and their pattern builds it. */
export const cut = (c: ByteCutCase): RegexText<string> =>
	str.and(str.bytes(c.bytes), wordsText(c.words))

/** A text descriptor's language, as its Description carries it. */
export const languageOf = (text: RegexText<string>): TextLanguage => {
	const desc = succeeded(describeField(text, SourceLoc("byte-cut", []))).desc
	return desc.kind === "text" ? desc.language : assert.fail("a text descriptor's Description")
}

/** The language of exactly the kept words, as a str.regex of their alternation states it. */
export const keptLanguage = (words: Arr.NonEmptyReadonlyArray<string>): TextLanguage =>
	languageOf(wordsText(words))
