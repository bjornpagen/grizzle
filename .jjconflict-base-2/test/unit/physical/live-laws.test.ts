/**
 * The judge's reads of a live derived relation's base table, a budget: Step, each Change joined to the change before
 * it, as Timeback's ChangeStep joins DocumentChange to its predecessor, is live (a derived relation only its laws read,
 * analysis/derived/storage.ts DerivedReaders `laws`), and the judge derives it again in the statement of every law over
 * it, two reads of Change a law. The bound from first principles is one derivation of each live relation a judge run at
 * the written keys, shared by every law over it: two reads of Change, however many laws. Timeback's six checks over
 * ChangeStep took qti-pie's itemsMetadataWrite from 12 to 29 descents of document_change a key.
 *
 * The bound is a ratchet: each case holds exactly the reads `counted` states for its count of laws, so a landing that
 * raises one fails here and one that lowers one states its new count in the same commit. The open fix,
 * SHARED-DERIVATION (docs/open-work.md, owner F-DELTA with F-PROBE-SHARE), derives each live relation once a judge run,
 * every law over it reading that one derivation, and lowers every count to the one law's, 2.
 *
 * Box: one, three or six checks over Step, each of its own value, under a schema no program reads.
 *
 * Oracle: specification, the reads of Change's table every rule statement and guard of the judge makes, by the number
 * of laws over Step, at the commit that stated them.
 *
 * Features: one law, three, six.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached as ReachedOf } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	changeReads,
	type Laws,
	lawsGen,
	type Reached
} from "#test/unit/physical/live-laws.fixtures.ts"

/**
 * The reads of Change by the number of laws over Step, at the commit that stated them. A count only goes down: a landing
 * that lowers one states its new count here, and none may raise one; SHARED-DERIVATION lowers each to 2.
 */
const counted: { readonly [L in Laws["laws"]]: number } = { 1: 2, 3: 6, 6: 12 }

/** The judge reads Change no more and no fewer than its counted times for each number of laws over the live Step. */
export const theJudgeReadsALiveRelationsBaseTableItsCountedTimesForEachNumberOfLawsOverIt =
	property.exhaust(finite(lawsGen), {
		needs: {},
		situations: ["one law", "three laws", "six laws"] satisfies ReadonlyArray<ReachedOf<Reached>>,
		check: (_, c: Case<Reached>) => (laws) =>
			Effect.sync(() => {
				c.note(laws.laws === 1 ? "one law" : laws.laws === 3 ? "three laws" : "six laws")
				const reads = changeReads(laws)
				assert.equal(
					reads,
					counted[laws.laws],
					`${laws.laws} laws over Step: the judge reads Change ${reads} times, its counted ${counted[laws.laws]}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the counted reads of Change the judge's statements make, by the number of laws over the live Step"
		},
		box: "one, three or six checks over Step, a live derived relation joining Change to the change before it",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/derived/storage.ts",
				original: '\t\t\treturn need === undefined ? undefined : { kind: "laws", need }\n',
				replacement: '\t\t\treturn { kind: "laws", need: need ?? "counted" }\n',
				why: "A relation its laws alone read is stored whatever its need: Step is kept in a table its upkeep writes, each law reads that table and no judge statement reads Change, 0 reads where 2, 6 and 12 are counted; the property fails."
			}
		]
	})
