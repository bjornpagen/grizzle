import { String as Str } from "effect"

/**
 * The storable-text rule as the test oracles state it (core/text.ts validateText, StorableText): a text PostgreSQL text
 * holds as grizzle stores it, well-formed (no lone surrogate), with no NUL, and in Unicode Normalization Form C. One
 * statement for every oracle of an admission, so each states the rule the engine holds and none restates a part of it.
 */
export const isStorableText = (text: string): boolean =>
	text.isWellFormed() && !Str.includes("\u0000")(text) && Str.normalize("NFC")(text) === text
