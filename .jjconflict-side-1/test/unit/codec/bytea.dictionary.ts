import { dictionary } from "@bjornpagen/testing/dictionary"

/**
 * What a staged bytes column's caller does after admission (bytea.test.ts): nothing; changes a byte before the stream or
 * between two of its pieces; detaches the buffer between two pieces; or hands a resizable or growable buffer to
 * admission.
 */
export const stagedTouches = dictionary([
	"left alone",
	"a byte changed before the stream",
	"a byte changed between two pieces",
	"a buffer detached between two pieces",
	"a resizable buffer",
	"a growable shared buffer"
] as const)
