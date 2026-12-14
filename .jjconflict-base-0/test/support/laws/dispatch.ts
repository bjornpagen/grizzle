/**
 * What a dispatch property reads beside its own schema (pg/laws/rule-dispatch, pg/laws/row-dispatch): a case is one
 * session's transactions, each the writes it makes, drawn from the property's own roster of writes; the rows seeded for
 * each transaction's writes; and the stored tables the session holds ACCESS SHARE on, which a statement takes on every
 * table it reads until its transaction ends, compared as sets of names.
 */

import { array, type Gen, subset } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Formatter, Order } from "effect"
import { quoteString } from "#compiler/core/text.ts"
import type { RawSession } from "#test/support/substrate/session.ts"

/** The most transactions a case runs in its one session. */
const transactionsAtMost = 3

/** Each transaction's place in a case, 0 to `transactionsAtMost` - 1: each place's rows are seeded for its writes. */
export const transactionPlaces: ReadonlyArray<number> = Array.from(
	{ length: transactionsAtMost },
	(_, t) => t
)

/** A case: its session's transactions in order, each the writes of `ops` it makes, at least one. */
export interface Writes<Op extends string> {
	readonly transactions: ReadonlyArray<ReadonlyArray<Op>>
}

/** The cases over `ops`: one to `transactionsAtMost` transactions, each of one to four distinct writes. */
export const writesOver =
	<Op extends string>(ops: ReadonlyArray<Op>): Gen<Writes<Op>> =>
	(s) => ({
		transactions: s.draw(
			array(subset(ops, { min: 1, max: 4 }), { min: 1, max: transactionsAtMost })
		)
	})

/** A VALUES list of `values`, each a row's text. */
export const rowList = (values: ReadonlyArray<string>): string => Arr.join(values, ", ")

/** The sorted text of a set of names, for a report. */
export const listed = (names: Iterable<string>): string =>
	Formatter.format(Arr.sort([...names], Order.String))

/** Whether two sets of names hold the same names. */
export const sameSet = (x: ReadonlySet<string>, y: ReadonlySet<string>): boolean =>
	x.size === y.size && Arr.every([...x], (n) => y.has(n))

/** The tables of `tables`, each by its qualified name, the session holds ACCESS SHARE on, read in their order. */
export const accessShareHeld = (session: RawSession, tables: ReadonlyArray<string>) =>
	Effect.gen(function* () {
		const held = new Set<string>()
		for (const table of tables) {
			const [[locks] = []] = yield* session.values(
				`SELECT EXISTS (SELECT FROM pg_catalog.pg_locks WHERE pid = pg_catalog.pg_backend_pid() AND locktype = 'relation' AND mode = 'AccessShareLock' AND relation = ${quoteString(table)}::pg_catalog.regclass)`,
				[]
			)
			if (locks === true) {
				held.add(table)
			}
		}
		return held
	})
