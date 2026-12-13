/**
 * What correlated-shares.test.ts reads: its schema, its cases, each case's ChangeSets, members and model.
 *
 * metis's analytics text writer reduced: each member deletes a learner's stored name fact where the call lists the
 * learner and the learner is (or is not) a student, every member's test the same sub-query of the students at the
 * member's own learner, which the statement may compute once for every member.
 */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import { element, type Gen, subset } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { int4, int8 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { mutable, relation, schema, unit } from "#compiler/public/schema.ts"
import { changeSetOver as ChangeSet, type ChangeSetValue } from "#compiler/write/changeset/value.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { fullWorldTemplate } from "#test/support/installed.ts"

/** The learners a case names, stored or listed: few, so lists and stored facts meet. */
const learners = [1, 2, 3, 4, 5] as const

type Learner = (typeof learners)[number]

/** The most members a call holds: metis's eight-member writer, which shares its tests through a carrier. */
const mostMembers = 8

/** A learner that is a student, the relation every member's test reads at its own learner. */
export const Student = relation("Student", { learner: int8 }, ["learner"])

/** Member `i`'s relation: a learner's one fact, as LearnerGivenName and LearnerFamilyName hold a name. */
const memberRelation = (i: number) =>
	relation(`Fact${String(i)}`, { learner: int8, value: int4 }, ["learner"])

export const Facts = Arr.map(indices(mostMembers), memberRelation)

export const declaredSchema = (name: string) =>
	schema(
		name,
		[Student, ...Facts],
		[...Arr.map(Facts, (f) => mutable(f)), unit("Learner", { learner: int8 }, "keyed")]
	)

/** The relation parameter every member reads: the learners the call names (metis's `learners`). */
const told = { learner: int8 } as const

/** What a member's test asks of its learner: that it is no student, the privacy law's, or that it is one. */
export type Test = "not a student" | "a student"

/** A member: the relation it deletes from and its test. */
export interface Member {
	readonly at: number
	readonly test: Test
}

/** A case: its members, the students, each member relation's stored learners and the learners the call names. */
export interface SharedCase {
	readonly members: ReadonlyArray<Member>
	readonly students: ReadonlyArray<Learner>
	readonly stored: ReadonlyArray<ReadonlyArray<Learner>>
	readonly listed: ReadonlyArray<Learner>
}

/** A set of learners. */
const learnersGen: Gen<ReadonlyArray<Learner>> = subset(learners, { min: 0, max: learners.length })

export const sharedGen: Gen<SharedCase> = (s) => {
	const count = s.draw(element([1, 2, 3, mostMembers] as const))
	return {
		members: Arr.map(indices(count), (at) => ({
			at,
			test: s.draw(element(["not a student", "a student"] as const))
		})),
		students: s.draw(learnersGen),
		stored: Arr.map(indices(count), () => s.draw(learnersGen)),
		listed: s.draw(learnersGen)
	}
}

export const situations = [
	"one member",
	"two members",
	"three members",
	"eight members",
	"not a student",
	"a student",
	"tests mixed",
	"a member deletes",
	"a member deletes nothing"
] as const

export type Situation = (typeof situations)[number]

/** The situations a case reaches before it runs: its member count and its tests. */
export const caseSituations = (c: SharedCase): ReadonlyArray<Situation> => {
	const tests = Arr.dedupe(Arr.map(c.members, (m) => m.test))
	const count = (["one member", "two members", "three members"] as const)[c.members.length - 1]
	return [
		count ?? "eight members",
		...tests,
		...(tests.length > 1 ? (["tests mixed"] as const) : [])
	]
}

/**
 * Member `m`'s query: member relation `m.at`'s facts of the learners the call names whose learner passes `m.test`,
 * the student test correlated to the fact's own learner (metis's `r.not(LearnerStudentOrg, { learner })`).
 */
const memberQuery = (value: ReturnType<typeof declaredSchema>, m: Member) => {
	const fact = Arr.getUnsafe(Facts, m.at)
	return query(value).rule((r) => {
		const list = r.relation("learners", told)
		const { learner, value: stored } = v(fact, "stored")
		const listed = r.match(list, { learner }).match(fact, { learner, value: stored })
		return (
			m.test === "not a student"
				? listed.where(r.not(Student, { learner }))
				: listed.where(r.exists(Student, { learner }))
		).find({ learner, value: stored })
	})
}

/** The members' ChangeSet, every member a delete of one stratum: the case's call. */
export const togetherOf = (
	value: ReturnType<typeof declaredSchema>,
	c: SharedCase
): ChangeSetValue =>
	Arr.reduce(c.members, ChangeSet.empty(value), (cs, m) =>
		cs.delete(Arr.getUnsafe(Facts, m.at), memberQuery(value, m))
	)

/** Member `m` alone, its own call. */
export const aloneOf = (value: ReturnType<typeof declaredSchema>, m: Member): ChangeSetValue =>
	ChangeSet.empty(value).delete(Arr.getUnsafe(Facts, m.at), memberQuery(value, m))

/**
 * Every stored fact of member `m`'s relation, at each learner the call names (its relation parameter `every`, every
 * learner a case draws, so the borrow binds each unit's key): what a case's reset deletes before it seeds again.
 */
export const everyOf = (value: ReturnType<typeof declaredSchema>, m: Member) => {
	const fact = Arr.getUnsafe(Facts, m.at)
	return query(value).rule((r) => {
		const every = r.relation("every", told)
		const { learner, value: stored } = v(fact, "stored")
		return r
			.match(every, { learner })
			.match(fact, { learner, value: stored })
			.find({ learner, value: stored })
	})
}

/** The reset's parameters: every learner a case draws. */
export const everyParams = { every: Arr.map(learners, (learner) => ({ learner: BigInt(learner) })) }

/** The seed's ChangeSet: the students and each member relation's facts, the call's own (seedFactsOf). */
export const seedOf = (value: ReturnType<typeof declaredSchema>, c: SharedCase): ChangeSetValue =>
	Arr.reduce(c.members, ChangeSet.empty(value).insert(Student, []), (cs, m) =>
		cs.insert(Arr.getUnsafe(Facts, m.at), [])
	)

/** The seed's facts: the students and each member relation's stored learners, each fact's value its learner's tenfold. */
export const seedFactsOf = (c: SharedCase) => ({
	insert: {
		Student: Arr.map(c.students, (learner) => ({ learner: BigInt(learner) })),
		...Object.fromEntries(
			Arr.map(c.members, (m) => [
				Arr.getUnsafe(Facts, m.at).name,
				Arr.map(Arr.getUnsafe(c.stored, m.at), (learner) => ({
					learner: BigInt(learner),
					value: 10 * learner
				}))
			])
		)
	}
})

/** The call's parameters: the learners it names. */
export const paramsOf = (c: SharedCase) => ({
	learners: Arr.map(c.listed, (learner) => ({ learner: BigInt(learner) }))
})

/**
 * The model of member `m`'s relation after the call: its stored learners but those the call names whose own learner
 * passes the member's test, each judged at that learner alone.
 */
export const modelOf = (c: SharedCase, m: Member): ReadonlyArray<Learner> =>
	Arr.filter(
		Arr.getUnsafe(c.stored, m.at),
		(learner) =>
			!(c.listed.includes(learner) && c.students.includes(learner) === (m.test === "a student"))
	)

export const correlatedSharesTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "correlatedshares",
	fixture: declaredSchema("CorrelatedShares"),
	programs: {},
	contexts: [],
	label: "correlatedshares",
	ambient: ordinarySession
})
