/**
 * EXECUTE follows what a role's statements evaluate (physical/ddl/roles.ts roleExecutes, InstallBuilder.evaluated),
 * over generated worlds (test/support/executes.ts): rosters, sets, a domain, laws whose CHECKs and generated columns
 * cast into their domains, and roles writing drawn relations.
 *
 * The property: for every role, the constants it is granted EXECUTE on are exactly those its reads evaluate, restated
 * over the installation's statements (reachableConstants): its views, the domains the fields it holds are typed by,
 * stated from the world's facts through the naming door, and every closed relation's constants, through each
 * constant's body and each domain's base type and CHECKs, a cast's target among the domains. Nothing more, which is
 * least privilege: a role writes no table, so no CHECK, generated column or domain CHECK of a table it writes runs as
 * the role; its flights run them as the writer (physical/ddl/writer.ts).
 *
 * Oracle: a second implementation of the reach (test/support/executes.ts reachableConstants), restated over the
 * installation's statements and seeded from the world's own facts, sharing no code with the installer's call tracking
 * or its reading of a role's types (physical/ddl/domains.ts columnDomains).
 *
 * Features: a role that writes nothing, and two roles.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { completeInstallOptions } from "#compiler/physical/complete.ts"
import { installationsOf } from "#compiler/schema/own.ts"
import { ownLogin, rostersOf } from "#compiler/schema/own.ts"
import { loginDescOf } from "#compiler/schema/world.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import {
	buildExecutesWorld,
	executesWorldGen,
	grantedConstants,
	installedRole,
	reachableConstants
} from "#test/support/executes.ts"
import { owning } from "#test/support/policy.ts"
import { type Feature, sorted } from "#test/unit/physical/executes.fixtures.ts"

/** The EXECUTE grants of a role are exactly the constants its statements evaluate, through constants' bodies and domains' casts and CHECKs. Its budget is its suite's before it was a property (test/unit/physical/executes.test.ts at 4ca3036a): 128 runs and 64 steered cases. */
export const theEXECUTEGrantsOfARoleAreExactlyTheConstantsItsStatementsEvaluateThroughConstantsBodiesAndDomainsCastsAndCHECKs =
	property.explore(executesWorldGen, {
		needs: {},
		budget: { floor: 32, steered: 64 },
		situations: ["a role that writes nothing", "two roles"] satisfies ReadonlyArray<
			Reached<Feature>
		>,
		check: (_, c: Case<Feature>) => (world) =>
			Effect.sync(() => {
				const built = buildExecutesWorld(world, "Grants")
				const owned = owning(built.schema)
				const own = ownLogin(defined(loginDescOf(built.login), "a login built by login(...)"))
				const compiled = fixtureInstallation(
					owned,
					completeInstallOptions(
						owned,
						installationsOf(owned),
						[own.ok ? own.value : assert.fail(own.error.message)],
						[],
						firstCodebook(rostersOf(owned)),
						"pinned"
					)
				)
				const i = compiled.ok ? compiled.value : assert.fail(compiled.error.message)
				if (world.roles.length === 2) {
					c.note("two roles")
				}
				for (const r of world.roles) {
					const installed = installedRole(i, r.name)
					const every = reachableConstants(i, world, r, "every type")
					assert.deepEqual(
						sorted(grantedConstants(i, installed.role)),
						sorted(every),
						`the constants ${r.name} is granted EXECUTE on`
					)
					if (r.writes.length === 0) {
						c.note("a role that writes nothing")
					}
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "the constants a role's statements evaluate, restated over the installation (reachableConstants)"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/roles.ts",
				original: "\t\tdomains: [...use.domains.values()].map((u) => u.name),",
				replacement: "\t\tdomains: [],",
				why: "A role's reach skips the domains its fields are typed by: a reader of a set loses EXECUTE on the live-codes constant its bits domain's CHECK calls."
			}
		]
	})
