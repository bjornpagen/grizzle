/**
 * A login's sessions on PostgreSQL 19, leased per call from its one budget (packages/run/src/lessor.ts): several
 * instances of a deployment, each its own layer, run more calls at once than the login's CONNECTION LIMIT admits, and
 * - every call answers within its deadline: a call refused for the budget (53300) waits for a hand-back in its instance
 *   or opens again, never failing while the deadline lasts;
 * - on a `Freezable` host (a Vercel function), the server holds zero sessions of the login once calls end even while
 *   every instance remains built;
 * - on a `LongLived` host, idle retention stays bounded per instance while layers live and drops to zero as soon as
 *   their scope closes (`closeAll`).
 *
 * The login is a role of each case's own, LOGIN with the limit, that inherits the web fixture's login's grants: a role is
 * the cluster's, so a limit on the shared fixture login would bound every other test's sessions.
 *
 * @unit the lessor's budget and hand-over (packages/run/src/lessor.ts, layers.ts)
 * @scope one database of the test cluster per case, one role of the case's own
 */
import { Deadline, type Host, NodeDb, principal, QueryDb, read } from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { awaitFact } from "@bjornpagen/testing/fact"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import {
	Array as Arr,
	Context,
	Duration,
	Effect,
	FileSystem,
	Layer,
	Random,
	Redacted,
	Option,
	Result
} from "effect"
import * as Pg from "pg"
import { author, titles, web } from "#run-fixtures/web.schema.g.js"
import { memberCa, reachOf } from "#test/pg/run/reach.fixtures.ts"

const templateBudgetMillis = 30_000

const installFile = new URL("../../../packages/run/test/fixtures/web.install.sql", import.meta.url)
	.pathname

const installed = Template.database({
	declaredIn: import.meta,
	name: "web-lease",
	content: "packages/run/test/fixtures/web.install.sql",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const sql = yield* Effect.orDie(fs.readFileString(installFile))
			const client = new Pg.Client({
				host: target.member.socket,
				port: target.member.port,
				user: bootstrapSuperuser(),
				database: target.name
			})
			yield* Effect.acquireUseRelease(
				Effect.promise(() => client.connect()),
				() => Effect.promise(() => client.query(sql)),
				() => Effect.promise(() => client.end())
			)
		})
})

/** The case's login's CONNECTION LIMIT on a Freezable host (strictly fewer than `instances`). */
const freezableLimit = 2
/** The case's login's CONNECTION LIMIT on a LongLived host (fewer than total concurrent calls, above per-instance idle retention). */
const longLivedLimit = 4
/** The deployment's instances, each its own layer and lessor. */
const instances = 3
/** The calls each instance runs at once: together more than either limit admits. */
const callsPerInstance = 3

type HostKind = Host["tag"]

/** A superuser's statement on the case's cluster, its client ended after. */
const asSuperuser = <R extends Pg.QueryResultRow>(
	member: { readonly socket: string; readonly port: number },
	database: string,
	text: string,
	values: ReadonlyArray<unknown>
): Effect.Effect<Pg.QueryResult<R>> =>
	Effect.suspend(() => {
		const client = new Pg.Client({
			host: member.socket,
			port: member.port,
			user: bootstrapSuperuser(),
			database
		})
		return Effect.acquireUseRelease(
			Effect.promise(() => client.connect()),
			() => Effect.promise(() => client.query<R>(text, [...values])),
			() => Effect.promise(() => client.end())
		)
	})

