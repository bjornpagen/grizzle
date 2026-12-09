/**
 * A role that writes the members of several families of one owner holds the owner rows their translated filters admit,
 * as a set of predicates (physical/ddl/roles.ts Membership `disjuncts`, familyMembership): two families filtered alike
 * are one predicate, never `f OR f`, and the role's own entry on the owner covers them exactly when its filter is that
 * set (`covers`). metis's blueprint level was refused: a role writing a counted owner and the members of two of its
 * families, all three through entries filtered by the one claim (`Session.sub = by`), read the two families' one
 * predicate as `f OR f`, which the owner entry's filter did not print as, so one claim read as a wider policy.
 *
 * Property: over the box, the installation compiles exactly unless the role writes the owner through its claim's
 * owners and Right's members through a filter not the claim; where it compiles, no policy on Owner is a disjunction
 * unless Right's filter differs from Left's; where it is refused, the refusal names the owner's families.
 *
 * Oracle: the specification, a predicate ORed with itself is that predicate, and two predicates differ where their
 * filters do.
 *
 * Inputs, exhaustive: the families written, Left's or Left's and Right's; Right's filter, the claim or owner 1's Rights;
 * the owner written through its claim's owners or not at all.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import {
	installationOf,
	policiesOn,
	shapeGen
} from "#test/unit/physical/owner-families.fixtures.ts"

type Feature =
	| "two families filtered alike, one predicate"
	| "two families filtered apart, two predicates"
	| "an owner entry covering its families"
	| "an owner entry not covering its families, refused"
	| "an owner held by its families' filters alone"

/** Families filtered alike are one predicate on their owner, which an owner entry of that filter covers. */
export const familiesFilteredAlikeAreOnePredicateOnTheirOwner = property.exhaust(shapeGen, {
	needs: {},
	situations: [
		"two families filtered alike, one predicate",
		"two families filtered apart, two predicates",
		"an owner entry covering its families",
		"an owner entry not covering its families, refused",
		"an owner held by its families' filters alone"
	] satisfies ReadonlyArray<Reached<Feature>>,
	check: (_, c: Case<Feature>) => (shape) =>
		Effect.sync(() => {
			const apart = shape.families === "both" && shape.right === "first"
			const installed = installationOf(shape)
			if (shape.owner === "entry" && apart) {
				c.note("an owner entry not covering its families, refused")
				if (installed.ok) {
					return assert.fail("an owner entry narrower than its families' filters is installed")
				}
				return assert.ok(
					Str.includes("Owner.lefts, Owner.rights")(installed.error.message),
					`the refusal names the owner's families: ${installed.error.message}`
				)
			}
			if (!installed.ok) {
				return assert.fail(`the installation is refused: ${installed.error.message}`)
			}
			c.note(
				shape.owner === "entry"
					? "an owner entry covering its families"
					: "an owner held by its families' filters alone"
			)
			if (shape.families === "both") {
				c.note(
					apart
						? "two families filtered apart, two predicates"
						: "two families filtered alike, one predicate"
				)
			}
			const policies = policiesOn(installed.value, "owner")
			assert.equal(policies.length, 1, "one policy holds the role on Owner")
			assert.equal(
				Arr.some(policies, (p) => p.kind === "or"),
				apart,
				"Owner's policy a disjunction exactly where the families are filtered apart"
			)
		}),
	oracle: {
		kind: "specification",
		name: "a predicate ORed with itself is that predicate, and two predicates differ where their filters do"
	},
	box: "an owner of two counted families, Left and Right, each member carrying its owner's by; the role writing Left's members or Left's and Right's, Right's by the claim or owner 1's alone, and the owner through the claim's owners or not",
	kept: [],
	kills: [
		{
			file: "packages/engine/src/physical/ddl/roles.ts",
			original:
				"\t\t\t...rest.filter((d, i) => ![first, ...rest.slice(0, i)].some((e) => sameNarrowing(d, e)))\n",
			replacement: "\t\t\t...rest\n",
			why: "Two families filtered alike kept as two predicates, `f OR f`, which the owner entry's one filter does not cover: metis's blueprint level refused."
		},
		{
			file: "packages/engine/src/physical/ddl/roles.ts",
			original: "\t\town.disjuncts.length === family.disjuncts.length &&\n",
			replacement: "",
			why: "An owner entry of one predicate covering families filtered apart, a policy narrower than the rows the families' reads and count updates touch."
		}
	]
})
