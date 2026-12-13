/**
 * The settle of a write's doubted COMMIT (wire/session.ts Settle, CommitDoubt): what a pool does, before a write's call
 * learns anything of a COMMIT whose answer never came, so that no caller reads the database back while the flight's
 * backend can still commit, or has committed and is not yet visible. A backend holds a COMMIT it has not read in its
 * input buffer and runs it after its client is gone; one in SyncRepWaitForLSN has its commit record written and its
 * clog set, and stays in the ProcArray, invisible, until a standby confirms it, a wait transaction_timeout never ends
 * (REL_19_0 src/backend/replication/syncrep.c, the wait loop reads only ProcDiePending and QueryCancelPending). A read
 * back before either ends answers "absent" for a write that then commits.
 *
 * The settle runs on a session of its own, the pool's login's (session.ts connectLoginSession), outside the pool's
 * permits, so it never waits behind the sessions it settles; a startup the login's CONNECTION LIMIT refuses is asked
 * again after a cooling (session.ts coolingWait), as the pool's own asks are, since the flight's backend counts against
 * the limit until it exits. Its bound is the login's transaction_timeout from the settle's start (deadline.ts
 * transactionTimeoutOf): every wait of it, the connection, each statement and the termination it awaits, ends by then.
 * It runs as the login itself, the role the flight's backend authenticated as (miscinit.c SetAuthenticatedUserId sets
 * PGPROC roleId once; SET ROLE never moves it), so pg_signal_backend's has_privs_of_role(GetUserId(), proc->roleId)
 * holds for a NOINHERIT login with no grant (signalfuncs.c); pg_terminate_backend, pg_xact_status and
 * pg_logical_emit_message carry no proacl, so PUBLIC executes them.
 *
 * - An xid the flight read (`assigned`): engine runtime/settle.ts statusSettled ends the backend while it holds the xid and reads the
 *   xid's status. `aborted`: rolledBack. `committed`: then the barrier (engine runtime/settle.ts barrier), a commit of the settle's own
 *   whose wait for synchronous replication, answered with no cancel, proves the flight's commit replicated as far as the
 *   login's synchronous_commit promises: committed; a barrier that fails, or whose wait was cancelled, proves nothing,
 *   so the commit, final and visible on the primary, stays inDoubt, as a commit after the cancel WARNING does.
 * - No xid seen (`unseen`, the connection lost before the xid's answer arrived): the backend is ended and awaited by its
 *   pid, then pg_stat_activity is read for it, so a read back after the call is decisive; grizzle itself learns no
 *   fate, inDoubt. With no xid to guard it, the termination names the pid alone: a pid PostgreSQL reused for another
 *   backend of the same login within the bound would be ended too, as pg_signal_backend itself accepts (signalfuncs.c).
 * - Anything else (the server unreached by the bound, a refusal, 42501 among them, an answer grizzle cannot read):
 *   inDoubt, never a guess.
 */
import { Clock, Duration, Effect, Result } from "effect"
import type { Scope } from "effect"
import { after, type Deadline, passed, remainingOf, type Sla } from "#adapter/deadline.ts"
import {
	type ConnectRefusal,
	type DoubtStanding,
	FlightTimedOut,
	type ServerError
} from "#adapter/errors/failures.ts"
import {
	byDeadline,
	oneShotStatement,
	rowsAlone,
	runApart,
	runCommitting
} from "#adapter/wire/batch.ts"
import {
	type CommitDoubt,
	connectLoginSession,
	coolingWait,
	roleFull,
	type Session,
	type SessionSpec,
	type Settle,
	type Settlement
} from "#adapter/wire/session.ts"
import type { OutputRows, Param } from "#compiler/plan/common.ts"
import {
	barrier,
	pidGone,
	pidTerminated,
	quoteIdent,
	sqlstates,
	statusSettled,
	textParam
} from "#compiler/plan/runtime.ts"

/** The settle's deadline passed before it could prove anything. */
const unproved = (): FlightTimedOut => new FlightTimedOut()

