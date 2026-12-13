/**
 * A count of the distinct items a facet's tests reference reads each item's row, and tests the call's bound of it, once
 * for each distinct item, never once for each reference: the region whose duplicate elimination is owed on the items'
 * keys and titles reads its prefix, the facet's tests and their references, grouped by the item's key, and the item's
 * row at that key after it (lower/optimize/dedup/prefix.ts). The bound from first principles: r references of
 * t tests naming d items cost O(t + r) to walk to the items' keys and O(d) probes of the items' rows and of each
 * clause's test, where reading the rows before the DISTINCT costs O(r) of each. qti-pie's Timeback
 * filterItemFacetCountOf read 34,931 references of 7,606 items, each item's LiveEntry row and every clause once a
 * reference, about 1.57M buffers where 0.42M suffice.
 *
 * On PostgreSQL 19, DistinctPrefix (distinct-prefix.fixtures.ts): d items of the kind the count reads, each referenced
 * by 2 to 12 of t tests of one facet, every ninth holding no row, three times as many of the kind no test
 * references and as many of another kind, Item keyed by its kind first as Timeback's LiveEntry is, a bound on the title
 * or none, the tables in each pg_class state (test/support/advice.ts PgClassState), the count run as the reader serves
 * it with no advice in force.
 *
 * Oracle: specification, the rules over the stored rows (distinct-prefix.fixtures.ts `expected`): the count counts each
 * listed item whose title passes the bound, or each where none is sent; and every read of Item in its plan is looped at
 * most d times and reads at most d rows, never the kind's items the tests reference none of: the grouped items drive
 * the probes of Item, which a read of the kind's range would not (lower/optimize/cte-policy leadOf, a grouping's lead
 * its input's).
 *
 * Features: each pg_class state; a bound sent and none; few tests and many.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	distinctPrefixTemplate,
	type PrefixFeature,
	prefixGen,
	runPrefix
} from "#test/pg/lower-shapes/distinct-prefix.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

const situations = [
	"its tables never vacuumed",
	"its tables counted empty",
	"its tables analyzed",
	"its tables skewed",
	"its tables large",
	"a bound sent",
	"no bound sent",
	"few tests",
	"many tests"
] as const satisfies ReadonlyArray<Reached<PrefixFeature>>

/** A count of a facet's referenced items reads each item's row once per distinct item, never once per reference. */
export const aCountOfReferencedItemsReadsEachItemOncePerDistinctItemNeverOncePerReference =
	property.explore(prefixGen, {
		needs: { stored: Substrate.rolledBack(distinctPrefixTemplate) },
		situations,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { connection, value } = yield* stored
					yield* runPrefix(value.installed, connection, drawn, c)
				}),
		oracle: {
			kind: "specification",
			name: "the rules over the stored rows: the listed items whose title passes the bound, counted; each read of Item looped at most once per distinct referenced item, with no advice in force, in any pg_class state"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/demand/phases.ts",
				original: "\tprunePass,\n\tdistinctPrefixPass,\n",
				replacement: "\tprunePass,\n",
				why: "No region's prefix is grouped: the count's DISTINCT sits over the whole region, after each reference's probe of Item and each test of its bound, Item read once a reference."
			},
			{
				file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
				original: '\t\tcase "Step":\n\t\tcase "Group":\n\t\t\treturn leadOf(node.input)\n',
				replacement:
					'\t\tcase "Step":\n\t\t\treturn leadOf(node.input)\n\t\tcase "Group":\n\t\t\treturn undefined\n',
				why: "A grouping bounds no read: the existence test of Item by the grouped items is driven from Item's kind range, every item of the kind read and tested against the group, past the referenced items."
			},
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original: "\t\t\t!driving.has(node) &&\n",
				replacement: "",
				why: "The grouping that drives the semi-join is computed at the key set of its readers' values, Item's kind range read whole first and the grouping computed at each item of it."
			}
		]
	})
