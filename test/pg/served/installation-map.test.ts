/**
 * installationMapOf(schema) is the installation as PostgreSQL holds it: every table and every function the database
 * holds in the installation's schemas, and no other, each with what it is, the relations' tables `table` of their
 * relation, the deployment's bookkeeping tables and the rule judge's functions by their own kinds; every native
 * constraint it gives a table is one PostgreSQL holds on that table, a constraint, a trigger or a unique index, and every
 * judged one, a rule the judge decides at COMMIT, none, each with the laws it discharges; and every table a measure of a call touches is one it names. So a test or a budget names what a
 * plan or a measure touched by the installation's own map, never by an object's COMMENT or a pattern of its name.
 *
 * Box: measure.fixtures.ts's schema, Graded contained in a mutable Attempt, installed with a login of one ChangeSet, so
 * no live source; a measure of grading one to three attempts.
 *
 * Oracle: PostgreSQL's catalog (pg_class, pg_proc, pg_constraint, pg_index, pg_trigger) of the installed database, and its
 * cumulative statistics through the measure.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Result } from "effect"
import { memberExplains } from "#adapter/db/handles.ts"
import { installationMapOf } from "#compiler/program/install.ts"
import {
	mappedSchemaOf,
	mappedWorldOf,
	mapTemplate
} from "#test/pg/served/installation-map.fixtures.ts"
import { factsOf, graded, gradeOf, programsOf } from "#test/pg/served/measure.fixtures.ts"
import { loadMigrated } from "#test/support/install-migrate.ts"
import { member, withServedDb } from "#test/support/served-db.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** An object's key in the map and the catalog alike: its schema and its name. */
const keyOf = (schema: unknown, name: unknown): string => `${String(schema)}.${String(name)}`

/** The installation's map holds exactly the catalog's tables and functions, its constraints the catalog's. */
export const anInstallationsMapIsTheInstallationPostgreSQLHolds = property.exhaust(
	finite((source) => source.draw(graded)),
	{
		needs: Substrate.oneOf({ mapped: mapTemplate }, Substrate.fresh),
		situations: [],
		check: (templates) => (count) =>
			Effect.scoped(
				Effect.gen(function* () {
					const taken = yield* templates.mapped
					yield* Effect.provideService(
						Effect.gen(function* () {
							const installed = taken.value.installed
							const map = installationMapOf(mappedSchemaOf(installed.declared))
							const substrate = yield* Substrate
							const schemas = Arr.dedupe([
								...Arr.map(map.tables, (t) => t.schema),
								...Arr.map(map.functions, (f) => f.schema)
							])
							const tables = yield* substrate.admin.queryValues(
								"SELECT n.nspname::text, c.relname::text FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE c.relkind IN ('r', 'p') AND n.nspname::text = ANY ($1::text[]) ORDER BY 1, 2",
								[schemas]
							)
							assert.deepEqual(
								Arr.map(map.tables, (t) => keyOf(t.schema, t.table)),
								Arr.map(tables, ([schema, table]) => keyOf(schema, table)),
								"the map's tables are the database's, in its order"
							)
							const functions = yield* substrate.admin.queryValues(
								"SELECT n.nspname::text, p.proname::text FROM pg_catalog.pg_proc AS p JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace WHERE n.nspname::text = ANY ($1::text[]) ORDER BY 1, 2",
								[schemas]
							)
							assert.deepEqual(
								Arr.map(map.functions, (f) => keyOf(f.schema, f.function)),
								Arr.map(functions, ([schema, fn]) => keyOf(schema, fn)),
								"the map's functions are the database's, in its order"
							)
							for (const table of map.tables) {
								const held = yield* substrate.admin.queryValues(
									"SELECT conname::text FROM pg_catalog.pg_constraint WHERE conrelid = format('%I.%I', $1::text, $2::text)::regclass UNION SELECT c.relname::text FROM pg_catalog.pg_index AS i JOIN pg_catalog.pg_class AS c ON c.oid = i.indexrelid WHERE i.indrelid = format('%I.%I', $1::text, $2::text)::regclass UNION SELECT tgname::text FROM pg_catalog.pg_trigger WHERE tgrelid = format('%I.%I', $1::text, $2::text)::regclass",
									[table.schema, table.table]
								)
								const names = new Set(Arr.map(held, ([name]) => String(name)))
								for (const constraint of table.constraints) {
									assert.ok(
										names.has(constraint.constraint) === (constraint.kind === "native") &&
											constraint.laws.length > 0,
										`${table.table}'s ${constraint.kind} constraint ${constraint.constraint} discharges a law, and PostgreSQL holds it on the table exactly where it is native`
									)
								}
							}
							const kindOf = (table: string) =>
								Arr.findFirst(map.tables, (t) => t.table === table).pipe((found) =>
									found._tag === "Some" ? found.value.kind : "absent"
								)
							assert.deepEqual(
								[kindOf("attempt"), kindOf("graded"), kindOf("__ledger")],
								["table", "table", "ledger"],
								"the relations' tables are tables, the ledger is the ledger"
							)
							assert.ok(
								Arr.some(
									map.functions,
									(f) => f.kind === "ruleJudge" && f.advice.kind === "advised"
								),
								"the rule judge's function is named as it, with its advice"
							)
							yield* loadMigrated(installed, factsOf())
							yield* withServedDb(
								installed,
								mappedWorldOf(installed.declared).server.roles.app,
								{},
								({ ctx: db, loadWithTables }) =>
									Effect.gen(function* () {
										const loaded = yield* loadWithTables({
											grade: programsOf(installed.declared).grade
										})
										const measured = yield* Effect.result(
											memberExplains(db, loaded.tables, member(loaded.members, "grade")).measure(
												gradeOf(count)
											)
										)
										if (Result.isFailure(measured)) {
											return assert.fail(
												`the measure of grading: ${Formatter.format(measured.failure)}`
											)
										}
										const mapped = new Set(Arr.map(map.tables, (t) => keyOf(t.schema, t.table)))
										assert.deepEqual(
											Arr.filter(
												measured.success.tables,
												(t) => !mapped.has(keyOf(t.schema, t.table))
											),
											[],
											"every table the measure touched is one the map names"
										)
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
			name: "PostgreSQL's catalog of the installed database, and its cumulative statistics through the measure"
		},
		box: "measure.fixtures.ts's schema with a login of one ChangeSet, no live source; one to three attempts graded",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/install.ts",
				original: "\tfor (const bookkeeping of bookkeepingTables) {\n",
				replacement: "\tfor (const bookkeeping of bookkeepingTables.slice(1)) {\n",
				why: "The map leaves the migrations ledger out, a table the database holds in the installation's schema."
			},
			{
				file: "packages/engine/src/program/install.ts",
				original: '\t\t\t\t\tkind: entry.kind === "constraint" ? "native" : "judged",\n',
				replacement: '\t\t\t\t\tkind: "native",\n',
				why: "The map gives a rule's name on a table it reads as a native constraint, which no object of PostgreSQL's holds: the judge decides it at COMMIT."
			}
		]
	}
)
