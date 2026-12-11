import * as Arr from "effect/Array"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Result from "effect/Result"
import type * as Scope from "effect/Scope"
import * as Stream from "effect/Stream"
import {
	type FittedCall,
	fittedCall,
	fittedWrite,
	UnitRefused,
	UnitsConflict
} from "#adapter/apply/fitted.ts"
import { type PackFailure, type Packer, packedCalls } from "#adapter/apply/pack.ts"
import {
	admittedFacts,
	callParams,
	type HostCall,
	type FittedWrite,
	fittedMeasured,
	fitWrite,
	type HostRejection,
	hostRejection,
	inputApplyError,
	measuredWrite,
	restOfFlight,
	runWrite
} from "#adapter/apply/run.ts"
import {
	dbCallDeadline,
	dbChangeFrame,
	type DbClock,
	dbReadSla,
	type ServedDbContext
} from "#adapter/db/context.ts"
import { type CallInput, callInput, noFacts, windowedInput } from "#adapter/db/input.ts"
import { after, type CallDeadline, type ReadSla, type Sla } from "#adapter/deadline.ts"
import { toResult } from "#adapter/engine.ts"
import {
	type ApplyError,
	type ReadError,
	ReadFailure,
	TransportFailure
} from "#adapter/errors/execution.ts"
import type { CallInputRefused } from "#adapter/errors/failures.ts"
import { applyCallError, readCallError } from "#adapter/live/call-error.ts"
import { routeKeys } from "#adapter/live/router.ts"
import type { Live, LiveAnswer } from "#adapter/live/subscriptions.ts"
import { boundWindow } from "#adapter/page/execute.ts"
import { windowCall } from "#adapter/page/window.ts"
import type { ExecutionInputs } from "#adapter/reader/execution.ts"
import { hostParams, type ParamValues, readKeyValues } from "#adapter/reader/params.ts"
import { executionInputs } from "#adapter/reader/relations.ts"
import { programStatement, readIntake } from "#adapter/reader/run.ts"
import {
	type DecodedRow,
	listEvents,
	type ReadCall,
	readStream,
	type ShapeEvents
} from "#adapter/reader/stream.ts"
import {
	explainRead,
	explainReadAnalyzed,
	explainWrite,
	type WriterContext
} from "#adapter/served/explain.ts"
import type {
	ChangeCall,
	LoadedChange,
	LoadedMember,
	LoadedPage,
	LoadedRead,
	LoadedVariants
} from "#adapter/served/load.ts"
import { measureChange, measureRead } from "#adapter/served/measure.ts"
import type { CallMeasure, ExecutedStatement, StatementPlan } from "#adapter/types/db.ts"
import {
	type Frame,
	type FrameClock,
	takenRows,
	transactionFrameClock
} from "#adapter/wire/batch.ts"
import { leaseRefused } from "#adapter/wire/pool.ts"
import {
	type AnswerFailure,
	diffList,
	type FailureOf,
	fold,
	type AnsweredListEvent,
	type KeyedList,
	type ListEvent,
	opening,
	type ReadState,
	type ShapeFailure,
	type WriteEvent,
	type WriteOutcome
} from "#compiler/live/index.ts"
import type { CallLocks } from "#compiler/plan/change.ts"
import type { EncodingFailure } from "#compiler/plan/common.ts"
import {
	calledInput,
	clockInstantName,
	defect,
	encodeFailure,
	type RouteKey,
	slotPlace,
	statedInstant,
	variantOn
} from "#compiler/plan/runtime.ts"
import type { ServedReadLive, ServedTables } from "#compiler/plan/serve.ts"

/**
 * A served Db's workload handles: each member its layer loaded for the Db's role (served/load.ts LoadedMember), run on
 * the Db's pool, under its name. Every member offers `once(input)` and, but an answered read, `watch(input)`
 * (ServedCalls), its input read once at this boundary (db/input.ts), and a read or change member its explains, which
 * plan exactly the statements its once sends. A handle's calls take the arguments its input stands for (typedBy): none
 * for a member that takes no input. A handle lives as long as the layer that loaded its program.
 *
 * - A read, a key and a paged member read: `watch` is the read's events (reader/stream.ts readStream), reset, an
 *   upsert per row as it decodes, provisional, then ready after its COMMIT; `once` is those events folded to ready
 *   (live/fold.ts), the read's value, or the error that ended them. A key member's parameters are its key's values,
 *   read off its input's params by the key's fields; a paged member's window selects its template and its anchor. An
 *   answered read (served/forms.ts ServedReadLive `answered`), a clocked one among them, has no watch: its answer is one
 *   call's events then `end`, which no change follows, and it registers no subscription.
 * - A change member writes: `once` is its outcome after its COMMIT, accepted with its counts and read-backs or
 *   unchanged, and every refusal is its CallError, the laws' rejection and a fact outside the world included; `watch`
 *   is that outcome, or that error, then end. Its facts are its array members' where its ChangeSet holds some, else `{}`.
 *
 * Every failure is classified once (live/call-error.ts readCallError, applyCallError), so an answer's error event and
 * once's error are one CallError, of the kinds its answer ends with (live/events.ts ShapeFailure).
 *
 * A member's calls over JavaScript values, by the shape of its answer, so a call's events and its value are typed by
 * its shape: what a typed handle views (types/db MemberHandle) and what the HTTP handler calls by name. Its `once` half
 * is OnceCalls.
 */
export type ServedCalls =
	| (Extract<OnceCalls, { readonly shape: "list" }> & {
			readonly watch: (input: unknown) => Stream.Stream<ListEvent<DecodedRow>, never, ReadSla>
	  })
	| (Extract<OnceCalls, { readonly shape: "answeredList" }> & {
			readonly answer: (
				input: unknown
			) => Stream.Stream<AnsweredListEvent<DecodedRow>, never, CallDeadline>
	  })
	| (Extract<OnceCalls, { readonly shape: "write" }> & {
			readonly watch: (
				input: unknown
			) => Stream.Stream<WriteEvent<WrittenOutcome>, never, CallDeadline>
	  })

