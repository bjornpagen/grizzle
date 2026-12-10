import { Array as Arr, Effect, Result, type Scope } from "effect"
import {
	type BoundInputs,
	type HostCall,
	hostInputs,
	sessionTransport,
	writeStatements
} from "#adapter/apply/run.ts"
import type { ServedDbContext } from "#adapter/db/context.ts"
import { type ReadError, ReadFailure } from "#adapter/errors/execution.ts"
import { InputRejected, UnreadableAnswer } from "#adapter/errors/failures.ts"
import { decodeExecuted, decodePlan } from "#adapter/explain/plan.ts"
import { programStatement } from "#adapter/reader/run.ts"
import type { ReadCall } from "#adapter/reader/stream.ts"
import type { LoadedChange } from "#adapter/served/load.ts"
import type { ExecutedStatement, StatementPlan } from "#adapter/types/db.ts"
import {
	asReadFailure,
	type BatchOutcome,
	type BatchStatement,
	nothingImmediate,
	keptRows,
	oneShotStatement,
	type PreparedStatement,
	runFramed,
	type Transaction
} from "#adapter/wire/batch.ts"
import type { Session } from "#adapter/wire/session.ts"
import type { FlightWrite } from "#compiler/plan/change.ts"
import type { OutputRows } from "#compiler/plan/common.ts"
import {
	type Advice,
	deallocated,
	estimatedOf,
	executedOf,
	nothingRecorded,
	preparedOf
} from "#compiler/plan/runtime.ts"
import type { ServedTables } from "#compiler/plan/serve.ts"

/**
 * Explaining a served member: the statements it sends for one call, each planned by PostgreSQL as every session serves
 * it, its generic plan under the call's advice, decoded into a typed plan whose nodes name what they read by the login's
 * served file (explain/plan.ts), in one transaction of the Db's role that is rolled back.
 *
 * Each explained statement is sent as three (runtime/explain.ts): its served text prepared in the transaction, the
 * EXPLAIN of its EXECUTE with the call's values as literals, estimate-only or under ANALYZE, which PostgreSQL plans as
 * the served statement's generic plan, and the prepared statement deallocated; the explain is reported under the served
 * statement's name. A session keeps a prepared statement past a rollback, so an explain whose flight fails retires its
 * session, which may hold one. A carrier's fill, which has no plan of its own, runs as the application runs it, so every
 * statement after it plans against the carrier. A statement planned and never run records nothing a later one reads of
 * it, in settings local to the transaction: a guard the locks its borrow statement took, a read-back a delta side a
 * write statement carries out of itself. So before the flight's first statement, every setting its statements set for a
 * later one, as its program records them (runtime/write/flight.ts ServedWrite `settings`), is set to its value over
 * nothing (runtime/explain.ts nothingRecorded), as the plan bounds set them before they plan a flight's statements
 * apart: each statement plans over what a statement that recorded nothing leaves, and a fill, which runs, sets its
 * carrier's again.
 */

/** One statement an explain sends: planned, for the served statement it names, or run as it is. */
type Explained =
	| {
			readonly kind: "planned"
			readonly statement: BatchStatement
			readonly name: PreparedStatement["text"]["name"]
	  }
	| { readonly kind: "run"; readonly statement: BatchStatement }

/**
 * The statement setting every setting `program`'s statements set for a later one to its value over nothing, run before
 * them (see the header); none where they set none.
 */
const recordedNothing = (program: FlightWrite): ReadonlyArray<Explained> =>
	Arr.isReadonlyArrayNonEmpty(program.settings)
		? [{ kind: "run", statement: oneShotStatement(nothingRecorded(program.settings), []) }]
		: []

/**
 * The served statement `served`'s generic plan explained by `explain` with its values, under its name: prepared,
 * explained, deallocated (see the header).
 */
const explainedBy =
	(explain: typeof estimatedOf) =>
	(served: PreparedStatement): ReadonlyArray<Explained> => [
		{ kind: "run", statement: oneShotStatement(preparedOf(served.text.sql), []) },
		{
			kind: "planned",
			statement: oneShotStatement(explain(served.params), []),
			name: served.text.name
		},
		{ kind: "run", statement: oneShotStatement(deallocated, []) }
	]

