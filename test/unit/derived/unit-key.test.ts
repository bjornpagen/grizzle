/**
 * A stored relation's table is keyed by its unit's fields first, so its upkeep's delete at a unit and every read of it at
 * one is a range of its primary key's index (analysis/derived/analyze.ts StoredPrimaryKey); where no proven key holds the
 * unit's fields, that key is the unit's fields and then its narrowest key's others, a superkey of a column set no other
 * key's layout reads. The settled decision on keys refuses at compile a key whose entry in any order could pass
 * PostgreSQL's B-tree limit, so a superkey is laid out on its own: one that fits is installed, and one past the limit
 * keeps the relation live, its readers reading its definition (DerivedRefusal `unitKey`), where it was installed and the
 * first wide row its upkeep wrote failed with 54000.
 *
 * The box is unit-key.fixtures.ts: R in the unit of a shelf, a text of 300 to 2,100 bytes, keyed by a text y of 300 to
 * 2,100 bytes too, and Shelved, R's rows by their shelf and y, whose one proven key is y.
 *
 * The oracle is PostgreSQL's B-tree entry restated as arithmetic: stored with the superkey (shelf, y) exactly where an
 * entry of the two texts fits BTMaxItemSize, live for its table otherwise.
 *
 * Features: stored with its superkey, and live for it.
 */

import { assert, assertVariant, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { succeeded } from "#test/support/assert.ts"
import { compiledOf } from "#test/support/unit/analysis/theory/rule-query.fixtures.ts"
import {
	shelvedName,
	superkeyFits,
	unitKeyCaseGen,
	unitKeySchemaOf
} from "#test/unit/derived/unit-key.fixtures.ts"

type UnitKeyFeature = "stored with its superkey" | "live for its superkey"

/** A stored relation keyed by a superkey of its unit is stored exactly where that superkey's index entry fits. */
export const aStoredRelationsUnitLedSuperkeyIsInstalledExactlyWhereItsIndexEntryFitsTheBtreeLimit =
	property.exhaust(finite(unitKeyCaseGen), {
		needs: {},
		situations: ["stored with its superkey", "live for its superkey"] satisfies ReadonlyArray<
			Reached<UnitKeyFeature>
		>,
		check: (_, c: Case<UnitKeyFeature>) => (k) =>
			Effect.sync(() => {
				const artifacts = succeeded(
					compiledOf(unitKeySchemaOf(k)),
					"every schema of the box compiles"
				)
				const holding = defined(artifacts.laws.checked.holding(shelvedName), "Shelved's holding")
				if (superkeyFits(k)) {
					assertVariant(holding, "kind", "stored", Formatter.format(k))
					assert.deepEqual(
						Arr.map(holding.relation.primary.fields, (f): string => f.name),
						["shelf", "y"],
						"its primary key is the shelf and then its key y"
					)
					c.note("stored with its superkey")
					return
				}
				assertVariant(holding, "kind", "live", Formatter.format(k))
				const { why } = holding
				assertVariant(why, "kind", "unrepresentable", "live for its table")
				const reason = why.refusal
				assertVariant(reason, "_tag", "DerivedRefused", "a derived refusal")
				assert.equal(reason.cause.kind, "unitKey", "its unit-led superkey")
				c.note("live for its superkey")
			}),
		oracle: {
			kind: "specification",
			name: "PostgreSQL's B-tree entry over two texts at their longest (index_form_tuple), within BTMaxItemSize"
		},
		box: "a shelf text and a key text of 300 to 2,100 bytes each, in steps of 300",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/derived/analyze.ts",
				original: "\tconst layout = derivedKeyLayout(mapNonEmpty(fields, column))\n",
				replacement: "\tconst layout = derivedKeyLayout(mapNonEmpty(narrowest.fields, column))\n",
				why: "A superkey laid out as the key it extends: its table keyed by a shelf and a y whose entry passes the B-tree limit, so the first wide row its upkeep writes fails with 54000."
			}
		]
	})
