/**
 * The lock-wait barrier (test/support/substrate/barrier.ts lockWaitOf) against PostgreSQL 19: it reports a backend's
 * wait on any heavyweight lock but the one whose wait orders nothing, a relation's extension lock (unorderedLock), which
 * its holder takes and releases around adding pages, waiting on nothing between. Two calls that insert into one
 * relation at once meet at it whatever units they write (test/pg/isolation/upkeep.test.ts, whose race read such a wait
 * as one call waiting on another's transaction).
 *
 * A case stands backends at one kind of lock and reads the barrier there:
 * - `extend`: four owner sessions insert many rows each into one empty table at once, round after round (the table
 *   truncated between), until a poll finds a backend at `extend` in pg_locks, reads the barrier on it, and finds it at
 *   that same wait (its waitstart) again after, so the barrier was read while the backend stood at `extend`.
 * - `advisory` and `page`: as the bootstrap superuser, a GIN operator class over int4[] whose comparison first takes the
 *   advisory lock 1 shared, and, as the owner, a table of two rows under an index of that class, both in its pending
 *   list. A gate session holds the advisory lock 1 in an open transaction; a first cleanup of the pending list
 *   (gin_clean_pending_list) takes the index's metapage lock (LOCKTAG_PAGE, gin/ginfast.c ginInsertCleanup) and waits on
 *   the gate in its first comparison; a second cleanup waits at `page` on the first, as pg_locks shows. The barrier is
 *   read on both, then the gate commits and both end.
 *
 * Oracle: specification, PostgreSQL 19's lock manager: a backend at `extend` waits on no transaction, so the barrier
 * reports none; the first cleanup waits on the gate's transaction, advisory ShareLock blocked by the gate alone; the
 * second waits at page ExclusiveLock on the first, which holds it while it waits on the gate in turn.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Fiber } from "effect"
import { quoteIdent } from "#compiler/core/text.ts"
import { type LockWait, lockWaitOf } from "#test/support/substrate/barrier.ts"
import {
	baseSubstrate,
	ownerSession,
	Substrate,
	type SubstrateShape
} from "#test/support/substrate/substrate.ts"

/** The lock a case stands a backend at and reads the barrier on. */
type Stood = "extend" | "advisory" | "page"

const stoodGen: Gen<Stood> = (source) =>
	source.draw(element(["extend", "advisory", "page"] as const))

/**
 * Backend $1's ungranted lock of type $2, by the instant its wait began (pg_locks.waitstart), read from pg_locks itself:
 * no row where it waits at no such lock or has not yet stamped its wait's start.
 */
const ungrantedQuery = `SELECT l.waitstart::text FROM pg_catalog.pg_locks AS l
WHERE l.pid = $1::int4 AND NOT l.granted AND l.locktype = $2::text AND l.waitstart IS NOT NULL`

/** The instant backend `pid`'s wait at a lock of type `locktype` began, or undefined where it waits at none. */
const waitingAt = (s: SubstrateShape, pid: number, locktype: Stood) =>
	Effect.map(s.admin.queryValues(ungrantedQuery, [pid, locktype]), ([row]) =>
		row === undefined ? undefined : String(row[0])
	)

/** Polls until backend `pid` waits at a lock of type `locktype`, as pg_locks shows it. */
const awaitWaitingAt = (s: SubstrateShape, pid: number, locktype: Stood) =>
	Effect.gen(function* () {
		while ((yield* waitingAt(s, pid, locktype)) === undefined) {
			yield* Effect.yieldNow
		}
	})

/**
 * The barrier read on a backend standing at `extend`: four sessions insert rows into one empty table at once, polled
 * backend by backend while any runs; a poll that finds a backend at `extend` reads the barrier on it, then finds it at
 * that same wait again, and so answers what the barrier read there. Rounds repeat over the table truncated until one
 * poll does; a case that never meets the lock is held until its hang guard.
 */
const barrierAtExtend = (s: SubstrateShape) =>
	Effect.gen(function* () {
		yield* s.admin.queryValues(
			"CREATE TABLE barrier.w (a int4, b text) WITH (autovacuum_enabled = off)",
			[]
		)
		const writers = yield* Effect.forEach([0, 1, 2, 3], (i) =>
			s.session({ ...ownerSession(), label: `barrier writer ${i}` })
		)
		for (;;) {
			yield* s.admin.queryValues("TRUNCATE barrier.w", [])
			const calls = yield* Effect.forEach(writers, (w) =>
				Effect.forkChild(
					w.values(
						"INSERT INTO barrier.w SELECT g, pg_catalog.repeat('x', 500) FROM pg_catalog.generate_series(1, 20000) AS g",
						[]
					)
				)
			)
			const read: Array<{ readonly read: LockWait | undefined }> = []
			while (read.length === 0 && Arr.some(calls, (f) => f.pollUnsafe() === undefined)) {
				for (const w of writers) {
					const before = yield* waitingAt(s, w.pid, "extend")
					if (before !== undefined) {
						const barrier = yield* lockWaitOf(s.admin, w.pid)
						if ((yield* waitingAt(s, w.pid, "extend")) === before) {
							read.push({ read: barrier })
							break
						}
					}
				}
				yield* Effect.yieldNow
			}
			yield* Effect.forEach(calls, Fiber.join)
			const [seen] = read
			if (seen !== undefined) {
				return seen.read
			}
		}
	})

/**
 * The barrier read on the first cleanup, waiting on the gate's advisory lock, and on the second, waiting at the first's
 * GIN metapage lock (`page`), with the gate's backend and the first's: each read once pg_locks shows the backend at its
 * lock, and the gate committed and both cleanups ended after.
 */
