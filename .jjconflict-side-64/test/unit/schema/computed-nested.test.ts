/**
 * A computed attribute reads stored attributes alone: g.withComputed over a heading holding a computed attribute (a
 * nested g.withComputed, which tsc admits since a type parameter's heading states no per-attribute conditional) is
 * refused GZ0102 where it was written, naming the attribute.
 *
 * Oracle: the specification, index.ts withComputed's stored attributes.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { repoRoot } from "#test/support/files.ts"

const cases = ["nested", "flat"] as const
type Case = (typeof cases)[number]

const headingOf = (c: Case) => {
	const inner = g.withComputed({ n: g.natural }, (r) => ({
		next: g.computed(g.natural, g.add(r.n, g.natural.of(1n)))
	}))
	return c === "nested"
		? g.withComputed(inner, (r) => ({
				after: g.computed(g.natural, g.add(r.next, g.natural.of(1n)))
			}))
		: inner
}

export const aComputedAttributeReadsStoredAttributesAlone = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const W = g.relation("W", headingOf(c), (r) => [r.n])
				const L = g.schema("Computed", [W], [])
				const described = descOf(repoRoot, [
					{ module: "computed.schema.ts", export: "L", value: L }
				])
				const refused =
					described.kind === "refused" &&
					Arr.some(
						described.refusals,
						(r) =>
							r.code === "GZ0102" &&
							Str.includes("computed attribute next is read by another computed attribute")(
								r.message
							)
					)
				assert.ok(
					c === "nested" ? refused : described.kind === "described",
					`${c} is ${c === "nested" ? "refused" : "described"}`
				)
			}),
		oracle: { kind: "specification", name: "index.ts withComputed's stored attributes" },
		box: "a computed attribute over a stored one, and one over a computed one",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/index.ts",
				original: '\t\t\tisBaseField(spec) && spec.writeKind === "computed"\n',
				replacement: "\t\t\tfalse\n",
				why: "A computed attribute reading another is described, and the engine reads a computed column's expression over one."
			}
		]
	}
)
