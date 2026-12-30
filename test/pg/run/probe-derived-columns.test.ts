/**
 * Column-level dependency precision for derived commit-time probes on stock PostgreSQL 19, through
 * `grizzle migrate new`, `grizzle generate` and the installed write functions:
 *
 * 1. Grading (`SittingMetrics` owning `SittingEvents` sequence `eventCount` and `SittingDuration` sum fold
 *    `totalDuration`): `SittingRef` reads only `(sittingId, rubricVersion)`, `ItemGradingState` is a 3-arm
 *    antijoin union with declared key `(sittingId, itemId)` over `ItemGradingEscalation`, mutable `ItemGrade`,
 *    and `ResponseSlot`, and `ActiveGrade` enforces `ActiveGradeScoreNonNeg` (`score >= 0`) on unescalated grades.
 *    Appending `SittingEvent` advances `SittingMetrics.(eventCount, totalDuration)` without false
 *    `ProbeDerivedGainsOtherwise` while inserts, updates, and deletes on `ItemGrade` and inserts on
 *    `ItemGradingEscalation` enforce `ItemGradingState__pkey` and `ActiveGradeScoreNonNeg`.
 * 2. Remediation (`RemediationEnrollment` owning `EnrollmentAttempts` counted family `attemptCount` and
 *    `EnrollmentNotes` mutable counted family `noteCount`): `StuckEnrollmentAlert` joins
 *    `RemediationEnrollment.(enrollmentId, stuckCap)` with `COUNT(*)` of `RemediationAttempt` and enforces
 *    `AlertCapBound` (`attempts <= stuckCap`), `EscalatedRequiresStuckCap` is a denial over
 *    `RemediationEscalation ⋈ RemediationEnrollment.(enrollmentId, stuckCap)`, and `EscalatedMustBeActive` is a
 *    set-wise inclusion into derived parent `ActiveEnrollment = RemediationEnrollment.(enrollmentId) ▷
 *    RemediationCleared`. Inserting `RemediationAttempt` and inserting/deleting `RemediationNote` advance or
 *    decrement their owner accumulators cleanly without false `ProbeDerivedGainsOtherwise` /
 *    `ProbeDerivedRowsOtherwise` while enforcing every constraint and keeping every accumulator exact.
 *
 * Every probe helper advises index seeks and zero `SEQ_SCAN`, verified both syntactically and with
 * `EXPLAIN (COSTS OFF, GENERIC_PLAN, PLAN_ADVICE)` plus `pg_plan_advice.feedback_warnings = on` across every
 * generated multi-step sequence of inserts, updates, and deletes.
 *
 * Oracle: an independent relational model over the base tables and accumulators, plus fresh SQL
 * `COUNT(*)` / `SUM(...)` recounts over committed PostgreSQL 19 rows.
 */

import { member as memberAt } from "@bjornpagen/grizzle-oracle/json"
import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert, defined } from "@bjornpagen/testing/assert"
import {
	aimed,
	element,
	type Gen,
	int,
	type Weight,
	type Weighted,
	weighted
} from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, Option, Order, String as Str } from "effect"
import * as Pg from "pg"
import { primaryKeyName } from "#scripts/codemod/physical-names.ts"
import {
	asSuperuser,
	begin,
	client,
	grizzleDescribed,
	node,
	printedJson,
	projectOf,
	query,
	readRole,
	rowArraySql
} from "#test/pg/cli/cli.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"

/**
 * The CPU one template build of the column-level derived probe installation may take.
 *
 * @limitKind provisional
 * @owner the probe-derived-columns runtime test (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build: schema described, drafted, generated and installed on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 120_000

const root = "ProbeDerivedCols"
const baseRoot = `${root}Base`
const gradingStateKey = primaryKeyName("ItemGradingState")

type Law =
	| "ItemGradingStateKey"
	| "ActiveGradeScoreNonNeg"
	| "AlertCapBound"
	| "EscalatedRequiresStuckCap"
	| "EscalatedMustBeActive"

const constraintOf = (law: Law): string => (law === "ItemGradingStateKey" ? gradingStateKey : law)

type Program =
	| "openSitting"
	| "appendSittingEvent"
	| "addGrade"
	| "updateGrade"
	| "deleteGrade"
	| "escalateItem"
	| "openEnrollment"
	| "recordAttempt"
	| "addNote"
	| "removeNote"
	| "escalateEnrollment"
	| "clearEnrollment"

const programs: ReadonlyArray<Program> = [
	"openSitting",
	"appendSittingEvent",
	"addGrade",
	"updateGrade",
	"deleteGrade",
	"escalateItem",
	"openEnrollment",
	"recordAttempt",
	"addNote",
	"removeNote",
	"escalateEnrollment",
	"clearEnrollment"
]

const CREATE_ROLE = regex('^CREATE ROLE "([^"]+)"')
const SQL_FILE = regex("^\\d+\\.sql$")
const WRITE_FUNCTION = regex('FROM ("__grizzle__[A-Za-z]+"\\.w__[a-z0-9]+)\\(')
const PROBE_HELPER = regex('("__grizzle__[A-Za-z]+"\\.j__[a-z0-9]+)\\(', "g")
const HELPER_ADVICE = regex("SET LOCAL pg_plan_advice\\.advice = E'([^']+)';")
const HELPER_STMT = regex(
	"\t((?:WITH [\\s\\S]+? )?SELECT coalesce\\([\\s\\S]+?\\) INTO __keys FROM [\\s\\S]+?);"
)
const SELF_CONTRADICTION = regex("AND NOT (\\d+)::int4 = \\1::int4")
const SELF_PAIR_WARNING = regex("NOT (\\d+)::int4 = \\1::int4")

/** Makes `CREATE ROLE` idempotent so standing cluster-wide roles never fail a template rebuild. */
const installable = (sql: string): string =>
	Arr.join(
		Arr.map(Str.split(sql, "\n"), (line) => {
			const role = CREATE_ROLE.exec(line)?.[1]
			return role === undefined
				? line
				: `DO $role$ BEGIN IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${role}') THEN ${line} END IF; END $role$;`
		}),
		"\n"
	)

