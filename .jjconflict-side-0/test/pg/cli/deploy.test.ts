/**
 * On PostgreSQL 19: @bjornpagen/grizzle/deploy's Effects, in process, over a configuration's deployment (cli/migrate.ts
 * migrate, drift, roles, uninstall), the command line's one code path, with typed reports and typed refusals.
 *
 * A case configures two installations of the shop (test/support/pg/cli/fixture.ts shopV1), each its own schema, and
 * generates them by the command line. migrate over a committed file holding a COMMIT is refused before connecting
 * (CliError, CommittedFilesRefused naming the file) and installs nothing; restored, it applies both, a report each; drift
 * matches each snapshot; uninstall naming no installation is refused (SchemaChoiceRefused) and drops nothing; uninstall
 * of one drops exactly its roles, leaves the other's, and the uninstalled one's drift is the database's refusal
 * (MigrateError).
 *
 * Oracle: PostgreSQL's catalog, as roles and drift read it, and the refusals' tags.
 *
 * Box, exhausted: each installation uninstalled. Features: each installation uninstalled.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { type DeployFeature, deployCases, deployOne } from "#test/pg/cli/deploy.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** The deployment Effects migrate, check, list and uninstall in process, refused with typed reasons. */
export const theDeploymentEffectsRunTheCommandLinesPathInProcessWithTypedReportsAndRefusals =
	property.exhaust(finite(deployCases), {
		box: "each of two installations uninstalled",
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: ["the first uninstalled", "the second uninstalled"] satisfies ReadonlyArray<
			Reached<DeployFeature>
		>,
		check:
			({ substrate }, c: Case<DeployFeature>) =>
			(value) =>
				deployOne(value).pipe(
					Effect.map((reached) => c.note(reached)),
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: { kind: "specification", name: "PostgreSQL's catalog and the refusals' tags" },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/cli/migrate.ts",
				original: "\tif (Arr.isReadonlyArrayNonEmpty(findings)) {\n",
				replacement: "\tif (false) {\n",
				why: "migrate applies a committed file holding a COMMIT, which grizzle check refuses."
			}
		]
	})
