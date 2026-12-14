/**
 * Flights, a hot path: every statement of every Db call is planned, written and answered here, so the per-statement
 * work is native loops with no Option, tuple or closure per statement, and Effect stays at the flight's boundary.
 */
import { utf8Length } from "@bjornpagen/grizzle-text/utf8"
import type * as Arr from "effect/Array"
import type * as Brand from "effect/Brand"
import * as Cause from "effect/Cause"
import * as Data from "effect/Data"
import * as Deferred from "effect/Deferred"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as Function from "effect/Function"
import * as Option from "effect/Option"
import * as Result from "effect/Result"
import {
	type Advice,
	type PlanAdvice,
	defect,
	enterValues,
	type ExplainText,
	type Prepared,
	type SettleText,
	type Sqlstate,
	sqlstateClass,
	sqlstates,
	type StatementName,
	statementNameBytes,
	textParam,
	trailOf,
	type TrailStep,
	type WriteText,
	xidRead
} from "#compiler/plan/runtime.ts"

import { after, type Deadline, passed, remainingOf, type Sla } from "#adapter/deadline.ts"
import { type ReadError, ReadFailure, StaleSnapshot } from "#adapter/errors/execution.ts"

import {
	type AloneFailure,
	type BatchFailure,
	Behind,
	BatchRefused,
	BeginRefused,
	CommitLost,
	CommitRefused,
	ConnectionLost,
	DriverFailure,
	FlightTimedOut,
	InputTooLarge,
	Migrated,
	Migrating,
	RollbackRefused,
	ServerError,
	type StaleReason,
	StatementTooLarge,
	type TransactionFate,
	UnreadableAnswer,
	unreadableCells,
	unsettledDoubt
} from "#adapter/errors/failures.ts"

import {
	type Answer,
	type ControlTexts,
	keptRows,
	type TxControl,
	ofControl,
	type WireQuery,
	type CommitDoubt,
	type SealedSession,
	type Session,
	type SessionSecret,
	type Settle,
	sessionSecret,
	unsettled,
	type XidSeen
} from "#adapter/wire/session.ts"
import type { BindFrame, StageStep } from "#compiler/plan/change.ts"
import type {
	EmittedText,
	EncodingFailure,
	OutputRows,
	Param,
	ParamText,
	SchemaFingerprint,
	TransactionSnapshot
} from "#compiler/plan/common.ts"
import type { ServedSeal, ServedSession } from "#compiler/plan/serve.ts"

/** A statement of a reviewed migration file, minted where migrate/input.ts splits a file into its statements. */
export type MigrationText = string & Brand.Brand<"MigrationText">

/**
 * SQL grizzle sends: printed from an AST by the engine (sql/emit.ts), a single statement's assembled of the units the
 * engine printed (runtime/write/parted.ts), an explain's own statement, a statement's EXPLAIN among them
 * (runtime/explain.ts), or a reviewed migration file's own statement. Hand-written SQL is no SentText, so it never
 * reaches the wire.
 */
export type SentText = WriteText | ExplainText | MigrationText | SettleText

/**
 * One statement of a flight and its parameters, each a text or a binary value, in placeholder order: a statement of a
 * served login's programs, its prologue's two among them (PreparedStatement), or SQL grizzle sends beside them
 * (OneShotStatement). Each is sent one way only, by its kind, never by a choice of its sender's.
 */
export type BatchStatement = PreparedStatement | OneShotStatement

/**
 * A statement of a transaction's flight: one of its BatchStatements, or, in a Db write's, a COPY into a stage
 * (CopyStatement), which no statement alone and no flight of the login's own carries.
 */
export type FramedStatement = BatchStatement | CopyStatement

/**
 * The text of a named prepared statement: a served login's (WriteText), or the xid read every committing flight ends
 * with (engine runtime/settle.ts xidRead).
 */
export type PreparedText = WriteText | SettleText

/**
 * A served statement: its text runs as its named prepared statement (core/prepared.ts), which pg parses on the
 * session's first use of its name and binds on every use after, so PostgreSQL parses and plans it once per session.
 * Its text is named where generate serves it, so nothing names it per call. Its rows go to its intake as they arrive
 * (RowIntake).
 */
export interface PreparedStatement {
	readonly _tag: "prepared"
	readonly text: Prepared<PreparedText>
	readonly params: ReadonlyArray<Param>
	readonly intake: RowIntake
}

/**
 * Where a served statement's rows go as the server sends them, each admitted as texts (wire/session.ts): kept for its
 * outcome, or each handed to `take` the moment it arrives and none kept, so a read's program decodes a row while the
 * rows after it are still on the wire (reader/run.ts readIntake). A taken statement's outcome holds no rows.
 */
export type RowIntake =
	| { readonly kind: "kept" }
	| { readonly kind: "taken"; readonly take: (row: OutputRows[number]) => void }

/** The intake of a statement each of whose rows `take` takes as it arrives. */
export const takenRows = (take: (row: OutputRows[number]) => void): RowIntake => ({
	kind: "taken",
	take
})

/**
 * SQL grizzle sends beside the served programs, admission's, a migration's, the ledger's, a catalog read and an
 * EXPLAIN: PostgreSQL's unnamed statement, parsed, planned, bound and executed in its own execution. It has no name,
 * so no session keeps it.
 */
export interface OneShotStatement {
	readonly _tag: "oneShot"
	readonly sql: SentText
	readonly params: ReadonlyArray<Param>
}

/**
 * A COPY of a write's flight into its session's stage (engine runtime/write/flight.ts StageStep): its `COPY ... FROM
 * STDIN (FORMAT binary)` run as the unnamed statement, its rows streamed as CopyData after its Execute (wire/session.ts
 * copyQueryClass), never in one write, so a stage's rows are bound by no message and no flight write. It runs where the
 * flight places it, after BEGIN and the prologue and before the statements that read its stage, and answers COPY's
 * command tag and no row. The session makes its stage before the flight's BEGIN where it has not (wire/session.ts).
 */
export interface CopyStatement {
	readonly _tag: "copy"
	readonly step: StageStep
}

/** The COPY of `step` (CopyStatement). */
export const copyStatement = (step: StageStep): CopyStatement => ({ _tag: "copy", step })

/** The served statement of `text` over `params`, its rows kept for its outcome. */
export const preparedStatement = (
	text: Prepared<PreparedText>,
	params: ReadonlyArray<Param>
): PreparedStatement => ({ _tag: "prepared", text, params, intake: keptRows })

/** The one-shot statement of `sql` over `params`. */
export const oneShotStatement = (
	sql: SentText,
	params: ReadonlyArray<Param>
): OneShotStatement => ({ _tag: "oneShot", sql, params })

/**
 * What one statement of a flight returned: its command tag, and its rows, every cell the text the server sent
 * (session.ts admits no NULL).
 */
export interface BatchOutcome {
	readonly command: string
	readonly rows: OutputRows
}

/**
 * The transaction a flight runs its statements in: whether it writes, how it begins, and how it ends. A read-only
 * transaction is READ COMMITTED READ ONLY and runs one statement (FramedStatements), one snapshot. A read-write one
 * reads at a snapshot per statement, READ COMMITTED, every Db write's (borrow-checked, engine
 * analysis/isolation/borrows.ts) and every migration file's, or at one for the whole transaction, REPEATABLE READ, the
 * drift check's (engine sql/ast.ts TransactionSnapshot). No transaction runs SERIALIZABLE. Every transaction is one
 * flight, its end written with its statements (runEntered); whether its end can commit a write (Committing) decides only
 * what a lost connection means, nothing committed or a commit unknown (failureAt), and what a deadline's abandon settles
 * by.
 */
export type Transaction = Uncommitting | Committing

/**
 * A transaction that commits nothing: read-only, or rolled back. Statements alone run in front of no other
 * (runAlongside), so a lost connection that fails their flight as a whole committed nothing of the transaction behind
 * them: admission's fence reads, and the drift check rolls back. No fate of it is unknown.
 */
export type Uncommitting =
	| { readonly access: "readOnly"; readonly end: "COMMIT" | "ROLLBACK" }
	| {
			readonly access: "readWrite"
			readonly snapshot: TransactionSnapshot
			readonly end: "ROLLBACK"
	  }

/**
 * The claims each of a Db's transactions enters for the statements it sends (engine deploy/ledger/ledger.ts
 * enterQuery `claimSettings`, `claimArrays`), two text[] parameters read in lockstep: the setting of every field of
 * every context the Db's role declares (engine core/parameters.ts claimSetting), and each one's array of its claims,
 * the field's text where the Db holds a fact of its context, `{}` where it holds none. Every statement the Db sends
 * reads its contexts from them (engine sql/print.ts printEnteredContext), and nothing else of the claims.
 */
export interface EnteredClaims {
	readonly settings: ParamText
	readonly arrays: ParamText
}

/** A Db's claims as its prologue enters them: its document (db/claims.ts Claims `text`) and its entered claims. */
export interface PrologueClaims {
	readonly text: string
	readonly entered: EnteredClaims
}

/**
 * A transaction whose COMMIT may commit a write: every Db write's, every migration file's and the leader's fanout. Its
 * COMMIT rides its statements' flight (runEntered), so the server runs BEGIN through COMMIT with no wait on the client
 * between them, and the transaction holds its locks for its server time alone, whatever the client's event loop does
 * meanwhile. A refused statement aborts the transaction, so the COMMIT after it answers ROLLBACK and the refusal stands:
 * a known rollback. Once the flight was written whole, a connection lost before a refusal or COMMIT's answer came leaves
 * the commit unknown (CommitLost); one whose write was cut before it left the process committed nothing.
 */
export interface Committing {
	readonly access: "readWrite"
	readonly snapshot: TransactionSnapshot
	readonly end: "COMMIT"
}

/** Whether `transaction`'s end may commit a write (Committing). */
const committing = (transaction: Transaction): transaction is Committing =>
	transaction.access === "readWrite" && transaction.end === "COMMIT"

/**
 * What every transaction of a Db begins with, at the pipeline positions right after BEGIN, both run as the login (see
 * the header): `fence`, the ledger's ACCESS SHARE lock NOWAIT, and `enter`, the text of the first statement that takes
 * the transaction's snapshot, which calls the snapshot guard with `snapshot`, the fingerprint the Db was admitted at,
 * then takes on `role`, enters the Db's `claims` (its document under the session's secret, and the settings its own
 * statements read them from, PrologueClaims `entered`) and, under an installation whose `planAdvice` is `pinned`, sets the
 * transaction's own advice (Frame `advice`), each for the transaction. Built once per Db (prologueOf), at Db.open; its
 * `enter` is bound once per transaction (asDb), by its installation's PlanAdvice (enterOf).
 */
export interface Prologue {
	readonly role: string
	readonly claims: PrologueClaims
	readonly snapshot: SchemaFingerprint
	readonly fence: PreparedStatement
	readonly enter: Prepared<EmittedText>
	readonly planAdvice: PlanAdvice
	/** The seal's transition read (served/forms.ts ServedSeal `transition`), sent after the fence is refused over the
	 * catalog (transitionOf). */
	readonly transition: EmittedText
}

/**
 * The prologue's texts, its schema's ledger statements (deploy/ledger/ledger.ts seal, fence and enter): the seal, which
 * the login's pool sends once at each session's first lease (wire/pool.ts firstRead), and the fence and the entry, each
 * named where generate serves its login, which every Db transaction sends.
 */
export interface PrologueStatements {
	readonly seal: ServedSeal
	readonly fence: Prepared<EmittedText>
	readonly enter: Prepared<EmittedText>
	/** The installation's PlanAdvice, which `enter`'s parameters are numbered by (served/forms.ts ServedPrologue). */
	readonly planAdvice: PlanAdvice
}

/** The prologue of a Db of `role` with `claims`, admitted at `snapshot`, from its pool's prologue statements. */
export const prologueOf = (
	statements: PrologueStatements,
	role: string,
	claims: PrologueClaims,
	snapshot: SchemaFingerprint
): Prologue => ({
	role,
	claims,
	snapshot,
	fence: preparedStatement(statements.fence, []),
	enter: statements.enter,
	planAdvice: statements.planAdvice,
	transition: statements.seal.transition
})

/**
 * What a Db transaction sends last, before COMMIT: nothing, or a write's SET CONSTRAINTS IMMEDIATE of the deferrable
 * foreign keys its rows touch, its text named where generate served it (engine runtime/write/flight.ts WriteImmediate),
 * so their checks run before the rule judge's at COMMIT. It is the last statement before the transaction's end, which
 * rides the same flight. A refusal of it is a deferred constraint's, as COMMIT's is.
 */
export type Immediate =
	| { readonly kind: "none" }
	| { readonly kind: "set"; readonly statement: PreparedStatement }

/** A transaction that defers no foreign key check of its own: every read's. */
export const nothingImmediate: Immediate = { kind: "none" }

/**
 * What a Db transaction runs right after its prologue: nothing, or a loader's call's hold of the counts of the tables
 * its write writes (`held`, engine runtime/write/flight.ts WriteCounts), its text named where generate served it, run as
 * the Db's role before any of the call's statements is planned, so none of them, and no read after the call commits,
 * is planned while PostgreSQL counts a table it writes as empty (engine write/borrow/counts.ts). A refusal of it is the
 * prologue's (PrologueRefused): nothing of the call ran.
 */
export type FrameCounts =
	| { readonly kind: "none" }
	| { readonly kind: "held"; readonly statement: PreparedStatement }

/** A transaction that holds no count: every read's, and every write's but a loader's. */
export const noCounts: FrameCounts = { kind: "none" }

/**
 * The instant a Db transaction states for the installation's clock (engine physical/ddl/clock.ts), which its prologue
 * sets for the transaction: none, every read's and every write of a Db over the transaction's clock; or a moved Db's
 * call's stated instant, microseconds since PostgreSQL's epoch (engine core/clock.ts statedInstant), which the clock
 * reads for a login that may move it alone.
 */
export type FrameClock =
	| { readonly kind: "transaction" }
	| { readonly kind: "moved"; readonly micros: bigint }

/** A frame's clock that states no instant: the transaction's own. */
export const transactionFrameClock: FrameClock = Object.freeze({ kind: "transaction" })

/** The text a frame's clock is set to in its prologue: empty for the transaction's own, else the stated microseconds. */
const clockText = (clock: FrameClock): string => {
	switch (clock.kind) {
		case "transaction":
			return ""
		case "moved":
			return String(clock.micros)
	}
}

/**
 * A Db's transaction before the advice it is planned under: framed as a transaction is, begun by the Db's prologue (see
 * the header), its prologue stating `clock` for the installation's clock. A change's is this until its call's
 * transport is measured, which decides its advice (engine runtime/write/flight.ts WriteAdvice, apply/run.ts
 * fittedMeasured).
 */
export type UnadvisedFrame = Transaction & {
	readonly prologue: Prologue
	readonly counts: FrameCounts
	readonly immediate: Immediate
	readonly clock: FrameClock
}

