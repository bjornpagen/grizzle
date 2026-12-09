/**
 * namedLaws(refused) (runtime/law-entry.ts, public on @bjornpagen/grizzle/runtime) names every law a refusal holds,
 * each once, in the refusal's order: an `every`, `first` or `some` refusal's laws as it lists them, and an `above`
 * refusal's laws of the levels above first, then, where its `own` is `every`, its own.
 *
 * - **Property:** over drawn refusals of every kind and every `own` (constructors.fixtures.ts refusedGen), each list of
 *   one law or more and a `some` of two or more, namedLaws gives exactly the refusal's lists joined in that order.
 * - **Oracle:** specification: the refusal's shape (types/changeset BrokenLaws), its lists read by their own keys.
 * - **Features:** each kind, and each `own` of an `above` refusal.
 */

import * as gRuntime from "@bjornpagen/grizzle/runtime"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { refusedGen } from "#test/unit/adapter/constructors.fixtures.ts"

type NamedFeature =
	| "every"
	| "first"
	| "some"
	| "above, own every"
	| "above, own none"
	| "above, own unjudged"

/** namedLaws names exactly the laws a refusal holds, the levels above first, each once, in the refusal's order. */
export const namedLawsNamesExactlyTheLawsARefusalHoldsTheLevelsAboveFirstEachOnceInTheRefusalsOrder =
	property.explore(refusedGen, {
		needs: {},
		budget: { floor: 64, steered: 16 },
		situations: [
			"every",
			"first",
			"some",
			"above, own every",
			"above, own none",
			"above, own unjudged"
		] satisfies ReadonlyArray<Reached<NamedFeature>>,
		check: (_, k: Case<NamedFeature>) => (refused) =>
			Effect.sync(() => {
				switch (refused.kind) {
					case "every":
					case "first":
					case "some":
						k.note(refused.kind)
						assert.deepEqual(
							gRuntime.namedLaws(refused),
							refused.laws,
							"its own laws as it lists them"
						)
						return
					case "above":
						k.note(`above, own ${refused.own}`)
						assert.deepEqual(
							gRuntime.namedLaws(refused),
							refused.own === "every" ? [...refused.above, ...refused.laws] : refused.above,
							"its laws of the levels above, then its own where it judged them"
						)
						return
				}
			}),
		oracle: {
			kind: "specification",
			name: "a refusal's shape (types/changeset BrokenLaws), each of its lists read by its own key"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/runtime/law-entry.ts",
				original: 'refused.own === "every" ? [...refused.above, ...refused.laws] : refused.above',
				replacement: "refused.above",
				why: "namedLaws leaves out an above refusal's own laws where the host judged them, so a refusal names fewer laws than it holds."
			},
			{
				file: "packages/engine/src/runtime/law-entry.ts",
				original: '\t\tcase "some":\n\t\t\treturn refused.laws\n',
				replacement: '\t\tcase "some":\n\t\t\treturn [refused.laws[0]]\n',
				why: "namedLaws names only the first of a refusal's own laws, so a CHECK of several rules names one."
			}
		]
	})
