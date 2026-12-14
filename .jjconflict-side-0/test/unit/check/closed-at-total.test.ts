/**
 * C.at is total: compilation admits a closed read only at a key its relation is proved to hold, and refuses any other
 * as PartialOperation (`held`), naming Logic.whenHolds(C.has(k…), …) as the guard to write (scalar/compute/typing.ts
 * heldKey). A key is proved held by an enclosing Logic.when or Logic.whenHolds of C.has over the same terms, or by the
 * relation's rows holding every key its terms can be: a literal's own handle, every handle a closed id can be (its
 * subset's, ir/scalar.ts closedHandles), a closed read's every value.
 *
 * Each case draws a roster Kind of two to four handles; the kinds Pick's key can be and, some of those, the kinds a
 * row's can be, each every handle or a subset spelled by `only` or `except` (metis's Blueprint: a key of SchoolGrade,
 * every grade but PK); Pick, holding a drawn nonempty subset of its key's kinds; Map, holding every kind a row's can be,
 * each mapped to a drawn target; and Row, of a kind, another kind and an integer, whose row check reads Pick.at("v", …):
 * at the row's kind; at a handle; at the row's kind under Pick.has of it; at the row's kind under Pick.has of the other
 * kind; or at Map.at("to", the row's kind). The oracle is the rule restated over the drawn content
 * (closed-at-total.fixtures.ts admitted): the schema checks exactly where the rule admits the read, and is refused as
 * PartialOperation for a held key everywhere else.
 *
 * Features: each read form, admitted and refused where it can be, and a bare read admitted where Pick holds every kind
 * a row's subset can be and not every handle of the roster.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { refused, succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile } from "#test/support/compile.ts"
import {
	admitted,
	closedAtCaseGen,
	closedAtSchema,
	type ReadForm
} from "#test/unit/check/closed-at-total.fixtures.ts"

type ClosedAtFeature = `${ReadForm} ${"admitted" | "refused"}` | "bare admitted short of the roster"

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
		"nested refused",
		"bare admitted short of the roster"
	] satisfies ReadonlyArray<Reached<ClosedAtFeature>>,
	check: (_, k: Case<ClosedAtFeature>) => (c) =>
		Effect.sync(() => {
			const expected = admitted(c)
			k.note(`${c.form} ${expected ? "admitted" : "refused"}`)
			if (c.form === "bare" && expected && c.held.length < c.kinds) {
				k.note("bare admitted short of the roster")
			}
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
	kept: [
		{
			token: ReplayToken(
				"test/unit/check/closed-at-total.test.ts#aClosedReadCompilesExactlyWhereItsKeyIsProvedHeld:3ff.3:0.1.0.0.0.0"
			),
			reason:
				"metis's Blueprint.band: a bare read at a row's kind of a subset of the roster, Pick holding every handle of the subset and not every one of the roster, refused as PartialOperation at dcb3921b",
			since: "2026-12-10"
		}
	],
	kills: [
		{
			file: "packages/engine/src/scalar/compute/typing.ts",
			original: "\t\tif (!this.heldKey(desc.relation, key, heading)) {\n",
			replacement: "\t\tif (false && !this.heldKey(desc.relation, key, heading)) {\n",
			why: "C.at admitted at any key reads no row where its relation lacks the key: the bare, literal, other-guard and nested reads at a key Pick lacks compile."
		},
		{
			file: "packages/engine/src/scalar/compute/typing.ts",
			original: "\t\t\thandles: this.keyHandles(term.node, term.nominal)\n",
			replacement: "\t\t\thandles: typeHandles(term.nominal)\n",
			why: "A key term read as every handle its type can be forgets a closed read's values: a nested read at keys Pick holds is refused."
		},
		{
			file: "packages/engine/src/ir/scalar.ts",
			original: "}): ReadonlyArray<string> => code.only ?? code.roster.handles\n",
			replacement: "}): ReadonlyArray<string> => code.roster.handles\n",
			why: "A closed id read as every handle of its roster, its subset forgotten: a bare read at a row's kind, Pick holding every kind the row's subset can be and not every handle of the roster, is refused (metis's Blueprint.band)."
		},
		{
			file: "packages/engine/src/scalar/compute/typing.ts",
			original:
				"\t\t\tnode: this.convert(term, field.type, here).node,\n\t\t\thandles: this.keyHandles(term.node, term.nominal)\n",
			replacement:
				"\t\t\tnode: this.convert(term, field.type, here).node,\n\t\t\thandles: typeHandles(field.type)\n",
			why: "A key term read as its key field's type, not its own: a bare read at a row's kind of a subset narrower than Pick's key, Pick holding every kind of the row's, is refused."
		},
		{
			file: "packages/engine/src/scalar/compute/typing.ts",
			original: '\t\tif (proved.kind === "held") {\n\t\t\treturn keyScope(subject)\n\t\t}\n',
			replacement: '\t\tif (proved.kind === "held") {\n\t\t\treturn []\n\t\t}\n',
			why: "A C.has guard that establishes nothing proves no key: the guarded read at a key Pick lacks is refused."
		}
	]
})
