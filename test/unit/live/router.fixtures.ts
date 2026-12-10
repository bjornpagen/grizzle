/** What the properties of router.test.ts read: its spaces, models and helpers. */

import { element, type Gen, int, subset } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { admittedIdentifier, type RouteKey } from "#compiler/plan/runtime.ts"

/** A drawn subscription: its name, and the keys it registers under, at least one. */
export interface Drawn {
	readonly name: number
	readonly keys: ReadonlyArray<RouteKey>
}

const tables = ["a", "b"] as const

const columns = ["c", "d"] as const

const values = ["", "1", "x=y:z"] as const

/**
 * A drawn route key: a table's, or keyed at one or both of its columns, in code point order, each at a drawn value, as a
 * subscription's conjunction or a change's image states them.
 */
export const keyGen: Gen<RouteKey> = (source) => {
	const table = admittedIdentifier<"table">(source.draw(element(tables)))
	const [first, ...rest] = Arr.map(
		source.draw(int(0, 2)) === 0 ? [] : source.draw(subset(columns, { min: 1, max: 2 })),
		(column) => ({
			column: admittedIdentifier<"column">(column),
			value: source.draw(element(values))
		})
	)
	return first === undefined
		? { kind: "table", table }
		: { kind: "keyed", table, cells: [first, ...rest] }
}

/**
 * Whether a key routed reaches a key registered (see the header): of one table, a table key on either side, or every
 * column both name at one value in each, read through a map of the routed key's cells by column.
 */
export const matches = (registered: RouteKey, routed: RouteKey): boolean => {
	if (registered.table !== routed.table) {
		return false
	}
	if (registered.kind === "table" || routed.kind === "table") {
		return true
	}
	const said = new Map(Arr.map(routed.cells, (cell) => [cell.column, cell.value]))
	return Arr.every(registered.cells, (cell) => {
		const value = said.get(cell.column)
		return value === undefined || value === cell.value
	})
}

/** The features a case shows. */
export type Feature =
	| "a keyed key reaching a keyed subscription"
	| "a key at one column of a subscription at two, agreeing"
	| "a key at both columns of a subscription at both, one disagreeing"
	| "a keyed key reaching a table-wide one"
	| "a table key reaching a keyed one"
	| "a key reaching none"
	| "a deregistered subscription a key would have reached"
	| "one subscription reached through several keys"

/** The keyed key of table `a`'s column `c` at `value`: where the long-values property registers and routes. */
export const longKeyed = (value: string): RouteKey => ({
	kind: "keyed",
	table: admittedIdentifier<"table">("a"),
	cells: [{ column: admittedIdentifier<"column">("c"), value }]
})

/** The features a case of the long-values property shows. */
export type LongFeature =
	| "two subscriptions at one value"
	| "a value no subscription holds"
	| "a deregistered subscription"
