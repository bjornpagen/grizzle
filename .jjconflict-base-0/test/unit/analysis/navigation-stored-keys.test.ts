/**
 * A stored derived relation's keys are region facts as an ordinary relation's are (analysis/theory/unit.ts
 * regionFactsOf, RegionFacts `keys`): its table's primary key and each other proven key, each a unique index of its
 * table, so navigation (analysis/theory/navigate.ts Navigation `keysOf`) reads a lookup bound at one as one row, and a
 * fold of a key's last field whose other fields are bound as one descent of the key per row (analysis/theory/
 * successor.ts), as it reads an ordinary relation's. Where the region facts held an ordinary relation's keys alone,
 * qti-pie's ledger upkeep of each part's prior start (__upkeep_prior_part) read, for every start of a path, every start
 * below it of the stored starts and kept the greatest, n² rows of a path of n parts, where one descent of the stored
 * table's key reads one row each.
 *
 * Oracle: a specification, read off the navigation: the fold is read by one descent, over the stored relation as over
 * the ordinary one.
 *
 * Box, exhausted: Part, an ordinary relation keyed by (number, start), and Start, a stored derived relation of Part's
 * starts of a positive size keyed by (number, start); each start's greatest start below it and its least start above it.
 *
 * Features: each fold over each relation.
 */

import { type Reached as ReachedOf } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	foldGen,
	judgedFold,
	type Reached
} from "#test/unit/analysis/navigation-stored-keys.fixtures.ts"

/** A fold of a stored derived relation's key's last field, its other fields bound, is read by one descent of the key. */
export const aFoldOfAStoredRelationsKeyIsReadByOneDescentOfItAsAnOrdinaryRelationsIs =
	property.exhaust(finite(foldGen), {
		needs: {},
		situations: [
			"the greatest below over an ordinary relation",
			"the least above over an ordinary relation",
			"the greatest below over a stored derived relation",
			"the least above over a stored derived relation"
		] satisfies ReadonlyArray<ReachedOf<Reached>>,
		check: (_, c: Case<Reached>) => (drawn) => Effect.sync(() => judgedFold(drawn, c.note)),
		oracle: {
			kind: "specification",
			name: "the navigation: each fold read by one descent of its relation's key, stored or ordinary"
		},
		box: "Part keyed by (number, start) and Start, its stored starts of a positive size keyed by (number, start); each start's greatest start below it and least above it",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/unit.ts",
				original:
					"\t\t[...relations.values()].map((r) => {\n\t\t\tconst [primary, ...others] = relationKeyNames(r)\n",
				replacement:
					'\t\t[...relations.values()].filter((r) => r.kind === "relation").map((r) => {\n\t\t\tconst [primary, ...others] = relationKeyNames(r)\n',
				why: "The region facts hold an ordinary relation's keys alone, as before: Start's are missing, so its fold is read as a range of every start below or above each, its stored cases fail."
			}
		]
	})