/**
 * A member's `once` alone, by the shape of its answer: the once half of every member's calls (ServedCalls), each bound
 * by the deadline of the call it runs in (adapter/deadline.ts CallDeadline).
 */
export type OnceCalls =
	| {
			readonly shape: "list"
			readonly once: (
				input: unknown
			) => Effect.Effect<KeyedList<DecodedRow>, FailureOf<"read">, CallDeadline>
	  }
	| {
			readonly shape: "answeredList"
			readonly once: (
				input: unknown
			) => Effect.Effect<KeyedList<DecodedRow>, ShapeFailure<"answeredList">, CallDeadline>
	  }
	| {
			readonly shape: "write"
			readonly once: (
				input: unknown
			) => Effect.Effect<WrittenOutcome, ShapeFailure<"write">, CallDeadline>
	  }

/** What a write member's once answers: a ChangeSet's outcome over its read-backs. */
export type WrittenOutcome = WriteOutcome<unknown, string>

/**
 * A read member's call parsed from its input: its read call, and the execution inputs its statement binds, which its
 * subscription routes by.
 */
export interface ParsedRead {
	readonly call: ReadCall
	readonly inputs: ExecutionInputs
}

/**
 * A call's parameters `params`, read at its boundary, with the instant its Db's clock `clock` states among them: under
 * a moved clock (Db.openMoved), a program that declares the clock's stated instant among its parameters `declared`
 * (engine check/clock.ts sourcedParams), a clocked read's or a change's, reads `clock`'s instant once, at its call, and
 * holds it under the instant's name in PostgreSQL's own coordinate (engine core/clock.ts statedInstant), an instant
 * timestamptz cannot hold refused as the instant's EncodingFailure, `instantRange`, before any statement; every other call, and every call of a Db over the database's own clock, holds its
 * parameters as read. The one place a call states its clock, its once, its watch and its explains alike: a key's and a
 * page's program, which the engine compiles under the transaction's clock alone (program/workload/value.ts
 * UnclockedReadDesc), declares no instant and states none.
 */
const statedAt = (
	clock: DbClock,
	declared: ReadonlyArray<{ readonly name: string }>,
	params: ParamValues
): Effect.Effect<ParamValues, EncodingFailure> => {
	switch (clock.kind) {
		case "transaction":
			return Effect.succeed(params)
		case "moved":
			return Arr.some(declared, (param) => param.name === clockInstantName)
				? Effect.flatMap(clock.instant, (at) =>
						toResult(statedInstant(at)).pipe(
							Result.map((micros) => ({ ...params, [clockInstantName]: micros })),
							Result.mapError(() => encodeFailure("instantRange", slotPlace(clockInstantName))),
							Effect.fromResult
						)
					)
				: Effect.succeed(params)
	}
}

/**
 * A read's execution inputs from the caller's parameters, read as the program `name` its workload serves it under
 * (reader/params.ts hostParams), the instant its Db's clock states among them (statedAt), then encoded
 * (reader/relations.ts).
 */
const readInputs = (
	clock: DbClock,
	name: string,
	read: LoadedRead,
	params: unknown
): Effect.Effect<ExecutionInputs, ReadError> =>
	hostParams(name, read.params, params).pipe(
		Effect.flatMap((values) =>
			Effect.mapError(statedAt(clock, read.params, values), (reason) => new ReadFailure({ reason }))
		),
		Effect.flatMap((values) =>
			executionInputs(read.codecs, values).pipe(
				Effect.fromResult,
				Effect.mapError((reason) => new ReadFailure({ reason }))
			)
		)
	)

/**
 * The call of the read member `name` over `params`, each call's rows read by its program's intake (reader/run.ts
 * readIntake).
 */
const programCall = (
	clock: DbClock,
	name: string,
	read: LoadedRead,
	params: unknown
): Effect.Effect<ParsedRead, ReadError> =>
	Effect.map(readInputs(clock, name, read, params), (inputs) => ({
		inputs,
		call: {
			fields: read.key.fields,
			decode: read.read,
			advice: read.advice,
			open: (emit) => {
				const intake = readIntake(read.program, inputs.params, emit)
				return Effect.map(
					programStatement(read.program, inputs, takenRows(intake.take)),
					(statement) => ({ statement, end: intake.end })
				)
			}
		}
	}))

/** The refusal of an input at the boundary, as a read's. */
const refusedRead = (reason: CallInputRefused): ReadFailure => new ReadFailure({ reason })

/** A read or key member's input: its parameters, and no facts. */
const readInput = (input: unknown): Effect.Effect<CallInput, ReadError> =>
	callInput(input).pipe(
		Result.flatMap((read) => Result.map(noFacts(read.facts), () => read)),
		Effect.fromResult,
		Effect.mapError(refusedRead)
	)

/** The read member `name`'s call (programCall) from its input. */
const parseRead =
	(clock: DbClock, name: string, read: LoadedRead) =>
	(input: unknown): Effect.Effect<ParsedRead, ReadError> =>
		Effect.flatMap(readInput(input), (given) => programCall(clock, name, read, given.params))

/**
 * The key member `name`'s call from its input: its parameters are its key's values, read off its params by the key's
 * fields.
 */
const parseKey =
	(clock: DbClock, name: string, read: LoadedRead, fields: ReadonlyArray<string>) =>
	(input: unknown): Effect.Effect<ParsedRead, ReadError> =>
		Effect.flatMap(readInput(input), (given) =>
			readKeyValues(fields, given.params).pipe(
				Effect.fromResult,
				Effect.mapError(refusedRead),
				Effect.flatMap((values) => programCall(clock, name, read, values))
			)
		)

/**
 * The paged member `name`'s call from its input: its window read against the page's comparators (page/window.ts), its template
 * the window's anchor selects, its rows read once its statement has answered (page/execute.ts windowIntake) and decoded
 * by the decoder bound to that template.
 */
