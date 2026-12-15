/**
 * Claim-bound writes under a scope (test/pg/claims/scoped-writes.test.ts, "direct"), shaped like qti-pie's learner puts
 * (packages/ledger/src sitting-programs.ts presenceChanges, cat-writes.ts CatTestOutcomeLatest): rows keyed by the
 * learner (`child`) under the Learner lock group, put by a learner scoped directly by its session's subject. No program
 * takes the learner as a parameter: each pins `child` from the claim, so a caller cannot state another learner's row.
 *
 * A learner's submit is qti-pie's composed call, `g.sequential(g.parallel(answer, close), presence, grades)`; a grade
 * past 100 breaks Grade's tuple constraint in the last stratum, after every earlier stratum wrote. A learner's seat is
 * at a desk that stands (seatAtDesk), whichever learner keeps it: the law's probe reads desks outside the seated
 * learner's scope, judged at commit by the installation's law judge, which the learner's roles hold no grant on Desk for.
 */

import * as g from "@bjornpagen/grizzle/schema"

const LearnerId = g.refinement("LearnerId", g.str.bytes(64))
const Stage = g.str.bytes(64)
const Learner = g.lockGroup("Learner", { child: LearnerId }, g.anyFirstInsert, g.keyed, g.kept)

/** A learner's answer to one item of a stage, put whole. */
const Answer = g.mutable(
	Learner,
	"Answer",
	{ child: LearnerId, stage: Stage, item: g.str.bytes(64), value: g.str.bytes(256) },
	(a) => [a.child, a.stage, a.item]
)
/** A learner's closed stage: the number of the sign that closed it. */
const Closed = g.mutable(Learner, "Closed", { child: LearnerId, stage: Stage, n: g.int8 }, (c) => [
	c.child,
	c.stage
])
/** A learner's latest presence in a stage, put whole. */
const Presence = g.mutable(
	Learner,
	"Presence",
	{ child: LearnerId, stage: Stage, n: g.int8 },
	(p) => [p.child, p.stage]
)
/** A learner's latest grade in a stage, put whole. */
const Grade = g.mutable(
	Learner,
	"Grade",
	{ child: LearnerId, stage: Stage, score: g.int8 },
	(p) => [p.child, p.stage]
)
/** A grade is at most 100. */
const gradeAtMost100 = g.tupleConstraint("gradeAtMost100", g.hidden, Grade, (x) =>
	g.le(x.score, 100n)
)
/** A desk's lock group: a desk is reassigned between keepers. */
const Desks = g.lockGroup("Desks", { desk: g.str.bytes(64) }, g.anyFirstInsert, g.keyed, g.kept)
/**
 * A desk, kept by one learner and mutable (reassigned), so an inclusion into it is a commit-time probe the law judge runs,
 * never a native FOREIGN KEY: every learner's desks, of which a learner's scope reaches its own alone.
 */
const Desk = g.mutable(Desks, "Desk", { desk: g.str.bytes(64), keeper: LearnerId }, (d) => [d.desk])
/** A learner's seat: the desk it sits at, one per learner. */
const Seat = g.mutable(Learner, "Seat", { child: LearnerId, desk: g.str.bytes(64) }, (x) => [
	x.child
])
/** A seat is at a desk that stands: a law whose probe reads every learner's desks, outside the seated learner's scope. */
const seatAtDesk = g.inclusion(
	"seatAtDesk",
	g.hidden,
	g.on(Seat, (x) => [x.desk]),
	g.on(Desk, (d) => [d.desk])
)

const Session = g.claims("Session", { sub: LearnerId }, g.fromToken)

export const Scoped = g.schema(
	"Scoped",
	[Answer, Closed, Presence, Grade, Desk, Seat],
	[Learner, Desks, gradeAtMost100, seatAtDesk, Session]
)

const answers = g.relationParam({ stage: Stage, item: g.str.bytes(64), value: g.str.bytes(256) })
const closes = g.relationParam({ stage: Stage, n: g.int8 })
const stages = g.relationParam({ stage: Stage, n: g.int8 })
const scores = g.relationParam({ stage: Stage, score: g.int8 })

/** A learner's answers: `child` is its session's subject. */
const answer = g
	.transition(Scoped)
	.params({ answers })
	.changes((u) => [
		u.put(Answer, (r, p) => {
			const { a } = r.vars({ a: p.answers })
			return r
				.atom(p.answers, { stage: a.stage, item: a.item, value: a.value })
				.project({ child: Session.claim.sub, stage: a.stage, item: a.item, value: a.value })
		})
	])
/** A learner's closes. */
const close = g
	.transition(Scoped)
	.params({ closes })
	.changes((u) => [
		u.put(Closed, (r, p) => {
			const { c } = r.vars({ c: p.closes })
			return r
				.atom(p.closes, { stage: c.stage, n: c.n })
				.project({ child: Session.claim.sub, stage: c.stage, n: c.n })
		})
	])
/** A learner's own presence. */
const learnerPresence = g
	.transition(Scoped)
	.params({ stages })
	.changes((u) => [
		u.put(Presence, (r, p) => {
			const { s } = r.vars({ s: p.stages })
			return r
				.atom(p.stages, { stage: s.stage, n: s.n })
				.project({ child: Session.claim.sub, stage: s.stage, n: s.n })
		})
	])
/** A learner's own grades. */
const learnerGrades = g
	.transition(Scoped)
	.params({ scores })
	.changes((u) => [
		u.put(Grade, (r, p) => {
			const { s } = r.vars({ s: p.scores })
			return r
				.atom(p.scores, { stage: s.stage, score: s.score })
				.project({ child: Session.claim.sub, stage: s.stage, score: s.score })
		})
	])

/** A learner's own presence, alone. */
export const presence = g.updateProgram(
	"presence",
	Scoped,
	g.call,
	learnerPresence,
	[],
	[],
	() => []
)

/** A learner's submit: its answers and closes, then its presence, then its grades, one call, whole or not at all. */
export const submit = g.updateProgram(
	"submit",
	Scoped,
	g.call,
	g.sequential(g.parallel(answer, close), learnerPresence, learnerGrades),
	[],
	[],
	() => []
)

/** A learner takes a seat at a desk. */
export const takeSeat = g.updateProgram(
	"takeSeat",
	Scoped,
	g.call,
	g
		.transition(Scoped)
		.params({ seats: g.relationParam({ desk: g.str.bytes(64) }) })
		.changes((u) => [
			u.put(Seat, (r, p) => {
				const { s } = r.vars({ s: p.seats })
				return r.atom(p.seats, { desk: s.desk }).project({ child: Session.claim.sub, desk: s.desk })
			})
		]),
	[],
	[],
	() => []
)

export const learner = g.principal(
	"learner",
	Scoped,
	[Session],
	[],
	[presence, submit, takeSeat],
	[],
	[],
	[],
	[g.scope(LearnerId, Session, "sub")],
	[]
)
export const app = g.loginRole("app", Scoped, [learner], 4, 2_000)
