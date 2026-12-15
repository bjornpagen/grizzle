/**
 * A snapshot on PostgreSQL 19, over the web fixture's courseSnapshot (an organisation's courses, Many, its course count,
 * One, and its courses each with its units, a nested body): the runtime runs every body and child in one READ ONLY
 * REPEATABLE READ transaction, so a course and a unit committed while the snapshot is open (after its prologue, before
 * its bodies run) are seen by no body or child, and the call after it sees them in every one. The first body waits on a
 * shared hold of the advisory lock 7, which the test holds exclusively until it has committed, so the commit falls
 * between the snapshot's start and its bodies' rows by construction.
 *
 * @unit the runtime's snapshot (packages/run/src/run.ts snapshot over readForest, kit.body)
 * @scope one database of the test cluster, the web login's author
 */
import { Deadline, NodeDb, principal, snapshot } from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { awaitFact } from "@bjornpagen/testing/fact"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import { Duration, Effect, Fiber, FileSystem, Layer, Option, Redacted } from "effect"
import * as Pg from "pg"
import { author, courseSnapshot, web } from "#run-fixtures/web.schema.g.js"
import { memberCa, reachOf } from "#test/pg/run/reach.fixtures.ts"

/**
 * The CPU a worker may spend building the template: the web fixture installed and o_small's two courses.
 *
 * @limitKind provisional
 * @owner the runtime's PostgreSQL tests (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build of the web fixture with two courses on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const installFile = new URL("../../../packages/run/test/fixtures/web.install.sql", import.meta.url)
	.pathname

const rowsSql = `INSERT INTO qti."Course" VALUES ('o_small', 'c_a', 'Algebra'), ('o_small', 'c_b', 'Biology');
INSERT INTO qti."Unit" VALUES ('o_small', 'c_a', 'u_1', 'Lines');`

const installed = Template.database({
	declaredIn: import.meta,
	name: "web-snapshot",
	content: "packages/run/test/fixtures/web.install.sql, with o_small's two courses",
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
				() => Effect.promise(() => client.query(sql + rowsSql)),
				() => Effect.promise(() => client.end())
			)
		})
})

const who = principal(author, { sub: "user_1" })

const within = Deadline.within(Duration.seconds(20))

/** A superuser session of the clone, closed with its scope. */
const superuser = (member: { readonly socket: string; readonly port: number }, database: string) =>
	Effect.acquireRelease(
		Effect.gen(function* () {
			const client = new Pg.Client({
				host: member.socket,
				port: member.port,
				user: bootstrapSuperuser(),
				database
			})
			yield* Effect.promise(() => client.connect())
			return client
		}),
		(client) => Effect.promise(() => client.end())
	)

export const aSnapshotsBodiesReadOneSnapshot = property.exhaust(
	finite((source) => source.draw(element(["a course committed while the snapshot is open"]))),
	{
		needs: { db: Database.fresh(installed) },
		situations: [],
		check:
			({ db }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const services = yield* Layer.build(
							NodeDb.layer({
								login: web,
								reach: reachOf(clone.member, clone.name, { tag: "Direct" }, memberCa),
								credential: { tag: "Password", secret: () => Effect.succeed(Redacted.make("web")) },
								host: { tag: "LongLived" },
								deploymentId: "d_snapshot"
							})
						)
						const gate = yield* superuser(clone.member, clone.name)
						const writer = yield* superuser(clone.member, clone.name)
						yield* Effect.promise(() => gate.query("SELECT pg_catalog.pg_advisory_lock(7)"))
						/** The snapshot's first body waits on the gate: its transaction and its snapshot are open. */
						const snapshotOpenAtGate = awaitFact(
							Effect.promise(() =>
								gate.query<{ n: number }>(
									"SELECT count(*)::int AS n FROM pg_catalog.pg_locks WHERE locktype = 'advisory' AND NOT granted"
								)
							).pipe(
								Effect.map((r) => (r.rows[0]?.n === 1 ? Option.some(undefined) : Option.none()))
							)
						)
						const scenario = Effect.gen(function* () {
							const open = yield* Effect.forkChild(
								snapshot(courseSnapshot, { org: "o_small" }, who).pipe(within)
							)
							yield* snapshotOpenAtGate
							yield* Effect.promise(() =>
								writer.query(
									`INSERT INTO qti."Course" VALUES ('o_small', 'c_c', 'Chemistry'); INSERT INTO qti."Unit" VALUES ('o_small', 'c_a', 'u_2', 'Planes')`
								)
							)
							yield* Effect.promise(() => gate.query("SELECT pg_catalog.pg_advisory_unlock(7)"))
							const during = yield* Fiber.join(open)
							assert.deepEqual(
								during,
								{
									held: ["c_a", "c_b"],
									counted: { courses: "2" },
									tree: [
										{ id: "c_a", units: ["u_1"] },
										{ id: "c_b", units: [] }
									]
								},
								"every body and every child reads the snapshot the call opened: the course and the unit committed after it are in none"
							)
							const after = yield* snapshot(courseSnapshot, { org: "o_small" }, who).pipe(within)
							assert.deepEqual(
								after,
								{
									held: ["c_a", "c_b", "c_c"],
									counted: { courses: "3" },
									tree: [
										{ id: "c_a", units: ["u_1", "u_2"] },
										{ id: "c_b", units: [] },
										{ id: "c_c", units: [] }
									]
								},
								"the next call's snapshot holds the committed course and unit in every body"
							)
						})
						yield* scenario.pipe(Effect.orDie, Effect.provideContext(services))
					})
				),
		oracle: {
			kind: "specification",
			name: "PostgreSQL 19's REPEATABLE READ: one snapshot per transaction, taken at its first statement"
		},
		box: "run.ts snapshot over the web fixture's courseSnapshot, two bodies (Many, One), a commit between its start and its bodies",
		kept: [],
		kills: [
			{
				file: "packages/run/src/run.ts",
				original: 'depth > 0 || snapshot || roots.length > 1 ? "snapshot" : "read"',
				replacement: '"read"',
				why: "The bodies run READ COMMITTED: each body's statement takes its own snapshot and sees the course committed between them."
			}
		]
	}
)
