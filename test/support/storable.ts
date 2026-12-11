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

/**
 * The first code point of CJK Unified Ideographs Extension B, U+20000, and how many it holds, to U+2A6DF: four-byte
 * characters each a stable starter that composes with nothing, so any text of them is in NFC as written.
 */
const extensionB = 0x2_00_00
const extensionBCount = 0xa6_e0

/**
 * A four-byte character a stored text may hold as written, the `n`th of Extension B (modulo its count): what a fixture
 * that fixes a text's UTF-8 width draws wide characters by, where normalizing its text afterwards would move the width.
 * A four-byte character drawn from all of planes 1-15 may be a combining mark or a compatibility ideograph, which no
 * NFC text holds.
 */
export const storableWideCodePoint = (n: number): number => extensionB + (n % extensionBCount)

/**
 * The texts of `gen` as they stand, any of them in no NFC: what a test draws for texts it only matches, parses, folds
 * or reads back through a query, never stores. A draw that a write stores goes through storableTexts, so a raw wide draw
 * flowing into a write stands out where it is written.
 */
export const anyTexts = (gen: Gen<string>): Gen<string> => gen