/** Compile input for the combined grading and remediation installation. */
const schemaInput = (): string => {
	const SittingLock = g.lockGroup(
		"SittingLock",
		{ sittingId: g.int8 },
		g.anyFirstInsert,
		g.keyed,
		g.kept
	)
	const EnrollLock = g.lockGroup(
		"EnrollLock",
		{ enrollmentId: g.int8 },
		g.anyFirstInsert,
		g.keyed,
		g.kept
	)

	const SittingMetrics = g.relation(
		"SittingMetrics",
		{
			sittingId: g.int8,
			rubricVersion: g.int4,
			eventCount: g.accumulated(g.natural, g.Monoid.count),
			totalDuration: g.accumulated(g.int4, g.Monoid.sum)
		},
		(s) => [s.sittingId]
	)
	const SittingEvent = g.relation(
		"SittingEvent",
		{ sittingId: g.int8, seqNo: g.natural, duration: g.int4 },
		(e) => [e.sittingId, e.seqNo]
	)
	const SittingEvents = g.sequence(
		"SittingEvents",
		g.hidden,
		g.on(SittingEvent, (e) => [e.sittingId, e.seqNo]),
		g.slots(SittingMetrics, (s) => s.eventCount),
		() => g.callerWritten
	)
	const SittingDuration = g.fold(
		"SittingDuration",
		g.hidden,
		SittingEvents,
		g.Monoid.sum,
		(e) => g.valueStep(e.duration, g.notRunning),
		(s) => s.totalDuration
	)
	const ResponseSlot = g.relation("ResponseSlot", { sittingId: g.int8, itemId: g.int8 }, (r) => [
		r.sittingId,
		r.itemId
	])
	const SlotSitting = g.inclusion(
		"SlotSitting",
		g.hidden,
		g.on(ResponseSlot, (r) => [r.sittingId]),
		g.on(SittingMetrics, (s) => [s.sittingId])
	)
	const ItemGrade = g.mutable(
		SittingLock,
		"ItemGrade",
		{ sittingId: g.int8, itemId: g.int8, score: g.int4 },
		(x) => [x.sittingId, x.itemId]
	)
	const GradeSlot = g.inclusion(
		"GradeSlot",
		g.hidden,
		g.on(ItemGrade, (x) => [x.sittingId, x.itemId]),
		g.on(ResponseSlot, (r) => [r.sittingId, r.itemId])
	)
	const ItemGradingEscalation = g.relation(
		"ItemGradingEscalation",
		{ sittingId: g.int8, itemId: g.int8, reason: g.int4 },
		(e) => [e.sittingId, e.itemId]
	)
	const EscalationSlot = g.inclusion(
		"EscalationSlot",
		g.hidden,
		g.on(ItemGradingEscalation, (e) => [e.sittingId, e.itemId]),
		g.on(ResponseSlot, (r) => [r.sittingId, r.itemId])
	)

	const RemediationEnrollment = g.relation(
		"RemediationEnrollment",
		{
			enrollmentId: g.int8,
			stuckCap: g.natural,
			attemptCount: g.accumulated(g.natural, g.Monoid.count),
			noteCount: g.accumulated(g.natural, g.Monoid.count)
		},
		(e) => [e.enrollmentId]
	)
	const RemediationAttempt = g.relation(
		"RemediationAttempt",
		{ enrollmentId: g.int8, attemptId: g.int8 },
		(a) => [a.enrollmentId, a.attemptId]
	)
	const EnrollmentAttempts = g.counted(
		"EnrollmentAttempts",
		g.hidden,
		g.on(RemediationAttempt, (a) => [a.enrollmentId]),
		g.slots(RemediationEnrollment, (e) => e.attemptCount)
	)
	const RemediationNote = g.mutable(
		EnrollLock,
		"RemediationNote",
		{ enrollmentId: g.int8, noteId: g.int8 },
		(n) => [n.enrollmentId, n.noteId]
	)
	const EnrollmentNotes = g.counted(
		"EnrollmentNotes",
		g.hidden,
		g.on(RemediationNote, (n) => [n.enrollmentId]),
		g.slots(RemediationEnrollment, (e) => e.noteCount)
	)
	const RemediationEscalation = g.relation(
		"RemediationEscalation",
		{ enrollmentId: g.int8 },
		(e) => [e.enrollmentId]
	)
	const EscalationEnrollment = g.inclusion(
		"EscalationEnrollment",
		g.hidden,
		g.on(RemediationEscalation, (e) => [e.enrollmentId]),
		g.on(RemediationEnrollment, (r) => [r.enrollmentId])
	)
	const RemediationCleared = g.relation("RemediationCleared", { enrollmentId: g.int8 }, (c) => [
		c.enrollmentId
	])
	const ClearedEnrollment = g.inclusion(
		"ClearedEnrollment",
		g.hidden,
		g.on(RemediationCleared, (c) => [c.enrollmentId]),
		g.on(RemediationEnrollment, (r) => [r.enrollmentId])
	)

	const Base = g.schema(
		baseRoot,
		[
			SittingMetrics,
			SittingEvent,
			ResponseSlot,
			ItemGrade,
			ItemGradingEscalation,
			RemediationEnrollment,
			RemediationAttempt,
			RemediationNote,
			RemediationEscalation,
			RemediationCleared
		],
		[
			SittingLock,
			EnrollLock,
			SittingEvents,
			SittingDuration,
			SlotSitting,
			GradeSlot,
			EscalationSlot,
			EnrollmentAttempts,
			EnrollmentNotes,
			EscalationEnrollment,
			ClearedEnrollment
		]
	)

	const SittingRef = g.derivedRelationKeyed(
		"SittingRef",
		(r) => {
			const { s } = r.vars({ s: SittingMetrics })
			return r
				.atom(SittingMetrics, { sittingId: s.sittingId, rubricVersion: s.rubricVersion })
				.project({ sittingId: s.sittingId, rubricVersion: s.rubricVersion })
		},
		(s) => [s.sittingId]
	)

	const ItemGradingState = g
		.derivedRelationKeyed(
			"ItemGradingState",
			(r) => {
				const { e } = r.vars({ e: ItemGradingEscalation })
				return r
					.atom(ItemGradingEscalation, { sittingId: e.sittingId, itemId: e.itemId })
					.atom(SittingRef, { sittingId: e.sittingId })
					.project({ sittingId: e.sittingId, itemId: e.itemId, state: g.int4.of(3n) })
			},
			(x) => [x.sittingId, x.itemId]
		)
		.rule((r) => {
			const { gr } = r.vars({ gr: ItemGrade })
			return r
				.atom(ItemGrade, { sittingId: gr.sittingId, itemId: gr.itemId })
				.atom(SittingRef, { sittingId: gr.sittingId })
				.select(r.antijoin(ItemGradingEscalation, { sittingId: gr.sittingId, itemId: gr.itemId }))
				.project({ sittingId: gr.sittingId, itemId: gr.itemId, state: g.int4.of(2n) })
		})
		.rule((r) => {
			const { sl } = r.vars({ sl: ResponseSlot })
			return r
				.atom(ResponseSlot, { sittingId: sl.sittingId, itemId: sl.itemId })
				.atom(SittingRef, { sittingId: sl.sittingId })
				.select(r.antijoin(ItemGradingEscalation, { sittingId: sl.sittingId, itemId: sl.itemId }))
				.select(r.antijoin(ItemGrade, { sittingId: sl.sittingId, itemId: sl.itemId }))
				.project({ sittingId: sl.sittingId, itemId: sl.itemId, state: g.int4.of(1n) })
		})

	const ActiveGrade = g.derivedRelationKeyed(
		"ActiveGrade",
		(r) => {
			const { gr } = r.vars({ gr: ItemGrade })
			return r
				.atom(ItemGrade, { sittingId: gr.sittingId, itemId: gr.itemId, score: gr.score })
				.atom(SittingRef, { sittingId: gr.sittingId })
				.select(r.antijoin(ItemGradingEscalation, { sittingId: gr.sittingId, itemId: gr.itemId }))
				.project({ sittingId: gr.sittingId, itemId: gr.itemId, score: gr.score })
		},
		(x) => [x.sittingId, x.itemId]
	)
	const ActiveGradeScoreNonNeg = g.tupleConstraint(
		"ActiveGradeScoreNonNeg",
		g.hidden,
		ActiveGrade,
		(x) => g.ge(x.score, g.int4.of(0n))
	)

	const AttemptTotals = g.derivedRelationKeyed(
		"AttemptTotals",
		(r) => {
			const { a } = r.vars({ a: RemediationAttempt })
			return r
				.atom(RemediationAttempt, { enrollmentId: a.enrollmentId, attemptId: a.attemptId })
				.project({ enrollmentId: a.enrollmentId, attempts: r.count() })
		},
		(x) => [x.enrollmentId]
	)

	const StuckEnrollmentAlert = g.derivedRelationKeyed(
		"StuckEnrollmentAlert",
		(r) => {
			const { e, t } = r.vars({ e: RemediationEnrollment, t: AttemptTotals })
			return r
				.atom(RemediationEnrollment, { enrollmentId: e.enrollmentId, stuckCap: e.stuckCap })
				.atom(AttemptTotals, { enrollmentId: e.enrollmentId, attempts: t.attempts })
				.project({
					enrollmentId: e.enrollmentId,
					stuckCap: e.stuckCap,
					attempts: t.attempts
				})
		},
		(x) => [x.enrollmentId]
	)
	const AlertCapBound = g.tupleConstraint("AlertCapBound", g.hidden, StuckEnrollmentAlert, (x) =>
		g.le(x.attempts, x.stuckCap)
	)

	const EscalatedRequiresStuckCap = g.denialConstraint(
		"EscalatedRequiresStuckCap",
		g.hidden,
		(r) => {
			const { esc, e } = r.vars({ esc: RemediationEscalation, e: RemediationEnrollment })
			return r
				.atom(RemediationEscalation, { enrollmentId: esc.enrollmentId })
				.atom(RemediationEnrollment, { enrollmentId: esc.enrollmentId, stuckCap: e.stuckCap })
				.select(g.eq(e.stuckCap, g.natural.of(0n)))
				.project({ enrollmentId: esc.enrollmentId })
		}
	)

	const ActiveEnrollment = g.derivedRelationKeyed(
		"ActiveEnrollment",
		(r) => {
			const { e } = r.vars({ e: RemediationEnrollment })
			return r
				.atom(RemediationEnrollment, { enrollmentId: e.enrollmentId })
				.select(r.antijoin(RemediationCleared, { enrollmentId: e.enrollmentId }))
				.project({ enrollmentId: e.enrollmentId })
		},
		(x) => [x.enrollmentId]
	)
	const EscalatedMustBeActive = g.inclusion(
		"EscalatedMustBeActive",
		g.hidden,
		g.on(RemediationEscalation, (e) => [e.enrollmentId]),
		g.on(ActiveEnrollment, (a) => [a.enrollmentId])
	)

	const Laws = g.layer(
		root,
		[Base],
		[
			SittingRef,
			ItemGradingState,
			ActiveGrade,
			AttemptTotals,
			StuckEnrollmentAlert,
			ActiveEnrollment
		],
		[ActiveGradeScoreNonNeg, AlertCapBound, EscalatedRequiresStuckCap, EscalatedMustBeActive]
	)

	const openSitting = g.updateProgram(
		"openSitting",
		Laws,
		g.call,
		g
			.transition(Laws)
			.params({ sittings: g.tuplesOf(SittingMetrics), slots: g.tuplesOf(ResponseSlot) })
			.changes((u, p) => [u.insert(SittingMetrics, p.sittings), u.insert(ResponseSlot, p.slots)]),
		[],
		[],
		() => []
	)
	const appendSittingEvent = g.updateProgram(
		"appendSittingEvent",
		Laws,
		g.call,
		g
			.transition(Laws)
			.params({ events: g.tuplesOf(SittingEvent) })
			.changes((u, p) => [u.insert(SittingEvent, p.events)]),
		[],
		[],
		() => []
	)
	const addGrade = g.updateProgram(
		"addGrade",
		Laws,
		g.call,
		g
			.transition(Laws)
			.params({ grades: g.tuplesOf(ItemGrade) })
			.changes((u, p) => [u.insert(ItemGrade, p.grades)]),
		[],
		[],
		() => []
	)
	const updateGrade = g.updateProgram(
		"updateGrade",
		Laws,
		g.call,
		g
			.transition(Laws)
			.params({ grades: g.tuplesOf(ItemGrade) })
			.changes((u, p) => [u.update(ItemGrade, p.grades)]),
		[],
		[],
		() => []
	)
	const deleteGrade = g.updateProgram(
		"deleteGrade",
		Laws,
		g.call,
		g
			.transition(Laws)
			.params({ keys: g.keysOf(ItemGrade) })
			.changes((u, p) => [u.delete(ItemGrade, p.keys)]),
		[],
		[],
		() => []
	)
	const escalateItem = g.updateProgram(
		"escalateItem",
		Laws,
		g.call,
		g
			.transition(Laws)
			.params({ escalations: g.tuplesOf(ItemGradingEscalation) })
			.changes((u, p) => [u.insert(ItemGradingEscalation, p.escalations)]),
		[],
		[],
		() => []
	)
	const openEnrollment = g.updateProgram(
		"openEnrollment",
		Laws,
		g.call,
		g
			.transition(Laws)
			.params({ enrollments: g.tuplesOf(RemediationEnrollment) })
			.changes((u, p) => [u.insert(RemediationEnrollment, p.enrollments)]),
		[],
		[],
		() => []
	)
	const recordAttempt = g.updateProgram(
		"recordAttempt",
		Laws,
		g.call,
		g
			.transition(Laws)
			.params({ attempts: g.tuplesOf(RemediationAttempt) })
			.changes((u, p) => [u.insert(RemediationAttempt, p.attempts)]),
		[],
		[],
		() => []
	)
	const addNote = g.updateProgram(
		"addNote",
		Laws,
		g.call,
		g
			.transition(Laws)
			.params({ notes: g.tuplesOf(RemediationNote) })
			.changes((u, p) => [u.insert(RemediationNote, p.notes)]),
		[],
		[],
		() => []
	)
	const removeNote = g.updateProgram(
		"removeNote",
		Laws,
		g.call,
		g
			.transition(Laws)
			.params({ keys: g.keysOf(RemediationNote) })
			.changes((u, p) => [u.delete(RemediationNote, p.keys)]),
		[],
		[],
		() => []
	)
	const escalateEnrollment = g.updateProgram(
		"escalateEnrollment",
		Laws,
		g.call,
		g
			.transition(Laws)
			.params({ escalations: g.tuplesOf(RemediationEscalation) })
			.changes((u, p) => [u.insert(RemediationEscalation, p.escalations)]),
		[],
		[],
		() => []
	)
	const clearEnrollment = g.updateProgram(
		"clearEnrollment",
		Laws,
		g.call,
		g
			.transition(Laws)
			.params({ cleared: g.tuplesOf(RemediationCleared) })
			.changes((u, p) => [u.insert(RemediationCleared, p.cleared)]),
		[],
		[],
		() => []
	)

	const writer = g.principal(
		"writer",
		Laws,
		[],
		[],
		[
			openSitting,
			appendSittingEvent,
			addGrade,
			updateGrade,
			deleteGrade,
			escalateItem,
			openEnrollment,
			recordAttempt,
			addNote,
			removeNote,
			escalateEnrollment,
			clearEnrollment
		],
		[],
		[],
		[
			g.policy(SittingMetrics, g.allTuples),
			g.policy(SittingEvent, g.allTuples),
			g.policy(ResponseSlot, g.allTuples),
			g.policy(ItemGrade, g.allTuples),
			g.policy(ItemGradingEscalation, g.allTuples),
			g.policy(RemediationEnrollment, g.allTuples),
			g.policy(RemediationAttempt, g.allTuples),
			g.policy(RemediationNote, g.allTuples),
			g.policy(RemediationEscalation, g.allTuples),
			g.policy(RemediationCleared, g.allTuples)
		],
		[],
		[]
	)
	const app = g.loginRole("app", Laws, [writer], 4, 10_000)

	const module = `${root}.schema.ts`
	const described = descOf(repoRoot, [
		{ module, export: "Base", value: Base },
		{ module, export: root, value: Laws },
		{ module, export: "openSitting", value: openSitting },
		{ module, export: "appendSittingEvent", value: appendSittingEvent },
		{ module, export: "addGrade", value: addGrade },
		{ module, export: "updateGrade", value: updateGrade },
		{ module, export: "deleteGrade", value: deleteGrade },
		{ module, export: "escalateItem", value: escalateItem },
		{ module, export: "openEnrollment", value: openEnrollment },
		{ module, export: "recordAttempt", value: recordAttempt },
		{ module, export: "addNote", value: addNote },
		{ module, export: "removeNote", value: removeNote },
		{ module, export: "escalateEnrollment", value: escalateEnrollment },
		{ module, export: "clearEnrollment", value: clearEnrollment },
		{ module, export: "writer", value: writer },
		{ module, export: "app", value: app }
	])
	assert.ok(described.kind === "described", `${root} describes cleanly`)
	const [input] = described.inputs
	const written = encodeInput(defined(input, "one installation"))
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

const statementsPrinter = (r: string): string =>
	Arr.join(
		[
			`import * as m from "./${r}.schema.g.js"`,
			`console.log(JSON.stringify(Object.fromEntries(process.argv.slice(1).map((n) => [n, m[n].calls.writer.statement.text]))))`
		],
		"\n"
	)

const probeColumnsTemplate = Template.database({
	declaredIn: import.meta,
	name: "probe-derived-columns",
	content:
		"ProbeDerivedCols installed with pg_plan_advice on: accumulator-bearing owners with column-disjoint derived keys, tuple constraints, denials, and set-wise inclusions",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const { dir, descs } = yield* projectOf(repoRoot, [[root, schemaInput()]])
			const configPath = `${dir}/grizzle.config.ts`
			const configText = yield* fs.readFileString(configPath)
			yield* fs.writeFileString(
				configPath,
				Str.replace('planAdvice: "off"', 'planAdvice: "on"')(configText)
			)
			for (const argv of [
				["migrate", "new", "grizzle.config.ts", "init"],
				["generate", "grizzle.config.ts"]
			]) {
				const ran = yield* grizzleDescribed(repoRoot, dir, descs, argv, target.member, target.name)
				assert.equal(ran.status, 0, `grizzle ${Arr.join(argv, " ")}: ${Arr.join(ran.lines, "; ")}`)
			}
			const admin = yield* client(target.member, target.name)
			yield* query(
				admin,
				`ALTER DATABASE "${target.name}" SET session_preload_libraries = 'pg_plan_advice'`
			)
			const explainConn = yield* client(target.member, target.name)
			yield* query(
				admin,
				"CREATE TABLE public.probe_program (program text NOT NULL PRIMARY KEY, fn text NOT NULL)"
			)
			const initDir = `${dir}/migrations/${root}/1_init`
			const files = Arr.sort(
				Arr.filter(yield* fs.readDirectory(initDir), (name) => SQL_FILE.test(name)),
				Order.String
			)
			for (const file of files) {
				const sql = yield* fs.readFileString(`${initDir}/${file}`)
				yield* Effect.promise(() => admin.query(installable(sql)))
			}
			const printed = yield* node(
				dir,
				statementsPrinter(root),
				programs,
				target.member,
				target.name,
				asSuperuser
			)
			assert.equal(
				printed.status,
				0,
				`importing ${root}'s generated module: ${Arr.join(printed.lines, "; ")}`
			)
			const statements = printedJson(printed)
			for (const program of programs) {
				const text = memberAt(statements, program).pipe(
					Option.filter((v): v is string => typeof v === "string"),
					Option.getOrElse(() => assert.fail(`${root}'s ${program} has no statement text`))
				)
				const fn = defined(
					WRITE_FUNCTION.exec(text)?.[1],
					`${root}'s ${program} calls a write function: ${text}`
				)
				const prosrcRows = yield* query(
					admin,
					`SELECT prosrc FROM pg_catalog.pg_proc WHERE oid = '${fn}'::pg_catalog.regproc`
				)
				const prosrc = defined(Arr.head(prosrcRows).pipe(Option.getOrUndefined), fn)
				assert.ok(
					!Str.includes("SEQ_SCAN(")(prosrc),
					`${root}.${program} advises no SEQ_SCAN:\n${prosrc}`
				)
				const helpers = Arr.dedupe(
					Arr.map(Arr.fromIterable(Str.matchAll(PROBE_HELPER)(prosrc)), (m) =>
						defined(m[1], "probe helper name")
					)
				)
				for (const helper of helpers) {
					const helperRows = yield* query(
						admin,
						`SELECT p.prosrc, pg_catalog.format_type(p.proargtypes[0], NULL) FROM pg_catalog.pg_proc AS p WHERE p.oid = '${helper}'::pg_catalog.regproc`
					)
					const [helperSrc, argType = ""] = Str.split(
						defined(Arr.head(helperRows).pipe(Option.getOrUndefined), helper),
						"|"
					)
					assert.ok(
						!Str.includes("SEQ_SCAN(")(helperSrc),
						`${root}.${program} probe helper ${helper} advises no SEQ_SCAN:\n${helperSrc}`
					)
					if (SELF_CONTRADICTION.test(helperSrc)) {
						continue
					}
					const advice = defined(
						HELPER_ADVICE.exec(helperSrc)?.[1],
						`${helper} sets pg_plan_advice`
					)
					const rawStmt = defined(
						HELPER_STMT.exec(helperSrc)?.[1],
						`${helper} has probe SELECT:\n${helperSrc}`
					)
					const probeSql = Str.replace(" INTO __keys ", " ")(rawStmt)
					yield* query(explainConn, "BEGIN")
					yield* Effect.promise(() =>
						explainConn.query("SELECT pg_catalog.set_config('pg_plan_advice.advice', $1, true)", [
							advice
						])
					)
					yield* query(explainConn, `PREPARE probe_plan(${argType}) AS ${probeSql}`)
					const planLines = yield* query(
						explainConn,
						"EXPLAIN (COSTS OFF, GENERIC_PLAN, PLAN_ADVICE) EXECUTE probe_plan(NULL)"
					)
					yield* query(explainConn, "DEALLOCATE probe_plan")
					yield* query(explainConn, "ROLLBACK")
					const planText = Arr.join(planLines, "\n")
					assert.ok(
						!Str.includes("Seq Scan")(planText),
						`${root}.${program} ${helper} PG19 plan must contain 0 Seq Scans:\n${planText}`
					)
					assert.ok(
						!Str.includes("matched, failed")(planText) && !Str.includes("not matched")(planText),
						`${root}.${program} ${helper} PG19 plan advice must match 100%:\n${planText}`
					)
				}
				yield* Effect.promise(() =>
					admin.query("INSERT INTO public.probe_program (program, fn) VALUES ($1, $2)", [
						program,
						fn
					])
				)
			}
		}).pipe(Effect.scoped, Effect.orDie)
})

