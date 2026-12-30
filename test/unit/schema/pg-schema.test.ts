/**
 * Layer `.pgSchema(name)` lowering and wire form:
 * - layers without `.pgSchema(...)` (or with identity `.pgSchema(layer.name)`) omit `pgSchemas` on the wire,
 *   producing byte-identical canonical JSON and `descDigest`;
 * - layers targeting a shared PostgreSQL schema emit a non-empty canonical `pgSchemas` set that round-trips
 *   byte-identical through `encodeInput` / `decodeInput` and spans each binding at its `.pgSchema(...)` call;
 * - an empty `.pgSchema("")` is refused `GZ0102` at its call site.
 *
 * Oracle: the specification, `packages/schema/src/desc.ts` (`SemanticDesc`, `PgSchemaBinding`) and `wire.ts`.
 */
import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { decodeInput, descDigest, encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { repoRoot } from "#test/support/files.ts"

const modes = ["own", "identity", "shared-ordered", "shared-reversed", "empty-refused"] as const
type Mode = (typeof modes)[number]

const modeBox = finite<Mode>((source) => source.draw(element(modes)))

export const pgSchemaMappingsRoundTripCanonically = property.exhaust(modeBox, {
	box: "own, identity, shared (declared and reversed export order), and empty pgSchema refusal",
	needs: {},
	situations: [],
	check: () => (mode) =>
		Effect.sync(() => {
			const Item = g.relation("Item", { id: g.int8 }, (i) => [i.id])
			const Tag = g.relation("Tag", { id: g.int8 }, (t) => [t.id])
			if (mode === "empty-refused") {
				const Bad = g.schema("OldA", [Item], []).pgSchema("")
				const res = descOf(repoRoot, [{ module: "bad.schema.ts", export: "Bad", value: Bad }])
				assert.equal(res.kind, "refused")
				if (res.kind === "refused") {
					assert.ok(
						Arr.some(res.refusals, (r) => r.code === "GZ0102"),
						"empty pgSchema refused with GZ0102"
					)
				}
				return
			}
			const baseOwn = g.schema("OldA", [Item], [])
			const topOwn = g.layer("AlphaTest", [baseOwn], [Tag], [])
			const ownRes = descOf(repoRoot, [
				{ module: "a.schema.ts", export: "OldA", value: baseOwn },
				{ module: "a.schema.ts", export: "AlphaTest", value: topOwn }
			])
			assert.equal(ownRes.kind, "described")
			if (ownRes.kind !== "described") {
				return
			}
			const [ownInput] = ownRes.inputs
			assert.ok(ownInput !== undefined, "expected one compile input for own layout")
			const ownText = encodeInput(ownInput)
			assert.equal(ownText.kind, "text")
			const ownDigest = descDigest(ownInput.description)
			assert.equal(ownDigest.kind, "digest")

			if (mode === "own") {
				assert.ok(!("pgSchemas" in ownInput.description), "own layout omits pgSchemas")
				if (ownText.kind === "text") {
					assert.ok(!Str.includes('"pgSchemas"')(ownText.text), "own wire text omits pgSchemas")
					const decoded = decodeInput(ownText.text)
					assert.equal(decoded.kind, "decoded")
				}
				return
			}

			if (mode === "identity") {
				const baseId = g.schema("OldA", [Item], []).pgSchema("OldA")
				const topId = g.layer("AlphaTest", [baseId], [Tag], []).pgSchema("AlphaTest")
				const idRes = descOf(repoRoot, [
					{ module: "a.schema.ts", export: "OldA", value: baseId },
					{ module: "a.schema.ts", export: "AlphaTest", value: topId }
				])
				assert.equal(idRes.kind, "described")
				if (idRes.kind !== "described") {
					return
				}
				const [idInput] = idRes.inputs
				assert.ok(idInput !== undefined, "expected one compile input for identity layout")
				assert.ok(!("pgSchemas" in idInput.description), "identity pgSchema omits pgSchemas")
				const idDigest = descDigest(idInput.description)
				assert.deepEqual(idDigest, ownDigest)
				return
			}

			const baseShared = g.schema("OldA", [Item], []).pgSchema("AlphaTest")
			const midShared = g.layer("OldB", [baseShared], [Tag], []).pgSchema("AlphaTest")
			const topShared = g.layer("AlphaTest", [midShared], [], [])
			const exportsList =
				mode === "shared-ordered"
					? [
							{ module: "a.schema.ts", export: "OldA", value: baseShared },
							{ module: "a.schema.ts", export: "OldB", value: midShared },
							{ module: "a.schema.ts", export: "AlphaTest", value: topShared }
						]
					: [
							{ module: "a.schema.ts", export: "AlphaTest", value: topShared },
							{ module: "a.schema.ts", export: "OldB", value: midShared },
							{ module: "a.schema.ts", export: "OldA", value: baseShared }
						]
			const res = descOf(repoRoot, exportsList)
			assert.equal(res.kind, "described")
			if (res.kind !== "described") {
				return
			}
			const [input] = res.inputs
			assert.ok(input !== undefined, "expected one compile input for shared layout")
			assert.ok("pgSchemas" in input.description, "shared layout emits pgSchemas")
			if ("pgSchemas" in input.description) {
				assert.deepEqual(input.description.pgSchemas, [
					{ layer: "OldA", pgSchema: "AlphaTest" },
					{ layer: "OldB", pgSchema: "AlphaTest" }
				])
			}
			const written = encodeInput(input)
			assert.equal(written.kind, "text")
			if (written.kind === "text") {
				const decoded = decodeInput(written.text)
				assert.equal(decoded.kind, "decoded")
				if (decoded.kind === "decoded") {
					const reWritten = encodeInput(decoded.input)
					assert.equal(reWritten.kind, "text")
					if (reWritten.kind === "text") {
						assert.equal(reWritten.text, written.text)
						assert.equal(reWritten.ordered, true)
					}
				}
			}
		}),
	oracle: {
		kind: "specification",
		name: "desc.ts SemanticDesc wire form: omitted pgSchemas for own/identity, canonical NonEmpty pgSchemas set for shared layers"
	},
	kept: [],
	kills: []
})
