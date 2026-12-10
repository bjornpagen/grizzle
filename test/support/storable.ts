import { type Gen, map } from "@bjornpagen/testing/gen"
import { String as Str } from "effect"

/**
 * The storable-text rule as the test oracles state it (core/text.ts validateText, StorableText): a text PostgreSQL text
 * holds as grizzle stores it, well-formed (no lone surrogate), with no NUL, and in Unicode Normalization Form C. One
 * statement for every oracle of an admission, so each states the rule the engine holds and none restates a part of it.
 */
export const isStorableText = (text: string): boolean =>
	text.isWellFormed() && !Str.includes("\u0000")(text) && Str.normalize("NFC")(text) === text

/**
 * The texts of `gen` as grizzle stores them: each in NFC, the one form a storable text is in (core/text.ts
 * validateText), so a generator of texts any write admits draws no text the admission refuses. The one way a fixture
 * makes its drawn text storable.
 */
export const storableTexts = (gen: Gen<string>): Gen<string> => map(gen, Str.normalize("NFC"))
