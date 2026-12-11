/**
 * A region that joins a fold by its grouping columns reads it at the key set its other reads give it
 * (lower/shapes/share/keys.ts, magic sets; share/keyed.ts KeyedLowering): for each key of a DISTINCT key set, the fold
 * of that key alone, LATERAL, the key restricted below the aggregate, where the index the workload requests on it reads
 * one group's rows. On PostgreSQL 19, over learning-commons' crosswalk (fold-probe.fixtures.ts): the pairs of one standard, each
 * with how many components support each of its ends, two occurrences of one fold of Supports by its standard. A grouped
 * derived table is never flattened, so the join of a whole fold stays above its aggregate, which then folds every
 * standard's supports twice for each read (edullm materialized it: 100 ms counting against 0.1 to 1 ms stored).
 */
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type FoldProbeFeature,
	foldProbeGen,
	foldProbeTemplate,
	runFoldProbe
} from "#test/pg/lower-shapes/fold-probe.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A read that joins a fold by its keys reads each count from its own standard's supports, so its work is the pairs it
 * delivers, never every standard stored, with statistics or none; the pairs stored, or derived from the supports, each
 * derivation read at the asked standard by the two arms of the read's disjunction (keys.ts disjunctionAt), the state's
 * and the hub's, the fold's key set at the values the arms hold its occurrences' ends at.
 *
 * Its budget, measured:
 *
 * @limitKind measured
 * @owner test/pg/lower-shapes/fold-probe.test.ts, this property's search
 * @unit cases of its floor stream
 * @scope one search of this property in one run; the steered phase's cases, its cap, run only while a required
 *   situation is pending
 * @evidence `TEST_SEED=2219874524 node_modules/.bin/toolchain-test kills test/pg/lower-shapes/fold-probe.test.ts`, among the kills
 *   of the suites whose kills quote share/keys.ts, at this budget, each kill's verdict printed with where its witnesses
 *   went red (a local print), in ~/.cache/grizzle/S-PUSH-tmp/cw-g/kills.log
 * @observed 2026-12-09, 05:02 to 05:11 UTC
 * @environment metis-box, Ubuntu 26.04.1 on arm64, 64 cores and 494 GiB at load 174 to 259; PostgreSQL 19.0; Node
 *   26.13.1; grizzle at a2294fde with lane S-PUSH's piece 2 and crosswalk, vendor/toolchain at 23ecf7a
 * @workload each declared kill applied alone and judged on the property's witnesses: its kept cases, its floor stream
 *   and its steered phase, which no run seed moves
 * @result its 5 kills went red on its floor stream (seed 0xb5da8d12), at case 0, case 0, case 1, case 1 and case 1, in
 *   the order it declares them
 * @decision the least floor stream that holds case 1: 2; no headroom: a kill its witnesses stop killing fails the kill
 *   gate, which measures it again
 * @revalidate a change of its space, situations, kept cases or kills, of its label (the floor stream's seed), or of the
 *   runner's floor rule
 */
export const aReadThatJoinsAFoldByItsKeysFoldsEachBindingsGroupAloneSoItsWorkIsThePairsItDeliversNotTheStandardsStored =
	property.explore(foldProbeGen, {
		needs: { stored: Substrate.rolledBack(foldProbeTemplate) },
		situations: [
			"a state asked",
			"a hub asked",
			"the counts matched first",
			"the pairs derived"
		] satisfies ReadonlyArray<FoldProbeFeature>,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.flatMap(stored, ({ connection, value }) =>
					runFoldProbe(value.installed, connection, drawn, c)
				),
		oracle: {
			kind: "universal",
			name: "the host's pairs of the asked standard with each end's count of supports, and bound: the read's scans of Supports read, over every loop, at most the supports of its delivered pairs' ends and, where the pairs are derived, 18 times the asked standard's supports, its three derivations of them, each two arms reading the asked standard's supports and both of each of their components"
		},
		budget: { floor: 2, steered: 200 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original: '\t\t\t\treturn fixed.kind === "keys" ? fixed : disjunctionAt(reader)\n',
				replacement: "\t\t\t\treturn fixed\n",
				why: "A filter's disjunction of the call's values seeds no key set: the pairs whose state or hub is the asked standard key nothing, the fold of every standard's supports is computed whole, and the read's scans of Supports read all of them."
			},
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original: "\treturn isNonEmpty(common) ? narrowedTo(common, keyed) : armsOf(keyed)\n",
				replacement: "\treturn isNonEmpty(common) ? narrowedTo(common, keyed) : whole\n",
				why: "Key sets with no column in common are computed whole: the derived pairs read at the disjunction's two arms, the state's and the hub's, are derived from every standard's supports."
			},
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original: "\t\tconst valued = valuesAlone(above)\n",
				replacement: "\t\tconst valued = undefined\n",
				why: "An arm the statement's values alone hold is read as a key source's rows, not as the values: no variable of the derived pairs is fixed at the asked standard, the fold's occurrences joined by their ends key nothing, and its every standard's supports are folded."
			},
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original: "\t\t\t\t\t\tatom.bindings.some((b) => fixed.some((f) => f.slot === b.slot))\n",
				replacement: "\t\t\t\t\t\tfalse\n",
				why: "An occurrence bound at a slot the statement's values fix is not held at them: the supports of the asked standard, which the derived pairs read, seed no key set of the fold's, which is computed whole."
			},
			{
				file: "packages/engine/src/lower/shapes/share/keyed.ts",
				original:
					'\t\t\t\tsetOperation("UNION", [at(keys.arms[0]), at(keys.arms[1]), ...keys.arms.slice(2).map(at)])\n',
				replacement: '\t\t\t\tsetOperation("UNION", [at(keys.arms[0]), at(keys.arms[0])])\n',
				why: "A node held at arms reads its first arm alone: the pairs at the disjunction's other end are lost, and the read of a hub's crosswalk, or a state's, answers fewer pairs than the host's."
			}
		]
	})
