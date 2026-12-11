import * as Data from "effect/Data"
import {
	type AcquireRefusal,
	isAcquireRefusal,
	type AttestationRefused,
	type BeginRefused,
	type ClaimRefused,
	CommitLost,
	type CommitLostWhy,
	ConnectionEnvironmentRefused,
	ConnectionLost,
	DbConfigRefused,
	DriverFailure,
	type ExpiryRefused,
	FlightTimedOut,
	InputRejected,
	InputTooLarge,
	LawRejected,
	type LiveSourceMissing,
	LookupMoved,
	CallInputRefused,
	ParamRejected,
	type PayloadRefused,
	PutTargetConflict,
	type RollbackRefused,
	RoleOutsideLayers,
	ServedLoginRefused,
	ServerError,
	type StaleReason,
	type StatementTooLarge,
	type TokenMalformed,
	type TokenRefused,
	type TokenUnmatched,
	type TransientReason,
	UnreadableAnswer,
	type VerifierUnavailable
} from "#adapter/errors/failures.ts"
import { canonicalRefusal } from "#adapter/witness/classify.ts"
import type { Retry } from "#compiler/live/index.ts"
import type { BrokenLaws, ConcurrentChange, Witness } from "#compiler/plan/change.ts"
import type { CompileError, EncodingFailure } from "#compiler/plan/common.ts"
import { type SchemaFingerprint, sqlstates } from "#compiler/plan/runtime.ts"

/**
 * The execution errors, each a Data.TaggedError carried in Effect's error channel, whose classified case is its
 * `reason`, one of failures.ts's classes, so Effect.catchReason, catchReasons and unwrapReason reach it. What follows
 * from a reason (an error's stage) is a getter, never a stored field, and each error's `message` renders a sentence from
 * its reason.
 *
 * Public, with their reasons (adapter/public/errors.ts): DbLayer.make and LiveSource.layer fail with LayerError, at
 * startup; Db.open with OpenError; compile with the engine's CompileError. Internal: a read's run fails with ReadError
 * (ReadFailure, StaleSnapshot or AdviceUnloaded), a write's with ApplyError (TransientFailure, TransportFailure,
 * ExecutionFailure, CommitUnknown, StaleSnapshot, AdviceUnloaded, or its refusal, InvariantRejected or OutsideWorld), a
 * committed write answering its WriteOutcome, and a served member's call reads each as its CallError
 * (live/call-error.ts), of exactly the kinds its shape's call meets (live/events.ts FailureOf, ShapeFailure). The host's
 * refusals of a call before any SQL (its input, CallInputRefused; a codec's, the engine's EncodingFailure; parameters
 * past a bound of their transport, InputTooLarge; the compiler's, CompileError) are a reason of the call's one failure
 * class alike, a read's ReadFailure and a write's ExecutionFailure, so a reader of either meets them one level down. A
 * defect stays a defect. Every failure the server raised carries the server's own report (failures.ts ServerError): its
 * SQLSTATE, message, DETAIL and HINT as given.
 */

/**
 * Why building a DbLayer or a LiveSource's layer failed, at startup, before anything is sent: a DbConfig no connection
 * can use (DbConfigRefused), an environment that sets a connection option grizzle cannot override
 * (ConnectionEnvironmentRefused), a served file of another login than the one it was served as (ServedLoginRefused), a
 * login that serves a watched read where no LiveSource.layer of its installation is provided (LiveSourceMissing), or a
 * served file whose forms its own compile would not bind or whose role name the naming door refuses (CompileError).
 */
export type LayerReason =
	| DbConfigRefused
	| ConnectionEnvironmentRefused
	| ServedLoginRefused
	| LiveSourceMissing
	| CompileError

/**
 * Where building a layer failed: `config`, a DbConfig, the environment's connection options, the served file's login
 * or its live source refused; or `schema`, a served file that does not compile.
 */
export type LayerStage = "config" | "schema"

