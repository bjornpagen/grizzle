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
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Result } from "effect"
import { memberExplains } from "#adapter/db/handles.ts"
import { installationMapOf } from "#compiler/program/install.ts"
import { conversionOf } from "#compiler/public/schema.ts"
import {
	coincidingGen,
	coincidingSchema,
	mappedSchemaOf,
	mappedWorldOf,
	mapTemplate
} from "#test/pg/served/installation-map.fixtures.ts"
import { factsOf, graded, gradeOf, programsOf } from "#test/pg/served/measure.fixtures.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { bounded } from "#test/support/deadline.ts"
import { installGenerated, loadMigrated } from "#test/support/install-migrate.ts"
import { member, withServedDb } from "#test/support/served-db.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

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
							const map = installationMapOf(mappedSchemaOf(installed.key), installed.key)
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
								[kindOf("attempt"), kindOf("graded"), kindOf("ledger")],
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
								mappedWorldOf(installed.key).server.roles.app,
								{},
								({ ctx: db, loadWithTables }) =>
									Effect.gen(function* () {
										const loaded = yield* loadWithTables({
											grade: programsOf(installed.key).grade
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
			).pipe(bounded),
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
				original: '\t\t\t\t\tkind: entry.kind === "trigger" ? "judged" : "native",\n',
				replacement: '\t\t\t\t\tkind: "native",\n',
				why: "The map gives a rule's name on a table it reads as a native constraint, which no object of PostgreSQL's holds: the judge decides it at COMMIT."
			}
		]
	}
)

type Coinciding = "a field named as a relation" | "a check named as a relation"

/**
 * Each table and function of the map is the one PostgreSQL holds, and is what it is whatever else shares its
 * identifier: a relation's table is `table`, spelled `relation <Name>`, though a field of some relation or a check
 * holds its identifier; and every object PostgreSQL holds a COMMENT on, a hashed one, is spelled as the COMMENT
 * spells it.
 */
export const aRelationsTableIsMappedAsItWhateverElseSharesItsIdentifier = property.explore(
	coincidingGen,
	{
		needs: { substrate2: Substrate.fresh(baseSubstrate) },
		situations: [
			"a field named as a relation",
			"a check named as a relation"
		] satisfies ReadonlyArray<Reached<Coinciding>>,
		check:
			({ substrate2 }, k: Case<Coinciding>) =>
			(drawn) =>
				Effect.gen(function* () {
					const relations = new Set(Arr.map(drawn, (d) => conversionOf(d.name)))
					for (const d of drawn) {
						if (Arr.some(d.fields, (f) => relations.has(f))) {
							k.note("a field named as a relation")
						}
						if (Arr.some(d.checks, (c) => relations.has(conversionOf(c)))) {
							k.note("a check named as a relation")
						}
					}
					const { installed } = yield* installGenerated(
						(name) => ({ schema: coincidingSchema(drawn, name), logins: [] }),
						{ label: "installation_map_coinciding", ambient: ordinarySession }
					)
					const map = installationMapOf(coincidingSchema(drawn, installed.key), installed.key)
					const substrate = yield* Substrate
					const schemas = Arr.dedupe([
						...Arr.map(map.tables, (t) => t.schema),
						...Arr.map(map.functions, (f) => f.schema)
					])
					const tables = yield* substrate.admin.queryValues(
						"SELECT n.nspname::text, c.relname::text, coalesce(obj_description(c.oid, 'pg_class'), '') FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE c.relkind IN ('r', 'p') AND n.nspname::text = ANY ($1::text[]) ORDER BY 1, 2",
						[schemas]
					)
					assert.deepEqual(
						Arr.map(map.tables, (t) => keyOf(t.schema, t.table)),
						Arr.map(tables, ([schema, table]) => keyOf(schema, table)),
						"the map's tables are the database's, in its order"
					)
					const functions = yield* substrate.admin.queryValues(
						"SELECT n.nspname::text, p.proname::text, coalesce(obj_description(p.oid, 'pg_proc'), '') FROM pg_catalog.pg_proc AS p JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace WHERE n.nspname::text = ANY ($1::text[]) ORDER BY 1, 2",
						[schemas]
					)
					assert.deepEqual(
						Arr.map(map.functions, (f) => keyOf(f.schema, f.function)),
						Arr.map(functions, ([schema, fn]) => keyOf(schema, fn)),
						"the map's functions are the database's, in its order"
					)
					const commented = new Map(
						Arr.map([...tables, ...functions], ([schema, name, comment]) => [
							keyOf(schema, name),
							String(comment)
						])
					)
					for (const object of [
						...Arr.map(map.tables, (t) => ({ ...t, name: t.table })),
						...Arr.map(map.functions, (f) => ({ ...f, name: f.function }))
					]) {
						const comment = commented.get(keyOf(object.schema, object.name)) ?? ""
						assert.ok(
							comment === "" || comment === object.display,
							`${object.schema}.${object.name} is spelled as its COMMENT spells it: ${object.display}, ${comment}`
						)
					}
					for (const d of drawn) {
						const at = Arr.findFirst(
							map.tables,
							(t) => t.schema === installed.schema && t.table === conversionOf(d.name)
						)
						assert.deepEqual(
							at._tag === "Some" ? [at.value.kind, at.value.display] : [],
							["table", `relation ${d.name}`],
							`relation ${d.name}'s table is mapped as its table`
						)
					}
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate2, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL's catalog of the installed database (pg_class, pg_proc and their COMMENTs) and each declared relation's name"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/install.ts",
				original: "\t\t\ttable(ident.schema.identifier, ident.name)\n",
				replacement:
					"\t\t\ttable(ident.schema.identifier, installation.identities.findLast((i) => i.identifier === ident.name.identifier) ?? ident.name)\n",
				why: "The map takes a table's identity from the last identity of its identifier, whatever its kind, so a relation's table a field or a check shares an identifier with is mapped as the column or the check (95f9bdfb)."
			},
			{
				file: "packages/engine/src/program/install.ts",
				original: "\t\tdisplay: name.display\n",
				replacement: "\t\tdisplay: name.stem\n",
				why: "The map spells each object by its stem, never as its identity spells it out."
			}
		]
	}
)
