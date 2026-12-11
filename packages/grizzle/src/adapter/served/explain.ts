import { Array as Arr, Effect, Result, type Scope } from "effect"
import { type BoundInputs, type HostCall, hostInputs, statementsApart } from "#adapter/apply/run.ts"
import { dbCallDeadline, type ServedDbContext } from "#adapter/db/context.ts"
import type { CallDeadline } from "#adapter/deadline.ts"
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
	transactionFrameClock,
	keptRows,
	oneShotStatement,
	type PreparedStatement,
	runFramed,
	type Transaction
} from "#adapter/wire/batch.ts"
import { leaseRefused } from "#adapter/wire/pool.ts"
import type { Session } from "#adapter/wire/session.ts"
import type { FlightWrite } from "#compiler/plan/change.ts"
import type { OutputRows } from "#compiler/plan/common.ts"
import {
	type Advice,
	deallocated,
	estimatedOf,
	executedOf,
	type ExplainText,
	heldOf,
	type PlaceholderTypes,
	preparedOf
} from "#compiler/plan/runtime.ts"
import type { ServedTables } from "#compiler/plan/serve.ts"

/**
 * Explaining a served member: the statements it sends for one call, each planned by PostgreSQL as every session serves
 * it, its generic plan under the call's advice, decoded into a typed plan whose nodes name what they read by the login's
 * served file (explain/plan.ts), in one transaction of the Db's role that is rolled back.
 *
 * Each explained statement is sent as four (runtime/explain.ts): its served text prepared in the transaction, the call's
 * values bound as the served statement binds them, each as its placeholder's type, and held in the transaction (heldOf),
 * the EXPLAIN of its EXECUTE over the values held, estimate-only or under ANALYZE, which PostgreSQL plans as the served
 * statement's generic plan, and the prepared statement deallocated; the explain is reported under the served
 * statement's name. A session keeps a prepared statement past a rollback, so an explain whose flight fails retires its
 * session, which may hold one. A carrier's fill, which has no plan of its own, runs as the application runs it, so every
 * statement after it plans against the carrier. A statement planned and never run records nothing a later one reads of
 * it, in settings local to the transaction: a guard the locks its borrow statement took, a read-back a delta side a
 * write statement carries out of itself. So before the flight's first statement, every setting its statements set for a
 * later one is set to its value over nothing, by the statement its program records (runtime/write/flight.ts ServedWrite
 * `nothingRecorded`), as the plan bounds set them before they plan a flight's statements
 * apart: each statement plans over what a statement that recorded nothing leaves, and a fill, which runs, sets its
 * carrier's again.
 */

/** One statement an explain sends: planned, for the served statement it names, or run as it is. */
type Explained = Planned | { readonly kind: "run"; readonly statement: BatchStatement }

/** A statement an explain plans, for the served statement it names (Explained `planned`). */
interface Planned {
	readonly kind: "planned"
	readonly statement: BatchStatement
	readonly name: PreparedStatement["text"]["name"]
}

/**
 * How an explain plans a served statement, its EXPLAIN paired with the decoder of that EXPLAIN's answer, so no answer
 * is read by another mode's decoder: its generic plan's estimates (`estimate`), or its run under EXPLAIN ANALYZE
 * (`analyze`), each answer decoded under the served statement's name.
 */
interface Mode<P> {
	readonly explain: (types: PlaceholderTypes) => ExplainText
	readonly decode: (
		statement: string,
		rows: OutputRows,
		installed: ServedTables
	) => Result.Result<P, string>
}

/** A served statement's generic plan estimated, running nothing (Mode). */
const estimate: Mode<StatementPlan> = {
	explain: estimatedOf,
	decode: (statement, rows, installed) =>
		Result.map(decodePlan(rows, installed), (plan) => ({ statement, ...plan }))
}