/**
 * A session of `spec`'s login for the scope by `deadline`: a startup refused for the login's role being full is asked
 * again after a cooling drawn from its own latency (coolingWait), any other refusal fails; past the deadline, none.
 */
const sessionBy = (
	spec: SessionSpec,
	deadline: Deadline,
	refusals: number
): Effect.Effect<Session, ConnectRefusal | FlightTimedOut, Scope.Scope> =>
	Effect.gen(function* () {
		const started = yield* Clock.monotonicTimeNanos
		const attempt = yield* connectLoginSession(spec).pipe(
			Effect.raceFirst(Effect.andThen(passed(deadline), Effect.failSync(unproved))),
			Effect.result
		)
		if (attempt._tag === "Success") {
			return attempt.success
		}
		const refusal = attempt.failure
		if (refusal._tag !== "StartupRefused" || !roleFull(refusal)) {
			return yield* refusal
		}
		const ended = yield* Clock.monotonicTimeNanos
		const cooling = yield* coolingWait(ended - started, refusals + 1)
		const left = yield* remainingOf(deadline)
		if (left._tag === "expired" || Duration.toMillis(cooling) >= left.millis) {
			return yield* unproved()
		}
		yield* Effect.sleep(cooling)
		return yield* sessionBy(spec, deadline, refusals + 1)
	})

/** The milliseconds a termination awaits: what is left of `deadline`, at least one (pg_terminate_backend's 0 waits for none). */
const terminationWait = (deadline: Deadline): Effect.Effect<number> =>
	Effect.map(remainingOf(deadline), (left) => (left._tag === "open" ? left.millis : 1))

/** A doubt the settle could not prove (Settlement `inDoubt`), with what it left (DoubtStanding). */
const inDoubt = (standing: DoubtStanding): Settlement => ({ _tag: "inDoubt", standing })

const committed: Settlement = { _tag: "committed" }

const rolledBack: Settlement = { _tag: "rolledBack" }

const unreached: Settlement = inDoubt({ _tag: "unreached" })

/** The privileges each settle statement runs on, granted to `role`, as the grant a 42501 refusal of it names. */
const grants = {
	status: (role: string) =>
		`GRANT EXECUTE ON FUNCTION pg_catalog.pg_xact_status(pg_catalog.xid8), pg_catalog.pg_terminate_backend(integer, bigint) TO ${quoteIdent(role)}`,
	terminate: (role: string) =>
		`GRANT EXECUTE ON FUNCTION pg_catalog.pg_terminate_backend(integer, bigint) TO ${quoteIdent(role)}`,
	barrier: (role: string) =>
		`GRANT EXECUTE ON FUNCTION pg_catalog.pg_logical_emit_message(boolean, text, text, boolean) TO ${quoteIdent(role)}`
} as const

/** What a refusal of a settle statement left: `refused`, naming `grant`, for the login's privileges (42501); else unreached. */
const refusedBy = (failure: ServerError, grant: string): Settlement =>
	failure.sqlstate === sqlstates.insufficientPrivilege
		? inDoubt({ _tag: "refused", grant })
		: unreached

/**
 * What pg_xact_status said of a flight's xid once its backend was ended (engine runtime/settle.ts statusSettled): `aborted`,
 * rolledBack; `committed`, a commit still to prove replicated (the barrier); anything else, `in progress` past the
 * wait among it, unreached.
 */
const fateOf = (rows: OutputRows): "committed" | "rolledBack" | "unreached" => {
	const status = rows.length === 1 ? rows[0]?.[1] : undefined
	return status === "committed" ? "committed" : status === "aborted" ? "rolledBack" : "unreached"
}

/**
 * The barrier's end (engine runtime/settle.ts barrier): committed clean, the flight's commit proved replicated, committed; refused for
 * the login's privileges, refused, naming the grant; any other end, its COMMIT unanswered, answered after the
 * replication cancel, or past the bound, unreplicated: the flight's commit is final and visible on the primary.
 */
