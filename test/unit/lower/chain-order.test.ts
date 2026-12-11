/**
 * A region's chain (lower/optimize/cte-policy chainSteps, keyedRegionChain, rootChain) follows what each of its
 * steps reads: a source correlated to another occurrence's column, or reading a variable of the region, is a step only
 * after the occurrence it reads and the steps that bind the variables, the lead among them (readsChained). A chain
 * that led with such a source would plan its seek, and the indexes it requests, at an order no statement can read: the
 * source's LATERAL derived table read before the row it correlates to.
 *
 * The box: a stored relation R0 (p0, k, p1) under each of three primary keys, beside a take of one row of a closed K1
 * correlated to one of R0's columns, the take binding R0's p0 and its k or a variable of its own, written lead first or
 * take first, its chain started at nothing, p0 or k, and from its root. Oracle: the order restated over the region's
 * outer reads (a specification). Features: the take chained after R0, the take written first, a chain the take would
 * lead if its correlation were not read.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case as CaseOf, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { statedFieldName } from "#compiler/core/field-name.ts"
import { chainSteps, type ChainStep, rootChain } from "#compiler/lower/optimize/cte-policy/index.ts"
import {
	caseGen,
	type Feature,
	misplaced,
	regionOf
} from "#test/unit/lower/chain-order.fixtures.ts"

/** A region's chain steps each after what it reads, its lead among them. */
export const aRegionsChainStepsEachAfterWhatItReadsItsLeadAmongThem = property.exhaust(
	finite(caseGen),
	{
		needs: {},
		situations: [
			"a take chained after the occurrence it reads",
			"the take written first",
			"a chain the take would lead"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, seen: CaseOf<Feature>) => (c) =>
			Effect.sync(() => {
				const region = regionOf(c)
				const chains: ReadonlyArray<
					readonly [string, ReadonlyArray<ChainStep>, ReadonlyArray<string>]
				> = [
					[
						"chainSteps",
						chainSteps(
							region,
							region.occurrences,
							Arr.map(c.bound, (b) => statedFieldName(b))
						),
						c.bound
					],
					["rootChain", rootChain(region, region.occurrences) ?? [], []]
				]
				for (const [name, steps, bound] of chains) {
					const wrong = misplaced(region, steps, bound)
					assert.equal(
						wrong?.occurrence.source.id,
						undefined,
						`${name} reads each step after what it reads: ${Formatter.format(c)}`
					)
					if (steps.length > 1 && steps[0]?.occurrence.source.kind === "Base") {
						seen.note("a take chained after the occurrence it reads")
					}
				}
				if (c.takeFirst) {
					seen.note("the take written first")
				}
				if (c.reads === "p1" && c.key.length === 2 && c.taken === "k") {
					seen.note("a chain the take would lead")
				}
			}),
		oracle: {
			kind: "specification",
			name: "each step's outer reads of the region name only variables and sources the steps before it bind"
		},
		box: "R0 under three primary keys beside a take of K1 correlated to one of its columns, either written order, the chain started at nothing, p0, k or its root",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
				original: "\t\t.find((o) => readsChained(region, o, held, []))",
				replacement: "\t\t.find(() => true)",
				why: "rootChain leads with the region's first root whatever it reads: the take correlated to R0's p1, R0 keyed by (p0, k), leads R0; the search fails."
			},
			{
				file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
				original: "\t\t\tif (!readsChained(region, o, at.bound, chained)) {",
				replacement: "\t\t\tif (chained.length < 0) {",
				why: "A step is chosen whatever it reads of the region, so the take is bound before R0 where it ranks ahead; the search fails."
			}
		]
	}
)
