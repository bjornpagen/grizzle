/** What the properties of upkeep-flat.test.ts read: the shapes' schemas and templates, their box, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option } from "effect"
import { type PlanNode, planNodes } from "#bench/harness/explain.ts"
import { compileInstallation } from "#compiler/program/install.ts"
import { Logic, Num, Type } from "#compiler/public/compute.ts"
import { natural, bool, int4, int8 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { derived, mutable, relation, schema, unit } from "#compiler/public/schema.ts"
import { heldTransaction, lawsHold, routineScopes } from "#test/support/advice.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { type Installed, migratedTemplate, noPlaceholders } from "#test/support/install-migrate.ts"
import {
	committedJudged,
	type JudgePlan,
	judgeRun,
	judgeStatementName,
	judgeStatementsOf,
	judgeWorkOf,
	measuredWork,
	type JudgeRunStatement,
	upkeepWriteOf
} from "#test/support/judge.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import type { RawSession } from "#test/support/substrate/session.ts"

/** A sitting's fields, a learner's stage, which leads every key of a sitting's facts. */
const sitting = { child: int4, stage: int4 } as const

/** A sitting's candidate sessions, each begun at its instant, numbered from 0. */
const Visit = relation("Visit", { ...sitting, k: natural, at: int8 }, ["child", "stage", "k"])
/** The candidate session a suspension ended, at its instant. */
const Suspension = relation("Suspension", { ...sitting, k: natural, at: int8 }, [
	"child",
	"stage",
	"k"
])
/** Each presentation of a member in a candidate session, by its instant. */
const Presented = relation("Presented", { ...sitting, at: int8, k: natural }, [
	"child",
	"stage",
	"at"
])
/** A sitting's end, in the candidate session it ended. */
const End = relation("End", { ...sitting, k: natural, at: int8 }, ["child", "stage"])

/** The four relations, closed, in the learner's unit: a write inserts, never updates or deletes. */
const Sittings = schema(
	"UpkeepFlat",
	[Visit, Suspension, Presented, End],
	[unit("Learner", { child: int4 }, "keyed")]
)

/**
 * The ledger's SittingOrder in the box's terms: two instants of a sitting, by what they are, each pair of one sitting's
 * clock. Its unit, the sitting (child, stage), is wider than the learner's, and every holder is closed, so a write only
 * inserts its facts: a visit and the suspension that ended it, a suspension and the next visit (k + 1, a computed key),
 * a visit and each presentation in it, each presentation and the suspension of its visit, and each of them and the
 * sitting's end.
 */
const Order = derived(
	"Order",
	query(Sittings)
		.rule((r) => {
			const { child, stage, k, at: earlier } = v(Visit, "visit")
			const { at: later } = v(Suspension, "suspension")
			return r
				.match(Visit, { at: earlier, child, k, stage })
				.match(Suspension, { at: later, child, k, stage })
				.find({ child, earlier, later, stage, strict: Type.literal(bool, true) })
		})
		.rule((r) => {
			const next = v(Visit, "next")
			const { k, at: earlier } = v(Suspension, "suspension")
			return r
				.match(Suspension, { at: earlier, child: next.child, k, stage: next.stage })
				.match(Visit, { at: next.at, child: next.child, k: next.k, stage: next.stage })
				.where(Logic.eq(Type.base(next.k), Num.add(Type.base(k), 1n)))
				.find({
					child: next.child,
					earlier,
					later: next.at,
					stage: next.stage,
					strict: Type.literal(bool, true)
				})
		})
		.rule((r) => {
			const { child, stage, k, at: earlier } = v(Visit, "visit")
			const { at: later } = v(Presented, "presented")
			return r
				.match(Visit, { at: earlier, child, k, stage })
				.match(Presented, { at: later, child, k, stage })
				.find({ child, earlier, later, stage, strict: Type.literal(bool, false) })
		})
		.rule((r) => {
			const { child, stage, k, at: later } = v(Suspension, "suspension")
			const { at: earlier } = v(Presented, "presented")
			return r
				.match(Suspension, { at: later, child, k, stage })
				.match(Presented, { at: earlier, child, k, stage })
				.find({ child, earlier, later, stage, strict: Type.literal(bool, true) })
		})
		.rule((r) => {
			const { child, stage, at: earlier } = v(Visit, "visit")
			const { at: later } = v(End, "end")
			return r
				.match(Visit, { at: earlier, child, stage })
				.match(End, { at: later, child, stage })
				.find({ child, earlier, later, stage, strict: Type.literal(bool, true) })
		})
		.rule((r) => {
			const { child, stage, at: earlier } = v(Suspension, "suspension")
			const { at: later } = v(End, "end")
			return r
				.match(Suspension, { at: earlier, child, stage })
				.match(End, { at: later, child, stage })
				.find({ child, earlier, later, stage, strict: Type.literal(bool, true) })
		})
		.rule((r) => {
			const { child, stage, at: earlier } = v(Presented, "presented")
			const { at: later } = v(End, "end")
			return r
				.match(Presented, { at: earlier, child, stage })
				.match(End, { at: later, child, stage })
				.find({ child, earlier, later, stage, strict: Type.literal(bool, true) })
		})
)

