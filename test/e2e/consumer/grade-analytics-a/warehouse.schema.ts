/**
 * analytics's Warehouse level as GRADE's synthetic analytics installation states it: a learner's answer to one
 * occurrence of a question, keyed as analytics-copy keys it (generation, learner, sitting, question, occurrence;
 * metis 3e6661a83d packages/analytics-copy/src/rows.ts), with the QTI revision the question was issued at (the
 * independent issue-time binding adoption.md requires: a latest-revision join would change old results), the time the learner answered (a historical timestamp
 * the writer supplies, kept exactly) and the time the database recorded it (a database-stamped instant, the
 * transaction's own time).
 */

import * as g from "@bjornpagen/grizzle-schema"

export const Warehouse = g.schema("Warehouse")

export const Name = Warehouse.refinement("Name", g.str.bytes(128))

export const Answer = Warehouse.relation(
	"Answer",
	{
		generation: g.int8,
		learner: Name,
		sitting: Name,
		question: Name,
		occurrence: g.int8,
		revision: g.int8,
		answeredAt: g.timestamp,
		recordedAt: g.transactionTime
	},
	["generation", "learner", "sitting", "question", "occurrence"]
)

/** Every answer of one learner. */
export const answersOf = Warehouse.query("answersOf", (q) => {
	const a = q.atom(Answer)
	q.select(g.eq(a.learner, q.param("learner", Name)))
	return {
		generation: a.generation,
		sitting: a.sitting,
		question: a.question,
		occurrence: a.occurrence,
		revision: a.revision,
		answeredAt: a.answeredAt,
		recordedAt: a.recordedAt
	}
})

/** Records answers; an answer whose key is taken is refused by Answer's key. */
export const record = Warehouse.updateProgram(
	"record",
	"call",
	(u) => [u.insert(Answer).fromInput("answers")],
	[]
)

export const Copier = Warehouse.principal("copier", [], [answersOf], [record], [], [])
export const copierReadsAnswer = Warehouse.readPolicy(
	Copier,
	Answer,
	[
		"generation",
		"learner",
		"sitting",
		"question",
		"occurrence",
		"revision",
		"answeredAt",
		"recordedAt"
	],
	g.allTuples
)
export const copierAddsAnswer = Warehouse.insertPolicy(Copier, Answer, g.allTuples)
export const AnalyticsApp = Warehouse.loginRole("analytics_app", [Copier], 8, 1_000)
