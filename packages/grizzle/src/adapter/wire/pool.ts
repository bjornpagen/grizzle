/**
 * A login's session pool: the driver's Pool over the sessions of wire/session.ts, with the lease that hands a Db's
 * transaction one session at a time.
 *
 * The driver's own Pool, its most sessions derived from the login's `connections` (SessionBounds). A kept pool keeps every session it opened
 * for its life: it is built with an idle timeout of 0, pg's "never" (types/driver.ts PgPoolConfig), so no session is
 * closed for being idle, and a session's cold cost, its connection and its first plan of each statement, is paid once
 * in the pool's life, never again after a pause between requests. A closing pool (types/layer.ts ClosingPool) is
 * closed once idle for its server's reap window, which its first lease reads (see Reap below) and pg's Pool is told, as
 * its idle timeout, before any session is released, and the pool, as it is made, is handed to the caller's `attach`, the hook of a platform that freezes its process between requests (Vercel's attachDatabasePool),
 * which keeps the process up past each release until its idle sessions have closed. It opens no session before a lease asks for one,
 * and hands a lease the idle session released last (pg-pool's idle list is a stack), so one request at a time runs on
 * one session. A session leaves the pool only once it is not open or the pool ends (Release). The
 * wait for a session is the lease's own: its ask takes one of the pool's `max`
 * permits, or waits for one in order, before pg's Pool is asked for a client, and the permit is held until pg has
 * that client back, so pg's Pool always has an idle client or room and never keeps a lease waiting for one, holding
 * an ask only for the turn it takes to hand an idle client over. The lease waits, interruptibly, only for its ask to
 * settle or for its call's deadline (adapter/deadline.ts), whichever comes first: past the deadline its ask is
 * withdrawn, AcquireTimedOut at the stage it stood at. A permit and a client move between the
 * ask, pg's callback and the lease only in plain synchronous code, so no interruption at any step can drop one. A
 * wait that is interrupted leaves nothing behind: a connection still being opened for a lease that left is cut
 * (cutAttempt), and a client that arrives for it is closed, never kept idle (no lease took it, so none read its reap
 * window, and a closing pool would keep it idle for good, holding a session of the login's limit), and its permit comes
 * back with it. A lease of an ended pool is refused with LayerReleased, before pg is
 * asked for a client. A startup the server refused because the login's role held all the sessions its CONNECTION LIMIT
 * admits (53300 raised in InitializeSessionUserId), with nothing of the caller's sent, fails no lease: its ask keeps
 * its permit, waits a while drawn from that attempt's own latency (coolingWait), and asks again, as long as its lease
 * waits; PostgreSQL counts a starting backend before it checks the limit, and a backend until it has exited, so such a
 * refusal may meet a moment's count, and another process's sessions free as theirs end. A session that is not open (wire/session.ts SessionState) is released with an error, so pg's
 * Pool closes it instead of keeping it, and is counted out of the pool before its permit admits another lease: one
 * retired or ended, and one whose last ReadyForQuery reported a transaction, whatever ended its lease (an interruption
 * or a defect between two flights of a transaction among them), whose transaction the server rolls back as the
 * backend exits. So every session a lease takes stands in no transaction.
 *
 * Release. The pool ends when the scope it was built in closes (a DbLayer's): pg's Pool ends, writing a Terminate to
 * each idle session; the socket of every client still connecting, handed to a lease or leased is destroyed at once;
 * every lease still waiting is refused with LayerReleased, whether queued for a permit or asking pg's Pool, which
 * drops the asks it queued for an idle client when it ends and so would never answer them; and the release returns
 * once the server has closed every other connection, which it does only once that session's backend has exited, its
 * temporary relations dropped and the backend out of the database's (makePool), so the database can be dropped at
 * once. That wait has no deadline: interrupting the release ends it, every connection still open destroyed.
 *
 * Reap. A session idle past its server's reap window (wire/reap.ts) may have been ended by its server unseen, as a
 * server ends a frozen client's session, so a lease that takes one probes it first: it reads the window again, one round
 * trip, before the caller's first statement. A dead session fails the read, is closed, and the lease takes another, a
 * new connection once none idle is left, so the caller's statements go out on a session its server answered, and a
 * write never answers commitUnknown for a session that was already gone. A session's first lease reads its window, a
 * round trip of the cold path beside its connection's; a lease of a session silent for less than its window sends
 * nothing more, so a warm call pays no probe.
 *
 * Silence is measured from the moment a lease last took the session, which precedes everything that lease sent and
 * read, so it never undercounts the server's own reckoning, on both of the clocks Effect's Clock reads, the larger
 * reading kept. Its monotonic time is process.hrtime, CLOCK_MONOTONIC (libuv uv_hrtime), which counts no time a
 * suspended Linux system spends asleep, where CLOCK_BOOTTIME, which Node does not offer, does (clock_gettime(2):
 * CLOCK_MONOTONIC "does not count time that the system is suspended"); and a Firecracker microVM paused and resumed
 * continues its guest's clocks from the pause, its wall clock until the guest sets it again (firecracker
 * docs/snapshotting/snapshot-support.md: "the wall-clock should be updated to the current time, on the guest-side").
 * Its current time is Date.now, that wall clock, which a time sync steps forward after a freeze. A process frozen while
 * its machine runs sees both advance. So the larger of the two readings sees a freeze whichever clock does; its one cost
 * is a probe nothing needed, after the wall clock jumps forward, and a freeze no clock of the process counted goes
 * unseen, as it would by any clock of the process.
 */