/** The sittings and Order, stored at the sitting. */
const UpkeepFlat = schema.extend([Sittings], "UpkeepFlat_1", [Order], [])

/** UpkeepFlat installed through its first migration, with no login. */
export const upkeepFlatTemplate = migratedTemplate({
	declaredIn: import.meta,
	name: "upkeep flat",
	content: { schema: "UpkeepFlat", logins: [] },
	versions: [{ schema: UpkeepFlat, declarations: noDeclarations }],
	options: {
		label: "upkeep_flat",
		extensions: [],
		compile: compileInstallation,
		ambient: ordinarySession,
		review: noPlaceholders
	}
})

/** The one-row writes a sitting's calls make, each measured at its COMMIT: a resumption, a suspension, a move. */
const writes = ["visit", "suspension", "presentation"] as const
type SittingWrite = (typeof writes)[number]

/**
 * A case: the write measured, `write`; the candidate sessions the sitting holds at the first measure, `few`, and at the
 * second, ten times as many; and the presentations of each, `per`.
 */
interface FlatCase {
	readonly write: SittingWrite
	readonly few: 1 | 4
	readonly per: 1 | 3
}

export const flatGen: Gen<FlatCase> = (s) => ({
	write: s.draw(element(writes)),
	few: s.draw(element([1, 4] as const)),
	per: s.draw(element([1, 3] as const))
})

export type FlatFeature = `the upkeep of Order ran at a ${SittingWrite}`

/** The child and stage every case's sitting is at. */
const child = 1
const stage = 1

/** The instant of candidate session `k`'s beginning: each session's instants lie in [1000 k, 1000 k + 1000). */
const visitAt = (k: number): number => 1000 * k

/**
 * The statements that store candidate sessions `from` to `to` of the case's sitting, each with `per` presentations, and
 * a suspension of each but the last, `to`, which stays open, as the sitting's current session is: so a sitting of any
 * length has one open session, `to`, holding `per` presentations, which each measured write extends.
 */
const sessionsSql = (installed: Installed, from: number, to: number, per: number) => {
	const names = namesOf(installed)
	const series = (last: number) => `FROM generate_series(${from}, ${last}) AS g(k)`
	return [
		`INSERT INTO ${names.table(Visit)} (child, stage, k, at) SELECT ${child}, ${stage}, k, 1000 * k ${series(to)}`,
		`INSERT INTO ${names.table(Presented)} (child, stage, at, k) SELECT ${child}, ${stage}, 1000 * k + 100 * j, k ${series(to)}, generate_series(1, ${per}) AS h(j)`,
		...(to > from
			? [
					`INSERT INTO ${names.table(Suspension)} (child, stage, k, at) SELECT ${child}, ${stage}, k, 1000 * k + 900 ${series(to - 1)}`
				]
			: [])
	]
}

/** The suspension of the open session `k`, which a sitting's growth past it writes first. */
const suspendSql = (installed: Installed, k: number) =>
	`INSERT INTO ${namesOf(installed).table(Suspension)} (child, stage, k, at) VALUES (${child}, ${stage}, ${k}, ${visitAt(k) + 900})`

/**
 * The measured write over a sitting whose open session is `open`, with `per` presentations: a resumption, the next
 * session begun (its earlier suspension the computed key k + 1 reaches, none here, the open one never suspended); the
 * open session suspended; or a further presentation in it.
 */
const writeSql = (installed: Installed, w: SittingWrite, open: number, per: number): string => {
	const names = namesOf(installed)
	switch (w) {
		case "visit":
			return `INSERT INTO ${names.table(Visit)} (child, stage, k, at) VALUES (${child}, ${stage}, ${open + 1}, ${visitAt(open + 1)})`
		case "suspension":
			return suspendSql(installed, open)
		case "presentation":
			return `INSERT INTO ${names.table(Presented)} (child, stage, at, k) VALUES (${child}, ${stage}, ${visitAt(open) + 100 * (per + 1)}, ${open})`
	}
}

/**
 * The judge's work at COMMIT of the write `w` over a sitting whose open session is `open`, measured on `session` in a
 * transaction rolled back, before the judge reads its deltas (test/support/judge.ts judgeWorkOf): each statement Order's
 * upkeep runs over them under its routine's advice.
 */
const writeWork = (
	installed: Installed,
	session: RawSession,
	w: SittingWrite,
	open: number,
	per: number
) => judgeWorkOf(installed.installation, session, [writeSql(installed, w, open, per)])

/**
 * One case on a fresh clone, in one session: the sitting of `few` candidate sessions, each with `per` presentations, the
 * last open, committed, and the judge's work at the write's COMMIT measured (`writeWork`); then the open session
 * suspended and `9 few` sessions more added after it, the last again open, committed, and the work measured again over
 * the same write at the new open session. Each statement reads the same rows both times: Order's upkeep reads the rows
 * the written row reaches along each rule, by its keys and the computed key k + 1, and the presentations of the one
 * session a suspension ends, never the sitting's other sessions, which the second measure's ten times as many add to.
 */
