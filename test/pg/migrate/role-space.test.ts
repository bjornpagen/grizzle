/**
 * Login renames on PostgreSQL 19 under each role space a walk draws, through the command line (design section 9).
 *
 * An installation's roles live at their stems or under a role prefix (core/identity.ts RoleSpace). A walk draws one of
 * three spaces (test/support/pg/migrate-env/role-space.ts): the stems, a prefix of an allocation's length, or one of
 * exactly maxRolePrefixBytes, 41, where the installation's writer, `<prefix>____writer_<digest>`, is exactly 63 bytes,
 * and every login rename sets the login's role aside under `<prefix>____aside_<digest>`. Its version is one relation read whole by three roles and two logins, each holding `writer`; then
 * one to four steps, each drafted by `grizzle generate` with its renames declared (`--rename @old=@new`) and applied by
 * `grizzle migrate`: a login renamed; renamed so its role fills PostgreSQL's identifier exactly under the space; renamed
 * a byte past it; the two logins' names swapped; a login renamed onto a role's name, the role dropped; a login renamed
 * while a role moves into or out of it. After the first version and every step:
 *
 * - the cluster's roles under the installation's lead (its prefix, else its schema's allocation) are exactly every
 *   role roleNameOf names under the space, each login's, each role's and the decoder login's, and `grizzle roles`
 *   lists exactly them;
 * - no role the migration set aside is left under its aside name, and each login is the PostgreSQL role its origin
 *   first was, its OID kept, and logs in;
 * - `grizzle drift` passes, and every role of every login opens (Db.open) through its served file under the space;
 * - a rename a byte past is refused by generate, which drafts nothing.
 *
 * Last, `grizzle uninstall` leaves no role under the lead.
 *
 * Oracle: roleNameOf under the walk's space and the walk's own model of which login is which, judged by PostgreSQL's
 * roles and OIDs.
 *
 * Features: each space, each step kind, a role filling the identifier, and each step kind under the bound.
 */
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { walkCase, type WalkFeature, walkSpace } from "#test/pg/migrate/role-space.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** Login renames under every role space keep each login's role in place, name every role under the space and leave no role set aside, at the 41-byte prefix bound too. */
export const loginRenamesUnderEveryRoleSpaceKeepEachLoginsRoleNameEveryRoleUnderTheSpaceAndLeaveNoRoleSetAside =
	property.explore(walkSpace, {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		budget: { floor: 1 },
		check:
			({ substrate }, c: Case<WalkFeature>) =>
			(walk) =>
				Effect.provideServiceEffect(
					walkCase(walk, c),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "specification",
			name: "roleNameOf under the walk's role space and its model of which login is which, judged by PostgreSQL's roles and OIDs"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/identity.ts",
				original:
					"\treturn bytes > maxIdentifierBytes\n\t\t? Result.err({ role, bytes, limit: maxIdentifierBytes })",
				replacement:
					"\treturn bytes >= maxIdentifierBytes\n\t\t? Result.err({ role, bytes, limit: maxIdentifierBytes })",
				why: "A role of exactly 63 bytes refused: under the prefix at the bound every login rename sets its role aside as <prefix>____aside_<digest>, exactly 63 bytes, so migrate refuses the rename as roleTooLong."
			},
			{
				file: "packages/engine/src/core/identity.ts",
				original: "\t\tdigestSeparator.length +\n\t\tdigestChars)",
				replacement: "\t\tdigestChars)",
				why: "The prefix bound counts no separator before a hashed role's digest, so a prefix of the bound's 44 bytes sets a login's role aside under 64 bytes, past PostgreSQL's identifier: migrate refuses the rename."
			}
		]
	})
