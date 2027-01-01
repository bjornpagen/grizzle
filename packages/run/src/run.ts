/**
 * The interpreter: runs each program case by its protocol (docs/generated-module.md section 5) over a Session, and
 * classifies every outcome into the case's error union. Its only SQL is the transaction-control words the protocols
 * name; every other statement is the generated module's.
 */
import { type Json, writeJson } from "@bjornpagen/grizzle-text/json"
import {
	Array as Arr,
	Cause,
	Data,
	Deferred,
	Duration,
	Effect,
	Exit,
	Option,
	Predicate,
	Record
} from "effect"
import { Deadline, remaining } from "#run/deadline.ts"
import { ringOf, type WakeService } from "#run/den-wake.ts"
import {
	CommitUnknown,
	DomainRefused,
	InputRefused,
	NotPermitted,
	OverShare,
	type ReadError,
	type RefusalKeys,
	type RefusedFor,
	type RefusedMap,
	Refused,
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
	StatementFailed,
	type StatementOutcome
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
	type Login,
	type Nest,
	type NonEmpty,
	type Page,
	type BidirectionalFrom,
	type PageCall,
	type PageForm,
	type PageFormTag,
	type PageRequest,
	type PlanAdviceMode,
	type PlanVerdict,
	type PageOf,
	type Param,
	type Principal,
	type Read,
	type Snapshot,
	type RoleSnapshot,
	type RefusalMap,
	type RefusalOf,
	type RoleRead,
	type Statement,
	type UtilityStatement,
	type StaleReason,
	type PatternInput,
	type Prepared,
	type Write,
	type ExpectedArm
} from "#run/program.ts"
import {
	CopyDb,
	handshakeFacts,
	type Lease,
	QueryDb,
	type ServerFacts,
	type Session,
	type Transport
} from "#run/session.ts"
import { type SqlState, SqlStateCode, sqlStateOf, sqlStateText } from "#run/sqlstate.ts"
import * as wire from "#run/wire.ts"

/** How a call's messages ended: every answer, the first failure, or nothing by the deadline and its grace. */
export type Ran =
	| { readonly tag: "Answered"; readonly answers: ReadonlyArray<Answer> }
	| { readonly tag: "Failed"; readonly failure: Failure; readonly at: number }
	| { readonly tag: "Silent" }

/** A statement that did not answer: failed inside its lease, so the client is destroyed before its failure is read. */
export class NotAnswered extends Data.TaggedError("NotAnswered")<{ readonly ran: Ran }> {}

/** A handshake or lease-registration statement that raised a fence or drift suspicion inside its lease. */
class HandshakeNotAnswered extends Data.TaggedError("HandshakeNotAnswered")<{
	readonly ran: Ran
}> {}

/** The first failure of settled messages that is not 25P02 (in failed transaction), else the first. */
const firstFailure = (settled: ReadonlyArray<StatementOutcome>): Ran => {
	const failures = Arr.flatMap(settled, (s, at) =>
		s.tag === "Failed" ? [{ failure: s.failure, at }] : []
	)
	const first = Arr.findFirst(
		failures,
		(f) => f.failure.tag !== "Server" || f.failure.code.tag !== SqlStateCode.InFailedSqlTransaction
	).pipe(Option.orElse(() => Arr.head(failures)))
	return Option.match(first, {
		onNone: (): Ran => ({
			tag: "Answered",
			answers: Arr.flatMap(settled, (s) => (s.tag === "Answered" ? [s.answer] : []))
		}),
		onSome: ({ failure, at }): Ran => ({ tag: "Failed", failure, at })
	})
}

/** Waits for every message until the deadline plus `grace`. */
const waitAll = (
	messages: ReadonlyArray<Promise<StatementOutcome>>,
	grace: Duration.Duration
): Effect.Effect<Ran, never, Deadline> =>
	Effect.flatMap(remaining, (left) =>
		Effect.forEach(messages, (m) => Effect.promise(() => m), {
			concurrency: "unbounded"
		}).pipe(
			Effect.map(firstFailure),
			Effect.timeoutOption(Duration.sum(left, grace)),
			Effect.map(Option.getOrElse((): Ran => ({ tag: "Silent" })))
		)
	)

const unavailable = (phase: Unavailable["phase"], detail: string): Unavailable =>
	new Unavailable({ retry: "safe", phase, detail })

export const encoded = <A>(e: Encoded<A>): Effect.Effect<A, InputRefused> =>
	e.tag === "Encoded" ? Effect.succeed(e.value) : Effect.fail(new InputRefused({ fault: e.fault }))

/**
 * Opening-prefix liveness bound on a recoverable `READ ONLY` `Warm` lease: `BEGIN`, `LOCK TABLE call_gate`, and
 * `prologue` are O(1) constant-time statements independent of query data size. If a `READ ONLY` `Warm` lease does not
 * answer its opening prefix within this bound while deadline remains, the socket is treated as stalled or half-open,
 * destroyed immediately, and recovered once via `Warm -> Fresh` rather than waiting for `idle_session_timeout` or the
 * full call SLA. Pipelined writes (`form === "write"`, `transactFresh`) never apply this bound because
 * `SELECT w__(...)` and `COMMIT` are already on the wire and cannot retry — aborting them at 500 ms would destroy a
 * live committing write and manufacture a false `CommitUnknown`.
 *
 * @limitKind measured
 * @owner the runtime's warm-lease liveness guard (packages/run/src/run.ts, `awaitWarmOpening`)
 * @unit milliseconds
 * @scope opening prefix (`BEGIN`, `LOCK TABLE call_gate`, `prologue`) of Round 1 on each recoverable `READ ONLY` `Warm` lease
 * @evidence PlanetScale PostgreSQL 19 Query Insights on `metis/prod` (`dqs0uzd4kguh`) and CloudWatch Logs Insights on
 *   `metis-prod-qti-b` across 351,470 post-roll requests, plus the live PostgreSQL 19 blackhole-proxy test in
 *   `test/pg/run/warm-reuse.test.ts`
 * @observed 2026-12-18T01:19Z-06:50Z (UTC)
 * @environment AWS ECS Fargate (`us-east-1`, Node 26, `pg` 8.23.1, 6 tasks) over direct port-5432 TLS 1.3 to
 *   PlanetScale PostgreSQL 19 (`PS_1280_AWS_ARM`, `us-east-1`, ~5 ms RTT)
 * @workload 3,462,328 `call_gate` locks and 3,462,288 `prologue` executions plus 351,470 HTTP requests at ~18 req/s
 *   aggregate concurrency
 * @result `call_gate` p50 0.013 ms, p99 0.109 ms, max 6.57 ms (0 errors); `prologue` p50 0.095 ms, p99 1.20 ms, max
 *   9.42 ms (0 errors); Node event-loop delay max 28.5 ms; cold TLS+SCRAM open 45-66 ms; a stalled warm socket hung
 *   24,850 ms until PostgreSQL `idle_session_timeout = 30,000 ms`
 * @decision 500 ms sits an order of magnitude above worst-case live opening (~21 ms server + RTT plus ~30 ms
 *   event-loop delay) so healthy warm sockets never trip, while bounding a blackholed warm socket plus fresh-open
 *   recovery well under 1 s instead of stalling 25-30 s for `idle_session_timeout` or 120 s for ALB timeout; larger
 *   values add tail latency on dead sockets, smaller values risk falsely destroying warm sockets during brief pauses
 * @revalidate another region or higher-RTT topology, a PostgreSQL or `pg` major upgrade, or observed false
 *   warm-opening timeouts on healthy sessions
 */
export const warmOpeningLivenessMillis = 500

/**
 * Upper bound on how long `exchanged` waits after a call's deadline expires for a `CancelRequest` (or Hyperdrive's
 * server-side statement timeout) to settle the pipeline with `57014`: capping `session.login.slaMillis` keeps a
 * silent or blackholed socket from doubling long-SLA logins (16-110 s) past their already-expired deadline.
 *
 * @limitKind provisional
 * @owner the runtime's transaction exchange (packages/run/src/run.ts, `exchanged`)
 * @unit milliseconds
 * @scope each post-deadline cancel wait in `exchanged`
 * @guards a silent or blackholed connection holding a timed-out call for an extra full `login.slaMillis` past its
 *   deadline
 * @measure measure p99.9 round-trip time from `CancelRequest` open to `57014` arrival on remote PostgreSQL under
 *   active query load and replace with `@limitKind measured`
 * @origin bounded ceiling so `Math.min(session.login.slaMillis, cancelGraceCeilingMillis)` caps long-SLA logins while
 *   preserving shorter SLAs
 * @recorded 2026-12-18
 */
export const cancelGraceCeilingMillis = 1_000

/**
 * Bounds `self` by the tighter of the caller's active `Deadline` and `login.slaMillis` from now, so no served call can
 * acquire a lease, wait for a socket answer, or set PostgreSQL's `statement_timeout` / `lock_timeout` past its login's
 * declared SLA.
 */
export const withinLogin = (login: {
	readonly slaMillis: number
}): (<A, E, R>(
	self: Effect.Effect<A, E, R>
) => Effect.Effect<A, E, Exclude<R, Deadline> | Deadline>) =>
	Deadline.clamp(Duration.millis(login.slaMillis))

/**
 * A Round-1 connection or opening-liveness failure on a `Warm` lease of a side-effect-free `READ ONLY` call, raised
 * before any query statement answered so `leasedReadOnly` destroys the warm socket and runs once on `acquireFresh`.
 */
class WarmRecoverable extends Data.TaggedError("WarmRecoverable")<{ readonly ran: Ran }> {}

/** What checking a `Warm` lease's O(1) opening prefix ended in before waiting on the full pipeline. */
type WarmOpening =
	| { readonly tag: "Live" }
	| { readonly tag: "Stalled" }
	| { readonly tag: "DeadlineExpired" }
	| { readonly tag: "Failed"; readonly failure: Failure; readonly at: number }