import { Array as Arr, Cause, Clock, Data, Deferred, Effect, Exit, Option, Result } from "effect"
import type { Scope } from "effect"
import { type Deadline, passed, type Sla, transactionTimeoutOf } from "#adapter/deadline.ts"
import { AdviceUnloaded, StaleSnapshot } from "#adapter/errors/execution.ts"
import {
	type AcquireRefusal,
	AcquireTimedOut,
	Behind,
	ConnectionClosed,
	LayerReleased,
	type LeaseStage,
	Migrated,
	Migrating,
	NoCancelKey,
	SealAhead,
	SealBehind,
	SealUnplaced,
	type ServerError,
	StartupRefused
} from "#adapter/errors/failures.ts"
import { ownServices, type Runner } from "#adapter/services.ts"
import type {
	AttachedPool,
	PgClient,
	PgPool,
	PgPoolClient,
	PgSocket,
	PoolAnswer
} from "#adapter/types/driver.ts"
import {
	type ApartAnswer,
	type ApartFailure,
	type BatchOutcome,
	byDeadline,
	oneShotStatement,
	rowsAlone,
	runApart,
	sentAnswer,
	transitionRead
} from "#adapter/wire/batch.ts"
import { type ReapWindow, reapWindowRow } from "#adapter/wire/reap.ts"
import {
	type AttemptServices,
	attemptFailure,
	closedAll,
	coolingWait,
	destroyWire,
	type Handshakes,
	type LoginConnection,
	type SealedSession,
	type Session,
	type ControlTexts,
	type SessionSecret,
	type SessionSpec,
	sessionSecret,
	sessionClient,
	terminated
} from "#adapter/wire/session.ts"
import { settleOver } from "#adapter/wire/settle.ts"
import type { EmittedText, OutputRows } from "#compiler/plan/common.ts"
import { defect, sqlstates } from "#compiler/plan/runtime.ts"
import type { Sla as LoginSla, ServedSeal, ServedSession } from "#compiler/plan/serve.ts"

/** The moment a lease took a session, on each of the process's clocks (see the header's Reap). */
interface Taken {
	readonly monotonic: bigint
	readonly wall: number
}

const nanosPerMillisecond = 1_000_000

/** Now, on both clocks. */
const takenNow: Effect.Effect<Taken> = Effect.map(
	Effect.all([Clock.monotonicTimeNanos, Clock.currentTimeMillis]),
	([monotonic, wall]) => ({ monotonic, wall })
)

/** The milliseconds from `taken` to `now`, the larger of the two clocks' readings. */
const silentBetween = (taken: Taken, now: Taken): number =>
	Math.max(Number(now.monotonic - taken.monotonic) / nanosPerMillisecond, now.wall - taken.wall)

/** A session's reap window, read from its server, its seal's secret (firstRead), and the moment a lease last took it. */
interface Reaping extends Opened {
	readonly taken: Taken
}

/**
 * The reap window of `session`, read over it by its served file's statement (ControlTexts reapWindow), alone in its
 * flight: its answer is also the proof the session's server still holds it, and a dead session fails it as its
 * connection fails, with nothing of a caller's sent. None where the server answers anything but its one row of four
 * settings, which the lease that read it refuses as a defect (leaseWith): every PostgreSQL 19 server reports each
 * setting it reads.
 */
const readWindow = (
	session: Session,
	deadline: Deadline,
	transactionTimeout: Sla
): Effect.Effect<Option.Option<ReapWindow>, ApartFailure | ServerError | AcquireTimedOut> =>
	Effect.map(
		byDeadline(
			deadline,
			transactionTimeout,
			(expiry) => rowsAlone(session, oneShotStatement(session.controls.reapWindow, []), expiry),
			sealTimedOut
		),
		windowOf
	)

/** A lease's deadline passed at its session's first read or probe (AcquireTimedOut `seal`). */
const sealTimedOut = (): AcquireTimedOut => new AcquireTimedOut({ stage: "seal" })

/**
 * A session's seal refused 42501, no privilege on the internals schema the served file places, while a migration of the
 * installation holds its apply lock (wire/batch.ts transitionRead): the installation in transition, its crossing's
 * grants among what it moves, which a call surfaces as StaleSnapshot whose reason is Migrating. The same refusal with
 * no migration in flight is the server's own.
 */
export class SealMigrating extends Data.TaggedError("SealMigrating")<{
	readonly error: ServerError
}> {
	override get message(): string {
		return `the session's seal was refused while a migration of the installation runs: ${this.error.message}`
	}
}

/**
 * A seal refused 42501 (insufficient privilege) as the seal's transition read decides it on the same session within the
 * lease's deadline: SealMigrating where the installation's apply lock is held, the evidence of a migration in flight;
 * the server's refusal of the session otherwise, StartupRefused, a grant missing outside any migration, never read as
 * one: a call surfaces it as the server's refusal by its SQLSTATE (live/call-error.ts connectCallError), typed.
 */
const sealTransition = (
	session: Session,
	transition: EmittedText,
	deadline: Deadline,
	transactionTimeout: Sla,
	failure: ServerError
): Effect.Effect<never, StartupRefused | SealMigrating | AcquireTimedOut> =>
	Effect.flatMap(
		byDeadline(
			deadline,
			transactionTimeout,
			(expiry) => transitionRead(session, transition, expiry),
			sealTimedOut
		),
		(evidence) =>
			Effect.fail(
				Option.isSome(evidence)
					? new SealMigrating({ error: failure })
					: new StartupRefused({ error: failure })
			)
	)

/** The one row of a read of the reap window as its window, or none (readWindow). */
const windowOf = (rows: OutputRows): Option.Option<ReapWindow> => {
	const [row, ...rest] = rows
	return row === undefined || rest.length > 0
		? Option.none()
		: Option.fromUndefinedOr(reapWindowRow(row))
}

/** What a session's first lease reads of it (firstRead): its reap window and its seal's secret. */
interface Opened {
	readonly window: ReapWindow
	readonly secret: SessionSecret
}

/**
 * The seal's refusal as the lease reads it: the seal's 55Z04, a session whose backend did not load pg_plan_advice under
 * an installation whose advice is pinned (engine physical/ddl/session.ts libraryRefusals), is AdviceUnloaded, which
 * no session of the server can lease; its function's schema absent (3F000), an installation not yet migrated to the
 * layout the served file places its internals in, is SealBehind, which no session leases until a migration places
 * them; the function absent from a schema that stands (42883) is SealUnplaced, which the lease reads the installation's
 * layout for (sealPlacement); and any other refusal the server's.
 */
export const sealRefused = (
	failure: ServerError
): AdviceUnloaded | SealBehind | SealUnplaced | ServerError =>
	failure.sqlstate === sqlstates.grizzleAdviceUnloaded
		? new AdviceUnloaded()
		: failure.sqlstate === sqlstates.invalidSchemaName
			? new SealBehind({ error: failure })
			: failure.sqlstate === sqlstates.undefinedFunction
				? new SealUnplaced({ error: failure })
				: failure

