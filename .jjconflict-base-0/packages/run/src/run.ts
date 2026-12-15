/**
 * The interpreter: runs each program case by its protocol (docs/generated-module.md section 5) over a Session, and
 * classifies every outcome into the case's error union. Its only SQL is the transaction-control words the protocols
 * name; every other statement is the generated module's.
 */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import {
	Array as Arr,
	Cause,
	Clock,
	Data,
	Deferred,
	Duration,
	Effect,
	Exit,
	Option,
	String as Str
} from "effect"
=======
import { Array as Arr, Cause, Data, Deferred, Duration, Effect, Exit, Option } from "effect"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import { Array as Arr, Cause, Data, Deferred, Duration, Effect, Exit, Option } from "effect"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { Array as Arr, Cause, Data, Deferred, Duration, Effect, Exit, Option } from "effect"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { Array as Arr, Cause, Data, Deferred, Duration, Effect, Exit, Option } from "effect"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { Deadline, remaining } from "#run/deadline.ts"
import {
	CommitUnknown,
	DomainRefused,
	InputRefused,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	type ReadError,
	type RefusedFor,
	refused,
	Stale,
	Unavailable,
	type ViolatingRows,
	type WriteError
} from "#run/errors.ts"
import { type Answer, type Failure, failureOf, type StatementFailed } from "#run/pg.ts"
import type {
	Edge,
	Encoded,
	Load,
	Page,
	BidirectionalFrom,
	PageCall,
	PageForm,
	PageFormTag,
	PageRequest,
	PlanVerdict,
	PageOf,
	Param,
	Principal,
	Read,
	Refusal,
	Role,
	Statement,
	StaleReason,
	Prepared,
	Write
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	NotPermitted,
	OverShare,
	type ReadError,
	type RefusalKeys,
	type RefusedFor,
	type RefusedMap,
	refused,
	EngineFault,
	Stale,
	Unavailable,
	type WriteError
} from "#run/errors.ts"
import * as kit from "#run/kit.ts"
import { admit, admitDocuments } from "#run/locks.ts"
import {
	type Answer,
	type Connection,
	type Failure,
	failureOf,
	type StatementFailed
} from "#run/pg.ts"
import {
	type Cells,
	type Child,
	type Edge,
	type Encoded,
	type Gate,
	ungated,
	type Level,
	type Levels,
	type Load,
	type Nest,
	type NonEmpty,
	type Page,
	type BidirectionalFrom,
	type PageCall,
	type PageForm,
	type PageFormTag,
	type PageRequest,
	type PlanVerdict,
	type PageOf,
	type Param,
	type Principal,
	type Read,
	type Snapshot,
	type RefusalMap,
	type RefusalOf,
	type RoleRead,
	type Statement,
	type UtilityStatement,
	type StaleReason,
	type PatternInput,
	type Prepared,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	type Write
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	type Write,
	type ExpectedArm
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	type Write,
	type ExpectedArm
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	type Write,
	type ExpectedArm
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
} from "#run/program.ts"
import {
	CopyDb,
	handshakeFacts,
	type Lease,
	QueryDb,
	type ServerFacts,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	type Session
} from "#run/session.ts"
import * as wire from "#run/wire.ts"

/** The principal a call runs as: the role's database role and its claims' JSON. */
export const principal = <Name extends string, C>(
	role: Role<Name, C>,
	claims: C
): Principal<Name> => ({
	role: role.name,
	dbRole: role.dbRole,
	claims: role.json(claims)
})

/** How a call's messages ended: every answer, the first failure, or nothing by the deadline and its grace. */
type Ran =
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	type Session,
	type Transport
} from "#run/session.ts"
import { type SqlState, SqlStateCode, sqlStateOf, sqlStateText } from "#run/sqlstate.ts"
import * as wire from "#run/wire.ts"

/** How a call's messages ended: every answer, the first failure, or nothing by the deadline and its grace. */
export type Ran =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	| { readonly tag: "Answered"; readonly answers: ReadonlyArray<Answer> }
	| { readonly tag: "Failed"; readonly failure: Failure; readonly at: number }
	| { readonly tag: "Silent" }

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
/** A statement that did not answer: failed inside its lease, so the client is destroyed before its failure is read. */
export class NotAnswered extends Data.TaggedError("NotAnswered")<{ readonly ran: Ran }> {}

>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
/** A statement that did not answer: failed inside its lease, so the client is destroyed before its failure is read. */
export class NotAnswered extends Data.TaggedError("NotAnswered")<{ readonly ran: Ran }> {}

>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
/** A statement that did not answer: failed inside its lease, so the client is destroyed before its failure is read. */
export class NotAnswered extends Data.TaggedError("NotAnswered")<{ readonly ran: Ran }> {}

>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
/** A statement that did not answer: failed inside its lease, so the client is destroyed before its failure is read. */
export class NotAnswered extends Data.TaggedError("NotAnswered")<{ readonly ran: Ran }> {}

>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** One message's settlement, as `Promise.allSettled` reports it. */
const settledOf = (message: Promise<Answer>): Promise<PromiseSettledResult<Answer>> =>
	message.then(
		(value): PromiseSettledResult<Answer> => ({ status: "fulfilled", value }),
		(reason: unknown): PromiseSettledResult<Answer> => ({ status: "rejected", reason })
	)

/** The first failure of settled messages that is not 25P02 (in failed transaction), else the first. */
const firstFailure = (settled: ReadonlyArray<PromiseSettledResult<Answer>>): Ran => {
	const failures = Arr.flatMap(settled, (s, at) =>
		s.status === "rejected" ? [{ failure: failureOf(s.reason), at }] : []
	)
	const first = Arr.findFirst(
		failures,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		(f) => f.failure.tag === "Lost" || f.failure.code !== "25P02"
=======
		(f) => f.failure.tag !== "Server" || f.failure.code.tag !== SqlStateCode.InFailedSqlTransaction
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		(f) => f.failure.tag !== "Server" || f.failure.code.tag !== SqlStateCode.InFailedSqlTransaction
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		(f) => f.failure.tag !== "Server" || f.failure.code.tag !== SqlStateCode.InFailedSqlTransaction
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		(f) => f.failure.tag !== "Server" || f.failure.code.tag !== SqlStateCode.InFailedSqlTransaction
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	).pipe(Option.orElse(() => Arr.head(failures)))
	return Option.match(first, {
		onNone: (): Ran => ({
			tag: "Answered",
			answers: Arr.flatMap(settled, (s) => (s.status === "fulfilled" ? [s.value] : []))
		}),
		onSome: ({ failure, at }): Ran => ({ tag: "Failed", failure, at })
	})
}

/** Waits for every message until the deadline plus `grace`. */
const waitAll = (
	messages: ReadonlyArray<Promise<Answer>>,
	grace: Duration.Duration
): Effect.Effect<Ran, never, Deadline> =>
	Effect.flatMap(remaining, (left) =>
		Effect.forEach(messages, (m) => Effect.promise(() => settledOf(m)), {
			concurrency: "unbounded"
		}).pipe(
			Effect.map(firstFailure),
			Effect.timeoutOption(Duration.sum(left, grace)),
			Effect.map(Option.getOrElse((): Ran => ({ tag: "Silent" })))
		)
	)

const unavailable = (phase: Unavailable["phase"], detail: string): Unavailable =>
	new Unavailable({ retry: "safe", phase, detail })

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
const encoded = <A>(e: Encoded<A>): Effect.Effect<A, InputRefused> =>
	e.tag === "Encoded" ? Effect.succeed(e.value) : Effect.fail(new InputRefused({ fault: e.fault }))

/** Runs `use` on a leased connection, returned clean only when `use` succeeded, destroyed otherwise. */
const leased = <A, E, R>(
	session: Session,
	use: (lease: Lease) => Effect.Effect<A, E, R>
): Effect.Effect<A, E | Unavailable, R | Deadline> =>
	Effect.acquireUseRelease(acquiredWithin(session), use, (lease, exit) =>
		lease.release(Exit.isSuccess(exit) ? "clean" : "destroy")
	)

/**
 * A lease, waited for no longer than the deadline: a pool whose every client is leased answers Unavailable at the
 * deadline, never a wait without end.
 */
const acquiredWithin = (session: Session): Effect.Effect<Lease, Unavailable, Deadline> =>
	Effect.flatMap(remaining, (left) =>
		session.transport.acquire.pipe(
			Effect.timeoutOption(left),
			Effect.flatMap(
				Option.match({
					onNone: () =>
						Effect.fail(unavailable("deadline", "no connection was free by the deadline")),
					onSome: Effect.succeed
				})
			)
		)
	)

/** check_violation: a CHECK (a domain's among them) refused a value. */
const checkViolation = "23514"

/** SQLSTATEs that mean the catalog changed under the client (docs/generated-module.md section 5.5). */
const driftCodes: ReadonlySet<string> = new Set([
	"0A000",
	"26000",
	"42P05",
	"42883",
	"42P01",
	"42703",
	"XX000"
])

/** SQLSTATEs of a deadline the server enforced: statement_timeout or lock_timeout (57014, 55P03), transaction_timeout (25P04). */
const timeoutCodes: ReadonlySet<string> = new Set(["57014", "55P03", "25P04"])

const staleReasonOf = (text: string): Option.Option<StaleReason> =>
	text === "Behind" || text === "Migrating" || text === "Migrated" || text === "Incompatible"
		? Option.some(text)
		: Option.none()

