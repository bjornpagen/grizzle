/** What the property of withheld-key.test.ts reads: its schema, its space and each case's compile. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { instant, int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { contained, login, on, relation, role, schema, unit } from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { changeLogin, compiledMembers } from "#test/support/change-login.ts"

/** A learner's test session at a stage, taken by the call. */
const TestSession = relation("TestSession", { child: int4, stage: int4, pkg: int4 }, [
	"child",
	"stage"
])

/** A candidate session of a sitting, at the instant its start stamps, numbered from 0. */
const Visit = relation("Visit", { child: int4, stage: int4, at: instant, k: int4 }, [
	"child",
	"stage",
	"k"
])

/** A sitting's instant, which carries each visit's clock. */
const Moment = relation("Moment", { child: int4, stage: int4, at: instant }, [
	"child",
	"stage",
	"at"
])

/** Every relation in the learner's unit, its inserts plain under the borrow (write/insert/statement.ts Arbitration). */
const Sitting = schema(
	"Withheld",
	[TestSession, Visit, Moment],
	[
		unit("Learner", { child: int4 }, "keyed"),
		contained(on(Visit, "child", "stage", "at"), on(Moment, "child", "stage", "at"))
	]
)

/** Whether the start reads the visits it entered back in its own statement (`entered`), as qti-pie's startTest does. */
export type Form = "read back" | "no read-back"

export const formGen: Gen<Form> = element(["read back", "no read-back"] as const)

/**
 * qti-pie design T's catOpen, cut down: the take of a sitting from a query of a relation parameter bound to the call's
 * parameters; then its start, sequenced after it, the sitting's moment and first visit inserted from `entries`, a
 * bound query of the session the take wrote, where the sitting has no visit, and, read back in the same statement, the
 * visit it entered joined with its session at the visit's key.
 */
const openOf = (form: Form) => {
	const runner = role(
		Sitting,
		"runner",
		{ TestSession, Visit, Moment },
		{
			writes: { TestSession: "insert", Visit: "insert", Moment: "insert" },
			contexts: [],
			scope: {}
		}
	)
	const r = runner.relations
	const call = { child: param("child", int4), stage: param("stage", int4) }
	const sittingHeading = { child: TestSession.fields.child, stage: TestSession.fields.stage }
	const take = ChangeSet.empty(runner)
		.insert(
			r.TestSession,
			query(runner).rule((q) => {
				const taken = q.relation("taken", TestSession.fields)
				const { child, stage, pkg } = v(taken, "taken")
				return q.match(taken, { child, stage, pkg }).find({ child, stage, pkg })
			})
		)
		.bind({ taken: query(runner).rule((q) => q.find({ ...call, pkg: param("pkg", int4) })) })
	const starting = query(runner).rule((q) => {
		const sittings = q.relation("sittings", sittingHeading)
		const entries = q.relation("entries", TestSession.fields)
		const { child, stage } = v(sittings, "sitting")
		const { pkg } = v(entries, "entry")
		return q
			.match(sittings, { child, stage })
			.match(r.TestSession, { child, stage })
			.match(entries, { child, stage, pkg })
			.where(q.not(r.Visit, { child, stage }))
			.find({ child, stage, pkg })
	})
	const entries = query(runner).rule((q) => {
		const sittings = q.relation("sittings", sittingHeading)
		const { child, stage } = v(sittings, "entered")
		const { pkg } = v(r.TestSession, "session")
		return q
			.match(sittings, { child, stage })
			.match(r.TestSession, { child, stage, pkg })
			.find({ child, stage, pkg })
	})
	const inserts = ChangeSet.empty(runner)
		.insert(
			r.Moment,
			query(runner).rule((q) => {
				const started = starting.bind({
					sittings: q.relation("sittings", sittingHeading),
					entries: q.relation("entries", TestSession.fields)
				})
				const { child, stage } = v(started, "moment")
				return q.match(started, { child, stage }).find({ child, stage })
			})
		)
		.insert(
			r.Visit,
			query(runner).rule((q) => {
				const started = starting.bind({
					sittings: q.relation("sittings", sittingHeading),
					entries: q.relation("entries", TestSession.fields)
				})
				const { child, stage } = v(started, "visit")
				return q.match(started, { child, stage }).find({ child, stage, k: 0 })
			})
		)
	const start =
		form === "read back"
			? inserts.read("entered", (delta) =>
					query(runner).rule((q) => {
						const { child, stage, k, at } = v(delta.added(r.Visit), "added")
						const { pkg } = v(r.TestSession, "visited")
						return q
							.match(delta.added(r.Visit), { child, stage, k, at })
							.match(r.TestSession, { child, stage, pkg })
							.find({ child, stage, pkg, at })
					})
				)
			: inserts
	return {
		runner,
		open: ChangeSet.sequence(
			take,
			start.bind({ entries }).bind({ sittings: query(runner).rule((q) => q.find(call)) })
		)
	}
}

/** A case compiled: the sites no borrow proves. */
export const faultsOf = (form: Form): ReadonlyArray<string> => {
	const { runner, open } = openOf(form)
	const [member] = compiledMembers(
		changeLogin(
			login(Sitting, "app", [runner], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: [workload(runner, { open })]
			})
		)
	)
	if (member === undefined) {
		throw new Error("the login compiles its change member")
	}
	return Arr.map(
		member.entry.compiled.locks.faults,
		(f) => `statement ${f.statement}, ${f.relation}|${f.kind}`
	)
}
