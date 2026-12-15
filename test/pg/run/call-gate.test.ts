/**
 * The call gate on PostgreSQL 19, both ways, in each transaction a call opens: a read (READ COMMITTED READ ONLY), a
 * snapshot (REPEATABLE READ READ ONLY) and a write (plain BEGIN). Every call transaction locks the internals' call_gate
 * view right after its BEGIN, before any statement takes a snapshot (run.ts openCall), so:
 * - retirement first: an admin transaction that holds the installation ACCESS EXCLUSIVE and withdraws the binding's
 *   contract makes the call wait at its gate; once the admin commits, the call's snapshot is taken after the
 *   withdrawal and its fence refuses it (GZ001): Stale, never a call served by a retired contract;
 * - call first: a call past its gate (held here by a lock on the relation its statement reads) makes the retirement's
 *   NOWAIT lock fail at once (55P03); the call then completes.
 * Without the gate a call waits inside its prologue on a snapshot taken before the withdrawal and is served (READ
 * COMMITTED and REPEATABLE READ alike), and a retirement's NOWAIT finds nothing held: the kill.
 *
 * @unit the runtime's call gate (packages/run/src/run.ts openCall, in transact and readForest)
 * @scope one database of the test cluster, the web login's author, a superuser admin and a superuser blocker
 */
import {
	Deadline,
	NodeDb,
	principal,
	type QueryDb,
	read,
	snapshot,
	write
} from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { awaitFact } from "@bjornpagen/testing/fact"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import { Cause, Duration, Effect, Exit, Fiber, FileSystem, Layer, Option, Redacted } from "effect"
import * as Pg from "pg"
import { align, author, courseSnapshot, titles, web } from "#run-fixtures/web.schema.g.js"
import { memberCa, reachOf } from "#test/pg/run/reach.fixtures.ts"

/**
 * The CPU a worker may spend building the template: the web fixture installed with one item and one course.
 *
 * @limitKind provisional
 * @owner the runtime's PostgreSQL tests (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build of the web fixture with one item and one course
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const installFile = new URL("../../../packages/run/test/fixtures/web.install.sql", import.meta.url)
	.pathname

const rowsSql = `INSERT INTO qti."Item" VALUES ('i_1', 'Lines', 'S.1');
INSERT INTO qti."Course" VALUES ('o_small', 'c_a', 'Algebra');`

const installed = Template.database({
	declaredIn: import.meta,
	name: "web-call-gate",
	content: "packages/run/test/fixtures/web.install.sql, with one item and one course",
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

/** A call transaction's isolation, and which side of the race goes first. */
type Mode = "read committed" | "repeatable read" | "plain begin"
type Order = "retirement first" | "call first"
interface Race {
	readonly mode: Mode
	readonly order: Order
}

const races: ReadonlyArray<Race> & Readonly<{ 0: Race }> = [
	{ mode: "read committed", order: "retirement first" },
	{ mode: "repeatable read", order: "retirement first" },
	{ mode: "plain begin", order: "retirement first" },
	{ mode: "read committed", order: "call first" },
	{ mode: "repeatable read", order: "call first" },
	{ mode: "plain begin", order: "call first" }
]

/** A call's end as the race reads it: answered, or the tag of the error it failed with. */
type CallRun = Effect.Effect<"answered", string, QueryDb<"l_qti_web"> | Deadline>

const ran = <A, E extends { readonly _tag: string }, R>(
	call: Effect.Effect<A, E, R>
): Effect.Effect<"answered", string, R> =>
	call.pipe(
		Effect.as("answered" as const),
		Effect.mapError((e) => e._tag)
	)

/** The call each mode makes and the relation its statement reads (the call-first blocker's lock). */
const callOf = (mode: Mode): { readonly run: CallRun; readonly reads: string } => {
	switch (mode) {
		case "read committed":
			return { run: ran(read(titles, { standard: "S.1" }, who)), reads: 'qti."Item"' }
		case "repeatable read":
			return {
				run: ran(snapshot(courseSnapshot, { org: "o_small" }, who)),
				reads: 'qti."Course"'
			}
		case "plain begin":
			return { run: ran(write(align, { item: "i_1" }, who)), reads: 'qti."Alignment"' }
	}
}

const retire = `UPDATE "__grizzle_qti".installation SET contracts = '{}'`

const retirementLock = `LOCK TABLE "__grizzle_qti".installation IN ACCESS EXCLUSIVE MODE NOWAIT`

