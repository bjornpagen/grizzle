/** What the property of rule-unit-slope.test.ts reads: its schema and template, its space, and each case's run. */

import { assert, defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { contained, derived, on, relation, schema, unit } from "#compiler/public/schema.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { type Installed, migratedTemplate, noPlaceholders } from "#test/support/install-migrate.ts"
import {
	committedJudged,
	type JudgePlan,
	judgeRun,
	judgeStatementsOf,
	measuredWork,
	type JudgeRunStatement
} from "#test/support/judge.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import type { RawSession } from "#test/support/substrate/session.ts"

/** A learner's visits of a sitting, each begun at an instant, in the learner's unit. */
const Visit = relation("Visit", { child: int4, k: int4, at: int4 }, ["child", "k"])
/** A visit's suspension, at an instant, in the learner's unit. */
const Suspension = relation("Suspension", { child: int4, k: int4, at: int4 }, ["child", "k"])
/** The learner's end, in one of its visits, at an instant, in the learner's unit (ledger's SittingEnd). */
const End = relation("End", { child: int4, k: int4, at: int4 }, ["child"])
/** A learner's response snapshots, one a save, each at an instant: the relation a sitting grows, save by save. */
const Snapshot = relation("Snapshot", { child: int4, at: int4 }, ["child", "at"])
/** What the learner was shown, each at an instant, one before each save: a relation a sitting grows beside Snapshot. */
const Presented = relation("Presented", { child: int4, at: int4 }, ["child", "at"])

/** The five relations, closed, each in the learner's unit, which is not sealed: a learner's rows grow write by write. */
const Base = schema(
	"RuleUnitSlope",
	[Visit, Suspension, End, Snapshot, Presented],
	[unit("Learner", { child: int4 }, "keyed")]
)

/**
 * Each snapshot taken inside a visit of its learner: at or after the visit began and, where the visit was suspended or
 * the learner ended in it, at or before that (ledger's SessionSnapshot): three rules, one negating Suspension at the
 * visit and End at the learner, one matching the suspension and one the end.
 */
const Inside = derived(
	"Inside",
	query(Base)
		.rule((r) => {
			const { child, at } = v(Snapshot, "open")
			const { k, at: began } = v(Visit, "openVisit")
			return r
				.match(Snapshot, { child, at })
				.match(Visit, { child, k, at: began })
				.where(Logic.le(began, at), r.not(Suspension, { child, k }), r.not(End, { child }))
				.find({ child, at })
		})
		.rule((r) => {
			const { child, at } = v(Snapshot, "suspended")
			const { k, at: began } = v(Visit, "suspendedVisit")
			const { at: until } = v(Suspension, "suspension")
			return r
				.match(Snapshot, { child, at })
				.match(Visit, { child, k, at: began })
				.match(Suspension, { child, k, at: until })
				.where(Logic.le(began, at), Logic.le(at, until))
				.find({ child, at })
		})
		.rule((r) => {
			const { child, at } = v(Snapshot, "ended")
			const { k, at: began } = v(Visit, "endedVisit")
			const { at: end } = v(End, "end")
			return r
				.match(Snapshot, { child, at })
				.match(Visit, { child, k, at: began })
				.match(End, { child, k, at: end })
				.where(Logic.le(began, at), Logic.le(at, end))
				.find({ child, at })
		})
)

/** Each snapshot taken in a visit of its learner (ledger's SavedMember): a join of Snapshot and Visit. */
const Saved = derived(
	"Saved",
	query(Base).rule((r) => {
		const { child, at } = v(Snapshot, "saved")
		const { k } = v(Visit, "savedVisit")
		return r.match(Snapshot, { child, at }).match(Visit, { child, k }).find({ child, at })
	})
)

/** Each instant the learner was shown something (ledger's PresentedMember). */
const Shown = derived(
	"Shown",
	query(Base).rule((r) => {
		const { child, at } = v(Presented, "shown")
		return r.match(Presented, { child, at }).find({ child, at })
	})
)

/**
 * Every snapshot lies inside a visit (ledger's "Test snapshot of its session"), and every snapshot taken in a visit was
 * shown first (ledger's saved member in its presented member): rules over queries, unit-local at the learner, every
 * relation they read in the learner's unit, which no transaction founds whole, so the judge probes them from the rows a
 * write adds (analysis/theory/unit.ts wholeRule, query.ts ProbedRule).
 */
const RuleUnitSlope = schema.extend(
	[Base],
	"RuleUnitSlope_1",
	[Inside, Saved, Shown],
	[
		contained(on(Snapshot, "child", "at"), on(Inside, "child", "at")),
		contained(on(Saved, "child", "at"), on(Shown, "child", "at"))
	]
)

/** RuleUnitSlope installed through its first migration, with no login. */
export const ruleUnitSlopeTemplate = migratedTemplate({
	declaredIn: import.meta,
	name: "rule unit slope",
	content: { schema: "RuleUnitSlope", logins: [] },
	versions: [{ schema: RuleUnitSlope, declarations: noDeclarations }],
	options: {
		label: "rule_unit_slope",
		extensions: [],
		compile: fixtureInstallation,
		ambient: ordinarySession,
		review: noPlaceholders
	}
})

/**
 * A case: learner 1's snapshots before the first measure, `few`, those added before the second, `more`, and the learner's
 * visits, `visits`, the last open and every one before it suspended.
 */
interface SlopeCase {
	readonly few: 4 | 16
	readonly more: 256 | 1024
	readonly visits: 1 | 3
}

export const slopeGen: Gen<SlopeCase> = (s) => ({
	few: s.draw(element([4, 16] as const)),
	more: s.draw(element([256, 1024] as const)),
	visits: s.draw(element([1, 3] as const))
})

export type SlopeFeature =
	| "a save the open visit holds"
	| "a save only a suspended visit holds"
	| "a suspension of the open visit"
	| "an end in the open visit"

/**
 * The other learners every case holds beside learner 1, each with one visit and one snapshot, so a read of a table
 * whole, or of every learner's rows, reads theirs beside learner 1's, where a read at learner 1's keys reads its own.
 *
 * @limitKind derived
 * @owner the rule unit slope (rule-unit-slope.test.ts)
 * @unit learners
 * @scope the background each case measures beside
 * @evidence the background upkeep-bound.fixtures.ts measures beside, a dozen pages of each table at 2,048 rows
 */
const background = 2048

/**
 * The instants of learner 1's visits and snapshots: visit k begins at 1,000,000·k, and is suspended at 1,000,000·k +
 * 999,999 where a visit follows it; snapshot n of the learner is taken at 1,000,000·(visits) + n, inside its last visit.
 *
 * @limitKind derived
 * @owner the rule unit slope (rule-unit-slope.test.ts)
 * @unit instants
 * @scope a learner's timeline in one case
 * @evidence every snapshot a case takes, 16 + 1,024 + 1 at most, lies in its visit's span of 999,999 instants, inside
 *   the suspension at its end
 */
const span = 1_000_000

/** The statements that show learner 1 and store its snapshots `from` to `to` at the same instants, inside its visit `k`. */
const snapshotsSql = (
	installed: Installed,
	k: number,
	from: number,
	to: number
): ReadonlyArray<string> =>
	Arr.map(
		[Presented, Snapshot],
		(table) =>
			`INSERT INTO ${namesOf(installed).table(table)} (child, at) SELECT 1, ${span * k} + n FROM generate_series(${from}, ${to}) AS g(n)`
	)

/**
 * A write the case measures: a save inside learner 1's last visit, open, which Inside's first rule holds; a save inside
 * its first visit, suspended where a visit follows it, which only Inside's second rule holds; or the open visit's
 * suspension, or the learner's end in it, each at the visit's last instant, after every snapshot. The suspension and the
 * end withdraw the first rule's facts, at the visit and at the learner, which the second and third rules hold again but
 * for a snapshot after their instant, or, for the end, one in an open visit other than its own (analysis/theory/
 * query.ts regainOf): their probes read the learner's snapshots after the instant, a key range, and its visits, where
 * they read every snapshot of the learner.
 */
type Write =
	| "save in the open visit"
	| "save in a suspended visit"
	| "suspend the open visit"
	| "end in the open visit"

/** The statements of `write` for learner 1 of `visits` visits, its snapshot the `n`-th, shown in the same transaction. */
const writeSql = (
	installed: Installed,
	write: Write,
	visits: number,
	n: number
): ReadonlyArray<string> => {
	switch (write) {
		case "save in the open visit":
			return snapshotsSql(installed, visits, n, n)
		case "save in a suspended visit":
			return snapshotsSql(installed, 1, n, n)
		case "suspend the open visit":
			return [
				`INSERT INTO ${namesOf(installed).table(Suspension)} (child, k, at) VALUES (1, ${visits}, ${span * visits + span - 1})`
			]
		case "end in the open visit":
			return [
				`INSERT INTO ${namesOf(installed).table(End)} (child, k, at) VALUES (1, ${visits}, ${span * visits + span - 1})`
			]
	}
}

/**
 * The judge's work at COMMIT of `write`, measured on `session` in a transaction rolled back, before the judge reads its
 * deltas (test/support/judge.ts judgeRun): each statement the judge runs over them, the rule's probes over the sides the
 * write fills, with its work (bench/harness/explain.ts readWork). Every measure runs a statement of the rule.
 */
const writeWork = (
	installed: Installed,
	session: RawSession,
	write: Write,
	visits: number,
	n: number
) =>
	Effect.gen(function* () {
		yield* session.begin
		const work = yield* Effect.onError(
			Effect.gen(function* () {
				for (const sql of writeSql(installed, write, visits, n)) {
					yield* session.query(sql, [])
				}
				return yield* judgeRun(
					(sql, params) => session.values(sql, params),
					installed.installation,
					judgeStatementsOf(installed.installation)
				)
			}),
			() => Effect.ignore(session.rollback)
		)
		yield* session.rollback
		assert.ok(
			Arr.some(work, (p) => p.statement.kind === "rule"),
			`${write}: the judge runs a statement of the rule`
		)
		return work
	})

/** The situation each write reaches. */
const featureOf: { readonly [W in Write]: SlopeFeature } = {
	"save in the open visit": "a save the open visit holds",
	"save in a suspended visit": "a save only a suspended visit holds",
	"suspend the open visit": "a suspension of the open visit",
	"end in the open visit": "an end in the open visit"
}

/** Holds two measures of one case to the bound: each statement does the same work both times. */
const heldToTheBound = (
	few: ReadonlyArray<JudgePlan<JudgeRunStatement>>,
	many: ReadonlyArray<JudgePlan<JudgeRunStatement>>,
	what: string
) => {
	assert.deepEqual(measuredWork(many, "by its rule"), measuredWork(few, "by its rule"), what)
}

/**
 * One case on a fresh clone, in one session: learner 1 with `visits` visits, each but the last suspended, and `few`
 * snapshots in its last visit, committed, and the judge's work at each write a case measures (`Write`) measured; then
 * `more` snapshots added to the same learner, committed, and the work measured again. Each statement reads the same
 * rows both times: the rule's probes read the saved snapshot's visits and their suspensions at the learner's keys, and
 * a suspension's or an end's the learner's snapshots after its instant and its visits, never the learner's other
 * snapshots, which a read of the learner's unit whole, or of every snapshot a suspension or an end withdraws from the
 * first rule, would read again at every write.
 */
export const runSlope = (
	installed: Installed,
	session: RawSession,
	d: SlopeCase,
	c: Case<SlopeFeature>
) =>
	Effect.gen(function* () {
		const names = namesOf(installed)
		const others = `FROM generate_series(2, ${background + 1}) AS g(child)`
		yield* committedJudged(session, [
			`INSERT INTO ${names.table(Visit)} (child, k, at) SELECT child, 1, ${span} ${others}`,
			`INSERT INTO ${names.table(Suspension)} (child, k, at) SELECT child, 1, ${2 * span - 1} ${others}`,
			`INSERT INTO ${names.table(Presented)} (child, at) SELECT child, ${span} + 1 ${others}`,
			`INSERT INTO ${names.table(Snapshot)} (child, at) SELECT child, ${span} + 1 ${others}`,
			`INSERT INTO ${names.table(Visit)} (child, k, at) SELECT 1, k, ${span} * k FROM generate_series(1, ${d.visits}) AS g(k)`,
			...(d.visits > 1
				? [
						`INSERT INTO ${names.table(Suspension)} (child, k, at) SELECT 1, k, ${span} * k + ${span - 1} FROM generate_series(1, ${d.visits - 1}) AS g(k)`
					]
				: []),
			...snapshotsSql(installed, d.visits, 1, d.few)
		])
		const writes: ReadonlyArray<Write> = [
			"save in the open visit",
			...(d.visits > 1 ? (["save in a suspended visit"] as const) : []),
			"suspend the open visit",
			"end in the open visit"
		]
		const n = d.few + d.more + 1
		const few = yield* Effect.forEach(writes, (write) =>
			writeWork(installed, session, write, d.visits, n)
		)
		yield* committedJudged(session, snapshotsSql(installed, d.visits, d.few + 1, d.few + d.more))
		for (const [i, write] of writes.entries()) {
			const many = yield* writeWork(installed, session, write, d.visits, n)
			heldToTheBound(
				defined(few[i], `the first measure of ${write}`),
				many,
				`${Formatter.format(d)}, ${write}: each statement the judge runs at its COMMIT does the same work beside ${d.few} snapshots of the learner and beside ${d.few + d.more}, beside ${background} other learners`
			)
			c.note(featureOf[write])
		}
	})