const barrierSettled = (
	session: Session,
	deadline: Deadline,
	transactionTimeout: Sla
): Effect.Effect<Settlement> =>
	runCommitting(session, deadline, transactionTimeout, [oneShotStatement(barrier, [])]).pipe(
		Effect.as(committed),
		Effect.catch((failure): Effect.Effect<Settlement> =>
			Effect.succeed(
				failure._tag === "BatchRefused"
					? refusedBy(failure.failure, grants.barrier(session.role))
					: inDoubt({ _tag: "unreplicated" })
			)
		)
	)

/**
 * A flight whose xid never arrived (`unseen`): its backend ended by pid and pg_stat_activity read for it (engine runtime/settle.ts
 * pidTerminated, pidGone). Gone: `ended`, a read back decides; the termination refused: refused; else unreached.
 */
const endedSettled = (
	session: Session,
	deadline: Deadline,
	transactionTimeout: Sla,
	pid: Param,
	millis: Param
): Effect.Effect<Settlement> =>
	byDeadline(
		deadline,
		transactionTimeout,
		(expiry) =>
			runApart(
				session,
				[oneShotStatement(pidTerminated, [pid, millis]), oneShotStatement(pidGone, [pid])],
				expiry
			),
		unproved
	).pipe(
		Effect.map((answers): Settlement => {
			const [terminated, gone] = answers
			if (terminated !== undefined && Result.isFailure(terminated)) {
				return refusedBy(terminated.failure, grants.terminate(session.role))
			}
			return gone !== undefined && Result.isSuccess(gone) && gone.success.rows[0]?.[0] === "true"
				? inDoubt({ _tag: "ended" })
				: unreached
		}),
		Effect.orElseSucceed(() => unreached)
	)

/**
 * A flight whose xid arrived (`assigned`): its backend ended while it holds the xid and the xid's status read (engine runtime/settle.ts
 * statusSettled), then, for a commit, the barrier (barrierSettled).
 */
const statusSettledOn = (
	session: Session,
	deadline: Deadline,
	transactionTimeout: Sla,
	xid: string,
	pid: Param,
	millis: Param
): Effect.Effect<Settlement> =>
	byDeadline(
		deadline,
		transactionTimeout,
		(expiry) =>
			rowsAlone(session, oneShotStatement(statusSettled, [textParam(xid), pid, millis]), expiry),
		unproved
	).pipe(
		Effect.flatMap((rows): Effect.Effect<Settlement> => {
			switch (fateOf(rows)) {
				case "committed":
					return barrierSettled(session, deadline, transactionTimeout)
				case "rolledBack":
					return Effect.succeed(rolledBack)
				case "unreached":
					return Effect.succeed(unreached)
			}
		}),
		Effect.catch((failure): Effect.Effect<Settlement> =>
			Effect.succeed(
				failure._tag === "ServerError" ? refusedBy(failure, grants.status(session.role)) : unreached
			)
		)
	)

/** The settle of `doubt` on `session` by `deadline` (see the header). */
const settleOn = (
	session: Session,
	deadline: Deadline,
	transactionTimeout: Sla,
	doubt: CommitDoubt
): Effect.Effect<Settlement> =>
	Effect.flatMap(terminationWait(deadline), (wait) => {
		const pid = textParam(String(doubt.backendPid))
		const millis = textParam(String(wait))
		const seen = doubt.xid
		switch (seen._tag) {
			case "unseen":
				return endedSettled(session, deadline, transactionTimeout, pid, millis)
			case "assigned":
				return statusSettledOn(session, deadline, transactionTimeout, seen.xid, pid, millis)
		}
	})

/**
 * The Settle of a pool of `spec`'s login whose role's transaction_timeout is `transactionTimeout` (see the header): each
 * doubt settled on a session of its own, by its own deadline, `transactionTimeout` after it starts; a session not had
 * by then, unreached.
 */
export const settleOver =
	(spec: SessionSpec, transactionTimeout: Sla): Settle =>
	(doubt) =>
		Effect.flatMap(after(transactionTimeout), (deadline) =>
			sessionBy(spec, deadline, 0).pipe(
				Effect.flatMap((session) => settleOn(session, deadline, transactionTimeout, doubt)),
				Effect.scoped,
				Effect.orElseSucceed(() => unreached)
			)
		)