const parseWindow =
	(clock: DbClock, name: string, read: LoadedRead, page: LoadedPage) =>
	(input: unknown): Effect.Effect<ParsedRead, ReadError> =>
		Effect.gen(function* () {
			const given = yield* windowedInput(input).pipe(
				Result.flatMap((windowed) =>
					Result.flatMap(noFacts(windowed.facts), () =>
						Result.map(windowCall(windowed.window, page.runtime.anchors), (call) => ({
							params: windowed.params,
							call
						}))
					)
				),
				Effect.fromResult,
				Effect.mapError(refusedRead)
			)
			const inputs = yield* readInputs(clock, name, read, given.params)
			const window = boundWindow(page.runtime, given.call)
			return {
				inputs,
				call: {
					fields: read.key.fields,
					decode: window.decoder(page.reads),
					advice: page.advice,
					open: (emit) => {
						const intake = window.intake(emit)
						return window
							.statement(inputs, takenRows(intake.take))
							.pipe(Effect.map((statement) => ({ statement, end: intake.end })))
					}
				}
			}
		})

/**
 * A loaded member by what its calls do over a Db's context: a read, a key or a paged member reads, by its read and the
 * parse of its input into its call (parseRead, parseKey, parseWindow), under the Db's clock; a change writes, by the
 * variant the Db's claims choose (variantOf), chosen here once. The one dispatch on a member's kind every call, watch,
 * explain and handle of it reads.
 */
type MemberWork =
	| {
			readonly kind: "read"
			readonly read: LoadedRead
			readonly parse: (input: unknown) => Effect.Effect<ParsedRead, ReadError>
	  }
	| { readonly kind: "change"; readonly change: LoadedChange }

const workOf = (ctx: ServedDbContext, member: LoadedMember): MemberWork => {
	switch (member.kind) {
		case "read":
			return {
				kind: "read",
				read: member.read,
				parse: parseRead(ctx.dbClock, member.name, member.read)
			}
		case "key":
			return {
				kind: "read",
				read: member.read,
				parse: parseKey(ctx.dbClock, member.name, member.read, member.fields)
			}
		case "paged":
			return {
				kind: "read",
				read: member.read,
				parse: parseWindow(ctx.dbClock, member.name, member.read, member.page)
			}
		case "change":
			return { kind: "change", change: variantOf(ctx, member.variants) }
	}
}

/**
 * How a live read answers, beside how its events are made (reader/stream.ts ShapeEvents): its `end`, its events folded
 * from before its reset (live/fold.ts), which once settles, and the least change between two of its values, which it
 * sends after each re-run (live/subscriptions.ts LiveAnswer).
 */
interface ShapeAnswer<E> extends ShapeEvents<E>, LiveAnswer<DecodedRow, E> {
	readonly error: (error: AnswerFailure<"live">) => E
}

/** A live read's answer: its error event of any of the failures a live read's answer ends with. */
const liveAnswer: ShapeAnswer<ListEvent<DecodedRow>> = {
	...listEvents,
	error: (error) => ({ _tag: "error", error }),
	end: { _tag: "end" },
	settle: (events) => fold(opening<DecodedRow, AnswerFailure<"live">>(), events),
	diff: diffList
}

/**
 * How an answered read answers, at its call's instant alone (an answered(...) or a clocked member's), beside how its
 * events are made: its `end`, which follows its ready, and its events folded from before its reset into its value.
 */
interface AnsweredAnswer<E> extends ShapeEvents<E> {
	readonly end: E
	readonly settle: (events: ReadonlyArray<E>) => ReadState<DecodedRow, ShapeFailure<"answeredList">>
}

/** An answered read's answer. */
const answeredAnswer: AnsweredAnswer<AnsweredListEvent<DecodedRow>> = {
	...listEvents,
	end: { _tag: "end" },
	settle: (events) => fold(opening<DecodedRow, ShapeFailure<"answeredList">>(), events)
}

/** What wakes a live read's watch (served/forms.ts ServedReadLive): every arm but an answered read's, which has none. */
type Routing = Exclude<ServedReadLive, { readonly kind: "answered" }>

/**
 * The routing keys a live read's call is registered under, by what wakes it (`routing`): a routed read's, its served
 * footprint's bound with the call's inputs (live/router.ts routeKeys); a constant read's none, since no change of a row
 * changes it.
 */
const keysOf = (
	routing: Routing,
	read: LoadedRead,
	parsed: ParsedRead
): ReadonlyArray<RouteKey> => {
	switch (routing.kind) {
		case "constant":
			return []
		case "routed":
			return routeKeys(routing.footprint, read.codecs, parsed.inputs)
	}
}

/**
 * A read's call registered live on its Db's layer's registry (live/subscriptions.ts), what its watch runs: its run is
 * the call's own statement through the Db's read frame (reader/stream.ts readStream), each run bound by a deadline of
 * its own, `sla` from the moment it starts (adapter/deadline.ts ReadSla), its routing keys its read's (keysOf), and its
 * expiry its Db's. A constant read is registered under no key, so no change of a row reaches it, and only its source's
 * loss ends it, a migration's `stale` among them.
 */
const registered = <E>(
	ctx: ServedDbContext,
	routing: Routing,
	read: LoadedRead,
	answer: ShapeAnswer<E>,
	parsed: ParsedRead,
	sla: Sla
): Effect.Effect<Live<E>, never, Scope.Scope> =>
	ctx.subscriptions.register({
		read: readStream(ctx, parsed.call, answer, after(sla)),
		answer,
		keys: keysOf(routing, read, parsed),
		expiry: ctx.expiry
	})

/**
 * A live read member's registration for one input, exactly what its watch registers (readCalls), each read it runs
 * bound by `sla`, for as long as the scope it is made in: a suite keeps its `state` while it pulls its `initial` and
 * `changes` itself. An input that does not parse is the call's error; an answered read, which registers nothing, and a
 * write member are none.
 */
