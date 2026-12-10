/**
 * fold(family, Monoid.m, members, parts) takes only what its family does not fix, and its builder derives the step and
 * end sides from the family (schema/statements.ts foldSides): the step over the member, or its selection by `members`,
 * its terms the family's group, then the value, then the running pairs; the end over the owner, its terms the owner's
 * key, then the ends. The box, exhausted: an ordered, counted or tree family of group width 1 or 2 (a tree's root
 * fields', its group those then `parent`), each monoid, every member or a selection, and over a sequence its running
 * values named or hidden. The oracle spells the same sides out with on(...) over the member and the owner, as the
 * family states them: the derived sides are those Descriptions, so a fold's IR and its generated SQL are what the
 * sides it no longer restates gave.
 *
 * Features: each family kind.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { caseText, foldSides, foldSidesGen } from "#test/unit/schema/fold-sides.fixtures.ts"

type FoldSidesFeature = "ordered" | "counted" | "tree"

/** A fold's derived step and end sides are those its family and parts state, spelled by on(...). */
export const aFoldsSidesAreTheFamilysGroupAndOwnerKeyThenItsParts = property.exhaust(
	finite(foldSidesGen),
	{
		needs: {},
		situations: ["ordered", "counted", "tree"] satisfies ReadonlyArray<FoldSidesFeature>,
		check: (_, k: Case<FoldSidesFeature>) => (c) =>
			Effect.sync(() => {
				k.note(c.kind)
				const { built, stated } = foldSides(c)
				assert.deepEqual(built, stated, caseText(c))
			}),
		oracle: {
			kind: "second-implementation",
			name: "the step and end sides spelled by on(...) over the family's member and owner"
		},
		box: "ordered, counted and tree families of group width 1 or 2, each monoid, every member or a selection, running values named or hidden over a sequence",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/schema/statements.ts",
				original: "\t\t\t\t\t? terms.slice(0, -1)\n",
				replacement: "\t\t\t\t\t? terms\n",
				why: "An ordered family's index restated as part of its group: the step side reads the member's at before its value, a side no family states."
			},
			{
				file: "packages/engine/src/schema/statements.ts",
				original: "\t\t\t\t? [...desc.root, ...terms.slice(0, 1)]\n",
				replacement: "\t\t\t\t? terms.slice(0, 1)\n",
				why: "A tree's group restated without its root fields: the step side leads with parent alone, where the end side leads with the root fields then start."
			},
			{
				file: "packages/engine/src/schema/statements.ts",
				original: "\t\tkey: owned.owner.primaryKey,\n",
				replacement: "\t\tkey: owned.owner.primaryKey.slice(0, 1),\n",
				why: "The owner's key restated as its first field: the end side of a family of group width 2 names one key field, then its ends."
			}
		]
	}
)
