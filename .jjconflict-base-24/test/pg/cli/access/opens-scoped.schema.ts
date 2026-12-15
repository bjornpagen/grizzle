/**
 * An opened layer holding a scope's refinement (test/pg/cli/access.test.ts): `learner` is scoped by LearnerId and opens
 * Ledger, whose Answer holds a LearnerId column, which would read every learner's answers; the engine refuses the open
 * (GZ0718 OpenBesideScope).
 */

import * as g from "@bjornpagen/grizzle/schema"

const LearnerId = g.refinement("LearnerId", g.str.bytes(64))
const Session = g.claims("Session", { sub: LearnerId }, g.fromToken)
const Answer = g.relation(
	"Answer",
	{ child: LearnerId, item: g.str.bytes(64), value: g.str.bytes(64) },
	(a) => [a.child, a.item]
)

export const Opened = g.schema("Opened", [Answer], [Session])

/** The learner's own answers. */
export const myAnswers = g.query("myAnswers", Opened).rule((r) => {
	const { a } = r.vars({ a: Answer })
	return r
		.atom(Answer, { child: Session.claim.sub, item: a.item, value: a.value })
		.project({ item: a.item, value: a.value })
})

export const learner = g.principal(
	"learner",
	Opened,
	[Session],
	[myAnswers],
	[],
	[],
	[],
	[],
	[g.scope(LearnerId, Session, "sub")],
	[Opened]
)
export const app = g.loginRole("app", Opened, [learner], 4, 2_000)
