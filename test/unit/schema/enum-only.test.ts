/**
 * An enumerated type narrowed to some of its values (`E.only([...])`) is written as the enumeration's type of `some`
 * values, in the order given; a value of no value of the type, from a JavaScript caller, is refused GZ0102.
 *
 * Oracle: the specification, Enumeration.only's JSDoc and desc.ts's EnumSubset.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import { repoRoot } from "#test/support/files.ts"

const cases = ["admin alone", "a value of no value"] as const
type Case = (typeof cases)[number]

const StaffRole = g.enumeration("StaffRole", ["admin", "editor"])

/** The narrowing of a JavaScript caller, which tsc does not see. */
const narrowed = (c: Case) =>
	c === "admin alone"
		? StaffRole.only(["admin"])
		: Reflect.apply(StaffRole.only, undefined, [["owner"]])

export const aNarrowedEnumerationIsSomeOfItsValues = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const Admin = g.relation("Admin", { id: g.int8, role: narrowed(c) }, (a) => [a.id])
				const L = g.schema("Staff", [Admin], [])
				const described = descOf(
					repoRoot,
					Arr.map(Rec.toEntries({ L, StaffRole }), ([name, value]) => ({
						module: "enum-only.schema.ts",
						export: name,
						value
					}))
				)
				if (c === "a value of no value") {
					assert.ok(
						described.kind === "refused" &&
							Arr.some(described.refusals, (r) => r.code === "GZ0102"),
						"a value of no value is refused GZ0102"
					)
					return
				}
				assert.ok(described.kind !== "refused", "admin alone is described")
				const input = Option.getOrElse(Arr.head(described.inputs), () =>
					assert.fail("one installation")
				)
				const layer = Option.getOrElse(Arr.head(input.description.schemas), () =>
					assert.fail("the layer")
				)
				const admin = Option.getOrElse(Arr.head(layer.relations), () => assert.fail("Admin"))
				assert.ok(admin.definition.kind === "base", "Admin is a base relation")
				if (admin.definition.kind === "base") {
					assert.deepEqual(
						Arr.map(admin.definition.attributes, (a) => a.type),
						[
							{ kind: "int8" },
							{ kind: "enum", name: "StaffRole", only: { kind: "some", values: ["admin"] } }
						],
						"its role of StaffRole's admin alone"
					)
				}
			}),
		oracle: { kind: "specification", name: "Enumeration.only's JSDoc and desc.ts's EnumSubset" },
		box: "an enumeration narrowed to one value, and to a value of no value",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/schema.ts",
				original: 'only: { kind: "some", values: [first, ...rest] }',
				replacement: 'only: { kind: "every" }',
				why: "A narrowed attribute admits every value, so an editor passes where admin alone may."
			},
			{
				file: "packages/schema/src/schema.ts",
				original: "chosen.some((v) => !values.includes(v)),",
				replacement: "false,",
				why: "A value of no value of the type is written, and the engine meets an unknown value."
			}
		]
	}
)
