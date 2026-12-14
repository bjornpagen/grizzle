import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Data, Effect, Fiber, Formatter, Option, String as Str } from "effect"
import { trusted } from "#compiler/core/trusted.ts"
import type { PgConnection, SqlError } from "#test/support/pg.ts"

/**
 * PostgreSQL 19's heavyweight lock tags, by the names pg_locks gives them (utils/adt/lockfuncs.c LockTagTypeNames): a
 * closed roster, which a waited lock's type is parsed against.
 */
const lockTypes = [
	"relation",
	"extend",
	"frozenid",
	"page",
	"tuple",
	"transactionid",
	"virtualxid",
	"spectoken",
	"object",
	"userlock",
	"advisory",
	"applytransaction"
] as const
type LockType = (typeof lockTypes)[number]

/** The heavyweight lock modes by their pg_locks names (lmgr/lock.c lock_mode_names): a waited lock's mode is one. */
const lockModes = [
	"AccessShareLock",
	"RowShareLock",
	"RowExclusiveLock",
	"ShareUpdateExclusiveLock",
	"ShareLock",
	"ShareRowExclusiveLock",
	"ExclusiveLock",
	"AccessExclusiveLock"
] as const
type LockMode = (typeof lockModes)[number]

/**
 * The one lock tag whose wait orders nothing: LOCKTAG_RELATION_EXTEND. buffer/bufmgr.c ExtendBufferedRelShared takes it
 * (LockRelationForExtension) to add a relation's pages and releases it (UnlockRelationForExtension) once they are added,
 * waiting on no other heavyweight lock between, so lmgr/deadlock.c FindLockCycleRecurseMember draws no wait edge from
 * it: a wait on it ends whatever any session does next. Two calls inserting into one relation at once meet at it
 * whatever units they write. Every other tag may be held while its holder waits on another lock (a GIN metapage's
 * `page` lock across ginInsertCleanup's comparisons among them), so a wait on it is reported.
 */
const unorderedLock = "extend" satisfies LockType

/** The lock types a barrier reports a wait on: every lock tag but the one whose wait orders nothing (unorderedLock). */
type WaitedLockType = Exclude<LockType, typeof unorderedLock>

/** A backend's wait on other backends, on a heavyweight lock a holder may keep while it waits in turn. */
export interface LockWait {
	readonly pid: number
	/**
	 * The ungranted pg_locks entry: lock type and requested mode, e.g. `transactionid` and `ShareLock`, the lock type also
	 * the wait event pg_stat_activity names for the wait.
	 */
	readonly locktype: WaitedLockType
	readonly mode: LockMode
	/** The backends it waits on: pg_blocking_pids, those holding or queued ahead for the lock. */
	readonly blockedBy: ReadonlyArray<number>
}

/**
 * The backends backend $1 waits on: pg_blocking_pids, those holding or queued ahead for the heavyweight lock it waits
 * for, empty when it waits for none. Every role sees it, so the barrier reads the wait of a backend of any login, an
 * owner login's (substrate.ts ownerLogin) included, whose pg_stat_activity wait columns no viewer without its
 * privileges sees and the owner never has.
 */
const blockersQuery = `SELECT array_to_string(pg_catalog.pg_blocking_pids($1::int4), ',')`

/**
 * Backend $1's ungranted heavyweight lock other than the unordered one (unorderedLock): its type, its mode, and its
 * identity, the lock's whole tag with its mode and the instant its wait began (pg_locks.waitstart), which no two waits
 * of one backend share. No row where the backend waits on none, on the unordered lock, or has not yet stamped its wait's
 * start. Read on either side of a read of its blockers, never to find whether it waits.
 */
const waitedLockQuery = `SELECT l.locktype::text, l.mode::text, pg_catalog.concat_ws(':', l.locktype, l.database, l.relation, l.page, l.tuple, l.virtualxid, l.transactionid, l.classid, l.objid, l.objsubid, l.mode, l.waitstart)
FROM pg_catalog.pg_locks AS l
WHERE l.pid = $1::int4 AND NOT l.granted AND l.waitstart IS NOT NULL AND l.locktype <> '${unorderedLock}'`

/** A row of blockersQuery: the list of pids, comma-separated, empty when the backend waits on none. */
type BlockersRow = readonly [onLock: string]