interface SittingRow {
	readonly sittingId: number
	readonly rubricVersion: number
}

interface SittingEventRow {
	readonly sittingId: number
	readonly seqNo: number
	readonly duration: number
}

interface SlotKey {
	readonly sittingId: number
	readonly itemId: number
}

interface GradeRow {
	readonly sittingId: number
	readonly itemId: number
	readonly score: number
}

interface EscalationRow {
	readonly sittingId: number
	readonly itemId: number
	readonly reason: number
}

interface EnrollmentRow {
	readonly enrollmentId: number
	readonly stuckCap: number
}

interface AttemptRow {
	readonly enrollmentId: number
	readonly attemptId: number
}

interface NoteRow {
	readonly enrollmentId: number
	readonly noteId: number
}

interface Store {
	readonly sittings: ReadonlyArray<SittingRow>
	readonly events: ReadonlyArray<SittingEventRow>
	readonly slots: ReadonlyArray<SlotKey>
	readonly grades: ReadonlyArray<GradeRow>
	readonly itemEscalations: ReadonlyArray<EscalationRow>
	readonly enrollments: ReadonlyArray<EnrollmentRow>
	readonly attempts: ReadonlyArray<AttemptRow>
	readonly notes: ReadonlyArray<NoteRow>
	readonly enrollEscalations: ReadonlyArray<number>
	readonly cleared: ReadonlyArray<number>
}

