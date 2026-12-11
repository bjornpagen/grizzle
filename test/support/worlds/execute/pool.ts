import { Effect, Option, Ref, Result, type Scope } from "effect"
import { Pool, type PoolClient } from "pg"
import type { PgPool } from "#adapter/types/driver.ts"
import { oneShotStatement } from "#adapter/wire/batch.ts"
import type { SessionPool } from "#adapter/wire/pool.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { claimsReaderName } from "#compiler/physical/ddl/session.ts"
import { leaseOf } from "#test/support/deadline.ts"
import { runAlone } from "#test/support/pg.ts"
import { testSql } from "#test/support/sql.ts"
import type { Probe } from "#test/support/worlds/model/types.ts"

/**
 * The pg Pool a login's DbLayer builds (SessionPool native): grizzle's pool is node-postgres's own, whose `acquire`
 * event names the backend of each connection a lease takes.
 */
const isNativePool = (pool: PgPool): pool is PgPool & Pool => pool instanceof Pool

/** The backend of the connection a pool most recently leased. */
const leasedBackend = (client: unknown): number | undefined =>
	client instanceof Object && "processID" in client && typeof client.processID === "number"
		? client.processID
		: undefined

/**
 * A Db's pool whose every lease records, while the lease holds its connection, that connection's backend in `held`, and
 * none once the lease ends: pg's Pool names a lease's client in its `acquire` event just before it answers that lease,
 * resuming it in that same call (makePool), so the last client named when a lease returns is its own, whatever other
 * leases the pool serves meanwhile. Each Db records its own lease, so a Db's backend is never another Db's of the same
 * login, whose pool serves both.
 */
export const leaseRecording = (
	pool: SessionPool,
	held: Ref.Ref<Option.Option<number>>
): SessionPool => ({
	...pool,
	lease: (deadline) =>
		Effect.gen(function* () {
			const native = pool.native
			if (!isNativePool(native)) {
				return yield* Effect.die(new Error("a login's pool is not node-postgres's Pool"))
			}
			const handed: { pid: number | undefined } = { pid: undefined }
			const onAcquire = (client: PoolClient): void => {
				handed.pid = leasedBackend(client)
			}
			native.on("acquire", onAcquire)
			const session = yield* Effect.ensuring(
				pool.lease(deadline),
				Effect.sync(() => {
					native.off("acquire", onAcquire)
				})
			)
			const pid = handed.pid
			if (pid === undefined) {
				return yield* Effect.die(new Error("a Db's lease named no backend"))
			}
			yield* Effect.acquireRelease(Ref.set(held, Option.some(pid)), () =>
				Ref.set(held, Option.none())
			)
			return session
		})
})

/**
 * The backend a lease of `pool` holds now, none between its leases, read while the scope lasts: pg's Pool names each
 * lease's client in its `acquire` event just before it answers that lease and each return in its `release` event, so a
 * connection the pool opened in place of one it dropped (as it drops one whose call was interrupted mid-statement) is
 * the one read once a lease holds it. For a pool only one Db leases from, one call at a time: a grizzle actor's, whose
 * Db opens a DbLayer of its own.
 */
export const heldBackend = (
	pool: Pick<SessionPool, "native">
): Effect.Effect<Effect.Effect<Option.Option<number>>, never, Scope.Scope> =>
	Effect.suspend(() => {
		const native = pool.native
		if (!isNativePool(native)) {
			return Effect.die(new Error("a login's pool is not node-postgres's Pool"))
		}
		const held: { pid: Option.Option<number> } = { pid: Option.none() }
		const onAcquire = (client: PoolClient): void => {
			held.pid = Option.fromNullishOr(leasedBackend(client))
		}
		const onRelease = (): void => {
			held.pid = Option.none()
		}
		return Effect.as(
			Effect.acquireRelease(
				Effect.sync(() => {
					native.on("acquire", onAcquire)
					native.on("release", onRelease)
				}),
				() =>
					Effect.sync(() => {
						native.off("acquire", onAcquire)
						native.off("release", onRelease)
					})
			),
			Effect.sync(() => held.pid)
		)
	})

