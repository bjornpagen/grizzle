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
	// @ts-expect-error line is no arm of QtiValue: refused by type
	const line: typeof pair = QtiValue.arm(cell, "line")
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

export const sumFieldInOnLowersToTermSumFieldForKeyAndInclusion = property.exhaust(
	finite((source) => source.draw(element(["key", "inclusion"] as const))),
	{
		needs: {},
		situations: [],
		check: () => (kind) =>
			Effect.sync(() => {
				const Target = g.relation("Target", { least: g.int4, greatest: g.int4 }, (t) => [
					t.least,
					t.greatest
				])
				const constraint =
					kind === "key"
						? g.key(
								"UniquePair",
								g.hidden,
								g.on(Cell, (c) => [
									QtiValue.field(c.value, "pair", "least"),
									QtiValue.field(c.value, "pair", "greatest")
								])
							)
						: g.inclusion(
								"PairInTarget",
								g.hidden,
								g.on(Cell, (c) => [
									QtiValue.field(c.value, "pair", "least"),
									QtiValue.field(c.value, "pair", "greatest")
								]),
								g.on(Target, (t) => [t.least, t.greatest])
							)
				const S = g.schema("S", [Cell, Target], [constraint])
				const described = descOf(repoRoot, [{ module: "arm.schema.ts", export: "S", value: S }])
				assert.ok(
					described.kind !== "refused",
					`sum-arm key/inclusion is described: ${described.kind === "refused" ? JSON.stringify(described.refusals) : ""}`
				)
				const input = Option.getOrElse(Arr.head(described.inputs), () =>
					assert.fail("one installation")
				)
				const layer = Option.getOrElse(Arr.head(input.description.schemas), () =>
					assert.fail("the layer S")
				)
				const c = Option.getOrElse(Arr.head(layer.constraints), () => assert.fail("the constraint"))
				const expectedTerms = [
					{ kind: "sumField", attribute: "value", tag: "pair", field: "least" },
					{ kind: "sumField", attribute: "value", tag: "pair", field: "greatest" }
				] as const
				if (kind === "key") {
					assert.ok(c.rule.kind === "key", "constraint lowers as a key rule")
					assert.deepEqual(c.rule.side.terms, expectedTerms)
				} else {
					assert.ok(c.rule.kind === "inclusion", "constraint lowers as an inclusion rule")
					assert.deepEqual(c.rule.from.terms, expectedTerms)
				}
			}),
		oracle: {
			kind: "specification",
			name: "Sum.field inside g.on lowers to TermSumField for g.key and g.inclusion"
		},
		box: "sum-arm field terms in g.key and g.inclusion",
		kept: [],
		kills: []
	}
)
