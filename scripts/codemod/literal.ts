/**
 * The one spelling of a text as a TypeScript string literal in the code the codemod writes: its JSON literal
 * (grizzle-text's jsonText), which TypeScript reads as the same text, a lone surrogate's \u escape included.
 */

import { jsonText } from "@bjornpagen/grizzle-text/utf8"

/** `text` as a double-quoted TypeScript string literal. */
export const tsString = (text: string): string => jsonText(text)
