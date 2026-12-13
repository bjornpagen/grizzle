import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { type TextsId, TextsMap } from "#compiler/core/text.ts"
import type { ListChange } from "#compiler/live/events.ts"
import { formOf, type KeyFields, keyOf, type RowKey } from "#compiler/live/key.ts"

/** One row of a read's value, `held` at its key: its key, the key's form, and the row. */
export interface Entry<Row> {
	readonly kind: "held"
	readonly key: RowKey
	readonly form: TextsId
	readonly row: Row
}

/** That a read's value holds no row at the key whose form a lookup names (KeyedList at): the form, `unheld`. */
export interface Unheld {
	readonly kind: "unheld"
	readonly form: TextsId
}

/** What a read's value holds at a key's form: the row's entry, `held`, or the form `unheld` where no row has the key. */
export type EntryAt<Row> = Entry<Row> | Unheld

/**
 * A read's value's ends, in its order: `empty`, a value with no row; or `rows`, its first entry and its last, one entry
 * for a value of one row. Each is read in constant time, so a keyset page's next anchor is its `last` key.
 */
export type Ends<Row> =
	| { readonly kind: "empty" }
	| { readonly kind: "rows"; readonly first: Entry<Row>; readonly last: Entry<Row> }

/** The ends of a value with no row. */
const emptyEnds: Ends<never> = Object.freeze({ kind: "empty" })

/** An entry as its value links it into order, which only the value that holds it changes, before it is shared. */
interface Node<Row> extends Entry<Row> {
	prev: Place<Row>
	next: Place<Row>
}

/**
 * A value's ring: the place before its first entry and after its last, so every entry has a place on each side and a
 * value with no row is its ring alone.
 */
class Ring<Row> {
	readonly kind = "ring"
	prev: Place<Row> = this
	next: Place<Row> = this
}

/** A place in a value's order: its ring, or an entry. */
type Place<Row> = Ring<Row> | Node<Row>

/**
 * A read's value: its rows by key (keyOf under its key fields), in the read's order, its key's where it states none. A
 * value is never changed once shared: applying changes to it answers a new value (applying), so a caller may hold every
 * value it was given.
 */
export class KeyedList<Row extends object> implements Iterable<Row> {
	readonly fields: KeyFields
	readonly #nodes = new TextsMap<Node<Row>>()
	readonly #ring = new Ring<Row>()

	private constructor(fields: KeyFields) {
		this.fields = fields
	}

	/** The value with no row, keyed by `fields`. */
	static empty<Row extends object>(fields: KeyFields): KeyedList<Row> {
		return new KeyedList<Row>(fields)
	}

	/**
	 * The value keyed by `fields` holding `rows`, in their order: a run's rows, which its key keys, so two rows of one
	 * key are a defect of the key the served file names.
	 */
	static of<Row extends object>(fields: KeyFields, rows: Iterable<Row>): KeyedList<Row> {
		const value = new KeyedList<Row>(fields)
		for (const row of rows) {
			const key = keyOf(fields, row)
			const form = formOf(key)
			if (value.#nodes.has(form)) {
				defect("a read delivered two rows of one key: its served key fields are no key")
			}
			value.#link(
				{ kind: "held", key, form, row, prev: value.#ring, next: value.#ring },
				value.#ring.prev
			)
		}
		return value
	}

	get size(): number {
		return this.#nodes.size
	}

	/** The entry whose key has the form `form`, held, or the form unheld where no row's does. */
	at(form: TextsId): EntryAt<Row> {
		return this.#nodes.get(form) ?? { kind: "unheld", form }
	}

	/** The value's first entry and its last (Ends), each in constant time. */
	get ends(): Ends<Row> {
		const first = this.#ring.next
		const last = this.#ring.prev
		return first.kind === "held" && last.kind === "held" ? { kind: "rows", first, last } : emptyEnds
	}

	/**
	 * Every entry, in order.
	 *
	 * @yields each entry, in order
	 */
	*entries(): IterableIterator<Entry<Row>> {
		for (let node = this.#ring.next; node.kind === "held"; node = node.next) {
			yield node
		}
	}

	/**
	 * The value as JSON reads it: its rows, in its order, so `JSON.stringify(value)` and `Response.json(value)` send the
	 * array of its rows, never the list's own members.
	 */
	toJSON(): ReadonlyArray<Row> {
		return [...this]
	}

	*[Symbol.iterator](): IterableIterator<Row> {
		for (let node = this.#ring.next; node.kind === "held"; node = node.next) {
			yield node.row
		}
	}

	/**
	 * This value with `changes` applied in order, a new value: a remove takes its key's row out, where there is one; an
	 * upsert places its row after the row of its `after` key, first for null, the row of its key moved there if present.
	 * An `after` no row of the value has, or the upserted row's own, is a defect of the stream.
	 */
	applying(changes: Iterable<ListChange<Row>>): KeyedList<Row> {
		const value = new KeyedList<Row>(this.fields)
		for (let node = this.#ring.next; node.kind === "held"; node = node.next) {
			value.#link({ ...node, prev: value.#ring, next: value.#ring }, value.#ring.prev)
		}
		for (const change of changes) {
			switch (change._tag) {
				case "remove":
					value.#remove(formOf(change.key))
					break
				case "upsert":
					value.#place(change.row, change.after)
					break
			}
		}
		return value
	}

	/** Links `node` after `prev`, first where `prev` is the ring, and indexes it. */
	#link(node: Node<Row>, prev: Place<Row>): void {
		const next = prev.next
		node.prev = prev
		node.next = next
		prev.next = node
		next.prev = node
		this.#nodes.set(node.form, node)
	}

	/** Unlinks `node` and drops its index. */
	#unlink(node: Node<Row>): void {
		node.prev.next = node.next
		node.next.prev = node.prev
		this.#nodes.delete(node.form)
	}

	#remove(form: TextsId): void {
		const node = this.#nodes.get(form)
		if (node !== undefined) {
			this.#unlink(node)
		}
	}

	#place(row: Row, after: RowKey | null): void {
		const key = keyOf(this.fields, row)
		const form = formOf(key)
		this.#remove(form)
		const prev =
			after === null
				? this.#ring
				: (this.#nodes.get(formOf(after)) ??
					defect("an upsert follows a key its value does not hold"))
		this.#link({ kind: "held", key, form, row, prev: this.#ring, next: this.#ring }, prev)
	}
}
