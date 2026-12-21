/**
 * A dense sequence numbers its relation's tuples by a natural or by a refinement over one, its domain kept (metis's
 * analytics: PublicationNo and RefreshInputsRevisionNo are refinements over natural), held by the type checker. A
 * refinement over another base, or an int8, numbers none. Each `@ts-expect-error` states a form tsc must refuse (an
 * unused directive is itself an error, so a form that loosens fails the typecheck).
 */

import * as g from "@bjornpagen/grizzle-schema"

const PublicationNo = g.refinement("PublicationNo", g.natural)
const Ticks = g.refinement("Ticks", g.int8)
const Publication = g.relation(
	"Publication",
	{ series: g.int8, no: PublicationNo, plain: g.natural, ticks: Ticks, count: g.int8 },
	(p) => [p.series, p.no]
)

export const accepted = [
	g.denseSequence(
		"byRefinement",
		g.hidden,
		Publication,
		(p) => p.no,
		() => g.callerWritten
	),
	g.denseSequence(
		"byNatural",
		g.hidden,
		Publication,
		(p) => p.plain,
		() => g.callerWritten
	)
]

export const refused = [
	g.denseSequence(
		"byTicks",
		g.hidden,
		Publication,
		// @ts-expect-error a refinement over int8 is no natural
		(p) => p.ticks,
		() => g.callerWritten
	),
	g.denseSequence(
		"byCount",
		g.hidden,
		Publication,
		// @ts-expect-error an int8 is no natural
		(p) => p.count,
		() => g.callerWritten
	)
]