/**
 * A Db's transaction (UnadvisedFrame), planned under `advice`, the joined advice of every statement and unit the transaction
 * may send (engine sql/advice.ts), which its prologue sets for the transaction before any of them is planned, so every
 * plan and replan of each is made under it.
 */
export type Frame = UnadvisedFrame & { readonly advice: Advice }

/** A Db's read frame (readFrame): READ ONLY, its flight one statement (FramedStatements). */
export type ReadFrame = Extract<Frame, { readonly access: "readOnly" }>

/**
 * The statements a flight in a frame of kind `F` sends: exactly one in a read frame (engine served/read.ts
 * ServedProgram: a read sends one statement), and any number in a write's.
 */
export type FramedStatements<F extends Frame> = F extends ReadFrame
	? readonly [BatchStatement]
	: ReadonlyArray<FramedStatement>

/** The prologue was refused at the pipeline positions right after BEGIN, for no reason of the fence's: nothing ran. */
class PrologueRefused extends Data.TaggedError("PrologueRefused")<{
	readonly failure: ServerError
}> {}

/**
 * How a Db call's flight fails: as any flight, at its prologue, or at its fence; or, before anything is sent, with a statement whose Bind message PostgreSQL would
 * not read (bindOverrun), or with a flight longer than one write carries (send).
 */
export type FlightFailure =
	| BatchFailure
	| PrologueRefused
	| StaleSnapshot
	| InputTooLarge
	| StatementTooLarge
	| FlightTimedOut
	| EncodingFailure

/** The prologue's steps: the ledger's lock NOWAIT and the guard's call. */
export type FenceStep = "lock" | "guard"

/**
 * The conditions a session meets where the installation's catalog stands otherwise than its served file places it:
 * the ledger's lock refused at once (55P03), its schema's privilege missing (42501), the ledger absent (42P01) or its
 * schema absent (3F000). Each is read only by what proves it (crossingReadings): a crossing, a migration's run of its
 * folders and a database whose grants changed all raise the last three, so none of them is read as a transition by
 * itself.
 */
export const crossingConditions = [
	"lockNotAvailable",
	"insufficientPrivilege",
	"undefinedTable",
	"invalidSchemaName"
] as const
export type CrossingCondition = (typeof crossingConditions)[number]

/**
 * What proves a session meets the installation in transition, the one value a StaleReason is read from (staleOf):
 * `lockHeld`, a migration holding or awaiting the ledger (its fence's 55P03) or the installation's apply lock (the
 * seal's transition read, migrate/apply-lock.ts applyLockHeldRead); `head`, the snapshot guard's verdict on the ledger's
 * head (55Z02 Migrating, 55Z03 Behind, a forward migration away, 55Z01 Migrated); `placement`, where the seal stands (wire/pool.ts sealPlacement), under a former
 * layout's name (Behind) or under none (Migrated). A refusal no evidence explains is the server's own, never a
 * transition.
 */
export type TransitionEvidence =
	| { readonly kind: "lockHeld" }
	| { readonly kind: "head"; readonly reason: Migrating | Behind | Migrated }
	| { readonly kind: "placement"; readonly reason: Behind | Migrated }

/** The StaleReason `evidence` proves. */
export const staleOf = (evidence: TransitionEvidence): StaleReason => {
	switch (evidence.kind) {
		case "lockHeld":
			return new Migrating()
		case "head":
		case "placement":
			return evidence.reason
	}
}

/**
 * How each crossing condition is read where a session meets it: `evidence`, the refusal its own proof (the fence's
 * lock refused NOWAIT, which only a holder or a waiter of its ACCESS EXCLUSIVE, a migration, makes); `transition`, a
 * refusal the session's transition read decides (transitionOf), Migrating where the installation's apply lock is held
 * and the server's own refusal otherwise. Total over CrossingCondition, so a condition added without its reading does
 * not compile.
 */
const crossingReadings: {
	readonly [C in CrossingCondition]: { readonly kind: "evidence" } | { readonly kind: "transition" }
} = {
	lockNotAvailable: { kind: "evidence" },
	insufficientPrivilege: { kind: "transition" },
	undefinedTable: { kind: "transition" },
	invalidSchemaName: { kind: "transition" }
}

/** The crossing condition a refusal is, by its SQLSTATE, or none. */
export const crossingConditionOf = (failure: ServerError): Option.Option<CrossingCondition> =>
	Option.fromUndefinedOr(crossingConditions.find((c) => sqlstates[c] === failure.sqlstate))

/** Each failure of a flight apart, by its tag (ApartFailure): total, so a failure added there is one this reads. */
const apartFailureTags: { readonly [K in ApartFailure["_tag"]]: true } = {
	ConnectionLost: true,
	DriverFailure: true,
	UnreadableAnswer: true,
	InputTooLarge: true,
	StatementTooLarge: true
}

/** Whether `failure`, a flight apart's or its expiry's, is the flight's own (ApartFailure). */
const isApartFailure = <T>(failure: ApartFailure | T): failure is ApartFailure =>
	typeof failure === "object" &&
	failure !== null &&
	"_tag" in failure &&
	typeof failure._tag === "string" &&
	Object.hasOwn(apartFailureTags, failure._tag)

/**
 * The fence's lock refused over the catalog, a crossing condition its transition read decides (crossingReadings
 * `transition`): never a failure a call surfaces, since runFramed reads it as StaleSnapshot or PrologueRefused before
 * its flight ends.
 */
class FenceUnplaced extends Data.TaggedError("FenceUnplaced")<{
	readonly failure: ServerError
}> {}

/**
 * How a fence's refusal at `step` reads: `stale`, its evidence (the lock's 55P03, the guard's verdict); `unplaced`, a
 * crossing condition the transition read decides; `server`, any other refusal, the server's own. The one reading of a
 * fence's refusal, every Db transaction's (asDb).
 */
export type FenceReading =
	| { readonly kind: "stale"; readonly evidence: TransitionEvidence }
	| { readonly kind: "unplaced" }
	| { readonly kind: "server" }

export const fenceReading = (step: FenceStep, failure: ServerError): FenceReading => {
	switch (step) {
		case "lock": {
			const condition = crossingConditionOf(failure)
			if (Option.isNone(condition)) {
				return { kind: "server" }
			}
			switch (crossingReadings[condition.value].kind) {
				case "evidence":
					return { kind: "stale", evidence: { kind: "lockHeld" } }
				case "transition":
					return { kind: "unplaced" }
			}
		}
		case "guard":
			return failure.sqlstate === sqlstates.grizzleMigrating
				? { kind: "stale", evidence: { kind: "head", reason: new Migrating() } }
				: failure.sqlstate === sqlstates.grizzleBehind
					? { kind: "stale", evidence: { kind: "head", reason: new Behind() } }
					: failure.sqlstate === sqlstates.grizzleMigrated
						? { kind: "stale", evidence: { kind: "head", reason: new Migrated() } }
						: { kind: "server" }
	}
}

/**
 * Whether the installation's apply lock is held, read on `session` by its seal's transition read (Prologue
 * `transition`), apart, after a refusal over the catalog rolled its transaction back: Some(lockHeld) where a session
 * holds or awaits it, none where none does or the read itself fails, which proves nothing.
 */
export const transitionRead = <T>(
	session: Session,
	transition: EmittedText,
	expiry: FlightExpiry<T>
): Effect.Effect<Option.Option<TransitionEvidence>, T> =>
	runApart(session, [oneShotStatement(transition, [])], expiry).pipe(
		Effect.map((answers): Option.Option<TransitionEvidence> => {
			const answer = sentAnswer(answers, 0)
			const count = Result.isSuccess(answer) ? answer.success.rows[0]?.[0] : undefined
			return count !== undefined && count !== null && count !== "0"
				? Option.some({ kind: "lockHeld" })
				: Option.none()
		}),
		Effect.catchIf(isApartFailure, () => Effect.succeedNone)
	)

/**
 * A fence refused over the catalog (FenceUnplaced), read by the session's transition read: StaleSnapshot Migrating where
 * the installation's apply lock is held; the server's own refusal, PrologueRefused, where nothing proves a transition,
 * a privilege revoked or an object dropped outside any migration among them. Either way the session is retired, never
 * leased again: what it sealed and what it fenced no longer stand where its served file places them.
 */
const transitionOf = <T>(
	session: SealedSession,
	frame: Frame,
	unplaced: FenceUnplaced,
	expiry: FlightExpiry<T>
): Effect.Effect<never, StaleSnapshot | PrologueRefused | T> =>
	Effect.flatMap(transitionRead(session, frame.prologue.transition, expiry), (evidence) => {
		session.retire()
		return Effect.fail(
			evidence.pipe(
				Option.match({
					onNone: (): StaleSnapshot | PrologueRefused =>
						new PrologueRefused({ failure: unplaced.failure }),
					onSome: (proved) =>
						new StaleSnapshot({
							reason: staleOf(proved),
							snapshot: frame.prologue.snapshot,
							error: unplaced.failure
						})
				})
			)
		)
	})

/**
 * How a read surfaces a flight's failure: the fence's refusal as itself, any other refusal as the server's, and a
 * session's failure as the session's.
 */
export const asReadFailure = (failure: FlightFailure): ReadError => {
	switch (failure._tag) {
		case "StaleSnapshot":
			return failure
		case "BatchRefused":
		case "CommitRefused":
		case "PrologueRefused":
			return new ReadFailure({ reason: failure.failure })
		case "BeginRefused":
		case "RollbackRefused":
		case "CommitLost":
		case "ConnectionLost":
		case "DriverFailure":
		case "FlightTimedOut":
		case "UnreadableAnswer":
		case "InputTooLarge":
		case "StatementTooLarge":
		case "EncodingFailure":
			return new ReadFailure({ reason: failure })
	}
}

/**
 * A Db flight's failure once its deadline passed first (runFramed, byDeadline), after the flight was abandoned
 * (execute): a write's COMMIT whose connection the abandon severed before it answered, CommitLost `timedOut`; a
 * connection lost under a flight that carried no write's COMMIT, FlightTimedOut, nothing committed; a query the
 * server stopped at the deadline's own CancelRequest (57014, query canceled), COMMIT among them, FlightTimedOut, since
 * a statement or COMMIT that answered an error committed nothing, and a cancel the call sent is never the server's
 * refusal; any other failure an answer decided, the server's refusal or an unreadable answer, as it is.
 */
const timedOutFlight = (failure: FlightFailure): FlightFailure => {
	switch (failure._tag) {
		case "ConnectionLost":
			return new FlightTimedOut()
		case "CommitLost":
			return new CommitLost({ why: "timedOut", standing: failure.standing })
		case "BatchRefused":
		case "BeginRefused":
		case "CommitRefused":
		case "RollbackRefused":
		case "PrologueRefused":
			return failure.failure.sqlstate === sqlstates.queryCanceled ? new FlightTimedOut() : failure
		case "DriverFailure":
		case "UnreadableAnswer":
		case "StaleSnapshot":
		case "InputTooLarge":
		case "StatementTooLarge":
		case "FlightTimedOut":
		case "EncodingFailure":
			return failure
	}
}

/**
 * A flight's call's deadline as its waits meet it (execute, abandon): `passed`, done once the deadline has passed;
 * `hasPassed`, whether it has now; `timedOut`, the call's failure for it, `T`; `serverEnds`, done once the server
 * itself has ended the flight's transaction, its login's transaction_timeout past the flight's start, which bounds the
 * CancelRequest an abandon sends: a request whose connection has not ended by then (a proxy holding it, a host the
 * network no longer reaches) is given up, the server having ended the backend itself. A deadline's passing is an interruption
 * of the flight, never an end of its connection: the flight is abandoned as an interrupted one is (abandon), its
 * statement cancelled at the server before its connection is severed, and only then fails `timedOut`. A flight no
 * call's deadline bounds (a migration's, a live listener's) runs `unbounded`, whose deadline never passes.
 */
export interface FlightExpiry<T> {
	readonly passed: Effect.Effect<void>
	readonly hasPassed: () => boolean
	readonly timedOut: Effect.Effect<never, T>
	readonly serverEnds: Effect.Effect<void>
}

/** The expiry of a flight no call's deadline bounds: it never passes. */
export const unbounded: FlightExpiry<never> = {
	passed: Effect.never,
	hasPassed: () => false,
	timedOut: Effect.never,
	serverEnds: Effect.never
}

/**
 * `flight` run by `deadline` (adapter/deadline.ts), handed the deadline as its FlightExpiry: where the deadline has passed it
 * is never written, and fails `timedOut()`, no byte of it sent. Else one timer, the deadline's, marks the FlightExpiry passed
 * while the flight runs, and the flight's own waits meet it (execute, abandon): every query still running is cancelled
 * at the server, so its statement ends and its locks, advisory ones included, are released, before its connection is
 * severed, and the flight then fails `timedOut()`, or, a write's COMMIT in flight, as the server's answer to it says.
 * Its abandon's CancelRequest is bounded by `transactionTimeout`, the session's login's transaction_timeout
 * (deadline.ts transactionTimeoutOf), from the flight's start: past it the server has ended the transaction itself.
 * The one place a Db's flight meets its deadline: a framed transaction's (runFramed) and a lease's first read and probe
 * (wire/pool.ts).
 */
export const byDeadline = <A, E, T>(
	deadline: Deadline,
	transactionTimeout: Sla,
	flight: (expiry: FlightExpiry<T>) => Effect.Effect<A, E | T>,
	timedOut: () => T
): Effect.Effect<A, E | T> =>
	Effect.flatMap(remainingOf(deadline), (left): Effect.Effect<A, E | T> => {
		switch (left._tag) {
			case "expired":
				return Effect.failSync(timedOut)
			case "open": {
				const struck = Deferred.makeUnsafe<void>()
				return Effect.flatMap(after(transactionTimeout), (serverEnd) => {
					const expiry: FlightExpiry<T> = {
						passed: Deferred.await(struck),
						hasPassed: () => Deferred.isDoneUnsafe(struck),
						timedOut: Effect.failSync(timedOut),
						serverEnds: passed(serverEnd)
					}
					return passed(deadline).pipe(
						Effect.andThen(Deferred.succeed(struck, undefined)),
						Effect.forkScoped,
						Effect.andThen(flight(expiry)),
						Effect.scoped
					)
				})
			}
		}
	})

/** The BEGIN control of `transaction`: a read's, or a write's at its snapshots. */
const beginOf = (transaction: Transaction): TxControl =>
	transaction.access === "readOnly"
		? { kind: "begin", access: "readOnly" }
		: { kind: "begin", access: "readWrite", snapshot: transaction.snapshot }

/** A statement of a transaction as planned: its index among the transaction's statements. */
interface PlannedStatement {
	readonly kind: "statement"
	readonly at: number
}

/**
 * What a position of a transaction's flight is, from BEGIN on: BEGIN, a step `P` of its principal's prologue, one of
 * its statements, or its end.
 */