const emptyStore: Store = {
	sittings: [],
	events: [],
	slots: [],
	grades: [],
	itemEscalations: [],
	enrollments: [],
	attempts: [],
	notes: [],
	enrollEscalations: [],
	cleared: []
}

type Op =
	| {
			readonly kind: "openSitting"
			readonly sittings: ReadonlyArray<SittingRow>
			readonly slots: ReadonlyArray<SlotKey>
	  }
	| { readonly kind: "appendSittingEvent"; readonly events: ReadonlyArray<SittingEventRow> }
	| { readonly kind: "addGrade"; readonly grades: ReadonlyArray<GradeRow> }
	| { readonly kind: "updateGrade"; readonly grades: ReadonlyArray<GradeRow> }
	| { readonly kind: "deleteGrade"; readonly keys: ReadonlyArray<SlotKey> }
	| { readonly kind: "escalateItem"; readonly escalations: ReadonlyArray<EscalationRow> }
	| { readonly kind: "openEnrollment"; readonly enrollments: ReadonlyArray<EnrollmentRow> }
	| { readonly kind: "recordAttempt"; readonly attempts: ReadonlyArray<AttemptRow> }
	| { readonly kind: "addNote"; readonly notes: ReadonlyArray<NoteRow> }
	| { readonly kind: "removeNote"; readonly keys: ReadonlyArray<NoteRow> }
	| { readonly kind: "escalateEnrollment"; readonly escalations: ReadonlyArray<number> }
	| { readonly kind: "clearEnrollment"; readonly cleared: ReadonlyArray<number> }