/**
 * Waits for a recoverable `READ ONLY` `Warm` lease's O(1) opening prefix (`BEGIN`, `LOCK TABLE call_gate`, `prologue`)
 * under the tighter of the remaining deadline and `warmOpeningLivenessMillis`. Once the prefix answers, the main
 * statement runs under the full clamped `Deadline`. Never invoked on pipelined writes (`transactFresh` /
 * `form === "write"`), which already sent `SELECT w__(...)` and `COMMIT` on the wire and cannot retry `Warm -> Fresh`.
 */
const awaitWarmOpening = (
	prefix: ReadonlyArray<Promise<StatementOutcome>>
): Effect.Effect<WarmOpening, never, Deadline> =>
	Effect.flatMap(remaining, (left) => {
		const liveness = Duration.millis(warmOpeningLivenessMillis)
		const cappedByDeadline = Duration.isLessThanOrEqualTo(left, liveness)
		const window = cappedByDeadline ? left : liveness
		return Effect.forEach(prefix, (m) => Effect.promise(() => m), {
			concurrency: "unbounded"
		}).pipe(
			Effect.map(firstFailure),
			Effect.timeoutOption(window),
			Effect.map(
				Option.match({
					onNone: (): WarmOpening =>
						cappedByDeadline ? { tag: "DeadlineExpired" } : { tag: "Stalled" },
					onSome: (ran): WarmOpening =>
						ran.tag === "Failed"
							? { tag: "Failed", failure: ran.failure, at: ran.at }
							: { tag: "Live" }
				})
			)
		)
	})

/** Whether `failure` is a transport drop or session end at `phase: "connection"`, never a server error or `25P04`. */
const isConnectionFailure = (failure: Failure): boolean =>
	failure.tag !== "Server" && endedPhase(failure) === "connection"

const warmStalledRan: Ran = {
	tag: "Failed",
	failure: {
		tag: "Lost",
		message: "warm session opening did not answer within liveness bound"
	},
	at: 0
}

/**
 * Acquires a lease via `acquire` within `session.login.slaMillis` (clamped against the caller's active `Deadline`),
 * runs `use`, and returns the lease clean only on success (destroyed on any failure or interruption).
 */
const leasedWith = <A, E, R>(
	session: { readonly login: { readonly slaMillis: number } },
	acquire: Effect.Effect<Lease, Unavailable>,
	use: (lease: Lease) => Effect.Effect<A, E, R>
): Effect.Effect<A, E | Unavailable, R | Deadline> =>
	withinLogin(session.login)(
		Effect.acquireUseRelease(
			waitWithin(acquire, "no connection was free by the deadline"),
			use,
			(lease, exit) => lease.release(Exit.isSuccess(exit) ? "clean" : "destroy")
		)
	)

/** Runs `use` on a leased connection, returned clean only when `use` succeeded, destroyed otherwise. */
export const leased = <A, E, R>(
	session: { readonly transport: Transport; readonly login: { readonly slaMillis: number } },
	use: (lease: Lease) => Effect.Effect<A, E, R>
): Effect.Effect<A, E | Unavailable, R | Deadline> =>
	leasedWith(session, session.transport.acquire, use)

/**
 * Runs a side-effect-free `READ ONLY` call on `transport.acquire`: when the lease is `Warm`, runs `runWarm` (which
 * may raise `WarmRecoverable` only on a Round-1 connection or opening-liveness failure before any statement answers);
 * when `Fresh`, runs `runFresh` (which cannot raise `WarmRecoverable`). On `WarmRecoverable`, `leasedWith` has
 * already destroyed the warm socket, and `runFresh` runs once on `transport.acquireFresh`. No loop, no counter, no
 * backoff, and `Fresh -> Fresh` is unrepresentable in the types.
 */
const leasedReadOnly = <A, E, R>(
	session: Session,
	runWarm: (lease: Lease) => Effect.Effect<A, E | WarmRecoverable, R>,
	runFresh: (lease: Lease) => Effect.Effect<A, E, R>
): Effect.Effect<A, E | Unavailable, R | Deadline> =>
	withinLogin(session.login)(
		leasedWith(session, session.transport.acquire, (lease) =>
			lease.origin === "Warm" ? runWarm(lease) : runFresh(lease)
		).pipe(
			Effect.catchIf(
				(e): e is WarmRecoverable => e instanceof WarmRecoverable,
				() =>
					notPast.pipe(
						Effect.andThen(leasedWith(session, session.transport.acquireFresh, runFresh))
					)
			)
		)
	)

/** Each caller keeps its own deadline, including while another call opens the session. */
export const waitWithin = <A, E>(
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
 * A deadlock (40P01) is prevented at compile time by the lock plan under READ COMMITTED (Analysis.Robust's
 * DeadlockFree, never SERIALIZABLE). If PostgreSQL still reports 40P01, the server already rolled the transaction back
 * cleanly, so the runtime annotates the current span, logs DeadlockDetected, and fails with a typed retry-safe
 * Unavailable instead of crashing the fiber with an untyped defect.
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
		case SqlStateCode.InvalidSchemaName:
		case SqlStateCode.InsufficientPrivilege:
		case SqlStateCode.UndefinedFunction:
		case SqlStateCode.UndefinedTable:
		case SqlStateCode.UndefinedColumn:
		case SqlStateCode.UndefinedObject:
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
		case SqlStateCode.OutcomeArmRefused:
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
		case SqlStateCode.SerializationFailure:
		case SqlStateCode.OutOfMemory:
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
 * Why a session ended or was lost: `25P04` (`transaction_timeout`) is always FATAL in PostgreSQL 19 yet is a
 * server-enforced deadline, never a connection drop.
 */
export const endedPhase = (
	failure:
		| { readonly tag: "Ended"; readonly code: SqlState; readonly message: string }
		| { readonly tag: "Lost"; readonly message: string }
): "deadline" | "connection" =>
	failure.tag === "Ended" && failure.code.tag === SqlStateCode.TransactionTimeout
		? "deadline"
		: "connection"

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
				switch (ran.tag) {
					case "Answered": {
						const cell = ran.answers[0]?.rows[0]?.[0]
						return Option.match(
							cell === undefined ? Option.none() : staleReasonOf(wire.text(cell)),
							{
								onNone: () =>
									Effect.die(wire.unreadable("the fence's diagnosis answers one stale reason")),
								onSome: (reason) => verdictOf(suspicion, reason)
							}
						)
					}
					case "Failed":
						return ran.failure.tag === "Server" &&
							(ran.failure.code.tag === SqlStateCode.InvalidSchemaName ||
								ran.failure.code.tag === SqlStateCode.UndefinedTable ||
								ran.failure.code.tag === SqlStateCode.UndefinedFunction)
							? Effect.fail(new Stale({ reason: "NotInstalled" }))
							: Effect.fail(
									unavailable(
										ran.failure.tag === "Server"
											? callClassOf(ran.failure.code) === "Timeout"
												? "deadline"
												: "server"
											: endedPhase(ran.failure),
										ran.failure.tag === "Server" ? ran.failure.message : sessionGone(ran.failure)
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
		return Effect.fail(unavailable(endedPhase(failure), sessionGone(failure)))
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
			new DomainRefused({
				schema: domain.value.schema,
				domain: domain.value.domain,
				constraint: domain.value.constraint
			})
		)
	}
	const suspicion = suspicionOf(session, failure)
	if (Option.isSome(suspicion)) {
		return diagnose(session, suspicion.value)
	}
	const detail = `${sqlStateText(code)}: ${failure.message}`
	switch (callClassOf(code)) {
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
			return Effect.annotateCurrentSpan({
				"grizzle.deadlock_free_breach": true,
				"grizzle.sqlstate": SqlStateCode.DeadlockDetected
			}).pipe(
				Effect.andThen(
					Effect.logError("DeadlockDetected", {
						sqlstate: SqlStateCode.DeadlockDetected,
						message: failure.message
					})
				),
				Effect.andThen(Effect.fail(unavailable("server", detail)))
			)
		case "Timeout":
			return Effect.fail(unavailable("deadline", detail))
		case "Fence":
		case "Drift":
		case "LockShare":
		case "Server":
			return code.tag === SqlStateCode.SerializationFailure
				? Effect.annotateCurrentSpan({ "grizzle.unexpected_40001": true }).pipe(
						Effect.andThen(
							Effect.logError("UnexpectedSerializationFailure", {
								sqlstate: SqlStateCode.SerializationFailure,
								message: failure.message
							})
						),
						Effect.andThen(
							Effect.fail(
								unavailable("server", `unexpected 40001 under READ COMMITTED: ${failure.message}`)
							)
						)
					)
				: Effect.fail(unavailable("server", detail))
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
}

/**
 * The Hyperdrive cache probe: read, bump, read, each in autocommit, in one pipeline. The same answer twice means the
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
						x.tag !== "Answered"
							? Effect.fail(unavailable("handshake", x.failure.message))
							: y.tag !== "Answered"
								? Effect.fail(unavailable("handshake", y.failure.message))
								: onlyCell(x.answer, "the cache probe's read") ===
									  onlyCell(y.answer, "the cache probe's read")
									? Effect.fail(
											unavailable(
												"cache",
												"the Hyperdrive binding caches reads; grizzle needs --caching-disabled"
											)
										)
									: Effect.void
				)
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
 * The cache probe on its own, for a deploy gate: fails Unavailable with phase `cache` when login `login`'s binding caches
 * reads (read, bump, read answered the same).
 */
export const probeCacheOf = <L extends string>(
	login: L
): Effect.Effect<void, Unavailable, QueryDb<L> | Deadline> =>
	Effect.gen(function* () {
		const session = yield* QueryDb.of(login)
		yield* withinLogin(session.login)(leased(session, (lease) => probeCache(session, lease)))
	})

const isHandshakeFailure = (error: unknown): error is Stale | EngineFault | Unavailable =>
	error instanceof Stale || error instanceof EngineFault || error instanceof Unavailable

const diagnoseHandshake = (
	session: Session,
	e: HandshakeNotAnswered
): Effect.Effect<never, Stale | EngineFault | Unavailable, Deadline> =>
	diagnose(
		session,
		e.ran.tag === "Failed"
			? Option.getOrElse(suspicionOf(session, e.ran.failure), (): Suspicion => ({
					tag: "Fenced"
				}))
			: { tag: "Fenced" }
	)

/** Waits for a Shared session's in-flight leader handshake within the follower's own deadline. */
const awaitHandshake = (
	answer: Deferred.Deferred<ServerFacts, Stale | EngineFault | Unavailable>
): Effect.Effect<ServerFacts, Stale | EngineFault | Unavailable, Deadline> =>
	waitWithin(Deferred.await(answer), "the handshake did not finish by the deadline")

/** The server's facts, read once per session; a changed mode is logged, never refusing or running plan verification in request servers. */
const factsOf = (
	session: Session
): Effect.Effect<ServerFacts, Stale | EngineFault | Unavailable, Deadline> =>
	Effect.suspend(() => {
		if (session.state.scope === "PerRequest") {
			const state = session.state
			if (state.facts.tag === "Known") {
				return Effect.succeed(state.facts.value)
			}
			return handshake(session).pipe(
				Effect.tap((facts) =>
					Effect.sync(() => {
						state.facts = { tag: "Known", value: facts }
					})
				)
			)
		}
		const state = session.state
		const learned = state.facts
		switch (learned.tag) {
			case "Known":
				return Effect.succeed(learned.value)
			case "Learning":
				return awaitHandshake(learned.answer)
			case "Unknown": {
				const answer = Deferred.makeUnsafe<ServerFacts, Stale | EngineFault | Unavailable>()
				state.facts = { tag: "Learning", answer }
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
						state.facts = Exit.isSuccess(exit)
							? { tag: "Known", value: exit.value }
							: { tag: "Unknown" }
						return Deferred.done(answer, settled)
					})
				)
			}
		}
	})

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
					return yield* new HandshakeNotAnswered({ ran })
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
 * Runs the cold handshake (`handshake`, optional Hyperdrive `cacheProbe`, `lease_binding`) on an already-open `lease`
 * so the caller's first transaction can reuse that same connection instead of opening a second TCP/TLS/SCRAM session.
 * A registered lease stands until fenced, so the session is validated first (the server's facts) and only then is the
 * lease registered; a refusal under the fence's SQLSTATE and constraint (or a drift code) raises `HandshakeNotAnswered`
 * so the caller destroys `lease` and runs `diagnose`. Plan verification is never started on request servers; build and
 * staged checks invoke {@link verifyPlans} or `grizzle verify` explicitly.
 */
const handshakeOn = (
	session: Session,
	lease: Lease
): Effect.Effect<ServerFacts, HandshakeNotAnswered | Unavailable, Deadline> =>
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
		}
		return facts
	})