export const runFlat = (
	installed: Installed,
	session: RawSession,
	d: FlatCase,
	c: Case<FlatFeature>
) =>
	Effect.gen(function* () {
		assert.ok(
			Arr.some(installed.installation.laws.theory.upkeeps, (u) => u.relation === "Order"),
			"Order stored at the sitting, an upkeep of the installation's"
		)
		yield* committedJudged(session, sessionsSql(installed, 0, d.few - 1, d.per))
		const few = yield* writeWork(installed, session, d.write, d.few - 1, d.per)
		const many = 10 * d.few
		yield* committedJudged(session, [
			suspendSql(installed, d.few - 1),
			...sessionsSql(installed, d.few, many - 1, d.per)
		])
		const more = yield* writeWork(installed, session, d.write, many - 1, d.per)
		assert.deepEqual(
			measuredWork(more, "by its rule"),
			measuredWork(few, "by its rule"),
			`${Formatter.format(d)}: each statement the judge runs at the write's COMMIT reads the same rows beside ${d.few} candidate sessions of the sitting and beside ${many}`
		)
		const order = installed.names.relation("Order").name
		for (const p of [...few, ...more]) {
			assert.ok(
				p.statement.kind !== "upkeep" || !antiJoinReadsPastItsProbes(p.plan, order),
				`${Formatter.format(d)}: ${judgeStatementName(p.statement, "by its rule")} anti-joins its stored table read past a probe of its key at each row it tests, where an insert's conflict on its primary key is one probe of its index`
			)
		}
		assert.ok(
			Arr.some(few, (p) => p.statement.kind === "upkeep" && p.statement.relation === "Order"),
			"Order's upkeep among the statements the write's COMMIT runs"
		)
		c.note(`the upkeep of Order ran at a ${d.write}`)
	})

/** The rows a scan of `table` beneath `n` read over all its loops: its output and what its filters removed. */
const tableRowsRead = (n: PlanNode, table: string): number =>
	Iterator.from(planNodes(n)).reduce(
		(sum, x) =>
			Option.contains(x.relation, table)
				? sum + (x.actualRows + x.rowsRemovedByFilter + x.rowsRemovedByIndexRecheck) * x.actualLoops
				: sum,
		0
	)

/**
 * Whether `plan` holds an anti join whose inner side reads more rows of the table `table` than its outer side gives it:
 * a NOT EXISTS over the stored table read whole, which PostgreSQL may hash (JUDGEDELTA2's item_session_variable, 30,523
 * rows hashed in each statement), where a probe of its key at each outer row reads one at most.
 */
const antiJoinReadsPastItsProbes = (plan: PlanNode, table: string): boolean =>
	Iterator.from(planNodes(plan)).some((n) => {
		if (!Option.contains(n.joinType, "Anti")) {
			return false
		}
		const outer = Arr.findFirst(n.children, (c) => Option.contains(c.parentRelationship, "Outer"))
		const inner = Arr.findFirst(n.children, (c) => Option.contains(c.parentRelationship, "Inner"))
		return (
			Option.isSome(inner) &&
			tableRowsRead(inner.value, table) >
				Option.match(outer, {
					onNone: () => 0,
					onSome: (o) => o.actualRows * o.actualLoops
				})
		)
	})

/** A sitting's candidate sessions, open: a writer updates and deletes them, in the learner's unit. */
const OpenVisit = relation("Visit", { ...sitting, k: natural, at: int8 }, ["child", "stage", "k"])
/** The candidate session a suspension ended, open. */
const OpenSuspension = relation("Suspension", { ...sitting, k: natural, at: int8 }, [
	"child",
	"stage",
	"k"
])
/** A sitting's end, open. */
const OpenEnd = relation("End", { ...sitting, k: natural, at: int8 }, ["child", "stage"])
/** Each presentation of a member in a candidate session, by its instant, open. */
const OpenPresented = relation("Presented", { ...sitting, at: int8, k: natural }, [
	"child",
	"stage",
	"at"
])

/** A learner's cohort, closed, one row a learner. */
const Cohort = relation("Cohort", { child: int4, cohort: int4 }, ["child"])

/** The four relations, open, in the learner's unit, beside the learner's cohort. */
const OpenSittings = schema(
	"LostFlat",
	[OpenVisit, OpenSuspension, OpenEnd, OpenPresented, Cohort],
	[
		unit("Learner", { child: int4 }, "keyed"),
		mutable(OpenVisit),
		mutable(OpenSuspension),
		mutable(OpenEnd),
		mutable(OpenPresented)
	]
)

/**
 * The sessions a sitting has open: each visit no suspension ended, of a sitting not ended, AssignmentStatus's shape:
 * one holder's row read at its key from the fact, beside negations at its session and at its sitting. Its head reaches
 * every match by its key, so it is kept by its checked form (analysis/theory/upkeep.ts).
 */
const Open = derived(
	"Open",
	query(OpenSittings).rule((r) => {
		const { child, stage, k, at } = v(OpenVisit, "visit")
		return r
			.match(OpenVisit, { at, child, k, stage })
			.where(r.not(OpenSuspension, { child, k, stage }), r.not(OpenEnd, { child, stage }))
			.find({ at, child, k, stage })
	})
)

/**
 * The sittings with a session open, AssignmentStatus's rule of a latest event: a visit no suspension ended, its session
 * read at no key from the fact, the sitting, and its negation reading the session: no form but the unit form keeps it,
 * since a check of a sitting would read its every visit for one no suspension ended.
 */