const layerStage = (reason: LayerReason): LayerStage => {
	switch (reason._tag) {
		case "DbConfigRefused":
		case "ConnectionEnvironmentRefused":
		case "ServedLoginRefused":
		case "LiveSourceMissing":
			return "config"
		case "CompileError":
			return "schema"
	}
}

/**
 * Building a DbLayer or a LiveSource's layer failed for `reason`, at the stage that reason fails at. Every reason is the
 * configuration's or the served file's, which the same build meets again: the application's startup fails, and no call
 * ever meets it.
 */
export class LayerError extends Data.TaggedError("LayerError")<{
	readonly reason: LayerReason
}> {
	get stage(): LayerStage {
		return layerStage(this.reason)
	}

	override get message(): string {
		return `building the database's layer failed at stage ${this.stage}: ${this.reason.message}`
	}
}

/**
 * Why opening a Db failed, on the host, before anything is sent: a role no provided layer serves (RoleOutsideLayers);
 * a token that is no token68, a token where the role reads none or none where it reads one (TokenUnmatched), a token
 * verify refused or threw, a verifier unavailable now, a verified payload that is no
 * object, claims that do not decode through the role's contexts, or an `exp` that is no NumericDate; attested facts
 * that do not decode through the role's attested contexts; or a value handed Db.open that is no served role or whose
 * options do not parse (CompileError).
 */
export type OpenReason =
	| RoleOutsideLayers
	| TokenMalformed
	| TokenUnmatched
	| TokenRefused
	| VerifierUnavailable
	| PayloadRefused
	| ClaimRefused
	| ExpiryRefused
	| AttestationRefused
	| CompileError

/**
 * Where opening a Db failed: `role`, a role no provided layer's login holds; `token`, a token that is no token68, one
 * verify refused or could not judge now, or one whose claims or `exp` do not decode; or `schema`, a value handed
 * Db.open that does not parse, or attested facts that do not decode.
 */
export type OpenStage = "role" | "token" | "schema"

const openStage = (reason: OpenReason): OpenStage => {
	switch (reason._tag) {
		case "RoleOutsideLayers":
			return "role"
		case "TokenMalformed":
		case "TokenUnmatched":
		case "TokenRefused":
		case "VerifierUnavailable":
		case "PayloadRefused":
		case "ClaimRefused":
		case "ExpiryRefused":
			return "token"
		case "AttestationRefused":
		case "CompileError":
			return "schema"
	}
}

/**
 * Whether opening again may pass (live/events.ts Retry): `safe` where the layer's verify could not judge the token now
 * (VerifierUnavailable), so nothing was judged and the same open may pass once its verifier answers; `never` for every
 * other reason, which the same open meets again.
 */
const openRetry: { readonly [T in OpenReason["_tag"]]: Retry } = {
	RoleOutsideLayers: "never",
	TokenMalformed: "never",
	TokenUnmatched: "never",
	TokenRefused: "never",
	VerifierUnavailable: "safe",
	PayloadRefused: "never",
	ClaimRefused: "never",
	ExpiryRefused: "never",
	AttestationRefused: "never",
	CompileError: "never"
}

/** Opening a Db failed for `reason`, at the stage that reason fails at. */
export class OpenError extends Data.TaggedError("OpenError")<{
	readonly reason: OpenReason
}> {
	get stage(): OpenStage {
		return openStage(this.reason)
	}

	/** Whether opening again may pass (openRetry). */
	get retry(): Retry {
		return openRetry[this.reason._tag]
	}

	override get message(): string {
		return `opening the database failed at stage ${this.stage}: ${this.reason.message}`
	}
}

