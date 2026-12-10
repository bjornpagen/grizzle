import { Array as Arr, Data, Option, Order, Result } from "effect"
import type { Column, Message, OldImage, Tuple } from "#adapter/live/pgoutput.ts"
import {
	admittedIdentifier,
	type Notification,
	notificationText,
	type RouteCell,
	type RouteColumn,
	type RouteKey,
	type RouteTable,
	TextsMap,
	textsId
} from "#compiler/plan/runtime.ts"

/**
 * What the installation's decoded changes route to (live/leader.ts): each committed transaction's notifications, from
 * the pgoutput messages its replication stream carries (live/pgoutput.ts), under the installation's live tables, each
 * table its live programs read with the columns some program routes it by.
 *
 * A change of a table no program reads routes nowhere, and a change of a table read with no route is its table's key.
 * A change of a routed table is one keyed key for each side it carries (the row it left, for an insert and an update;
 * the row it replaced, for an update and a delete), its cells the routed columns the side says, each with its value
 * (engine live/notify.ts RouteKey), so a subscription hears it unless the side says one of its columns with another
 * value than its read fixes: a column a side does not say excludes no subscription, and a missing image costs re-runs,
 * never a missed change. A side that says no routed column is its table's key. Each side is first read into one
 * representation, each column's text or absent (sidesOf), so no image's kind is read past it. A TRUNCATE is each read
 * table's key.
 *
 * A change of the installation's migrations ledger, which the publication holds beside the live tables, is a migration:
 * its transaction's notification is `migrated` (engine live/notify.ts), whatever row it wrote, and every live read of
 * the installation ends `stale` once it is fanned out (live/listen.ts).
 *
 * A transaction's notifications are the least set that reaches what its changes reach (Pending): `migrated` alone once
 * it wrote the ledger, since it ends every live read; else, for each table, its table's key alone once a change of it
 * is one, since that key reaches every subscription of the table; else each distinct keyed key of it.
 *
 * A stored derived relation's table is a live table like an authored relation's: the judge's upkeep writes its rows in
 * the transaction whose writes change them, so its changes arrive with that transaction's. The stream carries no
 * logical message (engine live/replication.ts streamOptions), so nothing any role of the database emits reaches a
 * read.
 *
 * The routed columns of each installed table its live programs read, by its installed name (served/forms.ts ServedLive
 * tables): the publication holds these tables alone, so a Relation message's table is named by its name.
 */
export type LiveTables = ReadonlyMap<string, ReadonlyArray<string>>

/** One committed transaction: its xid, its commit's end LSN, and the notifications of its changes, each once. */
export interface DecodedTransaction {
	readonly xid: number
	readonly endLsn: bigint
	readonly notifications: ReadonlyArray<Notification>
}

/**
 * A stream's messages are no committed transactions the leader can route: a change or a commit outside a transaction,
 * a transaction begun inside another, or a change of a relation no Relation message named. `at` says which.
 */
export class ChangesUnroutable extends Data.TaggedError("ChangesUnroutable")<{
	readonly at: string
}> {
	override get message(): string {
		return `the installation's decoded changes cannot be routed: ${this.at}`
	}
}

/**
 * A relation as a round's Relation message named it: the installation's migrations ledger, read by no program, read
 * whole, or routed by its columns.
 */
type RelationRoutes =
	| { readonly kind: "ledger" }
	| { readonly kind: "unread" }
	| { readonly kind: "whole"; readonly table: RouteTable }
	| {
			readonly kind: "routed"
			readonly table: RouteTable
			readonly columns: ReadonlyArray<Column>
			readonly routes: ReadonlyArray<{ readonly column: RouteColumn; readonly position: number }>
	  }

const unread: RelationRoutes = { kind: "unread" }

const ledgerRoutes: RelationRoutes = { kind: "ledger" }

const migrated: Notification = { kind: "migrated" }

/**
 * A Relation message's routes under `tables`, in its columns' code point order, the order a keyed key's cells take: a
 * routed column the relation does not hold leaves the table routed by none of its columns, read whole, so its every
 * change is its table's key.
 */
