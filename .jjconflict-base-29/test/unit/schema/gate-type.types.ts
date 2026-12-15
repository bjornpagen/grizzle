/**
 * A gate's type is the canonical surface's (`g.Gate`, from `@bjornpagen/grizzle/schema`): a gate constant and a helper
 * building one by its argument are annotated with it, and a query and an update program take them as gates; a term
 * reading a row is no `g.Gate` (an unused `@ts-expect-error` is itself an error, so a surface that lost or loosened the
 * type would fail the typecheck).
 */

import * as g from "@bjornpagen/grizzle/schema"

const Power = g.unorderedEnumeration("Power", ["assign", "operate"])
const Grant = g.claims("Grant", { power: Power.one }, g.fromToken)
const Item = g.relation("Item", { id: g.int8 }, (i) => [i.id])
const L = g.schema("GateTyped", [Item], [Grant])

/** A gate constant, annotated. */
export const holdsAssign: g.Gate = g.eq(Grant.claim.power, Power.value.assign)

/** A helper's gate, by the power it names. */
export const holds = (power: "assign" | "operate"): g.Gate =>
	g.eq(Grant.claim.power, Power.value[power])

export const items = g
	.query("items", L)
	.scans(Item)
	.gated(holdsAssign, holds("operate"))
	.rule((r) => {
		const { i } = r.vars({ i: Item })
		return r.atom(Item, { id: i.id }).project({ id: i.id })
	})

export const addItem = g.updateProgram(
	"addItem",
	L,
	g.call,
	g
		.transition(L)
		.params({ items: g.tuplesOf(Item) })
		.changes((u, p) => [u.insert(Item, p.items)]),
	[],
	[holds("assign")],
	() => []
)

/** A term reading a rule's row is no gate. */
export const rowRead = g.query("rowRead", L).rule((r) => {
	const { i } = r.vars({ i: Item })
	// @ts-expect-error a gate reads claims, literals and the clock, never a row
	const notAGate: g.Gate = g.eq(i.id, g.int8.of(1n))
	return r.atom(Item, { id: i.id }).select(notAGate).project({ id: i.id })
})
