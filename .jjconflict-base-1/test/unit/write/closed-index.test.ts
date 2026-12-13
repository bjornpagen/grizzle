/**
 * A closed relation's rows are indexed for the host's reads of them once, whatever evaluates over them: every write's
 * front end over a schema, or over a role of it, reads one index of each closed relation (check/schema.ts
 * ClosedRelation `host`, runtime/write/fill.ts indexedClosed, made where the schema is checked), where each front end indexed every closed relation of its
 * schema afresh and held its index (metis's full installation: 261 front ends a workload's plan holds, each with an index
 * of the schema's 261 closed relations, 1.4 GB of its heap as its changes compiled).
 *
 * The box, exhausted: Work (its roster) and Plans (a roster and a closed relation over it), each read as reality and
 * Plans as its reader role over the same base, with one and with eight front ends of a write compiled over reality.
 *
 * Property, per case: each closed relation's index, read through the base's table and through each role's, twice, is
 * one value; and the TupleMaps alive, counted by V8 after a full collection, with every front end held are those alive
 * with the first alone held (ir TupleMap: an index holds two), read in an isolate of the case's own
 * (closed-index.isolate.fixtures.ts), whose heap holds the front end's compile and the case's front ends alone.
 * Oracle: specification, an index is a function of its rows. Kills: the table built of fresh rows each time it is
 * read; the index made at each read.
 *
 * Features: one front end, several front ends, a role over the base.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	closedIndex,
	indexedOnce,
	type Shape
} from "#test/unit/write/closed-index.isolate.fixtures.ts"

type Feature = "one front end" | "several front ends" | "a role over the base"

/** A closed relation's index is made once for its rows, whatever reads them: every front end's and role's is one. */
export const aClosedRelationsIndexIsMadeOnceForItsRowsEveryFrontEndAndRoleOverItsSchemaReadsTheSameOne =
	property.exhaust(
		finite((source) => ({
			shape: source.draw(element<Shape>(["Work", "Plans"])),
			frontends: source.draw(element<1 | 8>([1, 8]))
		})),
		{
			needs: { isolate: closedIndex.need },
			situations: ["one front end", "several front ends", "a role over the base"],
			check:
				({ isolate }, k: Case<Feature>) =>
				({ shape, frontends }) =>
					Effect.gen(function* () {
						const indexed = yield* (yield* isolate).run(indexedOnce, { shape, frontends })
						if (indexed.roles > 0) {
							k.note("a role over the base")
						}
						assert.ok(indexed.closed > 0, `${shape}: closed relations`)
						assert.deepEqual(
							indexed.indexedAgain,
							[],
							`${shape}: each closed relation indexed once`
						)
						k.note(frontends === 1 ? "one front end" : "several front ends")
						assert.equal(
							indexed.extra,
							0,
							`${frontends} front end(s) held beside the first hold no index of their own`
						)
						assert.ok(indexed.held > frontends, "the front ends are held while counted")
					}),
			oracle: {
				kind: "specification",
				name: "a closed relation's index is a function of its rows"
			},
			box: "Work and Plans, each as reality and Plans as its reader over the same base, with one and eight front ends of a write over Work",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/analysis/schema.ts",
					original: "\tnew Map(Array.from(checked.closed, ([name, c]) => [name, c.host] as const))",
					replacement:
						"\tnew Map(Array.from(checked.closed, ([name, c]) => [name, Object.freeze({ ...c.host })] as const))",
					why: "The table is built of fresh rows each time it is read, as the schema builds it once (closedTableOf), so every reader indexes the rows afresh: no index is shared and the front ends' TupleMaps grow with them."
				},
				{
					file: "packages/engine/src/analysis/schema.ts",
					original: "\tnew Map(Array.from(checked.closed, ([name, c]) => [name, c.host] as const))",
					replacement:
						"\tnew Map(Array.from(checked.closed, ([name, c]) => [name, indexedClosed(c.host.closed)] as const))",
					why: "The index is made at each read of the table, not once where the schema is checked, so each front end holds an index of every closed relation of its schema."
				}
			]
		}
	)
