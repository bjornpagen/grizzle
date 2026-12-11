/** What the properties of unit-precheck.test.ts read: the schema of a claims-scoped coach deleting sessions as units. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { drawn, natural } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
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
/** A text of every pattern, wider than a Name. */
const Label = str.regex("^.*$", "su")

const CoachOf = relation("CoachOf", { coach: Name, child: Name }, ["coach", "child"])
const Enrolled = relation("Enrolled", { class: Name, child: Name }, ["class", "child"])
/** Each class's package, a Label: a session's package read from it may fall outside a Name. */
const Package = relation("Package", { class: Name, pkg: Label }, ["class"])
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

const Session = context.claims("Session", { sub: Name })

/**
 * A coach's sessions, each a unit of the Learner its child names, its items nested under it, and the classes and their
 * packages it reads sessions to close by: no read of them is a Learner's member, so a delete of what one gives is
 * prechecked against the coach's claims.
 */
const base = schema(
	"UnitPrecheck",
	[CoachOf, Enrolled, Package, TestSession, ItemSession],
	[
		unit("Learner", { child: Name }, "keyed"),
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
	writes: { TestSession: "write", ItemSession: "write" },
	contexts: [Session],
	scope: { Learner: coached }
})

/**
 * What a delete's source reads beside a class's enrolments: `a class`, the class alone; `a class's coach`, the
 * coaches of its children equal to a parameter, which the write's DAG restates with the parameter read where the
 * coach's column was; or `a class's package`, the class's package, a Label the delete compares a session's Name with.
 */
export type ClosingSource = "a class" | "a class's coach" | "a class's package"

export const sourceGen: Gen<ClosingSource> = element<ClosingSource>([
	"a class",
	"a class's coach",
	"a class's package"
])

/** A stage's sessions of a package closed for each child of a class. */
const ofClass = query(base).rule((r) => {
	const { child } = v(Enrolled, "e")
	return r
		.match(Enrolled, { class: param("class", Name), child })
		.find({ child, stage: param("stage", natural), pkg: param("pkg", Name) })
})

/** A stage's sessions closed for each child of a class whose coach is a parameter, the session's package its coach. */
const ofClassCoach = query(base).rule((r) => {
	const { child } = v(Enrolled, "e")
	const { coach: by } = v(CoachOf, "c")
	return r
		.match(Enrolled, { class: param("class", Name), child })
		.match(CoachOf, { coach: by, child })
		.where(Logic.eq(by, param("pkg", Name)))
		.find({ child, stage: param("stage", natural), pkg: by })
})

/** A stage's sessions closed for each child of a class whose package is the class's own, a Label. */
const ofClassPackage = query(base).rule((r) => {
	const { child } = v(Enrolled, "e")
	const { pkg } = v(Package, "p")
	const of = param("class", Name)
	return r
		.match(Enrolled, { class: of, child })
		.match(Package, { class: of, pkg })
		.find({ child, stage: param("stage", natural), pkg })
})

/** Each source's query (ClosingSource). */
const sources = {
	"a class": ofClass,
	"a class's coach": ofClassCoach,
	"a class's package": ofClassPackage
} as const

/** A stage's sessions closed for each child of a class, read as `source` says. */
export const closing = (source: ClosingSource) =>
	ChangeSet.empty(base).delete(TestSession, sources[source])
