import * as Arr from "effect/Array"
import * as Data from "effect/Data"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Rec from "effect/Record"
import * as Result from "effect/Result"
import * as Stream from "effect/Stream"
import type { WriteEntry } from "#adapter/apply/entry.ts"
import {
	type ReadBackRun,
	type ReadBackRuns,
	readBackFlight,
	readsRow,
	riddenRows
} from "#adapter/apply/readback.ts"
import { drawShares, sendsAlone } from "#adapter/apply/shares.ts"
import {
	type AdviceUnloaded,
	type ApplyError,
	CommitUnknown,
	ExecutionFailure,
	TransportFailure
} from "#adapter/errors/execution.ts"
import {
	type BatchRefused,
	type BeginRefused,
	type CallInputRefused,
	type CommitRefused,
	type ConnectionLost,
	type DriverFailure,
	type InputTooLarge,
	factsBound,
	literalBound,
	messageBound,
	type RollbackRefused,
	type ServerError,
	type StatementTooLarge,
	UnreadableAnswer
} from "#adapter/errors/failures.ts"
import {
	applyOutcome,
	type Classified,
	classifyServerError,
	type FailureOrigin,
	type HiddenOccupant,
	hiddenOccupantAt,
	hiddenOccupantRefusal
} from "#adapter/outcomes/index.ts"
import type { ExecutionInputs, HostParams } from "#adapter/reader/execution.ts"
import { type ParamValues, relationStreams } from "#adapter/reader/params.ts"
import { executionInputs } from "#adapter/reader/relations.ts"
import type { ApplyOutcome } from "#adapter/types/db.ts"
import {
	type BatchStatement,
	bindFrame,
	type FlightFailure,
	type Frame,
	type BatchOutcome,
	type PreparedStatement,
	type Flight,
	type FlightBatch,
	type FlightsAnswer,
	joinFlights,
	nothingImmediate,
	oneShotStatement,
	preparedStatement,
	runFramed,
	runFramedFlights
} from "#adapter/wire/batch.ts"
import type { SealedSession, Session } from "#adapter/wire/session.ts"
import type { WrittenAt } from "#adapter/witness/classify.ts"
import type { Unmatched } from "#adapter/witness/index.ts"
import type {
	BoundStatement,
	BoundWrite,
	ExecutionPart,
	FlightStatement,
	MemberFacts,
	RefusedLaw,
	RelationCounts,
	StatedRows,
	StatementAt,
	Transport,
	Witness,
	WrittenCounts
} from "#compiler/plan/change.ts"
import type {
	EncodingFailure,
	FactsBound,
	LiteralBound,
	MessageBound,
	OutputRows,
	OutputText,
	CallerParamDecl,
	ParamValue,
	Row
} from "#compiler/plan/common.ts"
import {
	aboveJudgement,
	bindWrite,
	defect,
	defined,
	encodeFailure,
	hostJudgement,
	inForce,
	interpretRows,
	messageMaxBytes,
	once,
	slotPlace,
	statementRelations,
	writeBatching,
	writtenCounts
} from "#compiler/plan/runtime.ts"

/** The rows of a statement the flight did not send. */
const noRows: OutputRows = []

/**
 * What a write's failure is classified with: the installation's violation classifier, the layer's, and what a refused
 * statement wrote: its relations and the host's judgement of a native refusal over the facts this application states
 * (runtime/write/witness.ts statementRelations, hostJudgement), or of its own CHECKs where a level above's refused it
 * (aboveJudgement).
 */
interface WitnessContext {
	readonly violation: WriteEntry["witness"]["classify"]
	readonly statement: (at: StatementAt) => WrittenAt
}

/**
 * One application's inputs, ready for its transaction: its bound write, and its read-backs' execution inputs, whose
 * params are the declared parameters by name, ChangeSet.bind values under their private names, Streams collected.
 */
export interface BoundInputs extends ExecutionInputs {
	readonly kind: "bound"
	readonly bound: BoundWrite
}

type HostInputs =
	| BoundInputs
	| { readonly kind: "rejected"; readonly refused: RefusedLaw; readonly witness: Witness }

/**
 * How readying an application's inputs fails, before any SQL: a codec refused an input, or an input's texts are past a
 * bound of their transport, which each caller reports in its own channel.
 */
export type InputFailure = EncodingFailure | InputTooLarge

/**
 * A statement's placeholder texts refused (runtime/write/bind.ts BoundWrite chunks): a codec's refusal as itself, and a
 * column whose array no string can hold as the InputTooLarge of its bound.
 */
export const valuesFailure = (
	failure: EncodingFailure | LiteralBound | MessageBound | FactsBound
): InputFailure => {
	switch (failure._tag) {
		case "EncodingFailure":
			return failure
		case "FactsBound":
			return factsBound(failure)
		case "LiteralBound":
			return literalBound(failure)
		case "MessageBound":
			return messageBound(failure)
	}
}

/** An input's refusal as an apply's error: the ExecutionFailure whose reason it is, a call's input's and a codec's alike. */
export const inputApplyError = (failure: InputFailure | CallInputRefused): ExecutionFailure =>
	new ExecutionFailure({ reason: failure })

/** A Stream relation parameter collected on the host, whole: one that fails encodes nothing. */
const collectParam = (
	decl: CallerParamDecl,
	stream: Stream.Stream<unknown, unknown>
): Effect.Effect<ReadonlyArray<unknown>, EncodingFailure> =>
	stream.pipe(
		Stream.mapError(() => encodeFailure("factShape", slotPlace(decl.name))),
		Stream.runCollect
	)

/**
 * The values of the declared parameters by name: a ChangeSet.bind value under its private name, else the caller's,
 * which the call's boundary read (HostCall `params`).
 */
