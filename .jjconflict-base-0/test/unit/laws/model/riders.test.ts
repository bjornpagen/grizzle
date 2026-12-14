/**
 * A containment riding a family's judged owner axis is held by the family's own rule where that rule states every pair
 * it carries (laws/model/plan.ts Riders, LawPlan `implied`): a provable check emits nothing, so it installs no rule of
 * its own, and its law joins the family rule's trigger, which refuses every state breaking it at the COMMIT. A rider
 * carrying no pair beyond the axis's key, every member's group in its owner's key, is stated by the holding axis's rule,
 * every member's group in an owner whose count is above 0; one carrying a copy no rule of the family states is judged by
 * its own rule, as a containment riding no axis is.
 *
 * The box, exhausted: Owner and its counted family Item, both mutable in one unit, so the holding axis is judged; with
 * the base rider, Item(owner) in Owner(owner), or none; and a copy rider, Item(owner, pv) in Owner(owner, v), or none.
 *
 * Oracle: specification, the riding rule restated: the model's rule triggers are the holding axis's, each copy rider's
 * own, and no other; the holding trigger lists the base rider's law beside the family's; every law of the theory is
 * discharged (laws/model/model.ts undischargedLaws), and no rider is held at every statement (`immediate`).
 *
 * Features: a base rider implied, a copy rider judged by itself, both, neither.
 */

import { assert, unorderedEqual } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { boolean, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import type { LawId } from "#compiler/core/ids.ts"
import { undischargedLaws } from "#compiler/laws/model/model.ts"
import {
	contained,
	counted,
	f,
	fin,
	mutable,
	on,
	relation,
	unit
} from "#test/support/fixtures/ir/desc.ts"
import { familyLaw, modelOf, ridingLaws } from "#test/support/unit/laws/model/natives.ts"

const features = [
	"a base rider implied",
	"a copy rider judged by itself",
	"both riders",
	"no rider"
] as const

type Feature = (typeof features)[number]

/** Owner and its counted family Item, both mutable in unit P, with the riders the case states. */
const schemaOf = (base: boolean, copy: boolean) => ({
	name: "Riders",
	relations: [
		relation("Owner", { owner: f.bigint, v: f.bigint, n: f.drawn }, ["owner"]),
		relation(
			"Item",
			{ owner: f.bigint, k: f.bigint, ...(copy ? { pv: f.accumulated(f.bigint, 0n) } : {}) },
			["owner", "k"]
		)
	],
	statements: [
		counted(on("Item", ["owner"]), fin("Owner", "n")),
		...(base ? [contained(on("Item", ["owner"]), on("Owner", ["owner"]))] : []),
		...(copy ? [contained(on("Item", ["owner", "pv"]), on("Owner", ["owner", "v"]))] : []),
		unit("P", { owner: f.bigint }),
		mutable("Owner"),
		mutable("Item")
	],
	bases: [] as const
})

/** A containment riding a judged owner axis whose pairs the family's rule states installs no rule of its own. */
export const aContainmentRidingAJudgedOwnerAxisWhosePairsTheFamilysRuleStatesInstallsNoRuleOfItsOwn =
	property.exhaust(
		finite((s) => ({ base: s.draw(boolean), copy: s.draw(boolean) })),
		{
			needs: {},
			box: "a mutable owner's counted family, with the base rider or none and a copy rider or none",
			situations: features satisfies ReadonlyArray<Reached<Feature>>,
			check: (_, c: Case<Feature>) => (s) =>
				Effect.sync(() => {
					c.note(
						s.base && s.copy
							? "both riders"
							: s.base
								? "a base rider implied"
								: s.copy
									? "a copy rider judged by itself"
									: "no rider"
					)
					const model = modelOf(schemaOf(s.base, s.copy))
					const family = familyLaw(model, { owner: "Owner", count: "n" })
					const riders = ridingLaws(model, "owner")
					const copies = Arr.filter(riders, (law) =>
						Arr.some(
							model.theory.laws,
							(l) => l.id === law && l.detail.kind === "containment" && l.detail.pairs.length > 1
						)
					)
					const bases = Arr.filter(riders, (law) => !Arr.contains(copies, law))
					assert.equal(riders.length, Number(s.base) + Number(s.copy), "each stated rider rides")
					const triggers = Arr.map(model.rules, (r) => r.law.id)
					unorderedEqual<LawId>(
						triggers,
						[family, ...copies],
						"the holding axis's rule and each copy rider's own, no rule for a rider the family's rule states"
					)
					const holding = Arr.filter(model.rules, (r) => r.law.id === family)
					assert.deepEqual(
						Arr.flatMap(holding, (r) => r.implied),
						bases,
						"the holding rule discharges the base rider beside the family's law"
					)
					assert.deepEqual(undischargedLaws(model), [], "every law is discharged")
					assert.ok(
						Arr.every(riders, (law) => !model.immediate.has(law)),
						"no rider is held at every statement: the family's rule holds it at the COMMIT"
					)
				}),
			oracle: {
				kind: "specification",
				name: "the riding rule: a rider whose every pair a judged family rule states is that rule's, and no rider is held at every statement"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/laws/model/plan.ts",
					original: '\t\t\t\t\tif (riding.kind === "implied") {\n',
					replacement: "\t\t\t\t\tif (false) {\n",
					why: "Every rider of a judged axis is judged by its own rule beside the family's: the base rider's probes repeat the holding rule's at every write that touches Item or Owner."
				},
				{
					file: "packages/engine/src/laws/model/model.ts",
					original: "\t\tfor (const law of [r.law.id, ...r.implied]) {\n",
					replacement: "\t\tfor (const law of [r.law.id]) {\n",
					why: "An implied rider is listed by no rule: nothing discharges it, and the installation refuses the schema as holding a law nothing holds."
				}
			]
		}
	)
