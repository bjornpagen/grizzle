/** The weight of the lines in a bag must fit the capacity registered for that bag. */
import * as g from "@bjornpagen/grizzle/schema"

const Bag = g.relation(
	"Bag",
	{
		bag: g.int8,
		n: g.accumulated(g.natural, g.Monoid.count),
		total: g.accumulated(g.int4, g.Monoid.sum),
		heaviest: g.accumulated(g.int4, g.Monoid.max)
	},
	(b) => [b.bag]
)
const Line = g.relation(
	"Line",
	{
		bag: g.int8,
		at: g.natural,
		w: g.int4
	},
	(l) => [l.bag, l.at]
)
const lines = g.sequence(
	"lines",
	g.hidden,
	g.on(Line, (l) => [l.bag, l.at]),
	g.slots(Bag, (b) => b.n),
	() => g.callerWritten
)
const lineTotal = g.fold(
	"lineTotal",
	g.hidden,
	lines,
	g.Monoid.sum,
	(l) => g.valueStep(l.w, g.notRunning),
	(b) => b.total
)
const heaviestLine = g.fold(
	"heaviestLine",
	g.hidden,
	lines,
	g.Monoid.max,
	(l) => g.valueStep(l.w, g.notRunning),
	(b) => b.heaviest
)

const Capacity = g.relation("Capacity", { bag: g.int8, maximum: g.int4 }, (x) => [x.bag])
export const Bags = g.schema(
	"Bags",
	[Bag, Line, Capacity],
	[
		lines,
		lineTotal,
		heaviestLine,
		g.inclusion(
			"BagCapacity",
			g.hidden,
			g.on(Bag, (b) => [b.bag]),
			g.on(Capacity, (c) => [c.bag])
		)
	]
)

const Load = g.derivedRelation("Load", (r) => {
	const { b, c } = r.vars({ b: Bag, c: Capacity })
	return r
		.atom(Bag, { bag: b.bag, total: b.total })
		.atom(Capacity, { bag: b.bag, maximum: c.maximum })
		.project({ bag: b.bag, total: b.total, maximum: c.maximum })
})
export const Packing = g.layer(
	"Packing",
	[Bags],
	[Load],
	[g.tupleConstraint("WithinCapacity", g.hidden, Load, (x) => g.le(x.total, x.maximum))]
)

/** A bag by its key: its count and folds, one keyed read. */
export const bagOf = g
	.query("bagOf", Bags)
	.params({ bag: g.int8 })
	.rule((r, p) => {
		const { b } = r.vars({ b: Bag })
		return r
			.atom(Bag, { bag: p.bag, n: b.n, total: b.total, heaviest: b.heaviest })
			.project({ n: b.n, total: b.total, heaviest: b.heaviest })
	})

/** Opens bags. */
export const openBags = g.updateProgram(
	"openBags",
	Bags,
	g.call,
	g
		.transition(Bags)
		.params({ bags: g.tuplesOf(Bag), capacities: g.tuplesOf(Capacity) })
		.changes((u, p) => [u.insert(Capacity, p.capacities), u.insert(Bag, p.bags)]),
	[],
	[],
	() => []
)

/** Appends lines to their bags. */
export const appendLines = g.updateProgram(
	"appendLines",
	Bags,
	g.call,
	g
		.transition(Bags)
		.params({ lines: g.tuplesOf(Line) })
		.changes((u, p) => [u.insert(Line, p.lines)]),
	[],
	[],
	() => []
)

export const packer = g.principal(
	"packer",
	Bags,
	[],
	[bagOf],
	[openBags, appendLines],
	[],
	[],
	[g.policy(Bag, g.allTuples), g.policy(Line, g.allTuples), g.policy(Capacity, g.allTuples)],
	[],
	[]
)
export const site = g.loginRole("packing", Packing, [packer], 4, 1_000)
