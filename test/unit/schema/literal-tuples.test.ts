/**
 * A change's literal tuples (`g.tuples(R, [...])`) are written as the change's tuples, a `values` expression over the
 * attributes its relation's caller writes in canonical order, each tuple's values in that order.
 *
 * Oracle: the specification, g.tuples' JSDoc and desc.ts's RelationExpr `values`.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import { repoRoot } from "#test/support/files.ts"

const cases = ["two tuples"] as const
type Case = (typeof cases)[number]

const Level = g.enumeration("Level", ["a", "b"])
const Grade = g.relation(
	"Grade",
	{ points: g.int4, level: Level.one, at: g.transactionTime },
	(r) => [r.level]
)
const L = g.schema("Grades", [Grade], [])

const seed = g.updateProgram(
	"seedGrades",
	L,
	g.call,
	g.transition(L).changes((u) => [
		u.insert(
			Grade,
			g.tuples(Grade, [
				{ points: 4n, level: "a" },
				{ points: 3n, level: Level.value.b }
			])
		)
	]),
	[],
	() => []
)

export const literalTuplesAreValues = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (_: Case) =>
			Effect.sync(() => {
				const described = descOf(
					repoRoot,
					Arr.map(Rec.toEntries({ L, seed, Level }), ([name, value]) => ({
						module: "grades.schema.ts",
						export: name,
						value
					}))
				)
				assert.ok(described.kind !== "refused", "the program is described")
				const input = Option.getOrElse(Arr.head(described.inputs), () =>
					assert.fail("one installation")
				)
				const layer = Option.getOrElse(Arr.head(input.description.schemas), () =>
					assert.fail("the layer")
				)
				const program = Option.getOrElse(Arr.head(layer.updatePrograms), () =>
					assert.fail("the program")
				)
				const tuples = program.strata[0].changes[0].branches[0].tuples
				assert.ok(tuples.kind === "expr" && tuples.body.kind === "values", "the tuples are values")
				if (tuples.kind === "expr" && tuples.body.kind === "values") {
					assert.deepEqual(
						{
							heading: Arr.map(tuples.body.heading, (a) => a.name),
							tuples: tuples.body.tuples
						},
						{
							heading: ["level", "points"],
							tuples: [
								[
									{ kind: "text", text: "a" },
									{ kind: "integer", integer: "4" }
								],
								[
									{ kind: "text", text: "b" },
									{ kind: "integer", integer: "3" }
								]
							]
						},
						"the caller's attributes in canonical order, each tuple's values in it"
					)
				}
			}),
		oracle: { kind: "specification", name: "g.tuples' JSDoc and desc.ts's values RelationExpr" },
		box: "two literal tuples of a relation with a database-written attribute",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/program.ts",
				original:
					"\t\t\t.filter(([, spec]) => !isBaseField(spec))\n\t\t\t.toSorted(([a], [b]) => compareCodePoints(a, b))",
				replacement: "\t\t\t.filter(([, spec]) => !isBaseField(spec))",
				why: "The heading is written in its declared order, not the set's canonical one, so the description is no canonical text."
			},
			{
				file: "packages/schema/src/program.ts",
				original: "\t\t\t.filter(([, spec]) => !isBaseField(spec))\n\t\t\t.toSorted(",
				replacement: "\t\t\t.toSorted(",
				why: "A tuple states an attribute the database writes, which the engine refuses."
			}
		]
	}
)
