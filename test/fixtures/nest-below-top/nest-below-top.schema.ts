/**
 * Nested children whose parent rows sit under a union, a grouping, or a fence (test/pg/cli/nest-below-top.test.ts):
 * - `student` (exact shape of Metis's `studentAssignments`): a single-row param parent with a nested child joining
 *   `Assignment` with `AssignmentStatus` (a multi-arm union derived relation), ordered `desc(number)`.
 * - `cohortStudents`: multiple parent rows from `Student` in a cohort, with:
 *   - `assignments`: joining `Assignment` with `AssignmentStatus` (multi-arm union) keyed by `parent.student`, ordered
 *     `desc(number)`;
 *   - `tags`: a multi-rule overlapping (`UNION` distinct) child reading `cohort` from parent, where two students in the
 *     same cohort share identical tags AND one tag matches both rules — proving per-parent deduplication preserves
 *     shared tags across distinct parents while deduplicating within one parent;
 *   - `firstEvent`: an unkeyed `min(step)` child over `SittingEvent` keyed by `parent.student` (one row for students
 *     with events, none for students with none).
 */

import * as g from "@bjornpagen/grizzle/schema"

export const Status = g.unorderedEnumeration("Status", ["ASSIGNED", "IN_PROGRESS", "COMPLETED"])

export const Student = g.relation(
	"Student",
	{ cohort: g.str.bytes(32), student: g.str.bytes(32) },
	(s) => [s.cohort, s.student]
)

export const Assignment = g.relation(
	"Assignment",
	{ child: g.str.bytes(32), number: g.int8, title: g.str.bytes(64) },
	(a) => [a.child, a.number]
)

export const SittingEvent = g.relation(
	"SittingEvent",
	{ child: g.str.bytes(32), number: g.int8, step: g.int8, kind: g.str.bytes(16) },
	(e) => [e.child, e.number, e.step]
)

export const TagA = g.relation("TagA", { cohort: g.str.bytes(32), tag: g.str.bytes(32) }, (t) => [
	t.cohort,
	t.tag
])

export const TagB = g.relation("TagB", { cohort: g.str.bytes(32), tag: g.str.bytes(32) }, (t) => [
	t.cohort,
	t.tag
])

export const NestBelowTop = g.schema(
	"NestBelowTop",
	[Student, Assignment, SittingEvent, TagA, TagB],
	[]
)

export const AssignmentStatusRules = g
	.query("AssignmentStatusRules", NestBelowTop)
	.rule((r) => {
		const { a } = r.vars({ a: Assignment })
		return r
			.atom(Assignment, { child: a.child, number: a.number })
			.select(r.antijoin(SittingEvent, { child: a.child, number: a.number }))
			.project({ child: a.child, number: a.number, status: Status.value.ASSIGNED })
	})
	.rule((r) => {
		const { e } = r.vars({ e: SittingEvent })
		return r
			.atom(SittingEvent, { child: e.child, number: e.number, kind: "start" })
			.select(r.antijoin(SittingEvent, { child: e.child, number: e.number, kind: "submit" }))
			.project({ child: e.child, number: e.number, status: Status.value.IN_PROGRESS })
	})
	.rule((r) => {
		const { e } = r.vars({ e: SittingEvent })
		return r
			.atom(SittingEvent, { child: e.child, number: e.number, kind: "submit" })
			.project({ child: e.child, number: e.number, status: Status.value.COMPLETED })
	})

export const AssignmentStatus = g.derivedRelation("AssignmentStatus", (r) => {
	const src = AssignmentStatusRules.bind({})
	const { row } = r.vars({ row: src })
	return r
		.atom(src, { child: row.child, number: row.number, status: row.status })
		.project({ child: row.child, number: row.number, status: row.status })
})

export const Views = g.layer("Views", [NestBelowTop], [AssignmentStatus], [])

/** Single-row param parent with nested multi-arm union child ordered desc(number) (Metis `studentAssignments` shape). */
export const student = g
	.query("student", Views)
	.params({ student: g.str.bytes(32) })
	.rule((r, p) => r.project({ student: p.student }))
	.nest(
		{
			assignments: (q) =>
				q
					.rule((r, p) => {
						const { a } = r.vars({ a: Assignment })
						const { s } = r.vars({ s: AssignmentStatus })
						return r
							.atom(Assignment, { child: p.student, number: a.number, title: a.title })
							.atom(AssignmentStatus, { child: p.student, number: a.number, status: s.status })
							.project({ number: a.number, title: a.title, status: s.status })
					})
					.orderBy((h) => [g.desc(h.number)])
		},
		g.many
	)

/** Multi-parent query nesting a split-semijoin union child (ordered desc), a keyed grouped child, and an unkeyed min child. */
export const cohortStudents = g
	.query("cohortStudents", Views)
	.params({ cohort: g.str.bytes(32) })
	.rule((r, p) => {
		const { s } = r.vars({ s: Student })
		return r
			.atom(Student, { cohort: p.cohort, student: s.student })
			.project({ cohort: p.cohort, student: s.student })
	})
	.nest(
		{
			flagged: (q, parent) =>
				q
					.rule((r) => {
						const { a } = r.vars({ a: Assignment })
						return r
							.atom(Assignment, { child: parent.student, number: a.number, title: a.title })
							.select(
								g.or(
									r.semijoin(SittingEvent, {
										child: parent.student,
										number: a.number,
										kind: "start"
									}),
									r.semijoin(SittingEvent, {
										child: parent.student,
										number: a.number,
										kind: "submit"
									})
								)
							)
							.project({ number: a.number, title: a.title })
					})
					.orderBy((h) => [g.desc(h.number)]),
			eventKinds: (q, parent) =>
				q
					.rule((r) => {
						const { e } = r.vars({ e: SittingEvent })
						return r
							.atom(SittingEvent, {
								child: parent.student,
								number: e.number,
								step: e.step,
								kind: e.kind
							})
							.project({ kind: e.kind, events: r.count() })
					})
					.orderBy((h) => [g.asc(h.kind)]),
			tags: (q) =>
				q
					.rule((r, p) => {
						const { t } = r.vars({ t: TagA })
						return r.atom(TagA, { cohort: p.cohort, tag: t.tag }).project({ tag: t.tag })
					})
					.rule((r, p) => {
						const { t } = r.vars({ t: TagB })
						return r.atom(TagB, { cohort: p.cohort, tag: t.tag }).project({ tag: t.tag })
					})
					.orderBy((h) => [g.asc(h.tag)]),
			firstEvent: (q, parent) =>
				q.rule((r) => {
					const { e } = r.vars({ e: SittingEvent })
					return r
						.atom(SittingEvent, { child: parent.student, number: e.number, step: e.step })
						.project({ earliest: r.min(e.step) })
				})
		},
		g.many
	)
	.orderBy((h) => [g.asc(h.student)])

export const reader = g.principal(
	"reader",
	Views,
	[],
	[student, cohortStudents],
	[],
	[],
	[],
	[
		g.policy(Student, g.allTuples),
		g.policy(Assignment, g.allTuples),
		g.policy(SittingEvent, g.allTuples),
		g.policy(TagA, g.allTuples),
		g.policy(TagB, g.allTuples)
	],
	[],
	[]
)

export const readers = g.loginRole("readers", Views, [reader], 8, 10_000)