export const liveRead = (
	ctx: ServedDbContext,
	member: LoadedMember,
	input: unknown,
	sla: Sla
): Option.Option<Effect.Effect<Live<ListEvent<DecodedRow>>, FailureOf<"read">, Scope.Scope>> => {
	const live = (
		read: LoadedRead,
		parse: (input: unknown) => Effect.Effect<ParsedRead, ReadError>
	): Option.Option<Effect.Effect<Live<ListEvent<DecodedRow>>, FailureOf<"read">, Scope.Scope>> => {
		const routing = read.live
		switch (routing.kind) {
			case "answered":
				return Option.none()
			case "constant":
			case "routed":
				return parse(input).pipe(
					Effect.mapError(readCallError),
					Effect.flatMap((parsed) => registered(ctx, routing, read, liveAnswer, parsed, sla)),
					Option.some
				)
		}
	}
	const work = workOf(ctx, member)
	switch (work.kind) {
		case "read":
			return live(work.read, work.parse)
		case "change":
			return Option.none()
	}
}

/**
 * A live read's calls (see the header): its input parsed by `parse`, a refusal of which is its one error event
 * then `end`; once its events settled to ready, the read's value, or the error that ended them. Its watch is live
 * (live/subscriptions.ts): registered on the layer's registry under its routing keys (keysOf), a constant read's none,
 * before its first run, then that run's events, then each change of its value after its ready, until the Db's token
 * expires, its source is lost, a migration of the installation among the losses, a run fails, or its consumer stops.
 */
const readCalls = <E>(
	ctx: ServedDbContext,
	routing: Routing,
	read: LoadedRead,
	answer: ShapeAnswer<E>,
	parse: (input: unknown) => Effect.Effect<ParsedRead, ReadError>
): {
	readonly once: (
		input: unknown
	) => Effect.Effect<KeyedList<DecodedRow>, FailureOf<"read">, CallDeadline>
	readonly watch: (input: unknown) => Stream.Stream<E, never, ReadSla>
} => {
	const refused = (failure: ReadError): Stream.Stream<E> =>
		Stream.make(answer.error(readCallError(failure)))
	const live = (parsed: ParsedRead): Stream.Stream<E, never, ReadSla> =>
		Effect.flatMap(dbReadSla(ctx), (sla) =>
			registered(ctx, routing, read, answer, parsed, sla)
		).pipe(
			Effect.map((registration) => Stream.concat(registration.initial, registration.changes)),
			Stream.unwrap
		)
	return {
		watch: (input) =>
			parse(input).pipe(
				Effect.match({
					onFailure: (failure): Stream.Stream<E, never, ReadSla> =>
						failure.pipe(refused, Stream.concat(Stream.make(answer.end))),
					onSuccess: live
				}),
				Stream.unwrap
			),
		once: readOnce(callEvents(ctx, answeredAnswer, parse), answeredAnswer.settle)
	}
}

/**
 * One call's events of a read, its input parsed by `parse`: a refusal of the input its one error event; else its run
 * (reader/stream.ts readStream), from its reset to its ready or its error, by the deadline of the call it runs in.
 */
const callEvents =
	<E>(
		ctx: ServedDbContext,
		events: ShapeEvents<E>,
		parse: (input: unknown) => Effect.Effect<ParsedRead, ReadError>
	) =>
	(input: unknown): Stream.Stream<E, never, CallDeadline> =>
		Effect.zip(parse(input), dbCallDeadline(ctx)).pipe(
			Effect.match({
				onFailure: (failure) => Stream.make(events.error(readCallError(failure))),
				onSuccess: ([parsed, deadline]) =>
					readStream(ctx, parsed.call, events, Effect.succeed(deadline))
			}),
			Stream.unwrap
		)

/** A read's once: one call's events (`events`) settled to ready by `settle`, the read's value, or the error that ended them. */
const readOnce =
	<E, Failure>(
		events: (input: unknown) => Stream.Stream<E, never, CallDeadline>,
		settle: (events: ReadonlyArray<E>) => ReadState<DecodedRow, Failure>
	) =>
	(input: unknown): Effect.Effect<KeyedList<DecodedRow>, Failure, CallDeadline> =>
		Effect.flatMap(events(input).pipe(Stream.runCollect), (collected) => {
			const state = settle(collected)
			switch (state._tag) {
				case "ready":
					return Effect.succeed(state.value)
				case "failed":
					return Effect.fail(state.error)
				case "opening":
				case "provisional":
					return Effect.sync(() => defect("a read's events end at its ready or its error"))
			}
		})

/**
 * An answered read's calls, at its call's instant alone (an answered(...) or a clocked member's): its answer, one
 * call's events then `end`, which no change follows, since no change wakes it and time passing is no change; and its
 * once, those events settled to ready. It registers no subscription.
 */
const answeredCalls = <E>(
	ctx: ServedDbContext,
	answer: AnsweredAnswer<E>,
	parse: (input: unknown) => Effect.Effect<ParsedRead, ReadError>
): {
	readonly once: (
		input: unknown
	) => Effect.Effect<KeyedList<DecodedRow>, ShapeFailure<"answeredList">, CallDeadline>
	readonly answer: (input: unknown) => Stream.Stream<E, never, CallDeadline>
} => {
	const events = callEvents(ctx, answer, parse)
	return {
		answer: (input) => Stream.concat(events(input), Stream.make(answer.end)),
		once: readOnce(events, answer.settle)
	}
}

/**
 * A read's calls by how it is called (served/forms.ts ServedReadLive), its input parsed by `parse`: an answered read's
 * once and answer, and no watch (answeredCalls); a live one's once and watch, woken as its routing says (readCalls).
 */
const readMemberCalls = (
	ctx: ServedDbContext,
	read: LoadedRead,
	parse: (input: unknown) => Effect.Effect<ParsedRead, ReadError>
): ServedCalls => {
	const routing = read.live
	switch (routing.kind) {
		case "answered":
			return { shape: "answeredList", ...answeredCalls(ctx, answeredAnswer, parse) }
		case "constant":
		case "routed":
			return { shape: "list", ...readCalls(ctx, routing, read, liveAnswer, parse) }
	}
}

/**
 * A write's once and watch from its one Effect: watch is its outcome, or its error, then end, each sent once the
 * Effect settled.
 */
