/**
 * A refinement's literal is typed by the refinement, never by its base: `Micros.of(Decimal.ofInteger(0n))` describes as
 * `{ kind: "typed", type: { kind: "refinement", name: "Micros" }, text: "0" }` wherever it stands, so a cond's zero arm
 * beside `g.cast(Micros, …)` is one type with it (qti-pie's sittings PartStretch.reached, which described the zero as a
 * bare numeric(20, 0) and was refused GZ0205).
 *
 * Oracle: the specification, refinementOf's `of` in packages/schema/src/schema.ts.
 */

import * as g from "@bjornpagen/grizzle-schema"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
import type * as D from "@bjornpagen/grizzle-schema/desc"
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import { repoRoot } from "#test/support/files.ts"

const Micros = g.refinement("Micros", g.numericOf(20, 0))
const Stretch = g.relation(
	"Stretch",
	{ id: g.int8, raw: g.numericOf(20, 0), reached: Micros },
	(s) => [s.id]
)
const zero = Micros.of(g.Decimal.ofInteger(0n))
const reached = g.tupleConstraint("reached_or_zero", g.hidden, Stretch, (s) =>
	g.eq(s.reached, g.cond(g.eq(s.raw, s.raw), zero, g.cast(Micros, s.raw)))
)
const L = g.schema("Stretches", [Stretch], [reached])

/** Every literal value anywhere in a described node. */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
const literalsIn = (node: unknown): ReadonlyArray<D.Value> => {
=======
const literalsIn = (node: unknown): ReadonlyArray<unknown> => {
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
const literalsIn = (node: unknown): ReadonlyArray<unknown> => {
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
const literalsIn = (node: unknown): ReadonlyArray<unknown> => {
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	if (Arr.isArray(node)) {
		return Arr.flatMap(node, literalsIn)
	}
	if (typeof node !== "object" || node === null) {
		return []
	}
	const record: Readonly<Record<string, unknown>> = { ...node }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	const own: ReadonlyArray<D.Value> =
		record["kind"] === "literal" && typeof record["value"] === "object"
			? [record["value"] as D.Value]
			: []
=======
	const own: ReadonlyArray<unknown> =
		record["kind"] === "literal" && typeof record["value"] === "object" ? [record["value"]] : []
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	const own: ReadonlyArray<unknown> =
		record["kind"] === "literal" && typeof record["value"] === "object" ? [record["value"]] : []
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	const own: ReadonlyArray<unknown> =
		record["kind"] === "literal" && typeof record["value"] === "object" ? [record["value"]] : []
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	return [...own, ...Arr.flatMap(Rec.values(record), literalsIn)]
}

const cases = ["the zero arm of a cond"] as const
type Case = (typeof cases)[number]

export const aRefinementsLiteralIsTypedByTheRefinement = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (_c: Case) =>
			Effect.sync(() => {
				const described = descOf(repoRoot, [
					{ module: "stretches.schema.ts", export: "L", value: L }
				])
				assert.ok(described.kind !== "refused", "the schema is described")
				const input = Option.getOrElse(Arr.head(described.inputs), () =>
					assert.fail("one installation")
				)
				assert.deepEqual(
					literalsIn(input.description),
					[{ kind: "typed", type: { kind: "refinement", name: "Micros" }, text: "0" }],
					"Micros.of(0) is a literal of Micros"
				)
			}),
		oracle: { kind: "specification", name: "refinementOf's of in packages/schema/src/schema.ts" },
		box: "a refinement's literal in a cond's arm beside a cast to the refinement",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/schema.ts",
				original: '(l) => ({ kind: "typed", type: type(l), text: valueText(inner.value(l)) }),',
				replacement: "inner.value,",
				why: "The literal decays to its base's numeric(20, 0), so the cond's two arms are two types (GZ0205)."
			}
		]
	}
)
