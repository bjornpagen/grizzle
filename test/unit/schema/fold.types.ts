/**
 * Families and folds, held by the type checker: a sequence's count is a count's accumulator, and a fold reads its
 * family's member and owner, its value an integer attribute of the member (none for a count), its running pair and its
 * end accumulators of its own monoid, of its plane's type. Each `@ts-expect-error` states a fold tsc must refuse (an
 * unused directive is itself an error, so a check that loosens fails the typecheck).
 */

import * as g from "@bjornpagen/grizzle-schema"

const NonNegInt4 = g.checkedRefinement("NonNegInt4", g.int4, (v) => g.ge(v, g.int4.of(0n)))
const ScoreBps = g.checkedRefinement("ScoreBps", NonNegInt4, (v) => g.le(v, NonNegInt4.of(10_000n)))
const EpochMicros = g.checkedRefinement("EpochMicros", g.int8, (v) => g.ge(v, 0n))
const BoundedMicros = g.checkedRefinement("BoundedMicros", EpochMicros, (v) =>
	g.le(v, EpochMicros.of(1_000_000n))
)
const QuestionPos = g.checkedRefinement("QuestionPos", g.natural, (v) => g.le(v, 500n))
const SmallScore = g.checkedRefinement("SmallScore", g.int2, (v) => g.ge(v, g.int2.of(0n)))
const DigestRef = g.refinement("DigestRef", g.sha256)
const OutcomeTag = g.enumeration("OutcomeTag", ["scored", "blank"])
const Outcome = g.sum(
	"Outcome",
	OutcomeTag,
	{
		scored: { bps: ScoreBps },
		blank: {}
	},
	{ scored: g.noCheck, blank: g.noCheck }
)

const Bag = g.relation(
	"Bag",
	{
		bag: g.int8,
		n: g.accumulated(g.natural, g.Monoid.count),
		total: g.accumulated(g.int4, g.Monoid.sum),
		heaviest: g.accumulated(g.int4, g.Monoid.max),
		micros: g.accumulated(g.int8, g.Monoid.sum),
		posMax: g.accumulated(g.natural, g.Monoid.max),
		smallMax: g.accumulated(g.int2, g.Monoid.max),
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
		nonNeg: NonNegInt4,
		bps: ScoreBps,
		dur: EpochMicros,
		boundedDur: BoundedMicros,
		qPos: QuestionPos,
		tiny: SmallScore,
		outcome: Outcome,
		label: g.sha256,
		labelRef: DigestRef,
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
	),
	g.fold(
		"refinedNonNegSum",
		g.hidden,
		lines,
		g.Monoid.sum,
		(l) => g.valueStep(l.nonNeg, g.notRunning),
		(b) => b.total
	),
	g.fold(
		"refinedBpsSum",
		g.hidden,
		lines,
		g.Monoid.sum,
		(l) => g.valueStep(l.bps, g.notRunning),
		(b) => b.total
	),
	g.fold(
		"refinedBpsSumRunning",
		g.hidden,
		lines,
		g.Monoid.sum,
		(l) => g.valueStep(l.bps, g.running(l.before, l.after)),
		(b) => b.total
	),
	g.fold(
		"refinedBpsMax",
		g.hidden,
		lines,
		g.Monoid.max,
		(l) => g.valueStep(l.bps, g.notRunning),
		(b) => b.heaviest
	),
	g.fold(
		"refinedSumArmBps",
		g.hidden,
		lines,
		g.Monoid.sum,
		(l) => g.valueStep(Outcome.field(l.outcome, "scored", "bps"), g.notRunning),
		(b) => b.total
	),
	g.fold(
		"refinedMicrosSum",
		g.hidden,
		lines,
		g.Monoid.sum,
		(l) => g.valueStep(l.dur, g.notRunning),
		(b) => b.micros
	),
	g.fold(
		"refinedBoundedMicrosSum",
		g.hidden,
		lines,
		g.Monoid.sum,
		(l) => g.valueStep(l.boundedDur, g.notRunning),
		(b) => b.micros
	),
	g.fold(
		"refinedPosMax",
		g.hidden,
		lines,
		g.Monoid.max,
		(l) => g.valueStep(l.qPos, g.notRunning),
		(b) => b.posMax
	),
	g.fold(
		"refinedSmallMax",
		g.hidden,
		lines,
		g.Monoid.max,
		(l) => g.valueStep(l.tiny, g.notRunning),
		(b) => b.smallMax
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

/** A sum of a refined digest. */
export const refusedRefinedNonIntegerValue = g.fold(
	"refinedDigestSum",
	g.hidden,
	lines,
	g.Monoid.sum,
	// @ts-expect-error a fold's value is an integer or refinement over one
	(l) => g.valueStep(l.labelRef, g.notRunning),
	(b) => b.total
)

/** A sum of a refined int8 into an int4 end. */
export const refusedRefinedPlaneMismatch = g.fold(
	"refinedWideSum",
	g.hidden,
	lines,
	g.Monoid.sum,
	(l) => g.valueStep(l.dur, g.notRunning),
	// @ts-expect-error the end is of the fold's plane, its refined value's base type
	(b) => b.total
)

/** A sum of a 2-level refined int8 into an int4 end. */
export const refusedTransitiveRefinedPlaneMismatch = g.fold(
	"transitiveRefinedWideSum",
	g.hidden,
	lines,
	g.Monoid.sum,
	(l) => g.valueStep(l.boundedDur, g.notRunning),
	// @ts-expect-error the end is of the fold's plane, its transitive refined value's base type
	(b) => b.total
)

/** A sum of a 2-level refined int8 with an int4 running pair. */
export const refusedRefinedRunningPlaneMismatch = g.fold(
	"transitiveRefinedWideRunning",
	g.hidden,
	lines,
	g.Monoid.sum,
	// @ts-expect-error the running pair is of the fold's plane, its transitive refined value's base type
	(l) => g.valueStep(l.boundedDur, g.running(l.before, l.after)),
	(b) => b.micros
)
