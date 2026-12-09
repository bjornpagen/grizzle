/**
 * On PostgreSQL 19: @bjornpagen/grizzle/deploy's database Effects (cli/migrate.ts ensureDatabase, copyDatabase,
 * dropDatabase; adapter/migrate/database.ts) make, copy and drop a deployment's database from the cluster's maintenance
 * database, and a drop takes its installations' roles exactly when no other database still depends on them.
 *
 * A case generates a shop installation and makes its database (ensureDatabase: made, then stood), migrates it, copies it
 * (copyDatabase; the copy's drift matches), drops the template or the copy first, which drops no role, then the other,
 * which drops exactly the installation's roles; then a database under libc's C locale is refused (DatabaseUnfit).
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
				original: "\t\t\t\tC.notExists(\n",
				replacement: "\t\t\t\tC.exists(\n",
				why: "The first drop drops the roles the other database still depends on, which PostgreSQL refuses (2BP01)."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/database.ts",
				original: "\tif (!fits(stood.value)) {\n",
				replacement: "\tif (false) {\n",
				why: "ensureDatabase takes a database under libc's C locale, whose text orders and compares as no installation assumes."
			}
		]
	})