/**
 * A seal refused 42883 (SealUnplaced) as the installation's layout decides it, read on the same session by the served
 * file's `sealPlaced` (engine deploy/ledger/ledger.ts sealPlacedQuery) within the lease's deadline: SealBehind where a
 * seal stands under a former layout's name, an installation not yet migrated to this layout, or under this one's, a
 * crossing committed since the refusal, either of which a migration or a retry serves; SealAhead where neither does, an
 * installation migrated past the layout the served file places, which no retry of this image serves.
 */
const sealPlacement = (
	session: Session,
	sealPlaced: EmittedText,
	deadline: Deadline,
	transactionTimeout: Sla,
	unplaced: SealUnplaced
): Effect.Effect<never, ApartFailure | ServerError | SealBehind | SealAhead | AcquireTimedOut> =>
	Effect.flatMap(
		byDeadline(
			deadline,
			transactionTimeout,
			(expiry) => runApart(session, [oneShotStatement(sealPlaced, [])], expiry),
			sealTimedOut
		),
		(answers) =>
			sentAnswer(answers, 0).pipe(
				Effect.fromResult,
				Effect.flatMap((placed) => {
					const [row, ...rest] = placed.rows
					const behind = row?.[0]
					return rest.length > 0 || row?.length !== 1 || (behind !== "t" && behind !== "f")
						? Effect.sync(() =>
								defect(
									"a session's server answered the read of its seal's layout with no one boolean"
								)
							)
						: Effect.fail(
								behind === "t"
									? new SealBehind({ error: unplaced.error })
									: new SealAhead({ error: unplaced.error })
							)
				})
			)
	)

/**
 * The seal's answer, or its refusal as the lease reads it (sealRefused), one refused 42883 as `placement` decides it.
 */
const sealedAnswer = (
	answer: ApartAnswer,
	placement: (
		unplaced: SealUnplaced
	) => Effect.Effect<never, ApartFailure | ServerError | SealBehind | SealAhead | AcquireTimedOut>,
	transition: (
		failure: ServerError
	) => Effect.Effect<never, StartupRefused | SealMigrating | AcquireTimedOut>
): Effect.Effect<BatchOutcome, SealFailure> => {
	if (Result.isSuccess(answer)) {
		return Effect.succeed(answer.success)
	}
	const refused = sealRefused(answer.failure)
	return refused._tag === "SealUnplaced"
		? placement(refused)
		: refused._tag === "ServerError" && refused.sqlstate === sqlstates.insufficientPrivilege
			? transition(refused)
			: Effect.fail(refused)
}

/** What a session's first read fails with (firstRead): the session's, the server's, or the seal's refusal as the lease
 * reads it. */
type SealFailure =
	| ApartFailure
	| ServerError
	| AdviceUnloaded
	| SealBehind
	| SealAhead
	| SealMigrating
	| StartupRefused
	| AcquireTimedOut

/**
 * A session's first lease's read: its reap window and its seal (engine physical/ddl/session.ts), in one flight, before
 * any statement of a caller's, so the session is sealed by its pool before any SQL of anyone else's runs on it, and its
 * secret is the pool's alone; a seal that refuses the session's libraries refuses the lease (sealRefused), and one
 * refused 42883 refuses it as the installation's layout decides (sealPlacement). None where
 * the server answers anything but the window's one row and the seal's one row of one nonempty text, which the lease
 * refuses as a defect (leaseWith). Both reads run by the lease's deadline (wire/batch.ts byDeadline): one it ends is
 * AcquireTimedOut at stage `seal`.
 */
const firstRead = (
	session: Session,
	seal: ServedSeal,
	deadline: Deadline,
	transactionTimeout: Sla
): Effect.Effect<Option.Option<Opened>, SealFailure> =>
	Effect.flatMap(
		byDeadline(
			deadline,
			transactionTimeout,
			(expiry) =>
				runApart(
					session,
					[oneShotStatement(session.controls.reapWindow, []), oneShotStatement(seal.call, [])],
					expiry
				),
			sealTimedOut
		),
		(answers) =>
			Effect.map(
				Effect.all([
					Effect.fromResult(sentAnswer(answers, 0)),
					sealedAnswer(
						sentAnswer(answers, 1),
						(unplaced) =>
							sealPlacement(session, seal.placed, deadline, transactionTimeout, unplaced),
						(failure) =>
							sealTransition(session, seal.transition, deadline, transactionTimeout, failure)
					)
				]),
				([window, sealed]) => {
					const [row, ...rest] = sealed.rows
					const secret = row?.[0]
					return rest.length > 0 || row?.length !== 1 || secret === undefined || secret === ""
						? Option.none()
						: Option.map(windowOf(window.rows), (w): Opened => ({
								window: w,
								secret: sessionSecret(secret)
							}))
				}
			)
	)

/**
 * Why a lease handed no session: no session was acquired (AcquireRefusal), or the seal refused the one acquired (sealRefused):
 * its backend without pg_plan_advice under an installation whose advice is pinned, which a call surfaces as itself,
 * AdviceUnloaded, as it did when every transaction's guard refused it; the installation's internals not yet where the
 * served file places them (SealBehind); or migrated past it (SealAhead).
 */
export type LeaseRefusal = AcquireRefusal | AdviceUnloaded | SealBehind | SealAhead | SealMigrating

/**
 * A lease's refusal as a call surfaces it: AdviceUnloaded as itself; SealBehind as StaleSnapshot whose reason is Behind,
 * and SealAhead as one whose reason is Migrated, at the Db's snapshot `snapshot`; and the
 * acquisition's refusal as `wrapped` wraps it, a read's ReadFailure or a write's TransportFailure.
 */
export const leaseRefused =
	<W>(snapshot: string, wrapped: (reason: AcquireRefusal) => W) =>
	(refusal: LeaseRefusal): W | AdviceUnloaded | StaleSnapshot =>
		refusal._tag === "AdviceUnloaded"
			? refusal
			: refusal._tag === "SealBehind"
				? new StaleSnapshot({ reason: new Behind(), snapshot, error: refusal.error })
				: refusal._tag === "SealAhead"
					? new StaleSnapshot({ reason: new Migrated(), snapshot, error: refusal.error })
					: refusal._tag === "SealMigrating"
						? new StaleSnapshot({ reason: new Migrating(), snapshot, error: refusal.error })
						: wrapped(refusal)

/**
 * What a first read or a probe failed with that refuses its lease as itself: the seal's refusal of the session's
 * libraries (sealRefused, AdviceUnloaded), or the lease's deadline passed (AcquireTimedOut `seal`); none for any other
 * failure, a dead session's among them.
 */
