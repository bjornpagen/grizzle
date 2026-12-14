/**
 * A learner's activity read at one snapshot (v1's `g.query(L).reads({ ... })`, test/pg/cli/snapshot.test.ts): their
 * days, their name and the days' XP grouped by week, three bodies over one parameter, run in one READ ONLY REPEATABLE
 * READ transaction.
 */

import * as g from "@bjornpagen/grizzle-schema"

export const Day = g.relation("Day", { learner: g.int8, day: g.int4, xp: g.int8 }, (d) => [
	d.learner,
	d.day
])

export const Learner = g.relation("Learner", { learner: g.int8, name: g.str.bytes(64) }, (l) => [
	l.learner
])

export const Snapshots = g.schema("Snapshots", [Day, Learner], [])

/** A learner's days (each its XP), their name, and their XP summed by week (the day divided by seven), at one snapshot. */
export const activity = g
	.snapshot("activity", Snapshots)
	.params({ learner: g.int8 })
	.bodies((q) => ({
		days: q.rule((r, p) => {
			const { d } = r.vars({ d: Day })
			return r
				.atom(Day, { learner: p.learner, day: d.day, xp: d.xp })
				.project({ day: d.day, xp: d.xp })
		}),
		names: q.rule((r, p) => {
			const { l } = r.vars({ l: Learner })
			return r.atom(Learner, { learner: p.learner, name: l.name }).project({ name: l.name })
		}),
		weeks: q.rule((r, p) => {
			const { d } = r.vars({ d: Day })
			return r
				.atom(Day, { learner: p.learner, day: d.day, xp: d.xp })
				.project({ week: g.div(d.day, g.int4.of(7n)), xp: r.sum(d.xp), days: r.count() })
		})
	}))

export const coach = g.principal("coach", Snapshots, [], [activity], [], [], [])

export const coachPolicies = [
	g.readPolicy(coach, Day, (d) => [d.learner, d.day, d.xp], g.allTuples),
	g.readPolicy(coach, Learner, (l) => [l.learner, l.name], g.allTuples)
] as const

export const coaches = g.loginRole("coaches", Snapshots, [coach], 8, 10_000)
