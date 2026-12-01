/** What the properties of lock-table.test.ts read: its spaces, models and helpers. */

import { assert } from "@bjornpagen/testing/assert"
import { aimed, constant, element, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Option, Result, String as Str } from "effect"
import type { DriftReplay, ReplayRange } from "#adapter/admission/drift.ts"
import { BatchRefused, ServerError } from "#adapter/errors/failures.ts"
import { LockTableExhausted, type MigrateError } from "#adapter/migrate/errors.ts"
import {
	type LockTableSettings,
	lockTableColumns,
	lockTableOf,
	specialWorkerProcesses
} from "#adapter/migrate/locks.ts"
import type { MigrationSession } from "#adapter/migrate/session.ts"
import { type BatchStatement, oneShotStatement } from "#adapter/wire/batch.ts"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { trusted } from "#compiler/core/trusted.ts"
import { C } from "#compiler/plan/catalog.ts"
import { emitCatalog } from "#compiler/plan/common.ts"
import { sentSql } from "#test/support/flight/scripted.ts"
import { outputText } from "#test/support/wire.ts"

export const places = [
	"the file's advice",
	"the ledger's lock",
	"a file's statement",
	"a ledger row",
	"the drift check's replay"
] as const

export type LockPlace = (typeof places)[number]

/**
 * A case: the statement refused, the `k`-th from the start or from the end of the first file's transaction of the
 * shop's second or first version, or of the drift check's replay (`indexed`). A small `k` reaches both ends (the file's
 * advice first, then the ledger's lock, the ledger's rows last), a large one every place between; the least case
 * refuses the file's advice. Or the first statement at the place `place` of the second version's first file's
 * transaction, which holds every place a file's transaction does, the ledger standing, or of its replay (`placed`): the
 * case a turn aimed at that place draws.
 */
export type Case =
	| {
			readonly kind: "indexed"
			readonly at: "the file's start" | "the file's end" | "the replay"
			readonly versions: 1 | 2
			readonly k: number
	  }
	| { readonly kind: "placed"; readonly place: LockPlace; readonly versions: 2 }

const caseGen: Gen<Case> = (source) => ({
	kind: "indexed",
	at: source.draw(element(["the file's start", "the file's end", "the replay"] as const)),
	versions: source.draw(element([2, 1] as const)),
	k: source.draw(
		weighted([
			[3, int(0, 2)],
			[1, int(0, 999)]
		])
	)
})

/** The cases: drawn, and while a place is pending one refusing the first statement at it (`placed`). */
export const lockSpace = aimed<Case, LockPlace>(
	caseGen,
	Arr.map(
		places,
		(place) => [place, constant<Case>({ kind: "placed", place, versions: 2 })] as const
	)
)

/** Whether a case refuses a statement of the drift check's replay. */
export const atReplay = (x: Case): boolean =>
	x.kind === "indexed" ? x.at === "the replay" : x.place === "the drift check's replay"

/** The index of an indexed case's statement among `n`. */
export const indexAmong = (x: Extract<Case, { readonly kind: "indexed" }>, n: number): number =>
	x.at === "the file's end" ? n - 1 - (x.k % n) : x.k % n

/** The server's report of a lock table exhausted, as PostgreSQL words it. */
export const outOfLocks = Object.freeze(
	new ServerError({
		sqlstate: sqlstates.outOfMemory,
		message: "out of shared memory",
		constraint: undefined,
		schema: undefined,
		table: undefined,
		column: undefined,
		dataType: undefined,
		detail: undefined,
		hint: 'You might need to increase "max_locks_per_transaction".'
	})
)

/** A statement the server refuses: a read of a relation no schema holds. */
const refused: BatchStatement = oneShotStatement(
	emitCatalog(
		C.query(
			[C.text("refused")],
			[C.fromObject({ schema: "pg_catalog", name: "grizzle_absent_relation" }, "z").item],
			undefined
		)
	),
	[]
)

/** `statements` with the one at `index` the refused one. */
const replaced = (
	statements: ReadonlyArray<BatchStatement>,
	index: number
): ReadonlyArray<BatchStatement> => Arr.map(statements, (s, i) => (i === index ? refused : s))

/**
 * `m`, whose first transaction is refused at the statement `pick` chooses among its statements, answered as the
 * server's 53200.
 */
export const refusingTransaction = (
	m: MigrationSession,
	pick: (statements: ReadonlyArray<BatchStatement>) => number
): MigrationSession => {
	let armed = true
	return {
		installation: m.installation,
		apart: m.apart,
		alongside: m.alongside,
		transaction: (statements) => {
			if (!armed) {
				return m.transaction(statements)
			}
			armed = false
			const index = pick(statements)
			return Effect.mapError(m.transaction(replaced(statements, index)), (failure) =>
				failure._tag === "BatchRefused" && failure.index === index
					? new BatchRefused({ index, failure: outOfLocks })
					: failure
			)
		}
	}
}

/**
 * `m`, whose transaction alongside, the drift check's, is refused in its second flight at the statement `pick` picks
 * among that flight's replay, answered as the server's 53200. The replay is located by the flight's own statement of
 * where it sits (drift.ts DriftReplay `replay`), never by its statements' texts: the session serves checkDrift alone,
 * whose second flight carries a DriftReplay.
 */
