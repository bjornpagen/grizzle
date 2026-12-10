import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { Array as Arr, Option, Order, Record as Rec } from "effect"
import type { ExecutionInputs } from "#adapter/reader/execution.ts"
import type { ParamCodecs } from "#adapter/reader/relations.ts"
import {
	admittedIdentifier,
	defect,
	reaches,
	type RouteCell,
	type RouteColumn,
	type RouteKey,
	TextsMap,
	type TextsId,
	textsId
} from "#compiler/plan/runtime.ts"
import type { ServedFootprint } from "#compiler/plan/serve.ts"

/**
 * A layer's routing index: each live subscription under the routing key it registered, so a key its change source
 * delivers (live/source.ts) reaches exactly the subscriptions the change may have changed (engine live/notify.ts
 * reaches). A subscription's keyed key is the conjunction of its read's routed columns (table, cells), so a change
 * reaches it only where every column of its cells the change says holds its value: a change that says them all reaches
 * the one bucket at their values; one that says some reaches the subscriptions whose values agree with those it says;
 * a table key reaches every subscription of the table, as every key of a table reaches those that read it whole. The
 * index is the registry's explicit state (live/subscriptions.ts), changed only by registering and deregistering, and
 * keeps no empty bucket, so its size follows the subscriptions registered and never the changes routed.
 *
 * The subscriptions of one table: those that read it whole (`wide`), and those keyed by a set of its routed columns,
 * by that set (`keyed`, by its columns' identity), then by their values, each tuple as an identity (core/text.ts
 * TextsId): a bound value is a caller's text of any length, and V8 hashes a text past 16,383 units by its length alone,
 * so a native Map of such values would be one chain.
 */
interface TableRoutes<S> {
	readonly wide: Set<S>
	readonly keyed: Map<string, ColumnsRoutes<S>>
}

/** The subscriptions keyed by one set of a table's routed columns, `columns` in code point order, by their values. */
interface ColumnsRoutes<S> {
	readonly columns: NonEmptyReadonlyArray<RouteColumn>
	readonly values: TextsMap<ValueRoutes<S>>
}

/** The subscriptions keyed at one tuple of values, with their key. */
interface ValueRoutes<S> {
	readonly key: Extract<RouteKey, { readonly kind: "keyed" }>
	readonly subscriptions: Set<S>
}

/** The index: each table's subscriptions, by the table's installed name, as the change source names it. */
export type RouteIndex<S> = Map<string, TableRoutes<S>>

/** The identity of a keyed key's set of columns. */
const columnsId = (cells: NonEmptyReadonlyArray<RouteCell>): string =>
	Arr.join(
		Arr.map(cells, (cell) => cell.column),
		","
	)

/** The identity of a keyed key's values, in its columns' order. */
const valuesId = (cells: ReadonlyArray<RouteCell>): TextsId =>
	textsId(Arr.map(cells, (cell) => cell.value))

/** The routes of `table`, made empty when the index holds none. */
const tableRoutes = <S>(index: RouteIndex<S>, table: string): TableRoutes<S> =>
	index.getOrInsertComputed(table, () => ({ wide: new Set<S>(), keyed: new Map() }))

/** `subscription` registered under each of `keys`; a key it already holds holds it once. */
export const addRoutes = <S>(
	index: RouteIndex<S>,
	subscription: S,
	keys: ReadonlyArray<RouteKey>
): void => {
	for (const key of keys) {
		const routes = tableRoutes(index, key.table)
		switch (key.kind) {
			case "table":
				routes.wide.add(subscription)
				break
			case "keyed":
				routes.keyed
					.getOrInsertComputed(columnsId(key.cells), () => ({
						columns: mapNonEmpty(key.cells, (cell) => cell.column),
						values: new TextsMap<ValueRoutes<S>>()
					}))
					.values.getOrInsertComputed(valuesId(key.cells), () => ({
						key,
						subscriptions: new Set<S>()
					}))
					.subscriptions.add(subscription)
				break
		}
	}
}

