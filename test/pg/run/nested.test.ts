/**
 * A nested read on PostgreSQL 19, over the web fixture's courseTree (an organisation's courses, each with its units,
 * Many, each unit with its one lead, One): the runtime runs the read's statement, then each depth of its children with
 * their parents' rows as arrays, at one snapshot, and assembles the tree by each child row's parent ordinal. Generated
 * organisation trees (empty, courses of zero or many units, multiple courses) answer their exact assembled tree; a
 * custom test read (`singleUnitCourse`) reuses `courseTree`'s `Course` -> `Unit` statements while decoding the Many
 * `units` child through `kit.single` to exercise `kit.single`'s `ChildNotOne` defect over live PostgreSQL 19 rows
 * (compiler-emitted `One` children are proven cardinal 1); and a measured call probes each child's key index once per
 * parent row and scans no table.
 *
 * @unit the runtime's nested reads (packages/run/src/run.ts readTree, kit.grouped, kit.many, kit.single)
 * @scope one worker-scoped database clone of the test cluster reset between cases (rows + bookkeeping tables) while
 *   keeping `o_large`, connected over TLS with password authentication as the web login's author. Carried state
 *   between cases: dead tuples and planner statistics on `qti.{Course,Unit,UnitLead}`, pooled connections with their
 *   prepared statements, and the runtime's in-process `Known` session (whose `binding_lease` row is cleared on reset
 *   and not re-registered by `withLeasedFacts`). No assertion in this file reads `binding_lease`, prepared-statement
 *   caches, or heap bloat, and measured reads run under generic-plan `pg_plan_advice` with `o_large` intact so exact
 *   index-probe counts depend only on the forced index plan and live rows.
 */
