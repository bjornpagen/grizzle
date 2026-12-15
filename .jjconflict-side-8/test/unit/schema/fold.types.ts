/**
 * Families and folds, held by the type checker: a sequence's count is a count's accumulator, and a fold reads its
 * family's member and owner, its value an integer attribute of the member (none for a count), its running pair and its
 * end accumulators of its own monoid, of its plane's type. Each `@ts-expect-error` states a fold tsc must refuse (an
 * unused directive is itself an error, so a check that loosens fails the typecheck).
 */

import * as g from "@bjornpagen/grizzle-schema"

const Bag = g.relation(
	"Bag",
	{
		bag: g.int8,
		n: g.accumulated(g.natural, g.Monoid.count),
		total: g.accumulated(g.int4, g.Monoid.sum),
		heaviest: g.accumulated(g.int4, g.Monoid.max),
		label: g.sha256,
		plain: g.natural
	},
	(b) => [b.bag]
)
const Line = g.relation(
	"Line",
	{
		bag: g.int8,
		at: g.natural,
		w: g.int4,
		big: g.int8,
		label: g.sha256,
		before: g.accumulated(g.int4, g.Monoid.sum),
		after: g.accumulated(g.int4, g.Monoid.sum)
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

/** A sum with its running pair, a max, and a count. */
export const accepted = [
	g.fold(
		"lineTotal",
		g.hidden,
		lines,
		g.Monoid.sum,
		(l) => g.valueStep(l.w, g.running(l.before, l.after)),
		(b) => b.total
	),
	g.fold(
		"heaviest",
		g.hidden,
		lines,
		g.Monoid.max,
		(l) => g.valueStep(l.w, g.notRunning),
		(b) => b.heaviest
	),
	g.fold(
		"lineCount",
		g.hidden,
		lines,
		g.Monoid.count,
		() => g.countStep(g.notRunning),
		(b) => b.n
	)
]

/** A family's count is no plain natural: the family writes it. */
export const refusedPlainCount = g.slots(
	Bag,
	// @ts-expect-error a family's count is an attribute accumulated by count
	(b) => b.plain
)

/** A sum's end accumulated by max. */
export const refusedEndOfAnotherMonoid = g.fold(
	"wrongEnd",
	g.hidden,
	lines,
	g.Monoid.sum,
	(l) => g.valueStep(l.w, g.notRunning),
	// @ts-expect-error a sum's end is accumulated by sum
	(b) => b.heaviest
)

/** A sum of a digest. */
export const refusedNonIntegerValue = g.fold(
	"digestSum",
	g.hidden,
	lines,
	g.Monoid.sum,
	// @ts-expect-error a fold's value is an integer
	(l) => g.valueStep(l.label, g.notRunning),
	(b) => b.total
)

/** A sum of int8 values into an int4 end. */
export const refusedPlaneMismatch = g.fold(
	"wideSum",
	g.hidden,
	lines,
	g.Monoid.sum,
	(l) => g.valueStep(l.big, g.notRunning),
	// @ts-expect-error the end is of the fold's plane, its value's type
	(b) => b.total
)

/** A count states no value. */
export const refusedCountValue = g.fold(
	"countWithValue",
	g.hidden,
	lines,
	g.Monoid.count,
	// @ts-expect-error a count's step is its running pair alone
	(l) => g.valueStep(l.w, g.notRunning),
	(b) => b.n
)

/** A running pair of attributes the caller writes. */
export const refusedRunningOfPlain = g.fold(
	"plainRunning",
	g.hidden,
	lines,
	g.Monoid.sum,
	// @ts-expect-error a running pair is accumulated by the fold's monoid
	(l) => g.valueStep(l.w, g.running(l.w, l.w)),
	(b) => b.total
)

/** An accumulator of a type no monoid folds. */
// @ts-expect-error an accumulator is an integer
export const refusedDigestAccumulator = g.accumulated(g.sha256, g.Monoid.sum)
