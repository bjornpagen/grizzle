import { dictionary } from "@bjornpagen/testing/dictionary"

/**
 * The widths of the letters a metadata-bound body is filled with (utf8-bytea.fixtures.ts metadataBody), one for each
 * length of UTF-8 sequence, so the CHECK, the host's verdict, the decode and the match each read the bound's bytes as
 * characters of that length, and a source matches the width's letter, folded, beside the needle at the body's end.
 */
export const bodyWidths = dictionary([
	"one byte",
	"two bytes",
	"three bytes",
	"four bytes"
] as const)