const declaredParams = (
	declared: ReadonlyArray<CallerParamDecl>,
	params: ParamValues,
	bindings: ReadonlyMap<string, ParamValue>
): Effect.Effect<HostParams, EncodingFailure> =>
	Effect.suspend(() => {
		const out: Record<string, unknown> = { ...params }
		for (const [name, value] of bindings) {
			out[name] = value
		}
		/**
		 * A ChangeSet's parameters reach here from the typed Db boundary as a read's do, and its bound values from its
		 * typed bind (../reader/params.ts): each is a ParamValue.
		 */
		const found = relationStreams(declared, out)
		if (Result.isFailure(found)) {
			return Effect.fail(found.failure)
		}
		const streams = found.success
		if (streams.length === 0) {
			return Effect.succeed(out)
		}
		return Effect.map(
			Effect.forEach(streams, ({ decl, stream }) =>
				Effect.map(collectParam(decl, stream), (facts) => [decl.name, facts] as const)
			),
			(collected) => ({ ...out, ...Rec.fromEntries(collected) })
		)
	})

/**
 * What one call of a write gives: the caller's parameters, read at the call's boundary by its program's declared names
 * (../reader/params.ts readParams), the values ChangeSet.bind closed, under their private names, and the facts of each
 * member slot (write/normalize/normalize.ts MemberFacts).
 */
export interface HostCall {
	readonly params: ParamValues
	readonly bound: ReadonlyMap<string, ParamValue>
	readonly members: MemberFacts
}

/**
 * What one statement carries on `session`: the longest message its server reads, around the wire's frame (wire/batch.ts
 * bindFrame). An application's writes are cut under it, and so are explain's (served/explain.ts), on the session each
 * leases.
 */
export const sessionTransport = (session: Pick<Session, "messageMaxBytes">): Transport => ({
	...inForce(bindFrame),
	messageBytes: session.messageMaxBytes
})

/**
 * How a call's write is bound, under its declared parameters `host`: the facts of `members` normalized and filled, and
 * its statements' values, each statement's encoded where it is written (bind.ts BoundStatement). `host` holds every
 * bound value under its private name with its Stream collected, so the statements bind the same values the read-backs
 * read; the raw bindings would hand them an uncollected Stream.
 */
const binder =
	(entry: WriteEntry, members: MemberFacts, host: HostParams) => (): ReturnType<typeof bindWrite> =>
		bindWrite(entry.program, { members, params: host, transport: inForce(bindFrame) })

/**
 * A call's write as `bound` binds it: its bound write, or the laws' rejection its host met as it bound it, by the
 * installation's law, with its witness; or the refusal of one of its values.
 */
const boundWrite = (
	entry: WriteEntry,
	bound: ReturnType<typeof bindWrite>
): Result.Result<
	| { readonly kind: "bound"; readonly bound: BoundWrite }
	| Extract<HostInputs, { readonly kind: "rejected" }>,
	InputFailure
> => {
	if (!bound.ok) {
		return Result.fail(valuesFailure(bound.error))
	}
	if (bound.value.kind === "invariant-rejected") {
		return Result.succeed({
			kind: "rejected",
			refused: entry.witness.laws.hostRefused({
				relation: bound.value.relation,
				law: bound.value.law
			}),
			witness: bound.value.witness
		} as const)
	}
	return Result.succeed({ kind: "bound", bound: bound.value } as const)
}

/** The first half of an application: everything before any SQL (see the header). */
export const hostInputs = (
	entry: WriteEntry,
	call: HostCall
): Effect.Effect<HostInputs, InputFailure> =>
	Effect.gen(function* () {
		const host = yield* declaredParams(entry.program.params, call.params, call.bound)
		const bound = yield* Effect.fromResult(boundWrite(entry, binder(entry, call.members, host)()))
		if (bound.kind === "rejected") {
			return bound
		}
		const ready = executionInputs(entry.codecs, host)
		if (Result.isFailure(ready)) {
			return yield* Effect.fail(ready.failure)
		}
		return { kind: "bound", bound: bound.bound, ...ready.success } as const
	})

/**
 * One application of a write as its flight carries it (`encodedInputs`): its read-backs' execution inputs; its
 * statements as its first attempt sends them, cut into batched executions (`writeStatements`), the one encoding of its
 * facts the application holds while its flight runs; and its write bound again from its call where one is read
 * (`again`), a function of the call as its first bind was (bind.ts bindWrite), so no row the bind filled is held past the
 * encoding: the statements uncut, which a cut flight a statement refused is sent again as, and the rows a refusal is
 * judged over.
 */
export interface EncodedInputs extends ExecutionInputs {
	readonly kind: "encoded"
	readonly written: WrittenStatements
	readonly again: () => BoundWrite
}

/** A call's write as its first attempt sends it, or the laws' rejection its host met (`firstWritten`). */
type FirstWritten =
	| { readonly kind: "written"; readonly written: WrittenStatements }
	| Extract<HostInputs, { readonly kind: "rejected" }>

/**
 * A call's write bound by `bind` and its statements written as its first attempt sends them (`flightTransports`,
 * cutting, under the message bound every session holds), or the laws' rejection its host met, or the refusal of a value:
 * the bound rows are this function's alone, so nothing holds them once it returns.
 */
const firstWritten = (
	entry: WriteEntry,
	bind: () => ReturnType<typeof bindWrite>,
	runs: ReadBackRuns
): Result.Result<FirstWritten, InputFailure> =>
	Result.flatMap(boundWrite(entry, bind()), (bound): Result.Result<FirstWritten, InputFailure> =>
		bound.kind === "rejected"
			? Result.succeed(bound)
			: Result.map(
					writeStatements(bound.bound.sent, flightTransports({ messageMaxBytes }, runs, true)),
					(written) => ({ kind: "written", written }) as const
				)
	)

/**
 * The first half of an application whose flight holds one encoding of its facts (`EncodedInputs`): its write bound from
 * `call` and written as its first attempt sends it, then bound again from `call` only where it is read. `call` holds
 * the facts as the call's one read of them left them (shares.ts drawShares `whole`), whose bind takes that read's reads
 * and reads no fact again, so a caller's fact is read once however often the write is bound; neither bind's rows are
 * held while the flight runs.
 */
export const encodedInputs = (
	entry: WriteEntry,
	call: HostCall,
	runs: ReadBackRuns
): Effect.Effect<
	EncodedInputs | Extract<HostInputs, { readonly kind: "rejected" }>,
	InputFailure