/**
 * Why a read failed: the server refused its statement (ServerError), by a law of the schema (LawRejected) or a
 * parameter's pattern (ParamRejected) as the statement bound or cast a value, or refused its transaction's BEGIN
 * (BeginRefused) or the ROLLBACK that ends it (RollbackRefused); its session was not acquired
 * (AcquireRefusal); the session it ran on failed (the connection lost, the call's deadline passed before the server
 * answered, FlightTimedOut; the driver; rows grizzle cannot read); the compiler refused it before any SQL, for a query that does not compile for this Db; the
 * server refused a temporary table a change member's explain creates to a role without TEMPORARY on the database; or
 * the host refused its input before any SQL: a codec's refusal, the exact parse's, a ChangeSet's input the host's parse
 * into its keyed sets refuses (a change member's explain, InputRejected), parameters past a bound of their transport,
 * or a call's input (CallInputRefused).
 */
export type ReadReason =
	| ServerError
	| BeginRefused
	| RollbackRefused
	| LawRejected
	| ParamRejected
	| AcquireRefusal
	| ConnectionLost
	| CommitLost
	| FlightTimedOut
	| DriverFailure
	| UnreadableAnswer
	| CompileError
	| EncodingFailure
	| InputRejected
	| InputTooLarge
	| StatementTooLarge
	| CallInputRefused

/** Where a read failed. */
export type ReadStage =
	| "acquire"
	| "transport"
	| "driver"
	| "resource"
	| "execute"
	| "decode"
	| "encode"
	| "input"
	| "compile"

/** The SQLSTATEs of a runtime resource failure, never a truncated result. */
const resourceStates: ReadonlySet<string> = new Set([
	sqlstates.outOfMemory,
	sqlstates.statementTooComplex
])

const readStage = (reason: ReadReason): ReadStage => {
	if (isAcquireRefusal(reason)) {
		return "acquire"
	}
	switch (reason._tag) {
		case "ServerError":
			return resourceStates.has(reason.sqlstate) ? "resource" : "execute"
		case "BeginRefused":
		case "RollbackRefused":
			return "execute"
		case "ConnectionLost":
		case "CommitLost":
		case "FlightTimedOut":
			return "transport"
		case "DriverFailure":
			return "driver"
		case "UnreadableAnswer":
			return "decode"
		case "CompileError":
			return "compile"
		case "LawRejected":
		case "ParamRejected":
			return "execute"
		case "EncodingFailure":
		case "InputRejected":
			return "encode"
		case "InputTooLarge":
		case "StatementTooLarge":
			return "resource"
		case "CallInputRefused":
			return "input"
	}
}

/**
 * A read failed for `reason`. Its stage follows: a server's refusal is at stage `resource` when its SQLSTATE is a
 * runtime resource failure and at `execute` otherwise, an acquisition's and a released handle's at `acquire`, a
 * session's at `transport`, `driver` or `decode`, the compiler's at `compile`, the host's at `encode`, `resource` or
 * `input`.
 */
export class ReadFailure extends Data.TaggedError("ReadFailure")<{ readonly reason: ReadReason }> {
	get stage(): ReadStage {
		return readStage(this.reason)
	}

	override get message(): string {
		return `the read failed at stage ${this.stage}: ${this.reason.message}`
	}
}

/**
 * The database refused this attempt for a reason outside the call's inputs, and the attempt changed nothing: a
 * concurrent transaction's work met it. This is what retryable means for a write's run, and the only error of one it
 * applies to (an open's is OpenError's `retry`): the same call with the same inputs may succeed if it runs again. grizzle makes one attempt per call and never retries; a caller
 * that wants another attempt runs the call again (Effect.retry
 * with its own Schedule, while the error is a TransientFailure). `reason` says what grizzle read the refusal as, R
 * the reasons the call can meet, and `error` is the
 * server's report of it.
 */
export class TransientFailure<R extends TransientReason = TransientReason> extends Data.TaggedError(
	"TransientFailure"
)<{
	readonly reason: R
	readonly error: ServerError
}> {
	/** What grizzle read the refusal as, one of the reasons R the call can meet. */
	declare readonly reason: R

	override get message(): string {
		return `the database refused this attempt, which changed nothing: ${this.reason.message}`
	}
}