const sameSlot = (a: SlotKey, b: SlotKey): boolean =>
	a.sittingId === b.sittingId && a.itemId === b.itemId

const hasSlot = (xs: ReadonlyArray<SlotKey>, k: SlotKey): boolean =>
	Arr.some(xs, (x) => sameSlot(x, k))

const sameNote = (a: NoteRow, b: NoteRow): boolean =>
	a.enrollmentId === b.enrollmentId && a.noteId === b.noteId

const applied = (store: Store, op: Op): Store => {
	switch (op.kind) {
		case "openSitting":
			return {
				...store,
				sittings: [...store.sittings, ...op.sittings],
				slots: [...store.slots, ...op.slots]
			}
		case "appendSittingEvent":
			return { ...store, events: [...store.events, ...op.events] }
		case "addGrade":
			return { ...store, grades: [...store.grades, ...op.grades] }
		case "updateGrade":
			return {
				...store,
				grades: Arr.map(store.grades, (g0) => {
					const upd = Arr.findFirst(op.grades, (u) => sameSlot(u, g0))
					return Option.isSome(upd) ? upd.value : g0
				})
			}
		case "deleteGrade":
			return {
				...store,
				grades: Arr.filter(store.grades, (g0) => !hasSlot(op.keys, g0))
			}
		case "escalateItem":
			return { ...store, itemEscalations: [...store.itemEscalations, ...op.escalations] }
		case "openEnrollment":
			return { ...store, enrollments: [...store.enrollments, ...op.enrollments] }
		case "recordAttempt":
			return { ...store, attempts: [...store.attempts, ...op.attempts] }
		case "addNote":
			return { ...store, notes: [...store.notes, ...op.notes] }
		case "removeNote":
			return {
				...store,
				notes: Arr.filter(store.notes, (n) => !Arr.some(op.keys, (k) => sameNote(k, n)))
			}
		case "escalateEnrollment":
			return { ...store, enrollEscalations: [...store.enrollEscalations, ...op.escalations] }
		case "clearEnrollment":
			return { ...store, cleared: [...store.cleared, ...op.cleared] }
	}
}

interface Broken {
	readonly law: Law
	readonly rows: ReadonlyArray<string>
}

const slotKeyText = (k: SlotKey): string => `(${k.itemId},${k.sittingId})`
const enrollKeyText = (id: number): string => `(${id})`

const brokenOf = (store: Store): ReadonlyArray<Broken> => {
	const activeGrades = Arr.filter(
		store.grades,
		(gr) =>
			!hasSlot(store.itemEscalations, gr) &&
			Arr.some(store.sittings, (s) => s.sittingId === gr.sittingId)
	)
	const negGrades = Arr.map(
		Arr.filter(activeGrades, (gr) => gr.score < 0),
		slotKeyText
	)
	const overCap: Array<string> = []
	for (const e of store.enrollments) {
		const cnt = Arr.filter(store.attempts, (a) => a.enrollmentId === e.enrollmentId).length
		if (cnt > 0 && cnt > e.stuckCap) {
			overCap.push(enrollKeyText(e.enrollmentId))
		}
	}
	const zeroCapEscalations = Arr.map(
		Arr.filter(store.enrollEscalations, (id) =>
			Arr.some(store.enrollments, (e) => e.enrollmentId === id && e.stuckCap === 0)
		),
		enrollKeyText
	)
	const clearedEscalations = Arr.map(
		Arr.filter(store.enrollEscalations, (id) => Arr.contains(store.cleared, id)),
		enrollKeyText
	)
	const laws: ReadonlyArray<Broken> = [
		{ law: "ActiveGradeScoreNonNeg", rows: negGrades },
		{ law: "AlertCapBound", rows: overCap },
		{ law: "EscalatedRequiresStuckCap", rows: zeroCapEscalations },
		{ law: "EscalatedMustBeActive", rows: clearedEscalations }
	]
	return Arr.filter(
		Arr.map(laws, (b): Broken => ({ law: b.law, rows: Arr.sort(b.rows, Order.String) })),
		(b) => Arr.isReadonlyArrayNonEmpty(b.rows)
	)
}

const after = (store: Store, op: Op): Store => {
	const next = applied(store, op)
	return Arr.isReadonlyArrayNonEmpty(brokenOf(next)) ? store : next
}

type Feature =
	| "sitting event advances sequence and fold"
	| "grade insert admitted"
	| "grade insert refused ActiveGradeScoreNonNeg"
	| "grade update admitted"
	| "grade update refused ActiveGradeScoreNonNeg"
	| "grade delete restores pending state"
	| "item escalation transitions state"
	| "attempt insert within cap"
	| "attempt insert refused AlertCapBound"
	| "note insert advances counted owner"
	| "note delete decrements counted owner"
	| "enrollment escalation admitted"
	| "enrollment escalation refused EscalatedRequiresStuckCap"
	| "enrollment clear refused EscalatedMustBeActive"

const reachedBy = (store: Store, op: Op): ReadonlyArray<Feature> => {
	const broken = brokenOf(applied(store, op))
	const refused = Arr.isReadonlyArrayNonEmpty(broken)
	const hasLaw = (law: Law): boolean => Arr.some(broken, (b) => b.law === law)
	switch (op.kind) {
		case "appendSittingEvent":
			return !refused && Arr.isReadonlyArrayNonEmpty(op.events)
				? ["sitting event advances sequence and fold"]
				: []
		case "addGrade":
			return !refused && Arr.isReadonlyArrayNonEmpty(op.grades)
				? ["grade insert admitted"]
				: hasLaw("ActiveGradeScoreNonNeg")
					? ["grade insert refused ActiveGradeScoreNonNeg"]
					: []
		case "updateGrade":
			return !refused && Arr.isReadonlyArrayNonEmpty(op.grades)
				? ["grade update admitted"]
				: hasLaw("ActiveGradeScoreNonNeg")
					? ["grade update refused ActiveGradeScoreNonNeg"]
					: []
		case "deleteGrade":
			return !refused && Arr.isReadonlyArrayNonEmpty(op.keys)
				? ["grade delete restores pending state"]
				: []
		case "escalateItem":
			return !refused && Arr.isReadonlyArrayNonEmpty(op.escalations)
				? ["item escalation transitions state"]
				: []
		case "recordAttempt":
			return !refused && Arr.isReadonlyArrayNonEmpty(op.attempts)
				? ["attempt insert within cap"]
				: hasLaw("AlertCapBound")
					? ["attempt insert refused AlertCapBound"]
					: []
		case "addNote":
			return !refused && Arr.isReadonlyArrayNonEmpty(op.notes)
				? ["note insert advances counted owner"]
				: []
		case "removeNote":
			return !refused && Arr.isReadonlyArrayNonEmpty(op.keys)
				? ["note delete decrements counted owner"]
				: []
		case "escalateEnrollment":
			return !refused && Arr.isReadonlyArrayNonEmpty(op.escalations)
				? ["enrollment escalation admitted"]
				: hasLaw("EscalatedRequiresStuckCap")
					? ["enrollment escalation refused EscalatedRequiresStuckCap"]
					: []
		case "clearEnrollment":
			return hasLaw("EscalatedMustBeActive")
				? ["enrollment clear refused EscalatedMustBeActive"]
				: []
		case "openSitting":
		case "openEnrollment":
			return []
	}
}

const sittingIds = [1, 2] as const
const itemIds = [10, 20] as const
const enrollIds = [100, 200] as const

