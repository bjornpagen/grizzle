/**
 * An enumeration's values as the host holds them (v1's `handles`), held by the type checker: its names in declared
 * order, at least one, each a literal of the type, so a host text is narrowed by them. Each `@ts-expect-error` states
 * a form tsc must refuse (an unused directive is itself an error).
 */

import * as g from "@bjornpagen/grizzle-schema"
import { Array as Arr } from "effect"

const Status = g.unorderedEnumeration("Status", ["assigned", "done"])

export const values: readonly ["assigned" | "done", ...Array<"assigned" | "done">] = Status.values
export const isStatus = (text: string): text is (typeof Status.values)[number] =>
	Arr.some(Status.values, (v) => v === text)
// @ts-expect-error a name of no value
export const stray: (typeof Status.values)[number] = "open"