type Position<P> =
	| { readonly kind: "begin" }
	| { readonly kind: "prologue"; readonly step: P }
	| PlannedStatement
	| { readonly kind: "immediate" }
	| { readonly kind: "xid" }
	| { readonly kind: "end" }

const beginStep: Position<never> = { kind: "begin" }

const immediateStep: Position<never> = { kind: "immediate" }

/**
 * A committing transaction's read of its own xid, its last statement before COMMIT (engine runtime/settle.ts xidRead): sent with its own
 * Sync, so the server sends its answer, and every answer before it, before it reads COMMIT, and a COMMIT whose answer
 * never came is settled by the xid it read (settledCommit).
 */
const xidStep: Position<never> = { kind: "xid" }

/** The statement of xidStep: the xid read's named prepared statement, planned once a session. */
const xidStatement: PreparedStatement = preparedStatement(xidRead, [])

const endStep: Position<never> = { kind: "end" }

/**
 * Whom a transaction runs as: the statements of the prologue it begins with, each at a step `P`, how the flight fails,
 * as `F`, when the server refuses one for no reason of the session's, and what it sends last before its end
 * (Immediate). The login itself has no prologue, so nothing of it is refused, and sends nothing before its end.
 */
interface Principal<P, F> {
	readonly prologue: ReadonlyArray<{ readonly statement: BatchStatement; readonly step: P }>
	readonly refused: (step: P, failure: ServerError) => F
	readonly immediate: Immediate
	/**
	 * How the flight fails when a COPY's rows refused a value on the host while they streamed (wire/session.ts
	 * copyQueryClass): a Db's write, the one flight that carries a COPY (CopyStatement), with that EncodingFailure.
	 */
	readonly streamed: (failure: EncodingFailure) => F
}

const asLogin: Principal<never, never> = {
	prologue: [],
	refused: Function.absurd,
	immediate: nothingImmediate,
	streamed: () => defect("a COPY in a flight of the login's own")
}

/**
 * The statement of `frame`'s prologue that takes its snapshot (Prologue `enter`), bound for its transaction on the
 * session sealed under `secret` by name under its installation's PlanAdvice (core/parameters.ts enterValues): the Db's
 * snapshot, the secret and the Db's claims, which the entry enters under it, the Db's role, under `pinned` alone the
 * transaction's advice, and the claims the Db's own statements read (PrologueClaims `entered`). Each value is encoded
 * only where its installation's entry binds it: a transaction's advice is the text of every plan it may send (tens of
 * kilobytes for a large write), which an entry under `absent` never reads.
 */
export const enterOf = (secret: SessionSecret, frame: Frame): PreparedStatement =>
	preparedStatement(
		frame.prologue.enter,
		enterValues<() => Param>(frame.prologue.planAdvice, {
			snapshot: () => textParam(frame.prologue.snapshot),
			secret: () => textParam(secret),
			claims: () => textParam(frame.prologue.claims.text),
			role: () => textParam(frame.prologue.role),
			advice: () => textParam(frame.advice),
			clock: () => textParam(clockText(frame.clock)),
			claimSettings: () => frame.prologue.claims.entered.settings,
			claimArrays: () => frame.prologue.claims.entered.arrays
		}).map((value) => value())
	)

/**
 * A Db's role, entered by its prologue's two statements, both run as the login, the fence's lock and the statement
 * that calls the guard and enters the role, before the snapshot; and the frame's last statement before its end
 * (Immediate). A refusal the fence reads (fenceReading) with its evidence is StaleSnapshot, one over the catalog
 * FenceUnplaced, which runFramed's transition read decides (transitionOf), and any other PrologueRefused: a session
 * without pg_plan_advice is refused at its seal, before it is leased (wire/pool.ts sealRefused), so no Db transaction
 * meets it.
 */
const asDb = (
	secret: SessionSecret,
	frame: Frame
): Principal<DbStep, PrologueRefused | StaleSnapshot | FenceUnplaced | EncodingFailure> => ({
	prologue: [
		{ statement: frame.prologue.fence, step: "lock" },
		{ statement: enterOf(secret, frame), step: "guard" },
		...countsStep(frame.counts)
	],
	immediate: frame.immediate,
	streamed: Function.identity,
	refused: (step, failure): PrologueRefused | StaleSnapshot | FenceUnplaced => {
		const reading: FenceReading =
			step === "counts" ? { kind: "server" } : fenceReading(step, failure)
		switch (reading.kind) {
			case "stale":
				return new StaleSnapshot({
					reason: staleOf(reading.evidence),
					snapshot: frame.prologue.snapshot,
					error: failure
				})
			case "unplaced":
				return new FenceUnplaced({ failure })
			case "server":
				return new PrologueRefused({ failure })
		}
	}
})

/** A step of a Db transaction's prologue: the fence's two (FenceStep), then a loader's call's hold of its counts. */
type DbStep = FenceStep | "counts"

/** The prologue step a frame's counts make (FrameCounts): none, or its hold. */
const countsStep = (
	counts: FrameCounts
): ReadonlyArray<{ readonly statement: BatchStatement; readonly step: DbStep }> => {
	switch (counts.kind) {
		case "none":
			return []
		case "held":
			return [{ statement: counts.statement, step: "counts" }]
	}
}

/**
 * What of its transaction a flight carries: all of it, from BEGIN to its end (`whole`), every transaction runEntered
 * sends; or one of the two flights of a transaction behind statements alone (runAlongside's, the login's, which commits
 * nothing): BEGIN, its statements, the transaction left open (`opening`), then the statements the answers of the
 * opening made and its end (`closing`).
 */
type Carried = "whole" | "opening" | "closing"

/** Whether a flight carrying `carried` begins its transaction: BEGIN and the prologue lead it. */
const begins = (carried: Carried): boolean => carried === "whole" || carried === "opening"

/** Whether a flight carrying `carried` ends its transaction: the end closes it. */
const ends = (carried: Carried): boolean => carried === "whole" || carried === "closing"

/**
 * A transaction's flight as planned: the statements alone in front of it (runAlongside) at the first pipeline
 * positions, then, as far as it carries them (Carried), BEGIN and the prologue of its principal (none for the login),
 * its statements and its end, each a position of `steps`; with how many statements alone, prologue steps and statements
 * of the transaction it carries.
 */
interface Plan<P, F> {
	readonly pipeline: ReadonlyArray<WireQuery>
	readonly alone: number
	readonly prologue: number
	readonly statements: number
	readonly steps: ReadonlyArray<Position<P>>
	readonly refused: Principal<P, F>["refused"]
	readonly streamed: Principal<P, F>["streamed"]
	readonly transaction: Transaction
	readonly carried: Carried
}

const planOf = <P, F>(
	alone: ReadonlyArray<BatchStatement>,
	principal: Principal<P, F>,
	statements: ReadonlyArray<FramedStatement>,
	transaction: Transaction,
	carried: Carried
): Plan<P, F> => {
	const pipeline: Array<WireQuery> = [...alone]
	const steps: Array<Position<P>> = []
	const prologue = begins(carried) ? principal.prologue : []
	if (begins(carried)) {
		steps.push(beginStep)
		pipeline.push({
			_tag: "control",
			control: beginOf(transaction)
		})
		for (const { statement, step } of prologue) {
			steps.push({ kind: "prologue", step })
			pipeline.push(statement)
		}
	}
	for (const [at, statement] of statements.entries()) {
		steps.push({ kind: "statement", at })
		pipeline.push(statement)
	}
	const immediate = principal.immediate
	/** Each trail step's one position and statement: a mapped type, so a step trailOf adds is one planOf must send. */
	const trailed: { readonly [S in TrailStep]: () => readonly [Position<P>, WireQuery] } = {
		immediate: () => [
			immediateStep,
			immediate.kind === "set"
				? immediate.statement
				: defect("an Immediate step of a principal that sends none")
		],
		xid: () => [xidStep, xidStatement]
	}
	for (const step of trailOf({
		immediate: begins(carried) && immediate.kind === "set",
		committing: ends(carried) && committing(transaction)
	})) {
		const [position, statement] = trailed[step]()
		steps.push(position)
		pipeline.push(statement)
	}
	if (ends(carried)) {
		steps.push(endStep)
		pipeline.push({ _tag: "control", control: { kind: "end", end: transaction.end } })
	}
	return {
		pipeline,
		alone: alone.length,
		prologue: prologue.length,
		statements: statements.length,
		steps,
		refused: principal.refused,
		streamed: principal.streamed,
		transaction,
		carried
	}
}

/**
 * The pipeline position of a transaction's first statement of a flight: behind the statements alone, BEGIN and the
 * prologue where the flight carries them.
 */
const offsetOf = <P, F>(plan: Plan<P, F>): number =>
	plan.alone + (begins(plan.carried) ? 1 + plan.prologue : 0)

/**
 * What a pipeline position holds once its flight has drained: the server's answer, or none, because the connection
 * ended before one came.
 */
type Received = Answer | { readonly _tag: "unanswered" }

const unanswered: Received = { _tag: "unanswered" }

/** The answers that decide: a query that ran, readably or not, decided nothing. */
type Unanswered = Exclude<Received, { readonly _tag: "result" } | { readonly _tag: "unreadable" }>

/** The answers that decide nothing: a query that ran, readably or not. */
type Decided = Exclude<Received, Unanswered>

/** Whether `answer` decides nothing: its query ran, readably or not. */
const queryRan = (answer: Received): answer is Decided =>
	answer._tag === "result" || answer._tag === "unreadable"

/** The answers after which the session is unusable: none came, it failed, or the server ended the session with it. */
type Broken = Exclude<Unanswered, { readonly _tag: "refused" }>

/**
 * The failure of a query no ErrorResponse explains, the session retired, or ended already: the connection was lost,
 * or pg would not send the query or answered what the pipeline cannot account for.
 */
const broken = (session: Session): ConnectionLost | DriverFailure => {
	session.retire()
	return session.state() === "ended"
		? new ConnectionLost({ ended: { by: "transport" } })
		: new DriverFailure()
}

/** The failure of a query whose answer leaves the session unusable. */
const lost = (session: Session, answer: Broken): ConnectionLost | DriverFailure => {
	if (answer._tag !== "terminated") {
		return broken(session)
	}
	session.retire()
	return new ConnectionLost({ ended: { by: "server", error: answer.error } })
}

/** The failure of statement `index` from its answer, with no COMMIT at stake. */
const statementFailure = (session: Session, index: number, answer: Unanswered): AloneFailure =>
	answer._tag === "refused"
		? new BatchRefused({ index, failure: answer.error })
		: lost(session, answer)

/**
 * Whether `answer` says the connection to the server is gone, so nothing it says decides what the server ran: the
 * transport failed, the session's server or a router in front of it ended it (FATAL), or a router reported the
 * connection behind it lost (class 08, connection exception, at any severity: PlanetScale's proxy's 08006). A router
 * answers for queries it forwarded and the server may have run, so where in the flight such an answer lands says
 * nothing of whether COMMIT ran. Only a refusal of another class is the server's own word on its query.
 */
const connectionGone = (answer: Unanswered): boolean => {
	switch (answer._tag) {
		case "refused":
			return sqlstateClass(answer.error.sqlstate) === sqlstateClass(sqlstates.connectionException)
		case "encoding":
			return false
		case "terminated":
		case "failed":
		case "unanswered":
			return true
	}
}

/**
 * The refusals that say the session's server takes none of the session's writes for as long as the session lasts: 25006
 * (read_only_sql_transaction), a node a failover left read-only, or a standby, whose transactions start read-only. Its
 * session is retired (failureAt), never handed back to its pool, so the next lease opens a session to the writer. The
 * refused write committed nothing: its transaction aborts at the refusal, and the COMMIT its flight carries answers
 * ROLLBACK.
 */
const demotedServer: ReadonlySet<Sqlstate> = new Set([sqlstates.readOnlySqlTransaction])

/**
 * The flight's failure, from the first query of its transaction the server answered neither with a result nor with an
 * unreadable one: `answer` at `position`. A refusal by a demoted server (demotedServer) retires the session first. Only a committing transaction's flight, which carries its COMMIT, has a
 * commit to lose: once it left whole (its write not `cut`, Sent.cut), an answer that says the connection is gone
 * (connectionGone) is CommitLost, since the server may have run every statement and the COMMIT behind them, and nothing
 * reads it as retry safe; a refusal the answers came to first aborted the transaction, which the COMMIT then rolled
 * back. A flight whose write was cut never carried COMMIT to the server, so a connection lost under it committed
 * nothing.
 */
const failureAt = <P, F>(
	session: Session,
	plan: Plan<P, F>,
	position: Position<P>,
	answer: Unanswered,
	cut: boolean
): BatchFailure | F => {
	/** Only a flight that carries a committing transaction's end may leave a commit unknown. */
	const commits = committing(plan.transaction) && ends(plan.carried)
	if (answer._tag === "refused" && demotedServer.has(answer.error.sqlstate)) {
		session.retire()
	}
	if (commits && !cut && connectionGone(answer)) {
		session.retire()
		return new CommitLost({ why: "lost", standing: unsettledDoubt })
	}
	if (answer._tag === "encoding") {
		return plan.streamed(answer.failure)
	}
	switch (position.kind) {
		case "begin":
			if (answer._tag !== "refused") {
				return lost(session, answer)
			}
			session.retire()
			return new BeginRefused({ failure: answer.error })
		case "immediate":
		case "xid":
			if (answer._tag !== "refused") {
				return lost(session, answer)
			}
			return new CommitRefused({ failure: answer.error })
		case "end":
			if (answer._tag !== "refused") {
				return lost(session, answer)
			}
			return plan.transaction.end === "COMMIT"
				? new CommitRefused({ failure: answer.error })
				: new RollbackRefused({ failure: answer.error })
		case "prologue":
			if (answer._tag !== "refused") {
				return lost(session, answer)
			}
			return plan.refused(position.step, answer.error)
		case "statement":
			return statementFailure(session, position.at, answer)
	}
}

/**
 * The fate of a transaction's flight from every answer it got (TransactionFate), in pipeline order: BEGIN's, its
 * statements', then its end's.
 *
 * The connection broke: COMMIT may have run, as failureAt's CommitLost says.
 */
const transactionFate = <P, F>(
	plan: Plan<P, F>,
	answers: ReadonlyArray<Received>
): TransactionFate => {
	const endAt = plan.pipeline.length - 1
	for (let index = plan.alone; index < endAt; index++) {
		const answer = sentAnswer(answers, index)
		switch (answer._tag) {
			case "result":
			case "unreadable":
				continue
			case "refused":
			case "terminated":
			case "encoding":
				return index === plan.alone && begins(plan.carried) ? "noTransaction" : "aborted"
			case "failed":
			case "unanswered":
				return "unknown"
		}
	}
	const end = sentAnswer(answers, endAt)
	switch (end._tag) {
		case "result":
			return end.outcome.command === "COMMIT" ? "committed" : "rolledBack"
		case "unreadable":
			return end.command === "COMMIT" ? "committed" : "rolledBack"
		case "refused":
		case "encoding":
			return "rolledBack"
		case "terminated":
		case "failed":
		case "unanswered":
			return "unknown"
	}
}

