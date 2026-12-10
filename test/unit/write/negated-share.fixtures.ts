/** What negated-share.test.ts reads: its schema, its box and the statements of a case's write. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { Logic } from "#compiler/public/compute.ts"
import { int4, int8 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { derived, relation, schema } from "#compiler/public/schema.ts"
import type { Cte, CteBody, SqlStatement } from "#compiler/sql/ast.ts"
import { ctesOfWith } from "#compiler/sql/ast.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import { writeOver, testArtifacts, testCompile } from "#test/support/compile.ts"
import { checking } from "#test/support/policy.ts"
import { sentJoins, sentQueries, storedReads } from "#test/support/sent.ts"
import { descOf } from "#test/support/unit/write/changeset/fixtures.ts"

/**
 * qti-pie's ledger's applications, as its evaluator's write reads them: each demand of an operator's application of an
 * attempt, the attempts processed, and the three records an evaluation writes of an application, each keyed by it.
 */
const application = { child: int8, at: int8, op: int4 } as const
const Demand = relation("Demand", application, ["child", "at", "op"])
const Processed = relation("Processed", { child: int8, at: int8 }, ["child", "at"])
/** A record's heading: the application and the record's one value (a score, a feedback, a reason). */
const record = { ...application, value: int4 } as const
const Evaluation = relation("Evaluation", record, ["child", "at", "op"])
const Feedback = relation("Feedback", record, ["child", "at", "op"])
const Decline = relation("Decline", record, ["child", "at", "op"])

const Stored = schema("NegatedShare", [Demand, Processed, Evaluation, Feedback, Decline], [])

/** The pending applications (qti-pie's PendingApplication): demanded, the attempt not processed, no evaluation. */
const Pending = derived(
	"Pending",
	query(Stored).rule((r) => {
		const { child, at, op } = v(Demand, "demand")
		return r
			.match(Demand, { child, at, op })
			.where(r.not(Processed, { child, at }), r.not(Evaluation, { child, at, op }))
			.find({ child, at, op })
	})
)

const Applications = schema.extend([Stored], "NegatedShareLevel", [Pending], [])

/**
 * How a member's call rows meet the pending applications: by variables they share, or, as qti-pie's do, the instant by
 * an equality of the row's to the application's (`Logic.eq(at, named)`), every other column shared.
 */
export type Meeting = "by shared variables" | "by an equality of the instant"

/** How many members read the pending applications: the evaluation's and the feedback's, or the decline's too. */
type Readers = 2 | 3

interface Box {
	readonly meeting: Meeting
	readonly readers: Readers
}

export const boxGen: Gen<Box> = element<Box>(
	Arr.flatMap(["by shared variables", "by an equality of the instant"] as const, (meeting) =>
		Arr.map([2, 3] as const, (readers) => ({ meeting, readers }))
	)
)

/** The call's rows of `name`, each an application and its record's value, those whose application is pending. */
const pendingRows = (box: Box, name: string) =>
	box.meeting === "by shared variables"
		? query(Applications).rule((r) => {
				const { child, at, op, value } = v(r.relation(name, record), "row")
				return r
					.match(r.relation(name, record), { child, at, op, value })
					.match(Pending, { child, at, op })
					.find({ child, at, op, value })
			})
		: query(Applications).rule((r) => {
				const { child, at: named, op, value } = v(r.relation(name, record), "row")
				const { at } = v(Pending, "pending")
				return r
					.match(r.relation(name, record), { child, at: named, op, value })
					.match(Pending, { child, at, op })
					.where(Logic.eq(at, named))
					.find({ child, at, op, value })
			})

const reality = writeOver(succeeded(testArtifacts(Applications, testCompile)))

/** A statement the case's write sends: the statement as bound, and its text, its parts assembled. */
interface Sent {
	readonly bound: SqlStatement
	readonly text: string
}

/** Each statement the case's write sends: its members' inserts, each over its call rows whose application is pending. */
export const statementsOf = (box: Box): ReadonlyArray<Sent> => {
	const two = ChangeSet.empty(Applications)
		.insert(Evaluation, pendingRows(box, "replies"))
		.insert(Feedback, pendingRows(box, "feedbacks"))
	const write = box.readers === 2 ? two : two.insert(Decline, pendingRows(box, "declines"))
	return Arr.map(
		succeeded(
			compileWrite(checking(Applications), descOf(write), reality),
			"the case's write compiles"
		).artifact.statements,
		(s) => ({ bound: s.bound, text: s.spec.sql })
	)
}

/** How many times `node` reads the demands. */
export const demandReads = (node: SqlStatement | CteBody): number => storedReads(node, "demand")

/** Whether `query` holds a key set: a MATERIALIZED CTE of its own, at any depth, of a DISTINCT core. */
const holdsKeySet = (query: CteBody): boolean =>
	Arr.some(
		Arr.flatMap(sentQueries(query), (q) => ctesOfWith(q.with)),
		(cte) =>
			cte.materialized === "MATERIALIZED" &&
			cte.query.kind === "select" &&
			cte.query.body.kind === "core" &&
			cte.query.body.distinct !== false
	)

/**
 * Whether `query` reads the demands LATERAL, per row of what precedes it in a join chain: a cross join's LATERAL
 * source whose first FROM item reads them, or a probe of them.
 */
const readsDemandsLaterally = (query: CteBody): boolean =>
	Arr.some(sentJoins(query), (chain) =>
		Arr.some(chain.steps, (step) => {
			if (step.kind !== "cross") {
				return false
			}
			const lateral = step.source
			if (lateral.kind === "probe") {
				return lateral.table.name === "demand"
			}
			if (
				lateral.kind !== "derived" ||
				lateral.lateral === false ||
				lateral.query.body.kind !== "core"
			) {
				return false
			}
			const [first] = lateral.query.body.from
			const read = first?.kind === "joins" ? first.first : first
			return read?.kind === "read" && read.table.name === "demand"
		})
	)

/** The WITH a statement opens with: its CTEs, the parts of a write's single statement among them. */
const ctesOf = (statement: SqlStatement): ReadonlyArray<Cte> =>
	statement.kind === "select" ||
	statement.kind === "insert" ||
	statement.kind === "update" ||
	statement.kind === "delete" ||
	statement.kind === "merge"
		? ctesOfWith(statement.with)
		: []

/**
 * The parts of `statements` that read the demands: each CTE of a statement's WITH that reads them, its name, and
 * whether it reads them LATERAL per key of a key set of its own.
 */
export const demandParts = (
	statements: ReadonlyArray<Sent>
): ReadonlyArray<{ readonly name: string; readonly keptByKeys: boolean }> =>
	Arr.flatMap(statements, (s) =>
		Arr.flatMap(ctesOf(s.bound), (cte) =>
			demandReads(cte.query) > 0
				? [
						{
							name: cte.name,
							keptByKeys: holdsKeySet(cte.query) && readsDemandsLaterally(cte.query)
						}
					]
				: []
		)
	)
