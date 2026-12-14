/**
 * Grouped reads over one relation: every aggregate a rule's head takes, grouped by a key, and one group of the whole
 * relation (test/pg/cli/aggregate.test.ts).
 */

import * as g from "@bjornpagen/grizzle-schema"

const Score = g.refinement("Score", g.int4)

export const Tally = g.relation(
	"Tally",
	{
		id: g.int8,
		grp: g.str.bytes(16),
		amount: g.int4,
		big: g.int8,
		ratio: g.float8,
		score: Score,
		at: g.timestamp
	},
	(t) => [t.id]
)

export const Tallies = g.schema("Tallies", [Tally], [])

/** Each group's count, sums, means, least score and latest instant. */
export const tallied = g.query("tallied", Tallies).rule((r) => {
	const { t } = r.vars({ t: Tally })
	return r.atom(Tally, { ...t }).project({
		grp: t.grp,
		rows: r.count(),
		total: r.sum(t.amount),
		bigTotal: r.sum(t.big),
		meanRatio: r.mean(t.ratio),
		meanScore: r.mean(t.score),
		least: r.min(t.score),
		latest: r.max(t.at)
	})
})

/** The whole relation as one group: its rows above `above`, and their sum (zero over none). */
export const counted = g
	.query("counted", Tallies)
	.params({ above: g.int4 })
	.rule((r, p) => {
		const { t } = r.vars({ t: Tally })
		return r
			.atom(Tally, { id: t.id, amount: t.amount })
			.select(g.gt(t.amount, p.above))
			.project({ n: r.count(), total: r.sum(t.amount) })
	})

/** The greatest amount above `above`: a row where some amount is, none elsewhere. */
export const greatest = g
	.query("greatest", Tallies)
	.params({ above: g.int4 })
	.rule((r, p) => {
		const { t } = r.vars({ t: Tally })
		return r
			.atom(Tally, { id: t.id, amount: t.amount })
			.select(g.gt(t.amount, p.above))
			.project({ most: r.max(t.amount) })
	})

export const reader = g.principal(
	"tally_reader",
	Tallies,
	[],
	[Tally, tallied, counted, greatest],
	[],
	[],
	[]
)

export const readerTally = g.readPolicy(
	reader,
	Tally,
	(t) => [t.id, t.grp, t.amount, t.big, t.ratio, t.score, t.at],
	g.allTuples
)

/** The reader's login: its connections and its deadline. */
export const tally_app = g.loginRole("tally_app", Tallies, [reader], 4, 10_000)