const writeCalls = (
	write: (input: unknown) => Effect.Effect<WrittenOutcome, ShapeFailure<"write">, CallDeadline>
): ServedCalls => ({
	shape: "write",
	once: write,
	watch: (input) =>
		write(input).pipe(
			Effect.match({
				onFailure: (error): Stream.Stream<WriteEvent<WrittenOutcome>> =>
					Stream.make({ _tag: "error", error }, { _tag: "end" }),
				onSuccess: (outcome): Stream.Stream<WriteEvent<WrittenOutcome>> =>
					Stream.make({ _tag: "outcome", outcome }, { _tag: "end" })
			}),
			Stream.unwrap
		)
})

/** The host call of a change's input: its parameters, with its facts where its ChangeSet holds array members, else `{}`. */
const hostCallOf = (
	call: ChangeCall,
	input: CallInput
): Result.Result<HostCall, CallInputRefused | EncodingFailure> => {
	switch (call.kind) {
		case "params":
			return Result.flatMap(noFacts(input.facts), () => call.call(input.params))
		case "facts":
			return call.call(input.facts, input.params)
	}
}

/**
 * A change's host call from a caller's input (hostCallOf), the instant its Db's clock states among its parameters
 * (statedAt).
 */
const changeInput = (
	clock: DbClock,
	change: LoadedChange,
	input: unknown
): Effect.Effect<HostCall, CallInputRefused | EncodingFailure> =>
	callInput(input).pipe(
		Result.flatMap((given) => hostCallOf(change.call, given)),
		Effect.fromResult,
		Effect.flatMap((host) =>
			statedAt(clock, change.entry.program.params, host.params).pipe(
				Effect.map((params): HostCall => ({ ...host, params }))
			)
		)
	)

/**
 * The instant a change's transaction states for the installation's clock (wire/batch.ts FrameClock): under a moved
 * clock the one its call states, which statedAt holds among its parameters, every ChangeSet of a moved file declaring
 * it (engine check/clock.ts sourcedParams); else none, the transaction's own.
 */
const frameClockOf = (clock: DbClock, params: ParamValues): FrameClock => {
	switch (clock.kind) {
		case "transaction":
			return transactionFrameClock
		case "moved": {
			const micros = params[clockInstantName]
			return typeof micros === "bigint"
				? { kind: "moved", micros }
				: defect("a moved Db's ChangeSet holds its call's stated instant among its parameters")
		}
	}
}

/**
 * A loaded ChangeSet's call for `host` fitted before any session is leased (run.ts fitWrite): its inputs encoded as its
 * flight sends them, a same-key pair the host already refuses answered as invariant-rejected before any SQL, and its
 * flight measured by the checks its leased session makes, in its Db's frame.
 */
const fitChange = (
	ctx: ServedDbContext,
	change: LoadedChange,
	host: HostCall
): Effect.Effect<FittedWrite<unknown> | HostRejection, ApplyError> =>
	fitWrite(changeFrame(ctx, change, host), change.entry, host, change.reads, ctx.wire)

/** The frame a change's call of `host` runs in: its Db's, with the instant its parameters state (frameClockOf). */
const changeFrame = (ctx: ServedDbContext, change: LoadedChange, host: HostCall): Frame =>
	dbChangeFrame(
		ctx,
		change.entry.program.immediate,
		change.entry.program.advice,
		frameClockOf(ctx.dbClock, host.params)
	)

/**
 * How a change member's pack binds (apply/pack.ts Packer), every unit's facts under `params`: a unit read as a call of its
 * facts (changeInput), its parameters read, its facts admitted once and its write settled alone and measured, with the
 * rest of its flight; a run of one unit fitted of its measured write; a run of several settled as one call of their
 * admissions and fitted.
 */
const changePacker = (ctx: ServedDbContext, change: LoadedChange, params: unknown): Packer => ({
	unit: (unit) =>
		Effect.gen(function* () {
			const host = yield* Effect.mapError(
				changeInput(ctx.dbClock, change, { params, facts: unit }),
				inputApplyError
			)
			const read = yield* Effect.mapError(callParams(change.entry, host), inputApplyError)
			const admitted = yield* admittedFacts(change.entry, host.members).pipe(
				Effect.fromResult,
				Effect.mapError(inputApplyError)
			)
			const alone = yield* measuredWrite(change.entry, read, [admitted]).pipe(
				Effect.fromResult,
				Effect.mapError(inputApplyError)
			)
			if (alone.kind === "rejected") {
				return alone
			}
			const frame = changeFrame(ctx, change, host)
			const rest = yield* restOfFlight(frame, change.reads, read, ctx.wire)
			return {
				kind: "unit",
				frame,
				params: read,
				admitted,
				alone,
				rest
			} as const
		}),
	alone: (unit) =>
		fittedMeasured(
			unit.frame,
			change.entry,
			unit.params,
			unit.alone,
			[unit.admitted],
			change.reads,
			ctx.wire
		),
	several: (units) =>
		Effect.gen(function* () {
			const [first] = units
			const measured = yield* measuredWrite(
				change.entry,
				first.params,
				Arr.map(units, (unit) => unit.admitted)
			).pipe(Effect.fromResult, Effect.mapError(inputApplyError))
			return measured.kind === "rejected"
				? measured
				: yield* fittedMeasured(
						first.frame,
						change.entry,
						first.params,
						measured,
						Arr.map(units, (unit) => unit.admitted),
						change.reads,
						ctx.wire
					)
		})
})

/**
 * A fitted call's one transaction on a session of the Db's pool (run.ts runWrite), the lease and every flight by the
 * call's deadline, whose acquisition's refusal is a TransportFailure at stage acquire; a host rejection its
 * InvariantRejected, before any SQL.
 */
const runFitted = (
	ctx: ServedDbContext,
	fitted: FittedWrite<unknown> | HostRejection
): Effect.Effect<WrittenOutcome, ApplyError, CallDeadline> =>
	fitted.kind === "rejected"
		? Effect.fail(hostRejection(fitted))
		: Effect.flatMap(dbCallDeadline(ctx), (deadline) =>
				Effect.mapError(
					ctx.pool.lease(deadline),
					leaseRefused((reason) => new TransportFailure({ reason }))
				).pipe(
					Effect.flatMap((session) => runWrite(session, deadline, fitted)),
					Effect.scoped
				)
			)