/** Standalone cold handshake for callers that need `ServerFacts` without running a query transaction (`lockShare`, `load`). */
const handshake = (
	session: Session
): Effect.Effect<ServerFacts, Stale | EngineFault | Unavailable, Deadline> =>
	leased(session, (lease) => handshakeOn(session, lease)).pipe(
		Effect.catchTag("HandshakeNotAnswered", (e) => diagnoseHandshake(session, e))
	)

/**
 * Provides `ServerFacts` and an open `Lease` to a call: on a warm session (`Known`), leases directly as before; on a
 * cold session (`Unknown`), acquires one lease, runs `handshakeOn` on it, publishes `Known` (and wakes any waiting
 * `Shared` followers immediately), and runs the call on that exact same open connection.
 */
const withLeasedFacts = <A, E, R>(
	session: Session,
	mode: "ReadOnly" | "Write",
	runWarm: (facts: ServerFacts, lease: Lease) => Effect.Effect<A, E | WarmRecoverable, R>,
	runFresh: (facts: ServerFacts, lease: Lease) => Effect.Effect<A, E, R>
): Effect.Effect<A, E | Stale | EngineFault | Unavailable, R | Deadline> =>
	Effect.suspend(() => {
		const runKnown = (facts: ServerFacts) =>
			notPast.pipe(
				Effect.andThen(
					mode === "Write"
						? leased(session, (lease) => runFresh(facts, lease))
						: leasedReadOnly(
								session,
								(lease) => runWarm(facts, lease),
								(lease) => runFresh(facts, lease)
							)
				)
			)
		if (session.state.scope === "PerRequest") {
			const state = session.state
			if (state.facts.tag === "Known") {
				return runKnown(state.facts.value)
			}
			return leased(session, (lease) =>
				Effect.gen(function* () {
					const facts = yield* handshakeOn(session, lease)
					state.facts = { tag: "Known", value: facts }
					yield* notPast
					return yield* runFresh(facts, lease)
				})
			).pipe(
				Effect.catchIf(
					(e): e is HandshakeNotAnswered => e instanceof HandshakeNotAnswered,
					(e) => diagnoseHandshake(session, e)
				)
			)
		}
		const state = session.state
		const learned = state.facts
		switch (learned.tag) {
			case "Known":
				return runKnown(learned.value)
			case "Learning":
				return awaitHandshake(learned.answer).pipe(Effect.flatMap(runKnown))
			case "Unknown": {
				const answer = Deferred.makeUnsafe<ServerFacts, Stale | EngineFault | Unavailable>()
				state.facts = { tag: "Learning", answer }
				let handshakeSettled = false
				return leased(session, (lease) =>
					Effect.gen(function* () {
						const facts = yield* handshakeOn(session, lease)
						handshakeSettled = true
						state.facts = { tag: "Known", value: facts }
						yield* Deferred.done(answer, Exit.succeed(facts))
						yield* notPast
						return yield* runFresh(facts, lease)
					})
				).pipe(
					Effect.catchIf(
						(e): e is HandshakeNotAnswered => e instanceof HandshakeNotAnswered,
						(e) => diagnoseHandshake(session, e)
					),
					Effect.onExit((exit) => {
						if (!handshakeSettled) {
							const settled: Exit.Exit<ServerFacts, Stale | EngineFault | Unavailable> = Exit.fail(
								Exit.isFailure(exit)
									? exit.cause.pipe(
											Cause.findErrorOption,
											Option.filter(isHandshakeFailure),
											Option.getOrElse(() =>
												unavailable("handshake", "the handshake did not finish")
											)
										)
									: unavailable("handshake", "the handshake did not finish")
							)
							state.facts = { tag: "Unknown" }
							return Deferred.done(answer, settled)
						}
						return Effect.void
					})
				)
			}
		}
	})

/** One awaited message, as an Effect that never fails (its failure is a defect of the background work it serves). */
const sent = (message: () => Promise<StatementOutcome>): Effect.Effect<Answer> =>
	Effect.flatMap(Effect.promise(message), (outcome) =>
		outcome.tag === "Answered"
			? Effect.succeed(outcome.answer)
			: Effect.die(new StatementFailed({ failure: outcome.failure }))
	)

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

/** One awaited message whose failure is typed as a Failure, for savepoint-guarded verifier probes. */
const attempt = (message: () => Promise<StatementOutcome>): Effect.Effect<Answer, Failure> =>
	Effect.flatMap(Effect.promise(message), (outcome) =>
		outcome.tag === "Answered" ? Effect.succeed(outcome.answer) : Effect.fail(outcome.failure)
	)

/** The read roles a login enters by SET LOCAL ROLE, read off its frozen roles object. */
const verifyRolesOf = (roles: unknown): ReadonlyArray<string> => {
	if (!Predicate.isReadonlyObject(roles)) {
		return []
	}
	const out: Array<string> = []
	for (const value of Record.values(roles)) {
		if (Predicate.isReadonlyObject(value)) {
			const role = value["dbRole"]
			if (typeof role === "string" && role !== "") {
				out.push(role)
			}
		}
	}
	return out
}

/**
 * Maximum lock wait for one background plan-verifier case in milliseconds (`200` ms).
 *
 * @limitKind provisional
 * @owner background plan verifier (this module)
 * @unit milliseconds
 * @scope per-case `SET LOCAL lock_timeout` inside `verify()`
 * @guards preventing background plan verification from queuing behind or starving concurrent DDL migrations (`AccessExclusiveLock`)
 * @measure verify concurrent DDL `ALTER TABLE` succeeds while `verify()` runs across cases
 * @origin well below `grizzle migrate`'s minimum 1 s `--lock-wait` budget while allowing ordinary sub-millisecond reads
 * @recorded 2026-12-21
 */
const verifyLockTimeoutMillis = 200

/**
 * Maximum idle-in-transaction ceiling for one background plan-verifier case in milliseconds (`5_000` ms).
 *
 * @limitKind provisional
 * @owner background plan verifier (this module)
 * @unit milliseconds
 * @scope per-case `SET LOCAL idle_in_transaction_session_timeout` inside `verify()`
 * @guards ensuring a hard-killed serverless background task never leaves a backend holding `AccessShareLock` or `plan_verdict` locks for minutes
 * @measure verify terminated verifier socket releases locks within 5 s on PG19
 * @origin short enough to clear within a standard 10–30 s `--lock-wait` window, well above one single-case EXPLAIN
 * @recorded 2026-12-21
 */
const verifyIdleInTxTimeoutMillis = 5_000

type VerifyProbe =
	| { readonly tag: "Planned"; readonly json: string }
	| { readonly tag: "Skipped" }
	| { readonly tag: "LockBusy" }

const isLockUnavailable = (failure: Failure): boolean =>
	failure.tag === "Server" && failure.code.tag === SqlStateCode.LockNotAvailable

/**
 * The elected verifier: plans each case in its own short transaction (bounded `lock_timeout` and
 * `idle_in_transaction_session_timeout`), releasing the advisory lock, `plan_verdict` row locks, and every
 * planned table's `AccessShareLock` between cases so concurrent DDL migrations never stall behind a full pass;
 * yields immediately if a case meets `55P03` (`lock_not_available`).
 */
