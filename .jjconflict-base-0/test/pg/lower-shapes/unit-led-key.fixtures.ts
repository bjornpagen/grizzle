/** What unit-led-key.test.ts reads: the schema, its template, the space, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { type PlanNode, planNodes } from "#bench/harness/explain.ts"
import type { BenchSession } from "#bench/harness/session.ts"
import { closedId, int8 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { closed, derived, relation, schema, unit } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import {
	caseTransaction,
	fullWorldRole,
	type PgClassState,
	pgClassStates,
	servedRead,
	servedRun,
	standIn,
	type StateLoad,
	unadvisedRun
} from "#test/support/advice.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import type { Generated, Installed } from "#test/support/install-migrate.ts"
import { fullWorldTemplate } from "#test/support/installed.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import type { RolledBack } from "#test/support/substrate/substrate.ts"

/** A feedback row's type: a lesson's or a question's (Timeback's FeedbackType). */
const FeedbackType = closed.ordered("FeedbackType", ["LESSON", "QUESTION"])

const Ref = str.bytes(64)

/** The question each feedback row names, keyed under the question (Timeback's FeedbackQuestion). */
const FeedbackQuestion = relation(
	"FeedbackQuestion",
	{ identifier: Ref, ordinal: int8, questionId: Ref, type: closedId(FeedbackType) },
	["questionId", "identifier", "ordinal"]
)

/** Each withdrawn feedback row that names a question. */
const Withdrawn = relation("Withdrawn", { identifier: Ref, ordinal: int8, questionId: Ref }, [
	"questionId",
	"identifier",
	"ordinal"
])

const Stored = schema(
	"UnitLedKey",
	[FeedbackType, FeedbackQuestion, Withdrawn],
	[unit("FeedbackSubject", { questionId: Ref }, "bulk")]
)

/**
 * A question's live QUESTION feedback, keyed (identifier, ordinal) by what its definition proves, read inside the
 * question's unit, so stored there, its table keyed under the question (Timeback's LiveQuestionFeedback).
 */
const LiveQuestionFeedback = derived(
	"LiveQuestionFeedback",
	query(Stored).rule((r) => {
		const { identifier, ordinal, questionId } = v(FeedbackQuestion, "live")
		return r
			.match(FeedbackQuestion, { identifier, ordinal, questionId, type: "QUESTION" })
			.where(r.not(Withdrawn, { identifier, ordinal, questionId }))
			.find({ identifier, ordinal, questionId })
	})
)

const Level = schema.extend([Stored], "UnitLedKeyLevel", [LiveQuestionFeedback], [])

const feedbackId = param("feedbackId", Ref)
const ordinal = param("ordinal", int8)

/**
 * The question a feedback row names and how many live QUESTION feedback name it, or none live (Timeback's
 * feedbackQuestionOf): the question one row at the call's feedback, and its live feedback read at that question.
 */
const questionOf = query(Level)
	.rule((r) => {
		const { questionId: question } = v(FeedbackQuestion, "itsQuestion")
		const { identifier, ordinal: other } = v(LiveQuestionFeedback, "itsLive")
		return r
			.match(FeedbackQuestion, { identifier: feedbackId, ordinal, questionId: question })
			.match(LiveQuestionFeedback, { identifier, ordinal: other, questionId: question })
			.find({ live: r.count(), questionId: question })
	})
	.rule((r) => {
		const { questionId: question } = v(FeedbackQuestion, "itsQuestionNoneLive")
		return r
			.match(FeedbackQuestion, { identifier: feedbackId, ordinal, questionId: question })
			.where(r.not(LiveQuestionFeedback, { questionId: question }))
			.find({ live: 0n, questionId: question })
	})

/** The schema installed through its first migration as `grizzle generate` drafts and serves it, reading `questionOf`. */
export const unitLedKeyTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "unit led key",
	fixture: Level,
	programs: { questionOf },
	contexts: [],
	label: "unit_led_key",
	ambient: ordinarySession
})

/** A case: the pg_class state, how many questions the store holds, and how many live feedback name each. */
interface Feedbacks {
	readonly state: PgClassState
	readonly questions: number
	readonly perQuestion: number
}

