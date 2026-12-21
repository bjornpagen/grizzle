/**
 * Measured and explained calls on PostgreSQL 19, over the web fixture with one item loaded: a measured read answers
 * its rows and the Item table's counters (no row changed, one index search, no sequential scan); an explained read
 * answers the plan it ran, an index scan of Item whose rows are the read's; a measured write answers its outcome and
 * Alignment's one inserted row, and commits nothing, so the same write measured again is no conflict and the table
 * stays empty; a measured write its key refuses answers the refusal a write would.
 *
 * @unit the runtime's measured and explained calls (packages/run/src/measure.ts)
 * @scope one database of the test cluster, the web login's author
 */
import {
	Deadline,
	explain,
	load,
	measure,
	measureWrite,
	NodeDb,
	principal,
	read,
	Refused,
	write
} from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import {
	Array as Arr,
	Duration,
	Effect,
	FileSystem,
	Layer,
	Redacted,
	Result,
	String as Str
} from "effect"
import * as Pg from "pg"
import { align, author, loadItems, titles, web } from "#run-fixtures/web.schema.g.js"
import { memberCa, reachOf } from "#test/pg/run/reach.fixtures.ts"

const templateBudgetMillis = 30_000

const installFile = new URL("../../../packages/run/test/fixtures/web.install.sql", import.meta.url)
	.pathname

const installed = Template.database({
	declaredIn: import.meta,
	name: "web-measure",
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

const who = principal(author, { sub: "user_1" })

const within = Deadline.within(Duration.seconds(20))

/** Measured and explained calls change nothing and report what the call did. */
export const aMeasuredCallReportsWhatItDidAndChangesNothing = property.exhaust(
	finite((source) =>
		source.draw(element(["one item, a read measured and explained, a write measured"]))
	),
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
								deploymentId: "d_measure"
							})
						)
						const scenario = Effect.gen(function* () {
							yield* load(
								loadItems,
								{},
								[{ items: [{ id: "i_a", title: "t_i_a", standard: "S.1" }] }],
								who
							).pipe(within, Effect.orDie)
							const measured = yield* measure(titles, { standard: "S.1" }, who).pipe(
								within,
								Effect.orDie
							)
							assert.deepEqual(measured.output, ["t_i_a"], "a measured read answers its rows")
							const item = Arr.findFirst(
								measured.tables,
								(t) => t.schema === "qti" && t.table === "Item"
							)
							assert.ok(item._tag === "Some", `the read touched Item`)
							assert.equal(
								item.value.inserted + item.value.updated + item.value.deleted,
								0,
								"a read changes no row"
							)
							assert.equal(item.value.scans, 0, "a read of Item by standard scans no table")
							assert.ok(
								Arr.some(item.value.indexes, (i) => i.searches >= 1),
								`a read of Item by standard searches an index`
							)
							const plan = yield* explain(titles, { standard: "S.1" }, who).pipe(
								within,
								Effect.orDie
							)
							assert.ok(
								Number.isFinite(plan.planningMs) && Number.isFinite(plan.executionMs),
								"an explained read states its planning and execution times"
							)
							const nodes = (n: typeof plan.root): ReadonlyArray<typeof plan.root> => [
								n,
								...Arr.flatMap(n.children, nodes)
							]
							assert.ok(
								Arr.some(nodes(plan.root), (n) => Str.includes("Index")(n.nodeType)),
								`the plan it ran reads Item by an index`
							)
							assert.ok(
								Arr.every(
									nodes(plan.root),
									(n) => Number.isFinite(n.removedByFilter) && Number.isFinite(n.rows)
								),
								"every node states its rows and the rows its filter removed, none where it has no filter"
							)
							const first = yield* measureWrite(align, { item: "i_a" }, who).pipe(
								within,
								Effect.orDie
							)
							assert.deepEqual(
								first.output,
								{ item: "i_a", standard: "S.1" },
								"a measured write answers its outcome"
							)
							const alignment = Arr.findFirst(
								first.tables,
								(t) => t.schema === "qti" && t.table === "Alignment"
							)
							assert.ok(
								alignment._tag === "Some" && alignment.value.inserted === 1,
								`a measured write states the row it inserted`
							)
							const again = yield* measureWrite(align, { item: "i_a" }, who).pipe(
								within,
								Effect.result
							)
							assert.ok(
								Result.isSuccess(again),
								"a measured write committed nothing, so the same write is no conflict"
							)
							yield* write(align, { item: "i_a" }, who).pipe(within, Effect.orDie)
							const refused = yield* measureWrite(align, { item: "i_a" }, who).pipe(
								within,
								Effect.result
							)
							assert.ok(
								Result.isFailure(refused) && refused.failure instanceof Refused,
								`a measured write its key refuses answers the refusal: ${String(refused)}`
							)
							const still = yield* read(titles, { standard: "S.1" }, who).pipe(within, Effect.orDie)
							assert.deepEqual(still, ["t_i_a"], "the installation holds what it held")
						})
						yield* Effect.provideContext(scenario, services)
					})
				),
		oracle: {
			kind: "specification",
			name: "PostgreSQL 19's pg_stat_xact_user_tables and EXPLAIN (ANALYZE, FORMAT JSON); the write's own refusal"
		},
		box: "measure.ts over the generated web fixture's titles read and align write, on PostgreSQL 19",
		kept: [],
		kills: [
			{
				file: "packages/run/src/run.ts",
				original:
					'const last = end === "Commit" ? "COMMIT" : "ROLLBACK"\n\t\tconst opening = openCall',
				replacement: 'const last = "COMMIT"\n\t\tconst opening = openCall',
				why: "A measured write would commit its rows, so measuring a call would change the installation."
			},
			{
				file: "packages/run/src/measure.ts",
				original: 'removedByFilter: numberAt(m, "Rows Removed by Filter", 0)',
				replacement: 'removedByFilter: numberAt(m, "Rows Removed by Filter", Number.NaN)',
				why: "A node with no filter would state an unreadable count where it removed none."
			}
		]
	}
)