/**
 * The shell's reason of a concurrent change a write statement detected itself and raised (engine
 * runtime/write/refusal.ts ConcurrentChange): a row it read to key its locks moved, or a put's target taken.
 */
export const transientReason = (reason: ConcurrentChange): LookupMoved | PutTargetConflict => {
	switch (reason._tag) {
		case "LookupMoved":
			return new LookupMoved({ relation: reason.relation })
		case "PutTargetConflict":
			return new PutTargetConflict({ relation: reason.relation })
	}
}

/**
 * The database does not hold the snapshot this Db was admitted at, so the call ran nothing: the fence every transaction
 * of a Db takes first refused it, for `reason`. `snapshot` is the fingerprint the Db was opened with, its snapshot.json's
 * `fingerprint` as its frame holds it, and `error` the server's report: the lock's 55P03, or the guard's 55Z02 or
 * 55Z01. Not retryable: the same call on the same Db meets it again until the migration completes, and after it a Db
 * of the snapshot the database then holds runs the call.
 */
export class StaleSnapshot extends Data.TaggedError("StaleSnapshot")<{
	readonly reason: StaleReason
	readonly snapshot: SchemaFingerprint
	readonly error: ServerError
}> {
	override get message(): string {
		return `the database does not hold the snapshot ${this.snapshot} the Db was opened with: ${this.reason.message}`
	}
}

/**
 * The session does not load pg_plan_advice, the planner module that holds every statement grizzle sends to the plan its
 * compile proved, so the call ran nothing: the seal every pooled session runs once, at its first lease, refused it
 * (55Z04, engine physical/ddl/session.ts libraryRefusals; wire/pool.ts sealRefused), since without the library
 * PostgreSQL plans, and replans, every statement by its own costs alone, the advice it carries silently ignored.
 * `grizzle migrate` refuses such a database too, by its own survey (migrate/errors.ts MigratorAdviceUnloaded). Not
 * retryable: every call meets it again until a superuser loads the library for the database
 * (`ALTER DATABASE ... SET session_preload_libraries = 'pg_plan_advice'`, which each new session reads) or the server
 * (`shared_preload_libraries = 'pg_plan_advice'`, a restart). `error` is the guard's report.
 */
export class AdviceUnloaded extends Data.TaggedError("AdviceUnloaded")<{
	readonly error: ServerError
}> {
	override get message(): string {
		return "the session does not load pg_plan_advice: a superuser loads it for the database (ALTER DATABASE ... SET session_preload_libraries = 'pg_plan_advice') or the server (shared_preload_libraries = 'pg_plan_advice')"
	}
}

/**
 * A failed read: at run time or refused before any SQL (ReadFailure), refused by the fence (StaleSnapshot), or by a
 * session that does not load pg_plan_advice (AdviceUnloaded). A read takes no lock a write waits on in a cycle, so no
 * read meets a TransientFailure.
 */
export type ReadError = ReadFailure | StaleSnapshot | AdviceUnloaded

/**
 * Why a write changed nothing because its session could not be had or broke before COMMIT was sent: the
 * acquisition's refusal, its layer released or the call's deadline passed first among them, the connection lost, the
 * call's deadline passed before COMMIT was sent (FlightTimedOut), or the driver failed.
 */
export type TransportReason = AcquireRefusal | ConnectionLost | FlightTimedOut | DriverFailure

/** Where a write's transport failed. */
export type TransportStage = "acquire" | "transport" | "driver"

/** A write changed nothing for `reason`, at stage `acquire`, `transport` or `driver`. */
export class TransportFailure extends Data.TaggedError("TransportFailure")<{
	readonly reason: TransportReason
}> {
	get stage(): TransportStage {
		const reason = this.reason
		if (isAcquireRefusal(reason)) {
			return "acquire"
		}
		switch (reason._tag) {
			case "ConnectionLost":
			case "FlightTimedOut":
				return "transport"
			case "DriverFailure":
				return "driver"
		}
	}

	override get message(): string {
		return `the call changed nothing: ${this.reason.message}`
	}
}

