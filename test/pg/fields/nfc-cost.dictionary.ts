import { dictionary } from "@bjornpagen/testing/dictionary"

/**
 * The texts the NFC CHECK's cost is measured over, by the code points they hold, each the class one disjunct of the
 * CHECK decides (physical/text/storage.ts normalized): ASCII alone, by its count; code points below U+0300 alone, by its
 * match; and past U+0300, by is_normalized.
 */
export const costKinds = dictionary(["ASCII", "below U+0300", "past U+0300"] as const)

/**
 * The classes of code points a pair's first code point is drawn from (nfc-cost.fixtures.ts classPoints), each where
 * NFC turns or the CHECK's match draws its line: letters, Latin-1, the last code points below U+0300 and the combining
 * marks from it, Hangul's conjoining jamo and syllables, and precomposed letters and singletons.
 */
export const pointClasses = dictionary([
	"ASCII letters",
	"Latin-1 letters",
	"around U+0300",
	"Hangul",
	"precomposed letters and singletons"
] as const)

/**
 * The writes the call witness makes, each one row: a title and a note arm's text, ASCII, past ASCII, and decomposed,
 * the guard of each NFC CHECK deciding the first, its row function the others (physical/text/storage.ts NfcTest).
 */
export const callCases = dictionary([
	"ASCII title",
	"title past ASCII",
	"ASCII note",
	"note past ASCII",
	"decomposed note"
] as const)
