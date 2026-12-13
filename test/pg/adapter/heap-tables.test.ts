/**
 * Every table an installation creates is a heap table, whatever default the database states: each CREATE TABLE grizzle
 * prints states `USING heap` (sql/print.ts heapAccess), the access method a stored relation's deleter's WHERE CURRENT
 * OF assumes (physical/ddl/tid-delete.ts).
 *
 * The case: a second table access method, heap2, made of heap's own handler (stock PostgreSQL 19 has heap alone), the
 * database's default set to it, then load/derive's box installed (its relations, its stored relations, the judge's
 * marker and secret tables); every table of the installation's schemas read from pg_class.
 *
 * Oracle: PostgreSQL's own catalog, each table's pg_class.relam against pg_am's heap.
 */
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { quoteIdent } from "#compiler/core/text.ts"
import { deriveCompile, deriveSchema } from "#test/pg/load/derive.fixtures.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { installedSchemas, installMigrated } from "#test/support/install-migrate.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

const situations = ["an installation under another default access method"] as const

/** Every table an installation creates is heap, whatever the database's default access method. */
export const everyTableAnInstallationCreatesIsHeapWhateverTheDefaultAccessMethod = property.exhaust(
	finite((source) => source.draw(element(situations))),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations,
		check:
			({ substrate }, c: Case<(typeof situations)[number]>) =>
			(situation) =>
				Effect.gen(function* () {
					c.note(situation)
					const s = yield* Substrate
					yield* s.admin.query(
						"CREATE ACCESS METHOD heap2 TYPE TABLE HANDLER heap_tableam_handler",
						[]
					)
					yield* s.admin.query(
						`ALTER DATABASE ${quoteIdent(s.database)} SET default_table_access_method = 'heap2'`,
						[]
					)
					const installed = yield* installMigrated(deriveSchema, {
						label: "heap_tables",
						extensions: [],
						ambient: ordinarySession,
						compile: deriveCompile
					})
					const schemas = Arr.map(installedSchemas(installed.installation), (n) => `'${n}'`)
					const rows = yield* s.admin.queryValues(
						`SELECT c.relname, a.amname FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace JOIN pg_catalog.pg_am AS a ON a.oid = c.relam WHERE c.relkind = 'r' AND n.nspname IN (${Arr.join(schemas, ", ")})`,
						[]
					)
					assert.ok(rows.length > 0, "the installation creates tables")
					const other = Arr.filter(rows, ([, am]) => am !== "heap")
					assert.deepEqual(
						other,
						[],
						"every table the installation creates is heap under a default of heap2"
					)
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: { kind: "specification", name: "PostgreSQL 19's pg_class.relam against pg_am's heap" },
		box: "load/derive's box installed in a database whose default access method is heap2, heap's own handler",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/print.ts",
				original: 'const heapAccess = "USING heap"\n',
				replacement: 'const heapAccess = ""\n',
				why: "A CREATE TABLE that states no access method: every table the installation creates takes heap2, the database's default, and the deleter's WHERE CURRENT OF no longer stands on a heap."
			}
		]
	}
)
