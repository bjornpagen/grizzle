/**
 * A watched relation's write appends exactly its changes, on stock PostgreSQL 19: the statements Grizzle.Watch.Append
 * prints (the watch test's `print-appends`, the text its own checks hold) run against `app."Tag"(item key, tag)` routed
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
 * by `tag`, its change table `__grizzle__app."Tag"(__xact xid8, tag)`. An INSERT appends its new rows' distinct route
 * tuples and an identical replay (ON CONFLICT DO NOTHING, inside the write) appends nothing; an UPDATE appends its old
=======
 * by `tag`, its change table `__grizzle__app."Tag"(__xact xid8, tag)` keyed on both. An INSERT appends its new rows'
 * distinct route tuples, each once per transaction however many of its statements write it, and an identical replay (ON CONFLICT DO NOTHING, inside the write) appends nothing; an UPDATE appends its old
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 * by `tag`, its change table `__grizzle__app."Tag"(__xact xid8, tag)` keyed on both. An INSERT appends its new rows'
 * distinct route tuples, each once per transaction however many of its statements write it, and an identical replay (ON CONFLICT DO NOTHING, inside the write) appends nothing; an UPDATE appends its old
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
 * by `tag`, its change table `__grizzle__app."Tag"(__xact xid8, tag)` keyed on both. An INSERT appends its new rows'
 * distinct route tuples, each once per transaction however many of its statements write it, and an identical replay (ON CONFLICT DO NOTHING, inside the write) appends nothing; an UPDATE appends its old
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * and its new tuples; a DELETE its removed rows'; a write returning its program's items returns them by position; a
 * relation no scan binds appends one row when its write changed any and none when it changed none. A keyed UPDATE or
 * DELETE that already stands as its own CTE (N-PLANAUTH's planKeyed) gains only the append reading it (appendReading).
 * Every change row carries its writer's transaction.
 *
 * Oracle: the relation's rows before and after each write: the distinct route tuples of the rows it wrote, changed or
 * removed.
 *
 * Features: the watch appends (Grizzle.Watch.Append).
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, Stream, String as Str } from "effect"
import { ChildProcess } from "effect/process"
import * as Pg from "pg"

/** The watch test the Idris gate builds, run from the checkout under test. */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
const watchTest = new URL(
	"../../../compiler/test/build/tools/grizzle-watch-test",
	import.meta.url
).pathname
=======
const watchTest = new URL("../../../compiler/test/build/tools/grizzle-watch-test", import.meta.url)
	.pathname
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
const watchTest = new URL("../../../compiler/test/build/tools/grizzle-watch-test", import.meta.url)
	.pathname
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
const watchTest = new URL("../../../compiler/test/build/tools/grizzle-watch-test", import.meta.url)
	.pathname
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
const watchTestDirectory = new URL("../../../compiler/ir/test", import.meta.url).pathname

/** The printed statements, by name. */
const printedStatements = Effect.scoped(
	Effect.gen(function* () {
		const handle = yield* ChildProcess.make(watchTest, ["print-appends"], {
			cwd: watchTestDirectory
		})
		const text = yield* handle.stdout.pipe(Stream.decodeText(), Stream.mkString)
		const exit = yield* handle.exitCode
		assert.equal(Number(exit), 0, `the watch test printed no statements: ${text}`)
		return new Map(
			Arr.map(Arr.filter(Str.split(Str.trimEnd(text), "\n"), Str.isNonEmpty), (line) => {
				const [name, ...sql] = Str.split(line, "\t")
				return [name, Arr.join(sql, "\t")] as const
			})
		)
	})
).pipe(Effect.orDie)

const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "watch-append",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const superuser = (member: PgMember, database: string): Pg.ClientConfig => ({
	host: member.socket,
	port: member.port,
	user: bootstrapSuperuser(),
	database,
	types: { getTypeParser: () => (text: string) => text }
})

