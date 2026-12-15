/**
 * A layer's relations by name, a publish of each relation from its own parameter, and a relation parameter less an
 * attribute, as described: `Notes.relations` holds its own relations and its bases', `u.insertEach` inserts each
 * relation from its `g.tuplesOfEach` parameter of its name, and `.without` drops the attributes named.
 *
 * Oracle: the specification, schema.ts HoldsRelations', program.ts insertEach's and query.ts without's JSDoc.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Order, Record as Rec } from "effect"
=======
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec } from "effect"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec } from "effect"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec } from "effect"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { repoRoot } from "#test/support/files.ts"

const Package = g.relation("Package", { name: g.str.bytes(40) }, (r) => [r.name])
const Item = g.relation("Item", { id: g.int8, pkg: g.str.bytes(40) }, (r) => [r.id])
const Note = g.relation("Note", { id: g.int8 }, (r) => [r.id])
const Qti = g.schema("Qti", [Package, Item], [])
const Notes = g.layer("Notes", [Qti], [Note], [])

const publish = g.updateProgram(
	"publish",
	Qti,
	g.call,
	g
		.transition(Qti)
		.params(g.tuplesOfEach([Package, Item]))
		.changes((u, p) => [...u.insertEach([Package, Item], p)]),
	[],
	[],
	() => []
)

const cases = [
	"a layer's relations by name",
	"a publish of each relation",
	"a parameter less an attribute"
] as const
type Case = (typeof cases)[number]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
const sorted = (xs: ReadonlyArray<string>): ReadonlyArray<string> => Arr.sort(xs, Order.String)

=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export const relationsAreHeldAndWrittenByName = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				switch (c) {
					case "a layer's relations by name":
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
						return assert.deepEqual(
							sorted(Rec.keys(Notes.relations)),
							["Item", "Note", "Package"],
							"a layer holds its own relations and its bases', by name"
						)
					case "a parameter less an attribute":
						return assert.deepEqual(
							sorted(Rec.keys(g.tuplesOf(Item).without("pkg").relationParam)),
							["id"],
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
						return assertThat(
							Rec.keys(Notes.relations),
							setOf(["Item", "Note", "Package"]),
							"a layer holds its own relations and its bases', by name"
						)
					case "a parameter less an attribute":
						return assertThat(
							Rec.keys(g.tuplesOf(Item).without("pkg").relationParam),
							setOf(["id"]),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
							"the attribute named is dropped"
						)
					case "a publish of each relation": {
						const described = descOf(repoRoot, [
							{ module: "publish.schema.ts", export: "Qti", value: Qti },
							{ module: "publish.schema.ts", export: "publish", value: publish }
						])
						assert.ok(described.kind === "described", "the publish is described")
						const program = Arr.flatMap(described.inputs, (i) =>
							Arr.flatMap(i.description.schemas, (s) => s.updatePrograms)
						)[0]
						assert.ok(program !== undefined, "one update program")
						const changes = Arr.flatMap(program.strata, (s) => s.changes)
						return assert.deepEqual(
							Arr.map(changes, (ch) => [
								ch.target.kind === "relation" ? ch.target.name : "",
								ch.branches[0].tuples.kind === "param" ? ch.branches[0].tuples.name : ""
							]),
							[
								["Item", "Item"],
								["Package", "Package"]
							],
							"each relation inserted from its parameter of its name"
						)
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "schema.ts HoldsRelations', program.ts insertEach's and query.ts without's JSDoc"
		},
		box: "a layer over a base, a publish of two relations, and one relation parameter less an attribute",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/program.ts",
				original: "\t\t\t\treturn tuples === undefined ? [] : [insert(r, tuples)]\n",
				replacement: "\t\t\t\treturn []\n",
				why: "A publish inserts none of its relations."
			}
		]
	}
)
