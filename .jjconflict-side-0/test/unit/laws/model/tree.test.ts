import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	checkShape,
	type Feature,
	features,
	shapeGen
} from "#test/unit/laws/model/tree.fixtures.ts"

/** A tree's natives are §2.2's: the family on three axes, T0 to T6, and one CHECK every tree with 0 to 2 parent copies, mutable or not. */
export const aTreesNativesAre22sTheFamilyOnThreeAxesT0ToT6AndOneCHECKEveryTreeWith0To2ParentCopiesMutableOrNot =
	property.exhaust(finite(shapeGen), {
		needs: {},
		situations: features satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (s) =>
			Effect.sync(() => {
				c.note(s.mutable ? "a mutable tree" : "an immutable tree")
				if (s.copies.length > 0) {
					c.note("a parent copy")
				}
				if (Arr.contains(s.copies, "accumulated")) {
					c.note("an accumulated parent copy")
				}
				if (s.copies.length > 1) {
					c.note("two copies")
				}
				if (s.fold) {
					c.note("a fold over the tree")
				}
				checkShape(s)
			}),
		oracle: {
			kind: "specification",
			name: "trees.md's T0 to T6 and w4-w7 §2.2's table as a checker"
		},
		box: "every tree with 0 to 2 parent copies, mutable or not, with a count fold or none; its CHECK on 4,096 rows",
		kept: [
			{
				token: ReplayToken(
					"test/unit/laws/model/tree.test.ts#aTreesNativesAre22sTheFamilyOnThreeAxesT0ToT6AndOneCHECKEveryTreeWith0To2ParentCopiesMutableOrNot:-:0.1.1.0"
				),
				reason:
					"A mutable tree with an accumulated parent copy: its owner axis is judged by its law's probes, with no foreign key, and the copy's root pin, start > 0 or the copy at its start, is still its CHECK. dd5c5dffd9 installed the pin only where the axis it rides is native, so a mutable tree's root held any copy (census 9, red 23)",
				since: "2026-11-30"
			}
		],
		kills: [
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original: '\t\town.add(or([cmp("gt", start, zero), cmp("eq", at, zero)]))\n',
				replacement: "",
				why: "The root pin, start > 0 or at = 0, is left out of the tree's CHECK (laws/model/plan.ts treeConditions), so a root off slot 0 is accepted; the CHECK's verdicts fail."
			},
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original: "\t\t\t\t\t\treturn judgedPlan(law, discharge.rule, discharge.holder, pins)\n",
				replacement: "\t\t\t\t\t\treturn judgedPlan(law, discharge.rule, discharge.holder, [])\n",
				why: "A copy riding an axis its law's probes judge states no base pin (laws/model/plan.ts #containment): a mutable tree's accumulated parent copy has no CHECK holding the root's copy at its start; the mutable accumulated tree's pin count fails."
			}
		]
	})
