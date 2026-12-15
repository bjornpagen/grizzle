/**
 * A watched write's append costs what the bound says, on stock PostgreSQL 19: it reads no change row, and it touches
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
 * one heap tuple and one descent of the (xid) B-tree per distinct route tuple, so its pages grow with the change
 * table only by the B-tree's depth. The printed INSERT (Grizzle.Watch.Append, the watch test's `print-appends`) runs
 * prepared on an empty change table and on one of 200,000 rows; EXPLAIN (ANALYZE, BUFFERS) of each shows no scan of
 * the change table, and the statement's shared pages differ by at most the index's added depth. A plan that read the
 * change table (a uniqueness probe, a scan to deduplicate) touches pages in proportion to its rows and fails here.
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * one heap tuple and one descent of the change table's (transaction, route) key per distinct route tuple (the descent
 * that inserts it is the one its ON CONFLICT DO NOTHING arbiter checks), so its pages grow with the change table only
 * by the B-tree's depth. The printed INSERT (Grizzle.Watch.Append, the watch test's `print-appends`) runs prepared on
 * an empty change table and on one of 200,000 rows; EXPLAIN (ANALYZE, BUFFERS) of each shows no scan of the change
 * table, and the statement's shared pages differ by at most the key's added depth. A plan that read the change table
 * (a scan to deduplicate) touches pages in proportion to its rows and fails here.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 *
 * Oracle: the bound: no scan of the change table; pages within the B-tree's depth of the empty table's.
 *
 * Features: the watch appends (Grizzle.Watch.Append), their hot-path budget.
 */

import {
	isArray,
	isObject,
	type Json,
	type JsonObject,
	readJson,
	safeInteger
} from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, Stream, String as Str } from "effect"
import { ChildProcess } from "effect/process"
import * as Pg from "pg"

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

/** The printed INSERT routed by `tag`. */
const printedInsert = Effect.scoped(
	Effect.gen(function* () {
		const handle = yield* ChildProcess.make(watchTest, ["print-appends"], {
			cwd: watchTestDirectory
		})
		const text = yield* handle.stdout.pipe(Stream.decodeText(), Stream.mkString)
		const exit = yield* handle.exitCode
		assert.equal(Number(exit), 0, `the watch test printed no statements: ${text}`)
		const line = Arr.findFirst(Str.split(text, "\n"), Str.startsWith("insert\t"))
		return line._tag === "Some" ? Str.slice(7)(line.value) : assert.fail("no printed insert")
	})
).pipe(Effect.orDie)

/**
 * Change rows already in the table when the budget is measured: enough that the (xid) index is a tree of more than
 * one level, so a plan reading the table would touch far more pages than the bound allows.
 */
const resident = 200_000

const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "watch-budget",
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

const firstCell = (client: Pg.Client, sql: string): Effect.Effect<string> =>
	Effect.promise(() =>
		client.query({ text: sql, rowMode: "array" }).then((result) => {
			const row: ReadonlyArray<unknown> | undefined = result.rows[0]
			const cell = row?.[0]
			return typeof cell === "string" ? cell : ""
		})
	)

const run = (client: Pg.Client, sql: string): Effect.Effect<void> =>
	Effect.asVoid(firstCell(client, sql))

/** Every plan node of an EXPLAIN (FORMAT JSON) document, depth first. */
const nodesOf = (plan: Json): ReadonlyArray<JsonObject> => {
	if (!isObject(plan)) {
		return []
	}
	const children = plan.members.get("Plans")
	return [
		plan,
		...(children !== undefined && isArray(children) ? Arr.flatMap(children.items, nodesOf) : [])
	]
}

const numberAt = (node: JsonObject, key: string): number => {
	const v = node.members.get(key)
	return v !== undefined ? (safeInteger(v) ?? 0) : 0
}

const textAt = (node: JsonObject, key: string): string => {
	const v = node.members.get(key)
	return typeof v === "string" ? v : ""
}

interface Measured {
	readonly pages: number
	readonly changeScans: ReadonlyArray<string>
}