/** A pooled connection in an aborted transaction, which refuses every statement. */
const aborted: Probe = { transaction: "aborted" }

/**
 * current_user, the transaction's claims (the installation's claims reader, `''` where none are entered) and the backend
 * of a pooled connection. Whether it is inside a transaction is not
 * among them: its statements run on the extended protocol, where Parse, or the Bind of a parsed statement, starts the
 * implicit transaction at its own statement timestamp and Execute sets another (PostgreSQL 19 postgres.c PostgresMain,
 * xact.c StartTransaction), so statement_timestamp() and transaction_timestamp() differ inside an explicit transaction
 * and outside one alike. Every cell answers as the server's output text, so the probe names no type for a session's
 * search_path to resolve.
 */
const pooledSql = (installation: string): string =>
	`SELECT current_user, coalesce(${quoteIdent(installation)}.${quoteIdent(claimsReaderName)}(), ''), pg_catalog.pg_backend_pid()`

/**
 * What an idle pooled connection carries between transactions, read on a session leased as a Db's transactions lease
 * one, through its pool's permits (wire/pool.ts SessionPool.lease). Where it stands is the status of the last
 * ReadyForQuery its connection read, which pg keeps on its client (`getTransactionStatus`), read before anything is sent:
 * idle, in a transaction, or in an aborted one. The client is the one pg's Pool names in its `acquire` event just before
 * it answers the lease's ask, which resumes the lease in that same call (makePool), so the last client named when the
 * lease returns is the leased session's, whatever other leases the pool serves meanwhile; the read's backend confirms
 * it. An aborted transaction refuses the read (25P02); otherwise it shows current_user and the claims setting. Any other
 * outcome is a defect of the run: an open session's pool always leases, and its connection answers the read. The
 * session goes back to the pool as it was found.
 */
export const probePool = (pool: SessionPool, installation: string): Effect.Effect<Probe> =>
	Effect.scoped(
		Effect.gen(function* () {
			const native = pool.native
			if (!isNativePool(native)) {
				return yield* Effect.die(new Error("a login's pool is not node-postgres's Pool"))
			}
			const handed: { client: PoolClient | undefined } = { client: undefined }
			const onAcquire = (client: PoolClient): void => {
				handed.client = client
			}
			yield* Effect.acquireRelease(
				Effect.sync(() => native.on("acquire", onAcquire)),
				() => Effect.sync(() => native.off("acquire", onAcquire))
			)
			const session = yield* Effect.orDie(leaseOf(pool))
			const client = handed.client
			if (client === undefined) {
				return yield* Effect.die(new Error("the pooled probe's lease named no client"))
			}
			/**
			 * A client pg's Pool just connected is handed over from inside its first ReadyForQuery's handling, before pg
			 * records that ReadyForQuery's status (client.js _handleReadyForQuery calls back first), so the status is
			 * read once the handover's call has returned.
			 */
			let status = client.getTransactionStatus()
			while (status === null) {
				yield* Effect.yieldNow
				status = client.getTransactionStatus()
			}
			const read = yield* Effect.result(
				runAlone(session, oneShotStatement(testSql(pooledSql(installation)), []))
			)
			if (status === "E") {
				return Result.isFailure(read) &&
					read.failure._tag === "BatchRefused" &&
					read.failure.failure.sqlstate === "25P02"
					? aborted
					: yield* Effect.die(
							new Error("the pooled probe's aborted transaction did not refuse the read")
						)
			}
			if (Result.isFailure(read)) {
				return yield* Effect.die(read.failure)
			}
			const [user, claims, backend] = read.success.rows[0] ?? []
			if (user === undefined || claims === undefined) {
				return yield* Effect.die(new Error("the pooled probe read no row"))
			}
			if (Number(backend) !== leasedBackend(client)) {
				return yield* Effect.die(
					new Error("the pooled probe read another backend than its lease's")
				)
			}
			const probe: Probe = {
				transaction: status === "T" ? "in-transaction" : "idle",
				currentUser: user,
				claims
			}
			return probe
		})
	)
