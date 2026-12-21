/**
 * A derived relation over an import, read by a program, on stock PostgreSQL 19: Pqd publishes `itemObjectives`, its
 * ItemObjective rows; Aqd imports it `g.sameBundle` as ItemObjectives and declares LearnerObjective, the derived relation
 * joining its own Answer rows with the import, which its analyst's query `objectivesOf` reads. The engine decides a
 * derived relation over an import unstored (Analysis.Storage.Decide's ReadsImport: another installation writes its
 * rows, so no program here could maintain a table of it), so it is inlined into its reader, and its import atom is that
 * program's read of the import, through the barrier view its read edge names:
 *
 * - the bundle generates (no GZ0090 ReadOfImported at the derived relation's rule), and the query's statement reads
 *   the import through Aqd's barrier view, never a table of LearnerObjective;
 * - `grizzle migrate new` and `grizzle migrate` install both installations, and the statement, run as the analyst,
 *   answers the objectives of the learner's answered item from the publisher's rows.
 *
 * Oracle: the specification, Check.Program's atomOf (an import read at a derived relation's rule) and
 * Analysis.Storage.Decide's ReadsImport.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, Predicate, String as Str } from "effect"
import * as Pg from "pg"
import { asSuperuser, dropRoles, grizzle, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the derived-over-import test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "import-derived",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const config = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["consumer.schema.ts", "grants.schema.ts", "publisher.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

const publisher = `import * as g from "@bjornpagen/grizzle/schema"

export const ItemObjective = g.relation("ItemObjective", { item: g.int4, objective: g.int4 }, (o) => [o.item, o.objective])
export const itemObjectives = g.publish("itemObjectives", ItemObjective, (o) => [o.item, o.objective])
export const Pqd = g.schema("Pqd", [ItemObjective], [itemObjectives])
export const editor = g.principal("editor", Pqd, [], [], [], [], [], [], [], [])
export const editor_app = g.loginRole("editor_app", Pqd, [editor], 4, 10_000)
`

const consumer = (
	query: string,
	policies: string
) => `import * as g from "@bjornpagen/grizzle/schema"
import { itemObjectives } from "./publisher.schema.ts"

export const ItemObjectives = g.import("ItemObjectives", { publication: itemObjectives, definition: g.sameBundle }, (p) => [p.item, p.objective], (o) => [o.item, o.objective])
export const Answer = g.relation("Answer", { learner: g.int4, item: g.int4 }, (a) => [a.learner, a.item])
export const LearnerObjective = g.derivedRelation("LearnerObjective", (r) => {
	const { learner, item } = r.vars({ a: Answer }).a
	const { objective } = r.vars({ o: ItemObjectives }).o
	return r.atom(Answer, { learner, item }).atom(ItemObjectives, { item, objective }).project({ learner, item, objective })
})
export const Aqd = g.schema("Aqd", [ItemObjectives, Answer, LearnerObjective], [])
${query}
export const analyst = g.principal("analyst", Aqd, [], [objectivesOf], [], [], [], ${policies}, [], [])
export const analyst_app = g.loginRole("analyst_app", Aqd, [analyst], 4, 10_000)
`

/** The analyst's query binding the import's key by parameter: the barrier view's own qual. */
const byParameter = `export const objectivesOf = g
	.query("objectivesOf", Aqd)
	.params({ learner: g.int4, item: g.int4 })
	.rule((r, p) => {
		const { objective } = r.vars({ x: LearnerObjective }).x
		return r.atom(LearnerObjective, { learner: p.learner, item: p.item, objective }).project({ objective })
	})`

/** The analyst's query binding the import's key by the learner's Answer rows: a probe of the barrier view per row. */
const byJoin = `export const objectivesOf = g
	.query("objectivesOf", Aqd)
	.params({ learner: g.int4 })
	.rule((r, p) => {
		const { item, objective } = r.vars({ x: LearnerObjective }).x
		return r.atom(LearnerObjective, { learner: p.learner, item, objective }).project({ item, objective })
	})`