const leaseRefusalIn = (
	cause: Cause.Cause<SealFailure>
): Option.Option<
	AdviceUnloaded | SealBehind | SealAhead | SealMigrating | StartupRefused | AcquireTimedOut
> => {
	const failure = Cause.findError(cause)
	if (Result.isFailure(failure)) {
		return Option.none()
	}
	const found = failure.success
	return found._tag === "AdviceUnloaded" ||
		found._tag === "SealBehind" ||
		found._tag === "SealAhead" ||
		found._tag === "SealMigrating" ||
		found._tag === "StartupRefused" ||
		found._tag === "AcquireTimedOut"
		? Option.some(found)
		: Option.none()
}

/**
 * What one lease's ask for a client came to, once pg answered it: pg's client, held for the lease with its permit; or
 * its refusal, the permit back, with what the attempt failed with.
 */
type Settled =
	| { readonly _tag: "connected"; readonly client: PgPoolClient }
	| { readonly _tag: "refused"; readonly failure: Effect.Effect<never, AcquireRefusal> }

/** What a lease's wait came to: its ask settled, or its deadline passed first (leaseWith). */
type Waited = Settled | { readonly _tag: "timedOut" }

const timedOut: Waited = { _tag: "timedOut" }

/**
 * What a lease whose deadline passed fails with, by its ask's state then: AcquireTimedOut at the stage it stood at,
 * queued for a permit `lease`, cooling `cooling`, asking pg's Pool (a connection being made or an idle client being
 * handed over) or answered with a client it never took `connect`; and an ask refused, its refusal, the answer that
 * came first.
 */
const expiredAt = (state: AskState): Effect.Effect<never, AcquireRefusal> => {
	const at = (stage: LeaseStage) => Effect.fail(new AcquireTimedOut({ stage }))
	switch (state._tag) {
		case "queued":
			return at("lease")
		case "cooling":
			return at("cooling")
		case "connecting":
		case "connected":
			return at("connect")
		case "refused":
			return state.failure
	}
}

/**
 * Where one lease's ask for a client stands, and so who holds its permit: queued for a permit, holding none; connecting,
 * its permit given to pg's Pool, which was asked for a client and has not answered; cooling, holding its permit while it
 * waits to ask again after its startup was refused for the login's role being full (Cooling); or settled.
 */
type AskState =
	| { readonly _tag: "queued" }
	| { readonly _tag: "connecting"; readonly attempt: Attempt }
	| Cooling
	| Settled

/**
 * An ask whose `refusals` attempts in a row were refused at their startup for the login's role being full
 * (wire/session.ts FailedAttempt `roleFull`), holding its permit while it waits to ask again (coolingWait); `wake`
 * ends the wait at once, the pool's end or the lease's withdrawal.
 */
interface Cooling {
	readonly _tag: "cooling"
	readonly refusals: number
	readonly wake: Deferred.Deferred<void>
}

/**
 * One lease's ask for a client. It moves only in plain synchronous code, never across a fiber's steps: the lease waits
 * for `settled` alone, interruptibly, which carries what the ask came to; an interrupted lease withdraws its ask at once,
 * without interruption, so neither a permit nor a client is ever in flight between fibers where an interruption could
 * drop it.
 */
interface Ask {
	state: AskState
	/** The services of the lease the ask is for, under which its connection attempt's password runs. */
	readonly services: Runner
	/** Done with what the ask came to, once it is connected or refused. */
	readonly settled: Deferred.Deferred<Settled>
}

/**
 * The pool's permits, one for each session up to its most (boundOf), as they stand between asks: some free and no ask waiting
 * (`free`, at least one), asks waiting for one in order and none free (`waiting`, at least one), or neither
 * (`exhausted`). A free permit and a waiting ask never stand side by side: a permit that comes back goes to the first
 * ask waiting, and only when none waits is it free.
 */
type Permits =
	| { readonly _tag: "free"; readonly count: number }
	| { readonly _tag: "waiting"; readonly queue: Arr.NonEmptyReadonlyArray<Ask> }
	| { readonly _tag: "exhausted" }

const exhausted: Permits = { _tag: "exhausted" }

/** The permits once `asks` wait in order: waiting, or exhausted when none does. */
const waitingFor = (asks: ReadonlyArray<Ask>): Permits =>
	Arr.isReadonlyArrayNonEmpty(asks) ? { _tag: "waiting", queue: asks } : exhausted

/** The permits with `ask` no longer among those waiting. */
const withdrawn = (permits: Permits, ask: Ask): Permits =>
	permits._tag === "waiting" ? waitingFor(Arr.filter(permits.queue, (w) => w !== ask)) : permits

/** Who pg's answer to one request for a client is for: the ask waiting for it, or nobody once that lease left. */
type AttemptWaiter = { readonly _tag: "waiting"; readonly ask: Ask } | { readonly _tag: "nobody" }

/**
 * One request to pg's Pool for a client, made for an ask holding a permit: the moment it was made, on the pool's
 * monotonic clock, the refusals in a row of its ask's attempts before it (Cooling), and its wire (AttemptWire).
 */
interface Attempt {
	waiter: AttemptWaiter
	readonly started: bigint
	readonly refusals: number
	wire: AttemptWire
}

/**
 * What an attempt connects over: `pooled`, nothing of its own, pg's Pool handing it an idle client or one another
 * attempt opened; or `opening`, the client pg's Pool constructed for it and the socket that client opened, which the
 * attempt cuts when nobody waits for it any more (cutAttempt), so its permit comes back with pg's answer however long
 * the server would take to give one.
 */
type AttemptWire =
	| { readonly _tag: "pooled" }
	| { readonly _tag: "opening"; readonly client: PgClient; readonly socket: PgSocket }

const pooledWire: AttemptWire = { _tag: "pooled" }

/**
 * Cuts the connection `attempt` is opening, its waiter gone: its socket destroyed, so pg's Pool answers the attempt
 * with the connection's failure at once, and its permit comes back (answerAttempt, nobody waiting), where a server that
 * accepted and never answers would otherwise hold it for good.
 */
const cutAttempt = (attempt: Attempt): void => {
	const wire = attempt.wire
	switch (wire._tag) {
		case "pooled":
			return
		case "opening":
			destroyWire(wire.client, wire.socket)
			return
	}
}

