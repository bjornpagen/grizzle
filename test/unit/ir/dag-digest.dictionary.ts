import { dictionary } from "@bjornpagen/testing/dictionary"
import type { TextSplit } from "#compiler/ir/rel.ts"

/** A call of each of grizzle's own functions: a series, an arm and each split (ir/rel.ts CallFunctionOver). */
export type CallKind = "series" | "arm" | TextSplit["kind"]

export const callKinds = dictionary([
	"series",
	"arm",
	"tokens",
	"pieces",
	"rest",
	"decodedPath",
	"resolvedWithin",
	"splitLast",
	"srcset",
	"srcsetTrail"
] as const satisfies ReadonlyArray<CallKind>)
