/**
 * What no-direct-writes.test.ts installs: under the unit Learner, Visit(learner, at, kind), `at` a clock whose scope is
 * Learner; Claim(step, attempt, kind), `attempt` a place whose group is the step; Both(learner, at, attempt), a clock of
 * Learner and a place grouped by the learner, so one head of each kind stands over one relation; Mark(learner, score),
 * plain; and Note(learner, body), plain. The context Session carries the signed-in learner. The role `student` reads
 * Note whole, reads its own Marks through the query entry Mine, filtered by Session's learner, and inserts the visits of
 * kind 1 through the filtered query entry Ones; `filer` inserts Claim and Both whole. Both roles belong to the login
 * `desk`, whose workload serves nothing.
 */
import { Logic } from "#compiler/public/compute.ts"
import { instant, int4, place } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { context, login, mutable, relation, role, schema, unit } from "#compiler/public/schema.ts"
import { migratedOnceTemplate } from "#test/support/installed.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"

/** The signed-in learner: the token's `learner` claim. */
const Session = context.claims("Session", { learner: int4 })

/** The installation under the schema name `name`. */
export const accessAt = (name: string) => {
	const Visit = relation("Visit", { learner: int4, at: instant, kind: int4 }, ["learner", "at"])
	const Claim = relation("Claim", { step: int4, attempt: place, kind: int4 }, ["step", "attempt"])
	const Both = relation("Both", { learner: int4, at: instant, attempt: place }, [
		"learner",
		"at",
		"attempt"
	])
	const Mark = relation("Mark", { learner: int4, score: int4 }, ["learner", "score"])
	const Note = relation("Note", { learner: int4, body: int4 }, ["learner", "body"])
	const base = schema(
		name,
		[Visit, Claim, Both, Mark, Note],
		[unit("Learner", { learner: int4 }, "keyed"), unit("Steps", { step: int4 }, "keyed"), mutable(Visit)]
	)
	const ones = query(base).rule((r) => {
		const { learner, at, kind } = v(Visit, "visit")
		return r
			.match(Visit, { learner, at, kind })
			.where(Logic.eq(kind, 1))
			.find({ learner, at, kind })
	})
	const mine = query(base).rule((r) => {
		const { learner, score } = v(Mark, "mark")
		return r.match(Session, { learner }).match(Mark, { learner, score }).find({ learner, score })
	})
	const student = role(
		base,
		"student",
		{ Note, Mine: mine, Ones: ones },
		{ writes: { Ones: "insert" }, contexts: [Session], scope: {} }
	)
	const filer = role(
		base,
		"filer",
		{ Claim, Both },
		{ writes: { Claim: "insert", Both: "insert" }, contexts: [], scope: {} }
	)
	return {
		Visit,
		Claim,
		Both,
		Mark,
		Note,
		base,
		student,
		filer,
		login: login(base, "desk", [student, filer], { connections: 1000, sla: { millis: 600_000 }, workload: [] })
	}
}

export const accessTemplate = migratedOnceTemplate({
	declaredIn: import.meta,
	name: "no direct writes",
	options: {
		label: "access",
		first: (name) => {
			const s = accessAt(name)
			return { schema: s.base, logins: [s.login] }
		},
		later: [],
		apply: { kind: "noPlaceholders" },
		declared: () => noDeclarations
	}
})