const barrierAtGate = (s: SubstrateShape) =>
	Effect.gen(function* () {
		yield* s.superuser(
			"CREATE FUNCTION barrier.gated_cmp(int4, int4) RETURNS int4 LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_catalog.pg_advisory_xact_lock_shared(1); RETURN pg_catalog.btint4cmp($1, $2); END $$"
		)
		yield* s.superuser(
			"CREATE OPERATOR CLASS barrier.gated_ops FOR TYPE int4[] USING gin AS OPERATOR 1 pg_catalog.&&(anyarray, anyarray), FUNCTION 1 barrier.gated_cmp(int4, int4), FUNCTION 2 pg_catalog.ginarrayextract(anyarray, internal, internal), FUNCTION 3 pg_catalog.ginqueryarrayextract(anyarray, internal, int2, internal, internal, internal, internal), FUNCTION 4 pg_catalog.ginarrayconsistent(internal, int2, anyarray, int4, internal, internal, internal, internal), STORAGE int4"
		)
		yield* s.admin.queryValues(
			"CREATE TABLE barrier.t (a int4[]) WITH (autovacuum_enabled = off)",
			[]
		)
		yield* s.admin.queryValues(
			"CREATE INDEX t_a ON barrier.t USING gin (a barrier.gated_ops) WITH (fastupdate = on)",
			[]
		)
		yield* s.admin.queryValues("INSERT INTO barrier.t VALUES ('{1,2,3}'), ('{4,5}')", [])
		const gate = yield* s.session({ ...ownerSession(), label: "barrier gate" })
		const first = yield* s.session({ ...ownerSession(), label: "barrier first cleanup" })
		const second = yield* s.session({ ...ownerSession(), label: "barrier second cleanup" })
		yield* gate.values("BEGIN", [])
		yield* gate.values("SELECT pg_catalog.pg_advisory_xact_lock(1)", [])
		const clean = "SELECT pg_catalog.gin_clean_pending_list('barrier.t_a'::regclass)"
		const firstCall = yield* Effect.forkChild(first.values(clean, []))
		yield* awaitWaitingAt(s, first.pid, "advisory")
		const secondCall = yield* Effect.forkChild(second.values(clean, []))
		yield* awaitWaitingAt(s, second.pid, "page")
		const firstWait = yield* lockWaitOf(s.admin, first.pid)
		const secondWait = yield* lockWaitOf(s.admin, second.pid)
		yield* gate.values("COMMIT", [])
		yield* Fiber.join(firstCall)
		yield* Fiber.join(secondCall)
		return { gate: gate.pid, first: first.pid, second: second.pid, firstWait, secondWait }
	})

/** The barrier reports a wait at every lock but a relation's extension lock, whose wait orders nothing. */
export const theBarrierReportsEveryLockWaitButOneAtARelationsExtensionLock = property.exhaust(
	finite(stoodGen),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		box: "a backend inserting beside three others into one empty table, read at extend; a GIN pending-list cleanup waiting on a gate's advisory lock; and a second cleanup waiting at the first's metapage lock",
		situations: ["extend", "advisory", "page"] satisfies ReadonlyArray<Reached<Stood>>,
		check:
			({ substrate }, c: Case<Stood>) =>
			(stood) =>
				Effect.scoped(
					Effect.gen(function* () {
						c.note(stood)
						const { substrate: s } = yield* substrate
						yield* s.superuser(`CREATE SCHEMA barrier AUTHORIZATION ${quoteIdent(s.owner.role)}`)
						switch (stood) {
							case "extend": {
								const read = yield* barrierAtExtend(s)
								assert.equal(read, undefined, "a backend at extend waits on no transaction")
								return
							}
							case "advisory": {
								const at = yield* barrierAtGate(s)
								assert.deepEqual(
									at.firstWait,
									{ pid: at.first, locktype: "advisory", mode: "ShareLock", blockedBy: [at.gate] },
									"the first cleanup waits on the gate's transaction"
								)
								return
							}
							case "page": {
								const at = yield* barrierAtGate(s)
								assert.deepEqual(
									at.secondWait,
									{
										pid: at.second,
										locktype: "page",
										mode: "ExclusiveLock",
										blockedBy: [at.first]
									},
									"the second cleanup waits at the first's metapage lock, which the first holds while it waits on the gate"
								)
								return
							}
						}
					})
				),
		oracle: {
			kind: "specification",
			name: "PostgreSQL 19's lock manager: a relation's extension lock is held around adding pages alone (buffer/bufmgr.c ExtendBufferedRelShared, lmgr/deadlock.c FindLockCycleRecurseMember), every other lock may be held across a wait"
		},
		kept: [],
		kills: [
			{
				file: "test/support/substrate/barrier.ts",
				original: 'const unorderedLock = "extend" satisfies LockType',
				replacement: 'const unorderedLock = "frozenid" satisfies LockType',
				why: "The barrier reports a wait at extend: a backend adding pages beside another reads as waiting on that one's transaction, as upkeep's race read two calls of different units meeting at a stored table's extension lock."
			},
			{
				file: "test/support/substrate/barrier.ts",
				original: "AND NOT l.granted AND l.waitstart IS NOT NULL",
				replacement: "AND NOT l.granted AND l.locktype <> 'page' AND l.waitstart IS NOT NULL",
				why: "The barrier never reports a wait at page: the second cleanup, waiting on the first while the first waits on the gate's transaction, reads as waiting on nothing, and a race polling it until it waits spins until its hang guard."
			}
		],
		show: (stood) => stood
	}
)
