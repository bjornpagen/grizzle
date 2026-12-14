/**
 * An enumeration's values as the host holds them, held by the type checker: its names in declared order, each a
 * literal of the type, so a host text is narrowed by them; none for an uninhabited type, whose values' type is never.
 * Each `@ts-expect-error` states a form tsc must refuse (an unused directive is itself an error).
 */

import * as g from "@bjornpagen/grizzle-schema"
import { Array as Arr } from "effect"

const Status = g.unorderedEnumeration("Status", ["assigned", "done"])

export const values: ReadonlyArray<"assigned" | "done"> = Status.values
export const isStatus = (text: string): text is (typeof Status.values)[number] =>
	Arr.some(Status.values, (v) => v === text)
// @ts-expect-error a name of no value
export const stray: (typeof Status.values)[number] = "open"

const Nothing = g.enumeration("Nothing", [])

export const none: ReadonlyArray<never> = Nothing.values
// @ts-expect-error an uninhabited type has no value to name
export const anyValue: (typeof Nothing.values)[number] = "assigned"
// @ts-expect-error an uninhabited type's value record has no member
export const member = Nothing.value.assigned
