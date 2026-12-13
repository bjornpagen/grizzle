import { Array as Arr, Effect, Order, Record as Rec, Result, type Scope } from "effect"
import { type HostCall, writeStatements } from "#adapter/apply/run.ts"
import { dbCallDeadline, type ServedDbContext } from "#adapter/db/context.ts"
import type { CallDeadline } from "#adapter/deadline.ts"
import { type ReadError, ReadFailure } from "#adapter/errors/execution.ts"
import { UnreadableAnswer } from "#adapter/errors/failures.ts"
import type { ReadCall } from "#adapter/reader/stream.ts"
import { boundChange } from "#adapter/served/explain.ts"
import type { LoadedChange } from "#adapter/served/load.ts"
import type { CallMeasure, IndexMeasure, MeasuredBlocks, TableMeasure } from "#adapter/types/db.ts"
import {
	asReadFailure,
	type BatchOutcome,
	type BatchStatement,
	type FramedStatement,
	noCounts,
	nothingImmediate,
	transactionFrameClock,
	oneShotStatement,
	runFramed,
	type Transaction
} from "#adapter/wire/batch.ts"
import { leaseRefused } from "#adapter/wire/pool.ts"
import {
	type Advice,
	deferredFired,
	measuredCounters,
	trustedJson
} from "#compiler/plan/runtime.ts"

/**
 * Measuring a served member: one call of it sent as its once sends it, each statement its named prepared statement, so
 * PostgreSQL runs the plan the session serves under the call's advice, and every trigger the transaction deferred to
 * COMMIT fired after them (runtime/explain.ts deferredFired), in one transaction of the Db's role that is rolled back;
 * what that transaction did to each relation, read from PostgreSQL's cumulative statistics (runtime/explain.ts
 * measuredCounters) before the call's first statement and after the deferred triggers, is the difference of the two
 * reads, since the session's pending counters hold what its earlier transactions have not flushed yet.
 *
 * A write's statements are sent as its application sends them, each one execution over every fact of the call, its
 * carriers' fills and its read-backs among them, every one run; the frame sends no statement of its own before its end
 * (Immediate), since the deferred triggers' firing makes every constraint immediate. A read's one statement runs as its
 * once runs it, its rows dropped. Both run in a read-write transaction at READ COMMITTED, a snapshot per statement, which
 * the read's own READ ONLY transaction plans and runs alike: a read's measure sends three statements, which a read's
 * frame of one (wire/batch.ts FramedStatements) does not hold.
 */

/** A measure's transaction: read-write at READ COMMITTED, rolled back, never committed. */
const measureFrame: Extract<Transaction, { readonly access: "readWrite" }> = {
	access: "readWrite",
	snapshot: "statement",
	end: "ROLLBACK"
}

/** One relation's counters as measuredCounters answers them: schema, name, its table's name, then the counters. */
type CountedRow = readonly [
	schema: string,
	relation: string,
	table: string,
	scans: number,
	returned: number,
	fetched: number,
	inserted: number,
	updated: number,
	deleted: number,
	blocks: number,
	hit: number
]

/** A relation's counters (runtime/explain.ts measuredCounters). */
interface Counters {
	readonly scans: number
	readonly returned: number
	readonly fetched: number
	readonly inserted: number
	readonly updated: number
	readonly deleted: number
	readonly blocks: number
	readonly hit: number
}

/** A relation read by measuredCounters: its schema, its name, its table's name, and its counters. */
interface CountedRelation {
	readonly schema: string
	readonly relation: string
	readonly table: string
	readonly counters: Counters
}

/** The counters of one read, each relation's by its schema and name (countedKey). */
type Counted = ReadonlyMap<string, CountedRelation>

/** A relation's key in a Counted: its schema and its name, joined by a NUL, which no PostgreSQL name holds. */
const countedKey = (schema: string, relation: string): string => `${schema}\u0000${relation}`

/** The counters measuredCounters' one cell answers, the outcome at `index` of a flight's `outcomes`, or why it answered none. */
const countedOf = (
	outcomes: ReadonlyArray<BatchOutcome>,
	index: number
): Result.Result<Counted, string> => {
	const cell = outcomes[index]?.rows[0]?.[0]
	if (cell === undefined) {
		return Result.fail("a measure's read of its counters that answered no row")
	}
	return Result.succeed(
		new Map(
			Arr.map(
				trustedJson<ReadonlyArray<CountedRow>>(cell),
				([
					schema,
					relation,
					table,
					scans,
					returned,
					fetched,
					inserted,
					updated,
					deleted,
					blocks,
					hit
				]) =>
					[
						countedKey(schema, relation),
						{
							schema,
							relation,
							table,
							counters: { scans, returned, fetched, inserted, updated, deleted, blocks, hit }
						}
					] as const
			)
		)
	)
}

/** A relation's counters before the call touched it. */
const untouched: Counters = {
	scans: 0,
	returned: 0,
	fetched: 0,
	inserted: 0,
	updated: 0,
	deleted: 0,
	blocks: 0,
	hit: 0
}

/** What `after` counts beyond `before`, counter by counter. */
const beyond = (after: Counters, before: Counters): Counters => ({
	scans: after.scans - before.scans,
	returned: after.returned - before.returned,
	fetched: after.fetched - before.fetched,
	inserted: after.inserted - before.inserted,
	updated: after.updated - before.updated,
	deleted: after.deleted - before.deleted,
	blocks: after.blocks - before.blocks,
	hit: after.hit - before.hit
})

