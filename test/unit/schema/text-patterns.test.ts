/**
 * A text type of two patterns (`g.str.matchingAll`, `g.str.matchingAllWithin`) is written as one text type holding
 * both patterns and its byte bound, so a value must match every pattern.
 *
 * Oracle: the specification, g.str's JSDoc and desc.ts's Type `text` (its set of patterns).
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import { repoRoot } from "#test/support/files.ts"

const cases = ["unbounded", "within 16 bytes"] as const
type Case = (typeof cases)[number]

const typeOf = (c: Case) =>
	c === "unbounded"
		? g.str.matchingAll([g.regex("^tag-"), g.regex("-v1$")])
		: g.str.matchingAllWithin([g.regex("^tag-"), g.regex("-v1$")], 16)

export const aTextOfTwoPatternsHoldsBoth = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const Tag = g.relation("Tag", { id: typeOf(c) }, (t) => [t.id])
				const L = g.schema("Tags", [Tag], [])
				const described = descOf(
					repoRoot,
					Arr.map(Rec.toEntries({ L }), ([name, value]) => ({
						module: "tags.schema.ts",
						export: name,
						value
					}))
				)
				assert.ok(described.kind !== "refused", `${c} is described`)
				const input = Option.getOrElse(Arr.head(described.inputs), () =>
					assert.fail("one installation")
				)
				const layer = Option.getOrElse(Arr.head(input.description.schemas), () =>
					assert.fail("the layer")
				)
				const tag = Option.getOrElse(Arr.head(layer.relations), () => assert.fail("Tag"))
				assert.ok(tag.definition.kind === "base", "Tag is a base relation")
				if (tag.definition.kind === "base") {
					const type = Option.getOrElse(Arr.head(tag.definition.attributes), () =>
						assert.fail("id")
					).type
					assert.ok(type.kind === "text", "id is a text")
					if (type.kind === "text") {
						assert.deepEqual(
							{ patterns: Arr.map(type.patterns, (p) => p.source), bytes: type.bytes },
							{
								patterns: ["-v1$", "^tag-"],
								bytes: c === "unbounded" ? { kind: "unbounded" } : { kind: "atMost", bytes: 16 }
							},
							"both patterns, a set in canonical order, and the bound"
						)
					}
				}
			}),
		oracle: { kind: "specification", name: "g.str's JSDoc and desc.ts's text Type" },
		box: "a text of two patterns, unbounded and within 16 bytes",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/index.ts",
				original:
					"\tmatchingAll: (patterns) =>\n\t\ttextType(\n\t\t\tpatterns.map((p) => p.pattern),",
				replacement:
					"\tmatchingAll: (patterns) =>\n\t\ttextType(\n\t\t\tpatterns.slice(0, 1).map((p) => p.pattern),",
				why: "A text of two patterns keeps only its first, so a value matching only it passes."
			}
		]
	}
)
