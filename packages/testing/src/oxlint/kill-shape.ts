import { Array as Arr, Option } from "effect"
import type { AnyNode } from "#oxlint/rule.ts"
import { keyOf, propertiesNamed } from "#oxlint/syntax.ts"

/** The fields a kill states, each a string (property.ts Kill): an object literal holding all four is kill-shaped. */
export const KILL_FIELDS = ["file", "original", "replacement", "why"] as const

/** Whether an object literal states every field of a kill, literally or not. */
export const isKillShaped = (element: AnyNode): boolean =>
	Arr.every(KILL_FIELDS, (field) => Arr.isReadonlyArrayNonEmpty(propertiesNamed(element, field)))

/** The fields of a kill that quote source: the text a mutant finds (`original`) and the text it writes (`replacement`). */
const QUOTING_FIELDS: ReadonlyArray<string> = ["original", "replacement"]

/**
 * Whether `value` is the whole value of a kill-shaped object's `original` or `replacement`: text quoted from the source
 * the kill mutates, whose every character no-stale-kill holds to that source, so it states what the source spells,
 * never a name a test spells of its own.
 */
export const isQuotedByKill = (value: AnyNode): boolean => {
	const { parent } = value
	return (
		parent?.type === "Property" &&
		parent.value === value &&
		Option.exists(keyOf(parent), (key) => Arr.contains(QUOTING_FIELDS, key)) &&
		isKillShaped(parent.parent)
	)
}
