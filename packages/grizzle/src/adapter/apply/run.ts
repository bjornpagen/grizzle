import * as Arr from "effect/Array"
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
import type { Deadline } from "#adapter/deadline.ts"
import {
	type ApplyError,
	CommitUnknown,
	ExecutionFailure,
	InvariantRejected,
	OutsideWorld,
	TransportFailure
} from "#adapter/errors/execution.ts"
import {
	type BatchRefused,
	type BeginRefused,
	type CallInputRefused,
	type CommitRefused,
	type ConnectionLost,
	type DriverFailure,
	type FlightTimedOut,
	type InputTooLarge,
	factsBound,
	literalBound,
	type RollbackRefused,
	stageBound,
	type ServerError,
	type StatementTooLarge,
	UnreadableAnswer
} from "#adapter/errors/failures.ts"
import {
	type Classified,
	classifyServerError,
	type FailureOrigin,
	type HiddenOccupant,
	hiddenOccupantAt,
	hiddenOccupantRefusal,
	writeOutcome
} from "#adapter/outcomes/index.ts"
import type { ExecutionInputs, HostParams } from "#adapter/reader/execution.ts"
import { type ParamValues, relationStreams } from "#adapter/reader/params.ts"
import { executionInputs } from "#adapter/reader/relations.ts"
import {
	bindFrame,
	copyStatement,
	type FlightFailure,
	type Frame,
	type UnadvisedFrame,
	type FramedStatement,
	type BatchOutcome,
	type Flight,
	framedFit,
	joinFlights,
	sentAnswer,
	nothingImmediate,
	oneShotStatement,
	preparedStatement,
	runFramed,
	type WireLimits
} from "#adapter/wire/batch.ts"
import type { ControlTexts, SealedSession } from "#adapter/wire/session.ts"
import type { WrittenAt } from "#adapter/witness/classify.ts"
import type { Unmatched } from "#adapter/witness/index.ts"
import type { WriteOutcome } from "#compiler/live/index.ts"
import type {
	AdmittedFacts,
	BoundStatement,
	CallSnapshot,
	BoundWrite,
	Execution,
	ExecutionPart,
	FlightStatement,
	InputTransport,
	MemberFacts,
	NothingRecorded,
	RefusedLaw,
	StageStep,
	StatedRows,
	StatementAt,
	Transport,
	Witness
} from "#compiler/plan/change.ts"
import type {
	EmittedText,
	EncodingFailure,
	FactsBound,
	LiteralBound,
	OutputRows,
	OutputText,
	CallerParamDecl,
	Param,
	ParamValue,
	Row
} from "#compiler/plan/common.ts"
import {
	aboveJudgement,
	admittedCall,
	admittedSnapshot,
	bindSettled,
	type bindWrite,
	defect,
	defined,
	encodeFailure,
	flightMaxBytes,
	hostJudgement,
	inForce,
	interpretRows,
	messageMaxBytes,
	once,
	slotPlace,
	statementRelations,
	writtenParam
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

type HostInputs = BoundInputs | HostRejection

/** The laws' rejection a call's host met as it bound it, before any SQL: the law refused and its witness. */
export interface HostRejection {
	readonly kind: "rejected"
	readonly refused: RefusedLaw
	readonly witness: Witness
}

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
	failure: EncodingFailure | LiteralBound | FactsBound
): InputFailure => {
	switch (failure._tag) {
		case "EncodingFailure":
			return failure
		case "FactsBound":
			return factsBound(failure)
		case "LiteralBound":
			return literalBound(failure)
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
 * One call's facts, `members`, admitted (bind.ts admittedCall): each fact read once, none judged against another yet,
 * what its write is bound over (`measuredWrite`), alone or, a bulk loader's unit, with the units of its call.
 */
export const admittedFacts = (
	entry: WriteEntry,
	members: MemberFacts
): Result.Result<AdmittedFacts, InputFailure> => {
	const admitted = admittedCall(entry.program, members)
	return admitted.ok ? Result.succeed(admitted.value) : Result.fail(valuesFailure(admitted.error))
}

/**
 * A call's write as `bound` binds it: its bound write, or the laws' rejection its host met as it bound it, by the
 * installation's law, with its witness; or the refusal of one of its values.
 */
const boundWrite = (
	entry: WriteEntry,
	bound: ReturnType<typeof bindWrite>
): Result.Result<
	{ readonly kind: "bound"; readonly bound: BoundWrite } | HostRejection,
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

/**
 * A call's declared parameters as its binding and its read-backs read them: each by its declared name, a ChangeSet.bind
 * value under its private name, its Streams collected (`host`), and its read-backs' execution inputs. Read once for a
 * call, or once for every unit of a bulk load, which share them.
 */
export interface CallParams {
	readonly host: HostParams
	readonly ready: ExecutionInputs
	/** What each of its statements carries (WireSession `transport`), which its bind stages its inputs by. */
	readonly transport: Transport
}

/** A call's declared parameters read (CallParams), or the refusal of one of their values. */
export const callParams = (
	entry: WriteEntry,
	call: Pick<HostCall, "params" | "bound">,
	transport: Transport
): Effect.Effect<CallParams, InputFailure> =>
	Effect.flatMap(declaredParams(entry.program.params, call.params, call.bound), (host) => {
		const ready = executionInputs(entry.codecs, host)
		return Result.isFailure(ready)
			? Effect.fail(ready.failure)
			: Effect.succeed({ host, ready: ready.success, transport })
	})

/** The write of calls each admitted once (`admittedFacts`), settled as one call of their facts (bind.ts bindSettled). */
const settledWrite = (
	entry: WriteEntry,
	params: CallParams,
	calls: Arr.NonEmptyReadonlyArray<AdmittedFacts>
): ReturnType<typeof bindWrite> =>
	bindSettled(entry.program, { calls, params: params.host, transport: params.transport })

/** The first half of an application: everything before any SQL (see the header). */
export const hostInputs = (
	entry: WriteEntry,
	call: HostCall,
	transport: Transport
): Effect.Effect<HostInputs, InputFailure> =>
	Effect.gen(function* () {
		const params = yield* callParams(entry, call, transport)
		const admitted = yield* Effect.fromResult(admittedFacts(entry, call.members))
		const bound = yield* Effect.fromResult(
			boundWrite(entry, settledWrite(entry, params, [admitted]))
		)
		return bound.kind === "rejected"
			? bound
			: ({ kind: "bound", bound: bound.bound, ...params.ready } as const)
	})

/**
 * A call's write bound and each of its statements' values measured, none written yet (bind.ts BoundStatement,
 * core/wire.ts BoundParam): what a bulk loader sizes a unit by, and what a call writes once before its flight
 * (`writtenStatements`). It holds the rows its arrays are written from until they are written.
 */
export interface MeasuredWrite {
	readonly kind: "measured"
	/** How the call delivers its inputs (engine runtime/write/transport.ts transportOf), whose advice its frame sets. */
	readonly transport: InputTransport
	/** What a call that stages its inputs sends before its first COPY (engine runtime/write/bind.ts BoundWrite
	 * `nothingRecorded`). */
	readonly nothingRecorded: NothingRecorded
	readonly statements: ReadonlyArray<MeasuredStatement>
}

/**
 * A statement a call sends, its one execution, its values measured (runtime/write/executions.ts Execution), and the
 * stages it is the first to read, each copied right before it (bind.ts BoundStatement `stages`).
 */
export interface MeasuredStatement {
	readonly statement: BoundStatement["statement"]
	readonly execution: Execution
	readonly stages: ReadonlyArray<StageStep>
}

/**
 * The write of `calls`, each admitted once (`admittedFacts`), settled as one call under `params` and its statements'
 * values measured (MeasuredWrite), or the laws' rejection its host met, or the refusal of a value: a bulk loader's unit
 * alone, its run of units, or one call.
 */
export const measuredWrite = (
	entry: WriteEntry,
	params: CallParams,
	calls: Arr.NonEmptyReadonlyArray<AdmittedFacts>
): Result.Result<MeasuredWrite | HostRejection, InputFailure> =>
	Result.flatMap(
		boundWrite(entry, settledWrite(entry, params, calls)),
		(bound): Result.Result<MeasuredWrite | HostRejection, InputFailure> =>
			bound.kind === "rejected"
				? Result.succeed(bound)
				: Result.map(measuredStatements(bound.bound.sent), (statements): MeasuredWrite => ({
						kind: "measured",
						transport: bound.bound.transport,
						nothingRecorded: bound.bound.nothingRecorded,
						statements
					}))
	)

/** The statements a call sends (bind.ts BoundWrite `sent`), in order, each its one execution, its values measured. */
const measuredStatements = (
	bound: ReadonlyArray<BoundStatement>
): Result.Result<ReadonlyArray<MeasuredStatement>, InputFailure> => {
	const out: Array<MeasuredStatement> = []
	for (const { statement, execution, stages } of bound) {
		const executed = execution()
		if (!executed.ok) {
			return Result.fail(valuesFailure(executed.error))
		}
		const staged = stages()
		if (!staged.ok) {
			return Result.fail(
				staged.error._tag === "StageBound" ? stageBound(staged.error) : valuesFailure(staged.error)
			)
		}
		out.push({ statement, execution: executed.value, stages: staged.value })
	}
	return Result.succeed(out)
}

/**
 * One application of a write as its flight carries it (`encodedInputs`): its read-backs' execution inputs; its
 * statements as its flight sends them, each one execution over every fact of the call (`writtenStatements`), the one
 * encoding of its facts the application holds while its flight runs; and its write bound again where one is read
 * (`again`), from its calls' facts as their admission read them (normalize.ts admittedSnapshot), so no row the bind
 * filled is held past the encoding and nothing its callers hold is read again: the rows a refusal is judged over are the
 * rows its flight sent, whatever its callers did to their facts since its fit.
 */
export interface EncodedInputs extends ExecutionInputs {
	readonly kind: "encoded"
	readonly written: WrittenStatements
	readonly again: () => BoundWrite
}

/**
 * A call's inputs as its flight carries them (EncodedInputs), of its statements measured (`measured`), written now,
 * the measured rows dropped as this returns: `again` binds the calls of `admitted` again from their snapshots
 * (normalize.ts admittedSnapshot: their admitted records, each bytes value copied), where a refusal is judged, so no
 * bind's rows are held while the flight runs (test/unit/write/encoded-heap.test.ts) and no caller's fact is read again.
 */
const writtenInputs = (
	entry: WriteEntry,
	params: CallParams,
	measured: MeasuredWrite,
	admitted: Arr.NonEmptyReadonlyArray<AdmittedFacts>
): Result.Result<EncodedInputs, InputFailure> =>
	Result.map(writtenStatements(measured), (written) => ({
		kind: "encoded",
		written,
		again: againOf(entry, params, Arr.map(admitted, admittedSnapshot)),
		...params.ready
	}))

/**
 * The witness's bind of calls of `snapshots` (`boundAgain`), a closure over them alone: made apart from the calls'
 * admissions, so it holds none of them (a closure holds every variable its function's scope shares with another).
 */
const againOf =
	(
		entry: WriteEntry,
		params: CallParams,
		snapshots: Arr.NonEmptyReadonlyArray<CallSnapshot>
	): (() => BoundWrite) =>
	() =>
		boundAgain(
			entry,
			params,
			Arr.map(snapshots, (snapshot) => snapshot())
		)

/** The write of the calls of `members`, their snapshots, bound again (`writtenInputs` `again`), each admitted as its first bind admitted it. */
const boundAgain = (
	entry: WriteEntry,
	params: CallParams,
	members: Arr.NonEmptyReadonlyArray<MemberFacts>
): BoundWrite => {
	const calls = Arr.map(members, (one) =>
		Result.getOrElse(admittedFacts(entry, one), () =>
			defect("a call admitted again as its first bind admitted it")
		)
	)
	const again = settledWrite(entry, params, calls)
	return again.ok && again.value.kind === "bound"
		? again.value
		: defect("a write bound again from the calls its first bind bound")
}

/**
 * The first half of an application whose flight holds one encoding of its facts (`EncodedInputs`): its parameters read,
 * its facts admitted, its write bound and measured, then written (`writtenInputs`), or the laws' rejection its host met.
 */
export const encodedInputs = (
	entry: WriteEntry,
	call: HostCall,
	transport: Transport
): Effect.Effect<EncodedInputs | HostRejection, InputFailure> =>
	Effect.gen(function* () {
		const params = yield* callParams(entry, call, transport)
		const admitted = yield* Effect.fromResult(admittedFacts(entry, call.members))
		const measured = yield* Effect.fromResult(measuredWrite(entry, params, [admitted]))
		return measured.kind === "rejected"
			? measured
			: yield* Effect.fromResult(writtenInputs(entry, params, measured, [admitted]))
	})

/**
 * The failure a classified refusal is: the laws' refusal (InvariantRejected), a fact outside the world relation
 * (OutsideWorld), any other failure as itself, and a defect as a defect.
 */
const classifiedFailure = (classified: Classified): Effect.Effect<never, ApplyError> => {
	switch (classified.kind) {
		case "rejected":
			return Effect.fail(
				new InvariantRejected({ refused: classified.refused, witness: classified.witness })
			)
		case "outside":
			return Effect.fail(new OutsideWorld({ relation: classified.relation }))
		case "failed":
			return Effect.fail(classified.error)
		case "defect":
			return Effect.sync(() => defect(classified.what))
	}
}

/**
 * A statement a write sends, by its index in its flight: the execution of an artifact statement, its `part` what the
 * execution is: the statement itself, one of its staged carriers' fills, or the COPY of a stage it is the first to read,
 * sent right before it (`copy`), whose refusal is its reader's.
 */
interface SentStatement {
	readonly statement: FlightStatement
	readonly part: ExecutionPart | "staging"
}

/**
 * Whether a sent statement is an execution of its artifact statement, not one of the staging the flight sends before
 * it: the COPY of a stage it reads first, or, before the flight's first COPY, its settings over nothing
 * (writtenStatements).
 */
const executed = (one: SentStatement): boolean => one.part !== "staging"

/**
 * The origin of the write's statement at `index`: the statement sent there, or a read-back, whose statements follow
 * every sent one.
 */
const statementOrigin = (sent: ReadonlyArray<SentStatement>, index: number): FailureOrigin => {
	const one = sent[index]
	return one === undefined
		? { kind: "readBack", index }
		: { kind: "statement", index, step: one.statement.step }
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
		| FlightTimedOut
		| BeginRefused
		| RollbackRefused
		| UnreadableAnswer
		| InputTooLarge
		| StatementTooLarge
		| EncodingFailure
): ApplyError => {
	switch (failure._tag) {
		case "ConnectionLost":
		case "DriverFailure":
		case "FlightTimedOut":
			return new TransportFailure({ reason: failure })
		case "BeginRefused":
		case "RollbackRefused":
		case "UnreadableAnswer":
		case "InputTooLarge":
		case "StatementTooLarge":
		case "EncodingFailure":
			return new ExecutionFailure({ reason: failure })
	}
}

/**
 * What a write's failed flight means, but a refusal at COMMIT (`commitRefusal`): a refused statement is classified at
 * its origin; the fence's refusal is StaleSnapshot; any other refused prologue, which only a login that lost the role's membership meets, is the server's.
 */
const flightFailure = (
	failure: Exclude<FlightFailure, CommitRefused>,
	sent: ReadonlyArray<SentStatement>,
	context: WitnessContext
): Effect.Effect<never, ApplyError> => {
	switch (failure._tag) {
		case "BatchRefused":
			return classifiedFailure(
				classifyServerError(failure.failure, {
					...context,
					origin: statementOrigin(sent, failure.index)
				})
			)
		case "CommitLost":
			return Effect.fail(new CommitUnknown({ why: failure.why, standing: failure.standing }))
		case "BeginRefused":
		case "RollbackRefused":
		case "ConnectionLost":
		case "DriverFailure":
		case "FlightTimedOut":
		case "UnreadableAnswer":
		case "InputTooLarge":
		case "StatementTooLarge":
		case "EncodingFailure":
			return Effect.fail(sessionFailure(failure))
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
const commitRefusal = (
	failure: ServerError,
	context: WitnessContext,
	entry: WriteEntry,
	diagnose: (unmatched: Unmatched) => Effect.Effect<Witness, ApplyError>
): Effect.Effect<never, ApplyError> => {
	const classified = classifyServerError(failure, { ...context, origin: { kind: "commit" } })
	const unmatched = entry.witness.unmatched(failure)
	return classified.kind === "rejected" && unmatched !== undefined
		? Effect.flatMap(diagnose(unmatched), (witness) =>
				classifiedFailure({ ...classified, witness })
			)
		: classifiedFailure(classified)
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
	deadline: Deadline,
	frame: Frame,
	statements: ReadonlyArray<FramedStatement>,
	unmatched: Unmatched
): Effect.Effect<Witness, ApplyError> =>
	runFramed(session, deadline, { ...frame, immediate: nothingImmediate, end: "ROLLBACK" }, [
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
	Effect.as(diagnosedRefusal(failure), unreproduced)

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
		case "FlightTimedOut":
		case "UnreadableAnswer":
		case "InputTooLarge":
		case "StatementTooLarge":
		case "EncodingFailure":
			return Effect.fail(sessionFailure(failure))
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
 * in (outcomes hiddenOccupantRefusal) is the write's answer, InvariantRejected with that law and the precheck's
 * witness, the key the write submitted: the outcome of the write run after the occupant's commit, which the borrow rules
 * give every call of grizzle's. Anything else, a flight that commits nothing refused, another refusal, or the same 42501
 * again, a privilege refusal, leaves the write's own report `unconfirmed`, an ExecutionFailure.
 */
const hiddenOccupant = (
	hidden: HiddenOccupant,
	diagnosis: Effect.Effect<Diagnosis, ApplyError>,
	unconfirmed: Effect.Effect<never, ApplyError>
): Effect.Effect<never, ApplyError> =>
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
		return refusal === undefined ? unconfirmed : classifiedFailure(refusal)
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
		Arr.map(Arr.filter(Arr.take(sent, failure.index), executed), (one) => one.statement.step)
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

/**
 * A write's statements as its flight sends them (`writeStatements`): each statement and what it is, and what the flight
 * sends of it, its prepared statement, or a COPY of a stage it reads first.
 */
interface WrittenStatements {
	readonly sent: ReadonlyArray<SentStatement>
	readonly statements: ReadonlyArray<FramedStatement>
}

/** The statements of a flight's settings over nothing (NothingRecorded): its one statement, or none. */
const settingsOverNothing = (recorded: NothingRecorded): ReadonlyArray<EmittedText> => {
	switch (recorded.kind) {
		case "none":
			return []
		case "set":
			return [recorded.text]
	}
}

/**
 * A call's statements as its flight sends them (WrittenStatements), each its one execution over every fact of the call
 * (SentStatement), its measured values written (core/wire.ts MeasuredArray `write`): a bytes value its caller changed
 * since admission refused as it is written; each after the COPY of every stage it is the first to read, whose rows
 * stream as the flight is written (wire/session.ts), the first COPY after the flight's settings over nothing
 * (NothingRecorded), set before the session plans the statements after that COPY, so none is planned over a setting
 * no statement has set yet (PostgreSQL evaluates it as it estimates the function scan unnesting it). The read-backs'
 * follow every write.
 */
const writtenStatements = (
	measured: MeasuredWrite
): Result.Result<WrittenStatements, InputFailure> => {
	const sent: Array<SentStatement> = []
	const statements: Array<FramedStatement> = []
	/** What the flight still sends before its first COPY: its settings over nothing, where its statements set any. */
	let beforeCopy = settingsOverNothing(measured.nothingRecorded)
	for (const { statement, execution, stages } of measured.statements) {
		if (stages.length > 0) {
			for (const text of beforeCopy) {
				sent.push({ statement, part: "staging" })
				statements.push(oneShotStatement(text, []))
			}
			beforeCopy = []
		}
		for (const step of stages) {
			sent.push({ statement, part: "staging" })
			statements.push(copyStatement(step))
		}
		const params: Array<Param> = []
		for (const param of execution.params) {
			const written = writtenParam(param)
			if (!written.ok) {
				return Result.fail(written.error)
			}
			params.push(written.value)
		}
		sent.push({ statement, part: execution.part })
		statements.push(preparedStatement(execution.text, params))
	}
	return Result.succeed({ sent, statements })
}

/** The statements a call sends (bind.ts BoundWrite `sent`), measured and written (`writtenStatements`). */
export const writeStatements = (
	bound: BoundWrite
): Result.Result<WrittenStatements, InputFailure> =>
	Result.flatMap(measuredStatements(bound.sent), (statements) =>
		writtenStatements({
			kind: "measured",
			transport: bound.transport,
			nothingRecorded: bound.nothingRecorded,
			statements
		})
	)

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
 * How a call's flight fits its wire's bounds, found before any session is leased (wire/batch.ts framedFit): its
 * statements, the write's and the read-backs'; its bytes, every message pg writes for it on a new connection, and the
 * most one write carries; its longest Bind message, and the longest message PostgreSQL reads.
 */
export interface CallFit {
	readonly statements: number
	readonly flightBytes: number
	readonly flightLimit: number
	readonly largestBind: number
	readonly messageLimit: number
}

/**
 * A call's write fitted before any session is leased (`fitWrite`): its frame, its write, its encoded inputs and its
 * read-backs' statements, the one encoding its flight sends, and how that flight fits its wire's bounds (CallFit). A
 * leased session runs it as it is (runWrite), so nothing of the call is bound or encoded twice.
 */
export interface FittedWrite<R> {
	readonly kind: "fitted"
	readonly frame: Frame
	readonly entry: WriteEntry
	readonly inputs: EncodedInputs
	readonly reads: BoundReads<R>
	readonly backs: SentReadBacks
	readonly fit: CallFit
}

/**
 * The bounds every flight of a Db's calls is written under: the longest message PostgreSQL reads and the most one write
 * carries (core/wire.ts), which every session of a pool holds (wire/session.ts Session).
 */
export const wireLimits: WireLimits = { messageMaxBytes, flightMaxBytes }

/**
 * A call's write fitted before any session is leased (FittedWrite): its inputs encoded as its flight sends them
 * (`encodedInputs`), its read-backs' statements, and its flight measured by the checks its leased session makes
 * (wire/batch.ts framedFit), so a call past a bound of its wire is refused here, before any lease, as the InputTooLarge
 * or StatementTooLarge its flight would meet; or the laws' rejection its host met.
 */
export const fitWrite = <R>(
	frame: UnadvisedFrame,
	entry: WriteEntry,
	call: HostCall,
	reads: BoundReads<R>,
	wire: WireSession
): Effect.Effect<FittedWrite<R> | HostRejection, ApplyError> =>
	Effect.gen(function* () {
		const params = yield* Effect.mapError(callParams(entry, call, wire.transport), inputApplyError)
		const admitted = yield* admittedFacts(entry, call.members).pipe(
			Effect.fromResult,
			Effect.mapError(inputApplyError)
		)
		const measured = yield* measuredWrite(entry, params, [admitted]).pipe(
			Effect.fromResult,
			Effect.mapError(inputApplyError)
		)
		return measured.kind === "rejected"
			? measured
			: yield* fittedMeasured(frame, entry, params, measured, [admitted], reads, wire)
	})

/**
 * A call's write fitted (FittedWrite) of its statements measured (`measured`), the write of the calls of `members`
 * under `params`: written (`writtenInputs`), its read-backs' statements bound, and its flight measured by the checks its
 * leased session makes (wire/batch.ts framedFit), so a call past a bound of its wire is refused here, before any lease,
 * as the InputTooLarge or StatementTooLarge its flight would meet.
 */
export const fittedMeasured = <R>(
	base: UnadvisedFrame,
	entry: WriteEntry,
	params: CallParams,
	measured: MeasuredWrite,
	admitted: Arr.NonEmptyReadonlyArray<AdmittedFacts>,
	reads: BoundReads<R>,
	wire: WireSession
): Effect.Effect<FittedWrite<R>, ApplyError> =>
	Effect.gen(function* () {
		/** The call's frame planned under its transport's advice (engine runtime/write/flight.ts WriteAdvice). */
		const frame = { ...base, advice: entry.program.advice[measured.transport] }
		const inputs = yield* writtenInputs(entry, params, measured, admitted).pipe(
			Effect.fromResult,
			Effect.mapError(inputApplyError)
		)
		const backs = yield* sentReadBacks(reads, inputs)
		const statements = [...inputs.written.statements, ...backs.backs.statements]
		const fit = yield* framedFit(frame, statements, wire.limits, wire.controls).pipe(
			Effect.fromResult,
			Effect.mapError((reason) => new ExecutionFailure({ reason }))
		)
		return {
			kind: "fitted",
			frame,
			entry,
			inputs,
			reads,
			backs,
			fit: {
				statements: statements.length,
				flightBytes: fit.bytes,
				flightLimit: wire.limits.flightMaxBytes,
				largestBind: fit.largestBind,
				messageLimit: wire.limits.messageMaxBytes
			}
		}
	})

/**
 * The bytes of a call's flight under `params` beside its write statements (wire/batch.ts framedFit): its frame's and its
 * read-backs', which every call of the member under those parameters sends alike, whatever its facts, since the
 * read-backs read its parameters alone and their statements' names are none of the write's.
 */
export const restOfFlight = <R>(
	frame: Frame,
	reads: BoundReads<R>,
	params: CallParams,
	wire: WireSession
): Effect.Effect<number, ApplyError> =>
	Effect.flatMap(sentReadBacks(reads, params.ready), (backs) =>
		framedFit(frame, backs.backs.statements, wire.limits, wire.controls).pipe(
			Effect.fromResult,
			Effect.mapBoth({
				onFailure: (reason) => new ExecutionFailure({ reason }),
				onSuccess: (fit) => fit.bytes
			})
		)
	)

/**
 * What a call's flight is fitted under (`fitWrite`): the bounds of its wire, which every session of its pool holds
 * (`wireLimits`), and the texts its sessions send for its transaction's controls.
 */
export interface WireSession {
	readonly limits: WireLimits
	readonly controls: ControlTexts
	/**
	 * What each statement of its calls carries (runtime/write/transport.ts Transport): the bounds its server holds
	 * (`wireTransport`), or a test's narrowed from them, never looser, which its binds stage inputs by.
	 */
	readonly transport: Transport
}

/** What each statement of a session's calls carries: the wire's Bind frame under PostgreSQL's bounds (inForce). */
export const wireTransport: Transport = inForce(bindFrame)

/** A write's read-backs sent behind its statements, and their statements as one flight (`sentReadBacks`). */
interface SentReadBacks {
	readonly sent: ReadonlyArray<Extract<ReadBackRun, { readonly kind: "sent" }>>
	readonly backs: Flight<ReadonlyArray<ReadonlyArray<Row>>, UnreadableAnswer>
}

/**
 * The read-backs sent behind a write's statements, a riding one's statements being parts of the write statement it rides,
 * each bound over `inputs`, and their statements as one flight.
 */
const sentReadBacks = <R>(
	reads: BoundReads<R>,
	inputs: ExecutionInputs
): Effect.Effect<SentReadBacks, ApplyError> => {
	const sent = Arr.flatMap(reads.runs.runs, (run) => (run.kind === "sent" ? [run] : []))
	return Effect.mapBoth(
		Effect.forEach(sent, (run) => readBackFlight(run, inputs)),
		{
			onFailure: inputApplyError,
			onSuccess: (flights) => ({ sent, backs: joinFlights(flights) })
		}
	)
}

/** The rows of each sent write statement of `sent`, by its index in the artifact: each statement is sent once. */
const rowsByStatement = (
	sent: ReadonlyArray<SentStatement>,
	outcomes: ReadonlyArray<BatchOutcome>
): ReadonlyMap<number, OutputRows> => {
	const rows = new Map<number, OutputRows>()
	for (const [at, one] of sent.entries()) {
		if (executed(one)) {
			rows.set(one.statement.index, sentAnswer(outcomes, at).rows)
		}
	}
	return rows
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
 * The second half of an application: its statements in one transaction of `frame` on `session` (see the header), once
 * they are bound, so a call whose values no transport carries is refused before any SQL.
 */
export const runWrite = <R>(
	session: SealedSession,
	deadline: Deadline,
	fitted: FittedWrite<R>
): Effect.Effect<WriteOutcome<R, string>, ApplyError> =>
	Effect.gen(function* () {
		const { frame, entry, inputs, reads } = fitted
		const { sent: sentBacks, backs } = fitted.backs
		const flight = entry.program
		/** A refusal judged over the rows the ChangeSet states as the write statements fill them, bound again for it. */
		const context = witnessContext(entry, () => inputs.again().stated)
		/** The write's statements, each one execution over every fact of the call. */
		const writes = inputs.written
		const ran = yield* Effect.result(
			runFramed(session, deadline, frame, [...writes.statements, ...backs.statements])
		)
		/** Every statement the write sends but the read-backs, by its index in its flight. */
		const sent = writes.sent
		/** How many statements precede the read-backs. */
		const written = sent.length
		if (Result.isFailure(ran)) {
			const failure = ran.failure
			if (failure._tag !== "CommitRefused") {
				const unconfirmed = flightFailure(failure, sent, context)
				const hidden = failure._tag === "BatchRefused" ? hiddenAt(failure, sent) : undefined
				return yield* hidden === undefined
					? unconfirmed
					: hiddenOccupant(
							hidden,
							runFramed(
								session,
								deadline,
								{ ...frame, immediate: nothingImmediate, end: "ROLLBACK" },
								writes.statements
							).pipe(
								Effect.result,
								Effect.flatMap((again) =>
									Result.isSuccess(again)
										? Effect.succeed(unrefused)
										: Effect.map(diagnosedRefusal(again.failure), (refused): Diagnosis =>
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
							),
							unconfirmed
						)
			}
			return yield* commitRefusal(failure.failure, context, entry, (unmatched) =>
				unmatchedWitness(session, deadline, frame, writes.statements, unmatched)
			)
		}
		const outcomes = ran.success
		/** The rows of each sent write statement, by its position in the artifact; a statement not sent answered none. */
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
				Arr.findFirstIndex(sent, (one) => executed(one) && one.statement.index === ridden),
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
		return writeOutcome(changes.counts, reads.read(readsRow(delivered)))
	})

/**
 * A call's rejection by the laws its host judges as it binds it (hostInputs `rejected`): the law and the witness, the
 * call's answer as it stands.
 */
export const hostRejection = (rejected: HostRejection): InvariantRejected =>
	new InvariantRejected({
		refused: { kind: "every", laws: [rejected.refused] },
		witness: rejected.witness
	})