/**
 * The flight's failure from the answers before pipeline position `end`: the first query of its transaction answered
 * neither with a result nor with an unreadable one decides (failureAt). Otherwise the answers from BEGIN on, each one
 * that decided nothing.
 */
const decide = <P, F>(
	session: Session,
	plan: Plan<P, F>,
	sent: Sent,
	until: number
): Result.Result<ReadonlyArray<Decided>, BatchFailure | F> => {
	const decided: Array<Decided> = []
	let index = plan.alone
	for (const position of plan.steps) {
		if (index >= until) {
			break
		}
		const answer = sentAnswer(sent.answers, index)
		if (!queryRan(answer)) {
			return Result.fail(
				failureAt(session, plan, position, answer, Deferred.isDoneUnsafe(sent.cut))
			)
		}
		decided.push(answer)
		index += 1
	}
	return Result.succeed(decided)
}

/**
 * Each statement's outcome from the answers `decided` from BEGIN on, which decided nothing (decide), or
 * UnreadableAnswer at the first statement that answered rows grizzle's SQL cannot deliver, with what the transaction
 * then did by its `answers`.
 */
const outcomesOf = <P, F>(
	plan: Plan<P, F>,
	answers: ReadonlyArray<Received>,
	decided: ReadonlyArray<Decided>
): Result.Result<ReadonlyArray<BatchOutcome>, UnreadableAnswer> => {
	const from = offsetOf(plan) - plan.alone
	const outcomes: Array<BatchOutcome> = []
	for (const answer of decided.slice(from, from + plan.statements)) {
		if (answer._tag === "unreadable") {
			return Result.fail(
				new UnreadableAnswer({
					index: outcomes.length,
					what: unreadableCells,
					fate: transactionFate(plan, answers)
				})
			)
		}
		outcomes.push(answer.outcome)
	}
	return Result.succeed(outcomes)
}

/**
 * The whole flight once it has drained: the first deciding failure, else each statement's outcome or UnreadableAnswer.
 */
const flightOutcomes = <P, F>(
	session: Session,
	plan: Plan<P, F>,
	sent: Sent
): Result.Result<ReadonlyArray<BatchOutcome>, BatchFailure | F> =>
	Result.flatMap(decide(session, plan, sent, plan.pipeline.length), (decided) =>
		outcomesOf(plan, sent.answers, decided)
	)

/**
 * Where an abandoned flight stands (abandon). Each state says what the server may still run, and every move is the
 * server's own answer, never a clock's:
 *
 * - `draining`: nothing of the flight runs on the server any more, or nothing more can be done to stop it. It drained,
 *   every query answered and the ReadyForQuery after the last one read, or its connection ended, which fails every
 *   query still in flight. Nothing is sent; the drain is awaited.
 * - `cancelling`: the server may still run a query of the flight. A round sends one CancelRequest (Session.cancel) and,
 *   once it was sent, waits for the server to answer a query of the flight past the `answered` that had answered when
 *   the round began, which starts the next round: the server ignores a request that reaches the backend while it reads
 *   a command (REL_19_0 src/backend/tcop/postgres.c 3536-3546, `if (!DoingCommandRead)`, and 4813-4823, which drops a
 *   cancel that arrived while it was idle), a statement not read yet among them, and an answer is the moment the
 *   backend has moved on to the next one. The flight's drain ends a round wherever it is, and leads to `severed`: a
 *   request a round sent may reach the backend only after the statement it aimed at ended, and cancel whatever the
 *   backend runs next.
 * - `severed`: a round sent a request and the flight drained or the call's deadline passed (FlightExpiry), or its request
 *   never reached the server (CancelEnd `unreached`, the operating system or the server's TLS reporting the server
 *   unreachable, so no request can stop the flight). The connection is destroyed only here, after a request was sent
 *   or could not be, so no query runs on a backend a request may still reach, the transaction's ROLLBACK among them: the
 *   server aborts the transaction as the backend exits. Where the request never reached it, what the server ran of the
 *   flight is unknown.
 *
 * A request the backend ignored while reading a command leaves the statement it then reads to run to its own end:
 * that statement's answer starts the next round, which stops the one after it. Once the call's deadline has passed, a
 * round whose request was sent waits for no answer: the connection is severed at once, so a server whose answers never
 * reach the client holds the call no longer than its request's own connection takes; a statement such a request missed
 * runs to its end, and its backend then reads the severed connection and exits, its transaction aborted.
 */
type Abandoning =
	| { readonly _tag: "draining" }
	| { readonly _tag: "cancelling"; readonly answered: number }
	| { readonly _tag: "severed" }

/**
 * How a round of `cancelling` ended: the flight drained; its CancelRequest never reached the server; the request was
 * sent and the server has answered another query of the flight since the round began; the request was sent and the
 * call's deadline has passed (FlightExpiry); or its connection had not ended when the server's transaction_timeout
 * ended the flight's transaction itself (FlightExpiry `serverEnds`).
 */
type RoundEnd =
	| { readonly _tag: "drained" }
	| { readonly _tag: "unreached" }
	| { readonly _tag: "answered" }
	| { readonly _tag: "expired" }
	| { readonly _tag: "serverEnded" }

const draining: Abandoning = { _tag: "draining" }

const severed: Abandoning = { _tag: "severed" }

const drainedRound: RoundEnd = { _tag: "drained" }

const unreachedRound: RoundEnd = { _tag: "unreached" }

const answeredRound: RoundEnd = { _tag: "answered" }

const expiredRound: RoundEnd = { _tag: "expired" }

const serverEndedRound: RoundEnd = { _tag: "serverEnded" }

/** How many queries of a flight have answered so far, by its answers as they arrive. */
const answeredIn = (sent: Sent): number => {
	let answered = 0
	for (const answer of sent.answers) {
		if (answer._tag !== "unanswered") {
			answered += 1
		}
	}
	return answered
}

/** Waits until more than `answered` queries of the flight have answered: at once if they have, else at the next answer. */
const answeredPast = (sent: Sent, answered: number): Effect.Effect<void> =>
	Effect.suspend(() =>
		answeredIn(sent) > answered
			? Effect.void
			: sent.answer().pipe(
					Deferred.await,
					Effect.flatMap(() => answeredPast(sent, answered))
				)
	)

/**
 * One round: a CancelRequest for the statement the backend runs (Session.cancel), then, once it was sent, the wait for
 * the server's next answer past `answered`, raced by the call's deadline, the whole raced by the flight's drain, which
 * ends the round whenever it comes, and by the server's own end of the transaction (FlightExpiry `serverEnds`), past
 * which no request is waited for.
 */
const round = <T>(
	session: Session,
	sent: Sent,
	answered: number,
	expiry: FlightExpiry<T>
): Effect.Effect<RoundEnd> =>
	sent.drained.pipe(
		Deferred.await,
		Effect.as(drainedRound),
		Effect.raceFirst(
			Effect.flatMap(session.cancel, (end): Effect.Effect<RoundEnd> => {
				switch (end) {
					case "sent":
						return answeredPast(sent, answered).pipe(
							Effect.as(answeredRound),
							Effect.raceFirst(Effect.as(expiry.passed, expiredRound))
						)
					case "unreached":
						return Effect.succeed(unreachedRound)
				}
			})
		),
		Effect.raceFirst(Effect.as(expiry.serverEnds, serverEndedRound))
	)

/**
 * The state after a round: the next round, past every answer so far, while the session stands; or severed, the flight
 * drained after a request, the server unreachable, the call's deadline passed after a request, the server's own
 * transaction_timeout passed with the request's connection still open, or the session ended
 * during the round (the server's close or its holder destroyed it), on which no request is sent again.
 */
const afterRound = (session: Session, sent: Sent, end: RoundEnd): Abandoning => {
	switch (end._tag) {
		case "drained":
			return severed
		case "answered":
			return session.state() === "ended"
				? severed
				: { _tag: "cancelling", answered: answeredIn(sent) }
		case "unreached":
		case "expired":
		case "serverEnded":
			return severed
	}
}

/**
 * An interrupted flight's end (execute), run from where it stands (Abandoning) until it drained or was severed: a
 * flight that drained already, or whose session ended, sends nothing; any other is cancelled round after round until
 * the server has ended it, then its connection destroyed, so the interruption ends only once the server runs nothing of
 * the flight and nothing more runs on its backend, or once a CancelRequest could not reach the server, when the
 * connection is destroyed at once, which fails every query still in flight.
 * It waits for the server's own answers, or for the operating system's report that the server cannot be reached, and,
 * once the call's deadline has passed (FlightExpiry), for no answer after a request it sent: the connection is then severed.
 * It is the one way a flight is given up, by an interruption or by its deadline (execute): no path ends the connection
 * of a flight still running without first sending its CancelRequest.
 */
const abandon = <T>(session: Session, sent: Sent, expiry: FlightExpiry<T>): Effect.Effect<void> => {
	const from = (state: Abandoning): Effect.Effect<void> => {
		switch (state._tag) {
			case "draining":
				return Deferred.await(sent.drained)
			case "cancelling":
				return Effect.flatMap(round(session, sent, state.answered, expiry), (end) =>
					from(afterRound(session, sent, end))
				)
			case "severed":
				return Effect.sync(() => {
					session.destroy()
				}).pipe(Effect.andThen(Deferred.await(sent.drained)))
		}
	}
	return Effect.suspend(() =>
		from(
			Deferred.isDoneUnsafe(sent.drained) || session.state() === "ended"
				? draining
				: { _tag: "cancelling", answered: answeredIn(sent) }
		)
	)
}

/**
 * A flight as written: its answers by pipeline position as they arrive, when its statements, and then every query,
 * have answered, and whether its write was cut.
 */
interface Sent {
	readonly answers: ReadonlyArray<Received>
	/** The query at the awaited position has answered, or the connection ended first. */
	readonly statements: Deferred.Deferred<void>
	/** Every query has answered, and the ReadyForQuery after the last one has been read. */
	readonly drained: Deferred.Deferred<void>
	/**
	 * The write failed while its stream stood (session.ts flightEnd), before any query failed for it: its last
	 * message, the transaction's end, never reached the server.
	 */
	readonly cut: Deferred.Deferred<void>
	/**
	 * Resolves at the flight's next answer: each answer resolves the one it finds and puts a fresh one in its place, so
	 * a wait taken now ends at the first answer after it (abandon's rounds).
	 */
	readonly answer: () => Deferred.Deferred<void>
	/**
	 * The queries whose COMMIT committed locally while its wait for synchronous replication was cancelled
	 * (syncRepCancelled): the commit a failover can lose, so of unknown fate however COMMIT then answered.
	 */
	readonly unreplicated: ReadonlySet<number>
}

/**
 * The WARNING PostgreSQL 19 sends when a CancelRequest ends a COMMIT's wait for synchronous replication, its commit
 * record already written: the COMMIT then completes as committed, though no standby may hold it (REL_19_0
 * src/backend/replication/syncrep.c 330-332, `errmsg("canceling wait for synchronous replication due to user
 * request")`, no sqlstate of its own, so matched by its message as the server prints it in C.UTF-8, which grizzle
 * hard-assumes of every server, lc_messages included).
 */
const syncRepCancelled = "canceling wait for synchronous replication due to user request"

/**
 * Writes `pipeline`, unless a Parse of it is longer than the session's server reads (Session.messageMaxBytes) or its
 * bytes as pg writes them pass what one write of the session's connection carries (Session.flightMaxBytes), both
 * counted by accountFlight: then nothing is written, and the flight is refused, as StatementTooLarge or InputTooLarge
 * (flight), so no flight is ever
 * cut short by its own length, nor ends its connection at a message the server cannot read. Nor is a flight written of
 * which pg would skip a query (detachedParam): pg answers a query whose value it cannot copy into its Bind with the
 * error and writes every query after it (query.js prepare), a transaction's COMMIT among them, which would commit the
 * transaction without that statement; such a flight is DriverFailure, nothing of it written, its session retired.
 * `statements` resolves once the query at `awaited` has answered.
 */
const send = (
	session: Session,
	pipeline: ReadonlyArray<WireQuery>,
	awaited: number
): Result.Result<Sent, InputTooLarge | StatementTooLarge | DriverFailure> => {
	const accounted = flightBytes(pipeline, session, session.controls)
	if (Result.isFailure(accounted)) {
		return Result.fail(accounted.failure)
	}
	if (detachedParam(pipeline)) {
		session.retire()
		return Result.fail(new DriverFailure())
	}
	const answers: Array<Received> = []
	for (let index = 0; index < pipeline.length; index++) {
		answers.push(unanswered)
	}
	const statements = Deferred.makeUnsafe<void>()
	const drained = Deferred.makeUnsafe<void>()
	const cut = Deferred.makeUnsafe<void>()
	const unreplicated = new Set<number>()
	let next = Deferred.makeUnsafe<void>()
	session.send(
		pipeline,
		(index, answer) => {
			answers[index] = answer
			if (index === awaited) {
				Deferred.doneUnsafe(statements, Effect.void)
			}
			const reached = next
			next = Deferred.makeUnsafe<void>()
			Deferred.doneUnsafe(reached, Effect.void)
		},
		() => {
			Deferred.doneUnsafe(statements, Effect.void)
			Deferred.doneUnsafe(drained, Effect.void)
		},
		() => {
			Deferred.doneUnsafe(cut, Effect.void)
		},
		(index, message) => {
			if (message === syncRepCancelled) {
				unreplicated.add(index)
			}
		}
	)
	return Result.succeed({ answers, statements, drained, cut, answer: () => next, unreplicated })
}

/** What onSession hands a flight: the restore of the interruptibility its caller had. */
type Restore = <X, Y, Z>(self: Effect.Effect<X, Y, Z>) => Effect.Effect<X, Y, Z>

/**
 * Runs `flight` on a session that can still send, uninterruptibly but for what it restores: an ended session fails at
 * once. A flight whose connection ends while it runs leaves its session ended (session.ts SessionState), whatever
 * decided its outcome: a refusal the server gave before the connection ended still decides the failure, and the ended
 * session is never reused.
 */
const onSession = <A, E>(
	session: Session,
	flight: (restore: Restore) => Effect.Effect<A, E>
): Effect.Effect<A, E | ConnectionLost> =>
	Effect.suspend((): Effect.Effect<A, E | ConnectionLost> =>
		session.state() === "ended"
			? Effect.fail(new ConnectionLost({ ended: { by: "transport" } }))
			: Effect.uninterruptibleMask(flight)
	)

/**
 * Waits interruptibly for `answered`, raced by the call's deadline (FlightExpiry). An interruption, or the deadline passing
 * first, retires the session and abandons the flight (abandon), one path for both: the server's statement is cancelled
 * and the connection severed only after its request, so no flight ends while the server still runs it unasked. The
 * flight then ends with the interruption, or with `expired`, what the deadline's passing ends it with: the call's
 * timeout, or, for a write's COMMIT in flight, nothing, its answers settling it as the server gave them.
 */