/** The analyst's query self-joining the same imported barrier view twice (Analytics qtiItemInheritedObjectives shape). */
const selfJoinImport = `export const objectivesOf = g
	.query("objectivesOf", Aqd)
	.params({ item: g.int4, objective: g.int4 })
	.rule((r, p) => {
		const { other } = r.vars({ other: ItemObjectives })
		return r
			.atom(ItemObjectives, { item: p.item, objective: p.objective })
			.atom(ItemObjectives, { item: p.item, objective: other.objective })
			.project({ item: p.item, objective: other.objective })
	})`

const grants = `import * as g from "@bjornpagen/grizzle/schema"
import { analyst } from "./consumer.schema.ts"
import { itemObjectives } from "./publisher.schema.ts"

export const itemObjectivesGrant = g.grant(itemObjectives, [analyst])
`

/** The statement the generated client module (`*.g.js`) sends that reads Aqd's imports schema, as its text. */
const clientStatement = (js: string): string => {
	const before = Option.map(Str.indexOf("__grizzle__Aqd__imports")(js), (at) =>
		Str.slice(0, at)(js)
	)
	const start = Option.flatMap(before, (head) => Str.lastIndexOf('"SELECT')(head))
	if (Option.isNone(start)) {
		return assert.fail("no generated statement reads Aqd's imports")
	}
	const chars: Array<string> = []
	for (let i = start.value + 1; i < js.length && js[i] !== '"'; i += 1) {
		const c = js[i] === "\\" ? js[(i += 1)] : js[i]
		chars.push(c ?? "")
	}
	return Arr.join(chars, "")
}

