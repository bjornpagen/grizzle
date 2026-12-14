/**
 * `grizzle migrate --former-role-prefix <prefix>` (cli/args.ts formerRolesOf): the role space a crossing's former roles
 * stand under, as the operator states it (adapter/migrate/former-roles.ts StatedFormerSpace). A line without the flag
 * states nothing, `unstated`, never a default space; a prefix the role prefix rule admits states its prefixed space; any
 * other is refused at the flag, before the configuration is read.
 *
 * Property, against the role prefix rule stated as a checker sharing no code with the parser.
 *
 * Space: lines without the flag, and with a prefix drawn short from letters, digits, `_`, an uppercase letter and the
 * letters of `pg`, or long, straddling maxRolePrefixBytes.
 *
 * Features: unstated, stated, refused.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import {
	type FormerFeature,
	formerLineCase,
	formerLineGen
} from "#test/unit/cli/former-role-prefix.fixtures.ts"

/** Migrate's former role prefix states the space it names, refuses one the rule does not admit, and without it states none. */
export const migratesFormerRolePrefixStatesTheSpaceItNamesRefusesOneTheRuleDoesNotAdmitAndWithoutItStatesNone =
	property.explore(formerLineGen, {
		needs: {},
		budget: { floor: 64, steered: 0 },
		situations: ["unstated", "stated", "refused"] satisfies ReadonlyArray<Reached<FormerFeature>>,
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
			}
		]
	})