const execute = <T, X>(
	session: Session,
	restore: Restore,
	sent: Sent,
	answered: Deferred.Deferred<void>,
	expiry: FlightExpiry<T>,
	expired: Effect.Effect<void, X>
): Effect.Effect<void, X> =>
	restore(answered.pipe(Deferred.await, Effect.raceFirst(expiry.passed))).pipe(
		Effect.exit,
		Effect.flatMap((waited) =>
			Exit.isSuccess(waited) && Deferred.isDoneUnsafe(answered)
				? Effect.void
				: Effect.sync(() => {
						session.retire()
					}).pipe(
						Effect.andThen(abandon(session, sent, expiry)),
						Effect.andThen(Exit.isSuccess(waited) ? expired : Effect.failCause(waited.cause))
					)
		)
	)

/** What one statement of a flight of statements apart answered: its outcome, or the server's refusal of it. */
export type ApartAnswer = Result.Result<BatchOutcome, ServerError>

/**
 * How a flight of statements apart fails as a whole: the session failed (ConnectionLost, DriverFailure), or a
 * statement answered rows grizzle's SQL cannot deliver, which ran and committed at its own Sync; or, before anything is
 * written, the flight is longer than one write carries (InputTooLarge, send).
 */
export type ApartFailure =
	| ConnectionLost
	| DriverFailure
	| UnreadableAnswer
	| InputTooLarge
	| StatementTooLarge

/** Statement `index`'s answer in a flight of statements apart: a refusal is its answer; anything else fails the flight. */
const apartAnswer = (
	session: Session,
	index: number,
	answer: Received
): Result.Result<ApartAnswer, ApartFailure> => {
	switch (answer._tag) {
		case "result":
			return Result.succeed(Result.succeed(answer.outcome))
		case "unreadable":
			return Result.fail(new UnreadableAnswer({ index, what: unreadableCells, fate: "committed" }))
		case "refused":
			return answer.error.pipe(Result.fail, Result.succeed)
		case "terminated":
		case "failed":
		case "unanswered":
		case "encoding":
			return Result.fail(lost(session, answer))
	}
}

/**
 * Sends `statements`, each alone as its own implicit transaction, as one flight, and returns each one's answer, its
 * outcome or the server's refusal, in order. Every statement is written before any answer is read, so none waits on
 * another's answer, and a refusal reaches no other statement. A lost connection, an answer the pipeline cannot account
 * for, or an unreadable answer fails the flight, at the first in order. An interruption abandons the flight
 * as every flight's does (runTransaction): a CancelRequest stops only the statement running when it arrives, so the
 * statements after it run on, each stopped in turn by a later round's. `expiry`'s deadline passing abandons it alike,
 * and it then fails `expiry.timedOut`.
 */
export const runApart = <T>(
	session: Session,
	statements: Arr.NonEmptyReadonlyArray<BatchStatement>,
	expiry: FlightExpiry<T>
): Effect.Effect<ReadonlyArray<ApartAnswer>, ApartFailure | T> =>
	onSession(session, (restore) =>
		Effect.gen(function* () {
			const sent = yield* Effect.suspend(() =>
				Effect.fromResult(send(session, statements, statements.length - 1))
			)
			yield* execute(session, restore, sent, sent.drained, expiry, expiry.timedOut)
			const answers: Array<ApartAnswer> = []
			for (let index = 0; index < statements.length; index++) {
				const answer = apartAnswer(session, index, sentAnswer(sent.answers, index))
				if (Result.isFailure(answer)) {
					return yield* answer.failure
				}
				answers.push(answer.success)
			}
			return answers
		})
	)

/** One statement alone on `session` (runApart) by `expiry`: its rows, or the server's refusal of it. */
export const rowsAlone = <T>(
	session: Session,
	statement: BatchStatement,
	expiry: FlightExpiry<T>
): Effect.Effect<OutputRows, ApartFailure | ServerError | T> =>
	Effect.flatMap(runApart(session, [statement], expiry), (answers) =>
		sentAnswer(answers, 0).pipe(
			Effect.fromResult,
			Effect.map((outcome) => outcome.rows)
		)
	)

/**
 * Waits for the flight's drain, which cancels nothing; once the call's deadline passes first (FlightExpiry), the flight is
 * abandoned as execute abandons it, its request sent before its connection is severed, so the wait ends however the
 * server behaves and nothing of the flight runs on unasked.
 */
const drainedBy = <T>(session: Session, sent: Sent, expiry: FlightExpiry<T>): Effect.Effect<void> =>
	sent.drained.pipe(
		Deferred.await,
		Effect.raceFirst(expiry.passed),
		Effect.andThen(abandon(session, sent, expiry))
	)

/**
 * The end of an interrupted path that cancels nothing (COMMIT awaited, or a drain the answers already decided): once
 * the flight has drained (drainedBy), the path's own settlement for its session effects, and then the interruption.
 */
const interruptedDrain = <A, E, T>(
	session: Session,
	sent: Sent,
	expiry: FlightExpiry<T>,
	settlement: Effect.Effect<A, E>,
	cause: Cause.Cause<never>
): Effect.Effect<never> =>
	drainedBy(session, sent, expiry).pipe(
		Effect.andThen(Effect.exit(settlement)),
		Effect.andThen(Effect.failCause(cause))
	)

/**
 * `settlement` once the flight has drained (drainedBy), the wait watched for an interruption, which cancels nothing: the
 * wait goes on to the drain, the settlement runs for its session effects, and the interruption then takes effect
 * (interruptedDrain). A flight its deadline abandoned is settled by the answers it got.
 */
const drainedThen = <A, E, T>(
	session: Session,
	restore: Restore,
	sent: Sent,
	expiry: FlightExpiry<T>,
	settlement: Effect.Effect<A, E>
): Effect.Effect<A, E> =>
	restore(drainedBy(session, sent, expiry)).pipe(
		Effect.exit,
		Effect.flatMap((waited) =>
			Exit.isSuccess(waited)
				? settlement
				: interruptedDrain(session, sent, expiry, settlement, waited.cause)
		)
	)

/**
 * A drained flight that carried its transaction's end, settled: the first deciding failure (decide); a committing
 * transaction's COMMIT the server answered with anything but COMMIT, the session retired, as CommitLost, since COMMIT
 * answers ROLLBACK only for a transaction an earlier refusal aborted, which the answers before it found none of; so is
 * one that answered COMMIT with its wait for synchronous replication cancelled (Sent unreplicated), committed locally
 * but not known replicated; else
 * each statement's outcome or UnreadableAnswer. An end that commits nothing decides nothing of its own.
 */
const settledEnd = <P, F>(
	session: Session,
	plan: Plan<P, F>,
	sent: Sent
): Result.Result<ReadonlyArray<BatchOutcome>, BatchFailure | F> =>
	Result.flatMap(
		decide(session, plan, sent, plan.pipeline.length),
		(decided): Result.Result<ReadonlyArray<BatchOutcome>, BatchFailure | F> => {
			const endAt = plan.pipeline.length - 1
			const answer = sentAnswer(sent.answers, endAt)
			if (
				committing(plan.transaction) &&
				(!(answer._tag === "result" && answer.outcome.command === "COMMIT") ||
					sent.unreplicated.has(endAt))
			) {
				session.retire()
				return Result.fail(new CommitLost({ why: "lost", standing: unsettledDoubt }))
			}
			return outcomesOf(plan, sent.answers, decided)
		}
	)

/** The pipeline position of a transaction's last statement, BEGIN's when it has none. */
const lastStatement = <P, F>(plan: Plan<P, F>): number => offsetOf(plan) + plan.statements - 1

/** Plans a transaction's flight and writes it (see `send`), its statements answered with its last one, or refuses it unwritten. */
const sendPlan = <P, F>(
	session: Session,
	alone: ReadonlyArray<BatchStatement>,
	principal: Principal<P, F>,
	statements: ReadonlyArray<FramedStatement>,
	transaction: Transaction,
	carried: Carried
): Effect.Effect<
	{ readonly plan: Plan<P, F>; readonly sent: Sent },
	InputTooLarge | StatementTooLarge | DriverFailure
> =>
	Effect.suspend(() => {
		const plan = planOf(alone, principal, statements, transaction, carried)
		return send(session, plan.pipeline, lastStatement(plan)).pipe(
			Result.map((sent) => ({ plan, sent })),
			Effect.fromResult
		)
	})

/** `transaction` ended by ROLLBACK, whatever its own end: a call its first flight decided commits nothing. */
const rollbackOf = (transaction: Transaction): Uncommitting => ({ ...transaction, end: "ROLLBACK" })

/**
 * A transaction a flight opened, rolled back by a flight of its ROLLBACK alone, drained, its wait cancelling nothing, so
 * the server holds no transaction of the session and nothing of it commits; nothing where the session has ended, whose
 * connection's end ended the transaction. The end alone is shorter than the BEGIN the opening flight carried, so it fits
 * one write wherever that flight did; its answer is read by no one, and its drain is the call's deadline's (drainedBy).
 */
const endAlone = <T>(
	session: Session,
	transaction: Transaction,
	expiry: FlightExpiry<T>
): Effect.Effect<void> =>
	Effect.gen(function* () {
		const ending = yield* Effect.result(
			onSession(session, () =>
				sendPlan(session, [], asLogin, [], rollbackOf(transaction), "closing")
			)
		)
		if (Result.isSuccess(ending)) {
			yield* drainedBy(session, ending.success.sent, expiry)
		}
	})

/**
 * Sends `statements`, run as `principal`, in one transaction behind its prologue, its end with them, as one flight, and
 * returns each statement's outcome, in order: every transaction a Db or the login runs, a write's among them
 * (Committing). The one place a transaction's flight is sent.
 *
 * COMMIT committed: an unreadable answer is the flight's failure now.
 *
 * Once every statement answered, or the answers decided a failure, the wait for the flight's drain is watched for an
 * interruption, which cancels nothing (drainedThen): the wait goes on to the end's answer, the session keeps what that
 * answer decides, and the interruption then takes effect, so an interruption that lands while a write's COMMIT runs
 * learns its fate before it ends the call. `expiry`'s deadline passing while the statements run abandons the flight
 * (execute), which then ends as expiredBy says.
 */
const runEntered = <P, F, T>(
	session: Session,
	principal: Principal<P, F>,
	statements: ReadonlyArray<FramedStatement>,
	transaction: Transaction,
	expiry: FlightExpiry<T>,
	settle: Settle
): Effect.Effect<
	ReadonlyArray<BatchOutcome>,
	BatchFailure | F | InputTooLarge | StatementTooLarge | T
> =>
	onSession(session, (restore) =>
		Effect.gen(function* () {
			const { plan, sent } = yield* sendPlan(
				session,
				[],
				principal,
				statements,
				transaction,
				"whole"
			)
			yield* execute(
				session,
				restore,
				sent,
				sent.statements,
				expiry,
				expiredBy(transaction, expiry)
			)
			/**
			 * Every statement answered, or the answers decided a failure already, settled once the flight has drained: an
			 * early failure as it is, a frame's end as settledEnd decides it.
			 */
			const early = decide(session, plan, sent, lastStatement(plan) + 1)
			return yield* drainedThen(
				session,
				restore,
				sent,
				expiry,
				Result.isFailure(early)
					? Effect.fail(early.failure)
					: Effect.suspend(() => Effect.fromResult(settledEnd(session, plan, sent)))
			).pipe(
				Effect.catchIf(
					(failure): failure is CommitLost => failure instanceof CommitLost,
					(doubted) => restore(settledCommit(session, plan, sent, settle, doubted))
				)
			)
		})
	)

/**
 * The xid a committing flight read before its COMMIT (xidStep, the pipeline's last position but its end), as its answer
 * says (XidSeen): its one row, the xid; no row, none assigned; no result, unseen.
 */
const xidSeenOf = <P, F>(plan: Plan<P, F>, sent: Sent): XidSeen => {
	const answer = sentAnswer(sent.answers, plan.pipeline.length - 2)
	if (answer._tag !== "result") {
		return { _tag: "unseen" }
	}
	const [row, ...rest] = answer.outcome.rows
	if (row === undefined) {
		return { _tag: "unassigned" }
	}
	const [xid, ...more] = row
	return xid === undefined || more.length > 0 || rest.length > 0
		? defect(`the xid read answered ${answer.outcome.rows.length} rows, not one xid`)
		: { _tag: "assigned", xid }
}

/**
 * A committing flight whose COMMIT's fate its answers left unknown (`doubted`), settled before the call learns anything
 * of it, so no caller reads back while the flight's backend can still commit or become visible: by the xid the flight
 * read (xidSeenOf). None assigned, the transaction wrote nothing and its COMMIT commits nothing, so every statement's
 * outcome stands. Otherwise the session's Settle (wire/settle.ts) ends the flight's backend and reads the transaction's
 * fate: `committed`, every statement's outcome, all of which answered before the xid; `rolledBack`, ConnectionLost, a
 * known rollback; `inDoubt`, `doubted` as it is.
 */
const settledCommit = <P, F>(
	session: Session,
	plan: Plan<P, F>,
	sent: Sent,
	settle: Settle,
	doubted: CommitLost
): Effect.Effect<ReadonlyArray<BatchOutcome>, BatchFailure | F> => {
	const outcomes = Effect.suspend(() =>
		decide(session, plan, sent, lastStatement(plan) + 1).pipe(
			Result.flatMap((decided) => outcomesOf(plan, sent.answers, decided)),
			Effect.fromResult
		)
	)
	const seen = xidSeenOf(plan, sent)
	if (seen._tag === "unassigned") {
		return outcomes
	}
	const doubt: CommitDoubt = { backendPid: session.backendPid, xid: seen }
	return Effect.flatMap(settle(doubt), (settlement) => {
		switch (settlement._tag) {
			case "committed":
				return outcomes
			case "rolledBack":
				return Effect.fail(new ConnectionLost({ ended: { by: "transport" } }))
			case "inDoubt":
				return Effect.fail(new CommitLost({ why: doubted.why, standing: settlement.standing }))
		}
	})
}

/**
 * How a flight its deadline abandoned while its statements ran ends (execute): a transaction that commits nothing with
 * the call's timeout; a write, whose COMMIT rides the flight and which the server may run before the CancelRequest
 * reaches it, by the answers the abandon drained, as a COMMIT in flight is, which runFramed reads as the deadline's
 * (timedOutFlight): rolled back, FlightTimedOut; severed before COMMIT answered, CommitLost `timedOut`; committed, its
 * outcome.
 */
const expiredBy = <T>(transaction: Transaction, expiry: FlightExpiry<T>): Effect.Effect<void, T> =>
	committing(transaction) ? Effect.void : expiry.timedOut

