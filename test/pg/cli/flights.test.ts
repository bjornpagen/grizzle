/**
 * A schema's flights through the command line on PostgreSQL 19 (physical/ddl/flights.ts, adapter/migrate/flights.ts):
 * a rolling deploy of a login that writes one relation, every write a flight function of a generation.
 *
 * Each case runs one deploy: the first version generated and migrated, which installs its first generation; a
 * program-only change, the program's statement writing its parameter tag to the field n too, generated, which drafts
 * no migration folder and names a new generation, and migrated, once or twice, the second an install that already holds it; the first generation's
 * flight called after it; a change of the relation, a key on it besides, generated and migrated, which is refused while
 * the first generation, older than the newest, is active; the first retired (`grizzle retire --keep <second>`), its
 * flight called again; then the change migrated, and drift.
 *
 * Oracle: the documented rolling deploy (migrate, roll out, drain, retire), its every fact read back from
 * PostgreSQL's catalog and the command line's exit codes:
 * - the first migrate installs each flight of its generation, owned by the writer, a definer, executable by its theory
 *   role and the writer alone;
 * - the program-only change names another generation and drafts no folder;
 * - after it migrated, the first generation's flight still runs;
 * - the change of a table the first generation writes is refused at stage `generations`, nothing run, while it is
 *   active, and migrates once it is retired;
 * - the retire drops the first generation's schema and keeps the second's, and a call of its flight then fails as a
 *   stale build's does, 3F000 or 42883;
 * - every other command exits 0, the drift check of the flights and of the catalog among them.
 *
 * Features: migrated once, migrated again over an install that holds the generation.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { roleNameForm } from "#compiler/core/identity.ts"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { type Migrations, migrationsGen, runDeploy } from "#test/pg/cli/flights.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

type FlightsFeature = "migrated once" | "migrated again over an install that holds the generation"

/** A rolling deploy installs each generation's flights, keeps a drained build's running, and retires it on its word. */
export const aRollingDeployInstallsEachGenerationKeepsTheOldRunningAndRetiresIt = property.exhaust(
	finite(migrationsGen),
	{
		needs: { caseSubstrate: Substrate.fresh(baseSubstrate) },
		box: "migrated once or twice at the program-only change",
		situations: [
			"migrated once",
			"migrated again over an install that holds the generation"
		] satisfies ReadonlyArray<Reached<FlightsFeature>>,
		check:
			({ caseSubstrate }, c: Case<FlightsFeature>) =>
			(migrations: Migrations) =>
				Effect.provideServiceEffect(
					Effect.gen(function* () {
						c.note(
							migrations === "once"
								? "migrated once"
								: "migrated again over an install that holds the generation"
						)
						const deploy = yield* runDeploy(migrations)
						const refused = Arr.filter(deploy.commands, (r) => r.ran.code !== 0)
						assert.deepEqual(
							Arr.map(refused, (r) => r.step),
							["migrate at keyed"],
							Arr.join(
								Arr.map(refused, (r) => `${r.step}: ${r.ran.stdout}${r.ran.stderr}`),
								"\n"
							)
						)
						const blocked = Arr.findFirst(refused, (r) => r.step === "migrate at keyed")
						assert.ok(
							blocked._tag === "Some" &&
								Str.includes("stage generations")(blocked.value.ran.stderr) &&
								Str.includes(deploy.first)(blocked.value.ran.stderr),
							"the table change is refused at stage generations, naming the first generation"
						)
						assert.ok(deploy.installed.length > 0, "the first generation installs a flight")
						for (const f of deploy.installed) {
							assert.equal(f.owner, deploy.writer, `${f.fn} is the writer's`)
							assert.ok(f.definer, `${f.fn} is a definer`)
							assert.equal(roleNameForm(deploy.writer), "writer", "its owner is the writer")
							const others = Arr.filter(f.executors, (r) => r !== deploy.writer)
							assert.ok(
								others.length === 1 &&
									Arr.every(others, (r) => roleNameForm(r) === "stem") &&
									f.executors.length === 2,
								`${f.fn} is executable by its theory role and the writer alone: ${Arr.join(f.executors, ", ")}`
							)
						}
						assert.notEqual(
							deploy.second,
							deploy.first,
							"the program-only change names a new generation"
						)
						assert.equal(
							deploy.foldersSecond,
							deploy.foldersFirst,
							"the program-only change drafts no folder"
						)
						assert.equal(
							deploy.rolling,
							undefined,
							"the first generation's flight runs after the second migrated"
						)
						assert.ok(
							deploy.retired === sqlstates.invalidSchemaName ||
								deploy.retired === sqlstates.undefinedFunction,
							`a call of a retired generation fails as a stale build's: ${String(deploy.retired)}`
						)
						assert.deepEqual(
							deploy.standing,
							[false, true],
							"the retire drops the first and keeps the second"
						)
					}),
					Substrate,
					Effect.map(caseSubstrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "postgresql",
			name: "the documented rolling deploy, read back from PostgreSQL's catalog and the command line's exit codes"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/migrate/flights.ts",
				original: "\tyield* installFlights(session, target.schema, target.flights, active)\n",
				replacement: "",
				why: "migrate installs no generation: the first generation's schema holds no function, and its flight call fails."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/flights.ts",
				original: "\t\tg === newest || (target.kind",
				replacement: "\t\ttrue || (target.kind",
				why: "migrate refuses no table change, so the keyed version migrates while the first generation, which writes the table, is active."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/flights.ts",
				original: "\t\t\t\t\t\t...dropSchemas(Arr.map(dropped, (g) => g.manifest.schema)),\n",
				replacement: '\t\t\t\t\t\t...dropSchemas(["absent"]),\n',
				why: "retire drops no generation's schema: the first generation's flight still runs after it, and the flights' check finds its functions unexpected."
			}
		]
	}
)