/** One application of a loaded ChangeSet for `host`: its call fitted (`fitChange`), then run (`runFitted`). */
const applyChange = (
	ctx: ServedDbContext,
	change: LoadedChange,
	host: HostCall
): Effect.Effect<WrittenOutcome, ApplyError, CallDeadline> =>
	Effect.flatMap(fitChange(ctx, change, host), (fitted) => runFitted(ctx, fitted))

/**
 * A change's one application for a caller's input (changeInput, applyChange), its outcome and its failure as the
 * runtime meets them, before a change member's once reads them as the call's (changeWrite): what a suite of the write
 * runtime itself judges, a TransientFailure's reason and a refused stratum's CompileError among them.
 */
export const changeApplication =
	(ctx: ServedDbContext, change: LoadedChange) =>
	(input: unknown): Effect.Effect<WrittenOutcome, ApplyError, CallDeadline> =>
		changeInput(ctx.dbClock, change, input).pipe(
			Effect.mapError(inputApplyError),
			Effect.flatMap((host) => applyChange(ctx, change, host))
		)

/** A change member's write: its one application (changeApplication), its outcome or its error read as its CallError. */
const changeWrite =
	(ctx: ServedDbContext, change: LoadedChange) =>
	(input: unknown): Effect.Effect<WrittenOutcome, AnswerFailure<"change">, CallDeadline> =>
		Effect.mapError(changeApplication(ctx, change)(input), applyCallError)

/**
 * A change member's fit, run and pack (types/db ChangeFit): `fit`, a call fitted before any session is leased
 * (`fitChange`), refused as once refuses it, which leases nothing and so meets no deadline; `run`, a fitted call's one
 * transaction (`runFitted`), answered as once answers it, by the deadline of the call it runs in; `pack`, a loader's units packed into fitted calls in order (apply/pack.ts packedCalls). Once is fit then
 * run (`applyChange`): the same code.
 */
export interface ChangeFits {
	readonly locks: CallLocks
	readonly fit: (input: unknown) => Effect.Effect<FittedCall, AnswerFailure<"change">>
	readonly run: (
		call: FittedCall
	) => Effect.Effect<WrittenOutcome, AnswerFailure<"change">, CallDeadline>
	readonly pack: (given: {
		readonly params: unknown
		readonly units: Iterable<unknown>
	}) => Stream.Stream<
		{ readonly first: number; readonly last: number; readonly call: FittedCall },
		AnswerFailure<"change"> | UnitRefused | UnitsConflict
	>
}

const changeFits = (ctx: ServedDbContext, change: LoadedChange): ChangeFits => {
	/** A fitted call of `host`, or the refusal once would meet: a host rejection as its outcome's CallError. */
	const fitted = (host: HostCall): Effect.Effect<FittedCall, AnswerFailure<"change">> =>
		fitChange(ctx, change, host).pipe(
			Effect.mapError(applyCallError),
			Effect.flatMap((write) =>
				write.kind === "rejected"
					? Effect.fail(rejectionError(write))
					: Effect.succeed(fittedCall(write))
			)
		)
	return {
		fit: (input) =>
			changeInput(ctx.dbClock, change, input).pipe(
				Effect.mapError((reason) => applyCallError(inputApplyError(reason))),
				Effect.flatMap(fitted)
			),
		run: (call) => {
			const write = fittedWrite(call)
			/** Whether the call is this member's and its frame's prologue (its role, its claims) this Db's. */
			const fittedHere = write.entry === change.entry && write.frame.prologue === ctx.prologue
			return fittedHere
				? Effect.mapError(runFitted(ctx, write), applyCallError)
				: Effect.sync(() => defect("a FittedCall is run by the member of the Db that fitted it"))
		},
		locks: change.entry.program.locks,
		pack: (given) =>
			packedCalls(given.units, changePacker(ctx, change, given.params), ctx.wire.limits).pipe(
				Stream.map((packed) => ({
					first: packed.first,
					last: packed.last,
					call: fittedCall(packed.write)
				})),
				Stream.mapError(packError)
			)
	}
}

/** A unit's refusal as the CallError its once would meet: a host rejection as its outcome's. */
const unitError = (error: ApplyError | HostRejection): AnswerFailure<"change"> =>
	"_tag" in error ? applyCallError(error) : rejectionError(error)

/** A host rejection as the CallError its once meets (applyCallError of its InvariantRejected). */
const rejectionError = (rejection: HostRejection): AnswerFailure<"change"> =>
	applyCallError(hostRejection(rejection))

/** Packing's refusal as a handle's: each refusal as the CallError its once would meet, a unit's with its position. */
const packError = (failure: PackFailure): AnswerFailure<"change"> | UnitRefused | UnitsConflict => {
	switch (failure.kind) {
		case "run":
			return applyCallError(failure.error)
		case "unit":
			return new UnitRefused({ unit: failure.unit, error: unitError(failure.error) })
		case "conflict":
			return new UnitsConflict({
				first: failure.first,
				second: failure.second,
				error: rejectionError(failure.rejection)
			})
	}
}

/** The change a Db runs: the one compiled for the fill contexts its claims hold a fact of. */
export const variantOf = (ctx: ServedDbContext, variants: LoadedVariants): LoadedChange =>
	variantOn(variants, (context) => ctx.claims.has(context))

/**
 * The parse of a read member's input into its call (ParsedRead), by the member's kind: a read's, a key's and a paged
 * member's; a write member has none. What a suite reads a member's statement and rows through when it runs flights of
 * its own beside the read's (two artifacts in one snapshot, a flight's statements counted).
 */
export const readCallOf = (
	ctx: ServedDbContext,
	member: LoadedMember
): Option.Option<(input: unknown) => Effect.Effect<ParsedRead, ReadError>> => {
	const work = workOf(ctx, member)
	switch (work.kind) {
		case "read":
			return Option.some(work.parse)
		case "change":
			return Option.none()
	}
}

/** A change member's fit, run and pack as its handle holds them: its fit typed by its caller's input (Typed). */
const fitsOf = (fits: ChangeFits, typed: Typed): HandleFits => ({ ...fits, fit: typed(fits.fit) })