const relationRoutes = (
	tables: LiveTables,
	name: string,
	columns: ReadonlyArray<Column>
): RelationRoutes => {
	const routed = tables.get(name)
	if (routed === undefined) {
		return unread
	}
	const table = admittedIdentifier<"table">(name)
	const routes: Array<{ readonly column: RouteColumn; readonly position: number }> = []
	for (const column of routed) {
		const position = Arr.findFirstIndex(columns, (c) => c.name === column)
		if (Option.isNone(position)) {
			return { kind: "whole", table }
		}
		routes.push({ column: admittedIdentifier<"column">(column), position: position.value })
	}
	return routes.length === 0
		? { kind: "whole", table }
		: {
				kind: "routed",
				table,
				columns,
				routes: Arr.sort(
					routes,
					Order.mapInput(Order.String, (route: { readonly column: RouteColumn }) => route.column)
				)
			}
}

/**
 * The notifications an open transaction has made so far, each subsumed one gone: `migrated`, which reaches every live
 * read, once it wrote the ledger; else each table's changes (TableChanges).
 */
type Pending =
	| { readonly kind: "migrated" }
	| { readonly kind: "changes"; readonly tables: Map<RouteTable, TableChanges> }

/**
 * One table's changes in an open transaction: `whole`, its table's key, once a change of it is one; else its distinct
 * keyed keys, by each one's text as an identity (core/text.ts TextsId): a keyed key's text holds a replicated row's
 * values, of any length, and V8 hashes a text past 16,383 units by its length alone, so a native Map of such texts would
 * be one chain.
 */
type TableChanges =
	| { readonly kind: "whole" }
	| {
			readonly kind: "keyed"
			readonly keys: TextsMap<Extract<RouteKey, { readonly kind: "keyed" }>>
	  }

const wholeTable: TableChanges = { kind: "whole" }

const migratedPending: Pending = { kind: "migrated" }

/** `pending` with the key `key` of a change: a key a table key or `migrated` subsumes adds nothing. */
const add = (pending: Pending, key: RouteKey): void => {
	if (pending.kind === "migrated") {
		return
	}
	const held = pending.tables.get(key.table)
	switch (key.kind) {
		case "table":
			pending.tables.set(key.table, wholeTable)
			return
		case "keyed": {
			if (held?.kind === "whole") {
				return
			}
			const keys = held === undefined ? new TextsMap<typeof key>() : held.keys
			keys.set(textsId([notificationText(key)]), key)
			if (held === undefined) {
				pending.tables.set(key.table, { kind: "keyed", keys })
			}
			return
		}
	}
}

/** The notifications of a transaction's pending changes, each once (Pending). */
const notificationsOf = (pending: Pending): ReadonlyArray<Notification> =>
	pending.kind === "migrated"
		? [migrated]
		: Arr.flatMap([...pending.tables], ([table, changes]): ReadonlyArray<Notification> =>
				changes.kind === "whole" ? [{ kind: "table", table }] : [...changes.keys.values()]
			)

/** One side of a row change as coverage reads it: the text of each column it says, by the column's position. */
type Side = ReadonlyMap<number, string>

/** A tuple's texts; a NULL and an unchanged TOASTed value say nothing, and are absent. */
const textsOf = (tuple: Tuple): Side =>
	new Map(
		Arr.flatMap(tuple, (cell, at) => (cell.kind === "text" ? [[at, cell.text] as const] : []))
	)

/** `side`'s replica identity's key columns alone, every other absent. */
const keyColumnsOf = (columns: ReadonlyArray<Column>, side: Side): Side =>
	new Map(Arr.filter([...side], ([at]) => columns[at]?.key === true))

/**
 * The row an update or a delete replaced, from its old image: a whole one says every column; one of the replica
 * identity's key columns says those alone, every other absent though sent as NULL.
 */
const replacedOf = (columns: ReadonlyArray<Column>, previous: OldImage): Side => {
	switch (previous.kind) {
		case "whole":
			return textsOf(previous.tuple)
		case "key":
			return keyColumnsOf(columns, textsOf(previous.tuple))
	}
}

/** The sides a row change carries, by its kind (see the header). */
const sidesOf = (
	columns: ReadonlyArray<Column>,
	message: Extract<Message, { readonly kind: "insert" | "update" | "delete" }>
): ReadonlyArray<Side> => {
	switch (message.kind) {
		case "insert":
			return [textsOf(message.next)]
		case "update": {
			const left = textsOf(message.next)
			const previous = message.previous
			return [
				left,
				previous.kind === "keptKey" ? keyColumnsOf(columns, left) : replacedOf(columns, previous)
			]
		}
		case "delete":
			return [replacedOf(columns, message.previous)]
	}
}

