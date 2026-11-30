/** What the properties of unit-precheck.test.ts read: the schema of a claims-scoped coach deleting sessions as units. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { drawn, natural } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	context,
	counted,
	fin,
	mutable,
	on,
	relation,
	role,
	schema,
	unit,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"

const Name = str.regex("^[a-z]{1,8}$")

const CoachOf = relation("CoachOf", { coach: Name, child: Name }, ["coach", "child"])
const Enrolled = relation("Enrolled", { class: Name, child: Name }, ["class", "child"])
const TestSession = relation(
	"TestSession",
	{ child: Name, stage: natural, pkg: Name, items: drawn(natural) },
	["child", "stage"]
)
const ItemSession = relation("ItemSession", { child: Name, stage: natural, item: Name }, [
	"child",
	"stage",
	"item"
])

const Session = context("Session", { sub: Name })

/**
 * A coach's sessions, each a unit of the Learner its child names, its items nested under it, and two classes it reads
 * sessions to close by: no read of either is a Learner's member, so a delete of what one gives is prechecked against
 * the coach's claims.
 */
const base = schema(
	"UnitPrecheck",
	[CoachOf, Enrolled, TestSession, ItemSession],
	[
		unit("Learner", { child: Name }),
		mutable(TestSession),
		mutable(ItemSession),
		counted(on(ItemSession, "child", "stage"), fin(TestSession, "items"))
	]
)

/** The children the session's coach is granted. */
const coached = query(base).rule((r) => {
	const { sub } = v(Session, "s")
	const { child } = v(CoachOf, "grant")
	return r.match(Session, { sub }).match(CoachOf, { coach: sub, child }).find({ child })
})

/** A coach, who writes sessions and their items of the children it is granted. */
export const coach = role(base, "coach", wholeEntriesOf(base), {
	write: ["TestSession", "ItemSession"],
	contexts: [Session],
	scope: [coached]
})

/**
 * What a delete's source reads beside a class's enrolments: `a class`, the class alone; or `a class's coach`, the
 * coaches of its children equal to a parameter, which the write's DAG restates with the parameter read where the
 * coach's column was.
 */
export type ClosingSource = "a class" | "a class's coach"

export const sourceGen: Gen<ClosingSource> = element<ClosingSource>(["a class", "a class's coach"])

/** A stage's sessions of a package closed for each child of a class. */
const ofClass = query(base).rule((r) => {
	const { child } = v(Enrolled, "e")
	return r
		.match(Enrolled, { class: r.param("class", Name), child })
		.find({ child, stage: r.param("stage", natural), pkg: r.param("pkg", Name) })
})

/** A stage's sessions closed for each child of a class whose coach is a parameter, the session's package its coach. */
const ofClassCoach = query(base).rule((r) => {
	const { child } = v(Enrolled, "e")
	const { coach: by } = v(CoachOf, "c")
	return r
		.match(Enrolled, { class: r.param("class", Name), child })
		.match(CoachOf, { coach: by, child })
		.where(r.eq(by, r.param("pkg", Name)))
		.find({ child, stage: r.param("stage", natural), pkg: by })
})

/** A stage's sessions closed for each child of a class, read as `source` says. */
export const closing = (source: ClosingSource) =>
	source === "a class"
		? ChangeSet.empty(base).delete(TestSession, ofClass)
		: ChangeSet.empty(base).delete(TestSession, ofClassCoach)