/** A change member's fit, run and pack as its handle holds them, its fit typed (TypedCall). */
type HandleFits = Omit<ChangeFits, "fit"> & {
	readonly fit: TypedCall<Effect.Effect<FittedCall, AnswerFailure<"change">>>
}

/** A loaded change member's fit, run and pack over a Db's context (`changeFits`); a read member has none. */
export const memberFits = (ctx: ServedDbContext, member: LoadedMember): ChangeFits => {
	const work = workOf(ctx, member)
	switch (work.kind) {
		case "read":
			return defect(`the read member ${member.name} fits no call`)
		case "change":
			return changeFits(ctx, work.change)
	}
}

/** A loaded member's calls over a Db's context (see the header). */
export const memberCalls = (ctx: ServedDbContext, member: LoadedMember): ServedCalls =>
	workCalls(ctx, workOf(ctx, member))

/** A member's calls by its work (workOf). */
const workCalls = (ctx: ServedDbContext, work: MemberWork): ServedCalls => {
	switch (work.kind) {
		case "read":
			return readMemberCalls(ctx, work.read, work.parse)
		case "change":
			return writeCalls(changeWrite(ctx, work.change))
	}
}

/**
 * A served member's explains and its measure, by what it is: a read's, a key's and a paged member's estimate and analyze
 * the statement its once sends, of the call its input parses to; a change's estimates every statement its once sends.
 * Each explain is named by the login's served tables (served/explain.ts). Each member's measure runs the call its input
 * parses to, rolled back, its deferred work fired (served/measure.ts).
 */
export type MemberExplains =
	| {
			readonly kind: "read"
			readonly explain: (input: unknown) => Effect.Effect<StatementPlan, ReadError, CallDeadline>
			readonly explainAnalyze: (
				input: unknown
			) => Effect.Effect<ExecutedStatement, ReadError, CallDeadline>
			readonly measure: (input: unknown) => Effect.Effect<CallMeasure, ReadError, CallDeadline>
	  }
	| {
			readonly kind: "change"
			readonly measure: (input: unknown) => Effect.Effect<CallMeasure, ReadError, CallDeadline>
	  }

/** A read member's explains, of the call its input parses to by `parse`. */
const readExplains = (
	ctx: ServedDbContext,
	installed: ServedTables,
	parse: (input: unknown) => Effect.Effect<ParsedRead, ReadError>
): MemberExplains => ({
	kind: "read",
	explain: (input) =>
		Effect.flatMap(parse(input), (parsed) => explainRead(ctx, installed, parsed.call)),
	explainAnalyze: (input) =>
		Effect.flatMap(parse(input), (parsed) => explainReadAnalyzed(ctx, installed, parsed.call)),
	measure: (input) => Effect.flatMap(parse(input), (parsed) => measureRead(ctx, parsed.call))
})

/** A loaded member's explains over a Db's context, named by the login's served tables `installed` (MemberExplains). */
export const memberExplains = (
	ctx: ServedDbContext,
	installed: ServedTables,
	member: LoadedMember
): MemberExplains => workExplains(ctx, installed, workOf(ctx, member))

/** A member's explains by its work (workOf), named by the login's served tables `installed`. */
const workExplains = (
	ctx: ServedDbContext,
	installed: ServedTables,
	work: MemberWork
): MemberExplains => {
	switch (work.kind) {
		case "read":
			return readExplains(ctx, installed, work.parse)
		case "change": {
			const change = work.change
			const host = (input: unknown) =>
				changeInput(ctx.dbClock, change, input).pipe(
					Effect.mapError((reason) => new ReadFailure({ reason }))
				)
			return {
				kind: "change",
				measure: (input) => Effect.flatMap(host(input), (call) => measureChange(ctx, change, call))
			}
		}
	}
}

/**
 * A typed handle's call of `call`: its arguments read as the input they stand for by its member's input shape (live/codec.ts
 * calledInput), so a member that takes no input is called with none.
 */
type Typed = <A>(call: (input: unknown) => A) => TypedCall<A>

/** A call as a typed handle holds it: its arguments, read as the input they stand for (Typed). */
export type TypedCall<A> = (...given: ReadonlyArray<unknown>) => A

/** The typed calls of `member`, by its wire's input shape (Typed). */
const typedBy =
	(input: CallerInput): Typed =>
	(call) =>
	(...given) =>
		call(calledInput(input, given))

/** The input shape a member's caller states, its wire's but for what the Db states itself (callerInput). */
type CallerInput = LoadedMember["wire"]["member"]["input"]

/**
 * What a handle holds of its member's explains, by its kind: a read's explain, explainAnalyze and measure; a change's
 * explain and measure; each failing as a read's once fails (FailureOf "read").
 */
export type HandleExplains =
	| {
			readonly explain: TypedCall<Effect.Effect<StatementPlan, FailureOf<"read">, CallDeadline>>
			readonly explainAnalyze: TypedCall<
				Effect.Effect<ExecutedStatement, FailureOf<"read">, CallDeadline>
			>
			readonly measure: TypedCall<Effect.Effect<CallMeasure, FailureOf<"read">, CallDeadline>>
	  }
	| {
			readonly measure: TypedCall<Effect.Effect<CallMeasure, FailureOf<"read">, CallDeadline>>
	  }

/**
 * The members a handle holds of its member's explains, each its own call, typed by `typed`, failing as the member's
 * once fails: a read's failure read as its CallError (live/call-error.ts readCallError).
 */
const explainsOf = (explains: MemberExplains, typed: Typed): HandleExplains => {
	switch (explains.kind) {
		case "read":
			return {
				explain: typed((input) => Effect.mapError(explains.explain(input), readCallError)),
				explainAnalyze: typed((input) =>
					Effect.mapError(explains.explainAnalyze(input), readCallError)
				),
				measure: typed((input) => Effect.mapError(explains.measure(input), readCallError))
			}
		case "change":
			return {
				measure: typed((input) => Effect.mapError(explains.measure(input), readCallError))
			}
	}
}

