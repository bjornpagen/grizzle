/**
 * The committed snapshot's read-only facts, over gate one's committed TimebackLists snapshot (test/fixtures/apply/a):
 * its one index beside the tables' keys, its seven declared constraints (six inclusions and a key) and its six
 * relations' keys, each in its description's order; and a text that is no snapshot is refused, never read as empty.
 *
 * Oracle: the snapshot itself, read as JSON here by hand.
 */
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Result } from "effect"
import { indexesOf, constraintsOf } from "#cli/snapshot.ts"
import { fileText, joinPath, repoRoot } from "#test/support/files.ts"

const committed = fileText(joinPath(repoRoot, "test/fixtures/apply/a/snapshot.json"))

/** The snapshot's indexes and constraints are its own, and a text that is no snapshot is refused. */
export const aSnapshotStatesItsIndexesAndConstraints = property.exhaust(
	finite((source) => source.draw(element(["gate one's committed snapshot"] as const))),
	{
		box: "indexesOf and constraintsOf over test/fixtures/apply/a/snapshot.json",
		needs: {},
		situations: [],
		check: () => () =>
			Effect.gen(function* () {
				const text = yield* committed
				const indexes = Result.getOrThrow(indexesOf(text))
				assert.deepEqual(
					Arr.map(indexes, (i) => `${i.schema}.${i.relation} ${i.index}`),
					["TimebackStored.MediaContentName MediaContentName__contentName__idx"],
					"the one index beside the keys, on its table"
				)
				const constraints = Result.getOrThrow(constraintsOf(text))
				assert.deepEqual(
					Arr.flatMap(constraints, (l) => (l.tag === "Constraint" ? [l.kind] : [])),
					["inclusion", "inclusion", "inclusion", "inclusion", "inclusion", "inclusion", "key"],
					"its seven declared constraints"
				)
				assert.equal(
					Arr.filter(constraints, (l) => l.tag === "Key").length,
					6,
					"each of its six relations' keys"
				)
				assert.ok(Result.isFailure(indexesOf("{}")), "a text that is no snapshot is refused")
				assert.ok(
					Result.isFailure(constraintsOf(`${text} `)),
					"a text that is no canonical snapshot is refused"
				)
			}),
		oracle: { kind: "specification", name: "test/fixtures/apply/a/snapshot.json, read by hand" },
		kept: [],
		kills: [
			{
				file: "packages/cli/src/snapshot.ts",
				original: 'Arr.filter(objects, (o) => o["kind"] === "index")',
				replacement: 'Arr.filter(objects, (o) => o["kind"] === "table")',
				why: "indexesOf would answer the tables, not the indexes beside their keys."
			}
		]
	}
)
