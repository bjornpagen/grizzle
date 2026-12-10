/** What the property of claimed-sources.test.ts reads: a coach scoped to its learners, inserting tallies of sessions. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { natural } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	context,
	derived,
	mutable,
	relation,
	role,
	schema,
	unit,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"

const Name = str.regex("^[a-z]{1,8}$")

const CoachOf = relation("CoachOf", { coach: Name, child: Name }, ["coach", "child"])
const TestSession = relation("TestSession", { child: Name, stage: natural, pkg: Name }, [
	"child",
	"stage"
])
/** A learner's count of sessions at a stage: a member of the Learner unit the coach writes. */
const Tally = relation("Tally", { child: Name, stage: natural, n: natural }, ["child", "stage"])

const Session = context.claims("Session", { sub: Name })

const base = schema(
	"ClaimedSources",
	[CoachOf, TestSession, Tally],
	[unit("Learner", { child: Name }), mutable(TestSession), mutable(Tally)]
)

/** Every session as it is stored: a copy of TestSession, which the installation keeps live, read through its
 * definition. */
export const OpenSession = derived(
	"OpenSession",
	query(base).rule((r) => {
		const { child, stage, pkg } = v(TestSession, "t")
		return r.match(TestSession, { child, stage, pkg }).find({ child, stage, pkg })
	})
)

const top = schema.extend([base], "ClaimedSourcesTop", [OpenSession], [])

/** The children the session's coach is granted. */
const coached = query(top).rule((r) => {
	const { sub } = v(Session, "s")
	const { child } = v(CoachOf, "grant")
	return r.match(Session, { sub }).match(CoachOf, { coach: sub, child }).find({ child })
})

/** A coach, who writes the tallies of the children it is granted. */
export const coach = role(top, "coach", wholeEntriesOf(top), {
	writes: { Tally: "write" },
	contexts: [Session],
	scope: { Learner: coached }
})

/**
 * What a tally's source reads: `a member`, each session of a package, its child a member's; `a group over a member`,
 * each child's count of sessions at each stage, a group keyed by the child; `a live derived relation`, each session of
 * a package read from OpenSession, a copy of TestSession read through its definition.
 */
export type TallySource = "a member" | "a group over a member" | "a live derived relation"

export const tallySourceGen: Gen<TallySource> = element<TallySource>([
	"a member",
	"a group over a member",
	"a live derived relation"
])

/** Each session of a package, tallied once. */
const ofMember = query(top).rule((r) => {
	const { child, stage } = v(TestSession, "t")
	return r
		.match(TestSession, { child, stage, pkg: r.param("pkg", Name) })
		.find({ child, stage, n: 1n })
})

/** Each child's count of sessions at each stage. */
const ofGroup = query(top).rule((r) => {
	const { child, stage, pkg } = v(TestSession, "t")
	return r.match(TestSession, { child, stage, pkg }).find({ child, stage, n: r.count() })
})

/** Each session of a package, read from OpenSession, tallied once. */
const ofDerived = query(top).rule((r) => {
	const { child, stage } = v(OpenSession, "o")
	return r
		.match(OpenSession, { child, stage, pkg: r.param("pkg", Name) })
		.find({ child, stage, n: 1n })
})

/** Each source's query (TallySource). */
const sources = {
	"a member": ofMember,
	"a group over a member": ofGroup,
	"a live derived relation": ofDerived
} as const

/** The tallies `source` reads, inserted. */
export const tallying = (source: TallySource) => ChangeSet.empty(top).insert(Tally, sources[source])
