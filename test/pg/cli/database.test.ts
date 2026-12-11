/**
 * On PostgreSQL 19: @bjornpagen/grizzle/deploy's database Effects (cli/migrate.ts ensureDatabase, copyDatabase,
 * dropDatabase; adapter/migrate/database.ts) make, copy and drop a deployment's database from the cluster's maintenance
 * database, and a drop takes its installations' roles exactly when no other database still depends on them.
 *
 * A case generates a shop installation and makes its database (ensureDatabase: made, then stood), migrates it, copies
 * it (copyDatabase; the copy's drift matches), each preloading pg_plan_advice by a setting of its own, drops the
 * template or the copy first, which drops no role, then the other, while a live source's leader streams from a slot
 * made in it, which drops exactly the installation's roles and the slot; then a database dropped beneath its
 * installation by a superuser, whose roles a migrate into it made again adopts; then a database under libc's C locale
 * is refused (DatabaseUnfit); then an identity with no pg_signal_backend makes a database and drops it while an
 * autovacuum worker stands in it.
 *
 * Oracle: PostgreSQL's catalog, pg_database and pg_roles as the cluster's superuser reads them, and the drift check.
 *
 * Box, exhausted: which database is dropped first. Features: each order.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type DatabaseFeature,
	databaseCases,
	databaseLifecycle
} from "#test/pg/cli/database.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A deployment's database is made, copied and dropped, a drop taking the roles no other database holds. */
export const aDeploymentsDatabaseIsMadeCopiedAndDroppedItsRolesWithTheLastDatabaseThatHoldsThem =
	property.exhaust(finite(databaseCases), {
		box: "the template or its copy dropped first",
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: ["the template dropped first", "the copy dropped first"] satisfies ReadonlyArray<
			Reached<DatabaseFeature>
		>,
		check:
			({ substrate }, c: Case<DatabaseFeature>) =>
			(value) =>
				databaseLifecycle(value).pipe(
					Effect.map((reached) => c.note(reached)),
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "pg_database and pg_roles as the superuser reads them, and the drift check"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/migrate/database.ts",
				original: '[C.text("client backend"), C.text("walsender")]',
				replacement: '[C.text("client backend")]',
				why: "dropDatabase leaves a leader's WAL sender streaming: the slot it reads is active, and its drop is refused (55006)."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/apply.ts",
				original: '\tconst fresh = Arr.filter(planned, (p) => p.ledger === "absent")\n',
				replacement: "\tconst fresh = Arr.filter(planned, () => false)\n",
				why: "Migrate adopts no orphaned role: the first file of the installation the database holds no ledger of creates a role that stands, which PostgreSQL refuses (42710)."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/orphans.ts",
				original: "\t\t\t\t\tC.notExists(\n",
				replacement: "\t\t\t\t\tC.exists(\n",
				why: "The first drop drops the roles the other database still depends on, which PostgreSQL refuses (2BP01)."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/database.ts",
				original: "\tif (!fits(stood.value)) {\n",
				replacement: "\tif (false) {\n",
				why: "ensureDatabase takes a database under libc's C locale, whose text orders and compares as no installation assumes."
			},
			{
				file: "packages/engine/src/sql/print.ts",
				original: '\t\tcase "dropDatabase":\n\t\t\treturn out.line(',
				replacement:
					'\t\tcase "dropDatabase":\n\t\t\treturn out.line("DROP DATABASE " + quoteIdent(statement.name) + " WITH (FORCE)")\n\t\t\tout.line(',
				why: "A drop WITH (FORCE) by an identity with no pg_signal_backend is refused whole while an autovacuum worker stands in the database (42501)."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/database.ts",
				original: "\t\t)\n\t\tyield* advicePreloaded(session, database, input.planAdvice)\n",
				replacement: "\t\t)\n",
				why: "A made database's sessions load no pg_plan_advice where the server preloads none, which migrate refuses (AdviceUnloaded)."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/database.ts",
				original:
					"\t\t\t[]\n\t\t)\n\t)\n\tyield* advicePreloaded(session, database, input.planAdvice)\n",
				replacement: "\t\t\t[]\n\t\t)\n\t)\n",
				why: "A copy's sessions load no pg_plan_advice where the server preloads none: CREATE DATABASE copies no per-database setting."
			},
			{
				file: "packages/engine/src/sql/catalog.ts",
				original: '\t\t\texecuteVariable("granting")\n',
				replacement: '\t\t\tformatted("SELECT 1", [])\n',
				why: "A copy keeps PostgreSQL's default grants on the database: PUBLIC holds CONNECT and TEMPORARY and no login its own CONNECT, which its drift reports."
			}
		]
	})
