/**
 * A text bounded beside a key's other fields (`g.keyTextBytes([ReleaseId, KgId])`) is written as the description's
 * byte bound `beside`, naming the fields' types in the order given, never a count the TypeScript side computed: the
 * engine sizes it from their stored widths. A bound of a count is still `atMost`.
 *
 * Oracle: the specification, keyTextBytes's JSDoc and desc.ts's ByteBound.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import { repoRoot } from "#test/support/files.ts"

const cases = ["beside a key's other fields", "a count of bytes"] as const
type Case = (typeof cases)[number]

const ReleaseId = g.refinement("ReleaseId", g.int8)
const KgId = g.refinement("KgId", g.uuid)

const codeOf = (c: Case) =>
	g.refinement(
		"Code",
		g.str.matchingWithin(
			g.regexDotAll("^.+$"),
			c === "a count of bytes" ? 77 : g.keyTextBytes([ReleaseId, KgId])
		)
	)

export const aKeyTextIsBoundedBesideItsFields = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const Code = codeOf(c)
				const Standard = g.relation(
					"Standard",
					{ release: ReleaseId, id: KgId, code: Code },
					(s) => [s.release, s.code, s.id]
				)
				const L = g.schema("Standards", [Standard], [])
				const described = descOf(
					repoRoot,
					Arr.map(Rec.toEntries({ L, ReleaseId, KgId, Code }), ([name, value]) => ({
						module: "key-text-bytes.schema.ts",
						export: name,
						value
					}))
				)
				assert.ok(described.kind !== "refused", "the layer is described")
				const input = Option.getOrElse(Arr.head(described.inputs), () =>
					assert.fail("one installation")
				)
				const layer = Option.getOrElse(Arr.head(input.description.schemas), () =>
					assert.fail("the layer")
				)
				const code = Option.getOrElse(
					Arr.findFirst(layer.refinements, (r) => r.name === "Code"),
					() => assert.fail("Code")
				)
				assert.ok(code.base.kind === "text", "Code is a text")
				if (code.base.kind === "text") {
					assert.deepEqual(
						code.base.bytes,
						c === "a count of bytes"
							? { kind: "atMost", bytes: 77 }
							: {
									kind: "beside",
									fields: [
										{ kind: "refinement", name: "ReleaseId" },
										{ kind: "refinement", name: "KgId" }
									]
								},
						"its bound as stated: the fields' types, in order, or the count"
					)
				}
			}),
		oracle: { kind: "specification", name: "keyTextBytes's JSDoc and desc.ts's ByteBound" },
		box: "a key text bounded beside its release and id, and one bounded by a count",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/index.ts",
				original:
					'bound: (l) => ({ kind: "beside", fields: [first.type(l), ...rest.map((f) => f.type(l))] }),',
				replacement: 'bound: (l) => ({ kind: "beside", fields: [first.type(l)] }),',
				why: "A field dropped from the bound sizes the text wider than the key's entry leaves it."
			}
		]
	}
)