> =>
	Effect.gen(function* () {
		const host = yield* declaredParams(entry.program.params, call.params, call.bound)
		const bind = binder(entry, call.members, host)
		const first = yield* Effect.fromResult(firstWritten(entry, bind, runs))
		if (first.kind === "rejected") {
			return first
		}
		const ready = executionInputs(entry.codecs, host)
		if (Result.isFailure(ready)) {
			return yield* Effect.fail(ready.failure)
		}
		return {
			kind: "encoded",
			written: first.written,
			again: () => {
				const again = bind()
				if (!again.ok || again.value.kind !== "bound") {
					return defect("a write bound again from the call its first bind bound")
				}
				return again.value
			},
			...ready.success
		} as const
	})

/** The outcome a classified failure means. */
const outcomeOf = <R>(classified: Classified): Effect.Effect<ApplyOutcome<R>, ApplyError> => {
	switch (classified.kind) {
		case "rejected":
			return Effect.succeed(applyOutcome.invariantRejected(classified.refused, classified.witness))
		case "outside":
			return Effect.succeed(applyOutcome.outsideWorld(classified.relation))
		case "failed":
			return Effect.fail(classified.error)
		case "defect":
			return Effect.sync(() => defect(classified.what))
	}
}

/**
 * A statement a write sends, by its index in its flight: the `chunk`th execution of an artifact statement (BoundWrite
 * chunks), its `part` what the execution is: the statement itself, or one of its staged carriers' emptying or fills.
 */
interface SentStatement {
	readonly statement: FlightStatement
	readonly chunk: number
	readonly part: ExecutionPart
}

/**
 * The origin of the write's statement at `index`: the statement sent there, or a read-back, whose statements follow
 * every sent one.
 */
const statementOrigin = (sent: ReadonlyArray<SentStatement>, index: number): FailureOrigin => {
	const one = sent[index]
	return one === undefined
		? { kind: "readBack", index }
		: { kind: "statement", index, step: one.statement.step, chunk: one.chunk }
}

/**
 * A write's flight that failed whole, as the call fails whatever it was sending: a lost connection or the driver's
 * refusal is the transport's; the server's refusal of its BEGIN or its ROLLBACK, an answer grizzle cannot read or a
 * flight longer than one write the execution's; and a session without pg_plan_advice its own failure.
 */
const sessionFailure = (
	failure:
		| ConnectionLost
		| DriverFailure
		| BeginRefused
		| RollbackRefused
		| UnreadableAnswer
		| InputTooLarge
		| StatementTooLarge
		| AdviceUnloaded
): ApplyError => {
	switch (failure._tag) {
		case "ConnectionLost":
		case "DriverFailure":
			return new TransportFailure({ reason: failure })
		case "BeginRefused":
		case "RollbackRefused":
		case "UnreadableAnswer":
		case "InputTooLarge":
		case "StatementTooLarge":
			return new ExecutionFailure({ reason: failure })
		case "AdviceUnloaded":
			return failure
	}
}

/**
 * What a write's failed flight means, but a refusal at COMMIT (`commitRefusal`): a refused statement is classified at
 * its origin; the fence's refusal is StaleSnapshot, and the guard's of a session without pg_plan_advice AdviceUnloaded;
 * any other refused prologue, which only a login that lost the role's membership meets, is the server's.
 */
const flightFailure = <R>(
	failure: Exclude<FlightFailure, CommitRefused>,
	sent: ReadonlyArray<SentStatement>,
	context: WitnessContext
): Effect.Effect<ApplyOutcome<R>, ApplyError> => {
	switch (failure._tag) {
		case "BatchRefused":
			return outcomeOf(
				classifyServerError(failure.failure, {
					...context,
					origin: statementOrigin(sent, failure.index)
				})
			)
		case "CommitLost":
			return Effect.fail(new CommitUnknown())
		case "BeginRefused":
		case "RollbackRefused":
		case "ConnectionLost":
		case "DriverFailure":
		case "UnreadableAnswer":
		case "InputTooLarge":
		case "StatementTooLarge":
		case "AdviceUnloaded":
			return failure.pipe(sessionFailure, Effect.fail)
		case "PrologueRefused":
			return Effect.fail(new ExecutionFailure({ reason: failure.failure }))
		case "StaleSnapshot":
			return Effect.fail(failure)
	}
}

/**
 * What a refusal at COMMIT means: classified at COMMIT, a law refused there whose deferred foreign key leaves a row
 * unmatched, a refusal `entry`'s witness reads as unmatched, has the witness `diagnose` reads of it
 * (`unmatchedWitness`), where the server reports none.
 */
const commitRefusal = <R>(
	failure: ServerError,
	context: WitnessContext,
	entry: WriteEntry,
	diagnose: (unmatched: Unmatched) => Effect.Effect<Witness, ApplyError>
): Effect.Effect<ApplyOutcome<R>, ApplyError> => {
	const classified = classifyServerError(failure, { ...context, origin: { kind: "commit" } })
	const unmatched = entry.witness.unmatched(failure)
	return classified.kind === "rejected" && unmatched !== undefined
		? Effect.flatMap(diagnose(unmatched), (witness) => outcomeOf<R>({ ...classified, witness }))
		: outcomeOf<R>(classified)
}

/**
 * The witness of a COMMIT a deferred foreign key refused, at COMMIT or at the SET CONSTRAINTS ... IMMEDIATE before it,
 * read by the diagnosis flight: the write's statements sent again, then the key's witness query (write/unmatched.ts),
 * in a transaction of `frame` that sends no SET CONSTRAINTS and ends ROLLBACK, so the
 * query reads the state the write leaves and nothing of it lasts. It is a write flight like the call's: the same
 * prologue, its admission and its fence, and the same statements, which take the same borrows in the same order, so
 * at READ COMMITTED it reads the state those borrows guarantee and waits on no writer in a cycle; its rollback undoes
 * every row it wrote, every stamp it drew among them, and publishes nothing, since a transaction that rolls back reaches
 * no live source. The one row the query answers is the key the refusal met. Where it answers none, or a statement or
 * the fence refuses the flight, the state it met is not the first flight's: another transaction's commit changed it in
 * between, and the witness is `unreproduced`, never a key guessed. A flight that loses its connection or answers what
 * grizzle cannot read fails the call as the write's own flight would (`flightFailure`), the refusal unreported to no
 * one. The success path sends none of it: a write that commits pays nothing for its witness, and the foreign key stays
 * its law's one check. Only a COMMIT is diagnosed: a statement judges its own refusals, a member joining a stored
 * closed owner's group that holds stored members among them (write/family/additions.ts joinedArms).
 */
