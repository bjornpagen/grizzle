/**
 * The committed snapshot's read-only facts, over gate one's committed TimebackLists snapshot (test/fixtures/apply/a):
 * its one index beside the tables' keys, its seven declared constraints (six inclusions and a key) and its six
 * relations' keys, each in its description's order; and a text that is no snapshot is refused, never read as empty.
 *
 * Oracle: the snapshot itself, read as JSON here by hand.
 */
import { readV1Snapshot } from "@bjornpagen/grizzle-engine/protocol"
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

/** The crossing reads v1's ordered level array and rejects the object-shaped approximation. */
export const crossingPreservesV1Levels = property.exhaust(
	finite((s) => s.draw(element(["ordered", "object", "no schema", "bad slot"] as const))),
	{
		box: "v1 levels in declaration order, a keyed object, an incomplete level and an unknown roster slot",
		needs: {},
		situations: [],
		check: () => (shape) =>
			Effect.sync(() => {
				const levels =
					shape === "object"
						? '{"first":{"name":"Z","schema":"z"}}'
						: shape === "no schema"
							? '[{"name":"Z"}]'
							: '[{"name":"Z","schema":"z"},{"name":"A","schema":"a"}]'
				const kind = shape === "bad slot" ? "gone" : "retired"
				const parsed = readV1Snapshot(`{
				"format":"14:ba4b9a812d7619ee6027fa6b4f054d3c70463c41659d5330e7973ee3c6915e04",
				"levels":${levels},
				"derived":{"tables":{"z":{"items":{"relation":"Item"}}}},
				"rosters":{"State":[{"kind":"${kind}","handle":"Old"}]}
			}`)
				if (shape !== "ordered") {
					assert.equal(parsed.kind, "malformed")
					return
				}
				if (parsed.kind === "malformed") {
					return assert.fail(parsed.detail)
				}
				assert.deepEqual(parsed.value.layerNames, ["Z", "A"])
				assert.deepEqual(
					[...parsed.value.layers],
					[
						["z", "Z"],
						["a", "A"]
					]
				)
				assert.deepEqual(parsed.value.tables, [{ schema: "z", table: "items", relation: "Item" }])
				assert.deepEqual(parsed.value.rosters, [
					{ name: "State", slots: [{ kind: "retired", handle: "Old" }] }
				])
			}),
		oracle: {
			kind: "specification",
			name: "v1 T1 snapshot, layers in declaration order and rosters by slot"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/protocol.ts",
				original: "layerNames: [...layers.values()]",
				replacement: "layerNames: [...layers.keys()]",
				why: "A crossing naming schemas as layers would send z and a instead of Z and A."
			}
		]
	}
)