const Waiting = derived(
	"Waiting",
	query(OpenSittings).rule((r) => {
		const { child, stage, k } = v(OpenVisit, "visit")
		return r
			.match(OpenVisit, { child, k, stage })
			.where(r.not(OpenSuspension, { child, k, stage }))
			.find({ child, stage })
	})
)

/**
 * The sessions a suspension ended, each visit beside its suspension's instant and its learner's cohort: unit-local at
 * the learner alone, whose cohort it reads at the learner's key, so a removed visit's lost candidate, which leaves the
 * instant and the cohort free, reads the facts at the visit from Suspended's own table at the learner and the visit's
 * fields past it (query.ts lostFacts, readAtStored): a visit's delete reads its one session's fact, never the learner's
 * every suspended session.
 */
const Suspended = derived(
	"Suspended",
	query(OpenSittings).rule((r) => {
		const { child, stage, k, at } = v(OpenVisit, "visit")
		const { at: ended } = v(OpenSuspension, "suspension")
		const { cohort } = v(Cohort, "cohort")
		return r
			.match(OpenVisit, { at, child, k, stage })
			.match(OpenSuspension, { at: ended, child, k, stage })
			.match(Cohort, { child, cohort })
			.find({ at, child, cohort, ended, k, stage })
	})
)

/** The open sittings and Open, Waiting and Suspended, stored at the sitting. */
const LostFlat = schema.extend([OpenSittings], "LostFlat_1", [Open, Waiting, Suspended], [])

/** LostFlat installed through its first migration, with no login. */
export const lostFlatTemplate = migratedTemplate({
	declaredIn: import.meta,
	name: "lost flat",
	content: { schema: "LostFlat", logins: [] },
	versions: [{ schema: LostFlat, declarations: noDeclarations }],
	options: {
		label: "lost_flat",
		extensions: [],
		compile: compileInstallation,
		ambient: ordinarySession,
		review: noPlaceholders
	}
})

/**
 * The one-row writes of an open sitting measured at their COMMIT, each moving Open's facts: the open session suspended
 * (a negation's insert withdraws its fact), the next session visited (a fact gained), the open visit deleted (a fact's
 * row removed), the last suspension deleted (a negation's removal gives a fact back), and the open visit's instant
 * moved (a fact lost and another gained). The sitting's end, a negation at the sitting, is no row of the box: its lost
 * rule's candidates are the visits of the sitting, each read and checked, the arm's rows at the negated row's key
 * (query.ts lostFacts), where the stored table's facts there are the open visits alone.
 */
const lostWrites = ["suspension", "visit", "unvisit", "unsuspend", "move"] as const
type LostWrite = (typeof lostWrites)[number]

/** A case: the write, the sessions at the first measure (`few`, ten times as many at the second), and presentations
 * each (`per`). */
interface LostCase {
	readonly write: LostWrite
	readonly few: 2 | 4
	readonly per: 1 | 3
}

export const lostGen: Gen<LostCase> = (s) => ({
	write: s.draw(element(lostWrites)),
	few: s.draw(element([2, 4] as const)),
	per: s.draw(element([1, 3] as const))
})

export type LostFeature =
	`the checked upkeep of Open ran at ${"a suspension" | "a visit" | "a visit's delete" | "a suspension's delete" | "a visit's move"}`

/** The feature a write reaches. */
const lostFeatureOf = {
	suspension: "the checked upkeep of Open ran at a suspension",
	visit: "the checked upkeep of Open ran at a visit",
	unvisit: "the checked upkeep of Open ran at a visit's delete",
	unsuspend: "the checked upkeep of Open ran at a suspension's delete",
	move: "the checked upkeep of Open ran at a visit's move"
} as const satisfies { readonly [W in LostWrite]: LostFeature }

/** The statements that store sessions `from` to `to` of the sitting, `per` presentations each, a suspension of each
 * but the last, `to`, which stays open. */
const openSessionsSql = (installed: Installed, from: number, to: number, per: number) => {
	const names = namesOf(installed)
	const series = (last: number) => `FROM generate_series(${from}, ${last}) AS g(k)`
	return [
		`INSERT INTO ${names.table(OpenVisit)} (child, stage, k, at) SELECT ${child}, ${stage}, k, 1000 * k ${series(to)}`,
		`INSERT INTO ${names.table(OpenPresented)} (child, stage, at, k) SELECT ${child}, ${stage}, 1000 * k + 100 * j, k ${series(to)}, generate_series(1, ${per}) AS h(j)`,
		...(to > from
			? [
					`INSERT INTO ${names.table(OpenSuspension)} (child, stage, k, at) SELECT ${child}, ${stage}, k, 1000 * k + 900 ${series(to - 1)}`
				]
			: [])
	]
}

/** The measured write over a sitting whose open session is `open`. */
const lostSql = (installed: Installed, w: LostWrite, open: number): string => {
	const names = namesOf(installed)
	const at = `child = ${child} AND stage = ${stage}`
	switch (w) {
		case "suspension":
			return `INSERT INTO ${names.table(OpenSuspension)} (child, stage, k, at) VALUES (${child}, ${stage}, ${open}, ${visitAt(open) + 900})`
		case "visit":
			return `INSERT INTO ${names.table(OpenVisit)} (child, stage, k, at) VALUES (${child}, ${stage}, ${open + 1}, ${visitAt(open + 1)})`
		case "unvisit":
			return `DELETE FROM ${names.table(OpenVisit)} WHERE ${at} AND k = ${open}`
		case "unsuspend":
			return `DELETE FROM ${names.table(OpenSuspension)} WHERE ${at} AND k = ${open - 1}`
		case "move":
			return `UPDATE ${names.table(OpenVisit)} SET at = ${visitAt(open) + 50} WHERE ${at} AND k = ${open}`
	}
}

