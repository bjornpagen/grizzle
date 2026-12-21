/**
 * Real PostgreSQL 19 concurrency proof that the background plan verifier (`verify()`) never blocks DDL
 * migrations (`ALTER TABLE` requiring `AccessExclusiveLock`) and yields immediately on `55P03`
 * (`lock_not_available`) while still recording verdicts when uncontended.
 *
 * Oracle: PostgreSQL 19 lock manager + `plan_verdict` rows.
 */
import { Deadline, NodeDb, principal, read } from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import {
	Database,
	type PgMember,
	Template,
	type TemplateDatabase
} from "@bjornpagen/testing/resources"
import { Array as Arr, Duration, Effect, FileSystem, Layer, Redacted } from "effect"
import * as Pg from "pg"
import { author, titles, web } from "#run-fixtures/web.schema.g.js"
import { memberCa, reachOf } from "#test/pg/run/reach.fixtures.ts"

/**
 * The CPU budget for building the fixture template database once per cluster member.
 *
 * @limitKind provisional
 * @owner verifier-vs-migration PG19 test (this module)
 * @unit milliseconds of CPU
 * @scope one template build of web.install.sql
 * @guards preventing a hung template build from stalling a test worker
 * @recorded 2026-12-21
 */
const templateBudgetMillis = 30_000

const installFile = new URL("../../../packages/run/test/fixtures/web.install.sql", import.meta.url)
	.pathname

const superuserClient = (member: PgMember, database: string): Promise<Pg.Client> => {
	const client = new Pg.Client({
		host: member.socket,
		port: member.port,
		user: bootstrapSuperuser(),
		database
	})
	return client.connect().then(() => client)
}

const queryAdmin = (client: Pg.Client, sql: string) => Effect.promise(() => client.query(sql))

const countVerdicts = (client: Pg.Client) =>
	Effect.promise(() =>
		client.query<{ readonly n: number }>(
			'SELECT count(*)::int AS n FROM "__grizzle_qti".plan_verdict'
		)
	).pipe(Effect.map((res) => res.rows[0]?.n ?? -1))

const installed = Template.database({
	declaredIn: import.meta,
	name: "web_verify_migrate",
	content: "packages/run/test/fixtures/web.install.sql",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const sql = yield* Effect.orDie(fs.readFileString(installFile))
			yield* Effect.acquireUseRelease(
				Effect.promise(() => superuserClient(target.member, target.name)),
				(client) => queryAdmin(client, sql),
				(client) => Effect.promise(() => client.end().catch(() => undefined))
			)
		})
})

/**
 * Proves on real PostgreSQL 19 that:
 * - `concurrent-ddl`: while a multi-case background `verify()` pass plans queries against `"qti"."Item"` and
 *   writes `"__grizzle_qti".plan_verdict`, a concurrent `ALTER TABLE "qti"."Item" ADD/DROP CONSTRAINT`
 *   (requiring `AccessExclusiveLock` with a tight `2000ms` `lock_timeout`) succeeds cleanly without `55P03`.
 * - `preheld-ddl`: while a migration already holds `AccessExclusiveLock` on `"__grizzle_qti".plan_verdict`,
 *   the background verifier hits `55P03` within `200ms` (`SET LOCAL lock_timeout`) and exits cleanly with 0
 *   rows written before the migration even releases its lock.
 * - `uncontended`: with no DDL contention, all per-case transactions commit every verdict into `plan_verdict`.
 */