/** Every call of several instances answers under the login's limit, and no instance holds a session once they end. */
export const everyCallLeasesWithinItsDeadlineAndNoInstanceHoldsASessionAfterIt = property.exhaust(
	finite((source) => source.draw(element<HostKind>(["LongLived", "Freezable"]))),
	{
		needs: { db: Database.fresh(installed) },
		situations: [],
		check:
			({ db }) =>
			(kind) =>
				Effect.scoped(
					Effect.gen(function* () {
						const limit = kind === "Freezable" ? freezableLimit : longLivedLimit
						const clone = yield* db
						const member = clone.member
						const drawn = yield* Random.nextIntBetween(0, Number.MAX_SAFE_INTEGER)
						const role = `l_lease_${String(drawn)}`
						yield* Effect.acquireRelease(
							asSuperuser(
								member,
								clone.name,
								`CREATE ROLE "${role}" LOGIN NOINHERIT NOBYPASSRLS PASSWORD 'web' CONNECTION LIMIT ${String(limit)}; GRANT "${web.name}" TO "${role}" WITH INHERIT TRUE, SET TRUE; ALTER ROLE "${role}" SET plan_cache_mode = force_generic_plan`,
								[]
							),
							() =>
								asSuperuser(
									member,
									clone.name,
									`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename = $1`,
									[role]
								).pipe(
									Effect.andThen(asSuperuser(member, clone.name, `DROP ROLE "${role}"`, [])),
									Effect.ignore
								)
						)
						const sessions = asSuperuser<{ n: number }>(
							member,
							clone.name,
							"SELECT count(*)::int AS n FROM pg_stat_activity WHERE usename = $1",
							[role]
						).pipe(Effect.map((r) => Arr.getUnsafe(r.rows, 0).n))
						/** An ended session's backend exits after its client's Terminate: the server comes to count none of the
						 * login's, or the case hangs and its hang guard reports it. */
						const noneHeld = awaitFact(
							sessions.pipe(Effect.map((n) => (n === 0 ? Option.some(n) : Option.none())))
						)
						const host: Host =
							kind === "LongLived"
								? { tag: "LongLived" }
								: { tag: "Freezable", waitUntil: () => undefined }
						yield* Effect.scoped(
							Effect.gen(function* () {
								const built = yield* Effect.forEach(Arr.range(1, instances), (i) =>
									Layer.build(
										NodeDb.layer({
											login: { ...web, name: role },
											reach: reachOf(member, clone.name, { tag: "Direct" }, memberCa),
											credential: {
												tag: "Password",
												secret: () => Effect.succeed(Redacted.make("web"))
											},
											host,
											deploymentId: `d_lease_${String(i)}`
										})
									).pipe(
										Effect.map((services) =>
											Context.make(QueryDb.of(web.name), Context.get(services, QueryDb.of(role)))
										)
									)
								)
								const answered = yield* Effect.forEach(
									built,
									(services) =>
										Effect.forEach(
											Arr.range(1, callsPerInstance),
											() =>
												Effect.result(
													read(
														titles,
														{ standard: "S.1" },
														principal(author, { sub: "user_1" })
													).pipe(
														Deadline.within(Duration.seconds(20)),
														Effect.provideContext(services)
													)
												),
											{ concurrency: "unbounded" }
										),
									{ concurrency: "unbounded" }
								)
								for (const outcome of Arr.flatten(answered)) {
									assert.ok(
										Result.isSuccess(outcome),
										`a call over ${String(instances * callsPerInstance)} at once and a limit of ${String(limit)} answers within its deadline: ${Result.isFailure(outcome) ? `${outcome.failure._tag} ${"detail" in outcome.failure ? outcome.failure.detail : ""}` : ""}`
									)
								}
								if (kind === "Freezable") {
									yield* noneHeld
								} else {
									const held = yield* sessions
									assert.ok(
										held <= instances,
										`LongLived idle retention stays bounded by instances (${String(held)} <= ${String(instances)})`
									)
								}
							})
						)
						yield* noneHeld
					})
				),
		oracle: {
			kind: "specification",
			name: "PostgreSQL's role CONNECTION LIMIT (53300) and pg_stat_activity's sessions of a role"
		},
		box: "lessor.ts's leases over the generated web fixture's titles read, three instances, on PostgreSQL 19",
		kept: [],
		kills: [
			{
				file: "packages/run/src/lessor.ts",
				original:
					'\t\tif (closed || policy.kind === "none" || policy.maxIdle <= 0 || policy.idleMillis <= 0) {\n\t\t\topener.end(client)\n\t\t\treturn\n\t\t}',
				replacement:
					'\t\tif (closed || policy.kind === "none" || policy.maxIdle <= 0 || policy.idleMillis <= 0) {\n\t\t\treturn\n\t\t}',
				why: "A session on a Freezable host (policy none) would stay open with no one to take it, holding idle sessions between calls."
			},
			{
				file: "packages/run/src/lessor.ts",
				original:
					'\treturn failure.tag !== "Lost" && failure.code.tag === SqlStateCode.TooManyConnections',
				replacement: "\treturn false",
				why: "A call refused for the login's budget would fail Unavailable instead of waiting within its deadline."
			}
		]
	}
)
