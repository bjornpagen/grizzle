/**
 * The rules a schema level's build holds hold whatever the order of its list and whichever level each declaration
 * stands at (schema/schema.ts):
 *
 * - No statement of the schema, at any of its levels or in another fragment, decides how one of a listed fragment's
 *   relations is written unless it is one of the fragment's own (fragment.ts fragmentReach): a unit an extension states
 *   over a base's fragment's relation, or a fragment an extension lists whose statement does, is FragmentRefused at the
 *   extension's build, as it is within one level.
 * - A fragment's identity is its content: listed twice in one level, two libraries' builds of it, or listed again by an
 *   extension over a base that lists it, it is one, its statements written once (the schema's `listed`, its level's
 *   Description).
 * - A derived definition over no level of the schema it extends is refused whether or not an alike definition of its
 *   name stands before it in the list.
 * - A built schema's bases are frozen, as every other list it holds.
 *
 * Oracle: the specification, the rules restated per composition.
 *
 * Features: each composition (level-admission.fixtures.ts).
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { schemaDescOf } from "#compiler/schema/schema.ts"
import { throwsRefused } from "#test/support/assert.ts"
import {
	composed,
	compositionGen,
	compositions,
	type Composition,
	listedTwice
} from "#test/unit/schema/level-admission.fixtures.ts"

/** The rules a level's build holds hold whatever the list's order and level. */
export const theRulesALevelsBuildHoldsHoldWhateverTheListsOrderAndTheLevelEachDeclarationStandsAt =
	property.exhaust(compositionGen, {
		box: "each witness composition: a unit, or a fragment stating it, at an extension over a base's fragment, a fragment listed twice in one level or again over a base that lists it, a foreign derived definition after or before an alike one, and the bases of a root and of an extension",
		needs: {},
		situations: compositions satisfies ReadonlyArray<Reached<Composition>>,
		check: (_, c: Case<Composition>) => (composition) =>
			Effect.sync(() => {
				c.note(composition)
				const build = composed(composition)
				switch (composition) {
					case "a unit at an extension over a lower fragment's relation":
					case "a fragment at an extension whose statement decides a lower fragment's relation": {
						const error = throwsRefused(build, "FragmentRefused")
						assert.equal(
							error.reason._tag === "FragmentRefused" ? error.reason.relation : undefined,
							"Task"
						)
						return
					}
					case "a fragment listed twice in one level": {
						const built = build()
						assert.deepEqual(built.listed, listedTwice, "the fragment's statements written once")
						assert.equal(schemaDescOf(built)?.statements.length, 1, "its level states one unit")
						return
					}
					case "a fragment of the base listed again by an extension": {
						const built = build()
						assert.deepEqual(built.listed, listedTwice, "the fragment's statements written once")
						assert.equal(schemaDescOf(built)?.statements.length, 0, "the extension states none")
						return
					}
					case "a foreign derived definition after an alike one":
					case "a foreign derived definition before an alike one": {
						const error = throwsRefused(build, "Refused")
						assert.equal(
							error.reason._tag === "Refused" ? error.reason.refusal : undefined,
							"a derived definition is a query over a level of the schema it extends"
						)
						return
					}
					case "a root's bases":
					case "an extension's bases": {
						const built = build()
						assert.ok(
							"bases" in built && Object.isFrozen(built.bases),
							"a built schema's bases are frozen"
						)
						return
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "the schema builders' rules (schema/schema.ts), restated per composition"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/schema/schema.ts",
				original: "\t\tfor (const f of at.fragments) {\n\t\t\tfragmentReach(f, own)\n\t\t}\n",
				replacement: "",
				why: "A lower level's fragments are held to no statement of the level above, so an extension's unit, or a fragment it lists stating one, decides how a base's fragment's relation is written unrefused (schema.ts reachesListed before this change)."
			},
			{
				file: "packages/engine/src/schema/schema.ts",
				original: "\tif (held.some((f) => sameLevel(f.level, level))) {\n\t\treturn false\n\t}\n",
				replacement: "",
				why: "A fragment listed again in its level's list is a second fragment, its statements written twice in the level's Description and its listed."
			},
			{
				file: "packages/engine/src/schema/schema.ts",
				original:
					"\t\tif (at.fragments.some((f) => sameLevel(f, level))) {\n\t\t\treturn false\n\t\t}\n",
				replacement: "",
				why: "A fragment an extension lists again over a base that lists it is the extension's too, its statements written again at the extension."
			},
			{
				file: "packages/engine/src/schema/schema.ts",
				original: "_item is FragmentsIn<Relations> => at.has(i))",
				replacement: "_item is FragmentsIn<Relations> => listedFragment(_item) !== undefined)",
				why: "The value's listed read from every fragment of the raw list, as listedStatements read it, holds a fragment listed twice twice though its level's Description holds it once."
			},
			{
				file: "packages/engine/src/schema/schema.ts",
				original:
					"\tif (item.writtenOver !== undefined && !isLevelOver(item.writtenOver, base.level)) {",
				replacement:
					"\tif (first && item.writtenOver !== undefined && !isLevelOver(item.writtenOver, base.level)) {",
				why: "A derived definition after an alike one of its name is held to no level, so a definition over another schema is admitted where it stands second and refused where it stands first."
			},
			{
				file: "packages/engine/src/schema/schema.ts",
				original: "\t\t\tbases: noBases",
				replacement: "\t\t\tbases: []",
				why: "A root schema's bases a fresh list a caller may push a base onto."
			},
			{
				file: "packages/engine/src/schema/schema.ts",
				original: "\t\t\tbases: frozenTuple([base])",
				replacement: "\t\t\tbases: [base]",
				why: "An extension's bases a list a caller may change."
			}
		]
	})