export const migrateDdlSucceedsWhileBackgroundVerifierRuns = property.exhaust(
	finite((source) => ({
		scenario: source.draw(element(["concurrent-ddl", "preheld-ddl", "uncontended"] as const))
	})),
	{
		box: "all 3 real-PG19 verifier vs DDL migration scenarios (concurrent-ddl, preheld-ddl, uncontended)",
		needs: { db: Database.fresh(installed) },
		situations: [],
		kept: [],
		kills: [],
		oracle: {
			kind: "specification",
			name: "Per-case short transactions + lock_timeout let concurrent ALTER TABLE acquire AccessExclusiveLock without 55P03 and make verifier yield on preheld DDL while recording all verdicts uncontended"
		},
		check:
			({ db }) =>
			({ scenario }) =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const member = clone.member
						const caseCount = 16
						const manyCases = Arr.makeBy(caseCount, (idx) => {
							const stmt = `s_verify_${String(idx)}`
							return {
								statement: stmt,
								prepare: `PREPARE p_${stmt} (text) AS SELECT g_0."id" FROM "qti"."Item" AS g_0 WHERE g_0."id" = $1`,
								explain: {
									Off: `EXPLAIN (COSTS OFF, FORMAT JSON) EXECUTE p_${stmt}('i_1')`,
									On: `EXPLAIN (COSTS OFF, FORMAT JSON, PLAN_ADVICE) EXECUTE p_${stmt}('i_1')`
								},
								deallocate: `DEALLOCATE p_${stmt}`,
								verdictOf: () => ({ tag: "Agrees" as const })
							}
						})
						const verifyLogin = {
							...web,
							verifier: {
								...web.verifier,
								cases: manyCases
							}
						}

						const admin = yield* Effect.acquireRelease(
							Effect.promise(() => superuserClient(member, clone.name)),
							(client) => Effect.promise(() => client.end().catch(() => undefined))
						)

						yield* queryAdmin(admin, `UPDATE "__grizzle_qti".installation SET advice_mode = 'Off'`)

						const bgTasks: Array<Promise<unknown>> = []
						const services = yield* Layer.build(
							NodeDb.layer({
								login: verifyLogin,
								reach: reachOf(member, clone.name, { tag: "Direct" }, memberCa),
								credential: {
									tag: "Password",
									secret: () => Effect.succeed(Redacted.make("web"))
								},
								host: {
									tag: "Freezable",
									waitUntil: (promise) => {
										bgTasks.push(promise)
									}
								},
								deploymentId: `verify-mig-${scenario}`
							})
						)

						const callRead = Effect.provideContext(
							read(titles, { standard: "S.1" }, principal(author, { sub: "a1" })).pipe(
								Deadline.within(Duration.seconds(5))
							),
							services
						)

						if (scenario === "preheld-ddl") {
							yield* queryAdmin(admin, "BEGIN")
							yield* queryAdmin(
								admin,
								'LOCK TABLE "__grizzle_qti".plan_verdict IN ACCESS EXCLUSIVE MODE'
							)
							yield* callRead
							assert.ok(bgTasks.length > 0, "cold read scheduled background verifier via waitUntil")
							yield* Effect.forEach(bgTasks, (p) => Effect.promise(() => p), {
								concurrency: "unbounded"
							})
							yield* queryAdmin(admin, "ROLLBACK")
							const written = yield* countVerdicts(admin)
							assert.equal(
								written,
								0,
								"verifier yielded on 55P03 while plan_verdict was locked and exited before ROLLBACK"
							)
							return
						}

						yield* callRead
						assert.ok(bgTasks.length > 0, "cold read scheduled background verifier via waitUntil")

						if (scenario === "concurrent-ddl") {
							yield* queryAdmin(admin, "BEGIN")
							yield* queryAdmin(admin, "SET LOCAL lock_timeout = '2000ms'")
							yield* queryAdmin(
								admin,
								'ALTER TABLE "qti"."Item" ADD CONSTRAINT item_verify_mig_check CHECK ("title" <> \'\') NOT VALID'
							)
							yield* queryAdmin(
								admin,
								'ALTER TABLE "qti"."Item" DROP CONSTRAINT item_verify_mig_check'
							)
							yield* queryAdmin(admin, "COMMIT")
							yield* Effect.forEach(bgTasks, (p) => Effect.promise(() => p), {
								concurrency: "unbounded"
							})
							return
						}

						yield* Effect.forEach(bgTasks, (p) => Effect.promise(() => p), {
							concurrency: "unbounded"
						})
						const written = yield* countVerdicts(admin)
						assert.equal(
							written,
							caseCount,
							"uncontended per-case verifier records all 16 verdicts in plan_verdict"
						)
					})
				)
	}
)
