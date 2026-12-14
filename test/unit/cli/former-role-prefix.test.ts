/**
 * `grizzle migrate --former-role-prefix <prefix>` and `grizzle plan --former-role-prefix <prefix>` (cli/args.ts
 * formerRolesOf, one parse for both, so plan binds what the crossing migrate runs binds): the role space a crossing's
 * former roles stand under, as the operator states it (adapter/migrate/former-roles.ts StatedFormerSpace). A line without the flag
 * states nothing, `unstated`, never a default space; a prefix the role prefix rule admits states its prefixed space; any
 * other is refused at the flag, before the configuration is read.
 *
 * Property, against the role prefix rule stated as a checker sharing no code with the parser.
 *
 * Space: migrate and plan lines without the flag, and with a prefix drawn short from letters, digits, `_`, an uppercase letter and the
 * letters of `pg`, or long, straddling maxRolePrefixBytes.
 *
 * Features: unstated, stated, refused, and a plan line stated.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import {
	type FormerFeature,
	formerLineCase,
	formerLineGen
} from "#test/unit/cli/former-role-prefix.fixtures.ts"

/** Migrate's and plan's former role prefix states the space it names, refuses one the rule does not admit, and without it states none. */
export const migratesAndPlansFormerRolePrefixStatesTheSpaceItNamesRefusesOneTheRuleDoesNotAdmitAndWithoutItStatesNone =
	property.explore(formerLineGen, {
		needs: {},
		budget: { floor: 64, steered: 0 },
		situations: ["unstated", "stated", "refused", "a plan line stated"] satisfies ReadonlyArray<
			Reached<FormerFeature>
		>,
		check: (_, c: Case<FormerFeature>) => (line) => formerLineCase(line, c),
		oracle: { kind: "specification", name: "the role prefix rule, stated as a checker" },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/cli/args.ts",
				original: '\t\tonNone: () => Result.succeed<StatedFormerSpace>({ kind: "unstated" }),',
				replacement:
					'\t\tonNone: () => Result.succeed<StatedFormerSpace>({ kind: "stated", space: { kind: "stems" } }),',
				why: "A line without the flag states a default space, the stems, which the crossing would bind without the operator's word."
			},
			{
				file: "packages/grizzle/src/cli/errors.ts",
				original:
					'\tplan: { switches: [], valued: ["installation", formerRolePrefixFlag], repeated: [] },',
				replacement: '\tplan: { switches: [], valued: ["installation"], repeated: [] },',
				why: "plan takes no --former-role-prefix: it plans a crossing under another space than the one migrate binds."
			}
		]
	})
