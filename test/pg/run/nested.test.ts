/**
 * A nested read on PostgreSQL 19, over the web fixture's courseTree (an organisation's courses, each with its units,
 * Many, each unit with its one lead, One): the runtime runs the read's statement, then each depth of its children with
 * their parents' rows as arrays, at one snapshot, and assembles the tree by each child row's parent ordinal. A small
 * organisation answers exactly its tree (a course of no unit an empty array, every lead the value itself); a large
 * one's measured call probes each child's key index once per parent row and scans no table, so each child is one keyed
 * probe a parent, and the call runs the same three statements whatever its rows.
 *
 * @unit the runtime's nested reads (packages/run/src/run.ts readTree, kit.grouped, kit.many, kit.single)
 * @scope one database of the test cluster, the web login's author
 */
import { Deadline, measure, NodeDb, PoolShare, principal, read } from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import { Array as Arr, Duration, Effect, FileSystem, Layer, Redacted, Result } from "effect"
import * as Pg from "pg"
import { author, courseTree, web } from "#run-fixtures/web.schema.g.js"
import { memberCa, reachOf } from "#test/pg/run/reach.fixtures.ts"

/**
 * The CPU a worker may spend building the template: the web fixture installed and its nested relations filled.
 *
 * @limitKind provisional
 * @owner the runtime's PostgreSQL tests (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build of the web fixture with courseTree's rows on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const installFile = new URL("../../../packages/run/test/fixtures/web.install.sql", import.meta.url)
	.pathname

/** The large organisation's courses and each course's units: every probe count below is one of these. */
const largeCourses = 40
const unitsPerCourse = 25

/** The rows: o_small's two courses (one of two units, one of none), o_large's courses of units, every unit's lead. */
const rowsSql = `
INSERT INTO qti."Course" VALUES ('o_small', 'c_a', 'Algebra'), ('o_small', 'c_b', 'Biology');
INSERT INTO qti."Unit" VALUES ('o_small', 'c_a', 'u_1', 'Lines'), ('o_small', 'c_a', 'u_2', 'Planes');
INSERT INTO qti."UnitLead" VALUES ('o_small', 'c_a', 'u_1', 'ada'), ('o_small', 'c_a', 'u_2', 'grace');
INSERT INTO qti."Course" SELECT 'o_large', 'c_' || lpad(c::text, 3, '0'), 'course ' || c FROM generate_series(1, ${largeCourses}) AS c;
INSERT INTO qti."Unit" SELECT 'o_large', 'c_' || lpad(c::text, 3, '0'), 'u_' || lpad(u::text, 3, '0'), 'unit ' || u
	FROM generate_series(1, ${largeCourses}) AS c, generate_series(1, ${unitsPerCourse}) AS u;
INSERT INTO qti."UnitLead" SELECT org, course, id, 't_' || id FROM qti."Unit" WHERE org = 'o_large';
ANALYZE qti."Course", qti."Unit", qti."UnitLead";
`

const installed = Template.database({
	declaredIn: import.meta,
	name: "web-nested",
	content: "packages/run/test/fixtures/web.install.sql, with courseTree's rows",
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

/**
 * A nested read answers its tree and probes each child's key once per parent row, whatever its rows. The large tree is
 * measured first: a backend's per-transaction counters hold its earlier transactions' until it flushes them.
 */
export const aNestedReadAnswersItsTreeByOneKeyedProbeAParentRow = property.exhaust(
	finite((source) => source.draw(element(["a small organisation's tree, a large one's measured"]))),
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
								pool: Result.getOrThrow(PoolShare.of(web, 1)),
								deploymentId: "d_nested"
							})
						)
						const scenario = Effect.gen(function* () {
							const large = yield* measure(courseTree, { org: "o_large" }, who).pipe(within)
							assert.equal(
								large.output.length,
								largeCourses,
								"the large organisation's every course"
							)
							assert.ok(
								Arr.every(
									large.output,
									(c) =>
										c.units.length === unitsPerCourse &&
										Arr.every(c.units, (u) => u.course === c.id && u.lead.teacher === `t_${u.id}`)
								),
								"each course holds its own units, each unit its own lead"
							)
							const searches = (table: string, index: string): number =>
								Arr.findFirst(large.tables, (t) => t.schema === "qti" && t.table === table).pipe(
									(found) =>
										found._tag === "Some"
											? Arr.reduce(
													Arr.filter(found.value.indexes, (i) => i.index === index),
													0,
													(n, i) => n + i.searches
												)
											: -1
								)
							const scans = (table: string): number =>
								Arr.findFirst(large.tables, (t) => t.schema === "qti" && t.table === table).pipe(
									(found) => (found._tag === "Some" ? found.value.scans : -1)
								)
							assert.equal(
								searches("Unit", "Unit_pkey"),
								largeCourses,
								"the units child probes Unit's key once a course"
							)
							assert.equal(
								searches("UnitLead", "UnitLead_pkey"),
								largeCourses * unitsPerCourse,
								"the lead child probes UnitLead's key once a unit"
							)
							assert.equal(scans("Unit"), 0, "no child scans Unit")
							assert.equal(scans("UnitLead"), 0, "no child scans UnitLead")
							const small = yield* read(courseTree, { org: "o_small" }, who).pipe(within)
							assert.deepEqual(
								small,
								[
									{
										id: "c_a",
										title: "Algebra",
										units: [
											{ id: "u_1", course: "c_a", title: "Lines", lead: { teacher: "ada" } },
											{ id: "u_2", course: "c_a", title: "Planes", lead: { teacher: "grace" } }
										]
									},
									{ id: "c_b", title: "Biology", units: [] }
								],
								"a nested read answers each course with its units in order, each unit with its one lead"
							)
							const none = yield* read(courseTree, { org: "o_none" }, who).pipe(within)
							assert.deepEqual(
								none,
								[],
								"a read of no parent rows answers no rows, its children bound to none"
							)
						})
						yield* scenario.pipe(Effect.orDie, Effect.provideContext(services))
					})
				),
		oracle: {
			kind: "specification",
			name: "the rows the template inserts, and PostgreSQL 19's pg_stat_xact_user_tables and per-index searches"
		},
		box: "run.ts readTree over the generated web fixture's courseTree, two levels (Many, One), on PostgreSQL 19",
		kept: [],
		kills: [
			{
				file: "packages/run/src/kit.ts",
				original: "return { parent: o - 1, cells: row.slice(1) }",
				replacement: "return { parent: o - 1, cells: row }",
				why: "A child's rows would keep their ordinal, so every field would read the cell before its own."
			},
			{
				file: "packages/run/src/kit.ts",
				original: "if (to - from !== 1) {",
				replacement: "if (to - from < 1) {",
				why: "A One child answering two rows for one parent would decode the first as its one row."
			}
		]
	}
)
