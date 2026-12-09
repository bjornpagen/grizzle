/**
 * A call's borrows against PostgreSQL 19 (write/borrow: lock.ts lockId, statement.ts borrowQuery, function.ts): one
 * statement takes every lock a call borrows, each once at the strongest mode it is borrowed at, in the order of the
 * locks' ids, by the installation's borrow function, which every role executes. A lock's id is its kind's rank field,
 * as wide as the installation's lock kinds need, above a digest of its kind's name and its key's values under equality,
 * read under no session setting, so equal keys of any spelling, borrowed from a session of any settings, share one
 * lock, keys whose texts run together alike do not, and every lock of a kind of a lower rank comes first, however many
 * kinds the order holds.
 *
 * A race (borrows.fixtures.ts BorrowRace) draws a lock order over seven kinds of the box (a unit keyed by two texts, one
 * keyed by a numeric, one by a float, one by a date, one by a bytea, one by a money, and a series' lock of no key),
 * behind a drawn number of the installation's other kinds, among them numbers that put the box's kinds astride 128 and
 * 256 kinds, and two to four calls, each borrowing one to five locks of them, shared or exclusive; begins each call's
 * session READ COMMITTED as the installation's role, under a served session's settings or under a drawn DateStyle,
 * bytea_output, extra_float_digits and lc_monetary, as a direct writer may set them; sends each call's borrow statement
 * in a drawn order while every call before it holds what it was granted and waits for the rest; and ends the sessions
 * in a drawn order, each committing or rolling back as drawn. Each lock's id the model reads is computed once, under a
 * served session's settings, so a call whose session computes another for an equal key holds what the model does not.
 *
 * Oracle: specification, the lock plan's claim (docs/errors-and-concurrency.md "READ COMMITTED writes"): two borrows take one lock exactly where
 * their kinds and key values under equality are one, a lower rank's every id is below a higher one's, and a call takes
 * its locks in id order, so where it waits it holds exactly its locks below the first that conflicts with a lock another
 * session holds or waits for, at their strongest modes, and once through it holds all of them; no call ever deadlocks.
 * Taking locks in one global order is what makes deadlock impossible: a waiter holds only locks below the one it waits
 * for, so no cycle of waits closes.
 *
 * Features: a waiter holding the locks below its wait, a shared borrow beside a shared holder, an exclusive one waiting
 * on a shared holder, a shared one queued behind a waiting exclusive one, one key by two spellings in one call, two keys
 * whose texts run together alike in one call, one lock borrowed shared and exclusive in one call, the series' lock, a
 * key borrowed from a session whose settings print it otherwise, and a lock order of more than 128 kinds.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { steered } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import {
	aimedBorrowRaces,
	type BorrowFeature,
	borrowsTemplate,
	runRace
} from "#test/pg/isolation/borrows.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A call takes its locks in the order of their ids, each once at the strongest mode it borrows it at, equal keys of any spelling sharing one lock, so a waiter holds only the locks below the one it waits for and no calls deadlock. */
export const aCallTakesItsLocksInTheOrderOfTheirIdsEachOnceAtTheStrongestModeItBorrowsItAtEqualKeysOfAnySpellingSharingOneLockSoAWaiterHoldsOnlyTheLocksBelowTheOneItWaitsForAndNoCallsDeadlock =
	property.explore(steered(aimedBorrowRaces), {
		needs: { fresh: Substrate.fresh(borrowsTemplate) },
		situations: [
			"a call waiting while it holds the locks below the one it waits on",
			"a shared borrow beside a shared holder",
			"an exclusive borrow waiting on a shared holder",
			"a shared borrow queued behind a waiting exclusive one",
			"one key by two spellings in one call",
			"two keys whose texts run together alike in one call",
			"one lock borrowed shared and exclusive in one call",
			"the series' lock",
			"a key borrowed from a session whose settings print it otherwise",
			"a lock order of more than 128 kinds"
		] satisfies ReadonlyArray<Reached<BorrowFeature>>,
		check:
			({ fresh }, c: Case<BorrowFeature>) =>
			(race) =>
				Effect.gen(function* () {
					const {
						substrate,
						value: { installed }
					} = yield* fresh
					const run = yield* Effect.provideService(runRace(installed, race), Substrate, substrate)
					for (const f of run.features) {
						c.note(f)
					}
					if (Arr.isReadonlyArrayNonEmpty(run.problems)) {
						return yield* Effect.die(
							new Error(`${Arr.join(run.problems, "\n")}\nin ${Formatter.format(race)}`)
						)
					}
				}).pipe(Effect.scoped),
		oracle: {
			kind: "specification",
			name: "the lock plan's claim: equal keys under equality share one lock and no others do, a lower rank's ids come first, a call takes its locks in id order at their strongest modes, so a waiter holds exactly its locks below the first that conflicts with another session's held or awaited lock, and once through holds them all; no call deadlocks"
		},
		budget: { floor: 1, steered: 8 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/borrow/lock.ts",
				original: '\t\t\treturn text(call("trim_scale", [x]))',
				replacement: "\t\t\treturn text(x)",
				why: "A numeric key's image keeps its scale: 1.0 and 1.00, one value, take two locks, so two calls that borrow one unit by them never wait on each other."
			},
			{
				file: "packages/engine/src/write/borrow/lock.ts",
				original:
					"\timage: imageOf(expr, type, codes, (x, carrier) => floatBits(canonicalForm(x, carrier), carrier))",
				replacement: "\timage: imageOf(expr, type, codes, floatBits)",
				why: "A float key's image keeps its zero's sign: -0 and 0, one value, take two locks."
			},
			{
				file: "packages/engine/src/write/borrow/lock.ts",
				original: '\t\t(acc, key) => binary("||", acc, lengthPrefixed(key.image)),',
				replacement: '\t\t(acc, key) => binary("||", acc, key.image),',
				why: "A key's parts run together unprefixed: (a, bc) and (ab, c), two keys, take one lock."
			},
			{
				file: "packages/engine/src/write/borrow/lock.ts",
				original: "\treturn (2n * BigInt(rank) + 1n) << (62n - bits)",
				replacement: "\treturn BigInt(rank) << 56n",
				why: "The rank is one byte above the digest again: a rank of 128 sets the sign bit and one of 256 shifts out, so in an order of more than 128 kinds a kind of a lower rank's lock may have a higher id than a higher kind's, and a call takes them out of the lock order."
			},
			{
				file: "packages/engine/src/write/borrow/lock.ts",
				original: '\t\t\treturn sent("date_send", x)',
				replacement: "\t\t\treturn text(x)",
				why: "A date key's image is its text, which DateStyle moves: a session of another DateStyle takes another lock for one date, and excludes no served writer of it."
			},
			{
				file: "packages/engine/src/write/borrow/lock.ts",
				original: '\t\tcase "sha256":\n\t\t\treturn hex(x)',
				replacement: '\t\tcase "sha256":\n\t\t\treturn text(x)',
				why: "A bytea key's image is its text, which bytea_output moves: a session of the escape output takes another lock for one value."
			},
			{
				file: "packages/engine/src/write/borrow/lock.ts",
				original:
					'const floatBits = (x: Expr, carrier: "float4" | "float8"): Expr => text(floatImage(x, carrier))',
				replacement: 'const floatBits = (x: Expr, _carrier: "float4" | "float8"): Expr => text(x)',
				why: "A float key's image is its text, which extra_float_digits moves: a session of few float digits prints 1.5 as 2 and takes another lock for it."
			},
			{
				file: "packages/engine/src/write/borrow/statement.ts",
				original: '\t\torderBy: [{ expr: col(locks, id), direction: "ASC" }]',
				replacement: '\t\torderBy: [{ expr: col(locks, id), direction: "DESC" }]',
				why: "The borrow statement hands the function its locks in descending id order: a waiter holds locks above the one it waits for, the order every call shares is lost, and two calls may wait on each other."
			},
			{
				file: "packages/engine/src/write/borrow/statement.ts",
				original: '\t\t\t\ttarget(call("bool_or", [col(each, exclusive)])),',
				replacement: '\t\t\t\ttarget(call("bool_and", [col(each, exclusive)])),',
				why: "A lock a call borrows shared and exclusive is taken at the weaker mode, shared, where its exclusive borrow excludes every other holder."
			},
			{
				file: "packages/engine/src/write/borrow/function.ts",
				original: '\t\t\t\t\t\t\tresult: call("pg_advisory_xact_lock", [atWalk(idsParam)])',
				replacement:
					'\t\t\t\t\t\t\tresult: call("pg_advisory_xact_lock_shared", [atWalk(idsParam)])',
				why: "The borrow function takes an exclusive borrow's lock shared: two calls that borrow one unit exclusively hold it at once."
			},
			{
				file: "packages/engine/src/write/borrow/function.ts",
				original: '\t\t\t\t\t\torderBy: [asc(col("r1", "c1"))]',
				replacement: '\t\t\t\t\t\torderBy: [{ expr: col("r1", "c1"), direction: "DESC" }]',
				why: "The borrow function walks its locks from the last subscript to the first, against the order the statement hands them in."
			}
		]
	})