/** A served statement's generic plan run under EXPLAIN ANALYZE (Mode). */
const analyze: Mode<ExecutedStatement> = {
	explain: executedOf,
	decode: (statement, rows, installed) =>
		Result.map(decodeExecuted(rows, installed), (executed) => ({ statement, ...executed }))
}

/**
 * The statement setting every setting `program`'s statements set for a later one to its value over nothing, run before
 * them (see the header; runtime/write/flight.ts NothingRecorded); none where they set none.
 */
const recordedNothing = (program: FlightWrite): ReadonlyArray<Explained> => {
	switch (program.nothingRecorded.kind) {
		case "none":
			return []
		case "set":
			return [{ kind: "run", statement: oneShotStatement(program.nothingRecorded.text, []) }]
	}
}

/**
 * The served statement `served`'s generic plan explained by `mode` with its values, under its name: prepared, its
 * values held, explained, deallocated (see the header), the planned one third.
 */
const explainedBy = (
	mode: Mode<unknown>,
	served: PreparedStatement
): readonly [Explained, Explained, Planned, Explained] => [
	{ kind: "run", statement: oneShotStatement(preparedOf(served.text.sql), []) },
	{ kind: "run", statement: oneShotStatement(heldOf(served.text.types), served.params) },
	{
		kind: "planned",
		statement: oneShotStatement(mode.explain(served.text.types), []),
		name: served.text.name
	},
	{ kind: "run", statement: oneShotStatement(deallocated, []) }
]

/**
 * A read's EXPLAIN in its own read-only transaction, READ COMMITTED READ ONLY as the read runs; a ChangeSet's in a
 * read-write one at READ COMMITTED as its flight runs; each rolled back, never committed.
 */
const readFrame: Transaction = { access: "readOnly", end: "ROLLBACK" }
const changeFrame: Transaction = { access: "readWrite", snapshot: "statement", end: "ROLLBACK" }

/**
 * The plan of `planned`, the statement at `index` of its flight, by `mode` from its answer among the flight's
 * `outcomes`, the rows it answered: one `mode` refuses is UnreadableAnswer at its index, saying what `mode` could not
 * read.
 */
const decodedAt = <P>(
	mode: Mode<P>,
	installed: ServedTables,
	planned: Planned,
	index: number,
	outcomes: ReadonlyArray<BatchOutcome>
): Result.Result<P, ReadFailure> =>
	Result.mapError(
		mode.decode(planned.name, outcomes[index]?.rows ?? [], installed),
		(what) => new ReadFailure({ reason: new UnreadableAnswer({ index, what, fate: "rolledBack" }) })
	)

/**
 * Sends the statements `made` makes for the session it leases from the context's pool, in one flight on that session
 * in `frame`, and reads its answers by `answer`.
 */
const plansOf = Effect.fn("plansOf")(function* <R>(
	ctx: ServedDbContext,
	frame: Transaction,
	advice: Advice,
	made: (session: Session) => Result.Result<ReadonlyArray<Explained>, ReadFailure>,
	answer: (
		statements: ReadonlyArray<Explained>,
		outcomes: ReadonlyArray<BatchOutcome>
	) => Result.Result<R, ReadFailure>
): Effect.fn.Return<R, ReadError, Scope.Scope | CallDeadline> {
	const deadline = yield* dbCallDeadline(ctx)
	const session = yield* Effect.mapError(
		ctx.pool.lease(deadline),
		leaseRefused((reason) => new ReadFailure({ reason }))
	)
	const statements = yield* Effect.fromResult(made(session))
	const outcomes = yield* runFramed(
		session,
		deadline,
		{
			...frame,
			prologue: ctx.prologue,
			immediate: nothingImmediate,
			advice,
			clock: transactionFrameClock
		},
		Arr.map(statements, (e) => e.statement)
	).pipe(
		Effect.tapError(() => Effect.sync(() => session.retire())),
		Effect.mapError(asReadFailure)
	)
	return yield* Effect.fromResult(answer(statements, outcomes))
}, Effect.scoped)

