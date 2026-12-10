import { assert } from "@bjornpagen/testing/assert"
/**
 * A containment's check probes its target once per distinct key a write names, never once per row it writes. The bound
 * from first principles: a statement's source rows name some set of target keys, and the law asks only that each
 * stands, so the check reads each distinct key once, one descent of the target's key index, whatever the number of
 * rows naming it; a probe per row is O(rows) descents where O(keys) suffice, 4,000 for one key (qti-pie's timeback:
 * a publish of 68,998 references probed each content target once or twice per reference).
 *
 * On PostgreSQL 19, over DistinctProbes (distinct-probes.fixtures.ts): S(g, n) contained by g in K(g, x), closed, a
 * target no key holds apart at g, so the rule judge probes it at COMMIT over every row the transaction wrote of S. Each
 * case writes K at `keys` units, then `rows` source rows by one INSERT spread over the units, and runs the checks as at
 * COMMIT; it counts K's index searches across the insert and the checks (pg_stat_get_xact_numscans, one per B-tree
 * descent). Counted, never timed. Its red, the probe as lowered at 997ed376: SELECT DISTINCT over the delta's terms
 * after its WHERE NOT EXISTS, so the anti-join probed K once per row, 64 searches for 64 rows at one key; with the
 * DISTINCT placed on the anti-join's left (lower/optimize/dedup/policy.ts placementTarget), once per key.
 *
 * Oracle: universal, the bound: each target's indexes are searched at most once per distinct key the rows name.
 *
 * Features: each case's shape, one row, many at one key, many at a few keys, each at its own key.
 */
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	type DistinctCase,
	distinctCases,
	distinctTemplate,
	searched
} from "#test/pg/laws/distinct-probes.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A case's feature: its rows and the distinct keys they name. */
type DistinctFeature = `${number} rows at ${number} keys`

const featureOf = (c: DistinctCase): DistinctFeature => `${c.rows} rows at ${c.keys} keys`

/**
 * A write's containment checks search each target's indexes at most once per distinct key its rows name.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aContainmentsCheckSearchesItsTargetAtMostOncePerDistinctKeyTheWriteNamesNeverOncePerRow =
	property.exhaust(
		finite((s) => s.draw(element(distinctCases))),
		{
			needs: { distinct: Substrate.rolledBack(distinctTemplate) },
			situations: Arr.map(distinctCases, featureOf) satisfies ReadonlyArray<
				Reached<DistinctFeature>
			>,
			check:
				({ distinct }, c) =>
				(drawn) =>
					Effect.gen(function* () {
						const { connection, value } = yield* distinct
						const counts = yield* searched(value, connection, drawn)
						assert.ok(
							Arr.every(counts, (t) => t.searches <= drawn.keys),
							`${featureOf(drawn)}: ${Arr.join(
								Arr.map(counts, (t) => `${t.target} searched ${String(t.searches)} times`),
								"; "
							)}, past one search per distinct key, ${String(drawn.keys)}`
						)
						c.note(featureOf(drawn))
					}),
			oracle: {
				kind: "universal",
				name: "bound: each target's indexes are searched at most once per distinct key the written rows name"
			},
			box: "five shapes of one INSERT of 1 to 4,096 source rows over 1 to 256 keys, into a closed target the judge probes",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/lower/optimize/dedup/policy.ts",
					original:
						'\tnode.kind === "SemiJoin" || node.kind === "AntiJoin" ? node.left : undefined\n',
					replacement: "\tundefined\n",
					why: "A duplicate elimination owed on an anti-join sits on the anti-join again, after its NOT EXISTS: the judge's probe of K descends once per written row, 64 for 64 rows at one key; the property fails."
				}
			]
		}
	)
