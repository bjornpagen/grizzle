/**
 * Snapshots, held by the type checker: each `accepted` snapshot types, its bodies' headings by its bodies' names, and
 * each `@ts-expect-error` states a snapshot tsc must refuse (an unused directive is itself an error, so a signature
 * that loosens fails the typecheck). A body reads its snapshot's layer alone, over the parameters its snapshot
 * declares; a body's heading is its own, never another body's; a body is a read of the snapshot's (`q.rule`,
 * `q.one.rule`), never a query declared apart.
 */

import * as g from "@bjornpagen/grizzle-schema"

const Day = g.relation("SnapDay", { learner: g.int8, day: g.int4, xp: g.int8 }, (d) => [
	d.learner,
	d.day
])
const Learner = g.relation("SnapLearner", { learner: g.int8, name: g.str.bytes(64) }, (l) => [
	l.learner
])
const Elsewhere = g.relation("SnapElsewhere", { learner: g.int8 }, (e) => [e.learner])
const L = g.schema("Snapshots", [Day, Learner], [])

const activity = g
	.snapshot("activity", L)
	.params({ learner: g.int8 })
	.bodies((q) => ({
		days: q.rule((r, p) => {
			const { d } = r.vars({ d: Day })
			return r
				.atom(Day, { learner: p.learner, day: d.day, xp: d.xp })
				.project({ day: d.day, xp: d.xp })
		}),
		learner: q.one.rule((r, p) => {
			const { l } = r.vars({ l: Learner })
			return r.atom(Learner, { learner: p.learner, name: l.name }).project({ name: l.name })
		}),
		recent: q
			.rule((r, p) => {
				const { d } = r.vars({ d: Day })
				return r.atom(Day, { learner: p.learner, day: d.day }).project({ day: d.day })
			})
			.orderBy((h) => [g.desc(h.day)])
			.take(7)
	}))

const days = g.query("days", L).rule((r) => {
	const { d } = r.vars({ d: Day })
	return r.atom(Day, { ...d }).project({ day: d.day })
})

export const accepted = {
	activity,
	days: activity.tags.days satisfies { readonly day: g.Prim<"int4">; readonly xp: g.Prim<"int8"> },
	learner: activity.tags.learner satisfies { readonly name: g.Prim<"text"> },
	recent: activity.tags.recent satisfies { readonly day: g.Prim<"int4"> },
	coach: g.principal("coach", L, [], [activity], [], [], [], [], [], [])
}

export const refused = {
	// @ts-expect-error a body's heading is its own: learner's is no heading of days
	daysAsLearner: activity.tags.days satisfies { readonly name: g.Prim<"text"> },
	// @ts-expect-error a snapshot has no body it did not declare
	noSuchBody: activity.tags.weeks,
	elsewhere: g.snapshot("elsewhere", L).bodies((q) => ({
		gone: q.rule((r) =>
			// @ts-expect-error a body reads its snapshot's layer alone: SnapElsewhere is no relation of Snapshots
			r.atom(Elsewhere, { learner: g.int8.of(1n) }).project({ one: g.int8.of(1n) })
		)
	})),
	undeclared: g
		.snapshot("undeclared", L)
		.params({ learner: g.int8 })
		.bodies((q) => ({
			days: q.rule((r, p) => {
				const { d } = r.vars({ d: Day })
				// @ts-expect-error a body reads the parameters its snapshot declares: there is no day parameter
				return r.atom(Day, { learner: p.learner, day: p.day }).project({ xp: d.xp })
			})
		})),
	// @ts-expect-error a body is a read of the snapshot's, never a query declared apart
	queryAsBody: g.snapshot("queryAsBody", L).bodies(() => ({ days })),
	// @ts-expect-error a body is a read, never a value of another kind
	textAsBody: g.snapshot("textAsBody", L).bodies(() => ({ days: "days" }))
}
