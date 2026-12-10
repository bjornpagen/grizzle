/** What attached-union.test.ts reads: its schema, its box and the optimized statements of a case's read. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { Logic } from "#compiler/public/compute.ts"
import { int2, int4, int8 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import type { OperandSelect, SetOperand, SetOperation, SqlStatement } from "#compiler/sql/ast.ts"
import { ctesOfWith } from "#compiler/sql/ast.ts"
import { succeeded } from "#test/support/assert.ts"
import { compileTemplate, testCompile } from "#test/support/compile.ts"
import { sentExprs, sentQueries, sentSources } from "#test/support/sent.ts"

/** A test's assignments, each by its number, and each assignment's sitting events, as metis's assignment views hold them. */
const Assignment = relation("Assignment", { number: int8, test: int4 }, ["number"])
const Event = relation("Event", { number: int8, step: int4, kind: int2 }, ["number", "step"])
const Assignments = schema("AttachedUnion", [Assignment, Event], [])

/**
 * Each assignment's status, a union of three rules: 1 where it has no event, 3 for an event of kind 4, 2 for one of
 * kind 5, as metis's `activeAfter` attaches a status to each assignment.
 */
const status = query(Assignments)
	.rule((r) => {
		const { number } = v(Assignment, "assignment")
		return r
			.match(Assignment, { number })
			.where(r.not(Event, { number }))
			.find({ number, status: 1 })
	})
	.rule((r) => {
		const { number, step } = v(Event, "event")
		return r.match(Event, { number, step, kind: 4 }).find({ number, status: 3 })
	})
	.rule((r) => {
		const { number, step } = v(Event, "event")
		return r.match(Event, { number, step, kind: 5 }).find({ number, status: 2 })
	})

/** The asked test's assignments. */
const ofTest = query(Assignments).rule((r) => {
	const { number, test } = v(Assignment, "assignment")
	return r
		.match(Assignment, { number, test })
		.where(Logic.eq(test, param("test", int4)))
		.find({ number })
})

/**
 * How the status is attached to each assignment: by its number, the status read through a rule that matches the union
 * at the number; by the number twice, two attachments each reading it there, so the statement computes the union once
 * for both, at the key set the attachments' correlations deliver through their rules' regions (share/keys.ts
 * MatchRegion); or not at all, the assignments alone.
 */
export type Attached = "by the number" | "by the number, twice" | "no attachment"

interface Box {
	readonly attached: Attached
}

export const boxGen: Gen<Box> = element<Box>([
	{ attached: "by the number" },
	{ attached: "by the number, twice" },
	{ attached: "no attachment" }
])

/** The status at an assignment's number: a rule that matches the union there. */
const statusAt = (assignment: Parameters<Parameters<typeof ofTest.attach>[1]>[0]) =>
	query(Assignments).rule((r) => {
		const { status: s } = v(status, "status")
		return r.match(status, { number: assignment.number, status: s }).find({ status: s })
	})

const readOf = (box: Box) => {
	switch (box.attached) {
		case "no attachment":
			return ofTest
		case "by the number":
			return ofTest.attach("status", statusAt, "array")
		case "by the number, twice":
			return ofTest.attach("status", statusAt, "array").attach("again", statusAt, "array")
	}
}

/** The optimized statement of the case's read as sent, bound (sql/ast.ts EmittedSql `bound`), and its text. */
export const optimizedOf = (box: Box): { readonly bound: SqlStatement; readonly text: string } => {
	const sql = succeeded(
		compileTemplate(readOf(box), undefined, testCompile),
		"the case's read compiles"
	).runs.optimized.statement.sql
	return { bound: sql.bound, text: sql.text }
}

/** Every UNION of `query`, at any depth: a set operation of distinct rows over its arms. */
const unionsIn = (query: OperandSelect): ReadonlyArray<SetOperation> =>
	Arr.flatMap(sentQueries(query), (q) =>
		q.body.kind === "setOp" && q.body.op === "UNION" ? [q.body] : []
	)

/** How many MATERIALIZED CTEs of `statement` hold the status union whole: derived for the statement over every row. */
export const wholeUnionCtes = (statement: SqlStatement): number =>
	Arr.filter(
		Arr.flatMap(sentQueries(statement), (q) => ctesOfWith(q.with)),
		(cte) =>
			cte.materialized === "MATERIALIZED" &&
			cte.query.kind === "select" &&
			unionsIn(cte.query).length > 0
	).length

/** Every column `arm` compares by an equality, at any depth, each as `<relation>.<column>`. */
const comparedColumns = (arm: SetOperand): ReadonlySet<string> =>
	new Set(
		Arr.flatMap(sentExprs(arm), (e) =>
			e.kind === "binary" && e.op === "="
				? Arr.flatMap([e.left, e.right], (side) =>
						side.kind === "column" && side.table !== undefined
							? [`${side.table}.${side.column}`]
							: []
					)
				: []
		)
	)

/**
 * Whether the status union is read at each parent's number inside the attachment's LATERAL: a UNION of three arms
 * within a LATERAL derived table, which each compare one column with another, a column every arm compares. Each arm's
 * own relations are its own, every alias a statement's binding mints its own (sql/naming.ts AdviceScope), so a
 * column all three compare is one none of them reads: the parent key's number, the arms read at it alone.
 */
export const unionPerParentKey = (statement: SqlStatement): boolean =>
	Arr.some(sentSources(statement), (source) => {
		if (source.kind !== "derived" || source.lateral === false) {
			return false
		}
		return Arr.some(unionsIn(source.query), (union) => {
			const [first, ...rest] = Arr.map(union.arms, comparedColumns)
			return (
				union.arms.length === 3 &&
				Arr.some([...first], (column) => Arr.every(rest, (others) => others.has(column)))
			)
		})
	})