/**
 * Each read of a table in `plan` that reads more than one row a loop, kept or filtered (PostgreSQL reports both per
 * loop), named: a checked form's DELETE holds none. It reads the candidate facts, each at the keys its region binds, the
 * definition at each fact, the closure from its head, one probe of a key for each occurrence, and the stored table's
 * row at the fact; the DELETE's own target node writes, and reads nothing.
 */
const overProbes = (plan: PlanNode): ReadonlyArray<string> =>
	Iterator.from(planNodes(plan))
		.filter(
			(n) =>
				Option.isSome(n.relation) &&
				n.nodeType !== "ModifyTable" &&
				n.actualRows + n.rowsRemovedByFilter > 1
		)
		.map(
			(n) =>
				`${n.nodeType} on ${Option.getOrElse(n.relation, () => "")}: ${n.actualRows} rows and ${n.rowsRemovedByFilter} filtered a loop, ${n.actualLoops} loops`
		)
		.toArray()

/** Open's and Suspended's facts at other sittings for each session of the measured one (`otherSittingsSql`). */
const othersPer = 1000

/**
 * The statements that store, at each of the other sittings `from` to `to` of the learner, stages past the measured one,
 * one open visit and one suspended: Open's facts and Suspended's there, a thousand of each for each session of the
 * measured sitting, which grow with the box as the sitting does, so each table is one PostgreSQL reads by its key, and a
 * read of it whole, or at the learner alone, reads ten times as many rows beside the second measure.
 */
const otherSittingsSql = (installed: Installed, from: number, to: number) => {
	const names = namesOf(installed)
	const series = `FROM generate_series(${from}, ${to}) AS g(s)`
	return [
		`INSERT INTO ${names.table(OpenVisit)} (child, stage, k, at) SELECT ${child}, g.s, k, 1000 * k ${series}, generate_series(0, 1) AS h(k)`,
		`INSERT INTO ${names.table(OpenSuspension)} (child, stage, k, at) SELECT ${child}, g.s, 1, 1900 ${series}`
	]
}

/** The relations of `installed` its checked forms keep (analysis/theory/upkeep.ts `checked`). */
const checkedOf = (installed: Installed): ReadonlySet<string> =>
	new Set(
		Arr.flatMap(installed.installation.laws.theory.upkeeps, (u) =>
			u.form.kind === "delta" && u.form.lost.kind === "checked" ? [u.relation] : []
		)
	)

/**
 * The judge's work at the COMMIT of the write `sql`, rolled back: each statement of the upkeep of a relation of
 * `checked`, explained with ANALYZE before the judge runs, the laws of each of their routines held first.
 */
const checkedWork = (
	installed: Installed,
	session: RawSession,
	checked: ReadonlySet<string>,
	sql: string
) =>
	heldTransaction(session, (held) =>
		Effect.gen(function* () {
			yield* held.values(sql, [])
			const run = yield* judgeRun(
				(statement, params) => held.values(statement, params),
				installed.installation,
				judgeStatementsOf(installed.installation)
			)
			/** The routines of the checked upkeeps measured, whose plans the laws hold over. */
			const routines = new Set(
				Arr.flatMap(run, (p) =>
					p.statement.kind === "upkeep" && checked.has(p.statement.relation)
						? [
								`${p.statement.routine.created.name.schema}.${p.statement.routine.created.name.name}`
							]
						: []
				)
			)
			for (const scope of routineScopes(installed.installation)) {
				if (
					scope.vehicle.kind === "routine" &&
					routines.has(`${scope.vehicle.routine.schema}.${scope.vehicle.routine.name}`)
				) {
					yield* lawsHold(held, scope)
				}
			}
			return Arr.filter(
				run,
				(p) => p.statement.kind === "upkeep" && checked.has(p.statement.relation)
			)
		})
	)

/** Each removal of a checked upkeep in `plans` that reads a table by more than a probe of one row (`overProbes`). */
const removalsOverProbes = (plans: ReadonlyArray<JudgePlan<JudgeRunStatement>>) =>
	Arr.flatMap(plans, (p) =>
		p.statement.kind === "upkeep" && upkeepWriteOf(p.statement.run).kind === "delete"
			? Arr.map(
					overProbes(p.plan),
					(over) => `${judgeStatementName(p.statement, "by its rule")}: ${over}`
				)
			: []
	)

/**
 * One case on a fresh clone: the sitting of `few` sessions, the last open, committed; the judge's work at the write's
 * COMMIT measured, rolled back; then the sitting grown to ten times as many, the last open again, committed, and the
 * same write measured at the new open session. Every statement of an upkeep kept by its checked form reads the same rows
 * both times, and each run of a checked form's removal reads at most one row a loop of every table (`overProbes`): the
 * facts the write withdraws and their checks at their facts, never the sitting's other sessions.
 */
