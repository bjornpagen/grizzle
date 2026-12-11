/**
 * The installed borrow function against PostgreSQL 19 (write/borrow/function.ts): a call over its two arrays takes each
 * id's transaction-scoped advisory lock at its mode, by a body of simple expressions alone, PL/pgSQL's integer FOR over
 * the ids' subscripts and one assignment per id, which PL/pgSQL evaluates outside the executor, so it runs no statement;
 * over empty arrays, a borrow statement's whose arms found no key (write/borrow/statement.ts), it takes no lock.
 *
 * A case draws a call, zero to five distinct ids of either sign, each shared or exclusive; counts, in its fresh
 * database, every statement executed below the top level (pg_stat_statements); and calls the function as the
 * installation's role in a transaction.
 *
 * Oracle: specification, the function's claim: the session holds exactly each id's lock at its mode, and no statement
 * ran below the top level.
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

/** The borrow function takes each id's lock at its mode by simple expressions alone, running no statement. */
export const theBorrowFunctionTakesEachIdsLockAtItsModeBySimpleExpressionsAloneRunningNoStatement =
	property.explore(functionCalls, {
		needs: { fresh: Substrate.fresh(borrowsTemplate) },
		situations: [
			"empty arrays",
			"one lock",
			"several locks",
			"a lock taken shared",
			"a lock taken exclusive"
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
			name: "the borrow function's claim: each id's lock at its mode, and no statement below the top level"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/borrow/function.ts",
				original: '\t\t\t\t\tto: call("cardinality", [v(idsParam.name)]),',
				replacement: "\t\t\t\t\tto: lit.int(1, types.integer),",
				why: "The walk stops at the first subscript: a call of several ids takes the first one's lock alone."
			},
			{
				file: "packages/engine/src/write/borrow/function.ts",
				original: "\t\t\t\t\tfrom: lit.int(1, types.integer),",
				replacement: "\t\t\t\t\tfrom: lit.int(2, types.integer),",
				why: "The walk starts at the second subscript: a call takes no lock of its first id."
			}
		]
	})
