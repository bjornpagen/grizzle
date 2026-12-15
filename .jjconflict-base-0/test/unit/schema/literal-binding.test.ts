/**
 * Host literals in an atom's bindings: an enumerated type's value bound by its name is written as the value its handle
 * is (`Kind.value.x`), a literal of the type, and a bool or integer host value as its literal; a name of no value of the
 * type is refused where the rule is built (a JavaScript caller's, which tsc does not see).
 *
 * Oracle: the specification, Enumeration.one's JSDoc and rule.ts's termOf.
 */

import * as g from "@bjornpagen/grizzle-schema"
import type * as D from "@bjornpagen/grizzle-schema/desc"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import { repoRoot } from "#test/support/files.ts"

const cases = ["literals by name", "a name of no value"] as const
type Case = (typeof cases)[number]

const Interaction = g.enumeration("Interaction", [
	"qti-extended-text-interaction",
	"qti-choice-interaction"
])
const Part = g.relation(
	"Part",
	{ id: g.int8, kind: Interaction.one, blocking: g.bool, weight: g.int4 },
	(p) => [p.id]
)
const L = g.schema("Literals", [Part], [])

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
/** A JavaScript caller's name, of no value of Interaction: a literal tsc never sees. */
const unknownName = (): g.Valued<readonly ["enum", "Interaction", "ordered"]> =>
	Reflect.apply(Interaction.one.of, undefined, ["qti-slider-interaction"])
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** A JavaScript caller's name, of no value of Interaction, which tsc refuses (the expected error). */
const unknownName = (): g.Valued<readonly ["enum", "Interaction", "ordered"]> =>
	// @ts-expect-error qti-slider-interaction is no value of Interaction: refused by type
	Interaction.one.of("qti-slider-interaction")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

const reads: Readonly<Record<Case, () => unknown>> = {
	"literals by name": () =>
		g.query("blockingText", L).rule((r) => {
			const { p } = r.vars({ p: Part })
			return r
				.atom(Part, { id: p.id, kind: "qti-extended-text-interaction", blocking: true, weight: 3n })
				.project({ id: p.id })
		}),
	"a name of no value": () =>
		g.query("noSuchValue", L).rule((r) => {
			const { p } = r.vars({ p: Part })
			return r.atom(Part, { id: p.id, kind: unknownName() }).project({ id: p.id })
		})
}

/** The literal bindings of the query's one atom, by attribute. */
const literalBindings = (q: D.Query): ReadonlyArray<readonly [string, D.Value]> =>
	q.body.kind === "rules"
		? Arr.flatMap(q.body.arms[0].atoms, (a) =>
				Arr.flatMap(a.bindings, (b) =>
					b.value.kind === "literal" ? [[b.attribute, b.value.value] as const] : []
				)
			)
		: []

export const aHostLiteralBindsAsItsTypesLiteral = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const described = descOf(
					repoRoot,
					Arr.map(Rec.toEntries({ L, read: reads[c]() }), ([name, value]) => ({
						module: "literals.schema.ts",
						export: name,
						value
					}))
				)
				if (c === "a name of no value") {
					assert.ok(
						described.kind === "refused" &&
							Arr.some(described.refusals, (r) => r.code === "GZ0102"),
						"a name of no value of the type is refused GZ0102"
					)
					return
				}
				assert.ok(described.kind !== "refused", "literals by name are described")
				const input = Option.getOrElse(Arr.head(described.inputs), () =>
					assert.fail("one installation")
				)
				const layer = Option.getOrElse(Arr.head(input.description.schemas), () =>
					assert.fail("the layer")
				)
				const query = Option.getOrElse(Arr.head(layer.queries), () => assert.fail("the query"))
				assert.deepEqual(
					literalBindings(query),
					[
						["blocking", { kind: "boolean", boolean: true }],
						[
							"kind",
							{
								kind: "typed",
								text: "qti-extended-text-interaction",
								type: { kind: "enum", name: "Interaction", only: { kind: "every" } }
							}
						],
						["weight", { kind: "integer", integer: "3" }]
					],
					"each literal as its type writes it"
				)
			}),
		oracle: { kind: "specification", name: "Enumeration.one's JSDoc and rule.ts's termOf" },
		box: "an enumerated value, a bool and an integer bound by host value, and a name of no value",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/schema.ts",
				original: "\t\t\tof: member\n\t\t},\n\t\tonly:",
				replacement: "\t\t\tof: (v: Vs) => member(values[0] ?? v)\n\t\t},\n\t\tonly:",
				why: "Every name binds the type's first value, so a read of extended-text parts reads choice parts."
			},
			{
				file: "packages/schema/src/schema.ts",
				original: "\t\t\t\t!values.includes(v),\n",
				replacement: "\t\t\t\tfalse,\n",
				why: "A name of no value is written as a literal the database refuses at install, not where the rule is built."
			}
		]
	}
)
