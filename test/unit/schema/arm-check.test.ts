/**
 * A sum's arm checks (`g.sum`'s fourth argument): an arm's `g.armCheck` is written as its check, a predicate over the
 * arm's own attributes (`field` leaves), and `g.noCheck` as none.
 *
 * Oracle: the specification, g.armCheck's JSDoc and desc.ts's SumArm `check`.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import { repoRoot } from "#test/support/files.ts"

const cases = ["a checked arm beside an unchecked one"] as const
type Case = (typeof cases)[number]

const BaseType = g.enumeration("BaseType", ["pair", "point"])
const QtiValue = g.sum(
	"QtiValue",
	BaseType,
	{ pair: { least: g.int4, greatest: g.int4 }, point: { x: g.int4 } },
	{ pair: g.armCheck((a) => g.le(a.least, a.greatest)), point: g.noCheck }
)
const Cell = g.relation("Cell", { id: g.int8, value: QtiValue }, (c) => [c.id])
const L = g.schema("Cells", [Cell], [])

export const anArmCheckIsItsArmsPredicate = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (_: Case) =>
			Effect.sync(() => {
				const described = descOf(
					repoRoot,
					Arr.map(Rec.toEntries({ L, QtiValue, BaseType }), ([name, value]) => ({
						module: "cells.schema.ts",
						export: name,
						value
					}))
				)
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
		box: "a sum of a checked and an unchecked arm",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/schema.ts",
				original: 'check: (l: Lower): D.Check => ({ kind: "check", predicate: p.expr(l) })',
				replacement: 'check: (l: Lower): D.Check => ({ kind: "none" })',
				why: "An arm's check is dropped, so a pair whose least passes its greatest is stored."
			}
		]
	}
)
