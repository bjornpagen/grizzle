/** A committed snapshot preserves every relation's key declaration, and v1 layers keep their declaration order. */
import { crossSourceText, readV1Snapshot, textOf } from "@bjornpagen/grizzle-engine/protocol"
import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { boolean, element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Result, Struct } from "effect"
import { indexesOf, constraintsOf, readSnapshot } from "#cli/snapshot.ts"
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
						version: 5,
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
				original: "value === description && written.ordered",
				replacement: "value === description",
				why: "Skipping written.ordered would admit a permutation of the same relations."
			},
			{
				file: "packages/schema/src/wire.ts",
				original:
					"const inOrder = written.ordered && written.texts.every((t, i) => t === sorted[i])",
				replacement: "const inOrder = written.ordered",
				why: "Skipping element-order equality in canonical sets would admit a permutation of the same relations."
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

/** The two v1 snapshot formats with named retirements, T1 and C4. */
const formats = [
	"14:ba4b9a812d7619ee6027fa6b4f054d3c70463c41659d5330e7973ee3c6915e04",
	"14:763fef4f100b2e18ced2bb2509e76bb1f41ac3090e48c2b217b1c67d4864f325"
] as const

/** The migration request carries each distinct schema and layer once, including layers without a stored table. */
export const crossingPreservesV1Levels = property.exhaust(
	finite((s) => {
		const shape = s.draw(element(["ordered", "object", "no schema", "bad slot"] as const))
		return {
			format: s.draw(element(formats)),
			shape,
			sameName: shape === "ordered" && s.draw(boolean),
			sameSchema: shape === "ordered" && s.draw(boolean)
		}
	}),
	{
		box: "T1 and C4 with independent schema and layer collisions, a keyed object, an incomplete layer or an unknown slot",
		needs: {},
		situations: [],
		check:
			() =>
			({ format, shape, sameName, sameSchema }) =>
				Effect.sync(() => {
					const second = { name: sameName ? "Z" : "A", schema: sameSchema ? "z" : "a" }
					const levels =
						shape === "object"
							? '{"first":{"name":"Z","schema":"z"}}'
							: shape === "no schema"
								? '[{"name":"Z"}]'
								: textOf([{ name: "Z", schema: "z" }, second])
					const kind = shape === "bad slot" ? "gone" : "retired"
					const parsed = readV1Snapshot(`{
				"format":"${format}",
				"levels":${levels},
				"derived":{"tables":{"z":{"items":{"relation":"Item"}}}},
				"rosters":{"State":[{"kind":"${kind}","handle":"Old"}]}
			}`)
					if (shape !== "ordered" || sameName || sameSchema) {
						assert.equal(parsed.kind, "malformed")
						return
					}
					if (parsed.kind === "malformed") {
						return assert.fail(parsed.detail)
					}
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
					const columns = [
						{ column: "id", generation: "plain", stored: { kind: "base", base: "int4" } }
					] as const
					const { tables, layers, rosters } = parsed.value
					const contract = { format: parsed.value.format, rosters }
					const source = crossSourceText({
						...contract,
						derivedPairs: [],
						emptyNext: [],
						layers,
						logins: [],
						relations: Arr.map(tables, (t) => ({ ...t, columns, chains: [] })),
						renames: []
					})
					assert.equal(
						source,
						textOf({
							...contract,
							derivedPairs: [],
							emptyNext: [],
							layers: [
								{ name: "Z", schema: "z" },
								{ name: "A", schema: "a" }
							],
							logins: [],
							relations: [{ columns, relation: "Item", schema: "z", table: "items" }],
							renames: []
						})
					)
				}),
		oracle: {
			kind: "specification",
			name: "V1 migration request with schema and layer pairs in declaration order"
		},
		kept: [],
		kills: [
			{
				file: "packages/text/src/protocol.ts",
				original: "layers.has(schema)",
				replacement: "false",
				why: "A repeated schema would replace its first layer before the compiler sees it."
			},
			{
				file: "packages/text/src/protocol.ts",
				original: "names.has(name)",
				replacement: "false",
				why: "Two physical schemas would claim the same logical layer."
			},
			{
				file: "packages/text/src/protocol.ts",
				original: "[...s.layers]",
				replacement: "[...s.layers].reverse()",
				why: "A reordered wire array loses the snapshot's declaration order."
			}
		]
	}
)

/** The v1 code of a live name following a hole must stay at one on the crossing wire. */
export const crossingKeepsHolePositions = property.exhaust(
	finite((s) => ({
		format: s.draw(
			element([
				...formats,
				"14:863d47e543f2048983e64ab0cca07d2a8c2cf4e02e1837d188605b9e3dffa98b"
			] as const)
		),
		slot: s.draw(element(["hole", "hole with handle", "retired", "extra field"] as const))
	})),
	{
		box: "three v1 layouts with a hole, a retired name and malformed holes",
		needs: {},
		situations: [],
		check:
			() =>
			({ format, slot }) =>
				Effect.sync(() => {
					const h14 =
						format === "14:863d47e543f2048983e64ab0cca07d2a8c2cf4e02e1837d188605b9e3dffa98b"
					const first =
						slot === "hole"
							? { kind: "hole" }
							: slot === "retired"
								? { kind: "retired", handle: "Removed" }
								: slot === "extra field"
									? { kind: "hole", other: true }
									: { kind: "hole", handle: "Removed" }
					const parsed = readV1Snapshot(
						textOf({
							format,
							levels: [],
							derived: { tables: {} },
							rosters: { State: [first, { kind: "live", handle: "Kept" }] }
						})
					)
					if (slot !== (h14 ? "hole" : "retired")) {
						assert.equal(parsed.kind, "malformed")
						return
					}
					if (parsed.kind === "malformed") {
						return assert.fail(parsed.detail)
					}
					const source = crossSourceText({
						format,
						layers: parsed.value.layers,
						rosters: parsed.value.rosters,
						relations: [],
						derivedPairs: [],
						emptyNext: [],
						renames: [],
						logins: []
					})
					assert.equal(
						source,
						textOf({
							derivedPairs: [],
							emptyNext: [],
							format,
							layers: [],
							logins: [],
							relations: [],
							renames: [],
							rosters: [{ name: "State", slots: [first, { handle: "Kept", kind: "live" }] }]
						})
					)
				}),
		oracle: { kind: "specification", name: "v1 code positions and layout-specific hole encodings" },
		kept: [],
		kills: [
			{
				file: "packages/text/src/protocol.ts",
				original: "slot.members.size === 1",
				replacement: "slot.members.size >= 1",
				why: "A hole with a handle would silently drop the retired name."
			}
		]
	}
)

/** A committed v5 snapshot whose expected entries omit `status` normalizes cleanly to `status: "200"`. */
export const aLegacyV5SnapshotWithoutExpectedStatusNormalizesTo200 = property.exhaust(
	finite((source) => source.draw(element(["legacy", "current"] as const))),
	{
		box: "a v5 snapshot holding updatePrograms[*].expected entries with or without the status member",
		needs: {},
		situations: [],
		check: () => (form) =>
			Effect.sync(() => {
				const Box = g.relation("Box", { id: g.int4, tag: g.str.bytes(32) }, (b) => [b.id])
				const tagOnce = g.key(
					"tagOnce",
					g.disclosed,
					g.on(Box, (b) => [b.tag])
				)
				const layerDecl = g.schema("LegacyExpected", [Box], [tagOnce])
				const putBox = g.updateProgram(
					"putBox",
					layerDecl,
					g.call,
					g
						.transition(layerDecl)
						.params({ id: g.int4, tag: g.str.bytes(32) })
						.changes((u, p) => [u.insert(Box, (r) => r.project({ id: p.id, tag: p.tag }))]),
					[g.expected(tagOnce, "duplicateTag")],
					[],
					() => []
				)
				const described = descOf(repoRoot, [
					{ module: "legacy.schema.ts", export: "LegacyExpected", value: layerDecl },
					{ module: "legacy.schema.ts", export: "putBox", value: putBox }
				])
				if (described.kind === "refused") {
					return assert.fail(textOf(described.refusals))
				}
				const [input] = described.inputs
				if (input === undefined) {
					return assert.fail("missing installation")
				}
				const [layer] = input.description.schemas
				const updatePrograms =
					form === "legacy"
						? Arr.map(layer.updatePrograms, (p) => ({
								...p,
								expected: Arr.map(p.expected, (e) => ({ arm: e.arm, constraint: e.constraint }))
							}))
						: layer.updatePrograms
				const snap = textOf({
					format: "grizzle.snapshot",
					version: 5,
					root: input.description.root,
					generation: { ordinal: 0 },
					description: {
						...input.description,
						schemas: [{ ...layer, updatePrograms }]
					},
					objects: []
				})
				const read = readSnapshot(snap)
				assert.equal(read.kind, "read", `${form}: snapshot decodes cleanly`)
				if (read.kind === "read") {
					const [readLayer] = read.value.description.schemas
					const [readProgram] = readLayer.updatePrograms
					assert.deepEqual(
						readProgram?.expected,
						[{ arm: "duplicateTag", constraint: "tagOnce", status: "200" }],
						`${form}: normalized expected carries status "200"`
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "packages/cli/src/snapshot.ts normalizeLegacyDesc carries legacy 2-key expected entries forward to status '200'"
		},
		kept: [],
		kills: [
			{
				file: "packages/cli/src/snapshot.ts",
				original: 'if (keys.length === 2 && keys[0] === "arm" && keys[1] === "constraint")',
				replacement: 'if (keys.length === 99 && keys[0] === "arm" && keys[1] === "constraint")',
				why: "Disabling legacy expected normalization refuses pre-existing committed v5 snapshots lacking status."
			}
		]
	}
)