/**
 * A flight of statements in pg's pipeline mode, one round trip. A transaction sends one flight, its end among its
 * statements, a write's COMMIT too (runEntered).
 *
 * In pipeline mode pg writes each query as Parse (when its name is not parsed yet), Bind, Describe, Execute and a Sync
 * of its own, without waiting for the answers. A flight writes all of its queries at once, corked into one write, and
 * reads every answer in that one round trip (session.ts sends it). One write carries at most the session's
 * flightMaxBytes, so a longer flight is refused before any byte of it is written, as InputTooLarge
 * (`send`): it ran nothing, and the session is as it was.
 *
 * - Framing. A Sync per statement would commit each statement on its own, so the statements of a transaction run
 *   between BEGIN, at the isolation level its Transaction names, and COMMIT or ROLLBACK, both simple Query messages in
 *   the pipeline. After a refused statement the server answers every later one 25P02 without running it, and the
 *   transaction's end, a COMMIT among them, answers ROLLBACK (an aborted transaction block ends rolled back, xact.c
 *   EndTransactionBlock), so the transaction is atomic. That rests on each statement's own Sync: an error makes the
 *   server skip every message up to the next Sync (postgres.c ignore_till_sync), so the Sync after the refused
 *   statement is what lets the server read the COMMIT behind it; no flight writes a Query behind an unsynced statement.
 *   A lone statement runs as its own implicit transaction, which commits at its Sync, with neither (`runApart`).
 * - Roles. A transaction runs as the session's login itself (runTransaction, runAlongside: a migration's and
 *   admission's), or, framed for a Db (runFramed), as a role of the login behind the Db's prologue (Prologue), two
 *   statements right after BEGIN, both run as the login. The first is the fence's lock,
 *   `LOCK TABLE <ledger> IN ACCESS SHARE MODE NOWAIT`: a LOCK takes no snapshot, so it runs before the transaction's
 *   snapshot is taken, and a migration holding or awaiting the ledger refuses it at once, with no wait. The second,
 *   the first that takes the snapshot, calls the snapshot guard with the Db's snapshot fingerprint, then enters the role
 *   and sets the Db's claims, both local to the transaction (deploy/ledger/ledger.ts enter); every statement after it
 *   runs as the role. Both settings end with the transaction, so nothing of one Db's role or claims outlives its flight
 *   on a pooled session. A prologue the fence refuses with evidence (fenceReading, transitionOf) is StaleSnapshot, and one refused for any other
 *   reason PrologueRefused: nothing ran, and the statements after it were skipped; a transaction of the login has no
 *   prologue to refuse.
 * - Results. Each statement's positional rows, every cell the text the server sent, and its command tag, one outcome
 *   per statement in order.
 * - Failures. BatchRefused: the first statement the server refused, by its index; the statements before it rolled
 *   back and the ones after it never ran. CommitRefused: a refusal at COMMIT once every statement ran (a deferred constraint, a serialization
 *   failure); nothing committed. CommitLost: once a committing transaction's flight, its COMMIT with it, was written
 *   whole, an answer before a refusal says the connection is gone (failureAt connectionGone: the transport failed, a
 *   FATAL or PANIC, or a class 08 report), so the transaction may have committed. ConnectionLost: the session failed
 *   with a flight in flight that carried no COMMIT of a write, or whose write failed before it left the process
 *   (Sent.cut): a known rollback, nothing committed; a refused BEGIN is one too, since the statements after it ran
 *   outside any transaction.
 *   DriverFailure: an answer that does not fit the pipeline, or a query pg would not send. UnreadableAnswer: a statement
 *   answered rows grizzle's SQL cannot deliver; it decides nothing, so a transaction's fate still comes from COMMIT, and
 *   it is the flight's failure only when nothing else decided. A statement alone meets no COMMIT, so it fails as neither
 *   CommitRefused nor CommitLost (`AloneFailure`).
 * - A flight ends when every query has been answered and the ReadyForQuery after the last one has been read, so a
 *   session is never handed on with an answer still to come.
 * - Statements. A served statement, and a committing flight's xid read, runs as its named prepared statement
 *   (PreparedStatement): pg sends its Parse, inside the flight's one write, right before its Bind, only where its connection has not parsed the name yet, and
 *   pg's own record of each connection's names (parsedStatements, set at ParseComplete, and submittedNamedStatements,
 *   dropped with an ErrorResponse to the query that sent its Parse) decides it, so a new or recycled connection parses
 *   each name again on its first use and nothing outlives its connection. A name used twice in one flight is parsed
 *   once; where that Parse is refused, the transaction failed there already (decide reads the first refusal). grizzle
 *   never closes a name: the server keeps every name pg holds parsed. Every other statement (OneShotStatement) runs
 *   as PostgreSQL's unnamed statement, parsed, bound and executed in its own execution.
 * - State. A refused BEGIN, an answer that does not fit and an interruption retire the session, and a lost connection
 *   ends it (session.ts SessionState): either way it is never reused. A refused statement or COMMIT does not, nor does
 *   a transaction's or a lone statement's unreadable answer: the session stays open and idle, unless the connection
 *   ended later in the flight, which ends it whatever decided. Whether a transaction stands open on it is the server's
 *   own report, the status of its last ReadyForQuery, which no path here keeps: a session left in a transaction, a
 *   refused ROLLBACK's, is closed as it is released.
 * - Interruption. A flight interrupted while its statements run is abandoned (abandon): it sends a CancelRequest, and
 *   waits on its own connection for the flight to drain, the stopped statement's 57014 and every answer after it;
 *   each time the server answers another query of the flight while it has not drained, it sends another, since the
 *   server ignores a CancelRequest that reaches the backend before it has read the statement. So the interruption ends
 *   only once the server has stopped the statement and runs nothing of the flight: its locks and its snapshot are
 *   released, and a COMMIT it sent has committed or not. Then its connection is destroyed: a request may reach the
 *   backend after the statement it aimed at ended and cancel whatever it runs next, so nothing more runs on it, the
 *   transaction's ROLLBACK among them, and the server aborts the transaction as the backend exits. The session is
 *   retired, never reused, which counts it out of the pool before its permit admits another lease. No clock paces it,
 *   and only a Db flight's deadline ends it early (byDeadline), and only after a round's request was sent: a request
 *   the backend ignored leaves the statement it then reads to run to its own end, whose answer sends the next request.
 *   A Db flight's deadline passing is the same abandon (execute, FlightExpiry): the statement is cancelled, and the
 *   connection severed once the request was sent, never closed while the server still runs the flight unasked. A connection whose CancelRequest could not reach the server, refused, timed out or reset as the
 *   operating system reports it, is destroyed at once, and what the server runs of the flight then is unknown. A committing
 *   transaction's COMMIT rides the flight, so an interruption while its statements run may lose the race to it: the
 *   server may read a CancelRequest only after it ran COMMIT, so the transaction commits or not as the server's answers
 *   say, and the session is retired, never handed back to the pool. Once every statement has answered, the wait for the
 *   end's answer cancels nothing and retires nothing: an
 *   interruption that arrives meanwhile takes effect once the end has answered or the connection is known lost, which
 *   pg reports as the connection's error or close, so the wait ends however the server behaves; so does the drain
 *   after a failure the statements' answers already decided. The interrupted effect's exit is the interruption
 *   whatever the transaction's fate, wherever the interruption came, so it never says that nothing committed.
 * - Alone before a transaction (`runAlongside`). A flight may run statements alone, each its own implicit transaction,
 *   in front of a transaction's BEGIN, so their answers come back whatever the transaction meets: a refusal there
 *   does not reach them, nor does theirs reach it. A flight of statements apart (`runApart`) is statements alone and
 *   nothing else: each answers its outcome or the server's refusal, which reaches no other statement.
 *
 * Sends `statements` in one transaction of the login, one flight (runEntered), and returns each statement's outcome, in
 * order.
 */
export const runTransaction = (
	session: Session,
	statements: ReadonlyArray<BatchStatement>,
	transaction: Transaction
): Effect.Effect<ReadonlyArray<BatchOutcome>, BatchFailure | InputTooLarge | StatementTooLarge> =>
	runEntered(session, asLogin, statements, transaction, unbounded, unsettled)

/**
 * Sends `statements` in one READ COMMITTED transaction of the login that commits, one flight (runEntered) by `deadline`
 * (byDeadline), and returns each statement's outcome, in order: a settle's replication barrier (wire/settle.ts). Its own
 * COMMIT's doubt is never settled: a barrier that cannot prove its commit proves nothing.
 */
export const runCommitting = (
	session: Session,
	deadline: Deadline,
	transactionTimeout: Sla,
	statements: ReadonlyArray<BatchStatement>
): Effect.Effect<
	ReadonlyArray<BatchOutcome>,
	BatchFailure | InputTooLarge | StatementTooLarge | FlightTimedOut
> =>
	byDeadline(
		deadline,
		transactionTimeout,
		(expiry) =>
			runEntered(
				session,
				asLogin,
				statements,
				{ access: "readWrite", snapshot: "statement", end: "COMMIT" },
				expiry,
				unsettled
			),
		() => new FlightTimedOut()
	)

/** A failure that names itself: every failure a principal's prologue answers (Principal `refused`). */
interface Tagged {
	readonly _tag: string
}

/**
 * What a transaction behind statements alone returned, over its two flights (runOpened): each statement alone's
 * outcome or the server's refusal of it, and what the transaction's first flight met: its failure, a refusal of its
 * principal's prologue, `F`, among them, or its outcomes, one per statement in order, with what `then` made of them
 * (Continued).
 */
export interface Alongside<A, E, F = never> {
	readonly alone: ReadonlyArray<ApartAnswer>
	readonly framed: Result.Result<Continued<A, E>, BatchFailure | F>
}

/**
 * A transaction's first flight's outcomes, and what `then` made of them (runOpened): its refusal of them, `E`, after
 * which the second flight carried the end alone; or the value it made beside the second flight's statements, with the
 * second flight's outcomes or its failure, its statements numbered from its first, as its own.
 */
export interface Continued<A, E> {
	readonly first: ReadonlyArray<BatchOutcome>
	readonly made: Result.Result<
		{
			readonly value: A
			readonly second: Result.Result<ReadonlyArray<BatchOutcome>, BatchFailure>
		},
		E
	>
}

/** What `then` makes of a transaction's first flight's answers (runOpened): its second flight's statements, and a
 * value its caller reads beside the transaction's outcomes. */
export interface SecondFlight<A> {
	readonly statements: ReadonlyArray<BatchStatement>
	readonly value: A
}

/** How a call of runOpened fails whole: its session failed, or a flight is longer than one write carries. */
export type AlongsideFailure = ConnectionLost | DriverFailure | InputTooLarge | StatementTooLarge

/**
 * What a transaction's first flight decided once it drained (runOpened), and so what its second flight is for, the
 * two flights' answers read in pipeline order:
 *
 * - `decided`: the call's answer, `answer`, was settled before the second flight, by the first flight's interruption, a
 *   lost connection or an answer the pipeline cannot account for, a refusal of the prologue or of a statement, `then`'s
 *   refusal of the outcomes, an interruption before the second flight was written, or a second flight longer than one
 *   write carries. The second flight carries ROLLBACK alone, its drain cancelling nothing and its answer read by no
 *   one, since what came first decided.
 * - `unreadable`: a statement answered rows grizzle's SQL cannot deliver, which decided nothing: the second flight
 *   carries the end alone, whose answer decides, its failure first, then the transaction's fate.
 * - `continued`: the second flight carries the statements `then` made of the first's outcomes, and the end, and the
 *   call reads their outcomes, or its failure.
 */
type Next<A, E, F, T> =
	| {
			readonly kind: "decided"
			readonly answer: Effect.Effect<Alongside<A, E, F>, AlongsideFailure | T>
	  }
	| {
			readonly kind: "unreadable"
			readonly alone: ReadonlyArray<ApartAnswer>
			readonly failure: UnreadableAnswer
	  }
	| {
			readonly kind: "continued"
			readonly alone: ReadonlyArray<ApartAnswer>
			readonly outcomes: ReadonlyArray<BatchOutcome>
			readonly second: SecondFlight<A>
	  }

/** A call whose answer its first flight settled (Next `decided`). */
const decided = <A, E, F, T>(
	answer: Effect.Effect<Alongside<A, E, F>, AlongsideFailure | T>
): Next<A, E, F, T> => ({
	kind: "decided",
	answer
})

/** Whether `failure` is the session's own: it ended, or answered what the pipeline cannot account for. */
const sessionFailed = (failure: Tagged): failure is ConnectionLost | DriverFailure =>
	failure._tag === "ConnectionLost" || failure._tag === "DriverFailure"

/** Whether `failure` is an answer grizzle's SQL cannot deliver, which decides nothing of the transaction. */
const unreadableFailure = (failure: Tagged): failure is UnreadableAnswer =>
	failure._tag === "UnreadableAnswer"

/** What the first flight, `opening`, decided, from how it ran and every answer it got (Next). */
const nextOf = <P, F extends Tagged, A, E, T>(
	session: Session,
	opening: { readonly plan: Plan<P, F>; readonly sent: Sent },
	ran: Exit.Exit<void, T>,
	then: (
		alone: ReadonlyArray<ApartAnswer>,
		first: ReadonlyArray<BatchOutcome>
	) => Result.Result<SecondFlight<A>, E>
): Next<A, E, F, T> => {
	if (Exit.isFailure(ran)) {
		return ran.cause.pipe(Effect.failCause, decided<A, E, F, T>)
	}
	/** An answer alone grizzle cannot read: its failure read once the end has drained, whose lost connection it names. */
	const unreadableAlone = Effect.failSync(() => broken(session))
	const alone: Array<ApartAnswer> = []
	for (let index = 0; index < opening.plan.alone; index++) {
		const answer = sentAnswer(opening.sent.answers, index)
		switch (answer._tag) {
			case "result":
				alone.push(Result.succeed(answer.outcome))
				continue
			case "refused":
				alone.push(Result.fail(answer.error))
				continue
			case "unreadable":
				return decided(unreadableAlone)
			case "terminated":
			case "failed":
			case "unanswered":
			case "encoding":
				return lost(session, answer).pipe(Effect.fail, decided<A, E, F, T>)
		}
	}
	const opened = flightOutcomes(session, opening.plan, opening.sent)
	if (Result.isFailure(opened)) {
		const failure = opened.failure
		if (sessionFailed(failure)) {
			return failure.pipe(Effect.fail, decided<A, E, F, T>)
		}
		if (unreadableFailure(failure)) {
			return { kind: "unreadable", alone, failure }
		}
		return decided(Effect.succeed({ alone, framed: Result.fail(failure) }))
	}
	const outcomes = opened.success
	const made = then(alone, outcomes)
	return Result.isSuccess(made)
		? { kind: "continued", alone, outcomes, second: made.success }
		: decided(
				Effect.succeed({
					alone,
					framed: Result.succeed({ first: outcomes, made: Result.fail(made.failure) })
				})
			)
}