const nobody: AttemptWaiter = { _tag: "nobody" }

/** What an ask comes to once its pool has ended: the layer that built the pool was released. */
const layerReleased = (): Settled => ({
	_tag: "refused",
	failure: Effect.fail(new LayerReleased())
})

/**
 * What pg's answer to an attempt reaches in the pool that made it (makePool): that pg answered it, so it holds its
 * permit no longer as an attempt; the way a permit goes back; the client handed to the ask waiting for it, which then
 * holds the permit until its lease takes the client; and the one settling of an ask, its state and its `settled`
 * together.
 */
interface AttemptOwner {
	readonly answered: (attempt: Attempt) => void
	readonly permitBack: () => void
	readonly handOver: (ask: Ask, client: PgPoolClient) => void
	readonly settle: (ask: Ask, settled: Settled) => void
	/** The ask whose attempt was refused for the login's role being full, cooled with its permit (Cooling). */
	readonly cool: (ask: Ask, attempt: Attempt) => void
}

/**
 * pg's callback for one attempt. For the ask waiting for it, the client is held for the lease with its permit; a startup
 * refused for the login's role being full cools the ask with its permit, to ask again (Cooling); any other failure is
 * the ask's and the permit goes back. When nobody waits, the lease having left or the pool having ended, the
 * client goes back to pg's Pool closed, no lease having taken it, and the permit with it: the pool's end leaves no attempt waiting (makePool), so an
 * answer for a waiting ask always comes before it. pg keeps the callback for the client's life (the connection's
 * `connect` listener holds pg's own callback, which holds this), so it is made here, apart from any lease, and drops
 * the ask once it has answered: a connected client keeps no lease's context.
 */
const answerAttempt =
	(spec: SessionSpec, handshakes: Handshakes, attempt: Attempt, owner: AttemptOwner) =>
	(...answer: PoolAnswer): void => {
		const [error, client] = answer
		owner.answered(attempt)
		const waiter = attempt.waiter
		attempt.waiter = nobody
		if (waiter._tag === "nobody") {
			client?.release(true)
			owner.permitBack()
			return
		}
		if (client !== undefined) {
			owner.handOver(waiter.ask, client)
			return
		}
		const failure = attemptFailure(spec, handshakes, error)
		switch (failure._tag) {
			case "roleFull":
				owner.cool(waiter.ask, attempt)
				return
			case "refused":
				owner.settle(waiter.ask, { _tag: "refused", failure: failure.failure })
				owner.permitBack()
				return
		}
	}

/**
 * A pool's bounds, as its layer derives them from its login's `connections` and its DbConfig's pool (pool/served.ts
 * sessionBounds), by kind (types/layer.ts PoolBounds): a kept pool's most sessions open at once, leased, idle or being
 * established, an integer from 1, its share of the login's limit; or a closing pool's `attach`, the pool it hands pg's
 * Pool to, whose most is one session (boundOf).
 */
export type SessionBounds =
	| { readonly kind: "kept"; readonly max: number }
	| { readonly kind: "closing"; readonly attach: (pool: AttachedPool) => void }

/**
 * The most sessions a pool of `bounds` holds at once. A closing pool's is one: its platform runs as many instances as
 * its traffic asks and states no most, and each holds its sessions open until its server reaps them, so the login's
 * `connections` serves as many instances live or frozen within the reap window as it admits sessions only when each
 * holds at most one, and an instance's concurrent calls wait in order for its one session rather than open a second
 * past the login's share of another instance.
 */
const boundOf = (bounds: SessionBounds): number => {
	switch (bounds.kind) {
		case "kept":
			return bounds.max
		case "closing":
			return 1
	}
}

interface PoolConfig {
	/** Where each of the pool's sessions connects. */
	readonly connection: LoginConnection
	/** The startup options pinning every session of the login to its role's defaults (served/forms.ts ServedSession). */
	readonly startup: ServedSession["startup"]
	/** Its transactions' control texts, its served file's, measured (wire/session.ts ControlTexts). */
	readonly controls: ControlTexts
	/** The pool's bounds (SessionBounds). */
	readonly bounds: SessionBounds
	/**
	 * The seal every session of the pool is sealed by at its first lease, and what the lease reads after it refused 42883
	 * (served/forms.ts ServedSeal, sealPlacement).
	 */
	readonly seal: ServedSeal
	/**
	 * The login's SLA (served/forms.ts ServedFile `sla`), the one its role's transaction_timeout is stored from: each
	 * leased session carries that timeout (SealedSession transactionTimeout).
	 */
	readonly sla: LoginSla
}

/**
 * A pool's permits as they stand at one moment, one permit for each session up to its most (boundOf): each free; held by
 * an ask that is no lease yet (`attempting`: an attempt pg's Pool has not answered, a left lease's among them, a
 * client pg handed over that its lease has not taken yet, or an ask cooling before it asks again); or held by a session handed to a lease and not yet released
 * (`leased`; a connection still being established is none). So free + attempting + leased is the pool's `max` at every
 * moment, and a permit that none of them holds is lost. `waiting` counts the leases queued for a permit, which wait only
 * while none is free.
 */
export interface PoolState {
	readonly free: number
	readonly attempting: number
	readonly leased: number
	readonly waiting: number
}

export interface SessionPool {
	readonly role: string
	/** The seal its sessions are sealed by at their first lease (PoolConfig seal). */
	readonly seal: ServedSeal
	/** pg's Pool, holding the pool's bounds. */
	readonly native: PgPool
	/**
	 * A session for the scope, sealed by the pool at its first lease (firstRead), with its seal's secret, had by
	 * `deadline`, the call's: past it, AcquireTimedOut at the stage the lease stood at, its ask withdrawn.
	 */
	readonly lease: (deadline: Deadline) => Effect.Effect<SealedSession, LeaseRefusal, Scope.Scope>
	/** Open connections: leased, idle, or still being established. */
	readonly size: Effect.Effect<number>
	/** The pool's permits and its waiting leases, read in one step (PoolState). */
	readonly state: Effect.Effect<PoolState>
}