/** A served statement's generic plan estimated, running nothing. */
const planned = explainedBy(estimatedOf)

/** A served statement's generic plan run under EXPLAIN ANALYZE. */
const analyzed = explainedBy(executedOf)

/** How a served statement is explained: its estimate (`planned`), or its run (`analyzed`). */
type Planning = typeof planned

/**
 * A read's EXPLAIN in its own read-only transaction, READ COMMITTED READ ONLY as the read runs; a ChangeSet's in a
 * read-write one at READ COMMITTED as the write runs; each rolled back, never committed.
 */
const readFrame: Transaction = { access: "readOnly", end: "ROLLBACK" }
const changeFrame: Transaction = { access: "readWrite", snapshot: "statement", end: "ROLLBACK" }

/**
 * The plan of each planned statement of `explained` by `decode`, one outcome each in order, under the statement's
 * name: a planned statement whose answer `decode` refuses is UnreadableAnswer at its index, saying what `decode` could
 * not read.
 */
const decodedPlans = <P>(
	explained: ReadonlyArray<Explained>,
	outcomes: ReadonlyArray<BatchOutcome>,
	decode: (name: string, rows: OutputRows) => Result.Result<P, string>
): Result.Result<ReadonlyArray<P>, ReadFailure> => {
	const plans: Array<P> = []
	for (const [index, [e, outcome]] of Arr.zip(explained, outcomes).entries()) {
		if (e.kind === "run") {
			continue
		}
		const plan = decode(e.name, outcome.rows)
		if (Result.isFailure(plan)) {
			return Result.fail(
				new ReadFailure({
					reason: new UnreadableAnswer({ index, what: plan.failure, fate: "rolledBack" })
				})
			)
		}
		plans.push(plan.success)
	}
	return Result.succeed(plans)
}

/**
 * Sends the statements `made` makes for the session it leases from the context's pool, in one flight on that session
 * in `frame`, and decodes the plan of each planned one by `decode`.
 */
const plansOf = Effect.fn("plansOf")(function* <P>(
	ctx: ServedDbContext,
	frame: Transaction,
	advice: Advice,
	made: (session: Session) => Result.Result<ReadonlyArray<Explained>, ReadFailure>,
	decode: (name: string, rows: OutputRows) => Result.Result<P, string>
): Effect.fn.Return<ReadonlyArray<P>, ReadError, Scope.Scope> {
	const session = yield* Effect.mapError(ctx.pool.lease, (reason) => new ReadFailure({ reason }))
	const statements = yield* Effect.fromResult(made(session))
	const outcomes = yield* runFramed(
		session,
		{ ...frame, prologue: ctx.prologue, immediate: nothingImmediate, advice },
		Arr.map(statements, (e) => e.statement)
	).pipe(
		Effect.tapError(() => Effect.sync(() => session.retire())),
		Effect.mapError(asReadFailure)
	)
	return yield* Effect.fromResult(decodedPlans(statements, outcomes, decode))
}, Effect.scoped)

/**
 * A read call's one statement, the one its once and watch send (reader/stream.ts ReadCall), planned by `planning`: its
 * rows go to an intake no flight reads, since a plan answers its EXPLAIN alone.
 */
const readStatement = (
	call: ReadCall,
	planning: Planning
): Effect.Effect<ReadonlyArray<Explained>, ReadError> =>
	Effect.mapBoth(call.open(unread), {
		onSuccess: (opened) => planning(opened.statement),
		onFailure: (reason) => new ReadFailure({ reason })
	})

/** What a planned read's rows are emitted to: nothing, since its EXPLAIN runs in place of it. */
const unread = (): void => undefined

/**
 * A read call's statement, the one its once and watch send, its generic plan's estimates in one rolled-back
 * read-only transaction (see the header).
 */
export const explainRead = (
	ctx: ServedDbContext,
	installed: ServedTables,
	call: ReadCall
): Effect.Effect<ReadonlyArray<StatementPlan>, ReadError> =>
	Effect.flatMap(readStatement(call, planned), (statements) =>
		plansOf(
			ctx,
			readFrame,
			call.advice,
			() => Result.succeed(statements),
			(name, rows) =>
				Result.map(decodePlan(rows, installed), (plan) => ({ statement: name, ...plan }))
		)
	)