/** A row of waitedLockQuery. */
type WaitedLockRow = readonly [locktype: string, mode: string, identity: string]

/** The pids a comma-separated list names. */
const pidsOf = (list: string): ReadonlyArray<number> =>
	list.length === 0 ? [] : Arr.map(Str.split(list, ","), Number)

/** `text` as a member of `roster`; one it is not is a defect: pg_locks naming `what` outside PostgreSQL 19's roster. */
const parsedName = <T extends string>(roster: ReadonlyArray<T>, text: string, what: string) =>
	Option.match(
		Arr.findFirst(roster, (name) => name === text),
		{
			onNone: () =>
				Effect.die(new Error(`pg_locks names ${what} ${text}, outside PostgreSQL 19's`)),
			onSome: (name) => Effect.succeed(name)
		}
	)

/** The lock types a wait is reported on (WaitedLockType). */
const waitedLockTypes = Arr.filter(lockTypes, (t): t is WaitedLockType => t !== unorderedLock)

/**
 * Backend `pid`'s ungranted lock other than the unordered one, read on `observer`: its type, mode and identity
 * (waitedLockQuery), or undefined.
 */
const waitedLockOf = (observer: PgConnection, pid: number) =>
	Effect.gen(function* () {
		const [row] = yield* observer.queryValues(waitedLockQuery, [pid])
		if (row === undefined) {
			return undefined
		}
		const [locktype, mode, identity] = trusted<WaitedLockRow>(row)
		return {
			locktype: yield* parsedName(waitedLockTypes, locktype, "the lock type"),
			mode: yield* parsedName(lockModes, mode, "the lock mode"),
			identity
		}
	})

/**
 * The lock wait of backend `pid`, read on `observer`, or undefined when it waits on no heavyweight lock or on the
 * unordered one (unorderedLock). Each of pg_locks and pg_blocking_pids reads the lock manager at its own instant, so
 * once a first read finds the backend blocked, its blockers are read between two reads of its waited lock, and the
 * wait is reported only where both name the one wait (its identity, waitstart among it): the blockers are that wait's,
 * never another lock's the backend moved to between reads. Otherwise it is undefined, and the next poll reads again.
 */
export const lockWaitOf = (
	observer: PgConnection,
	pid: number
): Effect.Effect<LockWait | undefined, SqlError> =>
	Effect.gen(function* () {
		const blockersOf = Effect.map(observer.queryValues(blockersQuery, [pid]), ([row]) => {
			const [onLock] = trusted<BlockersRow>(defined(row, "the blockers query's one row"))
			return pidsOf(onLock)
		})
		if ((yield* blockersOf).length === 0) {
			return undefined
		}
		const before = yield* waitedLockOf(observer, pid)
		if (before === undefined) {
			return undefined
		}
		const blockedBy = yield* blockersOf
		const after = yield* waitedLockOf(observer, pid)
		return after?.identity === before.identity && blockedBy.length > 0
			? { pid, locktype: before.locktype, mode: before.mode, blockedBy }
			: undefined
	})

/**
 * The wait backend `waiter` was seen in for `holder` before `fiber` ended, its lock type and mode those of the lock it
 * waits at, or "ended" where the fiber ended first, polled on `observer` until the fiber ends or pg_locks shows it
 * blocked by `holder`: a wait that never comes ends the poll with the fiber, so it fails where it happens, never by the
 * hang guard. Each backend is read at every poll, a grizzle actor's being the connection its call holds then, none
 * before it leases one.
 */
export const waitedOrEnded = <A, E>(
	observer: PgConnection,
	fiber: Fiber.Fiber<A, E>,
	waiter: Effect.Effect<Option.Option<number>>,
	holder: Effect.Effect<Option.Option<number>>
): Effect.Effect<LockWait | "ended", SqlError> =>
	Effect.gen(function* () {
		for (;;) {
			if (fiber.pollUnsafe() !== undefined) {
				return "ended" as const
			}
			const backends = Option.all([yield* waiter, yield* holder])
			if (Option.isSome(backends)) {
				const [waiting, holding] = backends.value
				const wait = yield* lockWaitOf(observer, waiting)
				if (wait?.blockedBy.includes(holding) === true) {
					return wait
				}
			}
			yield* Effect.yieldNow
		}
	})

