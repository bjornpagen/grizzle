/**
 * QTI's two lock budgets on PostgreSQL 19 servers of their own (own-cluster.ts): a loader's call of whole documents, up
 * to QTI's batch of 64 documents of about four keys each, on a server of 256 locks a transaction and on one of 1024
 * (max_locks_per_transaction, a server-start setting, so each a cluster of the test's own), through its served write's
 * escalating borrow (write/borrow/function.ts), which reads the server's setting at every call and its write's reserve
 * from its served file (flight.ts CallLocks).
 *
 * A case installs the loader shape (lock-budgets.fixtures.ts) as `grizzle generate` drafts and serves it, on the drawn
 * server; runs a first call alone and reads its advisory locks; then races it with a second call, at the same documents
 * or at the documents after them, in every interleaving.
 *
 * Oracle: specification, the borrow function's claim at the server's own lock table: a call of n keys of Piece, its one
 * bulk kind, holds Piece's own lock exclusive alone where `n + 1 > max_locks_per_transaction - reserve`, else Piece's
 * own lock shared and its every key; and serializability (schedules/serial.ts runSerialRace): every run of the two calls
 * is explained by a serial order and both commit, and some run sees one wait on the other's advisory lock exactly where
 * they meet, at a key both take or at Piece's own lock where either escalates; writers of keys apart within the budget
 * never wait on each other.
 *
 * QTI's own reserves (loadItemPublished 504 and the rest, at qti-pie 2248ec047) stand on the same sides of the bound as
 * the shape's: a whole batch escalates at 256 and takes its keys at 1024. A case that finds the shape's whole batch on
 * another side fails as itself. QTI's exact reserves are its rehearsal's to hold (GRADE).
 *
 * Features: a whole batch escalated at 256 and taking its keys at 1024; writers of one key serialized at each server;
 * writers of keys apart serialized by an escalated kind at 256 and beside each other at 1024.
 */

import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type BudgetFeature,
	budgetCases,
	runBudget,
	serverNeed
} from "#test/pg/migrate/lock-budgets.fixtures.ts"

/** A loader's call holds QTI's lock budget at either server: escalated exactly past it, its keys within it, writers of one key serialized and writers of keys apart beside each other where the budget holds both. */
export const aLoadersCallHoldsItsBudgetAtEitherServerEscalatedPastItItsKeysWithinItWritersOfOneKeySerializedAndOfKeysApartBesideEachOtherWhereTheBudgetHoldsBoth =
	property.explore(budgetCases, {
		needs: { at256: serverNeed(256), at1024: serverNeed(1024) },
		check:
			({ at256, at1024 }, c: Case<BudgetFeature>) =>
			(drawn) =>
				Effect.gen(function* () {
					const member = yield* drawn.server === 256 ? at256 : at1024
					yield* runBudget(member, drawn, (f) => c.note(f))
				}),
		oracle: {
			kind: "specification",
			name: "the borrow function's claim at the server's own max_locks_per_transaction and the write's served reserve, and serializability: a call's bulk kind exclusive alone exactly past its budget, else shared with its keys; every run explained by a serial order, both calls committed, and a wait on an advisory lock exactly where the calls meet"
		},
		budget: { floor: 1 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/borrow/function.ts",
				original: "\t\t[or([not(col(sized, escalates)), col(sized, fits)])]",
				replacement: "\t\t[]",
				why: "A call past its budget takes every key beside its kind's exclusive lock: a whole batch at 256 holds 257 locks of a table of 256 a transaction, and the first call's locks read keys where the claim holds none."
			}
		]
	})
