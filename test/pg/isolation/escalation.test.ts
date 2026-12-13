/**
 * The borrow function against PostgreSQL 19 (write/borrow/function.ts __borrow): every kind a call borrows keys of
 * takes its own lock shared before its keys where they fit its share of the call's budget, else its own lock exclusive
 * alone; a kind handed whole is taken in its mode; a kind its transaction holds shared is never escalated, and one it
 * holds exclusive covers every key of it, so a later borrow of the transaction, its judge's, takes none of its keys
 * again; so no call holds more than its budget of the server's lock table, which holds max_locks_per_transaction
 * entries for every backend, and however many calls run at once none runs out of it (53200); and a load apply that takes
 * a kind whole and exclusive waits for every call holding a key of it.
 *
 * A case (escalation.fixtures.ts EscalationCase) draws a budget, max_locks_per_transaction less the reserve the function
 * is handed; a first call's borrows of keys of a first kind, none, a few, around its share or a bulk call's thousands,
 * all shared, all exclusive or drawn one by one, and of another kind; a second call sent while the first holds its
 * locks, a small call's one key of the first kind or a load apply's borrow of the first kind whole; and, drawn, the
 * first call's transaction borrowing again, all its keys past its budget or its first key alone, as its judge does at
 * COMMIT.
 *
 * Oracle: specification, the borrow function's claim (write/borrow/function.ts): the first call holds, of each kind of
 * the k it borrows keys of, its own lock shared and its n keys where `(n + 1) × k <= budget`, else its own lock exclusive
 * alone; it records the count it took; the second call, by the same rule, holds its locks below the first that conflicts
 * with the first call's and waits for that one, a kind's shared lock waiting on its exclusive one and a whole kind's
 * exclusive lock on its shared one, then holds them all once the first commits; and a later borrow of the first
 * transaction holds what it held, never escalating a kind it holds shared, never taking a key of a kind it holds
 * exclusive.
 *
 * Features: a call past its budget taking its kind exclusive alone, one within it taking its kind shared before its
 * keys, a bulk call of thousands of keys holding one lock of its kind, a kind borrowed shared and exclusive past its
 * budget taken exclusive once, two kinds sharing one budget, a small call waiting on an escalated kind, one waiting on a
 * key a call within its budget holds, and one beside a call within its budget; a load apply waiting on a call that holds
 * keys of its kind, and one taking a kind no call holds; a later borrow keeping a kind held shared, and one taking
 * nothing of a kind held exclusive; and a call of exactly its share's most keys, and of one more.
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

/** A call holds at most its budget of the lock table: past its share, a kind's own lock exclusive alone; within it, the kind's lock shared before its keys; a later borrow takes nothing a kind held exclusive covers; and a small call or a load apply waits on what conflicts. */
export const aCallHoldsAtMostItsBudgetOfTheLockTableEachKindExclusiveAlonePastItsShareAndSharedBeforeItsKeysWithinItAndALaterCallOrLoadApplyWaitsOnWhatConflicts =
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
			"a load apply waiting on a call that holds keys of its kind",
			"a load apply taking a kind no call holds",
			"a later borrow past its budget keeping a kind its transaction holds shared",
			"a later borrow of a key of a kind its transaction holds exclusive taking nothing",
			"a call of its budget's most keys taking its kind shared",
			"a call one key past its budget taking its kind exclusive"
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
			name: "the borrow function's claim: each kind's own lock exclusive alone past its share of the budget, shared before its keys within it, a kind handed whole taken in its mode, a kind held shared never escalated and one held exclusive covering its keys, at most the budget, its recorded count what it took, and a second call or a load apply waiting on the first lock that conflicts"
		},
		budget: { floor: 1, steered: 80 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/borrow/function.ts",
				original: "\t\t\t\t\tamong(kindAt, v(vars.owned.name)),\n",
				replacement: "",
				why: "A later borrow takes the keys of a kind its transaction escalated: a judge at COMMIT holds a lock table entry for each key its flight's kind lock covered already, and may escalate its other kinds for the room they take."
			},
			{
				file: "packages/engine/src/write/borrow/function.ts",
				original: "\t\t\t\t\tamong(kindAt, v(vars.shared.name)),\n",
				replacement: "",
				why: "A later borrow escalates a kind its flight took shared: two transactions holding it shared each wait for the other's shared lock to take it exclusive, a deadlock the lock order never forbids."
			},
			{
				file: "packages/engine/src/write/borrow/function.ts",
				original: "\t\t\t\t\t...lock(kindLockKey(kindAt, schema), lit.bool(false)),\n",
				replacement: "",
				why: "A call takes its keys with no lock of their kind: a load apply that takes the kind exclusive runs beside a call writing one of its keys, and the apply no longer holds the store alone."
			},
			{
				file: "packages/engine/src/write/borrow/function.ts",
				original: "\t\telse: [\n\t\t\t...lock(kindLockKey(kindAt, schema), lit.bool(true)),\n",
				replacement: "\t\telse: [\n\t\t\t...lock(kindLockKey(kindAt, schema), lit.bool(false)),\n",
				why: "A call past its budget takes its kind's lock shared in place of its keys: a small writer of one of them takes the kind's lock shared too and writes beside it."
			},
			{
				file: "packages/engine/src/write/borrow/function.ts",
				original:
					"\t\twhen(and([v(vars.takesKeys.name), ne(idAt, v(vars.kind.name))]), lock([idAt], exclusiveAt), [])",
				replacement: "\t\twhen(ne(idAt, v(vars.kind.name)), lock([idAt], exclusiveAt), [])",
				why: "A call takes every key of a kind past its budget beside its kind's lock: a bulk call holds a lock for each of its thousands of keys, and two of them exhaust the server's lock table (53200)."
			},
			{
				file: "packages/engine/src/write/borrow/function.ts",
				original:
					'\t\t\t\trecord(borrowedSettings.held, binary("+", v(vars.held.name), v(vars.took.name))),',
				replacement: "\t\t\t\trecord(borrowedSettings.held, v(vars.held.name)),",
				why: "A borrow records no locks held: the transaction's next borrow, its judge's, sizes its budget as though the flight held none, and the two pass max_locks_per_transaction together."
			}
		]
	})
