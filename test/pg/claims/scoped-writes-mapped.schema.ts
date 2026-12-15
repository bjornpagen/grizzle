/**
 * Claim-bound writes under a scope through a mapping (test/pg/claims/scoped-writes.test.ts, "through ClerkAccount"):
 * qti-pie's learner rows (Presence, Grade: keyed by the learner `child` under the Learner lock group) put by a grader,
 * scoped through ClerkAccount: its session's clerk maps to the one learner it acts as. The grader's program takes no
 * learner: `child` is ClerkAccount's person for the clerk, so a grader reaches its own learner's rows alone. Its read of
 * Grade is the mapped scope binding's plan contract.
 */

import * as g from "@bjornpagen/grizzle/schema"

const LearnerId = g.refinement("LearnerId", g.str.bytes(64))
const ClerkId = g.refinement("ClerkId", g.str.bytes(64))
const Stage = g.str.bytes(64)
const Learner = g.lockGroup("Learner", { child: LearnerId }, g.anyFirstInsert, g.keyed, g.kept)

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
/** A clerk's account: the learner it acts as, keyed by the clerk. */
const ClerkAccount = g.relation("ClerkAccount", { clerk: ClerkId, person: LearnerId }, (a) => [
	a.clerk
])

const Clerk = g.claims("Clerk", { sub: ClerkId }, g.fromToken)

export const Mapped = g.schema("Mapped", [Presence, Grade, ClerkAccount], [Learner, Clerk])

const stages = g.relationParam({ stage: Stage, n: g.int8 })
const scores = g.relationParam({ stage: Stage, score: g.int8 })

/** A grader's presence of the learner its clerk acts as: `child` is ClerkAccount's person for the clerk. */
const graderPresence = g
	.transition(Mapped)
	.params({ stages })
	.changes((u) => [
		u.put(Presence, (r, p) => {
			const { s, a } = r.vars({ s: p.stages, a: ClerkAccount })
			return r
				.atom(p.stages, { stage: s.stage, n: s.n })
				.atom(ClerkAccount, { clerk: Clerk.claim.sub, person: a.person })
				.project({ child: a.person, stage: s.stage, n: s.n })
		})
	])
/** A grader's grades of the learner its clerk acts as. */
const graderGrades = g
	.transition(Mapped)
	.params({ scores })
	.changes((u) => [
		u.put(Grade, (r, p) => {
			const { s, a } = r.vars({ s: p.scores, a: ClerkAccount })
			return r
				.atom(p.scores, { stage: s.stage, score: s.score })
				.atom(ClerkAccount, { clerk: Clerk.claim.sub, person: a.person })
				.project({ child: a.person, stage: s.stage, score: s.score })
		})
	])

/** A grader's presence then grades, one call. */
export const grade = g.updateProgram(
	"grade",
	Mapped,
	g.call,
	g.sequential(graderPresence, graderGrades),
	[],
	[],
	() => []
)

/** The grades of the learner the caller's clerk acts as. */
export const gradesOf = g.query("gradesOf", Mapped).rule((r) => {
	const { x } = r.vars({ x: Grade })
	return r
		.atom(ClerkAccount, { clerk: Clerk.claim.sub, person: x.child })
		.atom(Grade, { child: x.child, stage: x.stage, score: x.score })
		.project({ child: x.child, stage: x.stage, score: x.score })
})

export const grader = g.principal(
	"grader",
	Mapped,
	[Clerk],
	[gradesOf],
	[grade],
	[],
	[],
	[],
	[g.scopeThrough(LearnerId, Clerk, "sub", ClerkAccount, (a) => [a.clerk, a.person])],
	[]
)
export const app = g.loginRole("app", Mapped, [grader], 4, 2_000)
