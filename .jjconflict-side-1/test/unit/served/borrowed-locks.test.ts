/**
 * statementsOf gives each ChangeSet variant the lock kinds its flight borrows (adapter/public/compile.ts CallStatements
 * `change` `locks`), read off the served write the runtime binds its lock placeholders from (runtime/write/flight.ts
 * ServedWrite `ranks`), so a consumer's test asks what a call borrows through the public door, never by decoding a
 * served file with the engine's internals. Before, CallStatements carried the advice and the statements alone, and
 * qti-pie's ledger test read a derived unit's lock (CatSectionEnd's `rows`) out of served/<login>.json.
 *
 * The box: den's census of Hour(at, bell), insert-only and in no declared unit, its negation at the inserted row's key
 * (sealed by the insert's arbitration, no lock) or at another (Hour's derived unit borrowed, BorrowLock `rows`), alone or
 * beside an insert of Tally in the declared unit Desk, compiled under its login's snapshot. 4 cases.
 *
 * Oracle: the runtime's reading of the served file compileServed serves, as DbLayer loads it: each lock kind a
 * placeholder of a variant's borrow statement names, once, ordered by the rank the runtime binds it to.
 *
 * Features: no lock, Hour's derived unit's lock, and that beside Desk's.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { borrowedBy, type Census, censusGen } from "#test/unit/served/borrowed-locks.fixtures.ts"

type Feature =
	| "no lock"
	| "a derived unit's rows lock"
	| "a derived unit's rows lock beside a unit's"

/** statementsOf's borrowed locks of each change variant are the ones the runtime binds, in the order it ranks them. */
export const statementsOfGivesEachChangeVariantTheLocksItsFlightBorrowsInTheOrderTheRuntimeRanksThem =
	property.exhaust(finite(censusGen), {
		box: "den's census of Hour, in no declared unit, negated at the inserted row's key or another, alone or beside an insert of Tally in unit Desk, compiled under its snapshot",
		needs: {},
		situations: [
			"no lock",
			"a derived unit's rows lock",
			"a derived unit's rows lock beside a unit's"
		] satisfies ReadonlyArray<Feature>,
		check: (_, c: Case<Feature>) => (census: Census) =>
			Effect.gen(function* () {
				const by = yield* borrowedBy(census)
				const locks = by.runtime.flat()
				const rows = Arr.some(locks, (l) => l.kind === "rows" && l.relation === "Hour")
				c.note(
					!rows
						? "no lock"
						: locks.length > 1
							? "a derived unit's rows lock beside a unit's"
							: "a derived unit's rows lock"
				)
				assert.equal(
					rows,
					census.negated === "another key of the relation",
					"the census borrows Hour's derived unit exactly where it negates Hour at another key"
				)
				assert.deepEqual(
					by.statementsOf,
					by.runtime,
					"each change variant's locks by statementsOf are the runtime's, in its order"
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the lock kinds each variant's borrow statement's placeholders name in the served file compileServed serves, ordered by the rank the runtime binds each to"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/statements.ts",
				original:
					"\tchange.program.ranks.toSorted((a, b) => Number(a.rank - b.rank)).map((r) => r.lock)\n",
				replacement: "\t[] as ReadonlyArray<BorrowLock>\n",
				why: "A change variant borrows nothing by statementsOf, as before CallStatements carried locks: the census negating Hour at another key borrows Hour's derived unit at runtime, and the property fails."
			},
			{
				file: "packages/engine/src/program/statements.ts",
				original:
					"\tchange.program.ranks.toSorted((a, b) => Number(a.rank - b.rank)).map((r) => r.lock)\n",
				replacement:
					"\tchange.program.ranks.toSorted((a, b) => Number(b.rank - a.rank)).map((r) => r.lock)\n",
				why: "The locks in the reverse of their ranks: the census beside its tally borrows Hour's derived unit and Desk, which the runtime takes in rank order, and the property fails."
			}
		]
	})