/** One prepared execution of the insert, measured: its shared pages, and every node that scans the change table. */
const measured = (client: Pg.Client, item: number): Effect.Effect<Measured> =>
	Effect.map(
		firstCell(
			client,
			`EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, FORMAT JSON) EXECUTE ins(${String(item)}, 10)`
		),
		(text) => {
			const doc = readJson(text)
			const top = doc.tag === "Read" && isArray(doc.value) ? doc.value.items[0] : undefined
			const plan = top !== undefined && isObject(top) ? top.members.get("Plan") : undefined
			const nodes = plan === undefined ? [] : nodesOf(plan)
			const root = nodes[0]
			return {
				pages:
					root === undefined
						? -1
						: numberAt(root, "Shared Hit Blocks") + numberAt(root, "Shared Read Blocks"),
				changeScans: Arr.map(
					Arr.filter(
						nodes,
						(n) =>
							textAt(n, "Schema") === "__grizzle__app" &&
							Str.includes("Scan")(textAt(n, "Node Type"))
					),
					(n) => textAt(n, "Node Type")
				)
			}
		}
	)

/** The append's pages and scans on an empty change table and on one of `resident` rows. */
export const anAppendTouchesTheBTreeDepthAndReadsNoChangeRow = property.exhaust(
	finite((source) => source.draw(element(["an append on an empty and on a full change table"]))),
	{
		needs: { db: Database.fresh(empty) },
		situations: [],
		check:
			({ db }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const sql = yield* printedInsert
						const client = yield* session(clone.member, clone.name)
						for (const ddl of [
							`CREATE EXTENSION IF NOT EXISTS pageinspect`,
							`CREATE SCHEMA app`,
							`CREATE TABLE app."Tag" (item int8 PRIMARY KEY, tag int8 NOT NULL)`,
							`CREATE SCHEMA __grizzle__app`,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
							`CREATE TABLE __grizzle__app."Tag" (__xact xid8 NOT NULL, tag int8 NOT NULL)`,
							`CREATE INDEX "ch__Web__Tag__xid" ON __grizzle__app."Tag" (__xact)`,
=======
							`CREATE TABLE __grizzle__app."Tag" (__xact xid8 NOT NULL, tag int8 NOT NULL, PRIMARY KEY (__xact, tag))`,
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
							`CREATE TABLE __grizzle__app."Tag" (__xact xid8 NOT NULL, tag int8 NOT NULL, PRIMARY KEY (__xact, tag))`,
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
							`CREATE TABLE __grizzle__app."Tag" (__xact xid8 NOT NULL, tag int8 NOT NULL, PRIMARY KEY (__xact, tag))`,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
							`PREPARE ins(int8, int8) AS ${sql}`
						]) {
							yield* run(client, ddl)
						}
						yield* measured(client, 1)
						const onEmpty = yield* measured(client, 2)
						yield* run(
							client,
							`INSERT INTO __grizzle__app."Tag" (__xact, tag) SELECT pg_current_xact_id(), g FROM generate_series(1, ${String(resident)}) g`
						)
						yield* run(client, `VACUUM (ANALYZE) __grizzle__app."Tag"`)
						yield* measured(client, 3)
						const onFull = yield* measured(client, 4)
						const inspect = yield* firstCell(
							client,
							`SELECT quote_ident(extnamespace::regnamespace::text) FROM pg_extension WHERE extname = 'pageinspect'`
						)
						const depth = yield* firstCell(
							client,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
							`SELECT (${inspect}.bt_metap('__grizzle__app."ch__Web__Tag__xid"')).level::text`
=======
							`SELECT (${inspect}.bt_metap('__grizzle__app."Tag_pkey"')).level::text`
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
							`SELECT (${inspect}.bt_metap('__grizzle__app."Tag_pkey"')).level::text`
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
							`SELECT (${inspect}.bt_metap('__grizzle__app."Tag_pkey"')).level::text`
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
						)
						assert.deepEqual(
							onEmpty.changeScans,
							[],
							"the append reads no change row on an empty table"
						)
						assert.deepEqual(
							onFull.changeScans,
							[],
							"the append reads no change row on a full table"
						)
						assert.ok(
							onFull.pages - onEmpty.pages <= Number(depth),
							`the append's pages grow only by the index's depth (${depth}): ${String(onEmpty.pages)} on an empty table, ${String(onFull.pages)} on ${String(resident)} rows`
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "the bound: no scan of the change table; pages within the B-tree's depth of the empty table's"
		},
		box: "Grizzle.Watch.Append's printed INSERT, prepared, on an empty and a full change table",
		kept: [],
		kills: []
	}
)