export const refusingAlongside = (
	m: MigrationSession,
	pick: (replay: ReplayRange) => number
): MigrationSession => ({
	installation: m.installation,
	apart: m.apart,
	transaction: m.transaction,
	alongside: (apart, first, then, transaction) => {
		/** The refused statement's index in the second flight, once `then` made it. */
		let index = -1
		return Effect.map(
			m.alongside(
				apart,
				first,
				(alone, outcomes) =>
					Result.map(then(alone, outcomes), (second) => {
						index = pick(trusted<DriftReplay>(second.value).replay)
						return { ...second, statements: replaced(second.statements, index) }
					}),
				transaction
			),
			(answered) => ({
				alone: answered.alone,
				framed: Result.map(answered.framed, (opened) => ({
					...opened,
					made: Result.map(opened.made, (made) => ({
						...made,
						second: Result.mapError(made.second, (failure) =>
							failure._tag === "BatchRefused" && failure.index === index
								? new BatchRefused({ index, failure: outOfLocks })
								: failure
						)
					}))
				}))
			})
		)
	}
})

/** The lock table exhausted a MigrateError's reason carries at the place it stops, none for any other failure. */
export const exhaustedOf = (error: MigrateError): LockTableExhausted | undefined => {
	const reason = error.reason
	if (
		(reason._tag === "AdviceRefused" ||
			reason._tag === "LedgerUnlocked" ||
			reason._tag === "StatementFailed" ||
			reason._tag === "RecordFailed") &&
		reason.failure instanceof LockTableExhausted
	) {
		return reason.failure
	}
	if (
		reason._tag === "DriftUnchecked" &&
		reason.failure._tag === "ReplayRefused" &&
		reason.failure.failure instanceof LockTableExhausted
	) {
		return reason.failure.failure
	}
	return undefined
}

/** The reason each place's refusal is. */
export const reasonAt: { readonly [P in LockPlace]: MigrateError["reason"]["_tag"] } = {
	"the file's advice": "AdviceRefused",
	"the ledger's lock": "LedgerUnlocked",
	"a file's statement": "StatementFailed",
	"a ledger row": "RecordFailed",
	"the drift check's replay": "DriftUnchecked"
}

/**
 * `m`, whose survey reads the server's lock-table settings as `table` (adapter/migrate/locks.ts lockTableColumns, the
 * last cells of the survey's first row, one per setting): every other answer as the server gave it. The cells are
 * written in the order the survey reads them back (lockTableOf), so a reordered survey fails here, never as a swapped
 * setting.
 */
export const answeringLockTable = (
	m: MigrationSession,
	table: LockTableSettings
): MigrationSession => {
	const cells = Arr.map(
		[
			table.maxLocksPerTransaction,
			table.maxConnections,
			table.autovacuumWorkerSlots,
			table.maxWorkerProcesses,
			table.maxWalSenders,
			table.maxPreparedTransactions
		],
		String
	)
	assert.equal(cells.length, lockTableColumns.length, "a cell for each setting the survey reads")
	assert.deepEqual(
		lockTableOf(cells),
		Option.some(table),
		"the cells read back as the table, in the survey's order"
	)
	return {
		...m,
		apart: (statements) =>
			Effect.map(m.apart(statements), (answers) =>
				Arr.map(answers, (answer, i) => {
					const statement = statements[i]
					return statement !== undefined &&
						Str.includes("max_locks_per_transaction")(sentSql(statement))
						? Result.map(answer, (outcome) => ({
								...outcome,
								rows: Arr.map(outcome.rows, (row) => [
									...row.slice(0, -lockTableColumns.length),
									...Arr.map(cells, outputText)
								])
							}))
						: answer
				})
			)
	}
}

/**
 * A preflight's case: the server's max_locks_per_transaction `slots`, and its lock table sized at the apply's demand
 * (every other setting 0 but max_connections, the least that holds it at `slots`) or one slot of backends short of it.
 */
export interface PreflightCase {
	readonly slots: number
	readonly at: PreflightPlace
}

/** Where a preflight sizes the lock table: at the apply's demand, or one slot of backends short of it. */
const preflightPlaces = ["the demand", "one below"] as const

export type PreflightPlace = (typeof preflightPlaces)[number]

/** A preflight's case at `at`, its slots drawn. */
const preflightAt =
	(at: Gen<PreflightPlace>): Gen<PreflightCase> =>
	(source) => ({
		slots: source.draw(
			weighted([
				[1, constant(1)],
				[2, int(2, 64)]
			])
		),
		at: source.draw(at)
	})

/** The preflight's cases: drawn, and while a place is pending one sized at it, which the case notes. */
export const preflightSpace = aimed<PreflightCase, PreflightPlace>(
	preflightAt(element(preflightPlaces)),
	Arr.map(preflightPlaces, (place) => [place, preflightAt(constant(place))] as const)
)

/**
 * The settings a case sizes: max_locks_per_transaction its slots, at most a quarter of `total`, and max_connections the
 * least whose table holds `total` at them, or one fewer. A quarter keeps that least at 2 or more beside the special
 * workers, so one fewer is still a server's max_connections, at least 1: more slots would size the demand's table at
 * max_connections 0 or below, which no server holds and the survey reads as no setting.
 */
export const caseSettings = (x: PreflightCase, total: number): LockTableSettings => {
	const slots = Math.min(x.slots, Math.floor(total / 4))
	return {
		maxLocksPerTransaction: slots,
		maxConnections:
			Math.ceil(total / slots) - specialWorkerProcesses - (x.at === "one below" ? 1 : 0),
		autovacuumWorkerSlots: 0,
		maxWorkerProcesses: 0,
		maxWalSenders: 0,
		maxPreparedTransactions: 0
	}
}
