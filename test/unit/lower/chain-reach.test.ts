/**
 * A region's chain (lower/optimize/cte-policy chainSteps) never reads a fan-out beside rows its equalities relate it to
 * only through a later step: after its first step that may read more than one row, each step is a key or reaches a
 * fan-out before it, and another fan-out starts only once the first's component is read (extendedChain's reach). Read
 * otherwise, a package's files then a text's slots beside each, then each slot's target probed per pair, makes
 * (files) × (slots) descents where each is at most one of them (qti-pie's Timeback reply, slots in no unit).
 *
 * The box: three or four stored relations, each binding two or three of the variables o, a, b, c, d, the first o, each
 * declaring a key of its first columns, written in any order, each holding up to six rows of values 0 to 2; the chain
 * read at o = 0. Oracle (universal, by enumeration): the chain's nested loop, its first step once and each later step
 * once for each row of the join of the steps before it, makes at most its steps times the product, over the region's
 * components (relations its equalities relate outside its constants: o and every class of a relation keyed at them),
 * of the rows of the largest join of relations of the component its equalities connect.
 *
 * Features: two fan-outs a later step equates (main's chain crossed them), a key read at the outside value, a region of
 * two components, a chain that stops short of the region.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case as CaseOf, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { statedFieldName } from "#compiler/core/field-name.ts"
import { chainSteps } from "#compiler/lower/optimize/cte-policy/index.ts"
import {
	caseGen,
	descentsOf,
	type Feature,
	featuresOf,
	regionOf,
	rowsAtMost,
	stepRelations,
	wholeOrderExists
} from "#test/unit/lower/chain-reach.fixtures.ts"

/** A region's chain makes descents linear in its connected joins' rows: no fan-out read beside one it reaches only later. */
export const aRegionsChainReadsNoFanOutBesideOneItReachesOnlyThroughALaterStep = property.explore(
	caseGen,
	{
		needs: {},
		situations: [
			"two fan-outs a later step equates",
			"a key read at the outside value",
			"a region of two components",
			"a chain that stops"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, seen: CaseOf<Feature>) => (c) =>
			Effect.sync(() => {
				const { region, relationOf } = regionOf(c)
				const steps = chainSteps(region, region.occurrences, [statedFieldName("o")])
				const read = stepRelations(steps, relationOf)
				const descents = descentsOf(read)
				const bound = rowsAtMost(c.relations)
				assert.ok(
					descents <= Math.max(1, read.length) * bound,
					`${Formatter.format(c)}: the chain ${Arr.join(
						Arr.map(read, (r) => Arr.join(r.binds, "")),
						", "
					)} made ${String(descents)} descents, past ${String(read.length)} × ${String(bound)}`
				)
				assert.ok(
					steps.length === c.relations.length || !wholeOrderExists(c.relations),
					`${Formatter.format(c)}: the chain stops after ${String(steps.length)} of ${String(c.relations.length)} relations, where some order reads them all`
				)
				for (const feature of featuresOf(c, steps.length)) {
					seen.note(feature)
				}
			}),
		oracle: {
			kind: "universal",
			name: "a chain's descents are at most its steps times the product over components of the largest connected join's rows"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/lower/chain-reach.test.ts#aRegionsChainReadsNoFanOutBesideOneItReachesOnlyThroughALaterStep@small-stack:-:1.1.3.1.3.0.0.0.1.0.2.2.3.2.0.0.0.2.0.0.1.0.1.0.0.2.2.1.1.1.2.3.0.2.0.0.2.1.0.2.2.0.0.0"
				),
				reason:
					"a key read at o binding b, then a fan-out at (o, b), then a fan-out at o alone read beside each of its rows, then a key relating the two: 14 descents past 4 × 3 (red at main 26452216, lane CHAIN-CROSS-APART)",
				since: "2026-12-11"
			}
		],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
				original: '\t\t\t\t: ordered.filter((c) => c.bound.rank === "key" || reaches(s, c.o))\n',
				replacement: "\t\t\t\t: ordered\n",
				why: "After the first fan-out every candidate is admitted, reaching or not: a fan-out read at the outside value alone is placed beside the one before it and a later key relates them, a product of the two (main's chain: a constant, then two fan-outs, then the key)."
			},
			{
				file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
				original:
					'\t\t\treturn grow(placed(s, first.o, first, first.bound.rank === "key" && !reaches(s, first.o)))\n',
				replacement: "\t\t\treturn grow(placed(s, first.o, first, false))\n",
				why: "A key read at constants is a fan-out: a relation sharing only its variables reaches it, though each of them holds one value, and is read beside the fan-out before it."
			},
			{
				file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
				original: "\t\tif (s.fanned.length > 0 && s.pending.some((o) => apart(s, o))) {\n",
				replacement: "\t\tif (s.fanned.length < 0) {\n",
				why: "A new driver starts while its component's relations are pending: a fan-out read beside rows a later step relates it to."
			},
			{
				file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
				original: "\t\tfor (const driver of ordered) {\n",
				replacement: "\t\tfor (const driver of ordered.slice(0, 1)) {\n",
				why: "The first driver alone is tried: where it leaves a relation of its component that nothing placed reaches, the chain stops though another driver reads the whole region."
			}
		]
	}
)