/** A program reads a derived relation over an import through the import's barrier view. */
export const aDerivedRelationOverAnImportReadsTheBarrierView = property.exhaust(
	finite((source) => source.draw(element(["Aqd's LearnerObjective over Pqd's itemObjectives"]))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						const drop = Effect.all([
							dropRoles(clone.member, clone.name, "Aqd"),
							dropRoles(clone.member, clone.name, "Pqd")
						])
						yield* drop
						yield* Effect.gen(function* () {
							const fs = yield* FileSystem.FileSystem
							const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-derived-import-" })
							yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
							yield* fs.writeFileString(`${dir}/grizzle.config.ts`, config)
							yield* fs.writeFileString(`${dir}/publisher.schema.ts`, publisher)
							yield* fs.writeFileString(
								`${dir}/consumer.schema.ts`,
								consumer(byParameter, "[g.policy(Answer, g.allTuples)]")
							)
							yield* fs.writeFileString(`${dir}/grants.schema.ts`, grants)
							const run = (argv: ReadonlyArray<string>) =>
								grizzle(checkoutRoot, dir, argv, clone.member, clone.name, asSuperuser)
							const lines = (r: { readonly lines: ReadonlyArray<string> }) =>
								Arr.join(r.lines, "; ")
							const generated = yield* run(["generate", "grizzle.config.ts"])
							assert.equal(
								generated.status,
								0,
								`a derived relation over an import generates: ${lines(generated)}`
							)
							const statement = clientStatement(
								yield* fs.readFileString(`${dir}/consumer.schema.g.js`)
							)
							assert.equal(
								Str.includes("LearnerObjective")(statement),
								false,
								`the derived relation is inlined, no table of it read: ${statement}`
							)
							const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
							assert.equal(drafted.status, 0, `migrate new: ${lines(drafted)}`)
							const migrated = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
							assert.equal(migrated.status, 0, `migrate: ${lines(migrated)}`)
							const q = (sql: string) => rows(clone.member, clone.name, sql)
							yield* q(
								`INSERT INTO "Pqd"."ItemObjective" (item, objective) VALUES (3, 11), (3, 12), (4, 13)`
							)
							yield* q(`INSERT INTO "Aqd"."Answer" (learner, item) VALUES (3, 3), (3, 4), (5, 3)`)
							const barriers = yield* q(
								`SELECT quote_ident(n.nspname) || '.' || quote_ident(c.relname) FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE c.relkind = 'v' AND n.nspname = '__grizzle__Aqd__imports' ORDER BY 1`
							)
							assert.equal(barriers.length, 1, `one barrier view: ${Arr.join(barriers, ", ")}`)
							assert.equal(
								Arr.some(barriers, (v) => Str.includes(v)(statement)),
								true,
								`the statement reads the barrier view ${Arr.join(barriers, ", ")}: ${statement}`
							)
							const answered = yield* Effect.acquireUseRelease(
								Effect.promise(() => {
									const client = new Pg.Client({
										host: clone.member.socket,
										port: clone.member.port,
										user: bootstrapSuperuser(),
										database: clone.name
									})
									return client.connect().then(() => client)
								}),
								(client) =>
									Effect.promise(() =>
										client
											.query(`SET ROLE "r__Aqd__analyst"`)
											.then(() =>
												client.query({ text: statement, values: [3, 3], rowMode: "array" })
											)
											.then(
												(r) =>
													Arr.map(r.rows, (row: ReadonlyArray<unknown>) =>
														Arr.join(Arr.map(row, String), "|")
													),
												(e: unknown) => [
													e instanceof Pg.DatabaseError ? String(e.code) : "no server error"
												]
											)
									),
								(client) => Effect.promise(() => client.end())
							)
							assert.deepEqual(
								answered,
								["11", "12"],
								`the analyst reads the objectives of learner 3's item 3 through the barrier view: ${statement}`
							)
						}).pipe(Effect.ensuring(drop))
					})
				),
		oracle: {
			kind: "specification",
			name: "Check.Program's atomOf at a derived relation's rule and Analysis.Storage.Decide's ReadsImport"
		},
		box: "a derived relation joining a local relation with a sameBundle import, read by a principal's query, generated, migrated and run as the principal",
		kept: [],
		kills: [
			{
				file: "compiler/src/Grizzle/Check/Program.idr",
				original:
					"      DerivedRule _ _ => Done (MkSomeAtom (heading (envOf s) r) (AtomRel (relRef s r)))\n",
				replacement: "      DerivedRule _ _ => notYet env ReadOfImported\n",
				why: "A derived relation's rule refuses its read of an import (GZ0090), so the bundle no longer generates."
			}
		]
	}
)

/** A list's first element, or undefined for anything else: EXPLAIN's JSON row is a list of one list of one object. */
const firstOf = (x: unknown): unknown => {
	if (!Arr.isArray(x)) {
		return undefined
	}
	const xs: ReadonlyArray<unknown> = x
	return xs[0]
}

const isRecord = (v: unknown): v is Readonly<Record<string, unknown>> =>
	Predicate.isObject(v) && !Arr.isArray(v)

/** Every node of an EXPLAIN (FORMAT JSON) plan, its root first, each as the JSON object PostgreSQL wrote. */
const nodesOf = (n: unknown): ReadonlyArray<Readonly<Record<string, unknown>>> => {
	if (!isRecord(n)) {
		return []
	}
	const plans = n["Plans"]
	return [n, ...(Arr.isArray(plans) ? Arr.flatMap(plans, nodesOf) : [])]
}

/** The scans that reach a relation's rows through an index search, never by reading the relation whole. */
const indexDriven: ReadonlySet<string> = new Set([
	"Index Scan",
	"Index Only Scan",
	"Bitmap Heap Scan"
])

/**
 * The items the publisher holds, each with two objectives: enough rows that a whole read of the publisher's relation is
 * visible beside a probe of its key.
 *
 * @limitKind provisional
 * @owner the derived-over-import test (test/pg/cli)
 * @unit items
 * @scope one installation of the join-bound case
 * @guards a probe of the key and a scan of the relation reading the same rows, so the contract could not tell them apart
 */