/**
 * Sends `alone`, each statement as its own implicit transaction, then BEGIN of `transaction`, `principal`'s prologue,
 * `first` and what `principal` sends last before its end (Immediate), as one flight; then, once that flight drained, in
 * that transaction, the statements `then` makes of both parts' answers, and the transaction's end, as a second flight;
 * and returns the answers of all of them (Alongside), read in pipeline order (Next). A first flight that decided the
 * call, or whose answers `then` refused, sends ROLLBACK alone, its wait cancelling nothing, and a refusal it met stands
 * whatever the ROLLBACK meets, as runTransaction's drain after a failure its answers decided. The second flight is sent
 * wherever the transaction stands open, BEGIN having run and the connection standing, so the transaction ends in every
 * case; where it does not, the server holds no transaction of the session, and an ended session sends nothing
 * (onSession). A second flight longer than one write carries rolls the transaction back alone, then fails as
 * InputTooLarge. `then` runs on the host between the flights, uninterruptibly, so the transaction is open only while a
 * flight is in flight or the host reads the first's answers. An interruption while a flight is in flight abandons it
 * as every flight's (execute): the session is retired, and the flight is cancelled until the server runs nothing of it.
 * One that lands between the flights takes effect before the second is written: the session is retired and the
 * transaction rolled back alone, so a COMMIT is never written after an interruption. `expiry`'s deadline is met as an
 * interruption is: passing while the first flight runs, it abandons it (execute), and the call fails
 * `expiry.timedOut` once the transaction is rolled back; between the flights, the second is never written, and the
 * call fails so; while the second runs, it abandons it, and the call is settled by the answers the server gave it,
 * so a COMMIT the server answered says whether it committed. A lost connection or an answer
 * the pipeline cannot account for that decides fails the whole call, as runTransaction's would; so does an unreadable
 * answer of a statement alone here, since the statements alone sent through it read only texts: the ledger's and the
 * proofs' reads (a count, and each row's texts).
 */
const runOpened = <P, F extends Tagged, A, E, T>(
	session: Session,
	alone: ReadonlyArray<BatchStatement>,
	principal: Principal<P, F>,
	first: ReadonlyArray<FramedStatement>,
	then: (
		alone: ReadonlyArray<ApartAnswer>,
		first: ReadonlyArray<BatchOutcome>
	) => Result.Result<SecondFlight<A>, E>,
	transaction: Transaction,
	expiry: FlightExpiry<T>
): Effect.Effect<Alongside<A, E, F>, AlongsideFailure | T> =>
	onSession(session, (restore) =>
		Effect.gen(function* () {
			const opening = yield* sendPlan(session, alone, principal, first, transaction, "opening")
			/** The first flight's run: an abandoned one has drained, and its interruption takes effect once its end has. */
			const ran = yield* Effect.exit(
				execute(session, restore, opening.sent, opening.sent.drained, expiry, expiry.timedOut)
			)
			const next = nextOf(session, opening, ran, then)
			/**
			 * The second flight, `statements` and the end, written unless the session has ended (onSession): no prologue
			 * leads it, and its principal's last statement rode the first, so it is the login's alike.
			 */
			const closing = (statements: ReadonlyArray<BatchStatement>) =>
				onSession(session, () => sendPlan(session, [], asLogin, statements, transaction, "closing"))
			/** A decided call's end, then its answer: the transaction rolled back alone where BEGIN ran (endAlone). */
			const ended = <X, Y>(answer: Effect.Effect<X, Y>): Effect.Effect<X, Y> =>
				Effect.andThen(
					queryRan(sentAnswer(opening.sent.answers, opening.plan.alone))
						? endAlone(session, transaction, expiry)
						: Effect.void,
					answer
				)
			if (next.kind === "decided") {
				return yield* ended(next.answer)
			}
			/**
			 * An interruption, or the call's deadline, that landed since the first flight drained, taken before the second
			 * is written.
			 */
			const unwritten = yield* Effect.exit(
				restore(Effect.suspend(() => (expiry.hasPassed() ? expiry.timedOut : Effect.void)))
			)
			if (Exit.isFailure(unwritten)) {
				session.retire()
				return yield* unwritten.cause.pipe(Effect.failCause, ended)
			}
			const { plan, sent } = yield* Effect.catchTag(
				closing(next.kind === "continued" ? next.second.statements : []),
				"InputTooLarge",
				(tooLarge) => tooLarge.pipe(Effect.fail, ended)
			)
			yield* execute(session, restore, sent, sent.drained, expiry, Effect.void)
			const closed = settledEnd(session, plan, sent)
			if (Result.isFailure(closed) && sessionFailed(closed.failure)) {
				return yield* closed.failure
			}
			switch (next.kind) {
				case "unreadable":
					return {
						alone: next.alone,
						framed: Result.fail(
							Result.isFailure(closed)
								? closed.failure
								: new UnreadableAnswer({
										index: next.failure.index,
										what: next.failure.what,
										fate: transactionFate(plan, sent.answers)
									})
						)
					}
				case "continued":
					return {
						alone: next.alone,
						framed: Result.succeed({
							first: next.outcomes,
							made: Result.succeed({ value: next.second.value, second: closed })
						})
					}
			}
		})
	)

/**
 * Sends `alone`, each statement as its own implicit transaction, then, as the login, BEGIN of `transaction` and
 * `first`, as one flight; then, in that transaction, the statements `then` makes of both parts' answers, and the
 * transaction's end, as a second flight (runOpened). The transaction commits nothing (Uncommitting), so a lost
 * connection that fails the whole call is never a commit of unknown fate.
 */
export const runAlongside = <A, E>(
	session: Session,
	alone: ReadonlyArray<BatchStatement>,
	first: ReadonlyArray<BatchStatement>,
	then: (
		alone: ReadonlyArray<ApartAnswer>,
		first: ReadonlyArray<BatchOutcome>
	) => Result.Result<SecondFlight<A>, E>,
	transaction: Uncommitting
): Effect.Effect<Alongside<A, E>, AlongsideFailure> =>
	runOpened(session, alone, asLogin, first, then, transaction, unbounded)

/**
 * Sends `statements` in one committing transaction of the login, `transaction`, in two flights, so its COMMIT is sent
 * only once every statement is seen answered (runOpened): BEGIN and the statements, awaited whole, every answer read and
 * the backend standing idle in the transaction (its ReadyForQuery's status); then COMMIT alone. A client that dies
 * between the two, killed or cut off, has sent no COMMIT, and the backend, idle in its transaction, rolls it back as its
 * connection drops: no transaction of the login commits unobserved. A statement refused ends the first flight with the
 * transaction aborted, and the second ends it (the server answers COMMIT with ROLLBACK). The second flight's COMMIT lost
 * is CommitLost, a commit of unknown fate (settledEnd), never a known one. Returns each statement's outcome, in order: a
 * migration file's transaction (migrate/session.ts).
 */
export const runObservedCommit = (
	session: Session,
	statements: ReadonlyArray<BatchStatement>,
	transaction: Committing
): Effect.Effect<ReadonlyArray<BatchOutcome>, AlongsideFailure | BatchFailure> =>
	Effect.flatMap(
		runOpened(
			session,
			[],
			asLogin,
			statements,
			(_, first): Result.Result<SecondFlight<ReadonlyArray<BatchOutcome>>, never> =>
				Result.succeed({ statements: [], value: first }),
			transaction,
			unbounded
		),
		(ran) =>
			ran.framed.pipe(
				Result.flatMap((continued) => continued.made),
				Result.flatMap((made) => Result.map(made.second, () => made.value)),
				Effect.fromResult
			)
	)

/**
 * A read of a Db: READ COMMITTED READ ONLY, behind the Db's prologue, its one statement (FramedStatements), one
 * snapshot, planned under its program's `advice`.
 */
export const readFrame = (prologue: Prologue, advice: Advice): ReadFrame => ({
	access: "readOnly",
	end: "COMMIT",
	prologue,
	counts: noCounts,
	immediate: nothingImmediate,
	advice,
	clock: transactionFrameClock
})

/**
 * A write of a Db: READ COMMITTED read write, its flight borrow-checked (engine analysis/isolation/borrows.ts), behind
 * its prologue, sending `immediate` last before COMMIT, every statement it may send planned under `advice`, its
 * prologue stating the transaction's own clock (a moved Db's change states its call's, db/context.ts dbChangeFrame).
 */
export const writeFrame = (prologue: Prologue, immediate: Immediate, advice: Advice): Frame => ({
	...unadvisedWrite(prologue, immediate),
	advice
})

/** A Db's write before its advice (writeFrame, UnadvisedFrame). */
export const unadvisedWrite = (prologue: Prologue, immediate: Immediate): UnadvisedFrame => ({
	access: "readWrite",
	snapshot: "statement",
	end: "COMMIT",
	prologue,
	counts: noCounts,
	immediate,
	clock: transactionFrameClock
})

/**
 * The bytes of the fields of fixed size one Bind message holds, as pg 8.23 writes it (pg-protocol 1.16 serializer.ts
 * `bind`): its Int32 length word, the NUL ending the unnamed portal's empty name and the NUL ending the statement's
 * name, the Int16 count of parameter format codes, the Int16 count of parameters, and the Int16 count of result format
 * codes with its one Int16 code.
 *
 * @formatConstant a Bind message's Int32 length word, the NULs ending its two names, and its Int16 counts and code
 */
const bindFields = {
	length: 4,
	portalEnd: 1,
	nameEnd: 1,
	formats: 2,
	params: 2,
	results: 2,
	result: 2
} as const

/**
 * The bytes of the fields of fixed size a Bind message holds for each parameter, as pg-protocol 1.16's serializer
 * writes them: its Int16 format code and its Int32 length.
 *
 * @formatConstant a Bind message parameter's Int16 format code and Int32 length
 */
const bindParamFields = { format: 2, length: 4 } as const

/** Every fixed field of a Bind message (bindFields) summed: its bytes besides its statement's name and its parameters. */
const bindFixedBytes =
	bindFields.length +
	bindFields.portalEnd +
	bindFields.nameEnd +
	bindFields.formats +
	bindFields.params +
	bindFields.results +
	bindFields.result

/** Every fixed field of one parameter of a Bind message (bindParamFields) summed: its bytes besides its value's. */
const bindParamFixedBytes = bindParamFields.format + bindParamFields.length

/**
 * The bytes of a Bind message beside its parameters' texts, as the engine measures the statements it cuts by
 * (runtime/write/transport.ts inForce, BindFrame): `statement`, its fields of fixed size (bindFields) and a served
 * statement's name (core/prepared.ts statementNameBytes), since every statement it cuts is one;
 * `parameter`, each parameter's fields of fixed size (bindParamFields). A Bind message bindLength measures is never
 * longer than the frame and its texts.
 */
export const bindFrame: BindFrame = {
	statement: bindFixedBytes + statementNameBytes,
	parameter: bindParamFixedBytes
}

/**
 * The bytes of the name `statement` runs under, as its Parse and Bind carry it: a served statement's, ASCII, and none
 * for PostgreSQL's unnamed statement.
 */
const nameBytes = (statement: FramedStatement): number =>
	statement._tag === "prepared" ? statement.text.name.length : 0

/** A statement's parameters in its Bind: a COPY binds none. */
const paramsOf = (statement: FramedStatement): ReadonlyArray<Param> =>
	statement._tag === "copy" ? [] : statement.params

/**
 * The length the Bind message of one execution of `statement` declares, its Int32 length word included and its type
 * byte not, as pg 8.23 writes it (pg-protocol 1.16 serializer.ts `bind`): its fields of fixed size (bindFields), the
 * name of the statement it binds (nameBytes), and each parameter's fields of fixed size (bindParamFields) and bytes: a
 * text's UTF-8 bytes, a binary value's own.
 */
export const bindLength = (statement: FramedStatement): number => {
	let length = bindFixedBytes + nameBytes(statement)
	for (const param of paramsOf(statement)) {
		length += bindParamFixedBytes + paramBytes(param)
	}
	return length
}

/** A parameter's bytes in a Bind message: a text's UTF-8 bytes, a binary value's own. */
const paramBytes = (param: Param): number =>
	typeof param === "string" ? utf8Length(param) : param.byteLength

/**
 * A served statement as its flight's bytes read it, nothing of its values but their lengths: its name, the length of
 * its Parse (parseLength), and each parameter's bytes in its Bind (`params`).
 */
export interface StatementSize {
	readonly name: StatementName
	readonly parse: number
	readonly params: ReadonlyArray<number>
}

/** The length of the Parse of a served statement of `text` (parseLength), whatever its parameters. */
export const statementParse = (text: Prepared<WriteText>): number =>
	parseLength(preparedStatement(text, []))

/** The length of a sized statement's Bind message, as bindLength counts a statement's. */
export const sizedBind = (size: StatementSize): number => {
	let length = bindFixedBytes + size.name.length
	for (const bytes of size.params) {
		length += bindParamFixedBytes + bytes
	}
	return length
}

/**
 * The bytes a flight writes for its sized statements, as accountFlight counts a pipeline's: each statement's Bind,
 * Describe, Execute and Sync, and the Parse of the first under each name; its controls and prologue not.
 */
export const sizedStatementsBytes = (sizes: ReadonlyArray<StatementSize>): number => {
	let bytes = 0
	const named = new Set<StatementName>()
	for (const size of sizes) {
		bytes += executedBytes(sizedBind(size))
		if (!named.has(size.name)) {
			named.add(size.name)
			bytes += parsedBytes(size.parse)
		}
	}
	return bytes
}

/**
 * The bytes of the fields of fixed size of a flight's other messages, as pg 8.23 writes them (pg-protocol 1.16
 * serializer.ts): every message's type byte and Int32 length word; the NUL ending a name or a text; a Parse's Int16
 * count of parameter types, none; the kind byte of a Describe and of a Close; and an Execute's Int32 row limit.
 *
 * @formatConstant a frontend message's type byte, Int32 length word, NUL, Int16 type count, kind byte and Int32 row limit
 */
const messageFields = { type: 1, length: 4, end: 1, typeCount: 2, kind: 1, rowLimit: 4 } as const

/** Every message's type byte and length word. */
const messageHead = messageFields.type + messageFields.length

/** A message holding one NUL-ended text, `text`: a simple Query of it. */
const textMessageBytes = (text: string): number =>
	messageHead + utf8Length(text) + messageFields.end

/**
 * A transaction control's text and `bytes`, its simple Query message's (textMessageBytes), measured once, where its
 * session's control texts are taken (controlTexts). Its one door is `of`, which measures the text it holds: no object
 * literal, and no spread of one with another text, is a ControlQuery, so no length belongs to a text it was not
 * measured from.
 */
export class ControlQuery {
	/** The brand no object but one `of` made holds, its type's alone. */
	declare private readonly measured: never
	readonly text: EmittedText
	readonly bytes: number

	private constructor(text: EmittedText, bytes: number) {
		this.text = text
		this.bytes = bytes
	}

	/** The control query of `text`, its Query message measured. */
	static of(text: EmittedText): ControlQuery {
		const made = new ControlQuery(text, textMessageBytes(text))
		Object.freeze(made)
		return made
	}
}

