/**
 * C.at is total: compilation admits a closed read only at a key its relation is proved to hold, and refuses any other
 * as PartialOperation (`held`), naming Logic.whenHolds(C.has(k…), …) as the guard to write (scalar/compute/typing.ts
 * heldKey). A key is proved held by an enclosing Logic.when or Logic.whenHolds of C.has over the same terms, or by the
 * relation's rows holding every key its terms can be: a literal's own handle, a closed id's every handle, a closed
 * read's every value.
 *
 * Each case draws a roster Kind of two or three handles; Pick, keyed by a kind, holding a drawn nonempty subset of them;
 * Map, holding every kind, each mapped to a drawn target; and Row, of a kind, another kind and an integer, whose row
 * check reads Pick.at("v", …): at the row's kind; at a handle; at the row's kind under Pick.has of it; at the row's
 * kind under Pick.has of the other kind; or at Map.at("to", the row's kind). The oracle is the rule restated over the
 * drawn content (closed-at-total.fixtures.ts admitted): the schema checks exactly where the rule admits the read, and is
 * refused as PartialOperation for a held key everywhere else.
 *
 * Features: each read form, admitted and refused where it can be.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { refused, succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile } from "#test/support/compile.ts"
import {
	admitted,
	closedAtCaseGen,
	closedAtSchema,
	type ReadForm
} from "#test/unit/check/closed-at-total.fixtures.ts"

type ClosedAtFeature = `${ReadForm} ${"admitted" | "refused"}`

/** A closed read compiles exactly where its key is proved held, and is refused as PartialOperation everywhere else. */
export const aClosedReadCompilesExactlyWhereItsKeyIsProvedHeld = property.explore(closedAtCaseGen, {
	needs: {},
	situations: [
		"bare admitted",
		"bare refused",
		"literal admitted",
		"literal refused",
		"guarded admitted",
		"otherGuard admitted",
		"otherGuard refused",
		"nested admitted",
		"nested refused"
	] satisfies ReadonlyArray<Reached<ClosedAtFeature>>,
	check: (_, k: Case<ClosedAtFeature>) => (c) =>
		Effect.sync(() => {
			const expected = admitted(c)
			k.note(`${c.form} ${expected ? "admitted" : "refused"}`)
			const checked = testArtifacts(closedAtSchema(c), testCompile)
			if (expected) {
				succeeded(checked, `the ${c.form} read at a held key checks`)
				return
			}
			const reason = refused(
				checked,
				"PartialOperation",
				`the ${c.form} read at a key Pick may lack`
			).reason
			assert.equal(reason.precondition, "held", "the refusal names the held key")
			assert.deepEqual(
				reason.guard,
				{ kind: "has", relation: "Pick" },
				"it names Pick.has as the guard"
			)
		}),
	oracle: {
		kind: "specification",
		name: "C.at stands only at a key its relation is proved to hold (closed-at-total.fixtures.ts admitted)"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/scalar/compute/typing.ts",
			original: "\t\tif (!this.heldKey(desc.relation, key, heading)) {\n",
			replacement: "\t\tif (false && !this.heldKey(desc.relation, key, heading)) {\n",
			why: "C.at admitted at any key reads no row where its relation lacks the key: the bare, literal, other-guard and nested reads at a key Pick lacks compile."
		},
		{
			file: "packages/engine/src/scalar/compute/typing.ts",
			original:
				"\t\tif (scoped) {\n\t\t\treturn true\n\t\t}\n\t\tconst candidates = mapNonEmpty(key, (node) => this.keyHandles(node))\n",
			replacement:
				"\t\tif (scoped) {\n\t\t\treturn true\n\t\t}\n\t\tconst candidates = mapNonEmpty(key, (node) => this.rosterHandles(node))\n",
			why: "A key term read as its whole roster forgets a literal's handle and a closed read's values: a literal and a nested read at keys Pick holds are refused."
		},
		{
			file: "packages/engine/src/scalar/compute/typing.ts",
			original: '\t\tif (proved.kind === "held") {\n\t\t\treturn keyScope(subject)\n\t\t}\n',
			replacement: '\t\tif (proved.kind === "held") {\n\t\t\treturn []\n\t\t}\n',
			why: "A C.has guard that establishes nothing proves no key: the guarded read at a key Pick lacks is refused."
		}
	]
})