const publishedItems = 2_000

/**
 * A program binding an import's key by another relation's row reads it through a lateral probe of the barrier view, one
 * index search of the publisher's key per row of that relation: PostgreSQL keeps the security_barrier view a subquery
 * and pushes no join qual into it, so the key reaches the publisher's index only as the fence's own qual.
 */
export const aJoinBoundImportKeyIsProbedPerRow = property.exhaust(
	finite((source) =>
		source.draw(element(["Aqd's learner's Answer rows probing Pqd's itemObjectives"]))
	),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						const drop = Effect.all([
							dropRoles(clone.member, clone.name, "Aqd"),
							dropRoles(clone.member, clone.name, "Pqd")
						])
						yield* drop
						yield* Effect.gen(function* () {
							const fs = yield* FileSystem.FileSystem
							const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-import-probe-" })
							yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
							yield* fs.writeFileString(`${dir}/grizzle.config.ts`, config)
							yield* fs.writeFileString(`${dir}/publisher.schema.ts`, publisher)
							yield* fs.writeFileString(
								`${dir}/consumer.schema.ts`,
								consumer(byJoin, "[g.policy(Answer, g.allTuples)]")
							)
							yield* fs.writeFileString(`${dir}/grants.schema.ts`, grants)
							const run = (argv: ReadonlyArray<string>) =>
								grizzle(checkoutRoot, dir, argv, clone.member, clone.name, asSuperuser)
							const lines = (r: { readonly lines: ReadonlyArray<string> }) =>
								Arr.join(r.lines, "; ")
							const generated = yield* run(["generate", "grizzle.config.ts"])
							assert.equal(
								generated.status,
								0,
								`a join-bound import key generates: ${lines(generated)}`
							)
							const statement = clientStatement(
								yield* fs.readFileString(`${dir}/consumer.schema.g.js`)
							)
							const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
							assert.equal(drafted.status, 0, `migrate new: ${lines(drafted)}`)
							const migrated = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
							assert.equal(migrated.status, 0, `migrate: ${lines(migrated)}`)
							const q = (sql: string) => rows(clone.member, clone.name, sql)
							yield* q(
								`INSERT INTO "Pqd"."ItemObjective" (item, objective) SELECT i, i * 10 + o FROM generate_series(1, ${String(publishedItems)}) AS i, generate_series(1, 2) AS o`
							)
							yield* q(`INSERT INTO "Aqd"."Answer" (learner, item) VALUES (3, 3), (3, 4), (5, 3)`)
							const [answered, plan] = yield* Effect.acquireUseRelease(
								Effect.promise(() => {
									const client = new Pg.Client({
										host: clone.member.socket,
										port: clone.member.port,
										user: bootstrapSuperuser(),
										database: clone.name
									})
									return client.connect().then(() => client)
								}),
								(client) =>
									Effect.gen(function* () {
										yield* Effect.promise(() => client.query(`SET ROLE "r__Aqd__analyst"`))
										const r = yield* Effect.promise(() =>
											client.query({ text: statement, values: [3], rowMode: "array" })
										)
										const e = yield* Effect.promise(() =>
											client.query({
												text: `EXPLAIN (ANALYZE, FORMAT JSON) ${statement}`,
												values: [3],
												rowMode: "array"
											})
										)
										const explained: unknown = e.rows[0]
										return [
											Arr.map(r.rows, (row: ReadonlyArray<unknown>) =>
												Arr.join(Arr.map(row, String), "|")
											),
											explained
										] as const
									}),
								(client) => Effect.promise(() => client.end())
							)
							assert.deepEqual(
								answered,
								["3|31", "3|32", "4|41", "4|42"],
								`the analyst reads the objectives of learner 3's answered items: ${statement}`
							)
							const root = nodesOf(firstOf(firstOf(plan)))[0]?.["Plan"]
							const onPublisher = Arr.filter(
								nodesOf(root),
								(n) => n["Relation Name"] === "ItemObjective"
							)
							assert.deepEqual(
								Arr.map(onPublisher, (n) => [
									indexDriven.has(String(n["Node Type"])),
									n["Actual Loops"],
									Arr.reduce(
										nodesOf(n),
										0,
										(sum, m) =>
											sum + (typeof m["Index Searches"] === "number" ? m["Index Searches"] : 0)
									)
								]),
								[[true, 2, 2]],
								`one search of the publisher's key per answered item, never a read of its ${String(publishedItems * 2)} rows: ${JSON.stringify(plan)}`
							)
						}).pipe(Effect.ensuring(drop))
					})
				),
		oracle: {
			kind: "specification",
			name: "Plan.Enumerate's PerRow fence (PostgreSQL 19 allpaths.c set_subquery_pathlist) and EXPLAIN (ANALYZE, FORMAT JSON)"
		},
		box: "a derived relation over a sameBundle import whose key the learner's Answer rows bind, its reading statement explained as the principal",
		kept: [],
		kills: [
			{
				file: "compiler/src/Grizzle/Plan/Enumerate.idr",
				original: "partitionFences {r} firstName r0 laid = case probedImports r0 of\n",
				replacement: "partitionFences {r} firstName r0 laid = case the (List (Fin n)) [] of\n",
				why: "The import is joined as a plain subquery: PostgreSQL reads the publisher's relation whole and joins it after."
			}
		]
	}
)