const verify = (session: Session, mode: ServerFacts["mode"]): Effect.Effect<void> => {
	const { verifier } = session.login
	const dbRoles = verifyRolesOf(session.login.roles)
	const candidates: ReadonlyArray<string> = Arr.isReadonlyArrayNonEmpty(dbRoles) ? dbRoles : [""]
	const planAs = (
		c: Connection,
		v: (typeof verifier.cases)[number],
		dbRole: string
	): Effect.Effect<VerifyProbe> =>
		Effect.gen(function* () {
			yield* sent(() => c.utility("SAVEPOINT grizzle__verify"))
			let prepared = false
			return yield* Effect.gen(function* () {
				if (dbRole !== "") {
					yield* attempt(() =>
						c.statement("", "SELECT pg_catalog.set_config('role', $1, true)", [dbRole])
					)
				}
				yield* attempt(() => c.utility(v.prepare))
				prepared = true
				const plan = yield* attempt(() => c.utility(v.explain[mode]))
				yield* attempt(() => c.utility(v.deallocate))
				prepared = false
				if (dbRole !== "") {
					yield* attempt(() => c.utility("RESET ROLE"))
				}
				const json = plan.rows[0]?.[0]
				return json === undefined
					? ({ tag: "Skipped" } satisfies VerifyProbe)
					: ({ tag: "Planned", json: wire.text(json) } satisfies VerifyProbe)
			}).pipe(
				Effect.matchEffect({
					onFailure: (failure) =>
						sent(() => c.utility("ROLLBACK TO SAVEPOINT grizzle__verify")).pipe(
							Effect.andThen(
								prepared
									? attempt(() => c.utility(v.deallocate)).pipe(
											Effect.asVoid,
											Effect.catch(() =>
												sent(() => c.utility("ROLLBACK TO SAVEPOINT grizzle__verify"))
											)
										)
									: Effect.void
							),
							Effect.andThen(sent(() => c.utility("RELEASE SAVEPOINT grizzle__verify"))),
							Effect.as<VerifyProbe>(
								isLockUnavailable(failure) ? { tag: "LockBusy" } : { tag: "Skipped" }
							)
						),
					onSuccess: (found) =>
						sent(() => c.utility("RELEASE SAVEPOINT grizzle__verify")).pipe(Effect.as(found))
				})
			)
		})
	const verifyOneCase = (
		c: Connection,
		v: (typeof verifier.cases)[number]
	): Effect.Effect<"continue" | "stop", Failure> =>
		Effect.gen(function* () {
			yield* sent(() => c.utility(beginOf.write))
			yield* sent(() =>
				c.utility(`SET LOCAL lock_timeout = '${String(verifyLockTimeoutMillis)}ms'`)
			)
			yield* sent(() =>
				c.utility(
					`SET LOCAL idle_in_transaction_session_timeout = '${String(verifyIdleInTxTimeoutMillis)}ms'`
				)
			)
			const won = yield* sent(() =>
				c.statement("", "SELECT pg_try_advisory_xact_lock($1::int8)", [verifier.lockKey])
			)
			const cell = won.rows[0]?.[0]
			if (cell === undefined || !wire.bool(cell)) {
				yield* sent(() => c.utility("COMMIT"))
				return "stop" as const
			}
			let probe: VerifyProbe = { tag: "Skipped" }
			for (const role of candidates) {
				probe = yield* planAs(c, v, role)
				if (probe.tag !== "Skipped") {
					break
				}
			}
			if (probe.tag === "LockBusy") {
				yield* sent(() => c.utility("ROLLBACK"))
				yield* Effect.logWarning("PlanAdviceVerifyYielded", {
					mode,
					statement: v.statement
				})
				return "stop" as const
			}
			if (probe.tag === "Skipped") {
				yield* sent(() => c.utility("COMMIT"))
				yield* Effect.logWarning("PlanAdviceVerifyCaseSkipped", {
					mode,
					statement: v.statement
				})
				return "continue" as const
			}
			const verdict = v.verdictOf(mode, probe.json)
			const recorded = yield* attempt(() =>
				c.statement(verifier.record.name, verifier.record.text, [
					mode,
					v.statement,
					verdict.tag,
					wire.arrayLiteral(notesOf(verdict))
				])
			).pipe(Effect.result)
			if (recorded._tag === "Failure") {
				yield* sent(() => c.utility("ROLLBACK"))
				if (isLockUnavailable(recorded.failure)) {
					yield* Effect.logWarning("PlanAdviceVerifyYielded", {
						mode,
						statement: v.statement
					})
					return "stop" as const
				}
				return yield* Effect.fail(recorded.failure)
			}
			yield* sent(() => c.utility("COMMIT"))
			return "continue" as const
		})
	const elected = (lease: Lease) =>
		Effect.gen(function* () {
			const c = lease.connection
			for (const v of verifier.cases) {
				const step = yield* verifyOneCase(c, v)
				if (step === "stop") {
					break
				}
			}
		})
	return Effect.acquireUseRelease(session.transport.acquire, elected, (lease) =>
		lease.release("destroy")
	).pipe(Effect.catchCause((cause) => Effect.logWarning("PlanAdviceVerifyFailed", cause)))
}

/**
 * Explicitly runs `login`'s plan-verification pass for build, deploy, and staged checks (never invoked automatically
 * on request-server cold starts): learns the server's `PlanAdviceMode` via handshake and records each case's verdict
 * in its own bounded short transaction.
 */
export const verifyPlans = <L extends string>(
	login: Login<L, unknown>
): Effect.Effect<void, Stale | EngineFault | Unavailable, QueryDb<L> | Deadline> =>
	Effect.gen(function* () {
		const session = yield* QueryDb.of(login.name)
		const facts = yield* factsOf(session)
		if (session.login.verifier.cases.length === 0) {
			return
		}
		yield* verify(session, facts.mode)
	})

/** Fails a call whose deadline has passed before anything is sent: nothing ran, so a retry is safe. */
const notPast: Effect.Effect<void, Unavailable, Deadline> = Effect.flatMap(remaining, (left) =>
	Duration.isZero(left)
		? Effect.fail(unavailable("deadline", "the deadline passed before the call was sent"))
		: Effect.void
)

/** The login's member, its contract id's 32 bytes: what the fence, the diagnosis and the lease each check it by. */
const memberOf = (session: Session): Uint8Array => Uint8Array.fromHex(session.login.contractId)

/**
 * The prologue's parameters: the role, the remaining deadline in whole milliseconds (at least 1), claims, the
 * statement's advice (only when the login's prologue declares a 5th parameter for AdviceOn), and the member.
 */
const prologueParams = (
	session: Session,
	who: Principal<string, string>,
	advice: string,
	mode: PlanAdviceMode
): Effect.Effect<ReadonlyArray<Param>, never, Deadline> =>
	Effect.map(remaining, (left) => {
		const timeout = String(Math.max(1, Math.floor(Duration.toMillis(left))))
		const member = memberOf(session)
		return session.login.prologue.params.length === 4
			? [who.dbRole, timeout, who.claims, member]
			: [who.dbRole, timeout, who.claims, mode === "On" ? advice : "", member]
	})

/** The position of COMMIT in a write's pipeline: BEGIN, the prologue, the call, COMMIT. */
const commitAt = 3

/**
 * A server that answered BEGIN or COMMIT with another command: a rollback by construction (the login holds no grant,
 * so nothing after a BEGIN that did not open a transaction could write), read as a protocol violation (08P01).
 */
export const protocolViolation = (message: string): Failure => ({
	tag: "Server",
	code: { tag: SqlStateCode.ProtocolViolation },
	target: { tag: "None" },
	detail: "",
	message
})

/**
 * One call's transaction in one pipeline: `begin`, the prologue, the statement, `COMMIT`. Past the deadline (whose
 * remainder the prologue gave the server as its timeouts) a direct connection asks the server to cancel; the runtime
 * then waits up to the login's SLA for the server's answer. A `BEGIN` that did not answer `BEGIN` is a failure before
 * anything else is read; the statements after it could not have run, as the login holds no grant of its own.
 */
/**
 * A call's transaction: a write (READ COMMITTED), a read (READ COMMITTED, read only), or a read at its snapshot
 * (REPEATABLE READ, read only), whose pipeline reads `pg_current_snapshot()` after the statement and before COMMIT,
 * so the rows and the snapshot come from one snapshot and no transaction commits between them.
 */
export type TxForm = "write" | "read" | "snapshot"

/**
 * Closed set of legal BEGIN statements: writes and plain reads are explicitly READ COMMITTED (immune to a server's
 * `default_transaction_isolation`), and snapshots are strictly REPEATABLE READ READ ONLY. SERIALIZABLE is
 * unrepresentable in this type.
 */
export type LegalBegin =
	| "BEGIN ISOLATION LEVEL READ COMMITTED"
	| "BEGIN ISOLATION LEVEL READ COMMITTED READ ONLY"
	| "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"

