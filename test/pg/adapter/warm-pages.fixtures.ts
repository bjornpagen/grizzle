/** What warm-pages.test.ts reads: its schema, its template, its space, the warm count and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Data, Effect, Fiber, Formatter, Layer } from "effect"
import { Db } from "#adapter/public/db.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { bounded } from "#test/support/deadline.ts"
import { pgCluster } from "#test/support/env.ts"
import type { Generated } from "#test/support/install-migrate.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { sourcedDbLayer } from "#test/support/live-layer.ts"
import { clusterConnection, poolHolding } from "#test/support/pg.ts"
import { fixtureTemplate, openedIn } from "#test/support/pg/reads/support.ts"
import { awaitBlockedBy, blockedBefore } from "#test/support/substrate/barrier.ts"
import { openSession } from "#test/support/substrate/session.ts"
import type { SubstrateCase } from "#test/support/substrate/substrate.ts"

const Note = relation("Note", { id: int4, n: int4 }, ["id"])

/** One relation, read by its key. */
const Notes = schema("warm_pages", [Note], [])

/** The login's one program: a read of one note by its key. */
const programs = Object.freeze({
	read: query(Notes).rule((r) => {
		const { n } = v(Note, "note")
		return r.match(Note, { id: param("id", int4), n }).find({ n })
	})
})

const warmInstall = Object.freeze({ label: "warm_pages", programs })

/** Notes installed as `grizzle generate` drafts it, once per member: the template every case clones. */
export const warmPagesTemplate = fixtureTemplate(import.meta, Notes, warmInstall)

/** The notes a case's clone holds, the one its read asks for among them. */
const notes = [
	{ id: 1, n: 10 },
	{ id: 2, n: 20 }
] as const

/**
 * What happens between a warm read counted alone and its next count: nothing (`again`), or another database of the
 * member commits a transaction whose invalidation messages overflow the member's queue while the read waits on a lock,
 * so the read's session, which reads no message while it waits, is reset (`reset`): every cache of it emptied and
 * every plan of it made again at its next statement, as a migration of another database leaves every session of the
 * server that was not reading the queue.
 */
export type WarmPagesFeature = "again" | "reset"

export const warmPagesGen: Gen<WarmPagesFeature> = (source) =>
	source.draw(element<WarmPagesFeature>(["again", "reset"]))

/**
 * The messages PostgreSQL's shared invalidation queue holds (PostgreSQL 19.0 sinvaladt.c MAXNUMMESSAGES): a writer
 * that needs room past them resets every backend that has not read them (SICleanupQueue).
 *
 * @limitKind derived
 * @owner warm-pages.fixtures.ts, the burst of another database
 * @unit invalidation messages
 * @scope the shared invalidation queue of one member, every database of it
 * @derivation MAXNUMMESSAGES, a compile-time constant of PostgreSQL 19.0 (src/backend/storage/ipc/sinvaladt.c)
 * @from PostgreSQL's source; a repin past 19.0 reads it again
 */
const invalidationQueueMessages = 4096

/**
 * The burst: one transaction of a session of another database, the member's owner database, rewriting its own
 * temporary table's pg_class row once per message the queue holds (ALTER TABLE ... SET (fillfactor)), each rewrite
 * queueing at least the row's catalog cache invalidation, which PostgreSQL never merges (inval.c
 * AddCatcacheInvalidationMessage), so its COMMIT sends more messages than the queue holds. The table is dropped at
 * that COMMIT, so the burst leaves nothing behind.
 */
const burstSql = [
	"BEGIN",
	"CREATE TEMPORARY TABLE warm_pages_burst (a pg_catalog.int4) ON COMMIT DROP",
	`DO $$ BEGIN FOR i IN 1..${String(invalidationQueueMessages)} LOOP EXECUTE pg_catalog.format('ALTER TABLE pg_temp.warm_pages_burst SET (fillfactor = %s)', 10 + i % 91); END LOOP; END $$`,
	"COMMIT"
] as const

/**
 * The settings that turn pg_stat_statements on in the case's database alone (@bjornpagen/testing/pg settings.ts
 * preloadSettings, where every member holds it preloaded and inert), each the owner's to set: a backend that connects
 * after them counts every statement's pages and plans, in functions too.
 */
const tracked = [
	"compute_query_id = 'on'",
	"pg_stat_statements.track = 'all'",
	"pg_stat_statements.track_planning = 'on'"
] as const

/**
 * A call that planned a statement, a function's among them, and the pages it read: its session's caches did not hold
 * what it reads, so the pages are its own and the refill of the caches another session emptied, which is no warm count.
 */
class NotWarm extends Data.TaggedError("NotWarm")<{
	readonly planned: bigint
	readonly pages: bigint
}> {}