const unmatchedWitness = (
	session: SealedSession,
	frame: Frame,
	statements: ReadonlyArray<BatchStatement>,
	unmatched: Unmatched
): Effect.Effect<Witness, ApplyError> =>
	runFramed(session, { ...frame, immediate: nothingImmediate, end: "ROLLBACK" }, [
		...statements,
		oneShotStatement(unmatched.sql, [])
	]).pipe(
		Effect.result,
		Effect.flatMap((ran): Effect.Effect<Witness, ApplyError> =>
			Result.isSuccess(ran)
				? Effect.succeed(unmatchedKeyOf(unmatched, ran.success))
				: diagnosisFailure(ran.failure)
		)
	)

/** The witness a diagnosis's outcomes name: its last statement's, the witness query's, one row, or none. */
const unmatchedKeyOf = (unmatched: Unmatched, outcomes: ReadonlyArray<BatchOutcome>): Witness => {
	const detail = outcomes.at(-1)?.rows[0]?.[0]
	return detail === undefined ? unreproduced : unmatchedKey(unmatched, detail)
}

/**
 * What a diagnosis's failure makes of its witness (unmatchedWitness): a refusal of its flight, its fence's or a
 * statement's, met a state another commit changed, `unreproduced`; a lost connection, an answer grizzle cannot read or
 * a session without pg_plan_advice fails the call as the write's own flight would (`diagnosedRefusal`).
 */
const diagnosisFailure = (failure: FlightFailure): Effect.Effect<Witness, ApplyError> =>
	failure.pipe(diagnosedRefusal, Effect.as(unreproduced))

/**
 * The statement's refusal a diagnosis flight's failure is (unmatchedWitness, hiddenOccupant): a statement's, as the
 * server reported it; none for its prologue's or its fence's, which met a state another commit changed; a lost
 * connection, an answer grizzle cannot read or a session without pg_plan_advice fails the call as the write's own
 * flight would.
 */
const diagnosedRefusal = (
	failure: FlightFailure
): Effect.Effect<BatchRefused | undefined, ApplyError> => {
	switch (failure._tag) {
		case "BatchRefused":
			return Effect.succeed(failure)
		case "PrologueRefused":
		case "StaleSnapshot":
			return Effect.undefined
		case "BeginRefused":
		case "RollbackRefused":
		case "ConnectionLost":
		case "DriverFailure":
		case "UnreadableAnswer":
		case "InputTooLarge":
		case "StatementTooLarge":
		case "AdviceUnloaded":
			return failure.pipe(sessionFailure, Effect.fail)
		case "CommitRefused":
		case "CommitLost":
			return Effect.sync(() =>
				defect(
					`a COMMIT's checks in the diagnosis flight, which ends ROLLBACK and sends no SET CONSTRAINTS`
				)
			)
	}
}

/**
 * What a hidden occupant's diagnosis flight met (hiddenOccupant): a statement's refusal, the server's report, the
 * statement's origin in that flight and how a refusal is judged there (witnessContext); or none.
 */
type Diagnosis =
	| {
			readonly kind: "refused"
			readonly failure: ServerError
			readonly origin: FailureOrigin
			readonly context: WitnessContext
	  }
	| { readonly kind: "unrefused" }

const unrefused: Diagnosis = { kind: "unrefused" }

/**
 * What a 42501 a hidden occupant may have raised means (outcomes hiddenOccupantAt): the write's statements were sent
 * again by `diagnosis`, in a transaction of the write's frame that sends no SET CONSTRAINTS and ends ROLLBACK, as
 * unmatchedWitness sends them, so their precheck reads at READ COMMITTED the facts committed since, the occupant among
 * them, and nothing of the flight lasts. A refusal of its precheck by the key's law at the stratum the 42501 was raised
 * in (outcomes hiddenOccupantRefusal) is the write's answer, `invariant-rejected` with that law and the precheck's
 * witness, the key the write submitted: the outcome of the write run after the occupant's commit, which the borrow rules
 * give every call of grizzle's. Anything else, a flight that commits nothing refused, another refusal, or the same 42501
 * again, a privilege refusal, leaves the write's own report `unconfirmed`, an ExecutionFailure.
 */
const hiddenOccupant = <R>(
	hidden: HiddenOccupant,
	diagnosis: Effect.Effect<Diagnosis, ApplyError>,
	unconfirmed: Effect.Effect<ApplyOutcome<R>, ApplyError>
): Effect.Effect<ApplyOutcome<R>, ApplyError> =>
	Effect.flatMap(diagnosis, (diagnosed) => {
		const refusal =
			diagnosed.kind === "unrefused"
				? undefined
				: hiddenOccupantRefusal(
						hidden,
						classifyServerError(diagnosed.failure, {
							...diagnosed.context,
							origin: diagnosed.origin
						}),
						diagnosed.origin
					)
		return refusal === undefined ? unconfirmed : outcomeOf<R>(refusal)
	})

/**
 * The hidden occupant `failure` at `sent[index]` may be, where its flight sent `sent` (outcomes hiddenOccupantAt): the
 * steps the flight sent before it read for its stratum's precheck.
 */
const hiddenAt = (
	failure: BatchRefused,
	sent: ReadonlyArray<SentStatement>
): HiddenOccupant | undefined =>
	hiddenOccupantAt(
		failure.failure,
		statementOrigin(sent, failure.index),
		Arr.map(Arr.take(sent, failure.index), (one) => one.statement.step)
	)

/** The key a witness query's one row names (write/unmatched.ts), its DETAIL as the installation's encoding reads it. */
const unmatchedKey = (unmatched: Unmatched, detail: OutputText): Witness => {
	const key = unmatched.key(detail)
	if (key === undefined) {
		defect(`a witness query's DETAIL the installation's encoding reads: ${detail}`)
	}
	return key
}