const opOf =
	(store: Store): Gen<Op> =>
	(s) => {
		const freeSittings = Arr.filter(
			sittingIds,
			(id) => !Arr.some(store.sittings, (x) => x.sittingId === id)
		)
		const freeGradeSlots = Arr.filter(store.slots, (sl) => !hasSlot(store.grades, sl))
		const freeEscSlots = Arr.filter(store.slots, (sl) => !hasSlot(store.itemEscalations, sl))
		const freeEnrolls = Arr.filter(
			enrollIds,
			(id) => !Arr.some(store.enrollments, (e) => e.enrollmentId === id)
		)
		const freeEnrollEsc = Arr.filter(
			Arr.map(store.enrollments, (e) => e.enrollmentId),
			(id) => !Arr.contains(store.enrollEscalations, id)
		)
		const freeClear = Arr.filter(
			Arr.map(store.enrollments, (e) => e.enrollmentId),
			(id) => !Arr.contains(store.cleared, id)
		)

		const armOf = <A>(
			w: Weight,
			xs: ReadonlyArray<A>,
			build: (ne: Arr.NonEmptyReadonlyArray<A>) => Gen<Op>
		): ReadonlyArray<Weighted<Op>> => (Arr.isReadonlyArrayNonEmpty(xs) ? [[w, build(xs)]] : [])

		const choices: ReadonlyArray<Weighted<Op>> = [
			...armOf(4, freeSittings, (ne) => (d) => {
				const sid = d.draw(element(ne))
				return {
					kind: "openSitting",
					sittings: [{ sittingId: sid, rubricVersion: d.draw(int(1, 3)) }],
					slots: Arr.map(itemIds, (itemId) => ({ sittingId: sid, itemId }))
				}
			}),
			...armOf(5, store.sittings, (ne) => (d) => {
				const sit = d.draw(element(ne))
				const seqNo = Arr.filter(store.events, (e) => e.sittingId === sit.sittingId).length
				return {
					kind: "appendSittingEvent",
					events: [{ sittingId: sit.sittingId, seqNo, duration: d.draw(int(1, 15)) }]
				}
			}),
			...armOf(4, freeGradeSlots, (ne) => (d) => {
				const sl = d.draw(element(ne))
				return {
					kind: "addGrade",
					grades: [{ sittingId: sl.sittingId, itemId: sl.itemId, score: d.draw(int(-2, 5)) }]
				}
			}),
			...armOf(4, store.grades, (ne) => (d) => {
				const gr = d.draw(element(ne))
				return {
					kind: "updateGrade",
					grades: [{ sittingId: gr.sittingId, itemId: gr.itemId, score: d.draw(int(-2, 5)) }]
				}
			}),
			...armOf(3, store.grades, (ne) => (d) => {
				const gr = d.draw(element(ne))
				return {
					kind: "deleteGrade",
					keys: [{ sittingId: gr.sittingId, itemId: gr.itemId }]
				}
			}),
			...armOf(3, freeEscSlots, (ne) => (d) => {
				const sl = d.draw(element(ne))
				return {
					kind: "escalateItem",
					escalations: [{ sittingId: sl.sittingId, itemId: sl.itemId, reason: d.draw(int(1, 4)) }]
				}
			}),
			...armOf(4, freeEnrolls, (ne) => (d) => {
				const eid = d.draw(element(ne))
				return {
					kind: "openEnrollment",
					enrollments: [{ enrollmentId: eid, stuckCap: d.draw(int(0, 2)) }]
				}
			}),
			...armOf(5, store.enrollments, (ne) => (d) => {
				const enr = d.draw(element(ne))
				const nextId =
					Arr.filter(store.attempts, (a) => a.enrollmentId === enr.enrollmentId).length + 1
				return {
					kind: "recordAttempt",
					attempts: [{ enrollmentId: enr.enrollmentId, attemptId: nextId }]
				}
			}),
			...armOf(4, store.enrollments, (ne) => (d) => {
				const enr = d.draw(element(ne))
				const used = Arr.filter(store.notes, (n) => n.enrollmentId === enr.enrollmentId)
				const maxId = Arr.reduce(used, 0, (acc, n) => (n.noteId > acc ? n.noteId : acc))
				return {
					kind: "addNote",
					notes: [{ enrollmentId: enr.enrollmentId, noteId: maxId + 1 }]
				}
			}),
			...armOf(4, store.notes, (ne) => (d) => {
				const note = d.draw(element(ne))
				return { kind: "removeNote", keys: [note] }
			}),
			...armOf(3, freeEnrollEsc, (ne) => (d) => ({
				kind: "escalateEnrollment",
				escalations: [d.draw(element(ne))]
			})),
			...armOf(3, freeClear, (ne) => (d) => ({
				kind: "clearEnrollment",
				cleared: [d.draw(element(ne))]
			}))
		]
		return Arr.isReadonlyArrayNonEmpty(choices)
			? s.draw(weighted(choices))
			: { kind: "appendSittingEvent", events: [] }
	}

const opsGen: Gen<ReadonlyArray<Op>> = (s) => {
	const length = s.draw(int(4, 10))
	const ops: Array<Op> = []
	let store = emptyStore
	for (let i = 0; i < length; i += 1) {
		const op = s.draw(opOf(store))
		ops.push(op)
		store = after(store, op)
	}
	return ops
}

const aimedOps = aimed<ReadonlyArray<Op>, Feature>(opsGen, {
	"sitting event advances sequence and fold": (s) => {
		const sid = s.draw(element(sittingIds))
		return [
			{
				kind: "openSitting",
				sittings: [{ sittingId: sid, rubricVersion: 1 }],
				slots: [{ sittingId: sid, itemId: 10 }]
			},
			{ kind: "appendSittingEvent", events: [{ sittingId: sid, seqNo: 0, duration: 7 }] }
		]
	},
	"grade insert admitted": (s) => {
		const sid = s.draw(element(sittingIds))
		return [
			{
				kind: "openSitting",
				sittings: [{ sittingId: sid, rubricVersion: 1 }],
				slots: [{ sittingId: sid, itemId: 10 }]
			},
			{ kind: "addGrade", grades: [{ sittingId: sid, itemId: 10, score: 4 }] }
		]
	},
	"grade insert refused ActiveGradeScoreNonNeg": (s) => {
		const sid = s.draw(element(sittingIds))
		return [
			{
				kind: "openSitting",
				sittings: [{ sittingId: sid, rubricVersion: 1 }],
				slots: [{ sittingId: sid, itemId: 10 }]
			},
			{ kind: "addGrade", grades: [{ sittingId: sid, itemId: 10, score: -1 }] }
		]
	},
	"grade update admitted": (s) => {
		const sid = s.draw(element(sittingIds))
		return [
			{
				kind: "openSitting",
				sittings: [{ sittingId: sid, rubricVersion: 1 }],
				slots: [{ sittingId: sid, itemId: 10 }]
			},
			{ kind: "addGrade", grades: [{ sittingId: sid, itemId: 10, score: 2 }] },
			{ kind: "updateGrade", grades: [{ sittingId: sid, itemId: 10, score: 5 }] }
		]
	},
	"grade update refused ActiveGradeScoreNonNeg": (s) => {
		const sid = s.draw(element(sittingIds))
		return [
			{
				kind: "openSitting",
				sittings: [{ sittingId: sid, rubricVersion: 1 }],
				slots: [{ sittingId: sid, itemId: 10 }]
			},
			{ kind: "addGrade", grades: [{ sittingId: sid, itemId: 10, score: 2 }] },
			{ kind: "updateGrade", grades: [{ sittingId: sid, itemId: 10, score: -2 }] }
		]
	},
	"grade delete restores pending state": (s) => {
		const sid = s.draw(element(sittingIds))
		return [
			{
				kind: "openSitting",
				sittings: [{ sittingId: sid, rubricVersion: 1 }],
				slots: [{ sittingId: sid, itemId: 10 }]
			},
			{ kind: "addGrade", grades: [{ sittingId: sid, itemId: 10, score: 3 }] },
			{ kind: "deleteGrade", keys: [{ sittingId: sid, itemId: 10 }] }
		]
	},
	"item escalation transitions state": (s) => {
		const sid = s.draw(element(sittingIds))
		return [
			{
				kind: "openSitting",
				sittings: [{ sittingId: sid, rubricVersion: 1 }],
				slots: [{ sittingId: sid, itemId: 10 }]
			},
			{ kind: "escalateItem", escalations: [{ sittingId: sid, itemId: 10, reason: 2 }] }
		]
	},
	"attempt insert within cap": (s) => {
		const eid = s.draw(element(enrollIds))
		return [
			{ kind: "openEnrollment", enrollments: [{ enrollmentId: eid, stuckCap: 2 }] },
			{ kind: "recordAttempt", attempts: [{ enrollmentId: eid, attemptId: 1 }] }
		]
	},
	"attempt insert refused AlertCapBound": (s) => {
		const eid = s.draw(element(enrollIds))
		return [
			{ kind: "openEnrollment", enrollments: [{ enrollmentId: eid, stuckCap: 1 }] },
			{ kind: "recordAttempt", attempts: [{ enrollmentId: eid, attemptId: 1 }] },
			{ kind: "recordAttempt", attempts: [{ enrollmentId: eid, attemptId: 2 }] }
		]
	},
	"note insert advances counted owner": (s) => {
		const eid = s.draw(element(enrollIds))
		return [
			{ kind: "openEnrollment", enrollments: [{ enrollmentId: eid, stuckCap: 1 }] },
			{ kind: "addNote", notes: [{ enrollmentId: eid, noteId: 1 }] }
		]
	},
	"note delete decrements counted owner": (s) => {
		const eid = s.draw(element(enrollIds))
		return [
			{ kind: "openEnrollment", enrollments: [{ enrollmentId: eid, stuckCap: 1 }] },
			{ kind: "addNote", notes: [{ enrollmentId: eid, noteId: 1 }] },
			{ kind: "removeNote", keys: [{ enrollmentId: eid, noteId: 1 }] }
		]
	},
	"enrollment escalation admitted": (s) => {
		const eid = s.draw(element(enrollIds))
		return [
			{ kind: "openEnrollment", enrollments: [{ enrollmentId: eid, stuckCap: 1 }] },
			{ kind: "escalateEnrollment", escalations: [eid] }
		]
	},
	"enrollment escalation refused EscalatedRequiresStuckCap": (s) => {
		const eid = s.draw(element(enrollIds))
		return [
			{ kind: "openEnrollment", enrollments: [{ enrollmentId: eid, stuckCap: 0 }] },
			{ kind: "escalateEnrollment", escalations: [eid] }
		]
	},
	"enrollment clear refused EscalatedMustBeActive": (s) => {
		const eid = s.draw(element(enrollIds))
		return [
			{ kind: "openEnrollment", enrollments: [{ enrollmentId: eid, stuckCap: 1 }] },
			{ kind: "escalateEnrollment", escalations: [eid] },
			{ kind: "clearEnrollment", cleared: [eid] }
		]
	}
})

