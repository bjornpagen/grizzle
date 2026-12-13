/**
 * The one statement of UTF-16's surrogates (isHighSurrogate, isLowSurrogate), which every reader of a text by code
 * unit reads. It reads numbers alone, and runs wherever JavaScript does, a browser included.
 */

/** Whether a code unit is a high surrogate, U+D800 to U+DBFF, the first of a pair. */
export const isHighSurrogate = (unit: number): boolean => unit >= 0xd800 && unit <= 0xdbff

/** Whether a code unit is a low surrogate, U+DC00 to U+DFFF, the second of a pair; NaN, past a text's end, is none. */
export const isLowSurrogate = (unit: number): boolean => unit >= 0xdc00 && unit <= 0xdfff
