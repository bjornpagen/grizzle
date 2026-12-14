/**
 * A sequence and its folds (lane N-FOLDS): a bag owns its lines at positions 0 … n-1, n its count; each line weighs
 * w, and the bag's total is the sum of its lines' weights, both written by the program appending the lines; the heaviest line's weight is the max fold `heaviest`.
 */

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

export const Bags = g.schema("Bags", [Bag, Line], [lines, lineTotal, heaviestLine])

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
		.params({ bags: g.tuplesOf(Bag) })
		.changes((u, p) => [u.insert(Bag, p.bags)]),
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

export const packer = g.principal("packer", Bags, [], [bagOf], [openBags, appendLines], [], [])
export const policies = [
	g.readPolicy(packer, Bag, (b) => [b.bag, b.n, b.total, b.heaviest], g.allTuples),
	g.readPolicy(packer, Line, (l) => [l.bag, l.at, l.w], g.allTuples),
	g.insertPolicy(packer, Bag, g.allTuples),
	g.insertPolicy(packer, Line, g.allTuples)
]
export const site = g.loginRole("packing", Bags, [packer], 4, 1_000)