/**
 * Why a write failed at execution, or was refused before any SQL: the server refused a statement
 * (ServerError), its transaction's BEGIN (BeginRefused) or the ROLLBACK that ends it (RollbackRefused), or a
 * parameter's value outside its declared pattern as it bound it (ParamRejected); the compiler
 * refused the program, which does not compile for this Db; a relation input is past the size limit; a statement
 * answered rows grizzle cannot read, with what its transaction then did; or the host refused the call's input before
 * any SQL, a codec's refusal (EncodingFailure) or the call's input itself (CallInputRefused), as a read's ReadFailure
 * holds them.
 */
export type ExecutionReason =
	| ServerError
	| BeginRefused
	| RollbackRefused
	| ParamRejected
	| CompileError
	| InputTooLarge
	| StatementTooLarge
	| UnreadableAnswer
	| EncodingFailure
	| CallInputRefused

/** A write failed at execution, or the host refused it before any SQL was sent, for `reason`. */
export class ExecutionFailure extends Data.TaggedError("ExecutionFailure")<{
	readonly reason: ExecutionReason
}> {
	override get message(): string {
		return `the write failed: ${this.reason.message}`
	}
}

/**
 * COMMIT was sent and no acknowledgement arrived, `why` the connection was lost or the call's deadline passed first
 * (failures.ts CommitLostWhy); the change may be committed. Not retryable: what the database holds is unknown, so a
 * caller reads it back before deciding to run the call again.
 */
export class CommitUnknown extends Data.TaggedError("CommitUnknown")<{
	readonly why: CommitLostWhy
}> {
	override get message(): string {
		switch (this.why) {
			case "lost":
				return "COMMIT was sent and no answer came: the change may have committed"
			case "timedOut":
				return "COMMIT was sent and the call's deadline passed before its answer came: the change may have committed"
		}
	}
}

/**
 * The schema's laws refused the write, which changed nothing, every statement rolled back: `refused` names `every` law
 * grizzle decides refused it and how it decided them (types/changeset BrokenLaws): each rule of a table's CHECKs a row
 * the ChangeSet states breaks, the one law of any other object grizzle's statement or PostgreSQL names, or the laws one
 * native object discharges together where it cannot tell them apart, as a family's axis foreign key does every
 * containment merged into it; and the `first` CHECK PostgreSQL reported where the refused row is one only PostgreSQL
 * computes (witness/classify.ts). `witness` is the key of the fact that breaks them. Its constructor holds the laws in
 * their canonical order (canonicalRefusal), whatever order the classifier met them in.
 */
export class InvariantRejected extends Data.TaggedError("InvariantRejected")<{
	readonly refused: BrokenLaws
	readonly witness: Witness
}> {
	constructor(rejected: { readonly refused: BrokenLaws; readonly witness: Witness }) {
		super({ refused: canonicalRefusal(rejected.refused), witness: rejected.witness })
	}

	override get message(): string {
		return "the schema's laws refused the write"
	}
}

/**
 * A fact the write adds lies outside the written world relation `relation`, which the query entry's precheck refused,
 * and the write changed nothing.
 */
export class OutsideWorld extends Data.TaggedError("OutsideWorld")<{ readonly relation: string }> {
	override get message(): string {
		return `a fact the write adds lies outside the world relation ${this.relation}`
	}
}

/** The errors a write fails with: every way a write changes nothing, or may have committed (CommitUnknown). */
export type ApplyError =
	| TransientFailure
	| TransportFailure
	| ExecutionFailure
	| CommitUnknown
	| StaleSnapshot
	| AdviceUnloaded
	| InvariantRejected
	| OutsideWorld