/**
 * The lock-wait barrier: waits until a backend is observed blocked on a heavyweight lock.
 *
 * Tests never sleep to let a concurrent statement "probably" reach its lock; they poll the backend's blockers until it
 * is waiting (lockWaitOf). Each poll is one round trip on the observer session, issued back to back; nothing waits
 * on a timer and nothing is judged by time. A wait that is never observed holds its case until the case's hang guard
 * (caseHang) reports it hung.
 *
 * Polls from `observer`, a connection that is not one of the sessions under test, until backend `pid` waits on a
 * lock (and, with `blockedBy`, until that backend blocks it). The observer's statements are not counted.
 */
export const awaitLockWait = (
	observer: PgConnection,
	pid: number,
	blockedBy: Option.Option<number>
): Effect.Effect<LockWait, SqlError> =>
	Effect.gen(function* () {
		for (;;) {
			const wait = yield* lockWaitOf(observer, pid)
			if (
				wait !== undefined &&
				Option.match(blockedBy, {
					onNone: () => true,
					onSome: (holder) => wait.blockedBy.includes(holder)
				})
			) {
				return wait
			}
			yield* Effect.yieldNow
		}
	})

/**
 * The backends of a role that the holder blocks: pg_blocking_pids lists the backends holding or queued ahead for the
 * lock a backend waits on, so the waiter is found by its holder's pid and its own role, never by what it runs.
 */
const blockedByQuery = `SELECT a.pid FROM pg_catalog.pg_stat_activity AS a WHERE a.usename = $2::name AND $1::int4 = ANY (pg_catalog.pg_blocking_pids(a.pid)) ORDER BY a.pid`

/**
 * Polls from `observer` until exactly one backend of `role` (the login role of the waiter, never the holder's own) is
 * blocked by `holder`, and returns its lock wait. Each backend pg_blocking_pids finds behind `holder` is read by
 * lockWaitOf, and only a wait that still names `holder` counts: one at the unordered lock, or one the backend left
 * between reads, is none. Several such waits make the barrier ambiguous, a defect of the schedule.
 */
export const awaitBlockedBy = (
	observer: PgConnection,
	holder: number,
	role: string
): Effect.Effect<LockWait, SqlError> =>
	Effect.gen(function* () {
		for (;;) {
			const blocked = yield* observer.queryValues(blockedByQuery, [holder, role])
			const waits = yield* Effect.forEach(blocked, ([pid]) => lockWaitOf(observer, Number(pid)))
			const [only, ...more] = Arr.filter(
				waits,
				(wait): wait is LockWait => wait?.blockedBy.includes(holder) === true
			)
			if (only !== undefined && more.length > 0) {
				return yield* Effect.die(
					new Error(
						`${holder} blocks ${more.length + 1} backends of ${role}: the barrier cannot tell which one the schedule waits for`
					)
				)
			}
			if (only !== undefined) {
				return only
			}
			yield* Effect.yieldNow
		}
	})

/** A call a barrier awaited ended before the barrier saw it blocked, with how it ended (`blockedBefore`). */
class EndedUnblocked extends Data.TaggedError("EndedUnblocked")<{ readonly exit: string }> {}

/**
 * `barrier`, a lock-wait barrier awaiting the backend of `call`, raced against the call's own end: the wait it sees,
 * or EndedUnblocked with the call's exit where the call ends first. A barrier polls until it sees the wait, so one that
 * awaited a call that already ended, refused or answered before it ever reached the lock, would poll until the case's
 * hang guard: a call that ends unblocked fails the case at once with its outcome, never by a hang (test/pg/live/errors,
 * whose edit was refused 42501 before it reached the row the direct writer held).
 */
export const blockedBefore = <E, A, E2>(
	barrier: Effect.Effect<LockWait, E>,
	call: Fiber.Fiber<A, E2>
): Effect.Effect<LockWait, E | EndedUnblocked> =>
	Effect.raceFirst(
		barrier,
		call.pipe(
			Fiber.await,
			Effect.flatMap((exit) => Effect.fail(new EndedUnblocked({ exit: Formatter.format(exit) })))
		)
	)
