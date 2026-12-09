import { Array as Arr } from "effect"
import type { Origin, Serialization } from "#model/entities.ts"

/**
 * A switch of the author config's `nonStandard` (design 6.1, D-OQ1): the bracket convention or the
 * scalar `name=value` form.
 */
export const nonStandardChoices = ["deepObjectBrackets", "deepObjectScalars"] as const

/** One of the {@link nonStandardChoices}. */
export type NonStandardChoice = (typeof nonStandardChoices)[number]

/**
 * One element the author config marked non-standard, with the switch that marked it.
 */
export interface NonStandardUse {
	readonly choice: NonStandardChoice
	readonly origin: Origin
}

/**
 * An element that can carry the markers: a `style` serialization or a form Encoding rule.
 */
export interface Markable {
	readonly nonStandard?: "deepObjectBrackets" | undefined
	readonly nonStandardScalars?: "deepObjectScalars" | undefined
	readonly origin: Origin
}

/**
 * The use sites of one marked element, one per marker it carries, bracket choice first. Help and
 * the report both read the markers through this, so they cannot disagree.
 */
export const markedUses = (element: Markable): readonly NonStandardUse[] => [
	...(element.nonStandard === undefined
		? []
		: [{ choice: element.nonStandard, origin: element.origin }]),
	...(element.nonStandardScalars === undefined
		? []
		: [{ choice: element.nonStandardScalars, origin: element.origin }])
]

/**
 * The use sites of a parameter serialization that the author config marked non-standard (design
 * 6.1, D-OQ1), one per marker: a `style` serialization's own, or each marked form Encoding rule's
 * of `content` (a 3.2 `querystring` parameter). Empty when nothing is marked.
 */
export const nonStandardUses = (serialization: Serialization): readonly NonStandardUse[] =>
	serialization.kind === "content"
		? Arr.flatMap(serialization.encoding, markedUses)
		: markedUses(serialization)