/** The witness of a refusal at COMMIT its diagnosis met no longer (`unmatchedWitness`). */
const unreproduced: Witness = Object.freeze({ kind: "unreproduced" })

/** An artifact's read-backs, and the ChangeSet's reads decoder bound to their Row's layout. */
export interface BoundReads<R> {
	readonly runs: ReadBackRuns
	readonly read: (row: Row) => R
}

/** A write's statements as one attempt sends them (`writeStatements`): each execution's statement and what it is, its
 * prepared statement, and whether some statement's facts were cut into batched executions (bind.ts batchedExecutions). */
interface WrittenStatements {
	readonly sent: ReadonlyArray<SentStatement>
	readonly statements: ReadonlyArray<PreparedStatement>
	readonly cut: boolean
}

/**
 * The statements a call sends (bind.ts BoundWrite `sent`) as each executes under its transport, in the order they are
 * sent, each by the statement it executes (SentStatement): one execution of most, a staged statement's carriers' emptyings and fills before it, and
 * one of a family step per statement of its kind its family's plan cuts, each the step's one text over
 * its own rows' arrays. The read-backs' follow every write.
 */
export const writeStatements = (
	bound: ReadonlyArray<BoundStatement>,
	transportOf: (statement: FlightStatement) => Transport
): Result.Result<WrittenStatements, InputFailure> => {
	const sent: Array<SentStatement> = []
	const statements: Array<PreparedStatement> = []
	let cut = false
	for (const { statement: s, chunks } of bound) {
		const transport = transportOf(s)
		const executions = chunks(transport)
		if (!executions.ok) {
			return Result.fail(valuesFailure(executions.error))
		}
		cut ||=
			transport.batching.kind === "bounded" &&
			Arr.filter(executions.value, (execution) => execution.part === "statement").length > 1
		for (const [chunk, execution] of executions.value.entries()) {
			sent.push({ statement: s, chunk, part: execution.part })
			statements.push(preparedStatement(execution.text, execution.params))
		}
	}
	return Result.succeed({ sent, statements, cut })
}

/**
 * How a refusal of a write's statement is judged on the host, over the rows the statements fill (bind.ts BoundWrite
 * `stated`), which `stated` gives the first time a refusal is judged: its witness the stated row that breaks the law.
 */
const witnessContext = (entry: WriteEntry, stated: () => StatedRows): WitnessContext => {
	const rows = once(stated)
	return {
		violation: entry.witness.classify,
		statement: (at) => ({
			relations: statementRelations(entry.program.prepared.witness, at),
			judge: (refuser) => hostJudgement(entry.program.prepared.witness, rows(), at, refuser),
			above: (owner) => aboveJudgement(entry.program.prepared.witness, rows(), at, owner)
		})
	}
}

/**
 * The read-backs sent behind a write's statements, a riding one's statements being parts of the write statement it rides,
 * each bound over `inputs`, and their statements as one flight.
 */
const sentReadBacks = <R>(
	reads: BoundReads<R>,
	inputs: ExecutionInputs
): Effect.Effect<
	{
		readonly sent: ReadonlyArray<Extract<ReadBackRun, { readonly kind: "sent" }>>
		readonly backs: Flight<ReadonlyArray<ReadonlyArray<Row>>, UnreadableAnswer>
	},
	ApplyError
> => {
	const sent = Arr.flatMap(reads.runs.runs, (run) => (run.kind === "sent" ? [run] : []))
	return Effect.mapBoth(
		Effect.forEach(sent, (run) => readBackFlight(run, inputs)),
		{
			onFailure: inputApplyError,
			onSuccess: (flights) => ({ sent, backs: joinFlights(flights) })
		}
	)
}

/** The rows of each sent write statement of `sent`, by its index in the artifact, its executions' in the order they ran. */
const rowsByStatement = (
	sent: ReadonlyArray<SentStatement>,
	outcomes: ReadonlyArray<BatchOutcome>
): Map<number, OutputRows> => {
	const raws = new Map<number, OutputRows>()
	for (const [one, outcome] of Arr.zip(sent, outcomes)) {
		const before = raws.get(one.statement.index)
		raws.set(
			one.statement.index,
			before === undefined ? outcome.rows : [...before, ...outcome.rows]
		)
	}
	return raws
}

/**
 * The read-backs' rows from `outcomes`, their flight's, which follow `offset` statements of the write's: a read-back
 * whose answer repeats a row is UnreadableAnswer at its index in the write's flight, after the transaction committed.
 */
const readBackRows = (
	backs: Flight<ReadonlyArray<ReadonlyArray<Row>>, UnreadableAnswer>,
	outcomes: ReadonlyArray<BatchOutcome>,
	offset: number
): Effect.Effect<ReadonlyArray<ReadonlyArray<Row>>, ExecutionFailure> =>
	Effect.mapError(
		backs.read(outcomes),
		(unreadable) =>
			new ExecutionFailure({
				reason: new UnreadableAnswer({
					index: offset + unreadable.index,
					what: unreadable.what,
					fate: unreadable.fate
				})
			})
	)

/**
 * How a write's flight on `session` carries each of its statements: its statements of member inserts cut into
 * executions within PostgreSQL's default work_mem where `cutting` (bind.ts batchedExecutions), every other statement and
 * every one a read-back of `runs` rides whole, since the read-back reads its rows in the one execution that makes them.
 * An application's first attempt cuts, and so does a measure (served/measure.ts), which sends the call as it is served.
 */
export const flightTransports = (
	session: Pick<Session, "messageMaxBytes">,
	runs: ReadBackRuns,
	cutting: boolean
): ((statement: FlightStatement) => Transport) => {
	const transport = sessionTransport(session)
	const batched: Transport = { ...transport, batching: writeBatching }
	const ridingOn = new Set(
		Arr.flatMap(runs.runs, (run) => (run.kind === "riding" ? [run.riding.statement] : []))
	)
	return (statement) => (cutting && !ridingOn.has(statement.index) ? batched : transport)
}

