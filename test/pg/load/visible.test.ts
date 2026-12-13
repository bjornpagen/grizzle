/**
 * A written relation read at every document of an apply at once (load/visible.ts) is the relation as the per-call path
 * leaves it at each document: `spanned`'s rows standing at a document (`standsAt`), probed by the key, are each key's
 * state at that document, an inserted relation's rows from the document its twin credits them to, a refilled one's
 * changed rows as they stood before the document its delta credits the change to and as the refill holds them from it,
 * a refused row no row of it. The span test is never a join's only condition: wherever the plan holds it in a join's
 * filter, the join hashes or merges on the key.
 *
 * The box (visible.fixtures.ts): one relation T (k key, g, v), up to six keys and three documents, its twin or its
 * refill's delta built by hand in the case's schema.
 *
 * Oracle: the per-call model, each key's state before the apply until the document that changes it, its new state from
 * that document on.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { type VisibleFeature, visibleGen, visibleRun } from "#test/pg/load/visible.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** Each read of a written relation at a document is the relation as the per-call path leaves it there. */
export const aWrittenRelationReadAtEveryDocumentIsTheRelationAsThePerCallPathLeavesItThere =
	property.explore(visibleGen, {
		needs: { tx: Substrate.rolledBack(baseSubstrate) },
		situations: [
			"an inserted row",
			"a row written at a later document",
			"a row withdrawn",
			"a row changed",
			"a row withdrawn at document 0",
			"a refused row beside its stored row"
		] satisfies ReadonlyArray<Reached<VisibleFeature>>,
		check:
			({ tx }, c: Case<VisibleFeature>) =>
			(drawn) =>
				Effect.flatMap(tx, (held) => visibleRun(drawn, held, c)),
		oracle: {
			kind: "second-implementation",
			name: "the per-call model: each key's state before the apply until the document that changes it, its new state from that document on"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/load/visible.ts",
				original: '\t\t\treturn [side("added", from), side("removed", before)]\n',
				replacement: '\t\t\treturn [side("added", from), side("removed", from)]\n',
				why: "A withdrawn or changed row standing from the document that withdrew it: the old row and the new both stand after an update, and a deleted row stands after its delete."
			},
			{
				file: "packages/engine/src/load/visible.ts",
				original: '\t\t\t\t\t\t...(w.kind === "inserted" ? [] : [sideIs(held, "added")]),\n',
				replacement: "",
				why: "A refused row hiding its key's stored row: the row the refusal left stands at no document."
			},
			{
				file: "packages/engine/src/load/visible.ts",
				original: "\t\t\t\t\t\ttargetAs(from(col(twin, documentColumn)), spanColumn)\n",
				replacement: "\t\t\t\t\t\ttargetAs(everyDocument(), spanColumn)\n",
				why: "An inserted row standing before the document that inserted it."
			}
		]
	})