/**
 * Builds the pool in the current scope; it ends when that scope closes. A pool is a login's: each of its sessions
 * starts under the login's pinned defaults (SessionSpec startup), and is kept for the pool's life once opened, never
 * closed for being idle (see the header's Pool). pg's Pool reports an idle client that failed after it has closed and
 * dropped it, so its `error` event wants nothing. The lease's services hold only while pg constructs and starts connecting a client inside
 * `connect`, and that client keeps them only until its connection is set up.
 *
 * Its end, when the scope closes: pg's Pool ends, which writes a Terminate to each idle client, half-closes its
 * connection and refuses every later ask; the wire of every client still connecting, handed to a lease or leased is
 * destroyed; every ask still unsettled is refused with LayerReleased; and the end then waits for the server to close
 * every connection it did not destroy, an idle session's, or one a release was closing already. A backend's server
 * closes its connection only once the backend has exited: proc_exit runs the before_shmem_exit callbacks, among them
 * the drop of the session's temporary relations (REL_19_0 src/backend/catalog/namespace.c 4610
 * RemoveTempRelationsCallback), then the on_shmem_exit ones, which take the backend out of the database's backends
 * (src/backend/storage/lmgr/proc.c 554 ProcKill, 594 RemoveProcFromArray; backend_status.c 218, its pg_stat_activity
 * row), and only then the on_proc_exit ones, the connection's close among them (src/backend/storage/ipc/ipc.c 166
 * proc_exit_prepare; src/backend/libpq/pqcomm.c 287 socket_close, which leaves the socket open until the process dies
 * so that a client "can be sure the backend has exited"). So once the end returns, no backend of the pool's idle
 * sessions counts against the database: a DROP DATABASE after it finds none, where it found a backend still exiting,
 * one that held a temporary relation dropping it (edullm P5, 2026-11-21: 6 to 13 s on pantry's export project, where
 * DROP DATABASE waits 5 s). The wait has no deadline of
 * grizzle's: interrupting the release, or the fiber whose scope it closes, your own timeout among the ways, ends it and
 * destroys every connection still open (closedAll), as the end of a session leased then is destroyed at once.
 */