/**
 * The second half of an application: its statements in one transaction of `frame` on `session` (see the header), once
 * they are bound, so a call whose values no transport carries is refused before any SQL.
 */
export const runWrite = <R>(
	session: SealedSession,
	frame: Frame,
	entry: WriteEntry,
	inputs: EncodedInputs,
	reads: BoundReads<R>
): Effect.Effect<ApplyOutcome<R>, ApplyError> =>
	Effect.gen(function* () {
		const flight = entry.program
		/** A refusal judged over the rows the ChangeSet states as the write statements fill them, bound again for it. */
		const context = witnessContext(entry, () => inputs.again().stated)
		const { sent: sentBacks, backs } = yield* sentReadBacks(reads, inputs)
		/** The write's flight of `writes`, its statements as an attempt sends them. */
		const attempt = (writes: WrittenStatements) =>
			runFramed(session, frame, [...writes.statements, ...backs.statements]).pipe(
				Effect.result,
				Effect.map((ran) => ({ writes, ran }))
			)
		/** The write's statements uncut (flightTransports), bound again from its call. */
		const uncut = Effect.suspend(() =>
			writeStatements(inputs.again().sent, flightTransports(session, reads.runs, false)).pipe(
				Effect.fromResult,
				Effect.mapError(inputApplyError)
			)
		)
		/**
		 * A batched flight a statement refused is sent again whole, in a transaction of its own, the first having changed
		 * nothing: a refusal judges the call's facts all at once, its witness the least of every fact's (protocol.ts),
		 * which the executions cut alone would choose among their own facts. A refusal at COMMIT reads the same deltas
		 * either way, and stands.
		 */
		const first = yield* attempt(inputs.written)
		const { writes, ran } =
			first.writes.cut && Result.isFailure(first.ran) && first.ran.failure._tag === "BatchRefused"
				? yield* Effect.flatMap(uncut, attempt)
				: first
		/** Every statement the write sends but the read-backs, by its index in its flight. */
		const sent = writes.sent
		/** How many statements precede the read-backs. */
		const written = sent.length
		if (Result.isFailure(ran)) {
			const failure = ran.failure
			if (failure._tag !== "CommitRefused") {
				const unconfirmed = flightFailure<R>(failure, sent, context)
				const hidden = failure._tag === "BatchRefused" ? hiddenAt(failure, sent) : undefined
				return yield* hidden === undefined
					? unconfirmed
					: hiddenOccupant<R>(
							hidden,
							runFramed(
								session,
								{ ...frame, immediate: nothingImmediate, end: "ROLLBACK" },
								writes.statements
							).pipe(
								Effect.result,
								Effect.flatMap((again) =>
									Result.isSuccess(again)
										? Effect.succeed(unrefused)
										: again.failure.pipe(
												diagnosedRefusal,
												Effect.map((refused): Diagnosis =>
													refused === undefined
														? unrefused
														: {
																kind: "refused",
																failure: refused.failure,
																origin: statementOrigin(sent, refused.index),
																context
															}
												)
											)
								)
							),
							unconfirmed
						)
			}
			return yield* commitRefusal<R>(failure.failure, context, entry, (unmatched) =>
				unmatchedWitness(session, frame, writes.statements, unmatched)
			)
		}
		const outcomes = ran.success
		/**
		 * The rows of each sent write statement, by its position in the artifact, its executions' in the order they
		 * ran; a statement not sent answered none.
		 */
		const raws = rowsByStatement(sent, outcomes)
		/**
		 * The read-backs' Rows: a sent one's read from the statements after the written ones (readBackRows), a riding one's
		 * from the rows of the write statement it rides.
		 */
		const sentRows = yield* readBackRows(backs, outcomes.slice(written), written)
		const bySent = new Map(Arr.zip(sentBacks, sentRows))
		const deliveredOf = (run: ReadBackRun): Result.Result<ReadonlyArray<Row>, UnreadableAnswer> => {
			if (run.kind === "sent") {
				return Result.succeed(defined(bySent.get(run), `the sent read-back ${run.name}'s Rows`))
			}
			const ridden = run.riding.statement
			const at = Option.getOrThrowWith(
				Arr.findLastIndex(sent, (one) => one.statement.index === ridden),
				() => defect(`the write statement ${ridden} the read-back ${run.name} rides`)
			)
			return riddenRows(
				run,
				defined(raws.get(ridden), `the rows of the statement ${run.name} rides`),
				inputs.params,
				at
			)
		}
		const delivered = yield* Result.all(Arr.map(reads.runs.runs, deliveredOf)).pipe(
			Effect.fromResult,
			Effect.mapError((reason) => new ExecutionFailure({ reason }))
		)
		const changes = interpretRows(flight.outcome, flight.statements, (i) => raws.get(i) ?? noRows)
		return applyOutcome.committed(changes.counts, reads.read(readsRow(delivered)))
	})

/**
 * A call's rejection by the laws its host judges as it binds it (hostInputs `rejected`): the law and the witness, the
 * call's answer as it stands.
 */
export const hostRejection = <R>(
	rejected: Extract<HostInputs, { readonly kind: "rejected" }>
): ApplyOutcome<R> =>
	applyOutcome.invariantRejected({ kind: "every", laws: [rejected.refused] }, rejected.witness)

/** A share of a streamed write whose bind the laws its host judges refused, with that rejection (runWriteShares). */
class ShareRejected extends Data.TaggedError("ShareRejected")<{
	readonly rejected: Extract<HostInputs, { readonly kind: "rejected" }>
}> {}

/** A call drawn in shares (shares.ts drawShares), and the inputs of its call of no facts, which its read-backs read. */
export interface SharedCall {
	readonly shares: Iterable<HostCall>
	readonly empty: BoundInputs
}

/**
 * A call as its application binds it: bound `whole`, the call its whole bind binds, the caller's; or `shared`, its
 * shares (shares.ts drawShares).
 */
type DrawnCall =
	| { readonly kind: "whole"; readonly whole: HostCall }
	| { readonly kind: "shared"; readonly shared: SharedCall }

