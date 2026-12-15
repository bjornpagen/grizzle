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
import { Array as Arr, Effect, FileSystem, Option, String as Str } from "effect"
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

const consumer = `import * as g from "@bjornpagen/grizzle/schema"
import { itemObjectives } from "./publisher.schema.ts"

export const ItemObjectives = g.import("ItemObjectives", { publication: itemObjectives, definition: g.sameBundle }, (p) => [p.item, p.objective], (o) => [o.item, o.objective])
export const Answer = g.relation("Answer", { learner: g.int4, item: g.int4 }, (a) => [a.learner, a.item])
export const LearnerObjective = g.derivedRelation("LearnerObjective", (r) => {
	const { learner, item } = r.vars({ a: Answer }).a
	const { objective } = r.vars({ o: ItemObjectives }).o
	return r.atom(Answer, { learner, item }).atom(ItemObjectives, { item, objective }).project({ learner, item, objective })
})
export const Aqd = g.schema("Aqd", [ItemObjectives, Answer, LearnerObjective], [])
export const objectivesOf = g
	.query("objectivesOf", Aqd)
	.params({ learner: g.int4, item: g.int4 })
	.rule((r, p) => {
		const { objective } = r.vars({ x: LearnerObjective }).x
		return r.atom(LearnerObjective, { learner: p.learner, item: p.item, objective }).project({ objective })
	})
export const analyst = g.principal("analyst", Aqd, [], [objectivesOf], [], [], [], [g.policy(Answer, g.allTuples)], [], [])
export const analyst_app = g.loginRole("analyst_app", Aqd, [analyst], 4, 10_000)
`

const grants = `import * as g from "@bjornpagen/grizzle/schema"
import { analyst } from "./consumer.schema.ts"
import { itemObjectives } from "./publisher.schema.ts"

export const itemObjectivesGrant = g.grant(itemObjectives, [analyst])
`

/** The statement the generated client module (`*.g.js`) sends that reads Aqd's imports schema, as its text. */
const clientStatement = (js: string): string => {
	const before = Option.map(Str.indexOf("__grizzle__Aqd__imports")(js), (at) => Str.slice(0, at)(js))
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
							yield* fs.writeFileString(`${dir}/consumer.schema.ts`, consumer)
							yield* fs.writeFileString(`${dir}/grants.schema.ts`, grants)
							const run = (argv: ReadonlyArray<string>) =>
								grizzle(checkoutRoot, dir, argv, clone.member, clone.name, asSuperuser)
							const lines = (r: { readonly lines: ReadonlyArray<string> }) => Arr.join(r.lines, "; ")
							const generated = yield* run(["generate", "grizzle.config.ts"])
							assert.equal(generated.status, 0, `a derived relation over an import generates: ${lines(generated)}`)
							const statement = clientStatement(yield* fs.readFileString(`${dir}/consumer.schema.g.js`))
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
											.then(() => client.query({ text: statement, values: [3, 3], rowMode: "array" }))
											.then(
												(r) => Arr.map(r.rows, (row: ReadonlyArray<unknown>) => Arr.join(Arr.map(row, String), "|")),
												(e: unknown) => [e instanceof Pg.DatabaseError ? String(e.code) : "no server error"]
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
				file: "compiler/ir/src/Grizzle/Check/Program.idr",
				original: "      DerivedRule _ _ => Done (MkSomeAtom (heading (envOf s) r) (AtomRel (relRef s r)))\n",
				replacement: "      DerivedRule _ _ => notYet env ReadOfImported\n",
				why: "A derived relation's rule refuses its read of an import (GZ0090), so the bundle no longer generates."
			}
		]
	}
)
