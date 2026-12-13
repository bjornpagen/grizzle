import { dictionary } from "@bjornpagen/testing/dictionary"

/** Each way a stored relation reads a sealed unit's relation beside its own unit's (derive-credit.fixtures.ts). */
export const creditReads = dictionary([
	"on its containment",
	"on its deferred containment",
	"negated",
	"through a stored relation",
	"on no containment"
] as const)