const session = (member: PgMember, database: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const client = new Pg.Client(superuser(member, database))
			return client.connect().then(() => client)
		}),
		(client) => Effect.promise(() => client.end())
	)

const rows = (
	client: Pg.Client,
	sql: string,
	values: ReadonlyArray<string>
): Effect.Effect<ReadonlyArray<ReadonlyArray<string>>> =>
	Effect.promise(() =>
		client
			.query({ text: sql, values: [...values], rowMode: "array" })
			.then((result) =>
				Arr.map(result.rows, (row: ReadonlyArray<unknown>) =>
					Arr.map(row, (cell) => (typeof cell === "string" ? cell : "NULL"))
				)
			)
	)

const run = (client: Pg.Client, sql: string): Effect.Effect<void> =>
	Effect.asVoid(rows(client, sql, []))

/** The change rows of this transaction, each its route value (or `changed` where the table holds none). */
const changesOfThisTransaction = (client: Pg.Client, routed: boolean) =>
	Effect.map(
		rows(
			client,
			routed
				? `SELECT tag::text FROM __grizzle__app."Tag" WHERE __xact = pg_current_xact_id()`
				: `SELECT 'changed' FROM __grizzle__app."Tag" WHERE __xact = pg_current_xact_id()`,
			[]
		),
		(rs) => Arr.map(rs, (r) => r[0] ?? "none")
	)

const allChanges = (client: Pg.Client) =>
	Effect.map(
		rows(client, `SELECT count(*)::text FROM __grizzle__app."Tag"`, []),
		(rs) => rs[0]?.[0] ?? "none"
	)

/** One scenario: its statement's name, whether the change table holds the route, and what it does and expects. */
interface Scenario {
	readonly what: string
	readonly statement: string
	readonly routed: boolean
	readonly check: (client: Pg.Client, sql: string) => Effect.Effect<void>
}

const seeded = (client: Pg.Client) =>
	run(client, `INSERT INTO app."Tag" (item, tag) VALUES (1, 10), (2, 10), (3, 20)`)

const scenarioNames = [
	"insert",
	"insertReturning",
	"update",
	"delete",
	"updateWhole",
	"insertWhole",
	"keyedUpdate",
	"keyedDelete",
	"keyedDeleteWhole",
	"keyedUpdateWhole"
] as const

type ScenarioName = (typeof scenarioNames)[number]