interface Param {
	readonly program: string
	readonly fn: string
	readonly arrayType: string
	readonly elemType: string
	readonly attributes: ReadonlyArray<string>
	readonly ord: number
}

const paramsOf = (pg: Pg.Client) =>
	Effect.map(
		query(
			pg,
			`SELECT l.program, l.fn, pg_catalog.format_type(t.oid, NULL), pg_catalog.format_type(e.oid, NULL), (SELECT string_agg(a.attname, ',' ORDER BY a.attnum) FROM pg_catalog.pg_attribute AS a WHERE a.attrelid = e.typrelid AND a.attnum > 0 AND NOT a.attisdropped), u.ord FROM public.probe_program AS l JOIN pg_catalog.pg_proc AS p ON p.oid = l.fn::pg_catalog.regproc, LATERAL pg_catalog.unnest(p.proargtypes::oid[]) WITH ORDINALITY AS u(arg_oid, ord) JOIN pg_catalog.pg_type AS t ON t.oid = u.arg_oid JOIN pg_catalog.pg_type AS e ON e.oid = t.typelem ORDER BY l.program, u.ord`
		),
		(found) =>
			Arr.map(found, (row): Param => {
				const [program, fn = "", arrayType = "", elemType = "", attrs = "", ordText = "0"] =
					Str.split(row, "|")
				return {
					program,
					fn,
					arrayType,
					elemType,
					attributes: Str.split(attrs, ","),
					ord: Number(ordText)
				}
			})
	)

const int8 = (n: number): string => `${n}::int8`
const int4 = (n: number): string => `${n}::int4`

const rowsOf = (op: Op, paramIndex: number): ReadonlyArray<Readonly<Record<string, string>>> => {
	switch (op.kind) {
		case "openSitting":
			return paramIndex === 0
				? Arr.map(op.sittings, (s) => ({
						sittingId: int8(s.sittingId),
						rubricVersion: int4(s.rubricVersion)
					}))
				: Arr.map(op.slots, (sl) => ({
						sittingId: int8(sl.sittingId),
						itemId: int8(sl.itemId)
					}))
		case "appendSittingEvent":
			return Arr.map(op.events, (e) => ({
				sittingId: int8(e.sittingId),
				seqNo: int8(e.seqNo),
				duration: int4(e.duration)
			}))
		case "addGrade":
		case "updateGrade":
			return Arr.map(op.grades, (gr) => ({
				sittingId: int8(gr.sittingId),
				itemId: int8(gr.itemId),
				score: int4(gr.score)
			}))
		case "deleteGrade":
			return Arr.map(op.keys, (k) => ({
				sittingId: int8(k.sittingId),
				itemId: int8(k.itemId)
			}))
		case "escalateItem":
			return Arr.map(op.escalations, (e) => ({
				sittingId: int8(e.sittingId),
				itemId: int8(e.itemId),
				reason: int4(e.reason)
			}))
		case "openEnrollment":
			return Arr.map(op.enrollments, (e) => ({
				enrollmentId: int8(e.enrollmentId),
				stuckCap: int8(e.stuckCap)
			}))
		case "recordAttempt":
			return Arr.map(op.attempts, (a) => ({
				enrollmentId: int8(a.enrollmentId),
				attemptId: int8(a.attemptId)
			}))
		case "addNote":
		case "removeNote":
			return Arr.map(op.kind === "addNote" ? op.notes : op.keys, (n) => ({
				enrollmentId: int8(n.enrollmentId),
				noteId: int8(n.noteId)
			}))
		case "escalateEnrollment":
			return Arr.map(op.escalations, (id) => ({ enrollmentId: int8(id) }))
		case "clearEnrollment":
			return Arr.map(op.cleared, (id) => ({ enrollmentId: int8(id) }))
	}
}

const callOf = (params: ReadonlyArray<Param>, op: Op): string => {
	const mine = Arr.filter(params, (p) => p.program === op.kind)
	const fn = defined(Arr.head(mine).pipe(Option.getOrUndefined), `${root}'s ${op.kind}`).fn
	return `SELECT ${fn}(${Arr.join(
		Arr.map(mine, (p, idx) => rowArraySql(p, rowsOf(op, idx))),
		", "
	)})`
}

type Verdict =
	| { readonly kind: "admitted" }
	| {
			readonly kind: "refused"
			readonly sqlstate: string
			readonly constraint: string
			readonly rows: ReadonlyArray<string>
	  }

const verdictOf = (pg: Pg.Client, role: string, call: string) =>
	Effect.gen(function* () {
		yield* begin(pg, role)
		yield* query(pg, "SET LOCAL pg_plan_advice.feedback_warnings = on")
		const refusal = yield* Effect.promise(() =>
			pg.query(call).then(
				() =>
					Option.none<{
						readonly sqlstate: string
						readonly constraint: string
						readonly detail: string
					}>(),
				(e: unknown) =>
					e instanceof Pg.DatabaseError
						? Option.some({
								sqlstate: String(e.code),
								constraint: e.constraint ?? "",
								detail: e.detail ?? ""
							})
						: Option.some({ sqlstate: "no server error", constraint: "", detail: String(e) })
			)
		)
		if (Option.isNone(refusal)) {
			yield* query(pg, "COMMIT")
			const admitted: Verdict = { kind: "admitted" }
			return admitted
		}
		yield* query(pg, "ROLLBACK")
		const { sqlstate, constraint, detail } = refusal.value
		const reported =
			sqlstate === "23514" || sqlstate === "23505"
				? yield* Effect.promise(() =>
						pg.query({
							text: "SELECT u FROM pg_catalog.unnest($1::text[]) AS u",
							values: [detail],
							rowMode: "array"
						})
					)
				: { rows: [[detail]] }
		const refused: Verdict = {
			kind: "refused",
			sqlstate,
			constraint,
			rows: Arr.sort(
				Arr.map(reported.rows, (row: ReadonlyArray<unknown>) =>
					Arr.join(Arr.map(row, String), "|")
				),
				Order.String
			)
		}
		return refused
	})

