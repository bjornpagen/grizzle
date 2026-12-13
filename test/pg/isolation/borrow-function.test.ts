/**
 * The installed borrow function against PostgreSQL 19 (write/borrow/function.ts): a call over its arrays within its
 * budget takes each kind's own transaction-scoped advisory lock shared and each id's at its mode, by its body's one
 * statement, which decides every kind and takes every lock in order, run once a call; over empty arrays, a borrow
 * statement's whose arms found no key (write/borrow/statement.ts), it takes no lock.
 *
 * A case draws a call, zero to five distinct keys of two kinds, each shared or exclusive; counts, in its fresh
 * database, every statement executed below the top level (pg_stat_statements); and calls the function as the
 * installation's role in a transaction.
 *
 * Oracle: specification, the function's claim: the session holds exactly each kind's own lock shared and each id's lock
 * at its mode, and below the top level its body's statements ran once each and nothing else did.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	type FunctionFeature,
	functionCalls,
	runFunctionCall
} from "#test/pg/isolation/borrow-function.fixtures.ts"
import { borrowsTemplate } from "#test/pg/isolation/borrows.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** The borrow function takes each kind's lock shared and each id's lock at its mode, running its body's statements once each. */
export const theBorrowFunctionTakesEachIdsLockAtItsModeRunningItsBodysStatementsOnceEach =
	property.explore(functionCalls, {
		needs: { fresh: Substrate.fresh(borrowsTemplate) },
		situations: [
			"empty arrays",
			"one lock",
			"several locks",
			"a lock taken shared",
			"a lock taken exclusive",
			"keys of two kinds"
		] satisfies ReadonlyArray<Reached<FunctionFeature>>,
		check:
			({ fresh }, c: Case<FunctionFeature>) =>
			(call) =>
				Effect.gen(function* () {
					const {
						substrate,
						value: { installed }
					} = yield* fresh
					const problems = yield* Effect.provideService(
						runFunctionCall(installed, call, c),
						Substrate,
						substrate
					)
					if (Arr.isReadonlyArrayNonEmpty(problems)) {
						return yield* Effect.die(new Error(Arr.join(problems, "\n")))
					}
				}).pipe(Effect.scoped),
		oracle: {
			kind: "specification",
			name: "the borrow function's claim: each kind's own lock shared and each id's lock at its mode, and its body's statements alone below the top level, once each"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/borrow/function.ts",
				original: "\t\tindex: col(q.walk, c.place)\n",
				replacement: "\t\tindex: int(1)\n",
				why: "Every row reads the first subscript: a call of several ids takes the first one's lock alone."
			},
			{
				file: "packages/engine/src/write/borrow/function.ts",
				original: '\t\t\t\t\t\t\tcall: call("generate_subscripts", [v(idsParam.name), int(1)]),\n',
				replacement:
					'\t\t\t\t\t\t\tcall: call("generate_subscripts", [v(idsParam.name), int(2)]),\n',
				why: "The walk reads the ids' second dimension, which they have none of: a call takes no lock of its ids."
			}
		]
	})