/**
 * A read call's statement, its generic plan run under EXPLAIN ANALYZE with the call's values in one rolled-back
 * read-only transaction (see the header): what each node did beside its estimates, the planning, and the execution's
 * time.
 */
export const explainReadAnalyzed = (
	ctx: ServedDbContext,
	installed: ServedTables,
	call: ReadCall
): Effect.Effect<ReadonlyArray<ExecutedStatement>, ReadError> =>
	Effect.flatMap(readStatement(call, analyzed), (statements) =>
		plansOf(
			ctx,
			readFrame,
			call.advice,
			() => Result.succeed(statements),
			(name, rows) =>
				Result.map(decodeExecuted(rows, installed), (executed) => ({
					statement: name,
					...executed
				}))
		)
	)

/**
 * A change member's program for `call`, rolled back: its write statements, then its read-backs' (change.reads), each
 * read-back's statement as apply's flight sends it behind the writes (apply/readback.ts readBackFlight), over the same
 * inputs, in the artifact's order; a riding read-back's is a part of the write statement it rides, planned with it.
 * Every setting its statements set for a later one is set to its value over nothing before them, and each carrier's
 * fill runs (see the header).
 */
export const explainChange = (
	ctx: ServedDbContext,
	installed: ServedTables,
	change: LoadedChange,
	host: HostCall
): Effect.Effect<ReadonlyArray<StatementPlan>, ReadError> =>
	Effect.flatMap(boundChange(change, host), ({ inputs, backs }) => {
		const entry = change.entry
		/**
		 * The write's statements as apply sends them unbatched (apply/run.ts writeStatements), after what they record is
		 * set to nothing, each fill run, the rest planned.
		 */
		const explainedOf = (
			session: Session
		): Result.Result<ReadonlyArray<Explained>, ReadFailure> => {
			const transport = sessionTransport(session)
			return Result.mapBoth(
				writeStatements(inputs.bound.sent, () => transport),
				{
					onFailure: (reason) => new ReadFailure({ reason }),
					onSuccess: (writes) => [
						...recordedNothing(entry.program),
						...Arr.flatMap(writes.statements, (statement, at): ReadonlyArray<Explained> =>
							writes.sent[at]?.part === "fill" ? [{ kind: "run", statement }] : planned(statement)
						),
						...Arr.flatMap(backs, planned)
					]
				}
			)
		}
		return plansOf(ctx, changeFrame, entry.program.advice, explainedOf, (statement, rows) =>
			Result.map(decodePlan(rows, installed), (plan) => ({ statement, ...plan }))
		)
	})

/** A change member's call bound for one flight: its inputs, and its sent read-backs' statements, in the artifact's order. */
export interface BoundChange {
	readonly inputs: BoundInputs
	readonly backs: ReadonlyArray<PreparedStatement>
}

/**
 * A change member's call `host` bound (BoundChange): its inputs, the call refused as InputRejected where its host judges
 * a law broken, and each sent read-back's statement as apply's flight sends it behind the writes (apply/readback.ts
 * readBackFlight), over the same inputs; a riding read-back's is a part of the write statement it rides, sent with it.
 */
export const boundChange = (
	change: LoadedChange,
	host: HostCall
): Effect.Effect<BoundChange, ReadError> =>
	Effect.gen(function* () {
		const inputs = yield* Effect.mapError(
			hostInputs(change.entry, host),
			(reason) => new ReadFailure({ reason })
		)
		if (inputs.kind === "rejected") {
			return yield* new ReadFailure({
				reason: new InputRejected({
					refused: { kind: "every", laws: [inputs.refused] },
					witness: inputs.witness
				})
			})
		}
		const backs = yield* Effect.mapError(
			Effect.forEach(
				Arr.flatMap(change.reads.runs.runs, (run) => (run.kind === "sent" ? [run] : [])),
				(run) => programStatement(run.program, inputs, keptRows)
			),
			(reason) => new ReadFailure({ reason })
		)
		return { inputs, backs }
	})