export const feedbacksGen: Gen<Feedbacks> = (s) => {
	const state = s.draw(element<PgClassState>(pgClassStates))
	return { state, questions: s.draw(int(200, 600)), perQuestion: s.draw(int(1, 4)) }
}

export type UnitLedKeyFeature = `with every table ${PgClassState}`

/**
 * Question q's feedback rows f<q>-<k>, ordinal 1, each of type QUESTION, none withdrawn, stored with its live row, a
 * question its unit (the stored derivation's rows written beside its source's, as a write maintains them).
 */
const loaded = (session: BenchSession, installed: Installed, c: Feedbacks): StateLoad => {
	const names = namesOf(installed)
	const source = names.table(FeedbackQuestion)
	const live = names.table(LiveQuestionFeedback)
	const rows = (from: number, to: number) =>
		`FROM generate_series(${from}, ${to}) AS g(q), generate_series(1, ${c.perQuestion}) AS k(k)`
	return {
		tables: [source, live],
		units: c.questions,
		load: (from, to) =>
			session
				.values(
					`INSERT INTO ${source} (identifier, ordinal, question_id, type) SELECT 'f' || q || '-' || k, 1, 'q' || q, 1 ${rows(from, to)}`,
					[]
				)
				.pipe(
					Effect.andThen(
						session.values(
							`INSERT INTO ${live} (identifier, ordinal, question_id) SELECT 'f' || q || '-' || k, 1, 'q' || q ${rows(from, to)}`,
							[]
						)
					),
					Effect.asVoid
				)
	}
}

/** The rows a plan's nodes touched over their loops: those each returned and those its filters removed. */
const touched = (plan: PlanNode): number =>
	Iterator.from(planNodes(plan)).reduce(
		(sum, n) =>
			sum +
			(n.actualRows +
				n.rowsRemovedByFilter +
				n.rowsRemovedByJoinFilter +
				n.rowsRemovedByIndexRecheck) *
				n.actualLoops,
		0
	)

/**
 * One case in its one transaction, which the case's end rolls back: the feedback stored, every table stood in the
 * case's pg_class state, then `questionOf` read at question 7's first feedback row as a served Db of the full world runs
 * it, under its carried advice and with none in force. It answers question 7 and its live count; and the advised plan,
 * and the unadvised one where pg_class counts each table at scale (`large`), touch at most a few rows per node beyond
 * the question's own feedback, however many questions the store holds: the live feedback read at the question by a
 * prefix of its table's key, which leads with its unit, never the whole stored derivation tested per row against the
 * call's question.
 */
export const runQuestionOf = (
	clone: RolledBack<Generated>,
	c: Feedbacks,
	k: Case<UnitLedKeyFeature>
) =>
	Effect.gen(function* () {
		const { connection } = clone
		const installed = clone.value.installed
		const session = caseTransaction(connection)
		yield* standIn(session, loaded(session, installed, c), c.state)
		const what = "the question feedback f7-1 names and its live count"
		const read = yield* servedRead(installed, fullWorldRole(installed, Level, []), questionOf, what)
		const params = { feedbackId: "f7-1", ordinal: 1n }
		const rows = yield* connection.queryValues(read.statement.sql, read.params(params))
		assertThat(
			Arr.map(rows, (row) => Arr.join(Arr.map(row, String), " ")),
			multisetOf([`q7 ${c.perQuestion}`]),
			`${Formatter.format(c)}: ${what}`
		)
		const advised = yield* servedRun(session, read, params)
		const unadvised = yield* unadvisedRun(session, read, params)
		const bounded = c.state === "large" ? [advised, unadvised] : [advised]
		for (const plan of bounded) {
			const nodes = Arr.fromIterable(planNodes(plan)).length
			const bound = nodes * (c.perQuestion + 2)
			const work = touched(plan)
			assert.ok(
				work <= bound,
				`${Formatter.format(c)}: ${what} touched ${work} rows over its ${nodes} plan nodes, at most ${bound}, the question's ${c.perQuestion} feedback and 2 for each node\n${read.statement.sql}`
			)
		}
		k.note(`with every table ${c.state}`)
	})