/** The advice string paired with the first generated statement that reads Aqd's imports schema. */
const clientAdvice = (js: string): string => {
	const before = Option.map(Str.indexOf("__grizzle__Aqd__imports")(js), (at) => Str.slice(at)(js))
	const marker = Option.flatMap(before, (tail) =>
		Option.map(Str.indexOf('advice: "')(tail), (at) => Str.slice(at + 'advice: "'.length)(tail))
	)
	if (Option.isNone(marker)) {
		return assert.fail("no generated advice string after Aqd's imports statement")
	}
	const rest = marker.value
	const chars: Array<string> = []
	for (let i = 0; i < rest.length && rest[i] !== '"'; i += 1) {
		const c = rest[i] === "\\" ? rest[(i += 1)] : rest[i]
		chars.push(c ?? "")
	}
	return Arr.join(chars, "")
}

/**
 * A query reading the same imported barrier view twice in one statement (the `qtiItemInheritedObjectives` self-join
 * shape) generates with suffixed body subplan advice (`<view>` and `<view>_1`), runs under PostgreSQL 19's
 * `pg_plan_advice` with every item matched (no failed advice), answers the self-join's exact rows, and refuses raw
 * publisher table access to the consumer's role.
 */
export const anImportedBarrierViewReadTwiceIsAdvisedAndProbedPerRow = property.exhaust(
	finite((source) =>
		source.draw(element(["Aqd's self-join over Pqd's itemObjectives with PG19 pg_plan_advice"]))
	),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						const drop = Effect.all([
							dropRoles(clone.member, clone.name, "Aqd"),
							dropRoles(clone.member, clone.name, "Pqd")
						])
						yield* drop
						yield* Effect.gen(function* () {
							const fs = yield* FileSystem.FileSystem
							const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-import-twice-" })
							yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
							yield* fs.writeFileString(`${dir}/grizzle.config.ts`, config)
							yield* fs.writeFileString(`${dir}/publisher.schema.ts`, publisher)
							yield* fs.writeFileString(`${dir}/consumer.schema.ts`, consumer(selfJoinImport, "[]"))
							yield* fs.writeFileString(`${dir}/grants.schema.ts`, grants)
							const run = (argv: ReadonlyArray<string>) =>
								grizzle(checkoutRoot, dir, argv, clone.member, clone.name, asSuperuser)
							const lines = (r: { readonly lines: ReadonlyArray<string> }) =>
								Arr.join(r.lines, "; ")
							const generated = yield* run(["generate", "grizzle.config.ts"])
							assert.equal(
								generated.status,
								0,
								`a self-joined import generates: ${lines(generated)}`
							)
							const js = yield* fs.readFileString(`${dir}/consumer.schema.g.js`)
							const statement = clientStatement(js)
							const advice = clientAdvice(js)
							assert.ok(
								Str.includes("_1")(advice),
								`second occurrence advice names the suffixed barrier subplan (<view>_1): ${advice}`
							)
							const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
							assert.equal(drafted.status, 0, `migrate new: ${lines(drafted)}`)
							const migrated = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
							assert.equal(migrated.status, 0, `migrate: ${lines(migrated)}`)
							yield* rows(
								clone.member,
								clone.name,
								`INSERT INTO "Pqd"."ItemObjective" (item, objective) VALUES (7, 71), (7, 72), (8, 81)`
							)
							const [answered, explainLines, rawDenied] = yield* Effect.acquireUseRelease(
								Effect.promise(() => {
									const client = new Pg.Client({
										host: clone.member.socket,
										port: clone.member.port,
										user: bootstrapSuperuser(),
										database: clone.name
									})
									return client.connect().then(() => client)
								}),
								(client) =>
									Effect.promise(() =>
										client
											.query("LOAD 'pg_plan_advice'")
											.then(() => client.query("BEGIN"))
											.then(() =>
												client.query("SELECT set_config('pg_plan_advice.advice', $1, true)", [
													advice
												])
											)
											.then(() => client.query('SET LOCAL ROLE "r__Aqd__analyst"'))
											.then(() =>
												client.query({ text: statement, values: [7, 71], rowMode: "array" })
											)
											.then((r) =>
												client
													.query({
														text: `EXPLAIN (ANALYZE, PLAN_ADVICE) ${statement}`,
														values: [7, 71],
														rowMode: "array"
													})
													.then((e) =>
														client
															.query('SELECT * FROM "Pqd"."ItemObjective"')
															.then(
																() => "allowed",
																(err: unknown) =>
																	typeof err === "object" && err !== null && "code" in err
																		? String(err.code)
																		: "other"
															)
															.then((denied) =>
																client
																	.query("ROLLBACK")
																	.then(
																		() =>
																			[
																				Arr.map(r.rows, (row: ReadonlyArray<unknown>) =>
																					Arr.join(Arr.map(row, String), "|")
																				),
																				Arr.map(e.rows, (row: ReadonlyArray<unknown>) =>
																					String(row[0])
																				),
																				denied
																			] as const
																	)
															)
													)
											)
									),
								(client) => Effect.promise(() => client.end())
							)
							assert.deepEqual(answered, ["7|71", "7|72"], `exact self-join rows: ${statement}`)
							assert.equal(
								rawDenied,
								"42501",
								"consumer role is denied direct SELECT on publisher table"
							)
							const joinedExplain = Arr.join(explainLines, "\n")
							assert.ok(
								Str.includes("/* matched */")(joinedExplain),
								`PG19 matched supplied advice:\n${joinedExplain}`
							)
							assert.ok(
								!Str.includes("failed")(joinedExplain),
								`PG19 reported no failed advice item:\n${joinedExplain}`
							)
						}).pipe(Effect.ensuring(drop))
					})
				),
		oracle: {
			kind: "specification",
			name: "Plan.Project's SubplanNth numbering (<view> and <view>_1) verified live under PostgreSQL 19 pg_plan_advice"
		},
		box: "a query reading the same imported barrier view twice, generated, migrated, and run under pg_plan_advice on PostgreSQL 19",
		kept: [],
		kills: []
	}
)