/** What a planned read's rows are emitted to: nothing, since its EXPLAIN runs in place of it. */
const unread = (): void => undefined

/**
 * A read call's one statement, the one its once and watch send (reader/stream.ts ReadCall), its generic plan
 * explained by `mode` in one rolled-back read-only transaction (see the header): its rows go to an intake no flight
 * reads, since a plan answers its EXPLAIN alone.
 */
const explainReadBy =
	<P>(mode: Mode<P>) =>
	(
		ctx: ServedDbContext,
		installed: ServedTables,
		call: ReadCall
	): Effect.Effect<P, ReadError, CallDeadline> =>
		call.open(unread).pipe(
			Effect.mapError((reason) => new ReadFailure({ reason })),
			Effect.flatMap((opened) => {
				const flight = explainedBy(mode, opened.statement)
				return plansOf(
					ctx,
					readFrame,
					call.advice,
					() => Result.succeed(flight),
					(_, outcomes) => decodedAt(mode, installed, flight[2], 2, outcomes)
				)
			})
		)

/** A read call's statement, its generic plan's estimates (explainReadBy). */
export const explainRead = explainReadBy(estimate)

/**
 * A read call's statement, its generic plan run under EXPLAIN ANALYZE with the call's values (explainReadBy): what each
 * node did beside its estimates, the planning, and the execution's time.
 */
export const explainReadAnalyzed = explainReadBy(analyze)

/**
 * A change member's program for `call` as its flight runs it, rolled back, under `writer`, a Db context whose sessions
 * are the installation owner's and whose prologue takes on the writer (db/explain.ts openExplain): its write
 * statements, each written apart (apply/run.ts statementsApart), then its read-backs' (change.reads), each read-back's
 * statement as apply's flight sends it behind the call (apply/readback.ts readBackFlight), over the same inputs, in the
 * artifact's order; a riding read-back's is a part of the write statement it rides, planned with it. Every setting its
 * statements set for a later one is set to its value over nothing before them, and each carrier's fill runs (see the
 * header).
 */
export const explainWrite = (
	writer: WriterContext,
	installed: ServedTables,
	change: LoadedChange,
	host: HostCall
): Effect.Effect<ReadonlyArray<StatementPlan>, ReadError, CallDeadline> =>
	Effect.flatMap(boundChange(change, host), ({ inputs, backs }) => {
		const entry = change.entry
		/** The write's statements apart, after what they record is set to nothing, each fill run, the rest planned. */
		const explainedOf = (): Result.Result<ReadonlyArray<Explained>, ReadFailure> =>
			Result.mapBoth(statementsApart(inputs.bound), {
				onFailure: (reason) => new ReadFailure({ reason }),
				onSuccess: (apart) => [
					...recordedNothing(entry.program),
					...Arr.flatMap(apart, (one): ReadonlyArray<Explained> =>
						one.part === "fill"
							? [{ kind: "run", statement: one.statement }]
							: explainedBy(estimate, one.statement)
					),
					...Arr.flatMap(backs, (back) => explainedBy(estimate, back))
				]
			})
		return plansOf(
			writer.ctx,
			changeFrame,
			entry.program.advice,
			explainedOf,
			(statements, outcomes) =>
				Result.all(
					Arr.flatMap(statements, (e, index) =>
						e.kind === "planned" ? [decodedAt(estimate, installed, e, index, outcomes)] : []
					)
				)
		)
	})

/**
 * A Db context whose sessions are the installation owner's, sealed as a pool seals a login's, and whose transactions'
 * prologue takes on the installation's writer where a Db's takes on its theory role (db/explain.ts openExplain): the
 * one context a write's statements are explained under, as its flight function runs them. Only openExplain makes one.
 */
export interface WriterContext {
	readonly kind: "writer"
	readonly ctx: ServedDbContext
}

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
