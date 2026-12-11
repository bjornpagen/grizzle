/**
 * A correlated read's column the physical analysis fixes to another read's column of its region, or to one of the
 * region's variables, equates the two variables at every row, so the region's crossing reads them as one class
 * (lower/shapes/share/keys.ts KeyAnalysis #crossing, its classes merged), as a LATERAL's correlation equates them where
 * the region states no equality: a sub-query computed once the region reads at the correlated read's variable is keyed
 * at the rows the other read binds. Read as two classes, the share is keyed through the correlated read where a
 * crossing reads it decorrelated, a region of one source, and computed whole where it reads two.
 *
 * The box, exhausted (correlated-keys.fixtures.ts): one account's tasks, the postings correlated to their id, a region
 * of them alone or joined to their account, at the tasks' id beside them or at the region's own variable it binds, and
 * the accounts at the postings' account, a share. Oracle: specification, the share computed at its id, its key set
 * reading the tasks alone.
 *
 * Features: each read of the postings, at each outer column.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import {
	type Box,
	boxGen,
	outers,
	reads,
	shareKeysOf
} from "#test/unit/lower/shapes/correlated-keys.fixtures.ts"

type Situation = `${Box["read"]}, ${Box["outer"]}`

/**
 * A share a region reads at a variable a correlated read's column binds, fixed to another read's column or to the
 * region's variable, is computed at the rows that other read binds, reading nothing the correlated read reads.
 */
export const aShareReadAtACorrelatedReadsColumnFixedToAnotherReadsIsComputedAtThatReadsRows =
	property.exhaust(finite(boxGen), {
		needs: {},
		situations: Arr.flatMap(reads, (read) =>
			Arr.map(outers, (outer): Situation => `${read}, ${outer}`)
		),
		check: (_, c: Case<Situation>) => (box) =>
			Effect.sync(() => {
				c.note(`${box.read}, ${box.outer}`)
				const keys = shareKeysOf(box)
				assert.ok(
					keys !== undefined &&
						Arr.join(keys.columns, ", ") === "id" &&
						Arr.every(keys.reads, (r) => r === "the tasks"),
					`${Formatter.format(box)}: the share is computed at its id, reading the tasks alone; it is ${keys === undefined ? "computed whole" : `keyed at ${Arr.join(keys.columns, ", ")}, reading ${Arr.join(keys.reads, ", ")}`}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the share computed at its id, its key set reading the tasks alone"
		},
		box: "one account's tasks, the postings correlated to their id, a region of them alone or joined to their account, at the tasks' id or the region's variable, and the accounts at the postings' account, computed once",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original: "\t\t\t\t\t\t\tmerged.set(a, c)\n",
				replacement: "\t\t\t\t\t\t\tmerged.delete(a)\n",
				why: "A correlated read's column fixed to another read's is not equated with it: the accounts at the postings' account are keyed through the postings where their region reads them alone, and computed whole where it joins them to their account, a region no crossing reads decorrelated."
			}
		]
	})
