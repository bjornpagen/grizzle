import * as g from "@bjornpagen/grizzle/schema"

const Amount = g.refinement("Amount", g.numericOf(18, 6))
const Value = g.relation("Value", { id: g.int8, held: g.numericOf(18, 6), posted: Amount }, (v) => [
	v.id
])
export const Amounts = g.schema("Amounts", [Value], [])
export const valuesById = g
	.query("valuesById", Amounts)
	.params({ id: g.int8 })
	.rule((r, p) => {
		const { v } = r.vars({ v: Value })
		return r
			.atom(Value, { id: p.id, held: v.held, posted: v.posted })
			.project({ held: v.held, posted: v.posted })
	})
export const reader = g.principal(
	"reader",
	Amounts,
	[],
	[valuesById],
	[],
	[],
	[],
	[g.policy(Value, g.allTuples)],
	[],
	[]
)
export const amountsuser = g.loginRole("amountsuser", Amounts, [reader], 4, 10000)