/** The blocks of `counters`: those found in shared buffers, and those read in. */
const blocksOf = (counters: Counters): MeasuredBlocks =>
	Object.freeze({ hit: counters.hit, read: counters.blocks - counters.hit })

/** A table's own counters and its indexes' as a measure groups them. */
interface Grouped {
	readonly schema: string
	readonly table: string
	own: Counters
	readonly indexes: Array<IndexMeasure>
}

/**
 * What the call did, `after` less `before` (see the header): each relation `after` holds whose counters moved, grouped
 * under its table, tables by schema then name and each table's indexes by name, in code-unit order. A relation is in
 * `after` wherever it is in `before`, since no counter of a transaction falls.
 */
const measureOf = (before: Counted, after: Counted): CallMeasure => {
	const tables = new Map<string, Grouped>()
	for (const [key, counted] of after) {
		const moved = beyond(counted.counters, before.get(key)?.counters ?? untouched)
		if (Arr.every(Rec.values(moved), (n) => n === 0)) {
			continue
		}
		const tableKey = countedKey(counted.schema, counted.table)
		const grouped = tables.get(tableKey) ?? {
			schema: counted.schema,
			table: counted.table,
			own: untouched,
			indexes: []
		}
		tables.set(tableKey, grouped)
		if (counted.relation === counted.table) {
			grouped.own = moved
		} else {
			grouped.indexes.push(
				Object.freeze({
					index: counted.relation,
					searches: moved.scans,
					entries: moved.returned,
					fetched: moved.fetched,
					blocks: blocksOf(moved)
				})
			)
		}
	}
	return Object.freeze({
		tables: Object.freeze(
			Arr.map(
				Arr.sort(
					[...tables.entries()],
					Order.mapInput(Order.String, ([key]: readonly [string, Grouped]) => key)
				),
				([, t]): TableMeasure =>
					Object.freeze({
						schema: t.schema,
						table: t.table,
						scans: t.own.scans,
						scanned: t.own.returned,
						fetched: t.own.fetched,
						inserted: t.own.inserted,
						updated: t.own.updated,
						deleted: t.own.deleted,
						blocks: blocksOf(t.own),
						indexes: Object.freeze(
							Arr.sort(
								t.indexes,
								Order.mapInput(Order.String, (i: IndexMeasure) => i.index)
							)
						)
					})
			)
		)
	})
}

/** The statement a measure reads its counters by. */
const counters: BatchStatement = oneShotStatement(measuredCounters, [])

/** The statement a measure fires its transaction's deferred triggers by. */
const fired: BatchStatement = oneShotStatement(deferredFired, [])

/**
 * Sends the call's statements `made` makes on a session it leases from the context's pool, between the two reads of
 * the counters, the deferred triggers fired before the second, in one flight on that session (see the header), and
 * answers what the call did.
 */
const measured = Effect.fn("measured")(function* (
	ctx: ServedDbContext,
	advice: Advice,
	made: () => Result.Result<ReadonlyArray<FramedStatement>, ReadFailure>
): Effect.fn.Return<CallMeasure, ReadError, Scope.Scope | CallDeadline> {
	const deadline = yield* dbCallDeadline(ctx)
	const session = yield* Effect.mapError(
		ctx.pool.lease(deadline),
		leaseRefused(ctx.prologue.snapshot, (reason) => new ReadFailure({ reason }))
	)
	const call = yield* Effect.fromResult(made())
	const sent = [counters, ...call, fired, counters]
	const outcomes = yield* Effect.mapError(
		runFramed(
			session,
			deadline,
			{
				...measureFrame,
				prologue: ctx.prologue,
				counts: noCounts,
				immediate: nothingImmediate,
				advice,
				clock: transactionFrameClock
			},
			sent
		),
		asReadFailure
	)
	const read = (index: number) =>
		Result.mapError(
			countedOf(outcomes, index),
			(what) =>
				new ReadFailure({ reason: new UnreadableAnswer({ index, what, fate: "rolledBack" }) })
		)
	const before = yield* Effect.fromResult(read(0))
	const after = yield* Effect.fromResult(read(sent.length - 1))
	return measureOf(before, after)
}, Effect.scoped)

/** What a planned read's rows are emitted to: nothing, since a measure reads none of them. */
const unread = (): void => undefined

/** A read call's statement, the one its once and watch send, measured (see the header). */
export const measureRead = (
	ctx: ServedDbContext,
	call: ReadCall
): Effect.Effect<CallMeasure, ReadError, CallDeadline> =>
	call.open(unread).pipe(
		Effect.mapError((reason) => new ReadFailure({ reason })),
		Effect.flatMap((opened) => measured(ctx, call.advice, () => Result.succeed([opened.statement])))
	)

/**
 * A change member's call `host` measured (see the header): its write statements as its application sends them, then
 * its read-backs'.
 */
export const measureChange = (
	ctx: ServedDbContext,
	change: LoadedChange,
	host: HostCall
): Effect.Effect<CallMeasure, ReadError, CallDeadline> =>
	Effect.flatMap(boundChange(change, host, ctx.wire.transport), ({ inputs, backs }) => {
		const program = change.entry.program
		return measured(ctx, program.advice[inputs.bound.transport], () =>
			Result.mapBoth(writeStatements(inputs.bound), {
				onFailure: (reason) => new ReadFailure({ reason }),
				onSuccess: (writes) => [...writes.statements, ...backs]
			})
		)
	})
