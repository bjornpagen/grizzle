/** What the properties of changes.test.ts read: its spaces, models and helpers. */

import { constant, element, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { Array as Arr, Order } from "effect"
import type { Cell, Message, OldImage, Tuple } from "#adapter/live/pgoutput.ts"
import {
	admittedIdentifier,
	type Notification,
	notificationText,
	type RouteCell,
	type RouteKey
} from "#compiler/plan/runtime.ts"

/** The relations of the stream: a routed table, by `g` and `h`; a table read whole; a table no program reads; and the
 * migrations ledger's tables, its folders' and its files'. */
export const routedId = 1

export const wholeId = 2

export const unreadId = 3

export const ledgerFoldersId = 4

export const ledgerFilesId = 5

/** The installed names of the installation's migrations ledger's tables, its folders' and its files' (served/forms.ts
 * ServedLive `ledger`). */
export const ledger = ["__ledger", "__ledger_files"] as const

/** Whether the relation `relation` is a table of the ledger. */
const isLedger = (relation: number): boolean =>
	relation === ledgerFoldersId || relation === ledgerFilesId

/** Every relation's columns: its key `id`, and `g` and `h`, the routed table's routed columns. */
const columns = [
	{ name: "id", key: true },
	{ name: "g", key: false },
	{ name: "h", key: false }
] as const

export const relationMessages: ReadonlyArray<Message> = [
	{ kind: "relation", relation: routedId, name: "routed", columns },
	{ kind: "relation", relation: wholeId, name: "whole", columns },
	{ kind: "relation", relation: unreadId, name: "unread", columns },
	{ kind: "relation", relation: ledgerFoldersId, name: ledger[0], columns },
	{ kind: "relation", relation: ledgerFilesId, name: ledger[1], columns }
]

export const tables: ReadonlyMap<string, ReadonlyArray<string>> = new Map([
	["routed", ["h", "g"]],
	["whole", []]
])

/** A drawn routed column's value: a text, NULL, or a TOASTed value left unchanged. */
type Value =
	| { readonly kind: "text"; readonly text: string }
	| { readonly kind: "null" }
	| { readonly kind: "unchanged" }

const valueGen: Gen<Value> = (source) => {
	const at = source.draw(int(0, 5))
	return at === 0
		? { kind: "null" }
		: at === 1
			? { kind: "unchanged" }
			: { kind: "text", text: source.draw(element(["0", "1", "a=b:c", ""])) }
}

/** A side's routed values, of `g` and of `h`. */
interface Values {
	readonly g: Value
	readonly h: Value
}

const valuesGen: Gen<Values> = (source) => ({ g: source.draw(valueGen), h: source.draw(valueGen) })

/** A drawn change, a step of the transaction: its relation, its kind, and its sides' routed values. */
export type Change =
	| { readonly kind: "insert"; readonly relation: number; readonly next: Values }
	| {
			readonly kind: "update"
			readonly relation: number
			readonly next: Values
			readonly old: { readonly image: "whole" | "key" | "none"; readonly value: Values }
	  }
	| {
			readonly kind: "delete"
			readonly relation: number
			readonly old: { readonly image: "whole" | "key"; readonly value: Values }
	  }

const relationGen: Gen<number> = weighted([
	[2, constant(routedId)],
	[1, constant(wholeId)],
	[1, constant(unreadId)],
	[1, constant(ledgerFoldersId)],
	[1, constant(ledgerFilesId)]
])

export const changeGen: Gen<Change> = (source) => {
	const relation = source.draw(relationGen)
	switch (source.draw(int(0, 2))) {
		case 0:
			return { kind: "insert", relation, next: source.draw(valuesGen) }
		case 1:
			return {
				kind: "update",
				relation,
				next: source.draw(valuesGen),
				old: {
					image: source.draw(element(["whole", "key", "none"] as const)),
					value: source.draw(valuesGen)
				}
			}
		default:
			return {
				kind: "delete",
				relation,
				old: {
					image: source.draw(element(["whole", "key"] as const)),
					value: source.draw(valuesGen)
				}
			}
	}
}

const cellOf = (value: Value): Cell =>
	value.kind === "text" ? { kind: "text", text: value.text } : { kind: value.kind }

const tupleOf = (values: Values): Tuple => [
	{ kind: "text", text: "7" },
	cellOf(values.g),
	cellOf(values.h)
]

const imageOf = (image: "whole" | "key", values: Values): OldImage =>
	image === "whole"
		? { kind: "whole", tuple: tupleOf(values) }
		: { kind: "key", tuple: [{ kind: "text", text: "7" }, { kind: "null" }, { kind: "null" }] }

/** The pgoutput message of a drawn change. */
export const messageOf = (change: Change): Message => {
	switch (change.kind) {
		case "insert":
			return { kind: "insert", relation: change.relation, next: tupleOf(change.next) }
		case "update":
			return {
				kind: "update",
				relation: change.relation,
				previous:
					change.old.image === "none"
						? { kind: "keptKey" }
						: imageOf(change.old.image, change.old.value),
				next: tupleOf(change.next)
			}
		case "delete":
			return {
				kind: "delete",
				relation: change.relation,
				previous: imageOf(change.old.image, change.old.value)
			}
	}
}

export const routedTable = admittedIdentifier<"table">("routed")

/**
 * A side's routed values as the rule reads them: each column it says, by its text, in code point order, `g` before `h`;
 * a NULL and an unchanged TOASTed value say nothing.
 */
const said = (values: Values): ReadonlyArray<RouteCell> =>
	Arr.flatMap(
		[
			["g", values.g],
			["h", values.h]
		] as const,
		([column, value]): ReadonlyArray<RouteCell> =>
			value.kind === "text"
				? [{ column: admittedIdentifier<"column">(column), value: value.text }]
				: []
	)

/** The keys the rule gives a drawn change (see the header). */
export const expectedOf = (change: Change): ReadonlyArray<Notification> => {
	if (change.relation === unreadId) {
		return []
	}
	if (isLedger(change.relation)) {
		return [{ kind: "migrated" }]
	}
	if (change.relation === wholeId) {
		return [{ kind: "table", table: admittedIdentifier<"table">("whole") }]
	}
	const sides: Array<ReadonlyArray<RouteCell>> = []
	switch (change.kind) {
		case "insert":
			sides.push(said(change.next))
			break
		case "update":
			sides.push(said(change.next))
			sides.push(change.old.image === "whole" ? said(change.old.value) : [])
			break
		case "delete":
			sides.push(change.old.image === "whole" ? said(change.old.value) : [])
			break
	}
	return Arr.map(sides, (cells): RouteKey => {
		const [first, ...rest] = cells
		return first === undefined
			? { kind: "table", table: routedTable }
			: { kind: "keyed", table: routedTable, cells: [first, ...rest] }
	})
}

/**
 * A transaction's notifications as the rule coalesces them: `migrated` alone where any change is one; else, of each
 * table, its table's key alone where any change of it is one, else its keyed keys.
 */
export const coalesced = (
	notifications: ReadonlyArray<Notification>
): ReadonlyArray<Notification> => {
	if (Arr.some(notifications, (n) => n.kind === "migrated")) {
		return [{ kind: "migrated" }]
	}
	const whole = new Set(Arr.flatMap(notifications, (n) => (n.kind === "table" ? [n.table] : [])))
	return Arr.filter(notifications, (n) => n.kind !== "keyed" || !whole.has(n.table))
}

export const textsOf = (notifications: ReadonlyArray<Notification>): ReadonlyArray<string> =>
	Arr.sort([...new Set(Arr.map(notifications, notificationText))], Order.String)

/** The features a case shows. */
export type Feature =
	| "an insert"
	| "an update with a whole old image"
	| "an update with a key-only image"
	| "an update with none"
	| "a delete"
	| "a NULL routed value"
	| "an unchanged TOASTed value"
	| "a change of a whole-read table"
	| "a change of an unread table"
	| "a change of the ledger's folders"
	| "a change of the ledger's files"
	| "a side that says one routed column of two"
	| "a migration beside a live table's change"
	| "a table's key beside a keyed key of its table"
