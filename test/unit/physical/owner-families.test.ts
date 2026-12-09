/**
 * A role that writes the members of several families of one owner holds the owner rows their translated filters admit,
 * as a set of predicates (physical/ddl/roles.ts Membership `disjuncts`, familyMembership): two families filtered alike
 * are one predicate, never `f OR f`, and the role's own entry on the owner covers them exactly when its filter is that
 * set (`covers`), where its member writes read the owner's rows (`readsOwnerRows`): an open owner's, and a closed one's
 * whose members copy a column of it; any other closed owner's entry holds the role alone, its family fixed when it is
 * inserted. metis's blueprint level was refused: a role writing a counted owner and the members of two of its
 * families, all three through entries filtered by the one claim (`Session.sub = by`), read the two families' one
 * predicate as `f OR f`, which the owner entry's filter did not print as, so one claim read as a wider policy; and a
 * role writing a closed owner through the claim's owners and its members whole (metis BP-LEVEL item 4) was refused as
 * an open owner's is.
 *
 * Property: over the box, the installation compiles exactly unless the role writes Owner through its claim's owners
 * and the members of a family beside Left's through a filter not the claim, Owner open or those members Marks, which
 * copy its `tag`; where it compiles, one policy holds the role on Owner, a disjunction exactly where that filter differs
 * from Left's and the role writes no entry of Owner; where it is refused, the refusal names the owner's families.
 *
 * Oracle: the specification, a predicate ORed with itself is that predicate, and two predicates differ where their
 * filters do; a closed owner's family is fixed when the owner is inserted (docs/schema.md "A closed owner's family is
 * fixed when the owner is inserted"), so its entry's filter alone holds the role on it, but where a member's insert
 * reads a copy off its owner's row, which the filter may hide.
 *
 * Inputs, exhaustive: the family written beside Left's, none, Right's, whose members state their owner's `by`, or
 * Mark's, whose members copy its `tag` too; its filter, the claim or owner 1's members; the owner written through its
 * claim's owners or not at all; the owner closed or open.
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
	| "an open owner's entry not covering its families, refused"
	| "a closed owner's entry not covering members that copy it, refused"
	| "an owner held by its families' filters alone"
	| "a closed owner's entry holding it alone beside families filtered apart"

/** Families filtered alike are one predicate on their owner, which an owner entry of that filter covers. */
export const familiesFilteredAlikeAreOnePredicateOnTheirOwner = property.exhaust(shapeGen, {
	needs: {},
	situations: [
		"two families filtered alike, one predicate",
		"two families filtered apart, two predicates",
		"an owner entry covering its families",
		"an open owner's entry not covering its families, refused",
		"a closed owner's entry not covering members that copy it, refused",
		"an owner held by its families' filters alone",
		"a closed owner's entry holding it alone beside families filtered apart"
	] satisfies ReadonlyArray<Reached<Feature>>,
	check: (_, c: Case<Feature>) => (shape) =>
		Effect.sync(() => {
			const apart = shape.beside !== "none" && shape.filter === "first"
			const installed = installationOf(shape)
			if (
				shape.owner === "entry" &&
				apart &&
				(shape.mutability === "open" || shape.beside === "Mark")
			) {
				c.note(
					shape.mutability === "open"
						? "an open owner's entry not covering its families, refused"
						: "a closed owner's entry not covering members that copy it, refused"
				)
				if (installed.ok) {
					return assert.fail(
						"an owner entry narrower than its families' filters is installed where its member writes read its rows"
					)
				}
				return assert.ok(
					Arr.every(
						["Owner.lefts", shape.beside === "Mark" ? "Owner.marks" : "Owner.rights"],
						(f) => Str.includes(f)(installed.error.message)
					),
					`the refusal names the owner's families: ${installed.error.message}`
				)
			}
			if (!installed.ok) {
				return assert.fail(`the installation is refused: ${installed.error.message}`)
			}
			c.note(
				shape.owner === "none"
					? "an owner held by its families' filters alone"
					: apart
						? "a closed owner's entry holding it alone beside families filtered apart"
						: "an owner entry covering its families"
			)
			if (shape.beside !== "none") {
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
				apart && shape.owner === "none",
				"Owner's policy a disjunction exactly where the families are filtered apart and no entry of Owner holds it"
			)
		}),
	oracle: {
		kind: "specification",
		name: "a predicate ORed with itself is that predicate, and two predicates differ where their filters do; a closed owner's family is fixed when the owner is inserted (docs/schema.md \"A closed owner's family is fixed when the owner is inserted\"), so its entry's filter alone holds the role on it, but where a member's insert reads a copy off its owner's row"
	},
	box: "an owner of three counted families, Left, Right and Mark, each member carrying its owner's by, a Mark a copy of its tag too, the owner closed or open; the role writing Left's members alone or beside Right's or Mark's, those by the claim or owner 1's alone, and the owner through the claim's owners or not",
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
		},
		{
			file: "packages/engine/src/physical/ddl/roles.ts",
			original: "\t\t} else if (readsOwnerRows(hold) && !covers(own.membership, membership)) {\n",
			replacement: "\t\t} else if (!covers(own.membership, membership)) {\n",
			why: "A closed owner's entry held to cover its families' filters as an open owner's is: a role writing a closed owner through the claim's owners and members under another filter is refused, metis's blueprint level among them."
		},
		{
			file: "packages/engine/src/physical/ddl/roles.ts",
			original:
				"\thold.owner.mutable || hold.families.some((f) => f.axes.owner.some((p) => isCopy(f, p.from)))\n",
			replacement: "\thold.owner.mutable\n",
			why: "A closed owner's entry holding the role alone though its members copy a column of it: a Mark's insert reads its copy off an owner row the policy may hide, and is refused on the copy's law where the same insert of an owner the policy shows is refused on its family's alone."
		},
		{
			file: "packages/engine/src/physical/ddl/roles.ts",
			original:
				"\thold.owner.mutable || hold.families.some((f) => f.axes.owner.some((p) => isCopy(f, p.from)))\n",
			replacement:
				"\thold.owner.mutable || hold.families.some((f) => f.axes.owner.some(() => true))\n",
			why: "A caller's field a containment rides the owner axis with read as a copy: a role writing a closed owner through the claim's owners and Rights, which state their owner's by, under another filter is refused, though PostgreSQL checks the field at the owner's foreign key under no row security."
		}
	]
})
