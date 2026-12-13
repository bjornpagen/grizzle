/**
 * A written relation read at a document of an apply (load/visible.ts) is the relation as the per-call path leaves it at
 * that document: its table's rows standing there (`standsAt`) and, of a refilled relation, its withdrawn rows standing
 * there (`withdrawnStandsAt`), probed by the key, are each key's state at that document, an inserted relation's rows from
 * the document its twin credits them to, a refilled one's changed rows as they stood before the document its delta
 * credits the change to and as the refill holds them from it, a refused row no row of it. The change is read by a hash
 * anti join on the key, the document in its join filter alone.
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
				original: '				...(w.kind === "inserted" ? [] : [sideIs(held, "added")]),\n',
				replacement: "",
				why: "A refused row hiding its key's stored row: the row the refusal left stands at no document."
			},
			{
				file: "packages/engine/src/load/visible.ts",
				original: "				gt(col(held, documentColumn), col(document.alias, document.column))\n",
				replacement: "",
				why: "A row the apply wrote hidden at every document, its own and those after it among them."
			},
			{
				file: "packages/engine/src/load/visible.ts",
				original: '			[sideIs(change, "removed")]\n',
				replacement: "			[]\n",
				why: "A refill's added rows read as withdrawn: a key's new row stands twice, and before the document that wrote it."
			},
			{
				file: "packages/engine/src/load/visible.ts",
				original:
					"			equalities.map((e) => eq(col(alias, e.column), col(e.equals.alias, e.equals.column))),\n",
				replacement: "			[],\n",
				why: "A withdrawn row joined to its reader by the document alone: every withdrawn row of the relation stands for every key read."
			}
		]
	})
