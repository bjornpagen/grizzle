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
import { Array as Arr, Effect, Option, Record as Rec, String as Str } from "effect"
import { repoRoot } from "#test/support/files.ts"

const cases = ["two tuples", "two tuples out of canonical order", "a tuple twice"] as const
type Case = (typeof cases)[number]

const Level = g.enumeration("Level", ["a", "b"])
const Grade = g.relation(
	"Grade",
	{ points: g.int4, level: Level.one, at: g.transactionTime },
	(r) => [r.level]
)
const L = g.schema("Grades", [Grade], [])

/** The program inserting `rows`. */
const seedOf = (rows: Parameters<typeof g.tuples<typeof Grade.heading>>[1]) =>
	g.updateProgram(
		"seedGrades",
		L,
		g.call,
		g.transition(L).changes((u) => [u.insert(Grade, g.tuples(Grade, rows))]),
		[],
		[],
		() => []
	)

const seeds: Readonly<Record<Case, () => unknown>> = {
	"two tuples": () =>
		seedOf([
			{ points: 4n, level: "a" },
			{ points: 3n, level: Level.value.b }
		]),
	"two tuples out of canonical order": () =>
		seedOf([
			{ points: 3n, level: "b" },
			{ points: 4n, level: "a" }
		]),
	"a tuple twice": () =>
		seedOf([
			{ points: 4n, level: "a" },
			{ points: 4n, level: "a" }
		])
}

export const literalTuplesAreValues = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const described = descOf(
					repoRoot,
					Arr.map(Rec.toEntries({ L, seed: seeds[c](), Level }), ([name, value]) => ({
						module: "grades.schema.ts",
						export: name,
						value
					}))
				)
				if (c === "a tuple twice") {
					assert.ok(
						described.kind === "refused" &&
							Arr.some(described.refusals, (r) =>
								Str.endsWith("a set holds two equal elements")(r.message)
							),
						"a tuple stated twice is refused, never written as one"
					)
					return
				}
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
									{ kind: "typed", text: "a", type: { kind: "enum", name: "Level", only: { kind: "every" } } },
									{ kind: "integer", integer: "4" }
								],
								[
									{ kind: "typed", text: "b", type: { kind: "enum", name: "Level", only: { kind: "every" } } },
									{ kind: "integer", integer: "3" }
								]
							]
						},
						"the caller's attributes in canonical order, each tuple's values in it"
					)
				}
			}),
		oracle: { kind: "specification", name: "g.tuples' JSDoc and desc.ts's values RelationExpr" },
		box: "two literal tuples, in and out of canonical order, and one stated twice",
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
