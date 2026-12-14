import { dictionary } from "@bjornpagen/testing/dictionary"

/**
 * The texts at core/errors.ts nfcTextMaxBytes the host's boundary judges (core/text.ts validateText): ASCII and a text
 * past ASCII, each at the bound and one byte past it.
 */
export const boundTexts = dictionary([
	"ASCII at the bound",
	"ASCII one byte past",
	"past ASCII at the bound",
	"past ASCII one byte past"
] as const)