/**
 * One case on a fresh clone: the clone's backends counting every statement (pg_stat_statements, track all, with its
 * plans, for the database alone), the login's layer over a pool of one session, its read called twice to warm it,
 * then counted warm: the pages its statements read, every top-level statement of the login's roles, and none planned.
 * Then, by the case's feature, nothing, or the read called while another session holds its relation locked and another
 * database's burst commits (`burstSql`), which resets the read's session, so that call plans its statements again and
 * is no warm count (NotWarm), and the read is called once more, which plans again the statements that call ran before
 * the reset reached it, its prologue's. Then the read is counted warm again, and its pages are the alone count's: a
 * warm count is the pages of the read's pinned plan alone, whatever another session of the server did before it.
 */
export const runWarmPages = (
	taken: SubstrateCase<Generated>,
	feature: WarmPagesFeature,
	c: Case<WarmPagesFeature>
) =>
	Effect.gen(function* () {
		c.note(feature)
		const o = yield* openedIn(Notes, { Note: notes }, warmInstall, taken)
		const substrate = taken.substrate
		for (const setting of tracked) {
			yield* substrate.admin.query(
				`ALTER DATABASE ${quoteIdent(substrate.database)} SET ${setting}`,
				[]
			)
		}
		const login = o.installed.as(o.server).role
		const statistics = yield* openSession(substrate.cluster, {
			database: pgCluster.owner,
			credentials: substrate.owner,
			label: "statement statistics"
		})
		/**
		 * The pages and plans pg_stat_statements holds of the clone's statements of the login's sessions: its top-level
		 * statements' pages, which hold its functions' within them, and every statement's plans, a function's included.
		 */
		const counts = Effect.map(
			statistics.values(
				"SELECT coalesce(sum(CASE WHEN s.toplevel THEN s.shared_blks_hit + s.shared_blks_read + s.local_blks_hit + s.local_blks_read ELSE 0 END), 0)::text, coalesce(sum(s.plans), 0)::text FROM public.pg_stat_statements AS s JOIN pg_catalog.pg_database AS d ON d.oid = s.dbid WHERE d.datname = $1::text AND pg_catalog.pg_has_role($2::name, s.userid, 'MEMBER')",
				[substrate.database, login]
			),
			(rows) => ({ pages: BigInt(String(rows[0]?.[0])), plans: BigInt(String(rows[0]?.[1])) })
		)
		/** The warm pages of `call`: the pages its statements read, refused as NotWarm where it planned any. */
		const warmPagesOf = <A, E>(call: Effect.Effect<A, E>) =>
			Effect.gen(function* () {
				const before = yield* counts
				yield* call
				const after = yield* counts
				const planned = after.plans - before.plans
				if (planned > 0n) {
					return yield* new NotWarm({ planned, pages: after.pages - before.pages })
				}
				return after.pages - before.pages
			})
		const context = yield* Layer.build(
			sourcedDbLayer(o.installed, {
				...clusterConnection(
					o.installed.cluster,
					o.installed.database,
					o.installed.as(o.server).password
				),
				pool: poolHolding(o.served.login, 1),
				login: o.served.login
			})
		)
		const read = Effect.provideContext(
			Effect.gen(function* () {
				const db = yield* Db.open(o.served.login.roles.app, {})
				const rows = yield* db.workload.read.once({ params: { id: 1 }, facts: {} })
				assert.deepEqual(
					Arr.map(Arr.fromIterable(rows), (row) => row.n),
					[10],
					"the read answers its note"
				)
			}),
			context
		)
		yield* read
		yield* read
		const alone = yield* warmPagesOf(read.pipe(bounded))
		switch (feature) {
			case "again":
				break
			case "reset": {
				const locker = yield* openSession(substrate.cluster, {
					database: substrate.database,
					credentials: substrate.owner,
					label: "the read's relation's locker"
				})
				const burst = yield* openSession(substrate.cluster, {
					database: pgCluster.owner,
					credentials: substrate.owner,
					label: "another database's burst"
				})
				const blocked = Effect.gen(function* () {
					yield* locker.query("BEGIN", [])
					yield* locker.query(
						`LOCK TABLE ${namesOf(o.installed).table(Note)} IN ACCESS EXCLUSIVE MODE`,
						[]
					)
					const call = yield* Effect.forkChild(read)
					yield* blockedBefore(awaitBlockedBy(substrate.admin, locker.pid, login), call)
					for (const sql of burstSql) {
						yield* burst.query(sql, [])
					}
					yield* locker.query("ROLLBACK", [])
					yield* Fiber.join(call)
				})
				const refused = yield* blocked.pipe(bounded, warmPagesOf, Effect.flip)
				assert.ok(
					refused._tag === "NotWarm" && refused.planned > 0n,
					`the read called while another database's burst reset its session planned again, no warm count: ${Formatter.format(refused)}`
				)
				yield* read
				break
			}
		}
		const warm = yield* warmPagesOf(read.pipe(bounded))
		assert.equal(
			warm,
			alone,
			`the read's warm pages ${feature === "reset" ? "after another database's burst reset its session" : "again"} are its warm pages alone`
		)
	})