/** Waits until some session waits on a relation lock: a call parked at its gate or at its statement. */
const someoneWaits = (observer: Pg.Client): Effect.Effect<void> =>
	awaitFact(
		Effect.promise(() =>
			observer.query<{ n: number }>(
				"SELECT count(*)::int AS n FROM pg_catalog.pg_locks WHERE locktype = 'relation' AND NOT granted"
			)
		).pipe(Effect.map((r) => ((r.rows[0]?.n ?? 0) > 0 ? Option.some(undefined) : Option.none())))
	)

/** The SQLSTATE a statement refused with, or "none". */
const sqlstateOf = (client: Pg.Client, text: string): Effect.Effect<string> =>
	Effect.tryPromise({
		try: () => client.query(text),
		catch: (cause) =>
			typeof cause === "object" &&
			cause !== null &&
			"code" in cause &&
			typeof cause.code === "string"
				? cause.code
				: "unknown"
	}).pipe(Effect.match({ onSuccess: () => "none", onFailure: (code) => code }))

export const aRetirementAndACallMeetAtTheCallGateInEveryTransaction = property.exhaust(
	finite((source) => source.draw(element(races))),
	{
		needs: { db: Database.fresh(installed) },
		situations: ["retirement first", "call first"] satisfies ReadonlyArray<Reached<Order>>,
		check:
			({ db }, c: Case<Order>) =>
			(race) =>
				Effect.scoped(
					Effect.gen(function* () {
						c.note(race.order)
						const clone = yield* db
						const services = yield* Layer.build(
							NodeDb.layer({
								login: web,
								reach: reachOf(clone.member, clone.name, { tag: "Direct" }, memberCa),
								credential: { tag: "Password", secret: () => Effect.succeed(Redacted.make("web")) },
								host: { tag: "LongLived" },
								deploymentId: "d_call_gate"
							})
						)
						const admin = yield* superuser(clone.member, clone.name)
						const blocker = yield* superuser(clone.member, clone.name)
						const observer = yield* superuser(clone.member, clone.name)
						const call = callOf(race.mode)
						/** A first call learns the server's facts and leases the binding outside the race. */
						const learnFacts = read(titles, { standard: "S.1" }, who).pipe(within)
						const scenario = Effect.gen(function* () {
							yield* learnFacts
							if (race.order === "retirement first") {
								yield* Effect.promise(() => admin.query(`BEGIN; ${retirementLock}; ${retire}`))
								const raced = yield* call.run.pipe(within, Effect.exit, Effect.forkChild)
								yield* someoneWaits(observer)
								yield* Effect.promise(() => admin.query("COMMIT"))
								const ended = yield* Fiber.join(raced)
								assert.equal(
									Exit.isFailure(ended) &&
										ended.cause.pipe(Cause.findErrorOption, Option.contains("Stale")),
									true,
									`a call that waited at its gate behind a retirement is fenced Stale: ${String(ended)}`
								)
								return
							}
							yield* Effect.promise(() =>
								blocker.query(`BEGIN; LOCK TABLE ${call.reads} IN ACCESS EXCLUSIVE MODE`)
							)
							const raced = yield* call.run.pipe(within, Effect.exit, Effect.forkChild)
							yield* someoneWaits(observer)
							const refused = yield* sqlstateOf(admin, `BEGIN; ${retirementLock}`)
							yield* Effect.promise(() => admin.query("ROLLBACK"))
							assert.equal(
								refused,
								"55P03",
								"a retirement asked while a call holds the gate is refused NOWAIT"
							)
							yield* Effect.promise(() => blocker.query("ROLLBACK"))
							const ended = yield* Fiber.join(raced)
							assert.equal(
								Exit.isSuccess(ended),
								true,
								`the call that held the gate completes: ${String(ended)}`
							)
						})
						yield* scenario.pipe(Effect.provideContext(services))
					})
				),
		oracle: {
			kind: "specification",
			name: "PostgreSQL 19's lock queue: a call's ACCESS SHARE on call_gate before its first snapshot against a retirement's ACCESS EXCLUSIVE NOWAIT"
		},
		box: "a read, a snapshot and a write over the web fixture, each with a retirement committing first and with the call first",
		kept: [],
		kills: [
			{
				file: "packages/run/src/run.ts",
				original: "\tgate: connection.utility(callGate.utility)\n",
				replacement: '\tgate: Promise.resolve({ command: "LOCK", rows: [] })\n',
				why: "No call takes the gate: a call waits inside its prologue on a snapshot taken before the withdrawal and is served by the retired contract, and a retirement's NOWAIT finds no call to refuse it."
			}
		]
	}
)
