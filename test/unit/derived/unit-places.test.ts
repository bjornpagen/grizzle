/**
 * A rule delivers its unit at every head field that holds the unit's variable, a set, and a union of rules at the fields
 * every rule delivers it at (analysis/theory/unit.ts Place, joinedDelivery), so where a derived relation's rows are kept
 * never depends on the order a head states its fields in.
 *
 * The box is every case of unit-places.fixtures.ts: a derived union of item references in a package's unit, its own
 * rule naming its package at `package` and at a second field, `itemPackage` or `zPackage` (sorting before `package` or
 * after it), that second field stated first in its head or last, beside a rule of the references to other packages
 * that names its package at `package` alone, before it or after it, or alone (qti-pie's item references, its own
 * package at itemPackage and package, other packages' items at package alone).
 *
 * The oracle is the rule restated: every rule delivers the package at `package`, so in every case the relation is
 * stored in the package's unit at `package`, the field the unit's holders name there, whatever other field
 * a head also names the package at.
 *
 * Features: each case's second field, its order and its arms.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import { succeeded } from "#test/support/assert.ts"
import { compiledOf } from "#test/support/unit/analysis/theory/rule-query.fixtures.ts"
import {
	holdingOf,
	holdingStated,
	placesCase,
	placesSchemaOf
} from "#test/unit/derived/unit-places.fixtures.ts"

type PlacesFeature =
	| `second ${"itemPackage" | "zPackage"} ${"first" | "last"}`
	| `arms ${"own" | "own, other" | "other, own"}`

/**
 * A derived union whose rules name its unit's variable at several head fields is stored at the fields every rule
 * delivers it at, whatever order each head states them in.
 */
export const aRuleDeliversItsUnitAtEveryHeadFieldHoldingItsVariableSoWhereADerivedRelationIsKeptNeverDependsOnItsHeadsFieldOrder =
	property.exhaust(finite(placesCase), {
		needs: {},
		situations: [
			"second itemPackage first",
			"second itemPackage last",
			"second zPackage first",
			"second zPackage last",
			"arms own",
			"arms own, other",
			"arms other, own"
		] satisfies ReadonlyArray<Reached<PlacesFeature>>,
		check: (_, c: Case<PlacesFeature>) => (drawn) =>
			Effect.sync(() => {
				c.note(`second ${drawn.second} ${drawn.order}`)
				c.note(`arms ${drawn.arms}`)
				const artifacts = succeeded(
					compiledOf(placesSchemaOf(drawn)),
					"every schema of the box compiles"
				)
				assert.deepEqual(holdingStated(artifacts), holdingOf, Formatter.format(drawn))
			}),
		oracle: {
			kind: "specification",
			name: "the rule restated (unit-places.fixtures.ts holdingOf): every rule delivers the package at package, so the union is stored in the package's unit at package"
		},
		box: "a union of item references, its own rule naming its package at package and a second field sorting before or after it, stated first or last, beside another rule naming it at package alone or alone",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/unit.ts",
				original: "\t\tconst fields = headFieldsOf(r, vs)\n",
				replacement: "\t\tconst fields = headFieldsOf(r, vs).slice(0, 1)\n",
				why: "A rule delivered at one head field of its unit's variable alone: the own rule delivers at itemPackage, the other rule at package, so the union is judged hidden and goes live, as qti-pie's item references did."
			},
			{
				file: "packages/engine/src/analysis/theory/unit.ts",
				original:
					"\t\tcombineAll([mapInput(compareBooleans, (f: string) => f !== named), compareStrings])\n",
				replacement: "\t\tcompareStrings\n",
				why: "A place's table field the first in name order: the own rule alone keeps its table at itemPackage where the holders name package, a key no proven key of the relation holds."
			}
		]
	})