/** Each form's BEGIN, sent by openCall, verify and sql-tool. */
export const beginOf: { readonly [F in TxForm]: LegalBegin } = {
	write: "BEGIN ISOLATION LEVEL READ COMMITTED",
	read: "BEGIN ISOLATION LEVEL READ COMMITTED READ ONLY",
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
	readonly begin: Promise<StatementOutcome>
	readonly gate: Promise<StatementOutcome>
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
type Opened = { readonly tag: "Opened" } | { readonly tag: "Violated"; readonly detail: string }

/** An opening's answers read: BEGIN then LOCK TABLE, else a protocol violation before anything after them ran. */
const openedOf = (begin: Answer, gate: Answer): Opened =>
	begin.command !== "BEGIN"
		? { tag: "Violated", detail: `BEGIN answered ${begin.command}` }
		: gate.command !== "LOCK"
			? { tag: "Violated", detail: `the call gate answered ${gate.command}` }
			: { tag: "Opened" }

/** Reads one already-answered message's Answer, failing NotAnswered if it settled Failed. */
export const outcomeAnswer = (
	message: Promise<StatementOutcome>
): Effect.Effect<Answer, NotAnswered> =>
	Effect.flatMap(
		Effect.promise(() => message),
		(outcome) =>
			outcome.tag === "Answered"
				? Effect.succeed(outcome.answer)
				: Effect.fail(new NotAnswered({ ran: { tag: "Failed", failure: outcome.failure, at: 0 } }))
	)

/** Fails NotAnswered with a protocol violation unless an answered opening opened. */
export const opens = (opening: Opening): Effect.Effect<void, NotAnswered> =>
	Effect.flatMap(
		Effect.all([outcomeAnswer(opening.begin), outcomeAnswer(opening.gate)]),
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
 * server to cancel, and the runtime waits up to `Math.min(session.login.slaMillis, cancelGraceCeilingMillis)` for the
 * server's answer. A call's transaction and a watch hub's round trips wait alike.
 */
export const exchanged = (
	session: { readonly transport: Transport; readonly login: { readonly slaMillis: number } },
	connection: Connection,
	messages: ReadonlyArray<Promise<StatementOutcome>>
): Effect.Effect<Ran, never, Deadline> =>
	waitAll(messages, Duration.zero).pipe(
		Effect.filterOrElse(
			(first) => first.tag !== "Silent",
			() => {
				const graceMillis = Math.min(session.login.slaMillis, cancelGraceCeilingMillis)
				const wait = waitAll(messages, Duration.millis(graceMillis))
				if (session.transport.mode.tag !== "Direct" || connection.key.tag !== "Backend") {
					return wait
				}
				const cancel = session.transport.mode.cancel(connection.key.key)
				return cancel.pipe(
					Effect.forkScoped,
					Effect.andThen(Effect.yieldNow),
					Effect.andThen(wait),
					Effect.scoped
				)
			}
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
const tableCounters =
	"SELECT schemaname, relname, n_tup_ins::text, n_tup_upd::text, n_tup_del::text, seq_scan::text, (SELECT coalesce(json_agg(json_build_array(c.relname, pg_catalog.pg_stat_get_xact_numscans(c.oid)) ORDER BY c.relname), '[]') FROM pg_catalog.pg_index AS i JOIN pg_catalog.pg_class AS c ON c.oid = i.indexrelid WHERE i.indrelid = t.relid AND pg_catalog.pg_stat_get_xact_numscans(c.oid) > 0)::text FROM pg_catalog.pg_stat_xact_user_tables AS t WHERE n_tup_ins + n_tup_upd + n_tup_del + seq_scan + coalesce(idx_scan, 0) > 0 ORDER BY schemaname, relname"

/**
 * One transaction pipeline on `lease`. Only when `allowWarmRecovery` is `"Warm"` (strictly `READ ONLY` calls on their
 * first `Warm` lease, never `form === "write"` or `transactFresh`), checks the O(1) opening prefix under
 * `warmOpeningLivenessMillis` before waiting on the full clamped deadline and reports `PreAnswerConnection` so
 * `transactWarm` can destroy the socket and recover once on `acquireFresh`. Pipelined writes already have
 * `SELECT w__(...)` and `COMMIT` in flight on the wire and cannot recover `Warm -> Fresh`, so they always run under
 * `exchanged` for the full clamped `Deadline` and never trip a false 500 ms `CommitUnknown`.
 */
const transactAttempt = (
	session: Session,
	who: Principal<string, string>,
	form: TxForm,
	gate: Gate,
	statement: Statement,
	params: ReadonlyArray<Param>,
	end: TxEnd,
	facts: ServerFacts,
	lease: Lease,
	allowWarmRecovery: "Warm" | "Fresh"
): Effect.Effect<
	| { readonly tag: "Done"; readonly ran: Ran & { readonly tag: "Answered" } }
	| { readonly tag: "PreAnswerConnection"; readonly ran: Ran }
	| { readonly tag: "Unanswered"; readonly ran: Ran },
	Unavailable,
	Deadline
> =>
	Effect.gen(function* () {
		const prologue = yield* prologueParams(session, who, statement.advice, facts.mode)
		yield* notPast
		const c = lease.connection
		const p = session.login.prologue
		const last = end === "Commit" ? "COMMIT" : "ROLLBACK"
		const opening = openCall(c, session.login.callGate, form)
		const prologued = c.statement(p.name, p.text, prologue)
		const gated =
			gate.tag === "Gated" ? [c.statement(gate.statement.name, gate.statement.text, [])] : []
		const main =
			end === "Explain"
				? c.statement(
						`${statement.name}_explained`,
						`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${statement.text}`,
						params
					)
				: c.statement(statement.name, statement.text, params)
		const body = [
			prologued,
			...gated,
			main,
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
								if (b.tag !== "Answered") {
									return { tag: "Failed", failure: b.failure, at: 0 }
								}
								if (g.tag !== "Answered") {
									return { tag: "Failed", failure: g.failure, at: 0 }
								}
								if (closed.tag !== "Answered") {
									return { tag: "Failed", failure: closed.failure, at: 0 }
								}
								const opened = openedOf(b.answer, g.answer)
								return opened.tag === "Violated"
									? { tag: "Failed", failure: protocolViolation(opened.detail), at: 0 }
									: closed.answer.command !== last
										? {
												tag: "Failed",
												failure: protocolViolation(`${last} answered ${closed.answer.command}`),
												at: 0
											}
										: ungatedAnswers({ ...ran, answers: Arr.remove(ran.answers, 1) }, gate)
							}
						)
		if (allowWarmRecovery === "Warm" && form !== "write" && lease.origin === "Warm") {
			const opened = yield* awaitWarmOpening([opening.begin, opening.gate, prologued])
			if (opened.tag === "Stalled") {
				return { tag: "PreAnswerConnection", ran: warmStalledRan }
			}
			if (opened.tag === "Failed") {
				const failedRan: Ran = {
					tag: "Failed",
					failure: opened.failure,
					at: opened.at > 1 ? opened.at - 1 : 0
				}
				return isConnectionFailure(opened.failure)
					? { tag: "PreAnswerConnection", ran: failedRan }
					: { tag: "Unanswered", ran: failedRan }
			}
		}
		const ran = yield* exchanged(session, c, messages).pipe(Effect.flatMap(checked))
		if (ran.tag === "Answered") {
			return { tag: "Done", ran }
		}
		if (
			allowWarmRecovery === "Warm" &&
			form !== "write" &&
			ran.tag === "Failed" &&
			isConnectionFailure(ran.failure)
		) {
			const mainOutcome = yield* Effect.promise(() => main)
			if (mainOutcome.tag !== "Answered") {
				return { tag: "PreAnswerConnection", ran }
			}
		}
		return { tag: "Unanswered", ran }
	})

const transactFresh = (
	session: Session,
	who: Principal<string, string>,
	form: TxForm,
	gate: Gate,
	statement: Statement,
	params: ReadonlyArray<Param>,
	end: TxEnd,
	facts: ServerFacts,
	lease: Lease
): Effect.Effect<Ran & { readonly tag: "Answered" }, NotAnswered | Unavailable, Deadline> =>
	transactAttempt(session, who, form, gate, statement, params, end, facts, lease, "Fresh").pipe(
		Effect.flatMap((step) =>
			step.tag === "Done"
				? Effect.succeed(step.ran)
				: Effect.fail(new NotAnswered({ ran: step.ran }))
		)
	)

const transactWarm = (
	session: Session,
	who: Principal<string, string>,
	form: Exclude<TxForm, "write">,
	gate: Gate,
	statement: Statement,
	params: ReadonlyArray<Param>,
	end: TxEnd,
	facts: ServerFacts,
	lease: Lease
): Effect.Effect<
	Ran & { readonly tag: "Answered" },
	NotAnswered | WarmRecoverable | Unavailable,
	Deadline
> =>
	transactAttempt(session, who, form, gate, statement, params, end, facts, lease, "Warm").pipe(
		Effect.flatMap(
			(step): Effect.Effect<Ran & { readonly tag: "Answered" }, NotAnswered | WarmRecoverable> => {
				switch (step.tag) {
					case "Done":
						return Effect.succeed(step.ran)
					case "PreAnswerConnection":
						return Effect.fail(new WarmRecoverable({ ran: step.ran }))
					case "Unanswered":
						return Effect.fail(new NotAnswered({ ran: step.ran }))
				}
			}
		)
	)

export const transact = (
	session: Session,
	who: Principal<string, string>,
	form: TxForm,
	gate: Gate,
	statement: Statement,
	params: ReadonlyArray<Param>,
	end: TxEnd
): Effect.Effect<Ran, Stale | EngineFault | Unavailable, Deadline> =>
	withinLogin(session.login)(
		(form === "write"
			? withLeasedFacts(
					session,
					"Write",
					(facts, lease) =>
						transactFresh(session, who, form, gate, statement, params, end, facts, lease),
					(facts, lease) =>
						transactFresh(session, who, form, gate, statement, params, end, facts, lease)
				)
			: withLeasedFacts(
					session,
					"ReadOnly",
					(facts, lease) =>
						transactWarm(session, who, form, gate, statement, params, end, facts, lease),
					(facts, lease) =>
						transactFresh(session, who, form, gate, statement, params, end, facts, lease)
				)
		).pipe(Effect.catchTag("NotAnswered", (e) => Effect.succeed(e.ran)))
	)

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
	transact(session, who, form, gate, statement, params, end).pipe(
		Effect.flatMap((ran) => {
			switch (ran.tag) {
				case "Answered":
					return Effect.succeed(ran.answers)
				case "Failed":
					return unclaimed(session, patterns, ran.failure)
				case "Silent":
					return Effect.fail(
						unavailable("deadline", `${statement.name} did not answer by the deadline`)
					)
			}
		}),
		withinLogin(session.login)
	)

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

/** A generated codec threw: the module or the server broke the contract. A defect, never a caller's error. */
class GeneratedModuleDefect extends Data.TaggedError("GeneratedModuleDefect")<{
	readonly cause: string
}> {}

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

/**
 * A child statement still to run: the child, the level its nest is filled into, at the child's position, and its parent
 * rows (that level's rows, or a page's first `size` of them).
 */
interface Pending<I> {
	readonly child: Child<I>
	readonly parent: Filling
	readonly parents: ReadonlyArray<Cells>
	readonly at: number
}

/** A read's rows, each with its children's, and the answers after its last statement (the snapshot, the counters). */
interface ReadTree {
	readonly level: Level
	readonly tail: ReadonlyArray<Answer>
}

/**
 * A root of a call's statements: its name (a snapshot's body's, or the read's own), its statement over the root input
 * `X` (a read's input, a page's call), its children over the call's input `I`, and the rows of its statement its
 * children are sent as their parents (a read's every row; a page's first `size`, never the row past them its statement
 * reads to learn whether more follow).
 */
interface Root<X, I> {
	readonly name: string
	readonly prepared: Prepared<X>
	readonly children: ReadonlyArray<Child<I>>
	readonly parents: (rows: ReadonlyArray<Cells>) => ReadonlyArray<Cells>
}

/** Every row of a statement: a read's children's parents. */
const everyRow = (rows: ReadonlyArray<Cells>): ReadonlyArray<Cells> => rows

/** Each root's rows with its children's, each root's bound parameters, by the root's name, and the answers after the last statement. */
interface Forest {
	readonly levels: Levels
	readonly params: ReadonlyMap<string, ReadonlyArray<Param>>
	readonly tail: ReadonlyArray<Answer>
}

/** A statement as a round trip sent it: what it is for, and its outcome, read once the round trip answered. */
interface Sent<A> {
	readonly of: A
	readonly answer: Promise<StatementOutcome>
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
const readForest = <X, I>(
	session: Session,
	who: Principal<string, string>,
	roots: NonEmpty<Root<X, I>>,
	gate: Gate,
	patterns: ReadonlyArray<PatternInput>,
	rootInput: X,
	input: I,
	snapshot: boolean,
	end: "Commit" | "Measure"
): Effect.Effect<Forest, ReadError, Deadline> =>
	withinLogin(session.login)(
		Effect.gen(function* () {
			const bound = yield* Effect.forEach(roots, (root) =>
				Effect.map(encoded(root.prepared.encode(rootInput)), (values) => ({ root, values }))
			)
			const depth = Arr.reduce(roots, 0, (d, r) => Math.max(d, depthOf(r.children)))
			const last = end === "Commit" ? "COMMIT" : "ROLLBACK"
			const forestAttempt = (
				facts: ServerFacts,
				lease: Lease
			): Effect.Effect<
				| { readonly tag: "Forest"; readonly forest: Forest }
				| { readonly tag: "PreAnswerConnection"; readonly ran: Ran }
				| { readonly tag: "Unanswered"; readonly ran: Ran },
				InputRefused | Unavailable,
				Deadline
			> =>
				Effect.gen(function* () {
					const prologue = yield* prologueParams(
						session,
						who,
						roots[0].prepared.statement.advice,
						facts.mode
					)
					yield* notPast
					const c = lease.connection
					const closing = (): ReadonlyArray<Promise<StatementOutcome>> => [
						...(snapshot ? [c.utility(currentSnapshot)] : []),
						...(end === "Measure" ? [c.utility(tableCounters)] : []),
						c.utility(last)
					]
					const round = (messages: ReadonlyArray<Promise<StatementOutcome>>) =>
						Effect.flatMap(exchanged(session, c, messages), answered)
					const answerOf = outcomeAnswer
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
							advised:
								k === 0 || facts.mode === "Off" ? [] : [c.statement("", childAdvice, [s.advice])],
							sent: { of: root, answer: c.statement(s.name, s.text, values) } satisfies Sent<
								Root<X, I>
							>
						}
					})
					let closed = depth === 0 ? closing() : []
					const round1Messages = [
						opening.begin,
						opening.gate,
						prologued,
						...gated,
						...Arr.flatMap(sentRoots, (x) => [...x.advised, x.sent.answer]),
						...closed
					]
					if (lease.origin === "Warm") {
						const opened = yield* awaitWarmOpening([opening.begin, opening.gate, prologued])
						if (opened.tag === "Stalled") {
							return { tag: "PreAnswerConnection", ran: warmStalledRan }
						}
						if (opened.tag === "Failed") {
							const failedRan: Ran = { tag: "Failed", failure: opened.failure, at: opened.at }
							return isConnectionFailure(opened.failure)
								? { tag: "PreAnswerConnection", ran: failedRan }
								: { tag: "Unanswered", ran: failedRan }
						}
					}
					const round1 = yield* exchanged(session, c, round1Messages)
					if (round1.tag !== "Answered") {
						if (round1.tag === "Failed" && isConnectionFailure(round1.failure)) {
							const rootOutcomes = yield* Effect.forEach(
								sentRoots,
								({ sent: rootSent }) => Effect.promise(() => rootSent.answer),
								{ concurrency: "unbounded" }
							)
							const anyRootAnswered = Arr.some(rootOutcomes, (o) => o.tag === "Answered")
							if (!anyRootAnswered) {
								return { tag: "PreAnswerConnection", ran: round1 }
							}
						}
						return { tag: "Unanswered", ran: round1 }
					}
					const afterRound1 = yield* Effect.gen(function* () {
						yield* opens(opening)
						const filled = yield* Effect.forEach(sentRoots, ({ sent: rootSent }) =>
							Effect.map(answerOf(rootSent.answer), (a) => ({
								root: rootSent.of,
								filling: { rows: a.rows, kids: [] } satisfies Filling
							}))
						)
						let pending: ReadonlyArray<Pending<I>> = Arr.flatMap(filled, ({ root, filling }) =>
							Arr.map(root.children, (child, at) => ({
								child,
								parent: filling,
								parents: root.parents(filling.rows),
								at
							}))
						)
						for (let d = 1; d <= depth; d++) {
							const kids = yield* Effect.forEach(pending, (q) =>
								Effect.map(
									encoded(q.child.prepared.encode({ input, parents: q.parents })),
									(
										values
									): Sent<Pending<I>> & {
										readonly advised: ReadonlyArray<Promise<StatementOutcome>>
									} => {
										const s = q.child.prepared.statement
										return {
											advised:
												facts.mode === "Off" ? [] : [c.statement("", childAdvice, [s.advice])],
											of: q,
											answer: c.statement(s.name, s.text, values)
										}
									}
								)
							)
							closed = d === depth ? closing() : []
							yield* round([...Arr.flatMap(kids, (x) => [...x.advised, x.answer]), ...closed])
							const next: Array<Pending<I>> = []
							for (const { of: q, answer } of kids) {
								const rows = (yield* answerOf(answer)).rows
								const g = yield* decoded(() => kit.grouped(q.parents.length, rows))
								const level: Filling = { rows: g.rows, kids: [] }
								q.parent.kids[q.at] = { starts: g.starts, level }
								for (const [at, child] of q.child.children.entries()) {
									next.push({ child, parent: level, parents: level.rows, at })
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
						const params: ReadonlyMap<string, ReadonlyArray<Param>> = new Map(
							Arr.map(bound, ({ root, values }) => [root.name, values] as const)
						)
						return { tag: "Forest" as const, forest: { levels, params, tail } satisfies Forest }
					}).pipe(
						Effect.catchTag("NotAnswered", (e) =>
							Effect.succeed({ tag: "Unanswered" as const, ran: e.ran })
						)
					)
					return afterRound1
				})
			const runFresh = (
				facts: ServerFacts,
				lease: Lease
			): Effect.Effect<Forest, InputRefused | NotAnswered | Unavailable, Deadline> =>
				forestAttempt(facts, lease).pipe(
					Effect.flatMap((step) =>
						step.tag === "Forest"
							? Effect.succeed(step.forest)
							: Effect.fail(new NotAnswered({ ran: step.ran }))
					)
				)
			const runWarm = (
				facts: ServerFacts,
				lease: Lease
			): Effect.Effect<
				Forest,
				InputRefused | NotAnswered | WarmRecoverable | Unavailable,
				Deadline
			> =>
				forestAttempt(facts, lease).pipe(
					Effect.flatMap((step): Effect.Effect<Forest, NotAnswered | WarmRecoverable> => {
						switch (step.tag) {
							case "Forest":
								return Effect.succeed(step.forest)
							case "PreAnswerConnection":
								return Effect.fail(new WarmRecoverable({ ran: step.ran }))
							case "Unanswered":
								return Effect.fail(new NotAnswered({ ran: step.ran }))
						}
					})
				)
			const ran = yield* withLeasedFacts(session, "ReadOnly", runWarm, runFresh).pipe(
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
	)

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
			[{ name: "", prepared: program.prepared, children: program.children, parents: everyRow }],
			program.gate,
			program.patterns,
			input,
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

/**
 * Enforce each program's declared callers before acquiring a session, binding input or choosing
 * a role-specific statement. Different programs can read the same columns. The database grants
 * that let one run do not establish membership in the other's list of callers.
 */
export const requireCaller = (
	program: { readonly logins: ReadonlyArray<string>; readonly roles: ReadonlyArray<string> },
	who: Principal<string, string>
): Effect.Effect<void, NotPermitted> =>
	Arr.contains(program.logins, who.login) && Arr.contains(program.roles, who.role)
		? Effect.void
		: Effect.fail(new NotPermitted())

/** Runs a read as `who`. */
export const read = <I, O, L extends string, R extends string, P extends L>(
	program: Read<I, O, L, R> | RoleRead<I, O, L, R>,
	input: NoInfer<I>,
	who: Principal<P, NoInfer<R>>
): Effect.Effect<O, ReadError, QueryDb<P> | Deadline> =>
	Effect.gen(function* () {
		yield* requireCaller(program, who)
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

/**
 * Runs a read as `who` at its snapshot (REPEATABLE READ, read only): its output and the snapshot it was read at
 * (`pg_current_snapshot()`'s text, read in the same transaction after its last statement), so no transaction commits
 * between the rows and the snapshot. A watch's token is that snapshot.
 */
export const readAtSnapshot = <I, O, L extends string, R extends string, P extends L>(
	program: Read<I, O, L, R>,
	input: NoInfer<I>,
	who: Principal<P, NoInfer<R>>
): Effect.Effect<
	{ readonly out: O; readonly snapshot: string },
	ReadError,
	QueryDb<P> | Deadline
> =>
	Effect.gen(function* () {
		yield* requireCaller(program, who)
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
	program: Snapshot<I, O, L, R> | RoleSnapshot<I, O, L, R>,
	input: NoInfer<I>,
	who: Principal<P, NoInfer<R>>
): Effect.Effect<O, ReadError, QueryDb<P> | Deadline> =>
	Effect.gen(function* () {
		yield* requireCaller(program, who)
		const session = yield* QueryDb.of(who.login)
		const bodies = program.tag === "Snapshot" ? program.bodies : program.calls[who.role]
		const forest = yield* readForest(
			session,
			who,
			Arr.map(bodies, (body) => ({ ...body, parents: everyRow })),
			ungated,
			program.patterns,
			input,
			input,
			false,
			"Commit"
		)
		return yield* decoded(() => program.decode(forest.levels))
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

/**
 * A positioned page's start position, read off the exact parameters bound for its statement (program.ts: after the
 * input's parameters, the position, then the row limit), so the next cursor never drifts from the encoder's start.
 */
const positionParam = (params: ReadonlyMap<string, ReadonlyArray<Param>>): bigint => {
	const cell = Option.fromNullishOr(params.get("")).pipe(
		Option.flatMap((bound) => Arr.get(bound, bound.length - 2))
	)
	return Option.match(cell, {
		onNone: () => {
			throw wire.unreadable("a positioned page binds its start position before its row limit")
		},
		onSome: (param) => {
			if (typeof param !== "string") {
				throw wire.unreadable("a positioned page's start position is text")
			}
			return wire.int8(param)
		}
	})
}

const pagePrepared = <I, Row>(
	form: PageForm<I, Row>,
	from: BidirectionalFrom
): Prepared<PageCall<I>> => {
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
export const page = <
	I,
	Row,
	F extends PageFormTag,
	L extends string,
	R extends string,
	P extends L
>(
	program: Page<I, Row, F, L, R>,
	call: PageRequest<NoInfer<I>, F>,
	who: Principal<P, NoInfer<R>>
): Effect.Effect<PageOf<Row>, ReadError, QueryDb<P> | Deadline> =>
	Effect.gen(function* () {
		yield* requireCaller(program, who)
		const session = yield* QueryDb.of(who.login)
		const form: PageForm<I, Row> = program.form
		const prepared = pagePrepared(form, call.from)
		const forest = yield* readForest(
			session,
			who,
			[
				{
					name: "",
					prepared,
					children: program.children,
					parents: (rows) => rows.slice(0, call.size)
				}
			],
			program.gate,
			program.patterns,
			call,
			call.input,
			false,
			"Commit"
		)
		const level = kit.body(forest.levels, "", (l) => l)
		const rows = level.rows
		const kept = yield* decoded(() =>
			Arr.map(rows.slice(0, call.size), (row, n) => program.decode(row, n, level))
		)
		const backward = call.from.tag === "Last" || call.from.tag === "Before"
		const inOrder = backward ? Arr.reverse(kept) : kept
		const start =
			form.tag === "Positioned" ? yield* decoded(() => positionParam(forest.params)) : 0n
		const beyond: Edge =
			rows.length <= call.size
				? { tag: "End" }
				: form.tag === "Positioned"
					? { tag: "More", cursor: kit.nextPosition(start + BigInt(call.size) - 1n) }
					: edgeAt(inOrder, backward ? "first" : "last", form.cursorOf)
		const behind: Edge =
			form.tag === "Bidirectional" && (call.from.tag === "After" || call.from.tag === "Before")
				? edgeAt(inOrder, backward ? "last" : "first", form.cursorOf)
				: { tag: "End" }
		return backward
			? { rows: inOrder, before: beyond, after: behind }
			: { rows: inOrder, before: behind, after: beyond }
	})

/** Deduplicates violating keys across inputs by their canonical wire JSON, preserving first-seen order. */
const dedupeKeys = <Key>(
	keys: ReadonlyArray<Key>,
	keyJson: (key: Key) => Json
): ReadonlyArray<Key> => {
	if (keys.length <= 1) {
		return keys
	}
	const seen = new Set<string>()
	const out: Array<Key> = []
	for (const key of keys) {
		const id = writeJson(keyJson(key))
		if (!seen.has(id)) {
			seen.add(id)
			out.push(key)
		}
	}
	return out
}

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
	inputs: ReadonlyArray<I>,
	postCommit: boolean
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
	const w = refusal.violating
	if (w.tag === "Period" || w.tag === "Column") {
		return Effect.fail(
			new Refused<{ readonly constraint: K; readonly key: Ks[K] }>({
				constraint: refusal.id,
				violating: { tag: "NotReported" }
			})
		)
	}
	if (w.tag === "Detail") {
		return Effect.flatMap(
			decoded(() => w.decode(detail)),
			(keys) =>
				Arr.isReadonlyArrayNonEmpty(keys)
					? Effect.fail(refused(refusal.id, keys, refusal.keyJson))
					: Effect.die(wire.unreadable("the refused write's DETAIL names no violating key"))
		)
	}
	return Effect.gen(function* () {
		const readKeys = Effect.map(
			Effect.forEach(inputs, (input) =>
				Effect.gen(function* () {
					const params = yield* encoded(w.prepared.encode(input))
					const rows = yield* readRows(session, who, ungated, [], w.prepared.statement, params)
					return yield* decoded(() => Arr.map(rows, (row) => w.decode(row)))
				})
			),
			Arr.flatten
		)
		const keys = yield* postCommit
			? readKeys.pipe(
					Effect.catchTags({
						Unavailable: () => Effect.succeed<ReadonlyArray<Ks[K]>>([]),
						Stale: () => Effect.succeed<ReadonlyArray<Ks[K]>>([])
					})
				)
			: readKeys
		return yield* refused(refusal.id, dedupeKeys(keys, refusal.keyJson), refusal.keyJson)
	})
}

/**
 * Classifies a write or load failure: a lost or post-commit ended session is CommitUnknown, an ended session before
 * commit is Unavailable, a lock-share refusal (GZ005, DETAIL its entries) is OverShare, a table constraint refusal is
 * matched against `refusals`, and everything else falls through to `unclaimed`.
 */
const classifyWriteFailure = <I, Ks extends RefusalKeys>(
	session: Session,
	who: Principal<string, string>,
	refusals: ReadonlyArray<RefusalOf<I, Ks>>,
	patterns: ReadonlyArray<PatternInput>,
	failure: Failure,
	inputs: ReadonlyArray<I>,
	atCommit: boolean,
	postCommit: boolean
): Effect.Effect<never, WriteError<Ks>, Deadline> => {
	const settledUnknown = failure.tag === "Lost" || (failure.tag === "Ended" && atCommit)
	if (settledUnknown) {
		return Effect.fail(new CommitUnknown({ retry: "never", phase: endedPhase(failure) }))
	}
	if (failure.tag === "Ended") {
		return Effect.fail(unavailable(endedPhase(failure), sessionGone(failure)))
	}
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
		Arr.findFirst(
			refusals,
			(r) =>
				r.sqlstate === code.tag &&
				r.constraint === target.constraint &&
				(r.violating.tag !== "Period" || r.violating.schema === target.schema) &&
				(r.violating.tag !== "Column" ||
					(r.violating.schema === target.schema && r.violating.table === target.table))
		),
		{
			onNone: () => unclaimed(session, patterns, failure),
			onSome: (refusal) => refusedFor(session, who, refusal, failure.detail, inputs, postCommit)
		}
	)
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
): Effect.Effect<never, WriteError<Ks>, Deadline> =>
	classifyWriteFailure(session, who, refusals, patterns, failure, inputs, atCommit, false)

/**
 * The outcome a failed call answers as an expected constraint or pre-state outcome arm: a constraint violation whose
 * SQLSTATE and constraint name match a constraint-backed expected arm, or a pre-state outcome arm (`GZ006`) whose
 * `CONSTRAINT` names a declared pre-state arm, which rolled the call back whole. Any other failure stays a refusal or
 * a fault.
 */
export const expectedOf = <O>(
	expected: ReadonlyArray<ExpectedArm<O>>,
	failure: Failure
): Option.Option<O> => {
	if (failure.tag !== "Server") {
		return Option.none()
	}
	const target = failure.target
	if (target.tag !== "Constraint") {
		return Option.none()
	}
	return Option.map(
		Arr.findFirst(expected, (e) =>
			e.sqlstate === SqlStateCode.OutcomeArmRefused
				? failure.code.tag === SqlStateCode.OutcomeArmRefused && e.arm === target.constraint
				: e.sqlstate === failure.code.tag && e.constraint === target.constraint
		),
		(e) => e.answer
	)
}

/**
 * What a write or load does once its transaction committed, or may have (CommitUnknown): its program's flows rung on
 * the caller's `DenQueue` as the session's background work (den-wake.ts `ringOf`), so the ring never delays or fails
 * the call. A call that rolled back runs none: it made no work.
 */
const rungOnCommit = <W extends ReadonlyArray<string>>(
	session: Session,
	wakes: W
): Effect.Effect<Effect.Effect<void>, never, WakeService<W>> =>
	Effect.map(
		ringOf(wakes),
		Option.match({
			onNone: () => Effect.void,
			onSome: (ring) => Effect.suspend(() => session.transport.background(ring))
		})
	)

/**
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
	W extends ReadonlyArray<string>,
	P extends L
>(
	program: Write<I, O, Ks, L, R, W>,
	input: NoInfer<I>,
	who: Principal<P, NoInfer<R>>
): Effect.Effect<O, WriteError<Ks>, QueryDb<P> | Deadline | WakeService<W>> =>
	Effect.gen(function* () {
		yield* requireCaller(program, who)
		const session = yield* QueryDb.of(who.login)
		return yield* withinLogin(session.login)(
			Effect.gen(function* () {
				const call = program.calls[who.role]
				const params = yield* encoded(call.encode(input))
				const rung = yield* rungOnCommit(session, program.wakes)
				if (session.state.facts.tag === "Known") {
					yield* admit(program.footprint, session.state.facts.value.lockShare, input)
				}
				const runWrite = (
					facts: ServerFacts,
					lease: Lease
				): Effect.Effect<
					Ran & { readonly tag: "Answered" },
					OverShare | NotAnswered | Unavailable,
					Deadline
				> =>
					admit(program.footprint, facts.lockShare, input).pipe(
						Effect.andThen(
							transactFresh(
								session,
								who,
								"write",
								ungated,
								call.statement,
								params,
								"Commit",
								facts,
								lease
							)
						)
					)
				const ran = yield* withLeasedFacts(session, "Write", runWrite, runWrite).pipe(
					Effect.catchTag("NotAnswered", (e) => Effect.succeed(e.ran))
				)
				switch (ran.tag) {
					case "Answered": {
						yield* rung
						const rows = ran.answers[2]?.rows ?? []
						const out = yield* decoded(() => program.outcome(rows))
						return out
					}
					case "Failed": {
						const met = expectedOf(program.expected, ran.failure)
						if (Option.isSome(met)) {
							return met.value
						}
						return yield* failedWrite(
							session,
							who,
							program.refusals,
							program.patterns,
							ran.failure,
							[input],
							ran.at === commitAt
						).pipe(Effect.tapErrorTag("CommitUnknown", () => rung))
					}
					case "Silent":
						yield* rung
						return yield* new CommitUnknown({ retry: "never", phase: "deadline" })
				}
			})
		)
	})

/** A transaction's share of the server's lock table, as the session's handshake read it: what `pack` packs a batch to. */
export const lockShare = <L extends string>(
	login: L
): Effect.Effect<number, Stale | EngineFault | Unavailable, QueryDb<L> | Deadline> =>
	Effect.flatMap(QueryDb.of(login), (session) =>
		factsOf(session).pipe(
			Effect.map((facts) => facts.lockShare),
			withinLogin(session.login)
		)
	)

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

/**
 * A load's server failure, carried out of its lease so the lease is given back (destroyed) before the failure is read:
 * a diagnosis or a violating rows' read leases a connection of its own, and a load's pool may hold only one.
 */
class LoadEnded extends Data.TaggedError("LoadEnded")<{
	readonly failure: Failure
	readonly atCommit: boolean
}> {}

/**
 * A document's outcome in a load: Applied; Refused in pass `pass` with the refusal its own call would have met; or
 * Expected in pass `pass`, its own call having met one of the load's expected keys, with that key's answer.
 */
export type DocumentOutcome<Ks extends RefusalKeys, A> =
	| { readonly tag: "Applied" }
	| {
			readonly tag: "Refused"
			readonly pass: number
			readonly refusal: RefusedFor<Ks> | DomainRefused | InputRefused
	  }
	| { readonly tag: "Expected"; readonly pass: number; readonly answer: A }

/**
 * A load's outcome: committed, with each document's outcome in document order, or an expected arm's answer, the apply
 * call having raised that key's unique violation, which rolled the whole load back (no arm is named `committed`).
 */
export type LoadOutcome<Ks extends RefusalKeys, A> =
	| { readonly tag: "committed"; readonly documents: ReadonlyArray<DocumentOutcome<Ks, A>> }
	| A

/**
 * A refused document's witness (the per-call write's error for its first broken law, kit.settled) as the error its own
 * call, over the load's scalars and that document, would have answered: a refusal of the program's with its violating
 * keys (from the DETAIL, or read over the call's input), a domain's (its constraint one of the login's domains'), or a
 * caller pattern's. Any other witness is no document's refusal and fails the load as the call would have failed.
 */
const documentRefusal = <S, D, A, Ks extends RefusalKeys>(
	session: Session,
	who: Principal<string, string>,
	program: Load<S, D, A, Ks, string, string, ReadonlyArray<string>>,
	failure: Failure,
	input: S & D
): Effect.Effect<RefusedFor<Ks> | DomainRefused | InputRefused, WriteError<Ks>, Deadline> =>
	Effect.flip(
		classifyWriteFailure(
			session,
			who,
			program.refusals,
			program.patterns,
			failure,
			[input],
			false,
			true
		)
	).pipe(
		Effect.filterOrFail(
			(e): e is RefusedFor<Ks> | DomainRefused | InputRefused =>
				e._tag === "Refused" || e._tag === "DomainRefused" || e._tag === "InputRefused",
			(e) => e
		)
	)

/**
 * A settled document's witness as the server failure its own call would have raised. A domain witness carries its
 * exact `(schema, domain, constraint)` triple so `unclaimed` matches all three against `session.login.domains`, never
 * conflating same-named constraints across domains or between a table and a domain.
 */
const witnessFailure = (witness: {
	readonly sqlstate: string
	readonly schema: string
	readonly domain: string
	readonly constraint: string
	readonly detail: string
}): Failure => ({
	tag: "Server",
	code: sqlStateOf(witness.sqlstate),
	target:
		witness.schema !== "" && witness.domain !== ""
			? {
					tag: "Domain",
					schema: witness.schema,
					domain: witness.domain,
					constraint: witness.constraint
				}
			: { tag: "Constraint", schema: witness.schema, table: "", constraint: witness.constraint },
	detail: witness.detail,
	message: `${witness.sqlstate} ${witness.constraint}`
})

/**
 * Runs a load as `who` on a client out of pipeline mode: `BEGIN`, the prologue, each staging table's COPY of every
 * document, the apply call binding `params` once, `COMMIT`, each awaited. Each document is Applied exactly where its own
 * call (over `params` and that document), run in document order, would have applied it; otherwise it is Expected, where
 * that call met an expected key, or Refused with that call's refusal (paired by its ordinal). An expected key's
 * violation the apply call raises rolls the whole load back and answers its arm. Before COMMIT is sent every failure
 * rolled back (retry safe), the whole load refused; after it, silence or a lost connection is CommitUnknown.
 */
export const load = <
	S,
	D,
	A,
	Ks extends RefusalKeys,
	L extends string,
	R extends string,
	W extends ReadonlyArray<string>,
	P extends L
>(
	program: Load<S, D, A, Ks, L, R, W>,
	params: NoInfer<S>,
	documents: ReadonlyArray<NoInfer<D>>,
	who: Principal<P, NoInfer<R>>
): Effect.Effect<LoadOutcome<Ks, A>, WriteError<Ks>, CopyDb<P> | Deadline | WakeService<W>> =>
	Effect.gen(function* () {
		yield* requireCaller(program, who)
		const session = yield* CopyDb.of(who.login)
		return yield* withinLogin(session.login)(
			Effect.gen(function* () {
				const call = program.calls[who.role]
				const bound = yield* encoded(call.encode(params))
				const rung = yield* rungOnCommit(session, program.wakes)
				const streams = yield* Effect.forEach(program.stagingTables, (stagingTable) =>
					encoded(stagingTable.encode(documents))
				)
				const facts = yield* factsOf(session)
				yield* admitDocuments(program.footprint, facts.lockShare, documents)
				const prologue = yield* prologueParams(session, who, call.statement.advice, facts.mode)
				yield* notPast
				const ran = yield* leased(session, (lease) =>
					Effect.gen(function* () {
						const c = lease.connection
						const beforeCommit = (
							outcome: Ran
						): Effect.Effect<ReadonlyArray<Answer>, Unavailable | LoadEnded> =>
							outcome.tag === "Answered"
								? Effect.succeed(outcome.answers)
								: outcome.tag === "Silent"
									? Effect.fail(
											unavailable("deadline", `${program.name} did not finish by the deadline`)
										)
									: outcome.failure.tag !== "Server"
										? Effect.fail(
												unavailable(endedPhase(outcome.failure), sessionGone(outcome.failure))
											)
										: Effect.fail(new LoadEnded({ failure: outcome.failure, atCommit: false }))
						const [begun] = yield* Effect.flatMap(
							exchanged(session, c, [c.utility(beginOf.write)]),
							beforeCommit
						)
						if (begun?.command !== "BEGIN") {
							return yield* unavailable("server", `BEGIN answered ${begun?.command ?? "nothing"}`)
						}
						const [gated] = yield* Effect.flatMap(
							exchanged(session, c, [c.utility(session.login.callGate.utility)]),
							beforeCommit
						)
						if (gated?.command !== "LOCK") {
							return yield* unavailable(
								"server",
								`the call gate answered ${gated?.command ?? "nothing"}`
							)
						}
						yield* Effect.flatMap(
							exchanged(session, c, [
								c.statement(session.login.prologue.name, session.login.prologue.text, prologue)
							]),
							beforeCommit
						)
						for (const [i, stagingTable] of program.stagingTables.entries()) {
							const chunks = streams[i] ?? []
							yield* Effect.flatMap(c.copyIn(stagingTable.copy, chunks).pipe(copied), beforeCommit)
						}
						const [applied] = yield* Effect.flatMap(
							exchanged(session, c, [c.statement(call.statement.name, call.statement.text, bound)]),
							beforeCommit
						)
						const committed = yield* exchanged(session, c, [c.utility("COMMIT")])
						switch (committed.tag) {
							case "Answered":
								return committed.answers[0]?.command === "COMMIT"
									? (applied?.rows ?? [])
									: yield* unavailable("server", "COMMIT rolled back")
							case "Silent":
								return yield* new CommitUnknown({ retry: "never", phase: "deadline" })
							case "Failed":
								return yield* new LoadEnded({ failure: committed.failure, atCommit: true })
						}
					}).pipe(Effect.map((rows) => ({ tag: "Settled" as const, rows })))
				).pipe(
					Effect.catchTag("LoadEnded", (ended) =>
						Option.match(expectedOf(program.expected, ended.failure), {
							onSome: (answer) => Effect.succeed({ tag: "Expected" as const, answer }),
							onNone: () =>
								failedWrite(
									session,
									who,
									program.refusals,
									program.patterns,
									ended.failure,
									Arr.map(documents, (document) => ({ ...params, ...document })),
									ended.atCommit
								)
						})
					),
					Effect.tapErrorTag("CommitUnknown", () => rung)
				)
				if (ran.tag === "Expected") {
					return ran.answer
				}
				yield* rung
				const outcomes = yield* decoded(() => kit.settled(documents.length, ran.rows))
				const settled = yield* Effect.forEach(
					Arr.zip(documents, outcomes),
					([document, outcome]): Effect.Effect<
						DocumentOutcome<Ks, A>,
						WriteError<Ks>,
						Deadline
					> => {
						if (outcome.tag === "Applied") {
							return Effect.succeed(outcome)
						}
						const failure = witnessFailure(outcome)
						return Option.match(expectedOf(program.expected, failure), {
							onSome: (answer) => Effect.succeed({ tag: "Expected", pass: outcome.pass, answer }),
							onNone: () =>
								Effect.map(
									documentRefusal(session, who, program, failure, { ...params, ...document }),
									(refusal) => ({ tag: "Refused", pass: outcome.pass, refusal })
								)
						})
					}
				)
				return { tag: "committed" as const, documents: settled }
			})
		)
	})
