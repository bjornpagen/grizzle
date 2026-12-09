/**
 * A head's range producer takes a result column no group key of its head takes (check/checker.ts producedColumn,
 * check/scan.ts freeName): its own name, else the first of `__produced_<name>`, `__produced_<name>_2`, ... that is free.
 * A parameter an importer binds to an outer value is a slot named `__<parameter>`, so a key reading parameter
 * `produced_period` takes `__produced_period`, the producer's first fresh name, where the producer took it a second time
 * and its Produce node delivered one column name twice.
 *
 * The box: a producer `period` beside the keys that take none, one, two or three of its candidates in order (Taken).
 * Oracle: the candidates themselves, stated here: the case's Produce node delivers distinct names, the producer's the
 * first candidate no key takes.
 *
 * Features: the own name free; taken once; its first fresh name taken; its first two fresh names taken.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	box,
	candidates,
	producedHeading,
	type Taken
} from "#test/unit/check/produced-columns.fixtures.ts"

type Feature =
	| "the own name free"
	| "the own name taken"
	| "the first fresh name taken"
	| "the first two fresh names taken"

const features: Readonly<Record<Taken, Feature>> = {
	0: "the own name free",
	1: "the own name taken",
	2: "the first fresh name taken",
	3: "the first two fresh names taken"
}

/** A range producer's column is the first of its candidates no group key takes, and its node's names are distinct. */
export const aRangeProducersColumnIsTheFirstOfItsCandidatesNoGroupKeyTakes = property.exhaust(
	finite((source) => source.draw(element(box))),
	{
		needs: {},
		situations: [
			"the own name free",
			"the own name taken",
			"the first fresh name taken",
			"the first two fresh names taken"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (taken) =>
			Effect.sync(() => {
				c.note(features[taken])
				const heading = producedHeading(taken)
				assert.equal(
					Arr.dedupe(heading).length,
					heading.length,
					`the Produce node delivers each name once: ${Arr.join(heading, ", ")}`
				)
				assert.ok(
					Arr.contains(heading, candidates[taken]),
					`the producer takes ${candidates[taken]}: ${Arr.join(heading, ", ")}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the producer's candidates in order, the first no group key takes"
		},
		box: "a producer period beside group keys taking none to three of its candidates in order",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/check/checker.ts",
				original: `\tcolumn: freeName(\n\t\t(c) => keyColumns.includes(c),\n\t\t(n) => (n === 1 ? name : grizzleFieldName(numbered(\`__produced_\${name}\`)(n - 1)))\n\t),\n`,
				replacement: `\tcolumn: keyColumns.includes(name) ? grizzleFieldName(\`__produced_\${name}\`) : name,\n`,
				why: "The producer takes __produced_period once its own name is taken, whatever key holds __produced_period: a key reading parameter produced_period delivers it too, one name twice in the Produce node."
			}
		]
	}
)
