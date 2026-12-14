/**
 * A login's sessions on PostgreSQL 19, leased per call from its one budget (packages/run/src/lessor.ts): several
 * instances of a deployment, each its own layer, run more calls at once than the login's CONNECTION LIMIT admits, and
 * - every call answers within its deadline: a call refused for the budget (53300) waits for a hand-back in its instance
 *   or opens again, never failing while the deadline lasts;
 * - once the calls have ended, the server holds no session of the login while every instance is still built, so an
 *   instance frozen between requests (a Vercel function, `Freezable`) holds none, on either host kind.
 *
 * The login is a role of each case's own, LOGIN with the limit, that inherits the web fixture's login's grants: a role is
 * the cluster's, so a limit on the shared fixture login would bound every other test's sessions.
 *
 * @unit the lessor's budget and hand-over (packages/run/src/lessor.ts, layers.ts)
 * @scope one database of the test cluster per case, one role of the case's own
 */
import { Deadline, type Host, NodeDb, principal, QueryDb, read } from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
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
	Result,
	Schedule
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

/** The case's login's CONNECTION LIMIT. */
const limit = 2
/** The deployment's instances, each its own layer and lessor. */
const instances = 3
/** The calls each instance runs at once: together more than the limit admits. */
const callsPerInstance = 3

type HostKind = Host["tag"]

/** A superuser's statement on the case's cluster, its client ended after. */
const asSuperuser = (
	member: { readonly socket: string; readonly port: number },
	database: string,
	text: string,
	values: ReadonlyArray<unknown>
): Effect.Effect<Pg.QueryResult> => {
	const client = new Pg.Client({
		host: member.socket,
		port: member.port,
		user: bootstrapSuperuser(),
		database
	})
	return Effect.acquireUseRelease(
		Effect.promise(() => client.connect()),
		() => Effect.promise(() => client.query(text, [...values])),
		() => Effect.promise(() => client.end())
	)
}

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
						const sessions = asSuperuser(
							member,
							clone.name,
							"SELECT count(*)::int AS n FROM pg_stat_activity WHERE usename = $1",
							[role]
						).pipe(Effect.map((r) => Number(r.rows[0].n)))
						const host: Host =
							kind === "LongLived"
								? { tag: "LongLived" }
								: { tag: "Freezable", waitUntil: () => undefined }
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
								// the instance signs in as its own role, a member of the web login, and serves the web login's programs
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
											read(titles, { standard: "S.1" }, principal(author, { sub: "user_1" })).pipe(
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
								`a call over ${String(instances * callsPerInstance)} at once and a limit of ${String(limit)} answers within its deadline: ${Result.isFailure(outcome) ? `${outcome.failure._tag} ${"detail" in outcome.failure ? String(outcome.failure.detail) : ""}` : ""}`
							)
						}
						// An ended session's backend exits after its client's Terminate: wait for the server to count none.
						const held = yield* sessions.pipe(
							Effect.repeat({
								schedule: Schedule.spaced(Duration.millis(50)),
								until: (n) => n === 0
							}),
							Effect.timeoutOrElse({ duration: Duration.seconds(10), orElse: () => sessions })
						)
						assert.equal(
							held,
							0,
							`${kind}: no session of the login is held once its calls have ended`
						)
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
				original: "\t\topener.end(client)\n\t}",
				replacement: "\t}",
				why: "A session no call waits for would be kept open, so an instance would hold idle sessions between calls."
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
