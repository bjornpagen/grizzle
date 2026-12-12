import { Effect, Queue, type Result, Stream } from "effect"
import { type ServedDbContext, dbReadFrame } from "#adapter/db/context.ts"
import type { Deadline } from "#adapter/deadline.ts"
import { type ReadError, ReadFailure } from "#adapter/errors/execution.ts"
import {
	type InputTooLarge,
	LawRejected,
	ParamRejected,
	type UnreadableAnswer
} from "#adapter/errors/failures.ts"
import { readCallError } from "#adapter/live/call-error.ts"
import {
	asReadFailure,
	type FlightFailure,
	type PreparedStatement,
	runFramed
} from "#adapter/wire/batch.ts"
import { leaseRefused } from "#adapter/wire/pool.ts"
import { grizzleBreakText } from "#adapter/witness/classify.ts"
import {
	type FailureOf,
	type AnsweredListEvent,
	type KeyFields,
	KeyedList,
	keyOf,
	type RowKey
} from "#compiler/live/index.ts"
import type { Row } from "#compiler/plan/common.ts"
import { type Advice, defect } from "#compiler/plan/runtime.ts"

/**
 * A read call as the stream of its events (live/events.ts), the one stream a read's every answer is: a call's once and
 * watch, and every re-run of its subscription (live/subscriptions.ts), so the initial value and each re-run send the
 * same named statement through the same frame by construction.
 *
 * It opens with `reset`, naming the key fields its rows are keyed by, once the read has answered: right before its first
 * `upsert`, or before `ready` where it delivers no row. It sends one `upsert` per delivered row the moment its Row is
 * whole, provisional (reader/run.ts Emission: a one-part program's as its row arrives, every other's once its
 * statement has answered); and ends with `ready` once the read's COMMIT answered. A failure ends it with one `error` in
 * place of `ready`, which voids every upsert before it: the acquisition's refusal, the statement's encoding past a
 * bound, any failure of the flight (wire/batch.ts readFailureIn), and an answer that contradicts the program's proofs
 * (UnreadableAnswer), each classified once (live/call-error.ts readCallError). A failure before the read answered a row
 * is the stream's one event: a call whose input PostgreSQL refuses as it binds it (a parameter outside its pattern or
 * domain, ParamRejected, LawRejected), whose session is never acquired or whose statement never encodes, never
 * opened an answer, so no `reset` says one began. The stream itself never fails.
 *
 * Its session is leased for the flight alone and released as the flight ends, before `ready` is sent; interrupting the
 * stream while the flight runs interrupts the flight, which ends once the server has stopped its statement (wire/batch.ts
 * abandon).
 *
 * A decoded row: the record a read's decoder assembles, its head fields by name.
 */
export type DecodedRow = Readonly<Record<string, unknown>>

/**
 * One call of a read, its input read at the boundary: the key fields its rows are keyed by (the served read's key), how
 * its statement is made with its rows' intake, and the decoder of its delivered Rows.
 */
export interface ReadCall {
	readonly fields: KeyFields
	/**
	 * The call's statement, its rows taken by an intake that hands each delivered Row to `emit` the moment it is whole,
	 * and the intake's end, called once the flight answered whole (reader/run.ts ReadIntake); or the statement's
	 * encoding past a bound of its transport.
	 */
	readonly open: (emit: (row: Row) => void) => Effect.Effect<OpenedRead, InputTooLarge>
	readonly decode: (row: Row) => DecodedRow
	/** What the call's transaction is planned under: its read's, or its page's (served/load.ts LoadedRead, LoadedPage). */
	readonly advice: Advice
}

/** A read call's statement and its intake's end (ReadCall.open). */
export interface OpenedRead {
	readonly statement: PreparedStatement
	readonly end: () => Result.Result<void, UnreadableAnswer>
}

/**
 * How one call's events of a read are made (live/events.ts events), as a live read's or an answered read's events: its
 * reset under its key fields, the upsert of each decoded row in delivery order, made by a closure of the call's own,
 * its ready and its error, one a read's run fails with.
 */
export interface ShapeEvents<E> {
	readonly reset: (fields: KeyFields) => E
	readonly upserts: (fields: KeyFields) => (row: DecodedRow) => E
	readonly ready: E
	readonly error: (error: FailureOf<"read">) => E
}

/**
 * A read's events: each upsert carries its row and the key of the row before it, null for the first. One run reads the
 * rows at its call's instant, so it makes an answered read's events alone (live/events.ts AnsweredListEvent), no
 * `remove`: a live read's every re-run makes these too.
 */
export const listEvents: ShapeEvents<AnsweredListEvent<DecodedRow>> = {
	reset: (fields) => ({ _tag: "reset", key: fields }),
	upserts: (fields) => {
		let after: RowKey | null = null
		return (row) => {
			const event: AnsweredListEvent<DecodedRow> = { _tag: "upsert", row, after }
			after = keyOf(fields, row)
			return event
		}
	},
	ready: { _tag: "ready" },
	error: (error) => ({ _tag: "error", error })
}