/**
 * A call's facts drawn in shares of whole groups, where its write's every statement is fed by its facts and no
 * read-back rides one of them (shares.ts drawShares): none where they fit one share, or the write is no such write,
 * which the call binds whole; or the first refusal of the call's one read of its facts, as its bind would meet it.
 */
const drawnCall = <R>(
	entry: WriteEntry,
	call: HostCall,
	reads: BoundReads<R>
): Effect.Effect<DrawnCall, InputFailure> =>
	Effect.gen(function* () {
		const unshared: DrawnCall = { kind: "whole", whole: call }
		if (Arr.some(reads.runs.runs, (run) => run.kind === "riding")) {
			return unshared
		}
		const none = new Map(Arr.map(entry.program.binding.members, (m) => [m.slot, []] as const))
		const empty = yield* hostInputs(entry, { ...call, members: none })
		if (empty.kind !== "bound") {
			return unshared
		}
		const drawn = drawShares(entry.program, call, writeBatching.bytes, sendsAlone(empty.bound.sent))
		if (Result.isFailure(drawn)) {
			return yield* Effect.fail(valuesFailure(drawn.failure))
		}
		const read = drawn.success
		return read.kind === "shared"
			? { kind: "shared", shared: { shares: read.shares, empty } }
			: { kind: "whole", whole: read.whole }
	})

/**
 * A call as its application carries it: drawn in shares (`drawnCall`), or bound and written whole (`encodedInputs`),
 * the call's one read of its facts let go of once its statements are written; or the laws' rejection its host met.
 */
export const preparedCall = <R>(
	entry: WriteEntry,
	call: HostCall,
	reads: BoundReads<R>
): Effect.Effect<
	| { readonly kind: "shared"; readonly shared: SharedCall }
	| EncodedInputs
	| Extract<HostInputs, { readonly kind: "rejected" }>,
	InputFailure
> =>
	Effect.gen(function* () {
		const drawn = yield* drawnCall(entry, call, reads)
		return drawn.kind === "shared" ? drawn : yield* encodedInputs(entry, drawn.whole, reads.runs)
	})

/** Each relation's counts of `counts` added to those `into` holds, by relation. */
const addCounts = (into: Map<string, RelationCounts>, counts: WrittenCounts<string>): void => {
	for (const [relation, c] of Rec.toEntries(counts)) {
		const held = into.get(relation)
		into.set(
			relation,
			held === undefined
				? c
				: { added: held.added + c.added, deleted: held.deleted + c.deleted, put: held.put + c.put }
		)
	}
}

/**
 * A call drawn in shares applied in its one transaction of `frame` on `session` (wire/batch.ts runFramedFlights): each
 * share bound on the host (hostInputs) only once the flight of the share before it has drained, its statements sent
 * as one flight, cut into executions within PostgreSQL's default work_mem (bind.ts batchedExecutions), and its rows read
 * at once into the outcome's counts, which every share's add to, so the host holds one share's facts, parameters and
 * rows at a time; then the read-backs and COMMIT.
 *
 * A refusal is the call's answer, judged where it is met, and every share sent before it is rolled back
 * (runFramedFlights): the call is never sent again, so no second attempt can commit what the first refused, the state
 * having moved between them.
 *
 * - A share the laws its host judges refuse as it binds it: that rejection (hostRejection). drawShares draws whole
 *   groups, so every count, end and fresh group the host judges reads one share's facts as it reads the call's
 *   (shares.ts); a key's duplicate across two shares, which no share's bind meets, the key's UNIQUE constraint refuses
 *   at the later share, the same law.
 * - A statement a share's flight refused: classified as a whole call's is (flightFailure), by the server's error, the
 *   statement's place in its share, and the host's judgement over that share's stated rows, the facts its statements
 *   write, so its witness names the share's row that breaks the law, as a whole call's names its own.
 * - COMMIT refused: classified at COMMIT (commitRefusal), the witness of a deferred foreign key's unmatched row read by
 *   one more draw of the shares in a transaction of `frame` that ends ROLLBACK, the key's witness query its closing
 *   flight (unmatchedShares): the row is one the state every share leaves holds, which exists only once the last share
 *   ran, and the refusal is known only at COMMIT, which rolled that state back. The draw is the refusal's alone, and
 *   commits nothing.
 */
export const runWriteShares = <R>(
	session: SealedSession,
	frame: Frame,
	entry: WriteEntry,
	drawn: SharedCall,
	reads: BoundReads<R>
): Effect.Effect<ApplyOutcome<R>, ApplyError> =>
	Effect.gen(function* () {
		const flight = entry.program
		const empty = drawn.empty
		/**
		 * How a refusal of a statement is judged on the host, over `stated`: a share's statement over that share's own
		 * stated rows, the facts its statements write (shares.ts), so its witness is the share's row that breaks the law;
		 * the opening's prologue and the closing flight's statements and COMMIT, which no share states, over the call's
		 * empty facts.
		 */
		const unshared = witnessContext(entry, () => empty.bound.stated)
		const { backs } = yield* sentReadBacks(reads, empty)
		const counts = new Map<string, RelationCounts>()
		const read = (share: SentShare, outcomes: ReadonlyArray<BatchOutcome>): void => {
			const raws = rowsByStatement(share.sent, outcomes)
			addCounts(
				counts,
				interpretRows(flight.outcome, flight.statements, (i) => raws.get(i) ?? noRows).counts
			)
		}
		const ran = yield* Effect.result(
			runFramedFlights(session, frame, shareFlights(session, entry, drawn), read, backs.statements)
		)
		if (Result.isFailure(ran)) {
			const failure = ran.failure
			switch (failure._tag) {
				case "ShareRejected":
					return hostRejection<R>(failure.rejected)
				case "ConnectionLost":
					return yield* new TransportFailure({ reason: failure })
				case "EncodingFailure":
				case "InputTooLarge":
					return yield* inputApplyError(failure)
			}
		}
		const answer = ran.success
		if (answer.kind === "failed") {
			const failure = answer.failure
			if (failure._tag !== "CommitRefused") {
				if (answer.at.kind === "framing") {
					return yield* flightFailure<R>(failure, [], unshared)
				}
				const share = answer.at.batch
				const unconfirmed = flightFailure<R>(
					failure,
					share.sent,
					witnessContext(entry, () => share.stated)
				)
				const hidden = failure._tag === "BatchRefused" ? hiddenAt(failure, share.sent) : undefined
				return yield* hidden === undefined
					? unconfirmed
					: hiddenOccupant<R>(hidden, hiddenShares(session, frame, entry, drawn), unconfirmed)
			}
			return yield* commitRefusal<R>(failure.failure, unshared, entry, (unmatched) =>
				unmatchedShares(session, frame, entry, drawn, unmatched)
			)
		}
		const sentRows = yield* readBackRows(backs, answer.closing, 0)
		return applyOutcome.committed(writtenCounts(counts), reads.read(readsRow(sentRows)))
	})

