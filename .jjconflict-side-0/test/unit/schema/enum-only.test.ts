/**
 * An enumerated type narrowed to some of its values (`E.only([...])`) is written as the enumeration's type of `some`
 * values, in the order given; one narrowed to every value but some (`E.except([...])`) as the values it keeps, in
 * declared order, and leaving none is refused GZ0102; a value of no value of the type, from a JavaScript caller, is
 * refused GZ0102.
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

const cases = [
	"admin alone",
	"a value of no value",
	"every value but admin",
	"every value but every value"
] as const
type Case = (typeof cases)[number]

const StaffRole = g.enumeration("StaffRole", ["admin", "editor", "viewer"])

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
/** The narrowing of a JavaScript caller, which tsc does not see. */
const narrowed = (c: Case) =>
	c === "admin alone"
		? StaffRole.only(["admin"])
		: c === "every value but admin"
			? StaffRole.except(["admin"])
			: c === "every value but every value"
				? StaffRole.except(["admin", "editor", "viewer"])
				: Reflect.apply(StaffRole.only, undefined, [["owner"]])
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** The narrowing of each case, a JavaScript caller's value of no value among them, which tsc refuses (the expected error). */
const narrowed = (c: Case) => {
	switch (c) {
		case "admin alone":
			return StaffRole.only(["admin"])
		case "every value but admin":
			return StaffRole.except(["admin"])
		case "every value but every value":
			return StaffRole.except(["admin", "editor", "viewer"])
		case "a value of no value":
			// @ts-expect-error owner is no value of StaffRole: a narrowing to it is refused by type
			return StaffRole.only(["owner"])
	}
}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
				if (c === "a value of no value" || c === "every value but every value") {
					assert.ok(
						described.kind === "refused" &&
							Arr.some(described.refusals, (r) => r.code === "GZ0102"),
						"a value of no value, and leaving none, is refused GZ0102"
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
				assert.deepEqual(
					Arr.map(admin.definition.attributes, (a) => a.type),
					[
						{ kind: "int8" },
						{
							kind: "enum",
							name: "StaffRole",
							only: {
								kind: "some",
								values: c === "admin alone" ? ["admin"] : ["editor", "viewer"]
							}
						}
					],
					"its role of the values kept: admin alone, or every value but admin in declared order"
				)
			}),
		oracle: { kind: "specification", name: "Enumeration.only's JSDoc and desc.ts's EnumSubset" },
		box: "an enumeration narrowed to one value, to every value but one, to none, and to a value of no value",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/schema.ts",
				original:
					'only: first === undefined ? { kind: "every" } : { kind: "some", values: [first, ...rest] }',
				replacement: 'only: { kind: "every" }',
				why: "A narrowed attribute admits every value, so an editor passes where admin alone may."
			},
			{
				file: "packages/schema/src/schema.ts",
				original: "named.some((v) => !values.some((w) => w === v)),",
				replacement: "false,",
				why: "A value of no value of the type is written, and the engine meets an unknown value."
			},
			{
				file: "packages/schema/src/schema.ts",
				original: "values.filter((v) => !dropped.some((d) => d === v)),",
				replacement: "values,",
				why: "except keeps the values it drops: an admin passes where every role but admin may."
			}
		]
	}
)
