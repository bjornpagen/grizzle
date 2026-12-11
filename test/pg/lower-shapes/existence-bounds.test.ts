/**
 * An existence test reads its right side at its left side's values in one of two forms, each bounded where the other is
 * not (lower/optimize/cte-policy rightAtLeft `at`, lower/conservative/semi-join/exists.ts existenceTest). A right side
 * that holds no set at a left row (cte-policy holdsAtRow), one stored relation read by its key or a fold of one, is
 * probed per left row, a subplan PostgreSQL runs for each row the left side's reader reads, so a take of a queue's head
 * stops at it: on den's fan-out, 38 buffers in 0.39 ms, where the left side held whole as a set read every entry of the
 * queue, about 9,000 buffers in 36 ms; and a fold of one stored relation tested at pairs of keys searches its index once
 * per pair. A right side that holds a set, a fold over a region of two stored relations, is read once at the left
 * side's keys (atLeftKeys), its key columns' tuple among the DISTINCT tuples the left side holds (context.ts
 * restrictedBy), so an index on them is searched once per tuple, never at the cross product of each column's values:
 * 300 distinct pairs read 300 rows in 905 buffers where each column's own `= ANY` read 90,000 in 1,377.
 *
 * On PostgreSQL 19, every table in each pg_class state (test/support/advice.ts PgClassState), each read as a served Db
 * of the full world runs it, under the advice it carries: three queues of 1,000 to 3,000 entries each, the first zero to
 * twenty of each served, and the head of the second asked; and 20 to 60 keys, a store of one to four facts at every
 * pair of two of them, each fact's item served, the pairs asked each key with itself and one to five keys with 0, which
 * the store lacks, tested against a fold of the store alone and a fold of the store's served facts.
 *
 * Oracle: the host's rows, and two bounds: the take's scans of the queue read at most its served entries and its head;
 * the pairs' scans of the store descend its index at most once for each pair asked and read at most the facts at them;
 * and the plan laws over each read's flight (test/support/advice.ts servedRun).
 *
 * Features: a head first in its queue and after served entries; one pair the store lacks and several; a fold probed at
 * each pair and one read once at the pairs asked; every table in each pg_class state.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	existenceBoundsTemplate,
	type HeadFeature,
	headGen,
	type PairsFeature,
	pairsGen,
	runHead,
	runPairs
} from "#test/pg/lower-shapes/existence-bounds.fixtures.ts"
import { pgClassStates } from "#test/support/advice.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A take of a queue's head whose test reads one stored relation reads the queue up to its head alone, whatever the
 * queue holds after it.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aTakeOfAQueuesHeadProbesItsTestPerEntryAndReadsTheQueueUpToItsHeadAlone =
	property.explore(headGen, {
		needs: { stored: Substrate.rolledBack(existenceBoundsTemplate) },
		situations: [
			"the queue's first entry its head",
			"served entries before its head",
			...Arr.map(pgClassStates, (s) => `with every table ${s}` as const)
		] satisfies ReadonlyArray<Reached<HeadFeature>>,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.flatMap(stored, (clone) => runHead(clone, drawn, c)),
		oracle: {
			kind: "universal",
			name: "the host's head, and bound: the take's scans of the queue read at most its served entries and its head, of 1,000 to 3,000 it holds"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
				original: "\treturn nodes.some(\n",
				replacement: "\treturn true || nodes.some(\n",
				why: "Every right side is read at the left side's keys, the left side held whole first: the queue's every entry is read into the set before the take stops at its head, past the served entries and the head."
			}
		]
	})

/**
 * A fold tested at a left side's pairs of keys, probed at each pair or read once at their DISTINCT tuples, searches its
 * index once for each pair, whatever the store holds at the other pairs of the same keys.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aFoldTestedAtPairsOfKeysIsSearchedOnceForEachPairAndNeverAtTheirCrossProduct =
	property.explore(pairsGen, {
		needs: { stored: Substrate.rolledBack(existenceBoundsTemplate) },
		situations: [
			"one pair the store lacks",
			"several pairs the store lacks",
			"the fold probed at each pair",
			"the fold read once at the pairs asked",
			...Arr.map(pgClassStates, (s) => `with every table ${s}` as const)
		] satisfies ReadonlyArray<Reached<PairsFeature>>,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.flatMap(stored, (clone) => runPairs(clone, drawn, c)),
		oracle: {
			kind: "universal",
			name: "the host's pairs the store lacks, and bound: the store's index descended at most once for each pair asked, and at most the facts at them read"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/conservative/context.ts",
				original:
					"\t\tconst group = groups.find((g) => g.rows === at.rows && g.relations === relations)\n",
				replacement: "\t\tconst group = undefined\n",
				why: "Each key column is among the left side's values of it apart, one `= ANY` each: the index is searched at every pair of an asked a and an asked b, which the store holds facts at, past one search for each pair asked."
			}
		]
	})