/** The control texts of `session`, each control's Query message measured once (ControlQuery). */
export const controlTexts = (session: ServedSession): ControlTexts =>
	Object.freeze({
		ownerStartup: session.ownerStartup,
		begin: Object.freeze({
			read: ControlQuery.of(session.begin.read),
			write: ControlQuery.of(session.begin.write),
			snapshot: ControlQuery.of(session.begin.snapshot)
		}),
		commit: ControlQuery.of(session.commit),
		rollback: ControlQuery.of(session.rollback),
		reapWindow: session.reapWindow
	})

/** What pg writes after every Bind: the unnamed portal's Describe, its Execute of every row, and a Sync. */
const portalBytes =
	messageHead +
	messageFields.kind +
	messageFields.end +
	(messageHead + messageFields.end + messageFields.rowLimit) +
	messageHead

/** The text a statement's Parse carries: a served statement's, a one-shot's own, a COPY's its stage's. */
export const parsedText = (statement: FramedStatement): string => {
	switch (statement._tag) {
		case "prepared":
			return statement.text.sql
		case "oneShot":
			return statement.sql
		case "copy":
			return statement.step.stage.copy
	}
}

/**
 * The UTF-8 bytes of the text a statement's Parse carries: a served statement's, counted once where its text was named
 * (core/prepared.ts Prepared `sqlBytes`), so no call reads it; a one-shot's own, a text of its call; a COPY's its
 * stage's.
 */
const parsedTextBytes = (statement: FramedStatement): number => {
	switch (statement._tag) {
		case "prepared":
			return statement.text.sqlBytes
		case "oneShot":
			return utf8Length(statement.sql)
		case "copy":
			return utf8Length(statement.step.stage.copy)
	}
}

/**
 * The length the Parse of `statement`, with no parameter types, declares: its length word, the name it runs under
 * (nameBytes) and its text (parsedTextBytes) each ended by a NUL, and its count of parameter types, its type byte not.
 */
const parseLength = (statement: FramedStatement): number =>
	messageFields.length +
	nameBytes(statement) +
	messageFields.end +
	parsedTextBytes(statement) +
	messageFields.end +
	messageFields.typeCount

/** A statement's Bind of `bind` bytes, as its length word counts it, then its Describe, Execute and Sync. */
const executedBytes = (bind: number): number => messageFields.type + bind + portalBytes

/** A statement's Parse of `parse` bytes, as its length word counts it, with its type byte. */
const parsedBytes = (parse: number): number => messageFields.type + parse

/**
 * What pg writes after a COPY's Bind (wire/session.ts copyQueryClass): its Execute of every row, then, after its data,
 * which no write of the flight's holds, its CopyDone and Sync; no Describe.
 */
const copyTailBytes =
	messageHead + messageFields.end + messageFields.rowLimit + messageHead + messageHead

/**
 * A statement's Bind, then its Describe, Execute and Sync; a COPY's Bind, Execute, CopyDone and Sync, its data streamed
 * in writes of its own (CopyStatement).
 */
const executionBytes = (statement: FramedStatement): number =>
	statement._tag === "copy"
		? messageFields.type + bindLength(statement) + copyTailBytes
		: executedBytes(bindLength(statement))

/**
 * The bytes of a flight as pg writes it in its one corked write (session.ts send), or its refusal: every query of
 * `pipeline`, a control's simple Query, or a statement's Parse, then its Bind, Describe, Execute and Sync. A Parse longer than `messageLimit`, the longest message the session's server reads, as its length word counts
 * it, is refused as StatementTooLarge: PostgreSQL ends the connection at it instead of answering, so the bound is
 * on the message, its statement's text with its name and fields, never on the text alone. A served statement's Parse
 * is counted at the first statement of the flight under its name, where pg sends it on a new connection: the count is
 * the flight's bytes on a new connection, the most it writes on any, since a connection that parsed the name already
 * sends none, so whether a flight is refused never depends on the connection it was given.
 */
const accountFlight = (
	pipeline: ReadonlyArray<WireQuery>,
	messageLimit: number,
	controls: ControlTexts
): Result.Result<number, InputTooLarge | StatementTooLarge> => {
	let bytes = 0
	const named = new Set<StatementName>()
	for (const query of pipeline) {
		if (query._tag === "control") {
			bytes += ofControl(controls, query.control).bytes
			continue
		}
		bytes += executionBytes(query)
		if (query._tag === "prepared") {
			if (named.has(query.text.name)) {
				continue
			}
			named.add(query.text.name)
		}
		const parse = parseLength(query)
		if (parse > messageLimit) {
			return Result.fail(new StatementTooLarge({ bytes: parse, limit: messageLimit }))
		}
		bytes += parsedBytes(parse)
	}
	return Result.succeed(bytes)
}

/**
 * The bytes of `pipeline` as one flight writes it (accountFlight), or its refusal: a Parse past the longest message
 * `limits` names, or a flight past the most one write carries, InputTooLarge (`flight`), so no flight is ever cut short
 * by its own length. What `send` checks of every flight, and what a Db call's fit checks of its flight before any
 * session is leased (`framedFit`).
 */
const flightBytes = (
	pipeline: ReadonlyArray<WireQuery>,
	limits: WireLimits,
	controls: ControlTexts
): Result.Result<number, InputTooLarge | StatementTooLarge> =>
	Result.flatMap(accountFlight(pipeline, limits.messageMaxBytes, controls), (bytes) =>
		bytes > limits.flightMaxBytes
			? Result.fail(
					new InputTooLarge({ bound: { kind: "flight", bytes, limit: limits.flightMaxBytes } })
				)
			: Result.succeed(bytes)
	)

/**
 * Whether a statement of `pipeline` binds binary bytes whose buffer was detached (transferred) since they were encoded:
 * the one value of grizzle's Param (a text, or bytes it encoded) that pg cannot copy into a Bind (utils.js
 * prepareValue, Buffer.from of a detached ArrayBuffer), which it would answer by skipping the query and writing the rest.
 */
const detachedParam = (pipeline: ReadonlyArray<WireQuery>): boolean =>
	pipeline.some(
		(query) =>
			(query._tag === "prepared" || query._tag === "oneShot") &&
			query.params.some((param) => typeof param !== "string" && param.buffer.detached)
	)

/** The two bounds of what one flight writes: the longest message its server reads and the most one write carries. */
export type WireLimits = Pick<Session, "messageMaxBytes" | "flightMaxBytes">

/**
 * The secret a Db call's flight is sized with before a session is leased (`framedFit`): the nil UUID. A session's
 * secret is the UUID its seal returns (physical/ddl/session.ts), whose text, uuid_out's, is 36 characters for every
 * UUID, so the prologue it enters, and the flight, are as long with any session's secret as with this.
 *
 * @formatConstant uuid_out's text: 32 hexadecimal digits in groups of 8, 4, 4, 4 and 12, hyphenated
 */
const sizingSecret = sessionSecret("00000000-0000-0000-0000-000000000000")

/**
 * How a Db call's flight fits its wire's bounds, found before any session is leased: `bytes`, the flight's, every
 * message pg writes for it on a new connection (accountFlight), its frame's included; `largestBind`, the longest Bind
 * message of its statements (bindLength).
 */
export interface FlightFit {
	readonly bytes: number
	readonly largestBind: number
}

/**
 * The fit of `statements` sent framed in `frame` (runFramed) under `limits`, or the refusal runFramed would meet: a
 * statement whose Bind passes the longest message (bindOverrun), a Parse past it (StatementTooLarge), or a flight
 * past the most one write carries. The same checks, over the same pipeline (planOf: the flight that carries the
 * statements, a write's without its COMMIT, which follows alone), as the call's runFramed and send make on its leased
 * session, sized with any session's secret's length (`sizingSecret`), so a call that fits here is
 * refused by neither.
 */
export const framedFit = (
	frame: Frame,
	statements: ReadonlyArray<FramedStatement>,
	limits: WireLimits,
	controls: ControlTexts
): Result.Result<FlightFit, InputTooLarge | StatementTooLarge> => {
	const overrun = bindOverrun(statements, limits.messageMaxBytes)
	if (overrun !== undefined) {
		return Result.fail(overrun)
	}
	/** The flight that carries the statements and the transaction's end (runEntered). */
	const plan = planOf([], asDb(sizingSecret, frame), statements, frame, "whole")
	return Result.map(flightBytes(plan.pipeline, limits, controls), (bytes) => ({
		bytes,
		largestBind: statements.reduce((most, one) => Math.max(most, bindLength(one)), 0)
	}))
}

/**
 * The prepared names of the statements a Db transaction in `frame` sends around a call's own, in the order it sends
 * them, read off the flight runEntered sends (planOf over none of the call's statements, as framedFit plans it):
 * `prologue`, the prologue's (the fence, the entry and a loader's counts), and `trail`, what follows the call's
 * statements before the end (the frame's Immediate, and the xid read of a committing transaction). A call's flight is
 * the prologue, its own statements, which its compiler states (engine runtime/write/flight.ts ServedWrite `sends`),
 * then the trail, so a reader that strips these as the flight's exact prefix and suffix never counts a frame step as
 * the call's, nor a call's statement as the frame's.
 */
export interface FrameNames {
	readonly prologue: ReadonlyArray<string>
	readonly trail: ReadonlyArray<string>
}

/** The frame names of `frame` (FrameNames). */
export const frameNames = (frame: Frame): FrameNames => {
	const plan = planOf([], asDb(sizingSecret, frame), [], frame, "whole")
	if (plan.steps.length !== plan.pipeline.length) {
		return defect("a flight of no statement alone holds a step per query")
	}
	const prologue: Array<string> = []
	const trail: Array<string> = []
	for (const [at, step] of plan.steps.entries()) {
		const query = plan.pipeline[at] ?? defect("a step's query")
		switch (step.kind) {
			case "begin":
			case "end":
				break
			case "statement":
				return defect("a frame planned over none of a call's statements holds one")
			case "prologue":
				prologue.push(preparedName(query))
				break
			case "immediate":
			case "xid":
				trail.push(preparedName(query))
				break
		}
	}
	return { prologue, trail }
}

/** The name of a frame step's query, each a named prepared statement (Prologue, Immediate, xidStatement). */
const preparedName = (query: WireQuery): string =>
	query._tag === "prepared" ? query.text.name : defect(`a frame step sent as ${query._tag}`)

/**
 * The first of `statements` whose Bind message would be longer than `limit`, the longest message the session's server
 * reads (Session.messageMaxBytes), as the InputTooLarge of its position and length, or none.
 * PostgreSQL answers a longer message by ending the connection without an ErrorResponse ("invalid message length",
 * pqcomm.c pq_getmessage), which a flight carrying COMMIT would report as CommitLost though nothing ran; so it is
 * refused here, before anything is sent. The prologue's statements and the controls carry no parameter of the caller's.
 */
export const bindOverrun = (
	statements: ReadonlyArray<FramedStatement>,
	limit: number
): InputTooLarge | undefined => {
	let statement = 0
	for (const one of statements) {
		const bytes = bindLength(one)
		statement += 1
		if (bytes > limit) {
			return new InputTooLarge({
				bound: { kind: "message", statement: statement - 1, bytes, limit }
			})
		}
	}
	return undefined
}

/**
 * Sends a Db call's statements in `frame`, one flight with the frame's end, a write's COMMIT among them (runEntered),
 * and returns each statement's outcome, in order. Every call
 * sends its frame, a call of no statement included (an apply whose every member is empty): BEGIN, the prologue's
 * fence and snapshot check, and the frame's end, so a Db the database no longer holds the snapshot of fails with
 * StaleSnapshot whatever the call carries, and its outcome is released only once the end answered. A read sends one
 * statement (FramedStatements) and still runs framed: the prologue and its statement share one transaction, outside
 * which the prologue's settings would not hold. A statement whose Bind message PostgreSQL would not read fails the call with InputTooLarge
 * before anything is sent (bindOverrun).
 */
export const runFramed = <F extends Frame>(
	session: SealedSession,
	deadline: Deadline,
	frame: F,
	statements: FramedStatements<F>
): Effect.Effect<ReadonlyArray<BatchOutcome>, FlightFailure> =>
	Effect.suspend((): Effect.Effect<ReadonlyArray<BatchOutcome>, FlightFailure> => {
		const overrun = bindOverrun(statements, session.messageMaxBytes)
		return overrun === undefined
			? byDeadline(
					deadline,
					session.transactionTimeout,
					(expiry) =>
						Effect.mapError(
							runEntered(
								session,
								asDb(session.secret, frame),
								statements,
								frame,
								expiry,
								session.settle
							).pipe(
								Effect.catchTag("FenceUnplaced", (unplaced) =>
									transitionOf(session, frame, unplaced, expiry)
								)
							),
							(failure) => (expiry.hasPassed() ? timedOutFlight(failure) : failure)
						),
					() => new FlightTimedOut()
				)
			: Effect.fail(overrun)
	})

/**
 * The answer of the statement a sender sent `index`th. The one site of the fact that a flight or a step apart answers
 * every statement it sends, one answer each, in order (runApart, runTransaction, a Flight's `read`): a sender reads an
 * answer by a position it counted while sending, a runtime index no TypeScript type ties to the answers' length, so a
 * miss is a defect.
 */
export const sentAnswer = <A>(answers: ReadonlyArray<A>, index: number): A => {
	const answer = answers[index]
	if (answer === undefined) {
		defect(`the answer of sent statement ${index} of ${answers.length}`)
	}
	return answer
}

/**
 * One call's flight as its sender sees it: its statements, and what their outcomes, one per statement in order, read
 * as.
 */
export interface Flight<A, E> {
	readonly statements: ReadonlyArray<FramedStatement>
	readonly read: (outcomes: ReadonlyArray<BatchOutcome>) => Effect.Effect<A, E>
}

/** A flight of one statement, a program's (reader/run.ts programFlight): what a read frame sends (FramedStatements). */
export interface StatementFlight<A, E> extends Flight<A, E> {
	readonly statements: readonly [BatchStatement]
}

/**
 * The flights of `parts` as one: their statements in part order, each part reading its own statements' outcomes. A
 * part's UnreadableAnswer names a statement by its index among the part's own, so it is moved to the index of that
 * statement among the joined flight's.
 */
export const joinFlights = <A>(
	parts: ReadonlyArray<Flight<A, UnreadableAnswer>>
): Flight<ReadonlyArray<A>, UnreadableAnswer> => {
	const statements: Array<FramedStatement> = []
	const ranges: Array<{ readonly part: Flight<A, UnreadableAnswer>; readonly from: number }> = []
	for (const part of parts) {
		ranges.push({ part, from: statements.length })
		for (const statement of part.statements) {
			statements.push(statement)
		}
	}
	return {
		statements,
		read: (outcomes) =>
			Effect.forEach(ranges, ({ part, from }) =>
				Effect.mapError(
					part.read(outcomes.slice(from, from + part.statements.length)),
					(unreadable) =>
						new UnreadableAnswer({
							index: from + unreadable.index,
							what: unreadable.what,
							fate: unreadable.fate
						})
				)
			)
	}
}
