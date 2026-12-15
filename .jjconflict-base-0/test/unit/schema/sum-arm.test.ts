/**
 * A cell's arm read as a source (`QtiValue.arm(c.value, "pair")`, v1's `Variant.arm`): an atom over it is written as
 * the description's `sumArm` source naming the cell's term and the tag, its bindings the arm's attributes; a tag of no
 * arm, from a JavaScript caller, is refused GZ0103 naming the sum.
 *
 * Oracle: the specification, Sum.arm's JSDoc and desc.ts's Source `sumArm`.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import { repoRoot } from "#test/support/files.ts"

const cases = ["the pair arm", "a tag of no arm"] as const
type Case = (typeof cases)[number]

const BaseType = g.enumeration("BaseType", ["pair", "point"])
const QtiValue = g.sum(
	"QtiValue",
	BaseType,
	{ pair: { least: g.int4, greatest: g.int4 }, point: { x: g.int4 } },
	{ pair: g.noCheck, point: g.noCheck }
)
const Cell = g.relation("Cell", { id: g.int8, value: QtiValue }, (c) => [c.id])
const L = g.schema("Cells", [Cell], [])

/** The arm each case reads: a JavaScript caller's tag of no arm, which tsc does not see. */
const armOf = (c: Case, cell: g.Expr<typeof QtiValue.ty, "c.value">) => {
	const pair = QtiValue.arm(cell, "pair")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	const line: typeof pair = Reflect.apply(QtiValue.arm, undefined, [cell, "line"])
=======
	// @ts-expect-error line is no arm of QtiValue: refused by type
	const line: typeof pair = QtiValue.arm(cell, "line")
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	// @ts-expect-error line is no arm of QtiValue: refused by type
	const line: typeof pair = QtiValue.arm(cell, "line")
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	// @ts-expect-error line is no arm of QtiValue: refused by type
	const line: typeof pair = QtiValue.arm(cell, "line")
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	return c === "the pair arm" ? pair : line
}

export const anArmIsASourceOfItsCellsArm = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const pairs = g.query("pairs", L).rule((r) => {
					const { c: cell } = r.vars({ c: Cell })
					const { p } = r.vars({ p: QtiValue.arm(cell.value, "pair") })
					return r
						.atom(Cell, { id: cell.id, value: cell.value })
						.atom(armOf(c, cell.value), { least: p.least, greatest: p.greatest })
						.project({ id: cell.id, least: p.least })
				})
				const described = descOf(
					repoRoot,
					Arr.map(Rec.toEntries({ L, QtiValue, BaseType, pairs }), ([name, value]) => ({
						module: "arm.schema.ts",
						export: name,
						value
					}))
				)
				if (c === "a tag of no arm") {
					assert.ok(
						described.kind === "refused" &&
							Arr.some(
								described.refusals,
								(r) => r.code === "GZ0103" && r.message === "QtiValue has no arm line"
							),
						"a tag of no arm is refused GZ0103, naming the sum"
					)
					return
				}
				assert.ok(described.kind !== "refused", "the read is described")
				const input = Option.getOrElse(Arr.head(described.inputs), () =>
					assert.fail("one installation")
				)
				const layer = Option.getOrElse(Arr.head(input.description.schemas), () =>
					assert.fail("the layer")
				)
				const query = Option.getOrElse(Arr.head(layer.queries), () => assert.fail("the query"))
				assert.ok(query.body.kind === "rules", "a union of rules")
				const atom = Option.getOrElse(Arr.get(query.body.arms[0].atoms, 1), () =>
					assert.fail("the arm's atom")
				)
				assert.deepEqual(
					atom.source,
					{
						kind: "sumArm",
						cell: { atom: 0, attribute: "value", kind: "attribute" },
						tag: "pair"
					},
					"the arm's atom reads the cell's arm pair"
				)
			}),
		oracle: { kind: "specification", name: "Sum.arm's JSDoc and desc.ts's Source sumArm" },
		box: "a rule reading a cell's pair arm, and a JavaScript caller's tag of no arm",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/schema.ts",
				original: 'source: (l: Lower): D.Source => ({ kind: "sumArm", cell: cell.expr(l), tag })',
				replacement:
					'source: (l: Lower): D.Source => ({ kind: "sumArm", cell: cell.expr(l), tag: "point" })',
				why: "The atom reads another arm: a pair's rows are read as points, and points' as pairs."
			}
		]
	}
)
