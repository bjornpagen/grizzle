/**
 * A read of a stored relation explains: the served file names every index PostgreSQL holds on each table it names, the
 * stored relation's own among them, and the read's EXPLAIN and EXPLAIN ANALYZE each decode into a plan that reads the
 * relation's own table, named by the relation, the analyzed plan's root returning the rows the read answers. The stored
 * relation is a derived relation's, Kept's, or the canonical relation of a query a program imports and no declared name
 * names (analysis/derived/canonical.ts), whose table the served file named only for a relation of the login's
 * footprint, so the decoder refused it (analysis/derived/canonical.ts readableOver). An index of a stored relation's table the
 * served file did not name refused each explain at its decode, as "statement 0 answered rows grizzle cannot read": the
 * snapshot gathered no index of a stored table's object, which adds its primary key itself (deploy/snapshot/build.ts
 * snapshotTablesOf). An explain by a served file naming no table is refused, and its refusal names the table it could
 * not read, the decoder's reason (adapter/served/explain.ts decodedPlans), where it said only that statement 0 answered
 * rows grizzle cannot read.
 *
 * Box: a read of Kept, and one of an imported query, each stored in a table of its own, at a document of no, one or two
 * places.
 *
 * Oracle: PostgreSQL's catalog, the indexes it holds on each table the served file names, and the places the case
 * loads at the document the read binds, which the analyzed root returns.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Record as Rec, Result, String as Str } from "effect"
import { memberExplains } from "#adapter/db/handles.ts"
import type { Plan } from "#adapter/types/db.ts"
import {
	catalogIndexes,
	factsOf,
	input,
	keptTemplate,
	places,
	programsOf,
	readers,
	worldOf
} from "#test/pg/served/explain-stored.fixtures.ts"
import { loadMigrated } from "#test/support/install-migrate.ts"
import { member, withServedDb } from "#test/support/served-db.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A plan node as far as what it reads: what it reads and its children. */
interface Reads {
	readonly on: Plan["on"]
	readonly children: ReadonlyArray<Reads>
}

/** The relations a plan's nodes read, its own and its children's. */
const readsOf = (plan: Reads): ReadonlyArray<string> => [
	...(plan.on.kind === "relation" || plan.on.kind === "index" ? [plan.on.relation] : []),
	...Arr.flatMap(plan.children, readsOf)
]

/**
 * A read of a stored relation's EXPLAIN and EXPLAIN ANALYZE decode into plans over its table, a derived relation's and
 * an imported query's alike, and an explain by a served file naming no table is refused naming the table it read.
 */
export const aReadOfAStoredRelationExplainsOverItsTableAndAnUnnamedTableIsRefusedByName =
	property.exhaust(
		finite((source) => source.draw(places)),
		{
			needs: Substrate.oneOf({ kept: keptTemplate }, Substrate.fresh),
			situations: [],
			check: (templates) => (n) =>
				Effect.scoped(
					Effect.gen(function* () {
						const taken = yield* templates.kept
						yield* Effect.provideService(
							Effect.gen(function* () {
								const substrate = yield* Substrate
								const installed = taken.value.installed
								yield* loadMigrated(installed, factsOf(n))
								const world = worldOf(installed.declared)
								yield* withServedDb(
									installed,
									world.server.roles.app,
									{},
									({ ctx: db, loadWithTables }) =>
										Effect.gen(function* () {
											const loaded = yield* loadWithTables(programsOf(installed.declared))
											const named = Arr.flatMap(Rec.toEntries(loaded.tables), ([schema, tables]) =>
												Arr.map(Rec.toEntries(tables), ([table, served]) => ({
													schema,
													table,
													served
												}))
											)
											for (const { schema, table, served } of named) {
												const held = yield* catalogIndexes(substrate.admin, schema, table)
												assert.deepEqual(
													served.indexes,
													held,
													`the served file names every index PostgreSQL holds on ${served.relation}'s table`
												)
											}
											for (const { program, stored, what } of readers) {
												assert.ok(
													Arr.some(named, (t) => stored(t.served.relation)),
													`the served file names ${what}'s table`
												)
												const explains = memberExplains(
													db,
													loaded.tables,
													member(loaded.members, program)
												)
												if (explains.kind !== "read") {
													return assert.fail("a read explains as a read")
												}
												const planned = yield* Effect.result(explains.explain(input))
												if (Result.isFailure(planned)) {
													return assert.fail(
														`${program}'s EXPLAIN decodes: ${Formatter.format(planned.failure)}`
													)
												}
												const ran = yield* Effect.result(explains.explainAnalyze(input))
												if (Result.isFailure(ran)) {
													return assert.fail(
														`${program}'s EXPLAIN ANALYZE decodes: ${Formatter.format(ran.failure)}`
													)
												}
												for (const s of planned.success) {
													assert.ok(
														Arr.some(readsOf(s.plan), stored),
														`${program}'s plan reads ${what}'s table: ${Formatter.format(s.plan)}`
													)
												}
												for (const s of ran.success) {
													assert.ok(
														Arr.some(readsOf(s.plan), stored),
														`${program}'s analyzed plan reads ${what}'s table: ${Formatter.format(s.plan)}`
													)
													assert.equal(
														s.plan.actual.rows,
														n,
														`${program}'s analyzed root returned the places the document holds`
													)
												}
												const unnamed = memberExplains(db, {}, member(loaded.members, program))
												if (unnamed.kind !== "read") {
													return assert.fail("a read explains as a read")
												}
												const refused = yield* Effect.result(unnamed.explain(input))
												if (Result.isSuccess(refused)) {
													return assert.fail(`${program}'s EXPLAIN over no table decodes`)
												}
												assert.ok(
													Str.includes("which the served file does not name")(
														refused.failure.message
													),
													`${program}'s EXPLAIN over no table names the table it cannot read: ${refused.failure.message}`
												)
											}
										})
								)
							}),
							Substrate,
							taken.substrate
						)
					})
				),
			oracle: {
				kind: "postgresql",
				name: "PostgreSQL's catalog, the indexes it holds on each table the served file names, and the places the case loads"
			},
			box: "a read of a stored derived relation and one of an imported query's canonical relation, at a document of no, one or two places",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/deploy/snapshot/build.ts",
					original:
						'\t\t\tcase "storedTable":\n\t\t\t\tindex(v.create.name, v.primaryKey.name, constraintKeys(v.primaryKey), o.reasons)\n\t\t\t\tbreak\n',
					replacement: '\t\t\tcase "storedTable":\n\t\t\t\tbreak\n',
					why: "A stored table's object adds its primary key itself, and the snapshot gathers no index of it, so the served file names none on Kept's table and each explain of a plan scanning that key refuses at its decode."
				},
				{
					file: "packages/grizzle/src/adapter/served/project.ts",
					original: "readableOver(first.artifacts.checked.canonical, compiled.footprint)",
					replacement: "compiled.footprint",
					why: "The served file names the tables of the login's footprint alone, its declared relations, so the canonical relation the imported query is stored as has no table in it and small's explain refuses at its decode."
				},
				{
					file: "packages/grizzle/src/adapter/served/explain.ts",
					original:
						'reason: new UnreadableAnswer({ index, what: plan.failure, fate: "rolledBack" })',
					replacement:
						'reason: new UnreadableAnswer({ index, what: "a plan", fate: "rolledBack" })',
					why: "An explain's refused decode drops the decoder's reason, so its refusal says only that statement 0 answered rows grizzle cannot read, never the table the served file does not name."
				}
			]
		}
	)
