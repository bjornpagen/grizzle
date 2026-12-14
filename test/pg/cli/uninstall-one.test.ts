/**
 * On PostgreSQL 19: `grizzle uninstall` drops one installation of several, the one its command line names, through
 * the command line (cli/migrate.ts chosenInstallations, adapter/migrate/uninstall.ts).
 *
 * A case configures two installations of the shop (test/support/pg/cli/fixture.ts shopV1, its login and roles), each
 * its own schema, and generates, checks and migrates them into one database. `grizzle uninstall` without `--schema`
 * is refused as a usage error (SchemaChoiceRefused), since uninstall drops one installation and the migrations
 * directory commits two: nothing is dropped, each installation's drift check passes and its roles are listed as
 * before. `grizzle uninstall --schema <one>` drops exactly that one: its schemas are gone from the database and none of
 * its roles is left, and the other installation's roles are all there, its schemas stand and its drift check passes.
 *
 * Oracle: PostgreSQL's catalog (pg_namespace, the roles `grizzle roles --schema` reads) and the drift check of the
 * installation left.
 *
 * Box, exhausted: each installation uninstalled, `--schema` spelled either way. Features: each installation uninstalled.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type UninstallFeature,
	uninstallCases,
	uninstallOne
} from "#test/pg/cli/uninstall-one.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** grizzle uninstall beside two installations drops the one --schema names, and drops nothing without it. */
export const uninstallDropsTheOneInstallationItsCommandLineNames = property.exhaust(
	finite(uninstallCases),
	{
		box: "each of two installations uninstalled, --schema spelled either way",
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: ["the first uninstalled", "the second uninstalled"] satisfies ReadonlyArray<
			Reached<UninstallFeature>
		>,
		check:
			({ substrate }, c: Case<UninstallFeature>) =>
			(value) =>
				uninstallOne(value).pipe(
					Effect.map((reached) => c.note(reached)),
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "PostgreSQL's catalog and the drift check of the installation left"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/cli/migrate.ts",
				original: '\treturn yield* command.kind === "uninstall" && committed.length > 1\n',
				replacement: "\treturn yield* false\n",
				why: "grizzle uninstall without --schema drops every committed installation, both of the case's, every row of each."
			},
			{
				file: "packages/grizzle/src/cli/migrate.ts",
				original:
					'\t\t\tnamedAmong(committed, (c) => c.installation.key, choice.name, "migrations")\n',
				replacement: "\t\t\tResult.succeed(committed)\n",
				why: "grizzle uninstall --schema drops every committed installation, not the one it names: the other's roles and schemas go with it."
			}
		]
	}
)
