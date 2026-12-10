/**
 * The escalating borrow function against PostgreSQL 19 (write/borrow/function.ts __borrow_escalating): a call takes every key of a kind
 * that never escalates; of a kind that escalates, its kind's own lock shared before its keys where they fit its budget,
 * else its kind's lock exclusive alone, so no call holds more than its budget of the server's lock table, which holds
 * max_locks_per_transaction entries for every backend, and however many calls run at once none runs out of it (53200).
 *
 * A case (escalation.fixtures.ts EscalationCase) draws a budget, max_locks_per_transaction less the reserve its borrow
 * function is made with; a first call's borrows of keys of a kind that escalates, none, a few, around the budget or a
 * bulk call's thousands, all shared, all exclusive or drawn one by one, and of a kind that never escalates; and a second
 * call's one borrow of a key of the kind that escalates, sent while the first holds its locks; and, drawn, the first
 * call's transaction borrowing its keys again past its budget, as its judge does at COMMIT.
 *
 * Oracle: specification, the borrow function's claim (write/borrow/function.ts), which bulkKeys
 * (adapter/migrate/locks.ts), a loader's bound, states too: the first call holds exactly its
 * plain keys, and its kind's lock shared with its n keys where `(n + 1) × 1 <= budget - plain`, one kind escalating,
 * else its kind's lock exclusive alone; so at most its budget
 * wherever the budget holds its kind's lock and its plain keys; it records the count and the ids it took; and the second
 * call, by the same rule, holds its locks below the first that conflicts with the first call's and waits for that one,
 * a kind's shared lock waiting on its exclusive one, then holds them all once the first commits; and a later borrow of
 * the first transaction past its budget holds what it held, never escalating a kind it holds shared.
 *
 * Features: a call past its budget taking its kind exclusive alone, one within it taking its kind shared before its
 * keys, a bulk call of thousands of keys holding one lock of its kind, a kind borrowed shared and exclusive past its
 * budget taken exclusive once, a kind that never escalates taken by its keys alone, a small call waiting on an escalated
 * kind, one waiting on a key a call within its budget holds, and one beside a call within its budget; and a call of
 * exactly bulkKeys' keys, and of one more, either side of the bound a loader sizes its calls by.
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

/** A call holds at most its budget of the lock table: past it, its escalating kind's lock exclusive alone; within it, its kind's lock shared before its keys; a kind that never escalates by its keys; and a small call waits on what conflicts. */
export const aCallHoldsAtMostItsBudgetOfTheLockTableItsEscalatingKindExclusiveAlonePastItAndSharedBeforeItsKeysWithinItAndASmallCallWaitsOnWhatConflicts =
	property.explore(escalationCases, {
		needs: { fresh: Substrate.fresh(escalationTemplate) },
		situations: [
			"a call past its budget taking its kind exclusive alone",
			"a call within its budget taking its kind shared before its keys",
			"a bulk call of thousands of keys holding one lock of its kind",
			"a kind borrowed shared and exclusive past its budget taken exclusive once",
			"a kind that never escalates taken by its keys alone",
			"a small call waiting on an escalated kind",
			"a small call waiting on a key a call within its budget holds",
			"a small call beside a call within its budget",
			"a later borrow past its budget keeping a kind its transaction holds shared",
			"a call of bulkKeys' keys taking its kind shared",
			"a call one key past bulkKeys taking its kind exclusive"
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
			name: "the borrow function's claim, bulkKeys' bound among it: a call's escalating kind's lock exclusive alone past its budget, shared before its keys within it, a kind that never escalates by its keys, at most the budget wherever it holds the kinds' locks and plain keys, its recorded count what it took, and a second call waiting on the first lock that conflicts"
		},
		budget: { floor: 1, steered: 40 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/borrow/function.ts",
				original: "\t\t\t\t\t\t\t\t\tnot({",
				replacement: "\t\t\t\t\t\t\t\t\t((_: unknown) => lit.bool(true))({",
				why: "A later borrow of a transaction escalates a kind its flight took shared: two transactions holding it shared each wait for the other's shared lock to take it exclusive, a deadlock the lock order never forbids."
			},
			{
				file: "packages/engine/src/write/borrow/function.ts",
				original: "\t\t[or([not(col(sized, escalates)), col(sized, fits)])]",
				replacement: "\t\t[]",
				why: "A call takes every key of an escalating kind past its budget beside its kind's lock: a bulk call holds a lock for each of its thousands of keys, and two of them exhaust the server's lock table (53200)."
			},
			{
				file: "packages/engine/src/write/borrow/function.ts",
				original:
					"\t\t[target(col(sized, kind)), target(not(col(sized, fits))), target(col(sized, first))],",
				replacement:
					"\t\t[target(col(sized, kind)), target(lit.bool(false)), target(col(sized, first))],",
				why: "A call past its budget takes its kind's lock shared in place of its keys: a small writer of one of them takes the kind's lock shared too and writes beside it."
			},
			{
				file: "packages/engine/src/write/borrow/function.ts",
				original: "\t\t[col(sized, escalates)]\n\t)",
				replacement: "\t\t[]\n\t)",
				why: "A kind that never escalates takes its kind's lock too: the student hot path pays a lock its kind's every writer contends for, and past a budget it is taken exclusive where no writer of the kind takes it."
			},
			{
				file: "packages/engine/src/write/borrow/function.ts",
				original:
					'\t\t\t\t\t\t\t\t\tbinary("+", heldSoFar, call("cardinality", [v(variables.ids)]))',
				replacement: '\t\t\t\t\t\t\t\t\tbinary("+", heldSoFar, lit.int(0, types.integer))',
				why: "A borrow records no locks held: the transaction's next borrow, its judge's, sizes its budget as though the flight held none, and the two pass max_locks_per_transaction together."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/locks.ts",
				original:
					"\t\t\t\t\tMath.floor((maxLocksPerTransaction - locks.reserve - plainKeys) / locks.bulk.length) - 1\n",
				replacement:
					"\t\t\t\t\tMath.floor((maxLocksPerTransaction - locks.reserve - plainKeys) / locks.bulk.length)\n",
				why: "A loader sized by bulkKeys puts one key past the bound in each call: the borrow function takes the bulk unit's lock exclusive, and the loader's parallel calls wait on each other one at a time."
			}
		]
	})
