/**
 * What a paged read's order asks an index for, as this oracle models it, independently of the compiler's own cut
 * (logical/order.ts keyedPrefix), which it tests: the order's shortest prefix that holds a key of the read's rows
 * (`keyedPrefix`), every key after it ordering nothing, since no two rows tie on it. A page seek over that prefix needs a
 * B-tree entry of its columns, which representability's lookupEntry judges (schema/representability.ts), as the plan
 * model's own entries are judged against nbtree's BTMaxItemSize: a text of no byte bound in it is no entry's.
 */

import { Array as Arr, Option } from "effect"
import { datumBound, lookupEntry } from "#compiler/schema/representability.ts"
import { fieldDescOf } from "#test/support/oracle/gen/domain.ts"
import { keysOf } from "#test/support/oracle/public/delivery.ts"
import type { OrderKey, ProgramCase, Root } from "#test/support/oracle/public/program.ts"

/**
 * The keys of a root's rows, each the names of the heading's columns it holds, as the program language proves them:
 * the whole heading, every root's rows being a set; and for a root of one rule matching one source and folding none,
 * each key of that source (delivery.ts keysOf) every field of which the rule binds to a variable its head delivers.
 */
const rootKeys = (root: Root): ReadonlyArray<ReadonlySet<string>> => {
	const whole = new Set(Arr.map(root.heading, (c) => c.name))
	const [arm, ...more] = root.arms
	const [match, ...joined] = arm.matches
	if (more.length > 0 || joined.length > 0) {
		return [whole]
	}
	if (Arr.some(arm.head, (h) => h.kind === "count" || h.kind === "fold")) {
		return [whole]
	}
	/** The heading column a variable bound to `field` is delivered as, none where the head leaves it out. */
	const delivered = (field: string): Option.Option<string> =>
		Option.flatMap(
			Arr.findFirst(match.bindings, (b) => b.field.name === field),
			(b) =>
				b.operand.kind === "var"
					? Option.map(
							Arr.findFirst(
								arm.head,
								(h) => h.kind === "var" && b.operand.kind === "var" && h.var.id === b.operand.var.id
							),
							(h) => h.name
						)
					: Option.none()
		)
	const keyed = Arr.flatMap(keysOf(match.source), (key) => {
		const columns = Arr.map(key, (field) => delivered(field.name))
		return Arr.every(columns, Option.isSome) ? [new Set(Arr.flatMap(columns, Option.toArray))] : []
	})
	return [whole, ...keyed]
}

/** The shortest prefix of `order` whose columns hold one of `keys`, the whole order where none does. */
const keyedPrefix = (
	order: Arr.NonEmptyReadonlyArray<OrderKey>,
	keys: ReadonlyArray<ReadonlySet<string>>
): Arr.NonEmptyReadonlyArray<OrderKey> => {
	const holds = (prefix: ReadonlyArray<OrderKey>): boolean => {
		const names = new Set(Arr.map(prefix, (k) => k.column.name))
		return Arr.some(keys, (key) => Arr.every([...key], (name) => names.has(name)))
	}
	const at = Arr.findFirstIndex(
		Array.from({ length: order.length }, (_, i) => i + 1),
		(n) => holds(order.slice(0, n))
	)
	return Option.match(at, {
		onNone: () => order,
		onSome: (i) => [order[0], ...order.slice(1, i + 1)]
	})
}

/** Whether a B-tree entry holds the columns of `prefix` in its order, each its column type's widest datum. */
const entryHolds = (prefix: Arr.NonEmptyReadonlyArray<OrderKey>): boolean =>
	lookupEntry(
		Arr.map(prefix, (k) => ({
			name: k.column.name,
			datum: datumBound(fieldDescOf(k.column.type)),
			nullable: false,
			role: "order" as const
		}))
	).ok

/**
 * Whether one of `c`'s paged reads asks a page seek no B-tree entry holds: its order's keyed prefix (`keyedPrefix`,
 * over `rootKeys`) holds a column lookupEntry refuses, a text of no byte bound or an entry past BTMaxItemSize, which
 * grizzle refuses as UnrepresentableKey. Each column's descriptor is the one the generator declares it with (gen/domain.ts
 * fieldDescOf), the oracle's own.
 */
export const seekUnrepresentable = (c: ProgramCase): boolean =>
	Arr.some(c.reads, (read) => {
		if (read.kind !== "query" || read.query.delivery.kind !== "ordered") {
			return false
		}
		const prefix = keyedPrefix(read.query.delivery.order, rootKeys(read.query))
		return !entryHolds(prefix)
	})
