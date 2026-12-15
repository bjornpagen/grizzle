/**
 * A scoped program taking its subject as a parameter (test/pg/claims/scoped-writes.test.ts, "parameter of the scope"):
 * the learner's put states `child` from its `scores` input, a value of LearnerId, the refinement its principal is scoped
 * by, so a caller could name another learner's row; the engine refuses the program at compile (GZ0719 ParameterOfScope).
 */

import * as g from "@bjornpagen/grizzle/schema"

const LearnerId = g.refinement("LearnerId", g.str.bytes(64))
const Stage = g.str.bytes(64)
const Learner = g.lockGroup("Learner", { child: LearnerId }, g.anyFirstInsert, g.keyed, g.kept)

/** A learner's latest grade in a stage, put whole. */
const Grade = g.mutable(
	Learner,
	"Grade",
	{ child: LearnerId, stage: Stage, score: g.int8 },
	(p) => [p.child, p.stage]
)

const Session = g.claims("Session", { sub: LearnerId }, g.fromToken)

export const Param = g.schema("Param", [Grade], [Learner, Session])

const scores = g.relationParam({ child: LearnerId, stage: Stage, score: g.int8 })

/** Grades whose learner the caller states: refused under a scope by LearnerId. */
export const grades = g.updateProgram(
	"grades",
	Param,
	g.call,
	g
		.transition(Param)
		.params({ scores })
		.changes((u) => [
			u.put(Grade, (r, p) => {
				const { s } = r.vars({ s: p.scores })
				return r
					.atom(p.scores, { child: s.child, stage: s.stage, score: s.score })
					.project({ child: s.child, stage: s.stage, score: s.score })
			})
		]),
	[],
	[],
	() => []
)

export const learner = g.principal(
	"learner",
	Param,
	[Session],
	[],
	[grades],
	[],
	[],
	[],
	[g.scope(LearnerId, Session, "sub")],
	[]
)
export const app = g.loginRole("app", Param, [learner], 4, 2_000)