/** `subscription` deregistered from each of `keys`, every bucket it leaves empty dropped with it. */
export const removeRoutes = <S>(
	index: RouteIndex<S>,
	subscription: S,
	keys: ReadonlyArray<RouteKey>
): void => {
	for (const key of keys) {
		const routes = index.get(key.table)
		if (routes === undefined) {
			continue
		}
		switch (key.kind) {
			case "table":
				routes.wide.delete(subscription)
				break
			case "keyed": {
				const columns = columnsId(key.cells)
				const group = routes.keyed.get(columns)
				const value = valuesId(key.cells)
				const held = group?.values.get(value)
				if (group === undefined || held === undefined) {
					break
				}
				held.subscriptions.delete(subscription)
				if (held.subscriptions.size === 0) {
					group.values.delete(value)
				}
				if (group.values.size === 0) {
					routes.keyed.delete(columns)
				}
				break
			}
		}
		if (routes.wide.size === 0 && routes.keyed.size === 0) {
			index.delete(key.table)
		}
	}
}

/**
 * The values a change's keyed key gives every column of `columns`, in their order, or none where it does not say one:
 * the change's cells and the columns are both in code point order, so one walk of both reads them.
 */
const valuesAt = (
	cells: NonEmptyReadonlyArray<RouteCell>,
	columns: NonEmptyReadonlyArray<RouteColumn>
): ReadonlyArray<RouteCell> | undefined => {
	const found: Array<RouteCell> = []
	let at = 0
	for (const column of columns) {
		let cell = cells[at]
		while (cell !== undefined && cell.column < column) {
			at += 1
			cell = cells[at]
		}
		if (cell === undefined || cell.column !== column) {
			return undefined
		}
		found.push(cell)
	}
	return found
}

/**
 * Each subscription `key` reaches (see the header) handed to `visit`: one registered under several keys the key
 * reaches is handed once for each, which a visit that marks it reads as once.
 */
export const route = <S>(
	index: RouteIndex<S>,
	key: RouteKey,
	visit: (subscription: S) => void
): void => {
	const routes = index.get(key.table)
	if (routes === undefined) {
		return
	}
	for (const subscription of routes.wide) {
		visit(subscription)
	}
	for (const group of routes.keyed.values()) {
		const said = key.kind === "keyed" ? valuesAt(key.cells, group.columns) : undefined
		if (said !== undefined) {
			const held = group.values.get(valuesId(said))
			if (held !== undefined) {
				for (const subscription of held.subscriptions) {
					visit(subscription)
				}
			}
			continue
		}
		for (const held of group.values.values()) {
			if (reaches(key, held.key)) {
				for (const subscription of held.subscriptions) {
					visit(subscription)
				}
			}
		}
	}
}

/**
 * The routing keys a read's subscription registers under, from its served footprint (served/forms.ts ServedFootprint)
 * and the inputs one execution of it admitted: each table it reads whole is a table key, and each other one keyed key,
 * the conjunction of its routed columns, each at the text its parameter's codec encoded, which the routable carriers
 * spell as PostgreSQL's output text of the same value, the text a change's key holds (engine live/notify.ts
 * RouteKey), its cells in code point order. The footprint's tables and columns are the installed identifiers the served
 * file holds, admitted as read. A footprint names a routed column's parameter by its declared name, a scalar parameter
 * of the read whose encoded input is text: any other is a defect of the generate that served it.
 */
export const routeKeys = (
	footprint: ServedFootprint,
	codecs: ParamCodecs,
	inputs: ExecutionInputs
): ReadonlyArray<RouteKey> =>
	Arr.map(Rec.toEntries(footprint), ([name, routes]): RouteKey => {
		const table = admittedIdentifier<"table">(name)
		const sorted = Arr.sort(
			Rec.toEntries(routes),
			Order.mapInput(Order.String, ([column]: readonly [string, string]) => column)
		)
		const cells = Arr.map(sorted, ([column, param]): RouteCell => {
			const codec = Arr.findFirst(codecs, (c) => c.decl.name === param)
			const text =
				Option.isSome(codec) && codec.value.kind === "scalar"
					? inputs.scalars.get(codec.value.decl.id)
					: undefined
			if (typeof text !== "string") {
				defect(
					`the route of ${name}.${column} names ${param}, a scalar parameter of its read encoded as text`
				)
			}
			return { column: admittedIdentifier<"column">(column), value: text }
		})
		return Arr.isReadonlyArrayNonEmpty(cells)
			? { kind: "keyed", table, cells }
			: { kind: "table", table }
	})
