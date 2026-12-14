/** A committed snapshot preserves every relation's key declaration, and v1 layers keep their declaration order. */
import { readV1Snapshot, textOf } from "@bjornpagen/grizzle-engine/protocol"
import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Result, Struct } from "effect"
import { indexesOf, constraintsOf } from "#cli/snapshot.ts"
import { repoRoot } from "#test/support/files.ts"

/** A counted collection with one inferred key and one explicitly ordered derived key. */
const collection = () => {
	const Box = g.relation(
		"Box",
		{ id: g.int4, size: g.accumulated(g.natural, g.Monoid.count) },
		(b) => [b.id]
	)
	const Item = g.relation("Item", { box: g.int4, id: g.int4 }, (i) => [i.box, i.id])
	const Boxes = g.derivedRelation("Boxes", (r) => {
		const { b } = r.vars({ b: Box })
		return r.atom(Box, { id: b.id }).project({ id: b.id })
	})
	const Items = g.derivedRelationKeyed(
		"Items",
		(r) => {
			const { i } = r.vars({ i: Item })
			return r.atom(Item, { id: i.id, box: i.box }).project({ id: i.id, box: i.box })
		},
		(i) => [i.id, i.box]
	)
	const size = g.counted(
		"size",
		g.hidden,
		g.on(Item, (i) => [i.box]),
		g.slots(Box, (b) => b.size)
	)
	const value = g.schema("Store", [Box, Item, Boxes, Items], [size])
	const result = descOf(repoRoot, [{ module: "store.schema.ts", export: "Store", value }])
	if (result.kind === "refused") {
		return assert.fail(textOf(result.refusals))
	}
	const [input] = result.inputs
	return input === undefined ? assert.fail("missing installation") : input.description
}

/** A committed description keeps every key and every set in the schema writer's order. */
export const aSnapshotStatesItsIndexesAndConstraints = property.exhaust(
	finite((source) => {
		const description = collection()
		const [layer] = description.schemas
		if (!Arr.isReadonlyArrayNonEmpty(layer.relations)) {
			return assert.fail("the collection must declare relations")
		}
		return {
			description,
			target: source.draw(
				element(Arr.map(layer.relations, (r, index) => ({ name: r.name, index })))
			),
			form: source.draw(element(["stored", "missing key", "reversed"] as const))
		}
	}),
	{
		box: "each base and derived relation with its key present, missing or in a reversed set",
		needs: {},
		situations: [],
		check:
			() =>
			({ description, target, form }) =>
				Effect.sync(() => {
					const [layer] = description.schemas
					const relations =
						form === "reversed"
							? Arr.reverse(layer.relations)
							: Arr.map(layer.relations, (r) =>
									r.name === target.name && form === "missing key"
										? { ...r, definition: Struct.omit(r.definition, ["key"]) }
										: r
								)
					const parts = [layer.name, target.name]
					const index = {
						kind: "index",
						key: { class: "index", parts: [layer.name, "Lookup"] },
						owner: { kind: "ownedBy", key: { class: "typeRel", parts } },
						statements: ["definition"]
					}
					const text = textOf({
						format: "grizzle.snapshot",
						version: 4,
						root: description.root,
						generation: { ordinal: 0 },
						description: { ...description, schemas: [{ ...layer, relations }] },
						objects: [{ kind: "table" }, index]
					})
					const constraints = constraintsOf(text)
					if (form !== "stored") {
						if (!Result.isFailure(constraints)) {
							return assert.fail("accepted an altered description")
						}
						assert.equal(
							constraints.failure.detail,
							form === "reversed"
								? "$.description has a set out of canonical order"
								: `$.description.schemas[0].relations[${target.index}].definition.key a member is missing`
						)
						return
					}
					const indexes = Result.getOrThrow(indexesOf(text))
					assert.deepEqual(
						Arr.map(indexes, (i) => [i.schema, i.relation, i.index]),
						[[...parts, "Lookup"]]
					)
					const facts = Result.getOrThrow(constraints)
					assert.equal(facts.length, layer.constraints.length + layer.relations.length)
					assert.deepEqual(
						Arr.flatMap(facts, (c) => (c.tag === "Constraint" ? [c.kind] : [])),
						["counted"]
					)
					assert.deepEqual(
						Arr.flatMap(facts, (c) => (c.tag === "InferredKey" ? [c.relation] : [])),
						["Boxes"]
					)
					assert.deepEqual(
						Arr.flatMap(facts, (c) =>
							c.tag === "Key" && c.relation === "Items" ? [c.attributes] : []
						),
						[["id", "box"]]
					)
				}),
		oracle: { kind: "specification", name: "schema relation keys and the index's recorded owner" },
		kept: [],
		kills: [
			{
				file: "packages/cli/src/snapshot.ts",
				original: "textOf(value) === written.text",
				replacement: "textOf(value).length === written.text.length",
				why: "Checking only the length would admit a permutation of the same relations."
			},
			{
				file: "packages/cli/src/snapshot.ts",
				original: 'Arr.filter(objects, (o) => o["kind"] === "index")',
				replacement: 'Arr.filter(objects, (o) => o["kind"] === "table")',
				why: "indexesOf would answer the tables instead of the indexes beside their keys."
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