/**
 * What a handle holds of its member's calls, by the shape of its answer, each typed (TypedCall): a live read's once
 * and watch, an answered read's once alone, a write's once and watch (types/db MemberCalls).
 */
export type HandleCalls =
	| {
			readonly once: TypedCall<
				Effect.Effect<KeyedList<DecodedRow>, FailureOf<"read">, CallDeadline>
			>
			readonly watch: TypedCall<Stream.Stream<ListEvent<DecodedRow>, never, ReadSla>>
	  }
	| {
			readonly once: TypedCall<
				Effect.Effect<KeyedList<DecodedRow>, ShapeFailure<"answeredList">, CallDeadline>
			>
	  }
	| {
			readonly once: TypedCall<Effect.Effect<WrittenOutcome, ShapeFailure<"write">, CallDeadline>>
			readonly watch: TypedCall<Stream.Stream<WriteEvent<WrittenOutcome>, never, CallDeadline>>
	  }

/**
 * One member's handle as the runtime builds it: its calls beside its explains, under its name in its Db's workload; a
 * change member's holds its fits (HandleFits) beside them.
 */
export type RuntimeHandle = HandleCalls & HandleExplains

/** An explaining Db's handle of a write member as the runtime builds it (writeExplainHandles). */
export interface ExplainRuntimeHandle {
	readonly explain: TypedCall<
		Effect.Effect<ReadonlyArray<StatementPlan>, FailureOf<"read">, CallDeadline>
	>
}

/** An explaining Db's handles as the runtime builds them, each write member's under its name. */
export type ExplainRuntimeHandles = { readonly [name: string]: ExplainRuntimeHandle }

/** A Db's workload handles as the runtime builds them, each member's under its name (RuntimeHandle). */
export type RuntimeHandles = { readonly [name: string]: RuntimeHandle }

/**
 * The calls a handle holds of its member's (memberCalls), typed by `typed`: its once and watch, an answered read's once
 * alone, whose answer only the HTTP handler sends (types/db MemberCalls).
 */
const handleCalls = (calls: ServedCalls, typed: Typed): HandleCalls => {
	switch (calls.shape) {
		case "list":
			return { once: typed(calls.once), watch: typed(calls.watch) }
		case "write":
			return { once: typed(calls.once), watch: typed(calls.watch) }
		case "answeredList":
			return { once: typed(calls.once) }
	}
}

/**
 * The record of a Db's workload handles: each member's, under its name, made from its work (workOf) in one pass, so its
 * calls (handleCalls) and its explains (explainsOf), named by the login's served tables `installed` and each typed by
 * its caller's input (typedBy, callerInput), are of one dispatch of the member and, for a change, of one variant its
 * claims chose; a Db over a moved clock's alike, its calls stating the instant its context's clock reads (statedAt).
 */
export const servedHandles = (
	ctx: ServedDbContext,
	members: ReadonlyArray<LoadedMember>,
	installed: ServedTables
): RuntimeHandles => {
	const handles: Record<string, RuntimeHandle> = {}
	for (const member of members) {
		const work = workOf(ctx, member)
		const typed = typedBy(callerInput(member))
		handles[member.name] = Object.freeze({
			...handleCalls(workCalls(ctx, work), typed),
			...explainsOf(workExplains(ctx, installed, work), typed),
			...(work.kind === "change" ? fitsOf(changeFits(ctx, work.change), typed) : {})
		})
	}
	return Object.freeze(handles)
}

/** A write member's explain under `writer`, named by the login's served tables `installed` (writeExplainHandles). */
export const writeExplainOf = (
	writer: WriterContext,
	installed: ServedTables,
	change: LoadedChange
): ((input: unknown) => Effect.Effect<ReadonlyArray<StatementPlan>, ReadError, CallDeadline>) =>
	(input) =>
		changeInput(writer.ctx.dbClock, change, input).pipe(
			Effect.mapError((reason) => new ReadFailure({ reason })),
			Effect.flatMap((call) => explainWrite(writer, installed, change, call))
		)

/** A member's explain under `writer`, a write member's alone (writeExplainOf): none for a read, which a Db explains. */
export type MemberWriteExplain =
	| {
			readonly kind: "change"
			readonly explain: (
				input: unknown
			) => Effect.Effect<ReadonlyArray<StatementPlan>, ReadError, CallDeadline>
	  }
	| { readonly kind: "read" }

/** `member`'s explain under `writer`, named by the login's served tables `installed` (MemberWriteExplain). */
export const memberWriteExplain = (
	writer: WriterContext,
	installed: ServedTables,
	member: LoadedMember
): MemberWriteExplain => {
	const work = workOf(writer.ctx, member)
	return work.kind === "change"
		? { kind: "change", explain: writeExplainOf(writer, installed, work.change) }
		: { kind: "read" }
}

/**
 * An explaining Db's handles (types/db.ts ExplainHandles): each write member's explain under `writer` (served/explain.ts
 * WriterContext), named by the login's served tables `installed`, typed as its Db handle is, failing as a read of its
 * statements fails; no read member has one.
 */
export const writeExplainHandles = (
	writer: WriterContext,
	members: ReadonlyArray<LoadedMember>,
	installed: ServedTables
): ExplainRuntimeHandles => {
	const handles: Record<string, ExplainRuntimeHandle> = {}
	for (const member of members) {
		const work = workOf(writer.ctx, member)
		if (work.kind === "change") {
			const change = work.change
			const typed = typedBy(callerInput(member))
			handles[member.name] = Object.freeze({
				explain: typed((input) =>
					Effect.mapError(writeExplainOf(writer, installed, change)(input), readCallError)
				)
			})
		}
	}
	return Object.freeze(handles)
}

/**
 * The input a member's caller states (typedBy): its wire's but the clock's stated instant, which no caller states, a Db
 * over a moved clock stating it itself at each call (statedAt), and no production file declaring it.
 */
const callerInput = (member: LoadedMember): CallerInput => {
	const input = member.wire.member.input
	return { ...input, params: Arr.filter(input.params, (param) => param.name !== clockInstantName) }
}