export const makePool = (config: PoolConfig): Effect.Effect<SessionPool, never, Scope.Scope> =>
	Effect.gen(function* () {
		const { bounds } = config
		/** The transaction_timeout of the login's role, from its SLA (deadline.ts transactionTimeoutOf). */
		const transactionTimeout = transactionTimeoutOf(config.sla)
		const max = boundOf(bounds)
		const spec: SessionSpec = {
			...config.connection,
			startup: { kind: "login", options: config.startup },
			controls: config.controls
		}
		/** How every leased session settles a write's doubted COMMIT: on a session of its own (wire/settle.ts). */
		const settleDoubt = settleOver(spec, transactionTimeout)
		const own = yield* ownServices()
		const clock = yield* Clock.Clock
		const attemptServices: AttemptServices = { current: own.runPromise, own: own.runPromise }
		/**
		 * The attempt whose request to pg's Pool is being made, none between requests: pg's Pool constructs a client
		 * only inside `connect` (its permits leave it room or an idle client, so it never queues one for later), so the
		 * client it constructs, and the socket that client opens, are that attempt's (AttemptWire).
		 */
		let opening: Option.Option<Attempt> = Option.none()
		/**
		 * The session of each client pg's Pool connected, made when its client is ready, before anyone holds the
		 * client, and kept beside it; a client with none had no BackendKeyData, and an ended session goes with its
		 * client. `wires` holds every client constructed, with the socket the transport opened for it, until it ends: what the
		 * pool's end destroys or waits for.
		 */
		const sessions = new WeakMap<PgClient, Session>()
		const wires = new Map<PgClient, PgSocket>()
		const handshakes: Handshakes = new WeakSet()
		/**
		 * Each session's reap window, its seal's secret, what every Db transaction on it enters its claims with, and the
		 * moment a lease last took it, from its first lease on (see the header's Reap, and firstRead).
		 */
		const reaping = new WeakMap<Session, Reaping>()
		const native = new spec.driver.Pool({
			Client: sessionClient(spec, attemptServices, handshakes, {
				opened: (client, socket) => {
					wires.set(client, socket)
					for (const attempt of Option.toArray(opening)) {
						attempt.wire = { _tag: "opening", client, socket }
					}
					client.once("end", () => {
						wires.delete(client)
					})
				},
				ready: (client, session) => {
					sessions.set(client, session)
				}
			}),
			max,
			idleTimeoutMillis: 0
		})
		native.on("error", () => undefined)
		switch (bounds.kind) {
			case "kept":
				break
			case "closing":
				bounds.attach(native)
				break
		}
		/**
		 * The permits. An ask takes a permit before pg's Pool is asked for a client for it, and the permit comes back
		 * once pg has that client back or the attempt has failed; an attempt abandoned while pg connects or hands over
		 * its client keeps its permit until pg answers. So pg's Pool always has an idle client or room for the attempt,
		 * and never queues one but for the turn it takes to hand an idle client over.
		 */
		let permits: Permits = { _tag: "free", count: max }
		/**
		 * The clients handed to a lease and not yet released. pg's Pool counts a client still connecting in totalCount
		 * and not in idleCount, so its difference would count a session being established as leased.
		 */
		const leased = new Set<PgPoolClient>()
		/** The attempts pg's Pool has not answered, each holding the permit its ask took, a left lease's included. */
		const pending = new Set<Attempt>()
		/** The asks pg answered with a client their lease has not taken yet, each holding its permit, with that client. */
		const handed = new Map<Ask, PgPoolClient>()
		/**
		 * The asks not yet settled, whose leases wait: queued for a permit, or connecting. An ask leaves when it settles
		 * or its lease withdraws it, and the pool's end refuses every one still here: pg's Pool drops the asks it queued
		 * for an idle client when it ends, and answers none of them.
		 */
		const unsettled = new Set<Ask>()
		/** The asks cooling, each holding its permit until it asks again (Cooling). */
		const cooling = new Set<Ask>()

		/**
		 * Whether the pool's end has begun, read when asked: the end runs on another fiber, so a lease reads it afresh at
		 * each decision, never once for the whole lease.
		 */
		const ending = (): boolean => native.ending

		/** Settles `ask`: what it came to, for its lease to take. */
		const settle = (ask: Ask, settled: Settled): void => {
			unsettled.delete(ask)
			ask.state = settled
			Deferred.doneUnsafe(ask.settled, Exit.succeed(settled))
		}

		/**
		 * Asks pg's Pool for a client for `ask`, which holds a permit, under the services of its lease, pg's answer
		 * reaching `owner`; whether pg holds the permit now. pg's Pool ends only in this pool's finalizer, so an ending
		 * pool is a released layer: the ask is refused with LayerReleased, read in the same turn as `connect`, so no end
		 * can come between, and the permit is the caller's again, as it is when pg's Pool throws.
		 */
		const attemptFor = (ask: Ask, owner: AttemptOwner, refusals: number): boolean => {
			if (ending()) {
				settle(ask, layerReleased())
				return false
			}
			const attempt: Attempt = {
				waiter: { _tag: "waiting", ask },
				started: clock.monotonicTimeNanosUnsafe(),
				refusals,
				wire: pooledWire
			}
			ask.state = { _tag: "connecting", attempt }
			pending.add(attempt)
			attemptServices.current = ask.services
			opening = Option.some(attempt)
			const started = Result.try(() => {
				native.connect(answerAttempt(spec, handshakes, attempt, owner))
			})
			opening = Option.none()
			attemptServices.current = own.runPromise
			if (Result.isSuccess(started)) {
				return true
			}
			pending.delete(attempt)
			attempt.waiter = nobody
			settle(ask, { _tag: "refused", failure: Effect.die(started.failure) })
			return false
		}

		/**
		 * What pg's answers reach in this pool: the one settling of an ask, and a permit back, to the first ask waiting
		 * that pg's Pool takes it for, whose attempt's answer reaches this owner in turn, else free.
		 */
		const owner: AttemptOwner = {
			answered: (attempt) => {
				pending.delete(attempt)
			},
			handOver: (ask, client) => {
				handed.set(ask, client)
				settle(ask, { _tag: "connected", client })
			},
			settle,
			cool: (ask, attempt) => {
				const state: Cooling = {
					_tag: "cooling",
					refusals: attempt.refusals + 1,
					wake: Deferred.makeUnsafe<void>()
				}
				ask.state = state
				cooling.add(ask)
				const elapsed = clock.monotonicTimeNanosUnsafe() - attempt.started
				void own
					.runPromise(
						Effect.raceFirst(
							coolingWait(elapsed, state.refusals).pipe(Effect.flatMap(Effect.sleep)),
							Deferred.await(state.wake)
						)
					)
					.then(
						() => {
							cooled(ask, state)
						},
						() => {
							cooled(ask, state)
						}
					)
			},
			permitBack: () => {
				while (permits._tag === "waiting") {
					const [first, ...rest] = permits.queue
					permits = waitingFor(rest)
					if (attemptFor(first, owner, 0)) {
						return
					}
				}
				permits = { _tag: "free", count: permits._tag === "free" ? permits.count + 1 : 1 }
			}
		}

		/**
		 * The end of `ask`'s cooling turn `state`: it asks pg's Pool again, with its permit, unless the turn was ended
		 * first, its lease withdrawn or the pool ended, which took the ask out of the unsettled.
		 */
		const cooled = (ask: Ask, state: Cooling): void => {
			cooling.delete(ask)
			if (ask.state !== state || !unsettled.has(ask)) {
				return
			}
			if (!attemptFor(ask, owner, state.refusals)) {
				owner.permitBack()
			}
		}

		/** A new ask for the lease whose services are `services`: given a free permit and pg asked at once, or queued. */
		const newAsk = (services: Runner): Ask => {
			const made: Ask = {
				state: { _tag: "queued" },
				services,
				settled: Deferred.makeUnsafe<Settled>()
			}
			unsettled.add(made)
			if (permits._tag !== "free") {
				permits = {
					_tag: "waiting",
					queue: permits._tag === "waiting" ? Arr.append(permits.queue, made) : [made]
				}
				return made
			}
			permits = permits.count === 1 ? exhausted : { _tag: "free", count: permits.count - 1 }
			if (!attemptFor(made, owner, 0)) {
				owner.permitBack()
			}
			return made
		}

		/**
		 * An interrupted lease's ask, withdrawn in one step: from the queue; from pg's Pool, whose later answer goes back
		 * with its permit, its connection cut; from its cooling, its wait ended and its permit back; or, when pg answered
		 * with a client the lease never took, that client back to pg's Pool closed and then its permit. A refused ask's permit is back already.
		 */
		const withdraw = (ask: Ask): void => {
			const state = ask.state
			switch (state._tag) {
				case "queued":
					unsettled.delete(ask)
					permits = withdrawn(permits, ask)
					return
				case "connecting":
					unsettled.delete(ask)
					state.attempt.waiter = nobody
					cutAttempt(state.attempt)
					return
				case "cooling":
					unsettled.delete(ask)
					cooling.delete(ask)
					Deferred.doneUnsafe(state.wake, Exit.void)
					owner.permitBack()
					return
				case "connected":
					handed.delete(ask)
					state.client.release(true)
					owner.permitBack()
					return
				case "refused":
					return
			}
		}

		/**
		 * The pool's end (see makePool): pg's Pool ended, which gives each idle client its Terminate; the wire of every
		 * client no lease may still run on destroyed, one connecting, handed to a lease or leased, a ready one's through
		 * its session; every ask still unsettled refused with LayerReleased, the queue emptied with them; then the wait
		 * for every other session's close (closedAll), though the release runs uninterruptibly, so an interruption,
		 * the release's own or the one whose scope it closes, destroys every connection still open. A connecting ask's
		 * attempt answers nobody after: pg's later answer, if any comes, goes back to the ended pool with its permit; a
		 * cooling ask's wait is ended and its permit is back at once.
		 */
		const end = (): Effect.Effect<void> => {
			native.end(terminated)
			const held = new Set<PgClient>([...leased, ...handed.values()])
			const closing: Array<Session> = []
			for (const [client, socket] of wires) {
				const session = sessions.get(client)
				if (session === undefined) {
					destroyWire(client, socket)
				} else if (held.has(client)) {
					session.destroy()
				} else {
					closing.push(session)
				}
			}
			permits = permits._tag === "waiting" ? exhausted : permits
			for (const ask of unsettled) {
				const state = ask.state
				switch (state._tag) {
					case "connecting":
						state.attempt.waiter = nobody
						break
					case "cooling":
						cooling.delete(ask)
						Deferred.doneUnsafe(state.wake, Exit.void)
						owner.permitBack()
						break
					case "queued":
					case "connected":
					case "refused":
						break
				}
				settle(ask, layerReleased())
			}
			return closedAll(closing)
		}
		yield* Effect.addFinalizer(() => Effect.suspend(end))

		/**
		 * `client` back to pg's Pool, which closes it when `close` holds, and then its permit: pg's Pool counts a closed
		 * client out at once, so the permit admits no lease before the pool has room for it.
		 */
		const giveBack = (client: PgPoolClient, close: boolean): void => {
			client.release(close)
			owner.permitBack()
		}

		/** The client pg handed to `ask` back, untaken by its lease, closed: the ask holds its permit no longer. */
		const untaken = (ask: Ask, client: PgPoolClient): Effect.Effect<void> =>
			Effect.sync(() => {
				handed.delete(ask)
				giveBack(client, true)
			})

		/**
		 * A lease's end: the client leaves the leased count and goes back to pg's Pool, which keeps it exactly when the
		 * session is open; one in a transaction, retired or ended is released with an error, so pg's Pool closes it.
		 */
		const release = (client: PgPoolClient, session: Session): Effect.Effect<void> =>
			Effect.sync(() => {
				leased.delete(client)
				giveBack(client, session.state() !== "open")
			})

		/**
		 * One client as a session for the scope. A pooled client whose session is not open, its connection ended while it
		 * sat idle, is closed before anything runs on it and another leased in its place, while `replacements` remain:
		 * this is pool hygiene, never a retry, at most its most sessions' count of times, so no flight is ever sent twice, and a
		 * connection attempt that fails is the acquisition's failure. Once none remain, a session not open is refused with
		 * ConnectionClosed, the lease deciding by the session's state alone: a session leased before is refused as one never
		 * leased is, and no caller holds a closed session. A lease of a pool already ending is refused with LayerReleased:
		 * at once, before it asks for a permit, or when the end closed the session it was handed. A probe the server
		 * answered with an error on a session still open is a defect, its failure kept. The moment the lease took the
		 * session is read before its probe, so from the decision on its session's state until its client is counted leased
		 * nothing yields to another fiber, the pool's end among them.
		 *
		 * Only the wait for the ask to settle is interruptible, and it carries nothing: it ends at the ask's settling or at
		 * `deadline`, the call's, whichever comes first. A lease interrupted, or whose deadline passed, withdraws its ask in
		 * one step, without interruption, so a client that arrived for it goes back with its permit, a connection it was
		 * making is cut (cutAttempt), and a leased client is always released; past the deadline it fails AcquireTimedOut at
		 * the stage its ask stood at (expiredAt). The first read and the probe run by the same deadline: one it ends
		 * refuses the lease AcquireTimedOut at stage `seal`, its client closed.
		 */
		const leaseWith = (
			replacements: number,
			deadline: Deadline
		): Effect.Effect<SealedSession, LeaseRefusal, Scope.Scope> =>
			Effect.uninterruptibleMask((restore) =>
				Effect.gen(function* () {
					if (ending()) {
						return yield* new LayerReleased()
					}
					const context = yield* Effect.context()
					const asked = newAsk(context.pipe(Effect.runPromiseWith))
					const waited = yield* Effect.exit(
						restore(
							Effect.raceFirst(
								asked.settled.pipe(
									Deferred.await,
									Effect.map((settled): Waited => settled)
								),
								Effect.as(passed(deadline), timedOut)
							)
						)
					)
					if (Exit.isFailure(waited)) {
						withdraw(asked)
						return yield* Effect.failCause(waited.cause)
					}
					const settled = waited.value
					if (settled._tag === "timedOut") {
						const expiry = expiredAt(asked.state)
						withdraw(asked)
						return yield* expiry
					}
					if (settled._tag === "refused") {
						return yield* settled.failure
					}
					const client = settled.client
					const session = sessions.get(client)
					if (session === undefined) {
						yield* untaken(asked, client)
						return yield* new NoCancelKey()
					}
					const taken = yield* takenNow
					const known = reaping.get(session)
					const due = known === undefined || silentBetween(known.taken, taken) >= known.window
					const read =
						!due || session.state() !== "open"
							? Exit.succeed(Option.fromUndefinedOr(known))
							: yield* Effect.exit(
									restore(
										known === undefined
											? firstRead(session, config.seal, deadline, transactionTimeout)
											: Effect.map(readWindow(session, deadline, transactionTimeout), (window) =>
													Option.map(window, (w): Opened => ({ window: w, secret: known.secret }))
												)
									)
								)
					if (Exit.isFailure(read) && Exit.hasInterrupts(read)) {
						yield* untaken(asked, client)
						return yield* Effect.interrupt
					}
					const refusal = Exit.isFailure(read) ? leaseRefusalIn(read.cause) : Option.none()
					if (Option.isSome(refusal)) {
						yield* untaken(asked, client)
						return yield* refusal.value
					}
					if (session.state() !== "open") {
						yield* untaken(asked, client)
						if (ending()) {
							return yield* new LayerReleased()
						}
						if (replacements > 0) {
							return yield* restore(leaseWith(replacements - 1, deadline))
						}
						return yield* new ConnectionClosed()
					}
					if (Exit.isFailure(read)) {
						yield* untaken(asked, client)
						return yield* read.cause.pipe(Cause.squash, Effect.die)
					}
					const opened = read.value
					if (Option.isNone(opened)) {
						yield* untaken(asked, client)
						return yield* Effect.sync(() =>
							defect(
								"a pooled session's server answered the read of its reap window with no window, or its seal with no secret"
							)
						)
					}
					if (due && bounds.kind === "closing") {
						native.options.idleTimeoutMillis = opened.value.window
					}
					reaping.set(session, { ...opened.value, taken })
					handed.delete(asked)
					leased.add(client)
					yield* Effect.addFinalizer(() => release(client, session))
					return {
						...session,
						secret: opened.value.secret,
						transactionTimeout,
						settle: settleDoubt
					}
				})
			)

		return {
			role: spec.role,
			seal: config.seal,
			native,
			lease: (deadline) => leaseWith(max, deadline),
			size: Effect.sync(() => native.totalCount),
			state: Effect.sync((): PoolState => ({
				free: permits._tag === "free" ? permits.count : 0,
				attempting: pending.size + handed.size + cooling.size,
				leased: leased.size,
				waiting: permits._tag === "waiting" ? permits.queue.length : 0
			}))
		}
	})
