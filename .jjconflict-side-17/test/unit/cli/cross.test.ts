import { assert } from "@bjornpagen/testing/assert"
import { array, element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Result } from "effect"
import { layerRenames } from "#cli/cross.ts"

const layers = ["History", "Lists"] as const
const destinations = ["TimebackStored", "TimebackLists"] as const

/** Exhaust a repeated source in every position, including declarations separated by another layer. */
export const eachLayerHasOneDestination = property.exhaust(
	finite(
		array((s) => ({ from: s.draw(element(layers)), to: s.draw(element(destinations)) }), {
			min: 0,
			max: layers.length + 1
		})
	),
	{
		box: "all sequences of C4 layer renames through one more declaration than source layers",
		needs: {},
		situations: [],
		check: () => (pairs) =>
			Effect.sync(() => {
				const conflict = Arr.some(pairs, (a) =>
					Arr.some(pairs, (b) => a.from === b.from && a.to !== b.to)
				)
				const result = layerRenames(pairs)
				assert.equal(Result.isFailure(result), conflict)
				if (Result.isFailure(result)) {
					assert.equal(result.failure.reason._tag, "CrossSourceUnfit")
					return
				}
				assert.equal(result.success.length, new Set(Arr.map(pairs, (p) => p.from)).size)
				for (const pair of pairs) {
					assert.ok(Arr.some(result.success, (p) => p.from === pair.from && p.to === pair.to))
				}
			}),
		oracle: { kind: "specification", name: "equal source layers imply equal destination layers" },
		kept: [],
		kills: [
			{
				file: "packages/cli/src/cross.ts",
				original: "prior.to !== rename.to",
				replacement: "prior.to === rename.to",
				why: "A conflicting destination would replace a layer's first destination."
			}
		]
	}
)
