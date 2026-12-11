/** What the property of borrow-leads.test.ts reads: its schema, its box and a case's ChangeSet. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { int4 } from "#compiler/public/fields.ts"
import { param } from "#compiler/public/query.ts"
import { relation, schema, unit } from "#compiler/public/schema.ts"
import { type QueryValue, queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { changeSetOver as ChangeSet, type ChangeSetValue } from "#compiler/write/changeset/value.ts"

/** A box's items, the marks a call adds to them and the log it keeps of them, each under the box's unit. */
const Item = relation("Item", { box: int4, id: int4 }, ["box", "id"])
const Mark = relation("Mark", { box: int4, id: int4 }, ["box", "id"])
const Log = relation("Log", { box: int4, id: int4 }, ["box", "id"])

export const Boxed = schema("BorrowLeads", [Item, Mark, Log], [unit("Box", { box: int4 }, "keyed")])

/** What the call marks: the ids its caller draws, a member slot's facts, or `target`, a query of the box's rows. */
type Marked = "the drawn ids" | "the target"

/** Where the call logs `target`: nowhere, beside its marks, or in a second stratum sequenced after them. */
type Logged = "nowhere" | "in the first stratum" | "in a second stratum"

export interface LeadCase {
	readonly marked: Marked
	readonly logged: Logged
}

export const leadGen: Gen<LeadCase> = (source) => ({
	marked: source.draw(element(["the drawn ids", "the target"] as const)),
	logged: source.draw(element(["nowhere", "in the first stratum", "in a second stratum"] as const))
})

/** The drawn ids a call of the case gives its member slot, in the box 1. */
const drawnMarks: ReadonlyArray<{ readonly box: number; readonly id: number }> = Arr.map(
	[1, 2],
	(id) => ({ box: 1, id })
)

/** The query `target` is bound to: the items of the call's box no mark holds, which only Box holds against another
 * call's mark under READ COMMITTED. */
const targetOf = (): QueryValue =>
	queryOver(Boxed).rule((r: RuleValue) => {
		const box = param("box", int4)
		const { id } = varsOver(Item, "item")
		return r.match(Item, { box, id }).where(r.not(Mark, { box, id })).find({ box, id })
	})

/** The facts of the relation parameter `target`, of Item's heading. */
const fromTarget = (): QueryValue =>
	queryOver(Boxed).rule((r: RuleValue) => {
		const target = r.relation("target", { box: int4, id: int4 })
		const { box, id } = varsOver(target, "target")
		return r.match(target, { box, id }).find({ box, id })
	})

/** The case's ChangeSet: its marks, its log of `target` beside them or after them, `target` bound on the whole where
 * a member reads it. */
export const changeOf = (c: LeadCase): ChangeSetValue => {
	const marks = ChangeSet.empty(Boxed).insert(
		Mark,
		c.marked === "the target" ? fromTarget() : drawnMarks
	)
	const logged =
		c.logged === "nowhere"
			? marks
			: c.logged === "in the first stratum"
				? marks.insert(Log, fromTarget())
				: ChangeSet.sequence(marks, ChangeSet.empty(Boxed).insert(Log, fromTarget()))
	return c.marked === "the drawn ids" && c.logged === "nowhere"
		? logged
		: logged.bind({ target: targetOf() })
}
