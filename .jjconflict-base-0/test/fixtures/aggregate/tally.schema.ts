/**
 * Grouped reads over one relation: every aggregate a rule's head takes, grouped by a key, and one group of the whole
 * relation (test/pg/cli/aggregate.test.ts).
 */

import * as g from "@bjornpagen/grizzle/schema"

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
export const tallied = g
	.query("tallied", Tallies)
	.scans(Tally)
	.rule((r) => {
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
	.scans(Tally)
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
	.scans(Tally)
	.params({ above: g.int4 })
	.rule((r, p) => {
		const { t } = r.vars({ t: Tally })
		return r
			.atom(Tally, { id: t.id, amount: t.amount })
			.select(g.gt(t.amount, p.above))
			.project({ most: r.max(t.amount) })
	})

/** Each (group, amount) some row holds: a projection dropping `id`, so the rows of one group and amount are one row. */
export const pairs = g
	.query("pairs", Tallies)
	.scans(Tally)
	.rule((r) => {
		const { t } = r.vars({ t: Tally })
		return r.atom(Tally, { grp: t.grp, amount: t.amount }).project({ grp: t.grp, amount: t.amount })
	})

/**
 * Each group's amounts, counted over `pairs` bound: each (group, amount) once however many rows hold it (the bound
 * query read as a set, never unfolded into the count's bag of rows).
 */
export const amountsCounted = g
	.query("amountsCounted", Tallies)
	.scans(Tally)
	.rule((r) => {
		const held = pairs.bind({})
		const { p } = r.vars({ p: held })
		return r
			.atom(held, { grp: p.grp, amount: p.amount })
			.project({ grp: p.grp, amounts: r.count() })
	})

/** Each group's row count: a grouped query another counts over. */
export const groupRows = g
	.query("groupRows", Tallies)
	.scans(Tally)
	.rule((r) => {
		const { t } = r.vars({ t: Tally })
		return r.atom(Tally, { id: t.id, grp: t.grp }).project({ grp: t.grp, rows: r.count() })
	})

/** The two-tier count: how many groups hold each row count, over `groupRows` bound. */
export const groupsByRows = g
	.query("groupsByRows", Tallies)
	.scans(Tally)
	.rule((r) => {
		const sized = groupRows.bind({})
		const { s } = r.vars({ s: sized })
		return r.atom(sized, { grp: s.grp, rows: s.rows }).project({ rows: s.rows, groups: r.count() })
	})

export const groupAmounts = g
	.query("groupAmounts", Tallies)
	.scans(Tally)
	.rule((r) => {
		const { t } = r.vars({ t: Tally })
		return r.atom(Tally, { id: t.id, grp: t.grp }).project({ grp: t.grp })
	})
	.nest(
		{
			amounts: (q, o) =>
				q.rule((r) => {
					const { t } = r.vars({ t: Tally })
					return r
						.atom(Tally, { id: t.id, grp: o.grp, amount: t.amount })
						.project({ value: t.amount, count: r.count() })
				})
		},
		g.many
	)

/**
 * One group's amounts, each counted: Tally sought by the group and walked in amount order (an index in (grp, amount)
 * order), so its groups come off the walk as they stand, no sort.
 */
export const amountsIn = g
	.query("amountsIn", Tallies)
	.params({ grp: g.str.bytes(16) })
	.rule((r, p) => {
		const { t } = r.vars({ t: Tally })
		return r
			.atom(Tally, { id: t.id, grp: t.grp, amount: t.amount })
			.select(g.eq(t.grp, p.grp))
			.project({ value: t.amount, count: r.count() })
	})

export const reader = g.principal(
	"tally_reader",
	Tallies,
	[],
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	[Tally, tallied, counted, greatest, pairs, amountsCounted, groupRows, groupsByRows, groupAmounts, amountsIn],
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	[
		Tally,
		tallied,
		counted,
		greatest,
		pairs,
		amountsCounted,
		groupRows,
		groupsByRows,
		groupAmounts,
		amountsIn
	],
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	[],
	[],
	[],
	[g.policy(Tally, g.allTuples)],
	[],
	[]
)

/** The reader's login: its connections and its deadline. */
export const tally_app = g.loginRole("tally_app", Tallies, [reader], 4, 10_000)