/**
 * A share's batch as its flight sends it: its statements' executions, in order, and the rows its facts state as those
 * statements fill them (bind.ts BoundWrite `stated`), which a refusal of one of them is judged over (runWriteShares).
 */
interface SentShare {
	readonly sent: ReadonlyArray<SentStatement>
	readonly stated: StatedRows
}

/**
 * The batches of a call's shares as runFramedFlights draws them (`next`), one per share, from the first share each time
 * it is made: each share bound on the host (hostInputs) only as its batch is drawn, its statements cut into executions
 * within PostgreSQL's default work_mem (bind.ts batchedExecutions), and a share the host's laws refuse ShareRejected.
 */
const shareFlights = (session: SealedSession, entry: WriteEntry, drawn: SharedCall) => {
	const batched: Transport = { ...sessionTransport(session), batching: writeBatching }
	const shares = drawn.shares[Symbol.iterator]()
	return (): Effect.Effect<FlightBatch<SentShare> | undefined, InputFailure | ShareRejected> =>
		Effect.gen(function* () {
			const step = shares.next()
			if (step.done === true) {
				return undefined
			}
			const inputs = yield* hostInputs(entry, step.value)
			if (inputs.kind !== "bound") {
				return yield* new ShareRejected({ rejected: inputs })
			}
			const writes = writeStatements(inputs.bound.sent, () => batched)
			if (Result.isFailure(writes)) {
				return yield* Effect.fail(writes.failure)
			}
			return {
				statements: writes.success.statements,
				batch: { sent: writes.success.sent, stated: inputs.bound.stated }
			}
		})
}

/**
 * A call drawn in shares sent again for a diagnosis (unmatchedShares, hiddenShares): every share drawn again and sent
 * as the call's were, in a transaction of `frame` that sends no SET CONSTRAINTS and ends ROLLBACK, `closing` its closing
 * flight, so what the diagnosis reads is the state the write leaves, one share's facts held at a time, and nothing of
 * it lasts. A share its host refuses now met a state another commit changed: none; a lost connection or an input
 * refused fails the call as the write's own flights would.
 */
const sharesAgain = (
	session: SealedSession,
	frame: Frame,
	entry: WriteEntry,
	drawn: SharedCall,
	closing: ReadonlyArray<BatchStatement>
): Effect.Effect<FlightsAnswer<SentShare> | undefined, ApplyError> =>
	Effect.flatMap(
		runFramedFlights(
			session,
			{ ...frame, immediate: nothingImmediate, end: "ROLLBACK" },
			shareFlights(session, entry, drawn),
			() => undefined,
			closing
		).pipe(Effect.result),
		(ran): Effect.Effect<FlightsAnswer<SentShare> | undefined, ApplyError> => {
			if (Result.isSuccess(ran)) {
				return Effect.succeed(ran.success)
			}
			const failure = ran.failure
			switch (failure._tag) {
				case "ShareRejected":
					return Effect.undefined
				case "ConnectionLost":
					return Effect.fail(new TransportFailure({ reason: failure }))
				case "EncodingFailure":
				case "InputTooLarge":
					return Effect.fail(inputApplyError(failure))
			}
		}
	)

/**
 * The witness of a COMMIT a deferred foreign key refused, for a call drawn in shares (runWriteShares): every share drawn
 * again (sharesAgain), the key's witness query its closing flight, so the query reads the state the write leaves, as
 * unmatchedWitness reads a whole call's: the write's SET CONSTRAINTS ... IMMEDIATE would refuse the key again before the
 * query read its row. A share its host refuses now, or a statement's refusal, met a state another commit changed:
 * `unreproduced`.
 */
const unmatchedShares = (
	session: SealedSession,
	frame: Frame,
	entry: WriteEntry,
	drawn: SharedCall,
	unmatched: Unmatched
): Effect.Effect<Witness, ApplyError> =>
	Effect.flatMap(
		sharesAgain(session, frame, entry, drawn, [oneShotStatement(unmatched.sql, [])]),
		(answer): Effect.Effect<Witness, ApplyError> => {
			if (answer === undefined) {
				return Effect.succeed(unreproduced)
			}
			return answer.kind === "committed"
				? Effect.succeed(unmatchedKeyOf(unmatched, answer.closing))
				: diagnosisFailure(answer.failure)
		}
	)

/**
 * A hidden occupant's diagnosis for a call drawn in shares (hiddenOccupant): every share drawn again (sharesAgain), with
 * no closing statement, and the statement's refusal it met, at its origin in its share's flight, judged over that
 * share's stated rows, as runWriteShares judges a share's refusal.
 */
const hiddenShares = (
	session: SealedSession,
	frame: Frame,
	entry: WriteEntry,
	drawn: SharedCall
): Effect.Effect<Diagnosis, ApplyError> =>
	Effect.flatMap(
		sharesAgain(session, frame, entry, drawn, []),
		(answer): Effect.Effect<Diagnosis, ApplyError> => {
			if (answer === undefined || answer.kind === "committed") {
				return Effect.succeed(unrefused)
			}
			const at = answer.at
			return answer.failure.pipe(
				diagnosedRefusal,
				Effect.map((refused): Diagnosis =>
					refused === undefined || at.kind === "framing"
						? unrefused
						: {
								kind: "refused",
								failure: refused.failure,
								origin: statementOrigin(at.batch.sent, refused.index),
								context: witnessContext(entry, () => at.batch.stated)
							}
				)
			)
		}
	)