/** An open transaction: its xid, and the notifications its changes have made so far (Pending). */
interface OpenTransaction {
	readonly xid: number
	pending: Pending
}

/** The open transaction wrote the installation's migrations ledger: its every notification is `migrated`. */
const migrate = (open: OpenTransaction): void => {
	open.pending = migratedPending
}

/** The keys of one row change of `relation` (see the header), made in the open transaction `open`. */
const changeKeys = (
	open: OpenTransaction,
	relation: RelationRoutes,
	message: Extract<Message, { readonly kind: "insert" | "update" | "delete" }>
): void => {
	switch (relation.kind) {
		case "ledger":
			migrate(open)
			return
		case "unread":
			return
		case "whole":
			add(open.pending, { kind: "table", table: relation.table })
			return
		case "routed": {
			const table = relation.table
			for (const side of sidesOf(relation.columns, message)) {
				const cells = Arr.flatMap(
					relation.routes,
					({ column, position }): ReadonlyArray<RouteCell> => {
						const value = side.get(position)
						return value === undefined ? [] : [{ column, value }]
					}
				)
				add(
					open.pending,
					Arr.isReadonlyArrayNonEmpty(cells)
						? { kind: "keyed", table, cells }
						: { kind: "table", table }
				)
			}
			return
		}
	}
}

/**
 * Reads a replication stream's pgoutput messages, one at a time, in order, into its committed transactions (see the
 * header): each Relation message names a relation under `tables`, or a table of the ledger, `ledger`, until another
 * names it again, and each Commit answers the transaction it ends.
 */
export interface TransactionReader {
	readonly read: (
		message: Message
	) => Result.Result<DecodedTransaction | undefined, ChangesUnroutable>
}

/** A reader of one stream's messages (TransactionReader), from the stream's first message. */
export const transactionReader = (
	tables: LiveTables,
	ledger: ReadonlyArray<string>
): TransactionReader => {
	const relations = new Map<number, RelationRoutes>()
	/** Where the stream stands: between transactions, or inside the one it has begun. */
	const stream: {
		at: { readonly kind: "between" } | { readonly kind: "inside"; readonly open: OpenTransaction }
	} = { at: { kind: "between" } }
	const unroutable = (at: string) => Result.fail(new ChangesUnroutable({ at }))
	return {
		read: (message) => {
			if (message.kind === "relation") {
				relations.set(
					message.relation,
					ledger.includes(message.name)
						? ledgerRoutes
						: relationRoutes(tables, message.name, message.columns)
				)
				return Result.succeed(undefined)
			}
			if (message.kind === "skipped") {
				return Result.succeed(undefined)
			}
			const at = stream.at
			if (message.kind === "begin") {
				if (at.kind === "inside") {
					return unroutable("a transaction begun inside another")
				}
				stream.at = {
					kind: "inside",
					open: { xid: message.xid, pending: { kind: "changes", tables: new Map() } }
				}
				return Result.succeed(undefined)
			}
			if (at.kind === "between") {
				return unroutable(`a ${message.kind} outside a transaction`)
			}
			const { open } = at
			switch (message.kind) {
				case "commit":
					stream.at = { kind: "between" }
					return Result.succeed({
						xid: open.xid,
						endLsn: message.endLsn,
						notifications: notificationsOf(open.pending)
					})
				case "insert":
				case "update":
				case "delete": {
					const relation = relations.get(message.relation)
					if (relation === undefined) {
						return unroutable("a change of a relation never named")
					}
					changeKeys(open, relation, message)
					return Result.succeed(undefined)
				}
				case "truncate":
					for (const id of message.relations) {
						const relation = relations.get(id)
						if (relation === undefined) {
							return unroutable("a truncate of a relation never named")
						}
						switch (relation.kind) {
							case "ledger":
								migrate(open)
								break
							case "unread":
								break
							case "whole":
							case "routed":
								add(open.pending, { kind: "table", table: relation.table })
						}
					}
					return Result.succeed(undefined)
			}
		}
	}
}