const assertMatchesModel = (
	verdict: Verdict,
	broken: ReadonlyArray<Broken>,
	context: string
): void => {
	if (!Arr.isReadonlyArrayNonEmpty(broken)) {
		assert.deepEqual(verdict, { kind: "admitted" }, `${context}: expected admitted`)
		return
	}
	assert.equal(verdict.kind, "refused", `${context}: expected refused`)
	if (verdict.kind !== "refused") {
		return
	}
	assert.equal(verdict.sqlstate, "23514", `${context}: expected SQLSTATE 23514`)
	const law = defined(
		Arr.findFirst(broken, (b) => constraintOf(b.law) === verdict.constraint).pipe(
			Option.getOrUndefined
		),
		`${context}: a law the write breaks (${Arr.join(
			Arr.map(broken, (b) => constraintOf(b.law)),
			", "
		)}), not ${verdict.constraint}`
	)
	assert.ok(
		Arr.isReadonlyArrayNonEmpty(verdict.rows),
		`${context}: refused ${verdict.constraint} reports at least one violating row`
	)
	for (const row of verdict.rows) {
		assert.ok(
			Arr.contains(law.rows, row),
			`${context}: reported violating row ${row} is among ${verdict.constraint}'s true violations (${Arr.join(law.rows, ", ")})`
		)
	}
}

const sittingMetricsExpected = (store: Store): ReadonlyArray<string> =>
	Arr.map(store.sittings, (s) => {
		const evs = Arr.filter(store.events, (e) => e.sittingId === s.sittingId)
		const totalDur = Arr.reduce(evs, 0, (acc, e) => acc + e.duration)
		return `${s.sittingId}|${s.rubricVersion}|${evs.length}|${totalDur}`
	})

const enrollmentExpected = (store: Store): ReadonlyArray<string> =>
	Arr.map(store.enrollments, (e) => {
		const attempts = Arr.filter(store.attempts, (a) => a.enrollmentId === e.enrollmentId).length
		const notes = Arr.filter(store.notes, (n) => n.enrollmentId === e.enrollmentId).length
		return `${e.enrollmentId}|${e.stuckCap}|${attempts}|${notes}`
	})

const baseTablesExpected = (
	store: Store
): ReadonlyArray<readonly [string, string, ReadonlyArray<string>]> => [
	[
		"SittingMetrics",
		'"sittingId", "rubricVersion", "eventCount", "totalDuration"',
		sittingMetricsExpected(store)
	],
	[
		"SittingEvent",
		'"sittingId", "seqNo", "duration"',
		Arr.map(store.events, (e) => `${e.sittingId}|${e.seqNo}|${e.duration}`)
	],
	[
		"ResponseSlot",
		'"sittingId", "itemId"',
		Arr.map(store.slots, (sl) => `${sl.sittingId}|${sl.itemId}`)
	],
	[
		"ItemGrade",
		'"sittingId", "itemId", "score"',
		Arr.map(store.grades, (gr) => `${gr.sittingId}|${gr.itemId}|${gr.score}`)
	],
	[
		"ItemGradingEscalation",
		'"sittingId", "itemId", "reason"',
		Arr.map(store.itemEscalations, (e) => `${e.sittingId}|${e.itemId}|${e.reason}`)
	],
	[
		"RemediationEnrollment",
		'"enrollmentId", "stuckCap", "attemptCount", "noteCount"',
		enrollmentExpected(store)
	],
	[
		"RemediationAttempt",
		'"enrollmentId", "attemptId"',
		Arr.map(store.attempts, (a) => `${a.enrollmentId}|${a.attemptId}`)
	],
	[
		"RemediationNote",
		'"enrollmentId", "noteId"',
		Arr.map(store.notes, (n) => `${n.enrollmentId}|${n.noteId}`)
	],
	["RemediationEscalation", '"enrollmentId"', Arr.map(store.enrollEscalations, String)],
	["RemediationCleared", '"enrollmentId"', Arr.map(store.cleared, String)]
]

/**
 * Generated sequences of inserts, updates, and deletes across accumulator-bearing owners (`SittingMetrics`,
 * `RemediationEnrollment`) and column-disjoint derived constraints (`ItemGradingState__pkey`,
 * `ActiveGradeScoreNonNeg`, `AlertCapBound`, `EscalatedRequiresStuckCap`, `EscalatedMustBeActive`) agree with
 * the relational model on every step, preserve exact accumulators and derived view rows, and trigger zero
 * unenforced `pg_plan_advice` warnings.
 */
export const columnDisjointDerivedProbesHoldUnderInsertsUpdatesAndDeletes = property.explore(
	aimedOps,
	{
		needs: { db: Database.fresh(probeColumnsTemplate) },
		check:
			({ db }, c: Case<Feature>) =>
			(ops: ReadonlyArray<Op>) =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const pg = yield* client(clone.member, clone.name)
						const warnings: Array<string> = []
						pg.on("notice", (notice) => {
							warnings.push(
								`${notice.message ?? ""}: ${notice.detail ?? ""} in ${notice.where ?? ""}`
							)
						})
						const params = yield* paramsOf(pg)
						const role = yield* readRole(pg, root)
						let store = emptyStore
						for (const [index, op] of ops.entries()) {
							for (const feature of reachedBy(store, op)) {
								c.note(feature)
							}
							const broken = brokenOf(applied(store, op))
							const verdict = yield* verdictOf(pg, role, callOf(params, op))
							assertMatchesModel(verdict, broken, `call ${index} (${op.kind})`)
							store = after(store, op)
						}
						assert.deepEqual(
							Arr.filter(warnings, (warning) => !SELF_PAIR_WARNING.test(warning)),
							[],
							"PostgreSQL enforces every advice of every probe the calls ran"
						)
						for (const [table, columns, tuples] of baseTablesExpected(store)) {
							assertThat(
								yield* query(pg, `SELECT ${columns} FROM "${baseRoot}"."${table}"`),
								multisetOf(tuples),
								`${baseRoot}.${table} matches the relational model`
							)
						}
						assert.deepEqual(
							yield* query(
								pg,
								`SELECT s."sittingId" FROM "${baseRoot}"."SittingMetrics" s LEFT JOIN "${baseRoot}"."SittingEvent" e ON e."sittingId" = s."sittingId" GROUP BY s."sittingId", s."eventCount", s."totalDuration" HAVING s."eventCount" <> COUNT(e."seqNo") OR s."totalDuration" <> COALESCE(SUM(e."duration"), 0)`
							),
							[],
							"SittingMetrics stored accumulators match fresh SQL COUNT/SUM recount"
						)
						assert.deepEqual(
							yield* query(
								pg,
								`SELECT r."enrollmentId" FROM "${baseRoot}"."RemediationEnrollment" r WHERE r."attemptCount" <> (SELECT COUNT(*) FROM "${baseRoot}"."RemediationAttempt" a WHERE a."enrollmentId" = r."enrollmentId") OR r."noteCount" <> (SELECT COUNT(*) FROM "${baseRoot}"."RemediationNote" n WHERE n."enrollmentId" = r."enrollmentId")`
							),
							[],
							"RemediationEnrollment stored accumulators match fresh SQL COUNT recounts"
						)
					})
				),
		oracle: {
			kind: "second-implementation",
			name: "relational model of SittingMetrics / ItemGradingState / ActiveGrade / RemediationEnrollment / StuckEnrollmentAlert / EscalatedRequiresStuckCap / EscalatedMustBeActive plus fresh SQL recounts and pg_plan_advice feedback"
		},
		kept: [],
		kills: []
	}
)
