/**
 * A region of stored relations read at a key set is read at each key along its chain from the key (lower/shapes/share/
 * keyed.ts KeyedLowering body, share/sites.ts regionChain): the key placed inside the region as its restriction, so its
 * chain leads with the relation the key binds wholly, one seek, and reads the rest at the key, each a seek of its
 * declared-key prefix. A join of Keyed at its key k and Ranged at (k, y), read below at the key set of the holders a
 * parameter names, was lowered whole, its chain from its root, Ranged read whole and fenced, then filtered at the key
 * outside, where PostgreSQL moved the key into Keyed alone: every Ranged row read at each key. The bound, from first
 * principles: the holder's row at each rule, the key's Keyed row and its Ranged rows, each a seek, O(log n) however many
 * keys the store holds.
 *
 * On PostgreSQL 19 (region-at-keys.fixtures.ts): a few keys, each its Keyed row, its Ranged rows and its holder; the
 * read at holder 1; then a few hundred keys more.
 *
 * Oracle: the plan laws over the read under its carried advice (test/support/advice.ts), and the bound, the read's
 * scans, explained with ANALYZE, read at most twice the rows its key reaches, beside a few keys and beside a few hundred,
 * in any pg_class state.
 *
 * Features: each pg_class state.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type RegionAtKeysFeature,
	regionAtKeysGen,
	regionAtKeysTemplate,
	runRegionAtKeys
} from "#test/pg/lower-shapes/region-at-keys.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A region of stored relations read at a key set seeks each relation at the key, however many keys stand beside it. */
export const aRegionOfStoredRelationsReadAtAKeySetSeeksEachRelationAtTheKey = property.explore(
	regionAtKeysGen,
	{
		needs: { stored: Substrate.rolledBack(regionAtKeysTemplate) },
		situations: [
			"its tables never vacuumed",
			"its tables counted empty",
			"its tables analyzed",
			"its tables skewed",
			"its tables large"
		] satisfies ReadonlyArray<Reached<RegionAtKeysFeature>>,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { connection, value } = yield* stored
					yield* runRegionAtKeys(value.installed, connection, drawn, c)
				}),
		oracle: {
			kind: "universal",
			name: "the plan laws under the read's carried advice; and the bound, the read's scans read at most twice the rows its key reaches, beside a few keys and a few hundred more, in any pg_class state"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/share/keyed.ts",
				original:
					"\t\t\t\t\t\trestrictsInside(node)\n\t\t\t\t\t\t\t? new Map([[node, equalities], ...placed.restricted])\n\t\t\t\t\t\t\t: placed.restricted\n",
				replacement: "\t\t\t\t\t\tnew Map()\n",
				why: "The node read at a key set is lowered whole and filtered at the key outside, as before: the region's chain from its root reads Ranged whole, fenced, at each key, every Ranged row, past the bound."
			}
		]
	}
)