const scenarios: Readonly<Record<ScenarioName, Scenario>> = {
	insert: {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		what: "an INSERT appends its new rows' route tuples; its identical replay appends nothing",
=======
		what: "an INSERT appends its new rows' route tuples, once per transaction: a second statement appending the same route, and an identical replay, append nothing",
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		what: "an INSERT appends its new rows' route tuples, once per transaction: a second statement appending the same route, and an identical replay, append nothing",
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		what: "an INSERT appends its new rows' route tuples, once per transaction: a second statement appending the same route, and an identical replay, append nothing",
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		statement: "insert",
		routed: true,
		check: (client, sql) =>
			Effect.gen(function* () {
				yield* run(client, "BEGIN")
				yield* rows(client, sql, ["1", "10"])
				yield* rows(client, sql, ["2", "10"])
				const before = yield* allChanges(client)
				yield* rows(client, sql, ["1", "10"])
				const after = yield* allChanges(client)
				assert.equal(after, before, "the replay skipped by its key appends nothing")
				const appended = yield* changesOfThisTransaction(client, true)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
				assertThat(appended, multisetOf(["10", "10"]))
=======
				assertThat(appended, multisetOf(["10"]))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				assertThat(appended, multisetOf(["10"]))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				assertThat(appended, multisetOf(["10"]))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				yield* run(client, "COMMIT")
			})
	},
	insertReturning: {
		what: "an INSERT returning its program's item returns it by position and appends",
		statement: "insertReturning",
		routed: true,
		check: (client, sql) =>
			Effect.gen(function* () {
				yield* run(client, "BEGIN")
				const returned = yield* rows(client, sql, ["5", "50"])
				assert.deepEqual(returned, [["5"]], "the program's item, alone, at its position")
				const appended = yield* changesOfThisTransaction(client, true)
				assertThat(appended, multisetOf(["50"]))
				yield* run(client, "COMMIT")
			})
	},
	update: {
		what: "an UPDATE appends its old and its new route tuples, each once",
		statement: "update",
		routed: true,
		check: (client, sql) =>
			Effect.gen(function* () {
				yield* seeded(client)
				yield* run(client, "BEGIN")
				yield* rows(client, sql, ["10", "30"])
				const appended = yield* changesOfThisTransaction(client, true)
				assertThat(appended, multisetOf(["10", "30"]))
				yield* run(client, "COMMIT")
			})
	},
	delete: {
		what: "a DELETE appends its removed rows' route tuples, each once",
		statement: "delete",
		routed: true,
		check: (client, sql) =>
			Effect.gen(function* () {
				yield* seeded(client)
				yield* run(client, "BEGIN")
				yield* rows(client, sql, ["10"])
				const appended = yield* changesOfThisTransaction(client, true)
				assertThat(appended, multisetOf(["10"]))
				yield* run(client, "COMMIT")
			})
	},
	updateWhole: {
		what: "a relation no scan binds appends one row for a write that changed rows, none for one that changed none",
		statement: "updateWhole",
		routed: false,
		check: (client, sql) =>
			Effect.gen(function* () {
				yield* seeded(client)
				yield* run(client, "BEGIN")
				yield* rows(client, sql, ["99", "30"])
				const unchanged = yield* allChanges(client)
				assert.equal(unchanged, "0", "a write that changed no row appends nothing")
				yield* rows(client, sql, ["10", "30"])
				const appended = yield* changesOfThisTransaction(client, false)
				assertThat(appended, multisetOf(["changed"]))
				yield* run(client, "COMMIT")
			})
	},
	insertWhole: {
		what: "a relation no scan binds: an INSERT appends one row, its replay none",
		statement: "insertWhole",
		routed: false,
		check: (client, sql) =>
			Effect.gen(function* () {
				yield* run(client, "BEGIN")
				yield* rows(client, sql, ["7", "70"])
				yield* rows(client, sql, ["7", "70"])
				const appended = yield* changesOfThisTransaction(client, false)
				assertThat(appended, multisetOf(["changed"]))
				yield* run(client, "COMMIT")
			})
	},
	keyedUpdate: {
		what: "a keyed UPDATE standing as its own CTE appends its old and new route tuples and returns its key",
		statement: "keyedUpdate",
		routed: true,
		check: (client, sql) =>
			Effect.gen(function* () {
				yield* seeded(client)
				yield* run(client, "BEGIN")
				const returned = yield* rows(client, sql, ["3", "40"])
				assert.deepEqual(returned, [["3"]], "the write's key, as its own SELECT reads it")
				const appended = yield* changesOfThisTransaction(client, true)
				assertThat(appended, multisetOf(["20", "40"]))
				yield* run(client, "COMMIT")
			})
	},
	keyedDelete: {
		what: "a keyed DELETE standing as its own CTE appends its removed row's route tuple",
		statement: "keyedDelete",
		routed: true,
		check: (client, sql) =>
			Effect.gen(function* () {
				yield* seeded(client)
				yield* run(client, "BEGIN")
				yield* rows(client, sql, ["1", "0"])
				const appended = yield* changesOfThisTransaction(client, true)
				assertThat(appended, multisetOf(["10"]))
				yield* run(client, "COMMIT")
			})
	},
	keyedDeleteWhole: {
		what: "a keyed DELETE of a relation no scan binds appends one row when it removed one, none when it removed none",
		statement: "keyedDeleteWhole",
		routed: false,
		check: (client, sql) =>
			Effect.gen(function* () {
				yield* seeded(client)
				yield* run(client, "BEGIN")
				yield* rows(client, sql, ["99", "0"])
				const unchanged = yield* allChanges(client)
				assert.equal(unchanged, "0", "a delete that removed no row appends nothing")
				yield* rows(client, sql, ["2", "0"])
				const appended = yield* changesOfThisTransaction(client, false)
				assertThat(appended, multisetOf(["changed"]))
				yield* run(client, "COMMIT")
			})
	},
	keyedUpdateWhole: {
		what: "a keyed UPDATE of a relation no scan binds appends one row when it changed one, none when it changed none",
		statement: "keyedUpdateWhole",
		routed: false,
		check: (client, sql) =>
			Effect.gen(function* () {
				yield* seeded(client)
				yield* run(client, "BEGIN")
				yield* rows(client, sql, ["99", "40"])
				const unchanged = yield* allChanges(client)
				assert.equal(unchanged, "0", "an update that changed no row appends nothing")
				const returned = yield* rows(client, sql, ["3", "40"])
				assert.deepEqual(returned, [["3"]], "the write's key, as its own SELECT reads it")
				const appended = yield* changesOfThisTransaction(client, false)
				assertThat(appended, multisetOf(["changed"]))
				yield* run(client, "COMMIT")
			})
	}
}