/**
 * How a read surfaces its flight's failure (wire/batch.ts asReadFailure), the server's refusal by a domain
 * the statement cast a value to read as what it refused (db/context.ts domain): a parameter's value outside its pattern
 * as ParamRejected, a value a domain's or a pattern's domain refuses as LawRejected with the laws it discharges, and a
 * roster domain's refusal as grizzle's defect, which the read dies of.
 */
const readFailureOf =
	(ctx: Pick<ServedDbContext, "domain">) =>
	(failure: FlightFailure): Effect.Effect<never, ReadError> => {
		const error = asReadFailure(failure)
		if (error._tag !== "ReadFailure" || error.reason._tag !== "ServerError") {
			return Effect.fail(error)
		}
		const refusal = ctx.domain(error.reason)
		if (refusal === undefined) {
			return Effect.fail(error)
		}
		switch (refusal.kind) {
			case "defect":
				return Effect.sync(() => defect(grizzleBreakText(refusal.broken, "a read's statement")))
			case "param":
				return Effect.fail(
					new ReadFailure({
						reason: new ParamRejected({ param: refusal.param, patterns: refusal.patterns })
					})
				)
			case "laws":
				return Effect.fail(
					new ReadFailure({ reason: new LawRejected({ refused: refusal.refused }) })
				)
		}
	}

/**
 * The call's one flight on a session of the Db's pool, every delivered Row handed to `emit` as it is whole, by the
 * deadline `deadline` gives as the read starts (adapter/deadline.ts): the lease, the statement, the flight in the Db's
 * read frame, then the intake's end.
 */
const runRead = (
	ctx: Pick<ServedDbContext, "pool" | "prologue" | "domain">,
	call: ReadCall,
	deadline: Effect.Effect<Deadline>,
	emit: (row: Row) => void
): Effect.Effect<void, ReadError> =>
	Effect.scoped(
		Effect.gen(function* () {
			const until = yield* deadline
			const session = yield* Effect.mapError(
				ctx.pool.lease(until),
				leaseRefused((reason) => new ReadFailure({ reason }))
			)
			const opened = yield* Effect.mapError(
				call.open(emit),
				(reason) => new ReadFailure({ reason })
			)
			yield* Effect.catch(
				runFramed(session, until, dbReadFrame(ctx, call.advice), [opened.statement]),
				readFailureOf(ctx)
			)
			return yield* opened.end().pipe(
				Effect.fromResult,
				Effect.mapError((reason) => new ReadFailure({ reason }))
			)
		})
	)

/**
 * One read call's value: its delivered Rows, each decoded as it is whole, keyed by the call's key fields in delivery
 * order (live/keyed.ts KeyedList.of), by the deadline `deadline` gives as the read starts; or the read's failure. A
 * call's once, which no consumer watches: it makes no event and folds none, so its value is the one its events would
 * settle to (readStream, live/fold.ts) at the cost of its rows alone.
 */
export const readValue = (
	ctx: Pick<ServedDbContext, "pool" | "prologue" | "domain">,
	call: ReadCall,
	deadline: Effect.Effect<Deadline>
): Effect.Effect<KeyedList<DecodedRow>, ReadError> =>
	Effect.suspend(() => {
		const rows: Array<DecodedRow> = []
		return Effect.map(
			runRead(ctx, call, deadline, (row) => {
				rows.push(call.decode(row))
			}),
			() => KeyedList.of(call.fields, rows)
		)
	})

/**
 * The sending of a stream's opening event, `reset`: offered at its first call alone, the first row or the ready that
 * follows the read's answer, and never where the stream ends at an error before either (see the header).
 */
const openingOf = <E>(offer: (event: E) => void, reset: E): (() => void) => {
	const pending = [reset]
	return () => {
		for (const event of pending.splice(0)) {
			offer(event)
		}
	}
}

/**
 * The events of one read call through the Db's frame, each made by its shape's `events` (see the header), its every
 * wait ending by the deadline `deadline` gives as the read starts: a call's own, or one minted for each run of a live
 * read.
 */
export const readStream = <E>(
	ctx: Pick<ServedDbContext, "pool" | "prologue" | "domain">,
	call: ReadCall,
	events: ShapeEvents<E>,
	deadline: Effect.Effect<Deadline>
): Stream.Stream<E> =>
	Stream.callback<E>((queue) =>
		Effect.gen(function* () {
			const offer = (event: E): void => {
				Queue.offerUnsafe(queue, event)
			}
			const opening = openingOf(offer, events.reset(call.fields))
			const upsert = events.upserts(call.fields)
			const last = yield* runRead(ctx, call, deadline, (row) => {
				opening()
				offer(upsert(call.decode(row)))
			}).pipe(
				Effect.map(() => {
					opening()
					return events.ready
				}),
				Effect.catch((failure) => Effect.succeed(events.error(readCallError(failure))))
			)
			offer(last)
			Queue.endUnsafe(queue)
		})
	)