export const runLost = (
	installed: Installed,
	session: RawSession,
	d: LostCase,
	c: Case<LostFeature>
) =>
	Effect.gen(function* () {
		const checked = checkedOf(installed)
		assert.ok(checked.has("Open"), "Open kept by its checked form")
		assert.ok(checked.has("Suspended"), "Suspended kept by its checked form")
		const work = (open: number) =>
			checkedWork(installed, session, checked, lostSql(installed, d.write, open))
		yield* committedJudged(session, [
			`INSERT INTO ${namesOf(installed).table(Cohort)} (child, cohort) VALUES (${child}, 1)`,
			...openSessionsSql(installed, 0, d.few - 1, d.per),
			...otherSittingsSql(installed, stage + 1, stage + othersPer * d.few)
		])
		const few = yield* work(d.few - 1)
		const many = 10 * d.few
		yield* committedJudged(session, [
			`INSERT INTO ${namesOf(installed).table(OpenSuspension)} (child, stage, k, at) VALUES (${child}, ${stage}, ${d.few - 1}, ${visitAt(d.few - 1) + 900})`,
			...openSessionsSql(installed, d.few, many - 1, d.per),
			...otherSittingsSql(installed, stage + othersPer * d.few + 1, stage + othersPer * many)
		])
		const more = yield* work(many - 1)
		assert.deepEqual(
			removalsOverProbes([...few, ...more]),
			[],
			`${Formatter.format(d)}: a checked upkeep's removal reads a table by more than a probe of one row`
		)
		assert.deepEqual(
			measuredWork(more, "by its rule"),
			measuredWork(few, "by its rule"),
			`${Formatter.format(d)}: each statement of a checked upkeep reads the same rows beside ${d.few} sessions of the sitting and beside ${many}`
		)
		assert.ok(
			Arr.some(few, (p) => p.statement.kind === "upkeep" && p.statement.relation === "Open"),
			"Open's upkeep among the statements the write's COMMIT runs"
		)
		c.note(lostFeatureOf[d.write])
	})

/** A sitting's candidate sessions, open (EndFlat). */
const EndVisit = relation("Visit", { ...sitting, k: natural, at: int8 }, ["child", "stage", "k"])
/** A sitting's end, open (EndFlat). */
const EndEnd = relation("End", { ...sitting, k: natural, at: int8 }, ["child", "stage"])

/** A sitting's sessions and its end, open, in the learner's unit. */
const EndSittings = schema(
	"EndFlat",
	[EndVisit, EndEnd],
	[unit("Learner", { child: int4 }, "keyed"), mutable(EndVisit), mutable(EndEnd)]
)

/**
 * The sittings that hold a session and no end, qti-pie's ItemStageSession (`match ItemSession(child, stage) where not
 * TestSession(child, stage)`): its head reaches Visit by a seek at the sitting and End by its key, so it is kept by its
 * checked form (analysis/theory/upkeep.ts unreachedRule), and an end withdraws the sitting's one fact.
 */
const Unended = derived(
	"Unended",
	query(EndSittings).rule((r) => {
		const { child, stage } = v(EndVisit, "visit")
		return r
			.match(EndVisit, { child, stage })
			.where(r.not(EndEnd, { child, stage }))
			.find({ child, stage })
	})
)

/** The sittings and Unended, stored at the sitting. */
const EndFlat = schema.extend([EndSittings], "EndFlat_1", [Unended], [])

/** EndFlat installed through its first migration, with no login. */
export const endFlatTemplate = migratedTemplate({
	declaredIn: import.meta,
	name: "end flat",
	content: { schema: "EndFlat", logins: [] },
	versions: [{ schema: EndFlat, declarations: noDeclarations }],
	options: {
		label: "end_flat",
		extensions: [],
		compile: compileInstallation,
		ambient: ordinarySession,
		review: noPlaceholders
	}
})

/** A case: the sessions the sitting holds at the first measure, `few`, and at the second, ten times as many. */
interface EndCase {
	readonly few: 1 | 2 | 4
}

export const endGen: Gen<EndCase> = (s) => ({ few: s.draw(element([1, 2, 4] as const)) })

export type EndFeature =
	| "the checked upkeep of Unended ran at a sitting's end"
	| `a sitting of ${"one session" | "several sessions"} at first`

/**
 * The statements that store sessions `from` to `to` of the measured sitting, and at each of the learner's other
 * sittings `others` to `last`, stages past it, two sessions: Unended's facts at every other sitting, a thousand for each
 * session of the measured one, which grow with the box as the sitting does.
 */
const endSessionsSql = (
	installed: Installed,
	from: number,
	to: number,
	others: number,
	last: number
) => {
	const names = namesOf(installed)
	return [
		`INSERT INTO ${names.table(EndVisit)} (child, stage, k, at) SELECT ${child}, ${stage}, k, 1000 * k FROM generate_series(${from}, ${to}) AS g(k)`,
		`INSERT INTO ${names.table(EndVisit)} (child, stage, k, at) SELECT ${child}, g.s, k, 1000 * k FROM generate_series(${others}, ${last}) AS g(s), generate_series(0, 1) AS h(k)`
	]
}

