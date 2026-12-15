/**
 * A cell's arm read as a source, held by the type checker: its tag is one of the sum's arms, its attributes the arm's
 * own, and its cell a term of the sum. Each `@ts-expect-error` states a form tsc must refuse (an unused directive is
 * itself an error, so a form that loosens fails the typecheck).
 */

import * as g from "@bjornpagen/grizzle-schema"

const BaseType = g.enumeration("BaseType", ["pair", "point"])
const QtiValue = g.sum(
	"QtiValue",
	BaseType,
	{ pair: { least: g.int4, greatest: g.int4 }, point: { x: g.int4 } },
	{ pair: g.noCheck, point: g.noCheck }
)
const Cell = g.relation("Cell", { id: g.int8, value: QtiValue, n: g.int4 }, (c) => [c.id])
const L = g.schema("Arms", [Cell], [])

export const points = g.query("points", L).rule((r) => {
	const { c } = r.vars({ c: Cell })
	const { p } = r.vars({ p: QtiValue.arm(c.value, "point") })
	p.x satisfies g.Expr<g.Prim<"int4">, "p.x">
	// @ts-expect-error a point has no least: another arm's attribute
	p.least
	// @ts-expect-error a tag of no arm
	QtiValue.arm(c.value, "line")
	// @ts-expect-error a cell is a term of the sum, never another column
	QtiValue.arm(c.n, "point")
	return r
		.atom(Cell, { id: c.id, value: c.value })
		.atom(QtiValue.arm(c.value, "point"), { x: p.x })
		.project({ id: c.id, x: p.x })
})

/** A sum's value as the host holds it on the wire (v1's VariantValueOf): a tagged union of its arms' host wire values. */
export const pair: g.SumValueOf<typeof QtiValue> = { tag: "pair", least: 1, greatest: 2 }
export const point: g.SumValueOf<typeof QtiValue> = { tag: "point", x: 3 }
// @ts-expect-error an int4 arm attribute is number on the wire, never bigint
export const bigIntPoint: g.SumValueOf<typeof QtiValue> = { tag: "point", x: 3n }
// @ts-expect-error a point holds no least
export const mixed: g.SumValueOf<typeof QtiValue> = { tag: "point", least: 1 }
// @ts-expect-error a tag of no arm
export const stray: g.SumValueOf<typeof QtiValue> = { tag: "line", x: 3 }