/** The fence's diagnosis on a fresh connection, as the login: fails with why the installation does not serve the binding. */
const diagnose = (session: Session): Effect.Effect<never, Stale | Unavailable, Deadline> => {
	const d = session.login.fence.diagnose
	return leased(session, (lease) =>
		Effect.flatMap(
			waitAll(
				[lease.connection.statement(d.name, d.text, [session.login.contractId])],
				Duration.zero
			),
			(ran): Effect.Effect<never, Stale | Unavailable> => {
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export const encoded = <A>(e: Encoded<A>): Effect.Effect<A, InputRefused> =>
	e.tag === "Encoded" ? Effect.succeed(e.value) : Effect.fail(new InputRefused({ fault: e.fault }))

/** Runs `use` on a leased connection, returned clean only when `use` succeeded, destroyed otherwise. */
export const leased = <A, E, R>(
	session: { readonly transport: Transport },
	use: (lease: Lease) => Effect.Effect<A, E, R>
): Effect.Effect<A, E | Unavailable, R | Deadline> =>
	Effect.acquireUseRelease(
		waitWithin(session.transport.acquire, "no connection was free by the deadline"),
		use,
		(lease, exit) => lease.release(Exit.isSuccess(exit) ? "clean" : "destroy")
	)

/** Each caller keeps its own deadline, including while another call opens the session. */
const waitWithin = <A, E>(
	wait: Effect.Effect<A, E>,
	detail: string
): Effect.Effect<A, E | Unavailable, Deadline> =>
	Effect.flatMap(remaining, (duration) =>
		Effect.timeoutOrElse(wait, {
			duration,
			orElse: () => Effect.fail(unavailable("deadline", detail))
		})
	)

/**
 * What a SQLSTATE means to a call: the fence's code (the binding's check, with its constraint), a catalog changed under
 * the client (docs/generated-module.md section 5.5), an integrity violation no refusal of the call claims (an update
 * or delete by key's unheld key, P0002, and doubled key, 21000, among them), a deadline
 * the server enforced (statement_timeout or lock_timeout, transaction_timeout), a deadlock, a write's gate its caller does
 * not meet (GZ004, raised before any statement), a lock statement past its transaction's share of the lock table (GZ005,
 * raised before its first lock), a caller's pattern that is no regular expression (2201B: its input, nothing ran), or the
 * server's own error.
 * A deadlock (40P01) is no outcome a call can meet: every write function takes its locks in one canonical order the
 * compiler proved deadlock free (Analysis.Robust's DeadlockFree), reads take none a write's wait could cycle through,
 * and only grizzle's programs write. One met is that proof broken, a defect, never a refusal or a retry.
 */
export type CallClass =
	| "Fence"
	| "Drift"
	| "Gate"
	| "LockShare"
	| "Integrity"
	| "Timeout"
	| "Deadlock"
	| "Pattern"
	| "Server"

export const callClassOf = (code: SqlState): CallClass => {
	switch (code.tag) {
		case SqlStateCode.FenceRefused:
			return "Fence"
		case SqlStateCode.GateRefused:
			return "Gate"
		case SqlStateCode.LockShareExceeded:
			return "LockShare"
		case SqlStateCode.FeatureNotSupported:
		case SqlStateCode.InvalidSqlStatementName:
		case SqlStateCode.DuplicatePreparedStatement:
		case SqlStateCode.UndefinedFunction:
		case SqlStateCode.UndefinedTable:
		case SqlStateCode.UndefinedColumn:
		case SqlStateCode.InternalError:
			return "Drift"
		case SqlStateCode.NoDataFound:
		case SqlStateCode.CardinalityViolation:
		case SqlStateCode.IntegrityConstraintViolation:
		case SqlStateCode.RestrictViolation:
		case SqlStateCode.NotNullViolation:
		case SqlStateCode.ForeignKeyViolation:
		case SqlStateCode.UniqueViolation:
		case SqlStateCode.CheckViolation:
		case SqlStateCode.ExclusionViolation:
			return "Integrity"
		case SqlStateCode.InvalidRegularExpression:
			return "Pattern"
		case SqlStateCode.DeadlockDetected:
			return "Deadlock"
		case SqlStateCode.QueryCanceled:
		case SqlStateCode.LockNotAvailable:
		case SqlStateCode.TransactionTimeout:
			return "Timeout"
		case SqlStateCode.ProtocolViolation:
		case SqlStateCode.InvalidParameterValue:
		case SqlStateCode.ReadCommittedRequired:
		case SqlStateCode.TransitionRefused:
		case SqlStateCode.LargeObjectStored:
		case SqlStateCode.InFailedSqlTransaction:
		case SqlStateCode.InvalidAuthorizationSpecification:
		case SqlStateCode.InvalidPassword:
		case SqlStateCode.InvalidSchemaName:
		case SqlStateCode.TooManyConnections:
		case "Other":
			return "Server"
	}
}

/** What a session the server ended or lost says of itself: its SQLSTATE where the server named one, and its message. */
export const sessionGone = (
	failure:
		| { readonly tag: "Ended"; readonly code: SqlState; readonly message: string }
		| { readonly tag: "Lost"; readonly message: string }
): string =>
	failure.tag === "Ended"
		? `the server ended the session (${sqlStateText(failure.code)}): ${failure.message}`
		: failure.message

/**
 * Why a failure asks the fence's diagnosis, or none: the binding's own check refused it (the fence's SQLSTATE and
 * constraint, `Fenced`), or a statement met a catalog it was not prepared against (an undefined table, function or
 * column, a plan whose result changed, a statement or prepared name gone: `Drifted`, its SQLSTATE and message), which
 * only the diagnosis can tell apart from the engine's own bug. Every other failure is classified without it.
 */
const suspicionOf = (session: Session, failure: Failure): Option.Option<Suspicion> => {
	if (failure.tag !== "Server") {
		return Option.none()
	}
	const { fence } = session.login
	switch (callClassOf(failure.code)) {
		case "Fence":
			return failure.code.tag === fence.sqlstate &&
				failure.target.tag === "Constraint" &&
				failure.target.constraint === fence.constraint
				? Option.some({ tag: "Fenced" })
				: Option.none()
		case "Drift":
			return Option.some({
				tag: "Drifted",
				sqlstate: sqlStateText(failure.code),
				message: failure.message
			})
		case "Gate":
		case "LockShare":
		case "Integrity":
		case "Timeout":
		case "Deadlock":
		case "Pattern":
		case "Server":
			return Option.none()
	}
}

const staleReasonOf = (text: string): Option.Option<StaleReason> =>
	text === "Behind" || text === "Migrating" || text === "Migrated" || text === "NotInstalled"
		? Option.some(text)
		: Option.none()

/**
 * Why a call asks the fence's diagnosis: its binding's check refused it (`Fenced`), a statement met a catalog it was
 * not prepared against (`Drifted`, its SQLSTATE and the server's message), or an integrity violation no refusal of the
 * call claims (`Unclaimed`, its SQLSTATE and message).
 */
type Suspicion =
	| { readonly tag: "Fenced" }
	| { readonly tag: "Drifted"; readonly sqlstate: string; readonly message: string }
	| { readonly tag: "Unclaimed"; readonly violation: string }

/**
 * An integrity violation no refusal of the call claims, on an installation that accepts the binding while ready: the
 * compiler emits a refusal for every constraint a write can break and a read breaks none, so one met is the compiler's
 * broken contract, a defect, never Stale (which a caller may answer by closing its writes) and never a retry.
 */
class UnclaimedViolation extends Data.TaggedError("UnclaimedViolation")<{
	readonly violation: string
}> {}

/**
 * What the diagnosis's reason means for the call that asked it. `Behind` is the diagnosis's answer for a binding the
 * installation accepts while ready: Stale for the binding's own check refusing it (a migration crossed it as it ran),
 * and for a drifted statement or an unclaimed violation nothing the binding's staleness explains: the installation
 * serves this very contract, so the failure is the engine's own, a typed EngineFault naming its SQLSTATE (a drift code)
 * or the defect UnclaimedViolation. Every other reason is the binding's, whatever asked: only the fence's confirmation
 * that the binding is not served makes a failure Stale.
 */
const verdictOf = (
	suspicion: Suspicion,
	reason: StaleReason
): Effect.Effect<never, Stale | EngineFault> => {
	switch (reason) {
		case "Behind":
			switch (suspicion.tag) {
				case "Fenced":
					return Effect.fail(new Stale({ reason }))
				case "Drifted":
					return Effect.fail(
						new EngineFault({ sqlstate: suspicion.sqlstate, message: suspicion.message })
					)
				case "Unclaimed":
					return Effect.die(new UnclaimedViolation({ violation: suspicion.violation }))
			}
		case "Migrating":
		case "Migrated":
		case "NotInstalled":
			return Effect.fail(new Stale({ reason }))
	}
}

/**
 * The fence's diagnosis on a fresh connection, as the login: fails with why the installation does not serve the binding,
 * read by what asked it (verdictOf).
 */
const diagnose = (
	session: Session,
	suspicion: Suspicion
): Effect.Effect<never, Stale | EngineFault | Unavailable, Deadline> => {
	const d = session.login.fence.diagnose
	return leased(session, (lease) =>
		Effect.flatMap(
			waitAll([lease.connection.statement(d.name, d.text, [memberOf(session)])], Duration.zero),
			(ran): Effect.Effect<never, Stale | EngineFault | Unavailable> => {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				switch (ran.tag) {
					case "Answered": {
						const cell = ran.answers[0]?.rows[0]?.[0]
						return Option.match(
							cell === undefined ? Option.none() : staleReasonOf(wire.text(cell)),
							{
								onNone: () =>
									Effect.die(wire.unreadable("the fence's diagnosis answers one stale reason")),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
								onSome: (reason) => Effect.fail(new Stale({ reason }))
=======
								onSome: (reason) => verdictOf(suspicion, reason)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
								onSome: (reason) => verdictOf(suspicion, reason)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
								onSome: (reason) => verdictOf(suspicion, reason)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
								onSome: (reason) => verdictOf(suspicion, reason)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
							}
						)
					}
					case "Failed":
						return ran.failure.tag === "Server" &&
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
							(ran.failure.code === "3F000" || ran.failure.code === "42P01")
							? Effect.fail(new Stale({ reason: "Behind" }))
=======
							(ran.failure.code.tag === SqlStateCode.InvalidSchemaName ||
								ran.failure.code.tag === SqlStateCode.UndefinedTable)
							? Effect.fail(new Stale({ reason: "NotInstalled" }))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
							(ran.failure.code.tag === SqlStateCode.InvalidSchemaName ||
								ran.failure.code.tag === SqlStateCode.UndefinedTable)
							? Effect.fail(new Stale({ reason: "NotInstalled" }))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
							(ran.failure.code.tag === SqlStateCode.InvalidSchemaName ||
								ran.failure.code.tag === SqlStateCode.UndefinedTable)
							? Effect.fail(new Stale({ reason: "NotInstalled" }))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
							(ran.failure.code.tag === SqlStateCode.InvalidSchemaName ||
								ran.failure.code.tag === SqlStateCode.UndefinedTable)
							? Effect.fail(new Stale({ reason: "NotInstalled" }))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
							: Effect.fail(
									unavailable(
										ran.failure.tag === "Server" ? "server" : "connection",
										ran.failure.message
									)
								)
					case "Silent":
						return Effect.fail(
							unavailable("deadline", "the fence's diagnosis did not answer by the deadline")
						)
				}
			}
		)
	)
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/**
 * A failure no write refusal claims: a domain's CHECK refusing an input (23514 naming a domain constraint of the
 * login), staleness after diagnosis, a server-enforced deadline, or an unavailable server.
 */
const unclaimed = (
	session: Session,
	failure: Failure
): Effect.Effect<never, DomainRefused | Stale | Unavailable, Deadline> => {
	if (failure.tag === "Lost") {
		return Effect.fail(unavailable("connection", failure.message))
	}
	const domain = Arr.findFirst(
		session.login.domains,
		(d) => failure.code === checkViolation && d.constraint === failure.constraint
	)
	if (Option.isSome(domain)) {
		return Effect.fail(new DomainRefused({ domain: domain.value.domain }))
	}
	const fenced =
		(failure.code === session.login.fence.sqlstate &&
			failure.constraint === session.login.fence.constraint) ||
		driftCodes.has(failure.code) ||
		Str.startsWith("23")(failure.code)
	if (fenced) {
		return diagnose(session)
	}
	return timeoutCodes.has(failure.code)
		? Effect.fail(unavailable("deadline", `${failure.code}: ${failure.message}`))
		: Effect.fail(unavailable("server", `${failure.code}: ${failure.message}`))
}

/** Whether the `i`th and `j`th answers' first cells hold the same bytes. */
const sameAnswer = (answers: ReadonlyArray<Answer>, i: number, j: number): boolean => {
	const x = answers[i]?.rows[0]?.[0]
	const y = answers[j]?.rows[0]?.[0]
	return x !== undefined && y !== undefined && x === y
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** A caller's pattern at `path` that PostgreSQL's regular expressions refuse: the input refused, nothing ran. */
const patternRefused = (path: ReadonlyArray<string>): InputRefused =>
	new InputRefused({ fault: { path, fault: "a pattern that is no regular expression" } })

/**
 * A failure no write refusal claims: a domain's CHECK refusing an input (23514 naming a domain constraint of the
 * login), a caller's pattern refused (its write function's guard's 23514 under one of the program's listed pattern
 * constraints, or a read's 2201B: the input's, at the pattern's path), the gate, staleness after diagnosis (a fenced call's, or an
 * unclaimed integrity violation's, which on a serving installation is a defect: verdictOf), a deadlock (a defect), a
 * server-enforced deadline, or an unavailable server, decided by one exhaustive switch over the failure's class.
 */
const unclaimed = (
	session: Session,
	patterns: ReadonlyArray<PatternInput>,
	failure: Failure
): Effect.Effect<
	never,
	DomainRefused | InputRefused | NotPermitted | Stale | EngineFault | Unavailable,
	Deadline
> => {
	if (failure.tag !== "Server") {
		return Effect.fail(unavailable("connection", sessionGone(failure)))
	}
	const { code, target } = failure
	const pattern =
		code.tag === SqlStateCode.CheckViolation && target.tag === "Constraint"
			? Arr.findFirst(patterns, (p) => p.constraint === target.constraint)
			: Option.none()
	if (Option.isSome(pattern)) {
		return Effect.fail(patternRefused(pattern.value.path))
	}
	const domain =
		code.tag === SqlStateCode.CheckViolation && target.tag === "Domain"
			? Arr.findFirst(
					session.login.domains,
					(d) =>
						d.schema === target.schema &&
						d.domain === target.domain &&
						d.constraint === target.constraint
				)
			: Option.none()
	if (Option.isSome(domain)) {
		return Effect.fail(
			new DomainRefused({ schema: domain.value.schema, domain: domain.value.domain })
		)
	}
	const suspicion = suspicionOf(session, failure)
	if (Option.isSome(suspicion)) {
		return diagnose(session, suspicion.value)
	}
	const detail = `${sqlStateText(code)}: ${failure.message}`
	switch (callClassOf(code)) {
		// The call's gate refused the caller before its own statements: nothing ran.
		case "Gate":
			return Effect.fail(new NotPermitted())
		case "Integrity":
			return diagnose(session, { tag: "Unclaimed", violation: detail })
		case "Pattern":
			return Effect.fail(
				Arr.match(patterns, {
					onEmpty: () => patternRefused([]),
					onNonEmpty: ([only, ...more]) =>
						Arr.isReadonlyArrayNonEmpty(more)
							? new InputRefused({
									fault: {
										path: [],
										fault: `one of the patterns ${Arr.join(
											Arr.map([only, ...more], (p) => Arr.join(p.path, ".")),
											", "
										)} is no regular expression`
									}
								})
							: patternRefused(only.path)
				})
			)
		case "Deadlock":
			return Effect.die(
				new Error(
					`a call met a deadlock, which the lock plan proves impossible (DeadlockFree): ${failure.message}`
				)
			)
		case "Timeout":
			return Effect.fail(unavailable("deadline", detail))
		case "Fence":
		case "Drift":
		case "LockShare":
		case "Server":
			return Effect.fail(unavailable("server", detail))
	}
}

/** The one cell of a statement that answers one row of one column, else the server's broken contract. */
const onlyCell = (answer: Answer, what: string): string => {
	const [row, ...more] = answer.rows
	const [cell, ...rest] = row ?? []
	if (
		cell === undefined ||
		Arr.isReadonlyArrayNonEmpty(more) ||
		Arr.isReadonlyArrayNonEmpty(rest)
	) {
		throw wire.unreadable(`${what} answers one row of one column`)
	}
	return cell
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
}

/**
 * The Hyperdrive cache probe: read, bump, read, each in autocommit, in one pipeline. The same answer twice means the
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * binding caches reads, whose answers writes do not invalidate and the fence could not trust: refused.
 */
const probeCache = (session: Session, lease: Lease): Effect.Effect<void, Unavailable, Deadline> => {
	const { read: before, bump } = session.login.cacheProbe
	const c = lease.connection
	const messages = [
		c.statement(before.name, before.text, []),
		c.statement(bump.name, bump.text, []),
		c.statement(before.name, before.text, [])
	]
	return Effect.flatMap(waitAll(messages, Duration.zero), (ran) => {
		switch (ran.tag) {
			case "Answered":
				return sameAnswer(ran.answers, 0, 2)
					? Effect.fail(
							unavailable(
								"cache",
								"the Hyperdrive binding caches reads; grizzle needs --caching-disabled"
							)
						)
					: Effect.void
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * binding caches reads, whose answers writes do not invalidate and the fence could not trust: refused. Each read is its
 * own message's answer, one row of one cell; any other is the server's broken contract, never a probe passed.
 */
const probeCache = (session: Session, lease: Lease): Effect.Effect<void, Unavailable, Deadline> => {
	const { read, bump } = session.login.cacheProbe
	const c = lease.connection
	const before = c.statement(read.name, read.text, [])
	const bumped = c.statement(bump.name, bump.text, [])
	const after = c.statement(read.name, read.text, [])
	return Effect.flatMap(waitAll([before, bumped, after], Duration.zero), (ran) => {
		switch (ran.tag) {
			case "Answered":
				return Effect.flatMap(
					Effect.all([Effect.promise(() => before), Effect.promise(() => after)]),
					([x, y]) =>
						onlyCell(x, "the cache probe's read") === onlyCell(y, "the cache probe's read")
							? Effect.fail(
									unavailable(
										"cache",
										"the Hyperdrive binding caches reads; grizzle needs --caching-disabled"
									)
								)
							: Effect.void
				)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			case "Failed":
				return Effect.fail(unavailable("handshake", ran.failure.message))
			case "Silent":
				return Effect.fail(
					unavailable("handshake", "the cache probe did not answer by the deadline")
				)
		}
	})
}

/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * The cache probe on its own, for a deploy gate: fails Unavailable with phase `cache` when the session's binding caches
 * reads (read, bump, read answered the same).
 */
export const probeCacheOf: Effect.Effect<void, Unavailable, QueryDb | Deadline> = Effect.gen(
	function* () {
		const session = yield* QueryDb
		yield* leased(session, (lease) => probeCache(session, lease))
	}
)

/** The server's facts, read once per session; a changed mode is logged and starts the verifier, never refusing. */
const factsOf = (session: Session): Effect.Effect<ServerFacts, Unavailable, Deadline> =>
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * The cache probe on its own, for a deploy gate: fails Unavailable with phase `cache` when login `login`'s binding caches
 * reads (read, bump, read answered the same).
 */
export const probeCacheOf = <L extends string>(
	login: L
): Effect.Effect<void, Unavailable, QueryDb<L> | Deadline> =>
	Effect.gen(function* () {
		const session = yield* QueryDb.of(login)
		yield* leased(session, (lease) => probeCache(session, lease))
	})

/** The server's facts, read once per session; a changed mode is logged and starts the verifier, never refusing. */
const factsOf = (
	session: Session
): Effect.Effect<ServerFacts, Stale | EngineFault | Unavailable, Deadline> =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	Effect.suspend(() => {
		const learned = session.state.facts
		switch (learned.tag) {
			case "Known":
				return Effect.succeed(learned.value)
			case "Learning":
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				return Deferred.await(learned.answer)
			case "Unknown": {
				const answer = Deferred.makeUnsafe<ServerFacts, Unavailable>()
				session.state.facts = { tag: "Learning", answer }
				return handshake(session).pipe(
					Effect.onExit((exit) => {
						const settled: Exit.Exit<ServerFacts, Unavailable> = Exit.isSuccess(exit)
							? exit
							: Exit.fail(
									exit.cause.pipe(
										Cause.findErrorOption,
										Option.getOrElse(() => unavailable("handshake", "the handshake did not finish"))
									)
								)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				return waitWithin(
					Deferred.await(learned.answer),
					"the handshake did not finish by the deadline"
				)
			case "Unknown": {
				const answer = Deferred.makeUnsafe<ServerFacts, Stale | EngineFault | Unavailable>()
				session.state.facts = { tag: "Learning", answer }
				return handshake(session).pipe(
					Effect.onExit((exit) => {
						const settled: Exit.Exit<ServerFacts, Stale | EngineFault | Unavailable> =
							Exit.isSuccess(exit)
								? exit
								: Exit.fail(
										exit.cause.pipe(
											Cause.findErrorOption,
											Option.getOrElse(() =>
												unavailable("handshake", "the handshake did not finish")
											)
										)
									)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
						session.state.facts = Exit.isSuccess(exit)
							? { tag: "Known", value: exit.value }
							: { tag: "Unknown" }
						return Deferred.done(answer, settled)
					})
				)
			}
		}
	})

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** The handshake itself, run by the one call that learns the session's facts (factsOf). */
const handshake = (session: Session): Effect.Effect<ServerFacts, Unavailable, Deadline> => {
	const h = session.login.handshake
	return leased(session, (lease) =>
		Effect.flatMap(
			waitAll([lease.connection.statement(h.name, h.text, [])], Duration.zero),
			(ran) => {
				if (ran.tag === "Silent") {
					return Effect.fail(
						unavailable("handshake", "the handshake did not answer by the deadline")
					)
				}
				if (ran.tag === "Failed") {
					return Effect.fail(unavailable("handshake", ran.failure.message))
				}
				const row = ran.answers[0]?.rows[0]
				if (row === undefined) {
					return Effect.die(wire.unreadable("the handshake answers one row"))
				}
				const facts = handshakeFacts(row)
				if (facts instanceof Unavailable) {
					return Effect.fail(facts)
				}
				const learned = Effect.succeed(facts)
				const announced =
					facts.mode === facts.recorded
						? learned
						: Effect.logWarning("PlanAdviceModeChanged", {
								recorded: facts.recorded,
								server: facts.mode
							}).pipe(
								Effect.andThen(session.transport.background(verify(session, facts.mode))),
								Effect.andThen(learned)
							)
				return session.transport.mode.tag === "Hyperdrive"
					? Effect.andThen(probeCache(session, lease), announced)
					: announced
			}
		)
	)
}
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** Both the handshake and the lease's registration answer one row. Each is sent only when the one before it held. */
const loginRow = (
	session: Session,
	lease: Lease,
	statement: Statement,
	params: ReadonlyArray<Param>
) =>
	Effect.gen(function* () {
		yield* notPast
		const sent = lease.connection.statement(statement.name, statement.text, params)
		const ran = yield* waitAll([sent], Duration.zero)
		switch (ran.tag) {
			case "Silent":
				return yield* unavailable("handshake", "the handshake did not answer by the deadline")
			case "Failed":
				if (Option.isSome(suspicionOf(session, ran.failure))) {
					return yield* new NotAnswered({ ran })
				}
				return yield* unavailable("handshake", ran.failure.message)
			case "Answered": {
				const rows = ran.answers[0]?.rows
				const row = rows?.[0]
				if (row === undefined || rows?.length !== 1) {
					return yield* Effect.die(wire.unreadable("a login statement answers one row"))
				}
				return row
			}
		}
	})

/**
 * The handshake itself, run by the one call that learns the session's facts (factsOf). A registered lease stands until
 * fenced, so the session is validated first (the server's facts) and only then is the lease registered, under the
 * installation's own check of a ready installation accepting the binding: a session the facts refuse leaves no lease,
 * and only an acknowledged registration publishes the facts and starts the verifier. A refusal under the fence's
 * SQLSTATE and constraint (or a drift code) is Stale, its reason the fence's diagnosis. A registration its caller's
 * deadline cut short is Unavailable yet may have committed its lease, so a timeout never proves a deployment holds no
 * lease (its retry under the same deployment registers none more). One more round trip, once per cold session.
 */
const handshake = (
	session: Session
): Effect.Effect<ServerFacts, Stale | EngineFault | Unavailable, Deadline> =>
	leased(session, (lease) =>
		Effect.gen(function* () {
			const row = yield* loginRow(session, lease, session.login.handshake, [])
			const facts = handshakeFacts(row)
			if (facts instanceof Unavailable) {
				return yield* facts
			}
			if (session.transport.mode.tag === "Hyperdrive") {
				yield* probeCache(session, lease)
			}
			const registered = yield* loginRow(session, lease, session.login.lease, [
				session.transport.deploymentId,
				memberOf(session)
			])
			if (registered.length !== 1 || registered[0] !== "t") {
				return yield* Effect.die(wire.unreadable("lease registration answers true"))
			}
			if (facts.mode !== facts.recorded) {
				yield* Effect.logWarning("PlanAdviceModeChanged", {
					recorded: facts.recorded,
					server: facts.mode
				})
				yield* session.transport.background(verify(session, facts.mode))
			}
			return facts
		})
	).pipe(
		Effect.catchTag("NotAnswered", (e) =>
			diagnose(
				session,
				e.ran.tag === "Failed"
					? Option.getOrElse(suspicionOf(session, e.ran.failure), (): Suspicion => ({
							tag: "Fenced"
						}))
					: { tag: "Fenced" }
			)
		)
	)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/** One awaited message, as an Effect that never fails (its failure is a defect of the background work it serves). */
const sent = (message: () => Promise<Answer>): Effect.Effect<Answer> => Effect.promise(message)

/** A verdict's notes: what differs, or which advice items did not match; none for an agreeing or matched plan. */
const notesOf = (verdict: PlanVerdict): ReadonlyArray<string> => {
	switch (verdict.tag) {
		case "Agrees":
		case "Matched":
			return []
		case "Differs":
			return [verdict.detail]
		case "NotMatched":
			return verdict.items
	}
}

/** The elected verifier: one instance per installation plans every case and stores the mode with the verdicts. */
const verify = (session: Session, mode: ServerFacts["mode"]): Effect.Effect<void> => {
	const { verifier } = session.login
	const elected = (lease: Lease) =>
		Effect.gen(function* () {
			const c = lease.connection
			yield* sent(() => c.utility("BEGIN"))
			const won = yield* sent(() =>
				c.statement("", "SELECT pg_try_advisory_xact_lock($1::int8)", [verifier.lockKey])
			)
			const cell = won.rows[0]?.[0]
			if (cell !== undefined && wire.bool(cell)) {
				yield* Effect.forEach(verifier.cases, (v) =>
					Effect.gen(function* () {
						yield* sent(() => c.utility(v.prepare))
						const plan = yield* sent(() => c.utility(v.explain[mode]))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
						yield* sent(() => c.utility(v.deallocate))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
						yield* sent(() => c.utility(v.deallocate))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
						yield* sent(() => c.utility(v.deallocate))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
						yield* sent(() => c.utility(v.deallocate))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
						const json = plan.rows[0]?.[0]
						if (json === undefined) {
							return yield* Effect.die(wire.unreadable("EXPLAIN answers one document"))
						}
						const verdict = v.verdictOf(mode, wire.text(json))
						yield* sent(() =>
							c.statement(verifier.record.name, verifier.record.text, [
								mode,
								v.statement,
								verdict.tag,
								wire.arrayLiteral(notesOf(verdict))
							])
						)
					})
				)
			}
			yield* sent(() => c.utility("COMMIT"))
		})
	return Effect.acquireUseRelease(session.transport.acquire, elected, (lease) =>
		lease.release("destroy")
	).pipe(Effect.catchCause((cause) => Effect.logWarning("PlanAdviceVerifyFailed", cause)))
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** Renews the binding's lease in the background once a quarter of its lifetime passed since the last renewal. */
const renewLease = (session: Session): Effect.Effect<void> =>
	Effect.flatMap(Clock.currentTimeMillis, (now) => {
		const { lease } = session.login
		if (now - session.state.leaseRenewedAt < lease.ttlMillis / 4) {
			return Effect.void
		}
		session.state.leaseRenewedAt = now
		const renewal = leased(session, (l) =>
			sent(() =>
				l.connection.statement(lease.statement.name, lease.statement.text, [
					session.transport.deploymentId,
					session.login.fingerprint
				])
			)
		).pipe(
			Effect.asVoid,
			Deadline.within(Duration.millis(session.login.slaMillis)),
			Effect.catchCause((cause) => Effect.logWarning("BindingLeaseRenewalFailed", cause))
		)
		return session.transport.background(renewal)
	})

=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** Fails a call whose deadline has passed before anything is sent: nothing ran, so a retry is safe. */
const notPast: Effect.Effect<void, Unavailable, Deadline> = Effect.flatMap(remaining, (left) =>
	Duration.isZero(left)
		? Effect.fail(unavailable("deadline", "the deadline passed before the call was sent"))
		: Effect.void
)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** The prologue's parameters: the role, the remaining deadline in whole milliseconds (at least 1), claims, advice, contract. */
const prologueParams = (
	session: Session,
	who: Principal<string>,
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** The login's member, its contract id's 32 bytes: what the fence, the diagnosis and the lease each check it by. */
const memberOf = (session: Session): Uint8Array => Uint8Array.fromHex(session.login.contractId)

/** The prologue's parameters: the role, the remaining deadline in whole milliseconds (at least 1), claims, advice, member. */
const prologueParams = (
	session: Session,
	who: Principal<string, string>,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	advice: string
): Effect.Effect<ReadonlyArray<Param>, never, Deadline> =>
	Effect.map(remaining, (left) => [
		who.dbRole,
		String(Math.max(1, Math.floor(Duration.toMillis(left)))),
		who.claims,
		advice,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		session.login.contractId
	])

/** The position of COMMIT in a call's pipeline: BEGIN, the prologue, the statement, COMMIT. */
const commitAt = 3

/** A transaction that did not answer: failed inside its lease, so the client is destroyed, then read as its Ran. */
class NotAnswered extends Data.TaggedError("NotAnswered")<{ readonly ran: Ran }> {}

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		memberOf(session)
	])

/** The position of COMMIT in a write's pipeline: BEGIN, the prologue, the call, COMMIT. */
const commitAt = 3

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * A server that answered BEGIN or COMMIT with another command: a rollback by construction (the login holds no grant,
 * so nothing after a BEGIN that did not open a transaction could write), read as a protocol violation (08P01).
 */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
const protocolViolation = (message: string): Failure => ({
	tag: "Server",
	code: "08P01",
	constraint: "",
	detail: "",
	message,
	fatal: false
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export const protocolViolation = (message: string): Failure => ({
	tag: "Server",
	code: { tag: SqlStateCode.ProtocolViolation },
	target: { tag: "None" },
	detail: "",
	message
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
})

/**
 * One call's transaction in one pipeline: `begin`, the prologue, the statement, `COMMIT`. Past the deadline (whose
 * remainder the prologue gave the server as its timeouts) a direct connection asks the server to cancel; the runtime
 * then waits up to the login's SLA for the server's answer. A `BEGIN` that did not answer `BEGIN` is a failure before
 * anything else is read; the statements after it could not have run, as the login holds no grant of its own.
 */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
const transact = (
	session: Session,
	who: Principal<string>,
	begin: "BEGIN" | "BEGIN READ ONLY",
	statement: Statement,
	params: ReadonlyArray<Param>
): Effect.Effect<Ran, Unavailable, Deadline> =>
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * A call's transaction: a write (READ COMMITTED), a read (READ COMMITTED, read only), or a read at its snapshot
 * (REPEATABLE READ, read only), whose pipeline reads `pg_current_snapshot()` after the statement and before COMMIT,
 * so the rows and the snapshot come from one snapshot and no transaction commits between them.
 */
export type TxForm = "write" | "read" | "snapshot"

/** Each form's BEGIN, sent only by openCall. */
const beginOf: { readonly [F in TxForm]: string } = {
	write: "BEGIN",
	read: "BEGIN READ ONLY",
	snapshot: "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"
}

/**
 * A call transaction's opening: its form's BEGIN and then the call gate's lock (`LOCK TABLE <internals>.call_gate IN
 * ACCESS SHARE MODE`), queued together in one pipeline before any other statement. openCall is the one way a call
 * transaction begins, so no call, retry or hub round takes its snapshot before the gate: a contract's retirement that
 * committed first is seen and fenced (GZ001) under READ COMMITTED and REPEATABLE READ alike, and a retirement asked
 * while a call holds the gate is refused by its NOWAIT.
 */
export interface Opening {
	readonly begin: Promise<Answer>
	readonly gate: Promise<Answer>
}

/** Opens a call transaction of `form` on `connection` under `callGate`. */
export const openCall = (
	connection: Connection,
	callGate: UtilityStatement,
	form: TxForm
): Opening => ({
	begin: connection.utility(beginOf[form]),
	gate: connection.utility(callGate.utility)
})

/** What an opening's two answers say: the transaction opened, or the command one of them answered instead. */
export type Opened =
	| { readonly tag: "Opened" }
	| { readonly tag: "Violated"; readonly detail: string }

/** An opening's answers read: BEGIN then LOCK TABLE, else a protocol violation before anything after them ran. */
const openedOf = (begin: Answer, gate: Answer): Opened =>
	begin.command !== "BEGIN"
		? { tag: "Violated", detail: `BEGIN answered ${begin.command}` }
		: gate.command !== "LOCK"
			? { tag: "Violated", detail: `the call gate answered ${gate.command}` }
			: { tag: "Opened" }

/** Fails NotAnswered with a protocol violation unless an answered opening opened. */
export const opens = (opening: Opening): Effect.Effect<void, NotAnswered> =>
	Effect.flatMap(
		Effect.all([Effect.promise(() => opening.begin), Effect.promise(() => opening.gate)]),
		([begin, gate]) => {
			const opened = openedOf(begin, gate)
			return opened.tag === "Opened"
				? Effect.void
				: Effect.fail(
						new NotAnswered({
							ran: { tag: "Failed", failure: protocolViolation(opened.detail), at: 0 }
						})
					)
		}
	)

/** The snapshot's text, read in a snapshot read's transaction after its statement (and in a watch hub's round, first). */
export const currentSnapshot = "SELECT pg_catalog.pg_current_snapshot()::text"

/**
 * Waits for `messages`, queued on `connection` in one pipeline, by the deadline. Past it, a direct connection asks the
 * server to cancel, and the runtime waits up to the login's SLA for the server's answer. A call's transaction and a
 * watch hub's round trips wait alike.
 */
export const exchanged = (
	session: { readonly transport: Transport; readonly login: { readonly slaMillis: number } },
	connection: Connection,
	messages: ReadonlyArray<Promise<Answer>>
): Effect.Effect<Ran, never, Deadline> =>
	waitAll(messages, Duration.zero).pipe(
		Effect.filterOrElse(
			(first) => first.tag !== "Silent",
			() =>
				Effect.andThen(
					session.transport.mode.tag === "Direct"
						? session.transport.mode.cancel(connection.key)
						: Effect.void,
					waitAll(messages, Duration.millis(session.login.slaMillis))
				)
		)
	)

/** A Ran that answered, or NotAnswered carrying it, so the lease it ran on is destroyed before it is read. */
export const answered = (
	ran: Ran
): Effect.Effect<Ran & { readonly tag: "Answered" }, NotAnswered> =>
	ran.tag === "Answered" ? Effect.succeed(ran) : Effect.fail(new NotAnswered({ ran }))

/**
 * How a call's transaction ends: `Commit`, a call's own; `Measure`, the call run whole and then the transaction's own
 * table counters (pg_stat_xact_user_tables) and each of its indexes' searches (pg_stat_get_xact_numscans; PostgreSQL 19 keeps no per-transaction index view) read and rolled back; `Explain`, the
 * statement run as EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON), its executed plan the answer, and rolled back. A measured
 * or explained call changes nothing.
 */
export type TxEnd = "Commit" | "Measure" | "Explain"

/** The transaction's counters of every user table and index the call touched, in (schema, name) order. */
export const tableCounters =
	"SELECT schemaname, relname, n_tup_ins::text, n_tup_upd::text, n_tup_del::text, seq_scan::text, (SELECT coalesce(json_agg(json_build_array(c.relname, pg_catalog.pg_stat_get_xact_numscans(c.oid)) ORDER BY c.relname), '[]') FROM pg_catalog.pg_index AS i JOIN pg_catalog.pg_class AS c ON c.oid = i.indexrelid WHERE i.indrelid = t.relid AND pg_catalog.pg_stat_get_xact_numscans(c.oid) > 0)::text FROM pg_catalog.pg_stat_xact_user_tables AS t WHERE n_tup_ins + n_tup_upd + n_tup_del + seq_scan + coalesce(idx_scan, 0) > 0 ORDER BY schemaname, relname"

export const transact = (
	session: Session,
	who: Principal<string, string>,
	form: TxForm,
	gate: Gate,
	statement: Statement,
	params: ReadonlyArray<Param>,
	end: TxEnd
): Effect.Effect<Ran, Stale | EngineFault | Unavailable, Deadline> =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	Effect.zip(factsOf(session), prologueParams(session, who, statement.advice)).pipe(
		Effect.tap(() => notPast),
		Effect.flatMap(([, prologue]) =>
			leased(session, (lease) => {
				const c = lease.connection
				const p = session.login.prologue
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				const messages = [
					c.utility(begin),
					c.statement(p.name, p.text, prologue),
					c.statement(statement.name, statement.text, params),
					c.utility("COMMIT")
				]
				const checked = (ran: Ran): Ran => {
					if (ran.tag !== "Answered") {
						return ran
					}
					const [b, , , commit] = ran.answers
					const ended =
						b?.command !== "BEGIN"
							? `BEGIN answered ${b?.command ?? "nothing"}`
							: commit?.command !== "COMMIT"
								? `COMMIT answered ${commit?.command ?? "nothing"}`
								: ""
					return ended === "" ? ran : { tag: "Failed", failure: protocolViolation(ended), at: 0 }
				}
				return Effect.flatMap(waitAll(messages, Duration.zero), (first) =>
					first.tag !== "Silent"
						? Effect.succeed(checked(first))
						: Effect.andThen(
								session.transport.mode.tag === "Direct"
									? session.transport.mode.cancel(c.backend)
									: Effect.void,
								Effect.map(waitAll(messages, Duration.millis(session.login.slaMillis)), checked)
							)
				).pipe(
					Effect.filterOrFail(
						(ran): ran is Ran & { readonly tag: "Answered" } => ran.tag === "Answered",
						(ran) => new NotAnswered({ ran })
					)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				const last = end === "Commit" ? "COMMIT" : "ROLLBACK"
				const opening = openCall(c, session.login.callGate, form)
				const body = [
					c.statement(p.name, p.text, prologue),
					...(gate.tag === "Gated"
						? [c.statement(gate.statement.name, gate.statement.text, [])]
						: []),
					end === "Explain"
						? c.statement(
								`${statement.name}_explained`,
								`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${statement.text}`,
								params
							)
						: c.statement(statement.name, statement.text, params),
					...(form === "snapshot" ? [c.utility(currentSnapshot)] : []),
					...(end === "Measure" ? [c.utility(tableCounters)] : [])
				]
				/** Sent last, after every message before it: COMMIT or ROLLBACK. */
				const closing = c.utility(last)
				const messages = [opening.begin, opening.gate, ...body, closing]
				/**
				 * The transaction as its readers number it, the call gate's message dropped (BEGIN, the prologue, then the call's
				 * own): an answered one's opening and close checked; a failure at the gate is the opening's, at 0.
				 */
				const checked = (ran: Ran): Effect.Effect<Ran> =>
					ran.tag === "Failed"
						? Effect.succeed({ ...ran, at: ran.at > 1 ? ran.at - 1 : 0 })
						: ran.tag === "Silent"
							? Effect.succeed(ran)
							: Effect.map(
									Effect.all([
										Effect.promise(() => opening.begin),
										Effect.promise(() => opening.gate),
										Effect.promise(() => closing)
									]),
									([b, g, closed]): Ran => {
										const opened = openedOf(b, g)
										return opened.tag === "Violated"
											? { tag: "Failed", failure: protocolViolation(opened.detail), at: 0 }
											: closed.command !== last
												? {
														tag: "Failed",
														failure: protocolViolation(`${last} answered ${closed.command}`),
														at: 0
													}
												: ungatedAnswers({ ...ran, answers: Arr.remove(ran.answers, 1) }, gate)
									}
								)
				return exchanged(session, c, messages).pipe(
					Effect.flatMap(checked),
					Effect.flatMap(answered)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				)
			})
		),
		Effect.catchTag("NotAnswered", (e) => Effect.succeed(e.ran))
	)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** The statement's rows of a read's transaction, or the read's error. */
const readRows = (
	session: Session,
	who: Principal<string>,
	statement: Statement,
	params: ReadonlyArray<Param>
): Effect.Effect<
	ReadonlyArray<ReadonlyArray<string>>,
	DomainRefused | Stale | Unavailable,
	Deadline
> =>
	Effect.flatMap(transact(session, who, "BEGIN READ ONLY", statement, params), (ran) => {
		switch (ran.tag) {
			case "Answered":
				return Effect.succeed(ran.answers[2]?.rows ?? [])
			case "Failed":
				return unclaimed(session, ran.failure)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * A gated call's answers as an ungated call's: its gate statement's answer (after BEGIN and the prologue) dropped, so every
 * reader indexes the call's own statements alike.
 */
const ungatedAnswers = (ran: Ran & { readonly tag: "Answered" }, gate: Gate): Ran =>
	gate.tag === "Gated"
		? { ...ran, answers: [...ran.answers.slice(0, 2), ...ran.answers.slice(3)] }
		: ran

/** A read transaction's answers, or the read's error: a failure no refusal claims, or silence past the deadline. */
export const readAnswers = (
	session: Session,
	who: Principal<string, string>,
	form: "read" | "snapshot",
	gate: Gate,
	patterns: ReadonlyArray<PatternInput>,
	statement: Statement,
	params: ReadonlyArray<Param>,
	end: TxEnd
): Effect.Effect<
	ReadonlyArray<Answer>,
	DomainRefused | InputRefused | NotPermitted | Stale | EngineFault | Unavailable,
	Deadline
> =>
	Effect.flatMap(transact(session, who, form, gate, statement, params, end), (ran) => {
		switch (ran.tag) {
			case "Answered":
				return Effect.succeed(ran.answers)
			case "Failed":
				return unclaimed(session, patterns, ran.failure)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			case "Silent":
				return Effect.fail(
					unavailable("deadline", `${statement.name} did not answer by the deadline`)
				)
		}
	})

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** The statement's rows of a read's transaction, or the read's error. */
const readRows = (
	session: Session,
	who: Principal<string, string>,
	gate: Gate,
	patterns: ReadonlyArray<PatternInput>,
	statement: Statement,
	params: ReadonlyArray<Param>
): Effect.Effect<
	ReadonlyArray<ReadonlyArray<string>>,
	DomainRefused | InputRefused | NotPermitted | Stale | EngineFault | Unavailable,
	Deadline
> =>
	Effect.map(
		readAnswers(session, who, "read", gate, patterns, statement, params, "Commit"),
		(answers) => answers[2]?.rows ?? []
	)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** A generated codec threw: the module or the server broke the contract. A defect, never a caller's error. */
class GeneratedModuleDefect extends Data.TaggedError("GeneratedModuleDefect")<{
	readonly cause: string
}> {}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** Decodes with a generated decoder; a decoder's throw is a defect of the generated module. */
const decoded = <A>(decode: () => A): Effect.Effect<A> =>
	Effect.try({
		try: decode,
		catch: (cause) => new GeneratedModuleDefect({ cause: String(cause) })
	}).pipe(Effect.orDie)

/** Runs a read as `who`. */
export const read = <I, O, R extends string>(
	program: Read<I, O, R>,
	input: I,
	who: Principal<R>
): Effect.Effect<O, ReadError, QueryDb | Deadline> =>
	Effect.gen(function* () {
		const session = yield* QueryDb
		const params = yield* encoded(program.prepared.encode(input))
		const rows = yield* readRows(session, who, program.prepared.statement, params)
		const out = yield* decoded(() => program.decode(rows))
		yield* renewLease(session)
		return out
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * Decodes with a generated decoder; a decoder's throw is a defect of the generated module (a One child's row count
 * dies as its own typed ChildNotOne).
 */
export const decoded = <A>(decode: () => A): Effect.Effect<A> =>
	Effect.try({
		try: decode,
		catch: (cause): GeneratedModuleDefect | kit.ChildNotOne =>
			cause instanceof kit.ChildNotOne ? cause : new GeneratedModuleDefect({ cause: String(cause) })
	}).pipe(Effect.orDie)

/** How deep a read's children go: 0 for a read of none. */
const depthOf = <I>(children: ReadonlyArray<Child<I>>): number =>
	Arr.reduce(children, 0, (d, c) => Math.max(d, 1 + depthOf(c.children)))

/**
 * The setting of the advice of the child statement after it: the prologue sets the read's own statement's, and every
 * child statement is planned under its own (a transaction-local `set_config`, as the prologue's).
 */
const childAdvice = "SELECT pg_catalog.set_config('pg_plan_advice.advice', $1, true)"

/** A level as it is filled: its rows, and each child's nest once that child's round trip answered. */
interface Filling {
	readonly rows: ReadonlyArray<Cells>
	readonly kids: Array<Nest>
}

/** A child statement still to run: the child, and the level whose rows are its parents, at the child's position. */
interface Pending<I> {
	readonly child: Child<I>
	readonly parent: Filling
	readonly at: number
}

/** A read's rows, each with its children's, and the answers after its last statement (the snapshot, the counters). */
interface ReadTree {
	readonly level: Level
	readonly tail: ReadonlyArray<Answer>
}

/** A root of a call's statements: its name (a snapshot's body's, or the read's own), its statement and its children. */
interface Root<I> {
	readonly name: string
	readonly prepared: Prepared<I>
	readonly children: ReadonlyArray<Child<I>>
}

/** Each root's rows with its children's, by the root's name, and the answers after the last statement. */
interface Forest {
	readonly levels: Levels
	readonly tail: ReadonlyArray<Answer>
}

/** A statement as a round trip sent it: what it is for, and its answer, read once the round trip answered. */
interface Sent<A> {
	readonly of: A
	readonly answer: Promise<Answer>
}

/**
 * Runs a call's read statements as `who` in one READ ONLY transaction: in its first round trip `BEGIN`, the prologue
 * (the first root's advice), the gate's statement where it has one and each root's statement (each later root's after
 * its own advice); then one round trip per depth of the roots' children, each child of that depth bound to its parents'
 * rows (the depth before's) after its advice; the last round trip ends with the snapshot (`snapshot`), the counters
 * (`Measure`) and COMMIT (or ROLLBACK). A read of one root and no children is that one pipeline; a read of children or
 * of several roots (a snapshot's bodies) reads every statement at one snapshot (REPEATABLE READ), so no statement reads
 * rows another's snapshot did not hold. The round trips are 1 + its depth, whatever the rows; each child's rows are
 * grouped under its parents in O(rows). Every answer is read from its own statement's promise.
 */
const readForest = <I>(
	session: Session,
	who: Principal<string, string>,
	roots: NonEmpty<Root<I>>,
	gate: Gate,
	patterns: ReadonlyArray<PatternInput>,
	input: I,
	snapshot: boolean,
	end: "Commit" | "Measure"
): Effect.Effect<Forest, ReadError, Deadline> =>
	Effect.gen(function* () {
		const bound = yield* Effect.forEach(roots, (root) =>
			Effect.map(encoded(root.prepared.encode(input)), (values) => ({ root, values }))
		)
		const [, prologue] = yield* Effect.zip(
			factsOf(session),
			prologueParams(session, who, roots[0].prepared.statement.advice)
		)
		yield* notPast
		const depth = Arr.reduce(roots, 0, (d, r) => Math.max(d, depthOf(r.children)))
		const last = end === "Commit" ? "COMMIT" : "ROLLBACK"
		const ran = yield* leased(session, (lease) =>
			Effect.gen(function* () {
				const c = lease.connection
				const closing = (): ReadonlyArray<Promise<Answer>> => [
					...(snapshot ? [c.utility(currentSnapshot)] : []),
					...(end === "Measure" ? [c.utility(tableCounters)] : []),
					c.utility(last)
				]
				const round = (messages: ReadonlyArray<Promise<Answer>>) =>
					Effect.flatMap(exchanged(session, c, messages), answered)
				const answerOf = (m: Promise<Answer>) => Effect.promise(() => m)
				const p = session.login.prologue
				const opening = openCall(
					c,
					session.login.callGate,
					depth > 0 || snapshot || roots.length > 1 ? "snapshot" : "read"
				)
				const prologued = c.statement(p.name, p.text, prologue)
				const gated =
					gate.tag === "Gated" ? [c.statement(gate.statement.name, gate.statement.text, [])] : []
				const sentRoots = Arr.map(bound, ({ root, values }, k) => {
					const s = root.prepared.statement
					return {
						advised: k === 0 ? [] : [c.statement("", childAdvice, [s.advice])],
						sent: { of: root, answer: c.statement(s.name, s.text, values) } satisfies Sent<Root<I>>
					}
				})
				let closed = depth === 0 ? closing() : []
				yield* round([
					opening.begin,
					opening.gate,
					prologued,
					...gated,
					...Arr.flatMap(sentRoots, (x) => [...x.advised, x.sent.answer]),
					...closed
				])
				yield* opens(opening)
				const filled = yield* Effect.forEach(sentRoots, ({ sent }) =>
					Effect.map(answerOf(sent.answer), (a) => ({
						root: sent.of,
						filling: { rows: a.rows, kids: [] } satisfies Filling
					}))
				)
				let pending: ReadonlyArray<Pending<I>> = Arr.flatMap(filled, ({ root, filling }) =>
					Arr.map(root.children, (child, at) => ({ child, parent: filling, at }))
				)
				for (let d = 1; d <= depth; d++) {
					const kids = yield* Effect.forEach(pending, (q) =>
						Effect.map(
							encoded(q.child.prepared.encode({ input, parents: q.parent.rows })),
							(values): Sent<Pending<I>> & { readonly advised: Promise<Answer> } => {
								const s = q.child.prepared.statement
								return {
									advised: c.statement("", childAdvice, [s.advice]),
									of: q,
									answer: c.statement(s.name, s.text, values)
								}
							}
						)
					)
					closed = d === depth ? closing() : []
					yield* round([...Arr.flatMap(kids, (x) => [x.advised, x.answer]), ...closed])
					const next: Array<Pending<I>> = []
					for (const { of: q, answer } of kids) {
						const rows = (yield* answerOf(answer)).rows
						const g = yield* decoded(() => kit.grouped(q.parent.rows.length, rows))
						const level: Filling = { rows: g.rows, kids: [] }
						q.parent.kids[q.at] = { starts: g.starts, level }
						for (const [at, child] of q.child.children.entries()) {
							next.push({ child, parent: level, at })
						}
					}
					pending = next
				}
				const tail = yield* Effect.forEach(closed, answerOf)
				if (
					Arr.last(tail).pipe(
						Option.map((a) => a.command),
						Option.getOrElse(() => "")
					) !== last
				) {
					return yield* new NotAnswered({
						ran: {
							tag: "Failed",
							failure: protocolViolation(`${last} answered another command`),
							at: 0
						}
					})
				}
				const levels: Levels = new Map(
					Arr.map(filled, ({ root, filling }) => [root.name, filling] as const)
				)
				return { levels, tail }
			})
		).pipe(
			Effect.map((forest): Ran | { readonly tag: "Forest"; readonly forest: Forest } => ({
				tag: "Forest",
				forest
			})),
			Effect.catchTag("NotAnswered", (e) => Effect.succeed(e.ran))
		)
		switch (ran.tag) {
			case "Forest":
				return ran.forest
			case "Answered":
				return yield* Effect.die(wire.unreadable("a read's round trips answered no rows"))
			case "Failed":
				return yield* unclaimed(session, patterns, ran.failure)
			case "Silent":
				return yield* unavailable(
					"deadline",
					`${roots[0].prepared.statement.name} did not answer by the deadline`
				)
		}
	})

/** A read of one root (its own statement and its children) as readForest runs it: its rows and the tail. */
const readTree = <I>(
	session: Session,
	who: Principal<string, string>,
	program: {
		readonly prepared: Prepared<I>
		readonly gate: Gate
		readonly patterns: ReadonlyArray<PatternInput>
		readonly children: ReadonlyArray<Child<I>>
	},
	input: I,
	snapshot: boolean,
	end: "Commit" | "Measure"
): Effect.Effect<ReadTree, ReadError, Deadline> =>
	Effect.map(
		readForest(
			session,
			who,
			[{ name: "", prepared: program.prepared, children: program.children }],
			program.gate,
			program.patterns,
			input,
			snapshot,
			end
		),
		(forest) => ({ level: kit.body(forest.levels, "", (level) => level), tail: forest.tail })
	)

/** A read's statements as role `role` runs them: its own, or a read of an import's statement for that role (no child). */
const statementsAs = <I, O, L extends string, R extends string>(
	program: Read<I, O, L, R> | RoleRead<I, O, L, R>,
	role: R
): {
	readonly prepared: Prepared<I>
	readonly gate: Gate
	readonly patterns: ReadonlyArray<PatternInput>
	readonly children: ReadonlyArray<Child<I>>
} =>
	program.tag === "Read"
		? program
		: {
				prepared: program.calls[role],
				gate: program.gate,
				patterns: program.patterns,
				children: []
			}

/** Runs a read as `who`. */
export const read = <I, O, L extends string, R extends string, P extends L>(
	program: Read<I, O, L, R> | RoleRead<I, O, L, R>,
	input: I,
	who: Principal<P, NoInfer<R>>
): Effect.Effect<O, ReadError, QueryDb<P> | Deadline> =>
	Effect.gen(function* () {
		const session = yield* QueryDb.of(who.login)
		const tree = yield* readTree(
			session,
			who,
			statementsAs(program, who.role),
			input,
			false,
			"Commit"
		)
		return yield* decoded(() => program.decode(tree.level))
	})

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** Whether a caller is admitted to one program: its claims meet the program's gates, or they do not. */
export type Verdict = { readonly tag: "Admitted" } | { readonly tag: "Refused" }

const admittedVerdict: Verdict = { tag: "Admitted" }
const refusedVerdict: Verdict = { tag: "Refused" }

/**
 * Every program `who`'s role serves, by name, with its verdict for `who`: an open program Admitted without a round trip;
 * the gated ones by the role's admission statement (RoleAdmission), one read-only round trip under `who`'s prologue,
 * each column the term the program's own call is gated by, so a program is Refused here exactly when its call is
 * refused NotPermitted. What a door lists (an MCP endpoint's tools) is these verdicts, never a copy of the gates.
 */
export const admittedAll = <P extends string, R extends string>(
	who: Principal<P, R>
): Effect.Effect<ReadonlyMap<string, Verdict>, ReadError, QueryDb<P> | Deadline> => {
	const admission = who.admission
	const open = Arr.map(admission.open, (name) => [name, admittedVerdict] as const)
	if (admission.tag === "AllOpen") {
		return Effect.succeed(new Map(open))
	}
	return Effect.gen(function* () {
		const session = yield* QueryDb.of(who.login)
		const answers = yield* readAnswers(
			session,
			who,
			"read",
			ungated,
			[],
			admission.statement,
			[],
			"Commit"
		)
		const row = answers[2]?.rows[0]
		if (row === undefined || row.length !== admission.gated.length) {
			return yield* Effect.die(
				wire.unreadable(
					`the admission statement answers one row of ${admission.gated.length} columns`
				)
			)
		}
		const cells = row
		const gated = yield* decoded(() =>
			Arr.map(admission.gated, (name, i) => {
				const cell = cells[i]
				return [
					name,
					cell !== undefined && wire.bool(cell) ? admittedVerdict : refusedVerdict
				] as const
			})
		)
		return new Map([...open, ...gated])
	})
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * Runs a read as `who` at its snapshot (REPEATABLE READ, read only): its output and the snapshot it was read at
 * (`pg_current_snapshot()`'s text, read in the same transaction after its last statement), so no transaction commits
 * between the rows and the snapshot. A watch's token is that snapshot.
 */
export const readAtSnapshot = <I, O, L extends string, R extends string, P extends L>(
	program: Read<I, O, L, R>,
	input: I,
	who: Principal<P, NoInfer<R>>
): Effect.Effect<
	{ readonly out: O; readonly snapshot: string },
	ReadError,
	QueryDb<P> | Deadline
> =>
	Effect.gen(function* () {
		const session = yield* QueryDb.of(who.login)
		const tree = yield* readTree(session, who, program, input, true, "Commit")
		const cell = tree.tail[0]?.rows[0]?.[0]
		if (cell === undefined) {
			return yield* Effect.die(wire.unreadable("pg_current_snapshot() answers one row"))
		}
		const out = yield* decoded(() => program.decode(tree.level))
		return { out, snapshot: wire.text(cell) }
	})

/**
 * Runs a read as `who`, measured: its rows and the answers after its last statement, the transaction's table counters
 * first, rolled back (measure.ts reads them).
 */
export const readMeasured = <I, O, L extends string, R extends string>(
	session: Session,
	who: Principal<string, string>,
	program: Read<I, O, L, R>,
	input: I
): Effect.Effect<ReadTree, ReadError, Deadline> =>
	readTree(session, who, program, input, false, "Measure")

/**
 * Runs a snapshot as `who`: its bodies as one call's roots (readForest), in one READ ONLY REPEATABLE READ transaction on
 * one connection: its first round trip `BEGIN`, the prologue and each body's statement after its own plan advice, then
 * one round trip per depth of the bodies' children, then COMMIT. Every body reads the transaction's one snapshot, so a
 * transaction committing while the bodies run is seen by none of them (a read-only REPEATABLE READ transaction takes
 * no serialization failure); the call answers every body, by its name, or fails whole.
 */
export const snapshot = <I, O, L extends string, R extends string, P extends L>(
	program: Snapshot<I, O, L, R>,
	input: I,
	who: Principal<P, NoInfer<R>>
): Effect.Effect<O, ReadError, QueryDb<P> | Deadline> =>
	Effect.gen(function* () {
		const session = yield* QueryDb.of(who.login)
		const forest = yield* readForest(
			session,
			who,
			program.bodies,
			ungated,
			program.patterns,
			input,
			false,
			"Commit"
		)
		return yield* decoded(() => program.decode(forest.levels))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	})

/** The edge at the first or last row of a page: the cursor of that row, or `End` for a page of none. */
const edgeAt = <Row>(
	rows: ReadonlyArray<Row>,
	at: "first" | "last",
	cursorOf: (row: Row) => string
): Edge =>
	Option.match(at === "first" ? Arr.head(rows) : Arr.last(rows), {
		onNone: (): Edge => ({ tag: "End" }),
		onSome: (r): Edge => ({ tag: "More", cursor: cursorOf(r) })
	})

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
const pagePrepared = <I>(form: PageForm<I>, from: BidirectionalFrom): Prepared<PageCall<I>> => {
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** A positioned page's first position: 0 from its first row, else the cursor's (its one part, which the statement read as an int8). */
const positionOf = (from: BidirectionalFrom): bigint =>
	from.tag === "First" || from.tag === "Last"
		? 0n
		: BigInt(
				Option.getOrThrowWith(
					Arr.head(kit.cursorParts(from.cursor)),
					() => new Error("a positioned page's cursor holds no position")
				)
			)

const pagePrepared = <I, Row>(form: PageForm<I, Row>, from: BidirectionalFrom): Prepared<PageCall<I>> => {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	if (form.tag === "Positioned") {
		return form.at
	}
	switch (from.tag) {
		case "First":
			return form.first
		case "After":
			return form.after
		case "Last":
			return form.tag === "Bidirectional" ? form.last : form.first
		case "Before":
			return form.tag === "Bidirectional" ? form.before : form.after
	}
}

/** Runs a page as `who`. */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export const page = <I, Row, F extends PageFormTag, R extends string>(
	program: Page<I, Row, F, R>,
	call: PageRequest<I, F>,
	who: Principal<R>
): Effect.Effect<PageOf<Row>, ReadError, QueryDb | Deadline> =>
	Effect.gen(function* () {
		const session = yield* QueryDb
		const prepared = pagePrepared(program.form, call.from)
		const params = yield* encoded(prepared.encode(call))
		const rows = yield* readRows(session, who, prepared.statement, params)
		const decodedRows = yield* decoded(() => Arr.map(rows, (row) => program.decode(row)))
		yield* renewLease(session)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export const page = <
	I,
	Row,
	F extends PageFormTag,
	L extends string,
	R extends string,
	P extends L
>(
	program: Page<I, Row, F, L, R>,
	call: PageRequest<I, F>,
	who: Principal<P, NoInfer<R>>
): Effect.Effect<PageOf<Row>, ReadError, QueryDb<P> | Deadline> =>
	Effect.gen(function* () {
		const session = yield* QueryDb.of(who.login)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		const prepared = pagePrepared(program.form, call.from)
=======
		const form: PageForm<I, Row> = program.form
		const prepared = pagePrepared(form, call.from)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		const form: PageForm<I, Row> = program.form
		const prepared = pagePrepared(form, call.from)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		const form: PageForm<I, Row> = program.form
		const prepared = pagePrepared(form, call.from)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		const params = yield* encoded(prepared.encode(call))
		const rows = yield* readRows(
			session,
			who,
			program.gate,
			program.patterns,
			prepared.statement,
			params
		)
		const decodedRows = yield* decoded(() => Arr.map(rows, (row) => program.decode(row)))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
		const backward = call.from.tag === "Last" || call.from.tag === "Before"
		const kept = decodedRows.slice(0, call.size)
		const inOrder = backward ? Arr.reverse(kept) : kept
		const beyond: Edge =
			decodedRows.length > call.size
				? edgeAt(inOrder, backward ? "first" : "last", program.cursorOf)
				: { tag: "End" }
		const behind: Edge =
			program.form.tag === "Bidirectional" &&
			(call.from.tag === "After" || call.from.tag === "Before")
				? edgeAt(inOrder, backward ? "last" : "first", program.cursorOf)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		const backward = call.from.tag === "Last" || call.from.tag === "Before"
		const kept = decodedRows.slice(0, call.size)
		const inOrder = backward ? Arr.reverse(kept) : kept
		// a positioned page's next page starts after its last row: its first position and its size
		const start = form.tag === "Positioned" ? yield* decoded(() => positionOf(call.from)) : 0n
		const beyond: Edge =
			decodedRows.length <= call.size
				? { tag: "End" }
				: form.tag === "Positioned"
					? { tag: "More", cursor: kit.nextPosition(start + BigInt(call.size) - 1n) }
					: edgeAt(inOrder, backward ? "first" : "last", form.cursorOf)
		const behind: Edge =
			form.tag === "Bidirectional" && (call.from.tag === "After" || call.from.tag === "Before")
				? edgeAt(inOrder, backward ? "last" : "first", form.cursorOf)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				: { tag: "End" }
		return backward
			? { rows: inOrder, before: beyond, after: behind }
			: { rows: inOrder, before: behind, after: beyond }
	})

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** A refusal's violating: the keys its DETAIL carries, or the post-rollback read's (none left: a concurrent change). */
const refusedFor = <I, K extends string>(
	session: Session,
	who: Principal<string>,
	refusal: Refusal<I, K>,
	detail: string,
	input: I
): Effect.Effect<
	never,
	RefusedFor<K> | InputRefused | DomainRefused | Stale | Unavailable,
	Deadline
> => {
	const refusedWith = (violating: ViolatingRows) => Effect.fail(refused(refusal.id, violating))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * A refusal's violating: the keys its DETAIL carries (at least one: the DETAIL is the failing write's own, so one naming
 * none is a defect), or the post-rollback read's over each of `inputs` (a write's one input, a load's documents;
 * none left: a concurrent change).
 * Generic in the one constraint K it refuses, so its id and its keys are that constraint's, and the refusal is
 * RefusedMap's for K by construction.
 */
const refusedFor = <I, Ks extends RefusalKeys, K extends keyof Ks & string>(
	session: Session,
	who: Principal<string, string>,
	refusal: RefusalMap<I, Ks>[K],
	detail: string,
	inputs: ReadonlyArray<I>
): Effect.Effect<
	never,
	| RefusedMap<Ks>[K]
	| InputRefused
	| DomainRefused
	| NotPermitted
	| Stale
	| EngineFault
	| Unavailable,
	Deadline
> => {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	const w = refusal.violating
	if (w.tag === "Detail") {
		return Effect.flatMap(
			decoded(() => w.decode(detail)),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			(keys) => refusedWith({ tag: "Confirmed", keys })
		)
	}
	return Effect.gen(function* () {
		const params = yield* encoded(w.prepared.encode(input))
		const rows = yield* readRows(session, who, w.prepared.statement, params)
		const keys = yield* decoded(() => Arr.map(rows, (row) => w.decode(row)))
		return yield* refusedWith(
			keys.length === 0 ? { tag: "ConcurrentChange" } : { tag: "Confirmed", keys }
		)
	})
}

/** A write's or load's failure: its refusal with its violating, or what no refusal claims. */
const failedWrite = <I, K extends string>(
	session: Session,
	who: Principal<string>,
	refusals: ReadonlyArray<Refusal<I, K>>,
	failure: Failure,
	input: I,
	atCommit: boolean
): Effect.Effect<never, WriteError<K>, Deadline> => {
	const settledUnknown = failure.tag === "Lost" || (failure.fatal && atCommit)
	if (settledUnknown) {
		return Effect.fail(new CommitUnknown({ retry: "never", phase: "connection" }))
	}
	return Option.match(
		Arr.findFirst(
			refusals,
			(r) => r.sqlstate === failure.code && r.constraint === failure.constraint
		),
		{
			onNone: () => unclaimed(session, failure),
			onSome: (refusal) => refusedFor(session, who, refusal, failure.detail, input)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			(keys) =>
				Arr.isReadonlyArrayNonEmpty(keys)
					? Effect.fail(refused(refusal.id, keys, refusal.keyJson))
					: Effect.die(wire.unreadable("the refused write's DETAIL names no violating key"))
		)
	}
	return Effect.gen(function* () {
		const keys = yield* Effect.map(
			Effect.forEach(inputs, (input) =>
				Effect.gen(function* () {
					const params = yield* encoded(w.prepared.encode(input))
					const rows = yield* readRows(session, who, ungated, [], w.prepared.statement, params)
					return yield* decoded(() => Arr.map(rows, (row) => w.decode(row)))
				})
			),
			Arr.flatten
		)
		return yield* refused(refusal.id, keys, refusal.keyJson)
	})
}

/** A write's or load's failure: its refusal with its violating (read over `inputs`), or what no refusal claims. */
export const failedWrite = <I, Ks extends RefusalKeys>(
	session: Session,
	who: Principal<string, string>,
	refusals: ReadonlyArray<RefusalOf<I, Ks>>,
	patterns: ReadonlyArray<PatternInput>,
	failure: Failure,
	inputs: ReadonlyArray<I>,
	atCommit: boolean
): Effect.Effect<never, WriteError<Ks>, Deadline> => {
	const settledUnknown = failure.tag === "Lost" || (failure.tag === "Ended" && atCommit)
	if (settledUnknown) {
		return Effect.fail(new CommitUnknown({ retry: "never", phase: "connection" }))
	}
	if (failure.tag === "Ended") {
		return Effect.fail(unavailable("connection", sessionGone(failure)))
	}
	/** The lock statement refused the call before its first lock, past its transaction's share (GZ005, DETAIL its entries). */
	if (callClassOf(failure.code) === "LockShare") {
		const taking = Number(failure.detail)
		return Effect.flatMap(factsOf(session), (facts) =>
			Effect.fail(new OverShare({ taking, share: facts.lockShare }))
		)
	}
	/** Only a table's constraint is a write's refusal: a domain's CHECK names its data type, and is the input's. */
	const { code, target } = failure
	if (target.tag !== "Constraint") {
		return unclaimed(session, patterns, failure)
	}
	return Option.match(
		Arr.findFirst(refusals, (r) => r.sqlstate === code.tag && r.constraint === target.constraint),
		{
			onNone: () => unclaimed(session, patterns, failure),
			onSome: (refusal) => refusedFor(session, who, refusal, failure.detail, inputs)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		}
	)
}

/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * Runs a write as `who`: `BEGIN`, the prologue, the call of its function, `COMMIT`, in one pipeline. Any server error
 * proves a rollback; a lost connection or silence past the deadline's grace, once the pipeline holding COMMIT was
 * handed to pg, is CommitUnknown.
 */
export const write = <I, O, K extends string, R extends string>(
	program: Write<I, O, K, R>,
	input: I,
	who: Principal<R>
): Effect.Effect<O, WriteError<K>, QueryDb | Deadline> =>
	Effect.gen(function* () {
		const session = yield* QueryDb
		const call = program.calls[who.role]
		const params = yield* encoded(call.encode(input))
		const ran = yield* transact(session, who, "BEGIN", call.statement, params)
=======
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * The outcome a failed call answers as an expected conflict: a unique violation (23505) of one of the program's
 * expected keys, which rolled the call back whole. Any other failure, a unique violation of another key among them,
 * stays a refusal or a fault.
 */
const expectedOf = <O>(
	expected: ReadonlyArray<ExpectedArm<O>>,
	failure: Failure
): Option.Option<O> => {
	if (failure.tag !== "Server" || failure.code.tag !== "23505") return Option.none()
	const target = failure.target
	return target.tag === "Constraint"
		? Option.map(
				Arr.findFirst(expected, (e) => e.constraint === target.constraint),
				(e) => e.answer
			)
		: Option.none()
}

/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * Runs a write as `who`: `BEGIN`, the prologue, the call of its function, `COMMIT`, in one pipeline; the call's one row
 * answers its read-backs, which its function ran after its statements. Any server error proves a rollback; a lost connection or silence past the
 * deadline's grace, once the pipeline holding COMMIT was handed to pg, is CommitUnknown.
 */
export const write = <
	I,
	O,
	Ks extends RefusalKeys,
	L extends string,
	R extends string,
	P extends L
>(
	program: Write<I, O, Ks, L, R>,
	input: I,
	who: Principal<P, NoInfer<R>>
): Effect.Effect<O, WriteError<Ks>, QueryDb<P> | Deadline> =>
	Effect.gen(function* () {
		const session = yield* QueryDb.of(who.login)
		const call = program.calls[who.role]
		const params = yield* encoded(call.encode(input))
		const facts = yield* factsOf(session)
		yield* admit(program.footprint, facts.lockShare, input)
		const ran = yield* transact(session, who, "write", ungated, call.statement, params, "Commit")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		switch (ran.tag) {
			case "Answered": {
				const rows = ran.answers[2]?.rows ?? []
				const out = yield* decoded(() => program.outcome(rows))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				yield* renewLease(session)
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
				return out
			}
			case "Failed":
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				return out
			}
			case "Failed": {
				const met = expectedOf(program.expected, ran.failure)
				if (Option.isSome(met)) {
					return met.value
				}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				return yield* failedWrite(
					session,
					who,
					program.refusals,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					ran.failure,
					input,
=======
					program.patterns,
					ran.failure,
					[input],
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
					ran.at === commitAt
				)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					program.patterns,
					ran.failure,
					[input],
					ran.at === commitAt
				)
			}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			case "Silent":
				return yield* new CommitUnknown({ retry: "never", phase: "deadline" })
		}
	})

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** A transaction's share of the server's lock table, as the session's handshake read it: what `pack` packs a batch to. */
export const lockShare = <L extends string>(
	login: L
): Effect.Effect<number, Stale | EngineFault | Unavailable, QueryDb<L> | Deadline> =>
	Effect.flatMap(QueryDb.of(login), (session) =>
		Effect.map(factsOf(session), (facts) => facts.lockShare)
	)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** One staging table's COPY, settled by the deadline. */
const copied = (copy: Effect.Effect<void, StatementFailed>): Effect.Effect<Ran, never, Deadline> =>
	Effect.flatMap(remaining, (left) =>
		copy.pipe(
			Effect.match({
				onSuccess: (): Ran => ({ tag: "Answered", answers: [{ command: "COPY", rows: [] }] }),
				onFailure: (e): Ran => ({ tag: "Failed", failure: e.failure, at: 0 })
			}),
			Effect.timeoutOption(left),
			Effect.map(Option.getOrElse((): Ran => ({ tag: "Silent" })))
		)
	)

/** One awaited message of a load, settled by the deadline. */
const awaited = (message: Promise<Answer>): Effect.Effect<Ran, never, Deadline> =>
	waitAll([message], Duration.zero)

/**
 * A load's server failure, carried out of its lease so the lease is given back (destroyed) before the failure is read:
 * a diagnosis or a violating rows' read leases a connection of its own, and a load's pool may hold only one.
 */
class LoadEnded extends Data.TaggedError("LoadEnded")<{
	readonly failure: Failure
	readonly atCommit: boolean
}> {}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/**
 * Runs a load as `who` on a client out of pipeline mode: `BEGIN`, the prologue, each staging table's COPY, the apply call,
 * `COMMIT`, each awaited. Before COMMIT is sent every failure rolled back (retry safe); after it, silence or a lost
 * connection is CommitUnknown.
 */
export const load = <I, O, K extends string, R extends string>(
	program: Load<I, O, K, R>,
	input: I,
	who: Principal<R>
): Effect.Effect<O, WriteError<K>, CopyDb | Deadline> =>
	Effect.gen(function* () {
		const session = yield* CopyDb
		const call = program.calls[who.role]
		const params = yield* encoded(call.encode(input))
		const streams = yield* Effect.forEach(program.stagingTables, (stagingTable) =>
			encoded(stagingTable.encode(input))
		)
		yield* factsOf(session)
		const prologue = yield* prologueParams(session, who, call.statement.advice)
		yield* notPast
		const out = yield* leased(session, (lease) =>
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** A document's outcome in a load: Applied, or Refused in pass `pass` with the refusal its own call would have met. */
export type DocumentOutcome<Ks extends RefusalKeys> =
	| { readonly tag: "Applied" }
	| {
			readonly tag: "Refused"
			readonly pass: number
			readonly refusal: RefusedFor<Ks> | DomainRefused | InputRefused
	  }

/**
 * A refused document's witness (the per-call write's error for its first broken law, kit.settled) as the error its own
 * call would have answered: a refusal of the program's with its violating keys (from the DETAIL, or read over the
 * document), a domain's (its constraint one of the login's domains'), or a caller pattern's. Any other witness is no
 * document's refusal and fails the load as the call would have failed.
 */
const documentRefusal = <I, Ks extends RefusalKeys>(
	session: Session,
	who: Principal<string, string>,
	program: Load<I, Ks, string, string>,
	document: I,
	witness: { readonly sqlstate: string; readonly constraint: string; readonly detail: string }
): Effect.Effect<RefusedFor<Ks> | DomainRefused | InputRefused, WriteError<Ks>, Deadline> => {
	const domain = Arr.findFirst(session.login.domains, (d) => d.constraint === witness.constraint)
	const failure: Failure = {
		tag: "Server",
		code: sqlStateOf(witness.sqlstate),
		target: Option.match(domain, {
			onNone: () => ({ tag: "Constraint", constraint: witness.constraint }),
			onSome: (d) => ({
				tag: "Domain",
				schema: d.schema,
				domain: d.domain,
				constraint: d.constraint
			})
		}),
		detail: witness.detail,
		message: `${witness.sqlstate} ${witness.constraint}`
	}
	return Effect.flip(
		failedWrite(session, who, program.refusals, program.patterns, failure, [document], false)
	).pipe(
		Effect.filterOrFail(
			(e): e is RefusedFor<Ks> | DomainRefused | InputRefused =>
				e._tag === "Refused" || e._tag === "DomainRefused" || e._tag === "InputRefused",
			(e) => e
		)
	)
}

/**
 * Runs a load of `documents` (each one call's input) as `who` on a client out of pipeline mode: `BEGIN`, the prologue,
 * each staging table's COPY of every document, the apply call, `COMMIT`, each awaited. Each document is Applied exactly
 * where its own call, run in document order, would have applied it, and otherwise Refused with that call's refusal
 * (`documentRefusal`, paired by its ordinal). Before COMMIT is sent every failure rolled back (retry safe), the whole
 * load refused; after it, silence or a lost connection is CommitUnknown.
 */
export const load = <I, Ks extends RefusalKeys, L extends string, R extends string, P extends L>(
	program: Load<I, Ks, L, R>,
	documents: ReadonlyArray<I>,
	who: Principal<P, NoInfer<R>>
): Effect.Effect<ReadonlyArray<DocumentOutcome<Ks>>, WriteError<Ks>, CopyDb<P> | Deadline> =>
	Effect.gen(function* () {
		const session = yield* CopyDb.of(who.login)
		const call = program.calls[who.role]
		const streams = yield* Effect.forEach(program.stagingTables, (stagingTable) =>
			encoded(stagingTable.encode(documents))
		)
		const facts = yield* factsOf(session)
		yield* admitDocuments(program.footprint, facts.lockShare, documents)
		const prologue = yield* prologueParams(session, who, call.statement.advice)
		yield* notPast
		const rows = yield* leased(session, (lease) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			Effect.gen(function* () {
				const c = lease.connection
				const beforeCommit = (
					ran: Ran
				): Effect.Effect<ReadonlyArray<Answer>, Unavailable | LoadEnded> =>
					ran.tag === "Answered"
						? Effect.succeed(ran.answers)
						: ran.tag === "Silent"
							? Effect.fail(
									unavailable("deadline", `${program.name} did not finish by the deadline`)
								)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
							: ran.failure.tag === "Lost"
								? Effect.fail(unavailable("connection", ran.failure.message))
								: Effect.fail(new LoadEnded({ failure: ran.failure, atCommit: false }))
				const [begun] = yield* Effect.flatMap(awaited(c.utility("BEGIN")), beforeCommit)
				if (begun?.command !== "BEGIN") {
					return yield* unavailable("server", `BEGIN answered ${begun?.command ?? "nothing"}`)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
							: ran.failure.tag !== "Server"
								? Effect.fail(unavailable("connection", sessionGone(ran.failure)))
								: Effect.fail(new LoadEnded({ failure: ran.failure, atCommit: false }))
				const opening = openCall(c, session.login.callGate, "write")
				yield* Effect.flatMap(waitAll([opening.begin, opening.gate], Duration.zero), beforeCommit)
				const begun = yield* Effect.promise(() => opening.begin)
				const gated = yield* Effect.promise(() => opening.gate)
				const opened = openedOf(begun, gated)
				if (opened.tag === "Violated") {
					return yield* unavailable("server", opened.detail)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				}
				yield* Effect.flatMap(
					awaited(c.statement(session.login.prologue.name, session.login.prologue.text, prologue)),
					beforeCommit
				)
				for (const [i, stagingTable] of program.stagingTables.entries()) {
					const chunks = streams[i] ?? []
					yield* Effect.flatMap(c.copyIn(stagingTable.copy, chunks).pipe(copied), beforeCommit)
				}
				const [applied] = yield* Effect.flatMap(
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					awaited(c.statement(call.statement.name, call.statement.text, params)),
=======
					awaited(c.statement(call.statement.name, call.statement.text, [])),
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
					awaited(c.statement(call.statement.name, call.statement.text, [])),
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
					awaited(c.statement(call.statement.name, call.statement.text, [])),
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
					awaited(c.statement(call.statement.name, call.statement.text, [])),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					beforeCommit
				)
				const committed = yield* awaited(c.utility("COMMIT"))
				switch (committed.tag) {
					case "Answered":
						return committed.answers[0]?.command === "COMMIT"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
							? yield* decoded(() => program.outcome(applied?.rows ?? []))
=======
							? (applied?.rows ?? [])
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
							? (applied?.rows ?? [])
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
							? (applied?.rows ?? [])
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
							? (applied?.rows ?? [])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
							: yield* unavailable("server", "COMMIT rolled back")
					case "Silent":
						return yield* new CommitUnknown({ retry: "never", phase: "deadline" })
					case "Failed":
						return yield* new LoadEnded({ failure: committed.failure, atCommit: true })
				}
			})
		).pipe(
			Effect.catchTag("LoadEnded", (ended) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				failedWrite(session, who, program.refusals, ended.failure, input, ended.atCommit)
			)
		)
		yield* renewLease(session)
		return out
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				failedWrite(
					session,
					who,
					program.refusals,
					program.patterns,
					ended.failure,
					documents,
					ended.atCommit
				)
			)
		)
		const outcomes = yield* decoded(() => kit.settled(documents.length, rows))
		return yield* Effect.forEach(Arr.zip(documents, outcomes), ([document, outcome]) =>
			outcome.tag === "Applied"
				? Effect.succeed<DocumentOutcome<Ks>>(outcome)
				: Effect.map(
						documentRefusal(session, who, program, document, outcome),
						(refusal): DocumentOutcome<Ks> => ({ tag: "Refused", pass: outcome.pass, refusal })
					)
		)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	})
