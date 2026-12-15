/**
 * A sum's arm checks (`g.sum`'s fourth argument): an arm's `g.armCheck` is written as its check, a predicate over the
 * arm's own attributes (`field` leaves), and `g.noCheck` as none. A JavaScript caller's omitted fourth argument, or
 * an arm it states no check of, is refused GZ0103 naming the sum and the arm, never read as unchecked.
 *
 * Oracle: the specification, g.armCheck's JSDoc and desc.ts's SumArm `check`.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec, String as Str } from "effect"
import { repoRoot } from "#test/support/files.ts"

const cases = [
	"a checked arm beside an unchecked one",
	"no checks argument",
	"an arm stated no check"
] as const
type Case = (typeof cases)[number]

const BaseType = g.enumeration("BaseType", ["pair", "point"])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
const arms = { pair: { least: g.int4, greatest: g.int4 }, point: { x: g.int4 } }

/** The sum as each case's caller declares it: a JavaScript caller's arguments tsc does not see. */
const sumOf = (c: Case) =>
	c === "a checked arm beside an unchecked one"
		? g.sum("QtiValue", BaseType, arms, {
				pair: g.armCheck((a) => g.le(a.least, a.greatest)),
				point: g.noCheck
			})
		: Reflect.apply(
				g.sum,
				undefined,
				c === "no checks argument"
					? ["QtiValue", BaseType, arms]
					: ["QtiValue", BaseType, arms, { pair: g.noCheck, point: { kind: "check" } }]
			)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
const arms = { pair: { least: g.int4, greatest: g.int4 }, point: { x: g.int4 } } as const

/** The sum as each case's caller declares it: a JavaScript caller's arguments, which tsc refuses (the expected errors). */
const sumOf = (c: Case) => {
	switch (c) {
		case "a checked arm beside an unchecked one":
			return g.sum("QtiValue", BaseType, arms, {
				pair: g.armCheck((a) => g.le(a.least, a.greatest)),
				point: g.noCheck
			})
		case "no checks argument":
			// @ts-expect-error a sum states every arm's check: a caller omitting the fourth argument is refused by type
			return g.sum("QtiValue", BaseType, arms)
		case "an arm stated no check":
			// @ts-expect-error an arm's check is g.armCheck's or g.noCheck: a bare check node is refused by type
			return g.sum("QtiValue", BaseType, arms, { pair: g.noCheck, point: { kind: "check" } })
	}
}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export const anArmCheckIsItsArmsPredicate = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const QtiValue = sumOf(c)
				const Cell = g.relation("Cell", { id: g.int8, value: QtiValue }, (r) => [r.id])
				const L = g.schema("Cells", [Cell], [])
				const described = descOf(
					repoRoot,
					Arr.map(Rec.toEntries({ L, QtiValue, BaseType }), ([name, value]) => ({
						module: "cells.schema.ts",
						export: name,
						value
					}))
				)
				if (c !== "a checked arm beside an unchecked one") {
					const arm = c === "no checks argument" ? "pair" : "point"
					assert.ok(
						described.kind === "refused" &&
							Arr.some(
								described.refusals,
								(r) =>
									r.code === "GZ0103" &&
									Str.includes(`QtiValue's arm ${arm} states no check`)(r.message)
							),
						"an arm of no check is refused GZ0103, naming the sum and the arm"
					)
					return
				}
				assert.ok(described.kind !== "refused", "the sum is described")
				const input = Option.getOrElse(Arr.head(described.inputs), () =>
					assert.fail("one installation")
				)
				const layer = Option.getOrElse(Arr.head(input.description.schemas), () =>
					assert.fail("the layer")
				)
				const sum = Option.getOrElse(Arr.head(layer.sums), () => assert.fail("the sum"))
				assert.deepEqual(
					Arr.map(sum.arms, (a) => [a.tag, a.check]),
					[
						[
							"pair",
							{
								kind: "check",
								predicate: {
									kind: "compare",
									op: "le",
									left: { kind: "field", attribute: "least" },
									right: { kind: "field", attribute: "greatest" }
								}
							}
						],
						["point", { kind: "none" }]
					],
					"the checked arm's predicate over its fields, the other none"
				)
			}),
		oracle: { kind: "specification", name: "g.armCheck's JSDoc and desc.ts's SumArm check" },
		box: "a sum of a checked and an unchecked arm, one of no checks argument, and one whose arm states no check",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/schema.ts",
				original: 'check: (l: Lower): D.Check => ({ kind: "check", predicate: p.expr(l) })',
				replacement: 'check: (l: Lower): D.Check => ({ kind: "none" })',
				why: "An arm's check is dropped, so a pair whose least passes its greatest is stored."
			},
			{
				file: "packages/schema/src/schema.ts",
				original: 'return { kind: "absent" }',
				replacement: "return noCheck",
				why: "An omitted check is read as none (or crashes describe), so a JavaScript caller's sum is silently unchecked."
			}
		]
	}
)