/**
 * One case on a fresh clone: a sitting of `few` sessions beside the learner's other sittings, committed; the judge's
 * work at the COMMIT of the sitting's end measured, rolled back; then the sitting grown to ten times as many sessions,
 * and the other sittings with it, committed, and the end measured again. The end withdraws Unended's one fact at the
 * sitting: its removal reads the end's sitting once, Unended's definition at it, End's row at the sitting's key judged
 * before any session (a gate, analysis/theory/navigate.ts), and the stored fact at its key, at most one row a loop of
 * every table (`overProbes`), the same rows both times, never one of the sitting's sessions.
 */
export const runEnd = (
	installed: Installed,
	session: RawSession,
	d: EndCase,
	c: Case<EndFeature>
) =>
	Effect.gen(function* () {
		const checked = checkedOf(installed)
		assert.ok(checked.has("Unended"), "Unended kept by its checked form")
		const end = `INSERT INTO ${namesOf(installed).table(EndEnd)} (child, stage, k, at) VALUES (${child}, ${stage}, 0, 1)`
		yield* committedJudged(
			session,
			endSessionsSql(installed, 0, d.few - 1, stage + 1, stage + othersPer * d.few)
		)
		const few = yield* checkedWork(installed, session, checked, end)
		const many = 10 * d.few
		yield* committedJudged(
			session,
			endSessionsSql(
				installed,
				d.few,
				many - 1,
				stage + othersPer * d.few + 1,
				stage + othersPer * many
			)
		)
		const more = yield* checkedWork(installed, session, checked, end)
		assert.ok(
			Arr.some(
				few,
				(p) =>
					p.statement.kind === "upkeep" &&
					p.statement.relation === "Unended" &&
					upkeepWriteOf(p.statement.run).kind === "delete"
			),
			"Unended's removal among the statements the end's COMMIT runs"
		)
		assert.deepEqual(
			removalsOverProbes([...few, ...more]),
			[],
			`${Formatter.format(d)}: Unended's removal reads a table by more than a probe of one row`
		)
		assert.deepEqual(
			measuredWork(more, "by its rule"),
			measuredWork(few, "by its rule"),
			`${Formatter.format(d)}: each statement of Unended's upkeep reads the same rows beside ${d.few} sessions of the sitting and beside ${many}`
		)
		c.note("the checked upkeep of Unended ran at a sitting's end")
		c.note(`a sitting of ${d.few === 1 ? "one session" : "several sessions"} at first`)
	})

/** A learner's part clock at its current stretch, `n`, open in the learner's unit: ledger's PartClock. */
const Clock = relation("Clock", { child: int4, part: int4, n: int4 }, ["child", "part"])
/** A part clock's stretches, each at its place, closed in the learner's unit: ledger's PartStretch. */
const Stretch = relation("Stretch", { child: int4, part: int4, n: int4 }, ["child", "part", "n"])

/** The clocks, open, and their stretches, closed, in the learner's unit. */
const ClockParts = schema(
	"ClockFlat",
	[Clock, Stretch],
	[unit("Learner", { child: int4 }, "keyed"), mutable(Clock)]
)

/** Whether Ahead's rule matches the clock first, as ledger's ClockAhead does, or the stretch. */
type ClockOrder = "clock first" | "stretch first"

/**
 * Each part clock beside a stretch of its own place, ledger's ClockAhead: a join of the clock and the stretch at the
 * clock's key and place, kept by its checked form, so a clock's step withdraws its fact, checked at the fact by its
 * definition, a rule over the fact's one relation that negates the join; its rule matching as `order` says.
 */
const aheadOf = (order: ClockOrder) =>
	derived(
		"Ahead",
		query(ClockParts).rule((r) => {
			const { child, part, n } = v(Clock, "clock")
			const matched =
				order === "clock first"
					? r.match(Clock, { child, n, part }).match(Stretch, { child, n, part })
					: r.match(Stretch, { child, n, part }).match(Clock, { child, n, part })
			return matched.find({ child, n, part })
		})
	)

/** ClockFlat installed through its first migration, with no login, Ahead's rule matching as `order` says. */
const clockFlatTemplate = (order: ClockOrder) =>
	migratedTemplate({
		declaredIn: import.meta,
		name: `clock flat, ${order}`,
		content: { schema: "ClockFlat", logins: [] },
		versions: [
			{
				schema: schema.extend([ClockParts], "ClockFlat_1", [aheadOf(order)], []),
				declarations: noDeclarations
			}
		],
		options: {
			label: order === "clock first" ? "clock_flat_clock" : "clock_flat_stretch",
			extensions: [],
			compile: compileInstallation,
			ambient: ordinarySession,
			review: noPlaceholders
		}
	})

/** ClockFlat with Ahead's rule matching the clock first, and with it matching the stretch first. */
export const clockFirst = clockFlatTemplate("clock first")
export const stretchFirst = clockFlatTemplate("stretch first")

/** The one-row writes of a part's clock measured at their COMMIT: the clock stepped past its stretch at its place, which
 * withdraws its Ahead fact, and a stretch at the clock's place added, which gains one. */
const clockWrites = ["step", "ahead"] as const
type ClockWrite = (typeof clockWrites)[number]

/** A case: Ahead's rule's order, the write, the learner's parts at the first measure (`few`, ten times as many at the second), and the
 * stretches before each part's place (`per`). */