/** Each printed append does exactly what its write changed, on a fresh database. */
export const aWatchedWriteAppendsExactlyItsChanges = property.exhaust(
	finite((source) => source.draw(element(scenarioNames))),
	{
		needs: { db: Database.fresh(empty) },
		situations: [],
		check:
			({ db }) =>
			(name) =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const scenario = scenarios[name]
						const statements = yield* printedStatements
						const sql = statements.get(scenario.statement)
						if (sql === undefined) {
							return assert.fail(`the watch test printed no statement ${scenario.statement}`)
						}
						const client = yield* session(clone.member, clone.name)
						for (const ddl of [
							`CREATE SCHEMA app`,
							`CREATE TABLE app."Tag" (item int8 PRIMARY KEY, tag int8 NOT NULL)`,
							`CREATE SCHEMA __grizzle__app`,
							scenario.routed
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
								? `CREATE TABLE __grizzle__app."Tag" (__xact xid8 NOT NULL, tag int8 NOT NULL)`
								: `CREATE TABLE __grizzle__app."Tag" (__xact xid8 NOT NULL)`,
							`CREATE INDEX ON __grizzle__app."Tag" (__xact)`
=======
								? `CREATE TABLE __grizzle__app."Tag" (__xact xid8 NOT NULL, tag int8 NOT NULL, PRIMARY KEY (__xact, tag))`
								: `CREATE TABLE __grizzle__app."Tag" (__xact xid8 NOT NULL, PRIMARY KEY (__xact))`
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
								? `CREATE TABLE __grizzle__app."Tag" (__xact xid8 NOT NULL, tag int8 NOT NULL, PRIMARY KEY (__xact, tag))`
								: `CREATE TABLE __grizzle__app."Tag" (__xact xid8 NOT NULL, PRIMARY KEY (__xact))`
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
								? `CREATE TABLE __grizzle__app."Tag" (__xact xid8 NOT NULL, tag int8 NOT NULL, PRIMARY KEY (__xact, tag))`
								: `CREATE TABLE __grizzle__app."Tag" (__xact xid8 NOT NULL, PRIMARY KEY (__xact))`
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
						]) {
							yield* run(client, ddl)
						}
						yield* scenario.check(client, sql)
					})
				),
		oracle: {
			kind: "specification",
			name: "the relation's rows before and after each write: the distinct route tuples it wrote, changed or removed"
		},
		box: "Grizzle.Watch.Append's printed INSERT, UPDATE and DELETE of one watched relation, routed and whole",
		kept: [],
		kills: []
	}
)