import {
	Deadline,
	kit,
	type Level,
	measure,
	NodeDb,
	principal,
	type QueryDb,
	type Read,
	read,
	wire
} from "@bjornpagen/grizzle-run"
import { assert, defined } from "@bjornpagen/testing/assert"
import {
	aimed,
	codePoint,
	type Gen,
	int,
	string as genString,
	weighted
} from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, NeedFailed, property } from "@bjornpagen/testing/property"
import { type DatabaseNeed, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import {
	Array as Arr,
	Cause,
	type Context,
	Duration,
	Effect,
	Exit,
	FileSystem,
	Layer,
	Redacted,
	String as Str
} from "effect"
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

/** The baseline large organisation and statistics so PostgreSQL always plans keyed child probes. */
const rowsSql = `
INSERT INTO qti."Course" SELECT 'o_large', 'c_' || lpad(c::text, 3, '0'), 'course ' || c FROM generate_series(1, ${largeCourses}) AS c;
INSERT INTO qti."Unit" SELECT 'o_large', 'c_' || lpad(c::text, 3, '0'), 'u_' || lpad(u::text, 3, '0'), 'unit ' || u
	FROM generate_series(1, ${largeCourses}) AS c, generate_series(1, ${unitsPerCourse}) AS u;
INSERT INTO qti."UnitLead" SELECT org, course, id, 't_' || id FROM qti."Unit" WHERE org = 'o_large';
ANALYZE qti."Course", qti."Unit", qti."UnitLead";
`

const installed = Template.database({
	declaredIn: import.meta,
	name: "web-nested-explore",
	content: "packages/run/test/fixtures/web.install.sql, with o_large courseTree rows",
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

interface NestedSession {
	readonly admin: Pg.Client
	readonly services: Context.Context<QueryDb<typeof web.name>>
	readonly measureServices: Context.Context<QueryDb<typeof web.name>>
}

/**
 * Deletes every case-inserted row in foreign-key child-before-parent order while preserving the baseline `o_large`
 * organisation, and clears grizzle's mutable bookkeeping rows (`plan_verdict`, `binding_lease`), in one READ COMMITTED
 * transaction.
 */
const resetNonLargeSql = `BEGIN ISOLATION LEVEL READ COMMITTED;
DO $reset$
BEGIN
	DELETE FROM qti."UnitLead" WHERE org <> 'o_large';
	DELETE FROM qti."Unit" WHERE org <> 'o_large';
	DELETE FROM qti."Course" WHERE org <> 'o_large';
	DELETE FROM "__grizzle_qti".plan_verdict;
	DELETE FROM "__grizzle_qti".binding_lease;
END
$reset$;
COMMIT`

const sessionKey = `test/pg/run/nested.test.ts#session ${installed.key}`

/**
 * One clone of `installed`, one superuser connection, and one TLS + password `NodeDb.layer` per worker: each case
 * removes non-`o_large` rows and bookkeeping rows before inserting its generated tree.
 */
const workerSession: DatabaseNeed<NestedSession> = {
	key: sessionKey,
	template: installed,
	budget: templateBudgetMillis,
	runNeeds: [],
	open: Effect.map(
		Effect.gen(function* () {
			const opened = yield* installed.open
			const clone = yield* opened.clone
			const admin = yield* Effect.acquireRelease(
				Effect.tryPromise({
					try: () => {
						const client = new Pg.Client({
							host: clone.member.socket,
							port: clone.member.port,
							user: bootstrapSuperuser(),
							database: clone.name
						})
						return client.connect().then(() => client)
					},
					catch: (cause) =>
						NeedFailed.make({ need: sessionKey, message: `admin connect failed: ${String(cause)}` })
				}),
				(client) => Effect.ignore(Effect.promise(() => client.end()))
			)
			const reach = reachOf(clone.member, clone.name, { tag: "Direct" }, memberCa)
			const credential = {
				tag: "Password",
				secret: () => Effect.succeed(Redacted.make("web"))
			} as const
			const services = yield* Layer.build(
				NodeDb.layer({
					login: web,
					reach,
					credential,
					host: { tag: "LongLived" },
					deploymentId: "d_nested"
				})
			)
			const measureServices = yield* Layer.build(
				NodeDb.layer({
					login: web,
					reach,
					credential,
					host: { tag: "Freezable", waitUntil: () => undefined },
					deploymentId: "d_nested_measure"
				})
			)
			const reset = Effect.tryPromise({
				try: () => admin.query(resetNonLargeSql),
				catch: (cause) =>
					NeedFailed.make({ need: sessionKey, message: `reset failed: ${String(cause)}` })
			}).pipe(
				Effect.onError(() => Effect.ignore(Effect.promise(() => admin.query("ROLLBACK")))),
				Effect.asVoid
			)
			return { session: { admin, services, measureServices }, reset }
		}),
		({ session, reset }) => Effect.as(reset, session)
	)
}

const who = principal(author, { sub: "user_1" })

const within = Deadline.within(Duration.seconds(20))

/**
 * Custom test read reusing `courseTree`'s `Course` -> `Unit` prepared statements while decoding the Many `units` child
 * through `kit.single`: exercises `kit.single`'s `ChildNotOne` defect over live PostgreSQL 19 rows (0 or >= 2 units),
 * since compiler-emitted `One` children are proven cardinal 1.
 */
const singleUnitCourse: Read<
	{ readonly org: string },
	ReadonlyArray<{ readonly id: string; readonly unit: string }>,
	"l_qti_web",
	"author"
> = Object.freeze({
	...courseTree,
	name: "singleUnitCourse",
	children: Arr.map(Arr.take(courseTree.children, 1), (child) =>
		Object.freeze({ ...child, children: Object.freeze([]) })
	),
	decode: (l: Level) =>
		Arr.map(l.rows, (r, n) => ({
			id: wire.text(r[0] ?? ""),
			unit: kit.single(l, 0, n, (u) => wire.text(u[0] ?? ""))
		}))
})

interface GeneratedUnit {
	readonly id: string
	readonly course: string
	readonly title: string
	readonly lead: { readonly teacher: string }
}

interface GeneratedCourse {
	readonly id: string
	readonly title: string
	readonly units: ReadonlyArray<GeneratedUnit>
}

interface NestedCase {
	readonly org: string
	readonly courses: ReadonlyArray<GeneratedCourse>
	readonly measureLarge: boolean
}

type NestedSituation =
	| "empty organisation"
	| "course with no units"
	| "multi-unit course"
	| "multiple courses"
	| "large organisation measured"

const labelChar = codePoint(0x61, 0x7a)
const labelGen = genString(labelChar, { min: 1, max: 10 })

const buildCourse =
	(courseIndex: number, unitCountGen: Gen<number>): Gen<GeneratedCourse> =>
	(source) => {
		const id = `c_${Str.padStart(2, "0")(String(courseIndex))}`
		const title = source.draw(labelGen)
		const unitCount = source.draw(unitCountGen)
		const units: Array<GeneratedUnit> = []
		for (let u = 0; u < unitCount; u += 1) {
			units.push({
				id: `u_${Str.padStart(2, "0")(String(u))}`,
				course: id,
				title: source.draw(labelGen),
				lead: { teacher: `t_${source.draw(labelGen)}` }
			})
		}
		return { id, title, units }
	}

const nestedCaseOf =
	(
		courseCountGen: Gen<number>,
		unitCountGen: Gen<number>,
		measureLargeGen: Gen<boolean>
	): Gen<NestedCase> =>
	(source) => {
		const org = `g_${source.draw(genString(labelChar, { min: 1, max: 6 }))}`
		const count = source.draw(courseCountGen)
		const courses: Array<GeneratedCourse> = []
		for (let i = 0; i < count; i += 1) {
			courses.push(source.draw(buildCourse(i, unitCountGen)))
		}
		return {
			org,
			courses,
			measureLarge: source.draw(measureLargeGen)
		}
	}

const rareLarge = weighted<boolean>([
	[1, () => true],
	[19, () => false]
])

const nestedSpace = aimed<NestedCase, NestedSituation>(
	nestedCaseOf(int(0, 5), int(0, 4), rareLarge),
	{
		"empty organisation": nestedCaseOf(int(0, 0), int(0, 0), () => false),
		"course with no units": (source) => ({
			org: `g_${source.draw(genString(labelChar, { min: 1, max: 6 }))}`,
			courses: [source.draw(buildCourse(0, int(1, 3))), source.draw(buildCourse(1, int(0, 0)))],
			measureLarge: false
		}),
		"multi-unit course": nestedCaseOf(int(1, 3), int(2, 4), () => false),
		"multiple courses": nestedCaseOf(int(2, 5), int(0, 3), () => false),
		"large organisation measured": nestedCaseOf(int(1, 3), int(1, 3), () => true)
	}
)

const insertTree = (client: Pg.Client, org: string, courses: ReadonlyArray<GeneratedCourse>) =>
	Effect.gen(function* () {
		if (courses.length === 0) {
			return
		}
		const courseIds = Arr.map(courses, (c) => c.id)
		const courseTitles = Arr.map(courses, (c) => c.title)
		const allUnits = Arr.flatMap(courses, (c) => c.units)
		const unitCourses = Arr.map(allUnits, (u) => u.course)
		const unitIds = Arr.map(allUnits, (u) => u.id)
		const unitTitles = Arr.map(allUnits, (u) => u.title)
		const teachers = Arr.map(allUnits, (u) => u.lead.teacher)
		yield* Effect.promise(() =>
			client.query(
				`INSERT INTO qti."Course" (org, id, title)
				 SELECT $1, id, title FROM unnest($2::text[], $3::text[]) AS t(id, title)`,
				[org, courseIds, courseTitles]
			)
		)
		if (allUnits.length > 0) {
			yield* Effect.promise(() =>
				client.query(
					`INSERT INTO qti."Unit" (org, course, id, title)
					 SELECT $1, course, id, title FROM unnest($2::text[], $3::text[], $4::text[]) AS t(course, id, title)`,
					[org, unitCourses, unitIds, unitTitles]
				)
			)
			yield* Effect.promise(() =>
				client.query(
					`INSERT INTO qti."UnitLead" (org, course, unit, teacher)
					 SELECT $1, course, unit, teacher FROM unnest($2::text[], $3::text[], $4::text[]) AS t(course, unit, teacher)`,
					[org, unitCourses, unitIds, teachers]
				)
			)
		}
	})

const searchesOf = (
	tables: ReadonlyArray<{
		readonly schema: string
		readonly table: string
		readonly scans: number
		readonly indexes: ReadonlyArray<{ readonly index: string; readonly searches: number }>
	}>,
	table: string,
	index: string
): number =>
	Arr.findFirst(tables, (t) => t.schema === "qti" && t.table === table).pipe((found) =>
		found._tag === "Some"
			? Arr.reduce(
					Arr.filter(found.value.indexes, (i) => i.index === index),
					0,
					(n, i) => n + i.searches
				)
			: -1
	)

const scansOf = (
	tables: ReadonlyArray<{
		readonly schema: string
		readonly table: string
		readonly scans: number
	}>,
	table: string
): number =>
	Arr.findFirst(tables, (t) => t.schema === "qti" && t.table === table).pipe((found) =>
		found._tag === "Some" ? found.value.scans : -1
	)

/**
 * A nested read answers every generated tree accurately, probes each child's key once per parent row, and exercises
 * `kit.single` (`ChildNotOne`) over live PostgreSQL 19 rows via the custom `singleUnitCourse` test read.
 */
export const aNestedReadAnswersItsTreeByOneKeyedProbeAParentRow = property.explore(nestedSpace, {
	needs: { session: workerSession },
	check:
		({ session }, c: Case<NestedSituation>) =>
		(sample: NestedCase) =>
			Effect.gen(function* () {
				const { admin, services, measureServices } = yield* session
				yield* insertTree(admin, sample.org, sample.courses)
				const scenario = Effect.gen(function* () {
					if (sample.measureLarge) {
						const large = yield* measure(courseTree, { org: "o_large" }, who).pipe(
							within,
							Effect.provideContext(measureServices)
						)
						assert.equal(large.output.length, largeCourses, "the large organisation's every course")
						assert.ok(
							Arr.every(
								large.output,
								(course) =>
									course.units.length === unitsPerCourse &&
									Arr.every(
										course.units,
										(u) => u.course === course.id && u.lead.teacher === `t_${u.id}`
									)
							),
							"each course holds its own units, each unit its own lead"
						)
						assert.equal(
							searchesOf(large.tables, "Unit", "Unit_pkey"),
							largeCourses,
							"the units child probes Unit's key once a course"
						)
						assert.equal(
							searchesOf(large.tables, "UnitLead", "UnitLead_pkey"),
							largeCourses * unitsPerCourse,
							"the lead child probes UnitLead's key once a unit"
						)
						assert.equal(scansOf(large.tables, "Unit"), 0, "no child scans Unit")
						assert.equal(scansOf(large.tables, "UnitLead"), 0, "no child scans UnitLead")
						const measured = yield* measure(courseTree, { org: sample.org }, who).pipe(
							within,
							Effect.provideContext(measureServices)
						)
						assert.deepEqual(
							measured.output,
							sample.courses,
							"a nested read answers each generated course with its units and leads in order"
						)
						const totalUnits = Arr.reduce(sample.courses, 0, (n, course) => n + course.units.length)
						if (sample.courses.length > 0) {
							assert.equal(
								searchesOf(measured.tables, "Unit", "Unit_pkey"),
								sample.courses.length,
								"units child probes Unit_pkey once per parent course"
							)
							assert.equal(scansOf(measured.tables, "Unit"), 0, "units child scans no table")
						}
						if (totalUnits > 0) {
							assert.equal(
								searchesOf(measured.tables, "UnitLead", "UnitLead_pkey"),
								totalUnits,
								"lead child probes UnitLead_pkey once per parent unit"
							)
							assert.equal(scansOf(measured.tables, "UnitLead"), 0, "lead child scans no table")
						}
						c.note("large organisation measured")
					} else {
						const got = yield* read(courseTree, { org: sample.org }, who).pipe(within)
						assert.deepEqual(
							got,
							sample.courses,
							"a nested read answers each generated course with its units and leads in order"
						)
					}

					const firstNotOneIdx = Arr.findFirstIndex(
						sample.courses,
						(course) => course.units.length !== 1
					)
					const singleExit = yield* Effect.exit(
						read(singleUnitCourse, { org: sample.org }, who).pipe(within)
					)
					if (firstNotOneIdx._tag === "Some") {
						const badIdx = firstNotOneIdx.value
						const badCourse = defined(sample.courses[badIdx], "offending course present")
						assert.ok(
							Exit.isFailure(singleExit),
							`live read with kit.single refuses course ${String(badIdx)} holding ${String(badCourse.units.length)} units`
						)
						if (Exit.isFailure(singleExit)) {
							const died = Cause.squash(singleExit.cause)
							assert.ok(
								died instanceof kit.ChildNotOne,
								`kit.single dies as ChildNotOne, got ${String(died)}`
							)
							if (died instanceof kit.ChildNotOne) {
								assert.equal(died.child, 0, "ChildNotOne names child 0")
								assert.equal(died.parent, badIdx, "ChildNotOne names the offending parent ordinal")
								assert.equal(
									died.rows,
									badCourse.units.length,
									"ChildNotOne reports the exact live row count"
								)
							}
						}
					} else {
						assert.ok(
							Exit.isSuccess(singleExit),
							"live read with kit.single succeeds when every course holds exactly one unit"
						)
						if (Exit.isSuccess(singleExit)) {
							assert.deepEqual(
								singleExit.value,
								Arr.map(sample.courses, (course) => ({
									id: course.id,
									unit: defined(course.units[0], "single unit present").id
								})),
								"singleUnitCourse decodes every course's sole unit"
							)
						}
					}

					if (sample.courses.length === 0) {
						c.note("empty organisation")
					}
					if (sample.courses.length >= 2) {
						c.note("multiple courses")
					}
					if (Arr.some(sample.courses, (course) => course.units.length === 0)) {
						c.note("course with no units")
					}
					if (Arr.some(sample.courses, (course) => course.units.length >= 2)) {
						c.note("multi-unit course")
					}
				})
				yield* scenario.pipe(Effect.orDie, Effect.provideContext(services))
			}),
	oracle: {
		kind: "specification",
		name: "the generated rows inserted into PostgreSQL 19, live kit.single cardinality enforcement, and pg_stat_xact_user_tables / per-index probe counts"
	},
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
})