interface ClockCase {
	readonly order: ClockOrder
	readonly write: ClockWrite
	readonly few: 1 | 4
	readonly per: 1 | 3
}

export const clockGen: Gen<ClockCase> = (s) => ({
	order: s.draw(element(["clock first", "stretch first"] as const)),
	write: s.draw(element(clockWrites)),
	few: s.draw(element([1, 4] as const)),
	per: s.draw(element([1, 3] as const))
})

export type ClockFeature =
	| `the checked upkeep of Ahead ran at ${"a clock's step" | "a stretch at the clock"}`
	| `Ahead's rule matching the ${"clock" | "stretch"} first`

/** The feature a write reaches. */
const clockFeatureOf = {
	step: "the checked upkeep of Ahead ran at a clock's step",
	ahead: "the checked upkeep of Ahead ran at a stretch at the clock"
} as const satisfies { readonly [W in ClockWrite]: ClockFeature }

/** The part whose clock each write moves; parts past it are the learner's others. */
const measuredPart = 0

/**
 * The statements that store the parts `from` to `to` of each learner of `of`, each clock at place `per` with its
 * stretches 0 to `per` - 1 and a stretch at its place, but for the measured part where `bare`: each other part ahead, an
 * Ahead fact at every part the measure stands beside.
 */
const clockPartsSql = (
	installed: Installed,
	of: string,
	from: number,
	to: number,
	per: number,
	bare: boolean
) => {
	const names = namesOf(installed)
	const series = `FROM ${of}, generate_series(${from}, ${to}) AS g(part)`
	const at = bare ? ` WHERE g.part <> ${measuredPart}` : ""
	return [
		`INSERT INTO ${names.table(Clock)} (child, part, n) SELECT o.child, g.part, ${per} ${series}`,
		`INSERT INTO ${names.table(Stretch)} (child, part, n) SELECT o.child, g.part, h.n ${series}, generate_series(0, ${per - 1}) AS h(n)`,
		`INSERT INTO ${names.table(Stretch)} (child, part, n) SELECT o.child, g.part, ${per} ${series}${at}`
	]
}

/** The measured write of the learner's measured part. */
const clockSql = (installed: Installed, w: ClockWrite, per: number): string => {
	const names = namesOf(installed)
	switch (w) {
		case "step":
			return `UPDATE ${names.table(Clock)} SET n = ${per + 1} WHERE child = ${child} AND part = ${measuredPart}`
		case "ahead":
			return `INSERT INTO ${names.table(Stretch)} (child, part, n) VALUES (${child}, ${measuredPart}, ${per})`
	}
}

/**
 * One case on a fresh clone: the learner's `few` parts, each ahead but the measured one under a stretch's write, beside
 * other learners' parts, committed; the judge's work at the write's COMMIT measured, rolled back; then the learner's
 * parts and the others grown to ten times as many, committed, and the same write measured again. Ahead's upkeep reads
 * the same rows both times, and each run of its removal reads at most one row a loop of every table (`overProbes`): the
 * fact the step withdraws, checked at its fact by one probe of the clock's key and one of the stretch's, never the
 * learner's other parts.
 */
export const runClock = (
	installed: Installed,
	session: RawSession,
	d: ClockCase,
	c: Case<ClockFeature>
) =>
	Effect.gen(function* () {
		const checked = checkedOf(installed)
		assert.ok(checked.has("Ahead"), "Ahead kept by its checked form")
		const learner = `(VALUES (${child})) AS o(child)`
		const others = (from: number, to: number) => `generate_series(${from}, ${to}) AS o(child)`
		const many = 10 * d.few
		yield* committedJudged(session, [
			...clockPartsSql(installed, learner, measuredPart, d.few - 1, d.per, d.write === "ahead"),
			...clockPartsSql(installed, others(child + 1, child + othersPer * d.few), 0, 0, d.per, false)
		])
		const few = yield* checkedWork(installed, session, checked, clockSql(installed, d.write, d.per))
		yield* committedJudged(session, [
			...clockPartsSql(installed, learner, d.few, many - 1, d.per, false),
			...clockPartsSql(
				installed,
				others(child + othersPer * d.few + 1, child + othersPer * many),
				0,
				0,
				d.per,
				false
			)
		])
		const more = yield* checkedWork(
			installed,
			session,
			checked,
			clockSql(installed, d.write, d.per)
		)
		assert.ok(
			Arr.some(few, (p) => p.statement.kind === "upkeep" && p.statement.relation === "Ahead"),
			"Ahead's upkeep among the statements the write's COMMIT runs"
		)
		assert.deepEqual(
			removalsOverProbes([...few, ...more]),
			[],
			`${Formatter.format(d)}: Ahead's removal reads a table by more than a probe of one row`
		)
		assert.deepEqual(
			measuredWork(more, "by its rule"),
			measuredWork(few, "by its rule"),
			`${Formatter.format(d)}: each statement of Ahead's upkeep reads the same rows beside ${d.few} parts of the learner and beside ${many}`
		)
		c.note(clockFeatureOf[d.write])
		c.note(
			d.order === "clock first"
				? "Ahead's rule matching the clock first"
				: "Ahead's rule matching the stretch first"
		)
	})
