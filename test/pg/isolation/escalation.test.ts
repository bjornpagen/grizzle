/**
 * The borrow function against PostgreSQL 19 (write/borrow/function.ts __borrow): every kind a call borrows keys of
 * takes its own lock shared before its keys, unless its water-fill escalates it, its own lock exclusive alone: the
 * fewest kinds, the largest first, only until the rest fit the call's budget; a kind its transaction holds shared is never escalated, and one it
 * holds exclusive covers every key of it, so a later borrow of the transaction, its judge's, takes none of its keys
 * again; so no call holds more than its budget of the server's lock table, which holds max_locks_per_transaction
 * entries for every backend, and however many calls run at once none runs out of it (53200); and a call sized by
 * bulkKeys (adapter/migrate/locks.ts), a loader's bound, takes its kinds shared, and one more key escalates.
 *
 * A case (escalation.fixtures.ts EscalationCase) draws a budget, max_locks_per_transaction less the reserve the function
 * is handed; a first call's borrows of keys of a first kind, none, a few, around its share or a bulk call's thousands,
 * all shared, all exclusive or drawn one by one, and of another kind; a second call sent while the first holds its
 * locks, a small call's one key of the first kind; and, drawn, the
 * first call's transaction borrowing again, all its keys past its budget or its first key alone, as its judge does at
 * COMMIT.
 *
 * Oracle: specification, the borrow function's claim (write/borrow/function.ts): the first call holds, of each kind it
 * borrows keys of, its own lock shared and its keys, but for the kinds the water-fill escalates, each its own lock
 * exclusive alone: while the kinds' keys and own locks pass the budget, the one of the most keys, the first on a tie; it records the count it took; the second call, by the same rule, holds its locks below the first that conflicts
 * with the first call's and waits for that one, a kind's shared lock waiting on its exclusive one, then holds them all
 * once the first commits; and a later borrow of the first
 * transaction holds what it held, never escalating a kind it holds shared, never taking a key of a kind it holds
 * exclusive.
 *
 * Features: a call past its budget taking its kind exclusive alone, one within it taking its kind shared before its
 * keys, a bulk call of thousands of keys holding one lock of its kind, a kind borrowed shared and exclusive past its
 * budget taken exclusive once, two kinds sharing one budget, a small call waiting on an escalated kind, one waiting on a
 * key a call within its budget holds, and one beside a call within its budget; a later borrow keeping a kind held
 * shared, and one taking nothing of a kind held exclusive; a call of exactly bulkKeys' keys, and of one more; the larger
 * kind escalated with the smaller keeping its keys, and the second kind escalated first where it is the larger.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import {
	type EscalationFeature,
	escalationCases,
	escalationTemplate,
	runEscalation
} from "#test/pg/isolation/escalation.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A call holds at most its budget of the lock table: the fewest kinds escalated, the largest first, each its own lock exclusive alone; every other kind its own lock shared before its keys, as many as bulkKeys states; a later borrow takes nothing a kind held exclusive covers; and a small call waits on what conflicts. */
export const aCallHoldsAtMostItsBudgetOfTheLockTableEscalatingTheFewestKindsLargestFirstAndALaterCallWaitsOnWhatConflicts =
	property.explore(escalationCases, {
		needs: { fresh: Substrate.fresh(escalationTemplate) },
		situations: [
			"a call past its budget taking its kind exclusive alone",
			"a call within its budget taking its kind shared before its keys",
			"a bulk call of thousands of keys holding one lock of its kind",
			"a kind borrowed shared and exclusive past its budget taken exclusive once",
			"two kinds sharing one budget",
			"a small call waiting on an escalated kind",
			"a small call waiting on a key a call within its budget holds",
			"a small call beside a call within its budget",
			"a later borrow past its budget keeping a kind its transaction holds shared",
			"a later borrow of a key of a kind its transaction holds exclusive taking nothing",
			"a call of bulkKeys' keys taking its kind shared",
			"a call one key past bulkKeys taking its kind exclusive",
			"the larger kind escalated, the smaller keeping its keys",
			"the second kind escalated first, the larger"
		] satisfies ReadonlyArray<Reached<EscalationFeature>>,
		check:
			({ fresh }, c: Case<EscalationFeature>) =>
			(drawn) =>
				Effect.gen(function* () {
					const {
						substrate,
						value: { installed }
					} = yield* fresh
					const run = yield* Effect.provideService(
						runEscalation(installed, drawn),
						Substrate,
						substrate
					)
					for (const f of run.features) {
						c.note(f)
					}
					if (Arr.isReadonlyArrayNonEmpty(run.problems)) {
						return yield* Effect.die(
							new Error(`${Arr.join(run.problems, "\n")}\nin ${Formatter.format(drawn)}`)
						)
					}
				}).pipe(Effect.scoped),
		oracle: {
			kind: "specification",
			name: "the borrow function's claim: the fewest kinds escalated, the largest first, each its own lock exclusive alone, every other kind its own lock shared before its keys, a kind held shared never escalated and one held exclusive covering its keys, at most the budget, bulkKeys its keys before it escalates, its recorded count what it took, and a second call waiting on the first lock that conflicts"
		},
		budget: { floor: 1, steered: 80 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/borrow/function.ts",
				original: "\t\t[not(col(q.decided, c.owned)), not(col(q.decided, c.escalated))]\n",
				replacement: "\t\t[not(col(q.decided, c.escalated))]\n",
				why: "A later borrow takes the keys of a kind its transaction escalated: a judge at COMMIT holds a lock table entry for each key its flight's kind lock covered already, and may escalate its other kinds for the room they take."
			},
			{
				file: "packages/engine/src/write/borrow/function.ts",
				original:
					"\t\t\t\t\t\t\ttarget(or([among(kindRef, sharedSoFar), among(kindRef, ownedSoFar)])),\n",
				replacement: "\t\t\t\t\t\t\ttarget(among(kindRef, ownedSoFar)),\n",
				why: "A later borrow escalates a kind its flight took shared: two transactions holding it shared each wait for the other's shared lock to take it exclusive, a deadlock the lock order never forbids."
			},
			{
				file: "packages/engine/src/write/borrow/function.ts",
				original: "\t\t[cteRefAs(q.decided, q.decided)],\n\t\t[]\n\t)\n",
				replacement:
					"\t\t[cteRefAs(q.decided, q.decided)],\n\t\t[or([col(q.decided, c.owned), col(q.decided, c.escalated)])]\n\t)\n",
				why: "A call takes its keys with no lock of their kind: a call that escalates the kind runs beside a call writing one of its keys, its exclusive lock covering keys another call holds."
			},
			{
				file: "packages/engine/src/write/borrow/function.ts",
				original: "\t\t\ttarget(or([col(q.decided, c.owned), col(q.decided, c.escalated)])),\n",
				replacement: "\t\t\ttarget(col(q.decided, c.owned)),\n",
				why: "A call past its budget takes its kind's lock shared in place of its keys: a small writer of one of them takes the kind's lock shared too and writes beside it."
			},
			{
				file: "packages/engine/src/write/borrow/function.ts",
				original: "\t\t[not(col(q.decided, c.owned)), not(col(q.decided, c.escalated))]\n",
				replacement: "\t\t[not(col(q.decided, c.owned))]\n",
				why: "A call takes every key of an escalated kind beside its kind's lock: a bulk call holds a lock for each of its thousands of keys, and two of them exhaust the server's lock table (53200)."
			},
			{
				file: "packages/engine/src/write/borrow/function.ts",
				original:
					'\t\t\ttarget(recorded(borrowedSettings.held, binary("+", heldSoFar, col(q.borrow, c.count)))),\n',
				replacement: "\t\t\ttarget(recorded(borrowedSettings.held, heldSoFar)),\n",
				why: "A borrow records no locks held: the transaction's next borrow, its judge's, sizes its room as though the flight held none, and the two pass max_locks_per_transaction together."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/locks.ts",
				original:
					"\t\t\t\t\tmaxLocksPerTransaction - locks.reserve - otherKeys - (locks.bulk.length - 1) - 1\n",
				replacement:
					"\t\t\t\t\tmaxLocksPerTransaction - locks.reserve - otherKeys - (locks.bulk.length - 1)\n",
				why: "A loader sized by bulkKeys puts one key past the bound in each call: the borrow function takes the kind's lock exclusive, and the loader's parallel calls wait on each other one at a time."
			},
			{
				file: "packages/engine/src/write/borrow/function.ts",
				original:
					"\t\tover: windowOf([open], [asc(col(q.kinds, c.keys)), desc(col(q.kinds, c.first))])\n",
				replacement:
					"\t\tover: windowOf([open], [desc(col(q.kinds, c.keys)), desc(col(q.kinds, c.first))])\n",
				why: "The fill keeps the largest kinds and escalates the smallest: a call whose second kind holds most of its keys escalates the first, a smaller one, and then the second too, two kinds exclusive where one would fit the rest."
			},
			{
				file: "packages/engine/src/write/borrow/function.ts",
				original:
					'\t\t\t\t\t\ttarget(and([open, not(le(binary("+", keptUpTo, openKinds), room))]))\n',
				replacement: "\t\t\t\t\t\ttarget(and([open, not(le(keptUpTo, room))]))\n",
				why: "The fill counts the kinds' keys without their own locks: a call of exactly the room's keys takes them all beside the kinds' locks, past max_locks_per_transaction by one entry a kind."
			}
		]
	})
