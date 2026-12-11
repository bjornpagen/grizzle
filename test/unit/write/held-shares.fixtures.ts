/** What held-shares.test.ts reads: its drawn ChangeSets, each compiled for READ COMMITTED as generate compiles it. */

import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param as queryParam, query, type Rule, v } from "#compiler/public/query.ts"
import { key, login, mutable, on, relation, role, schema, unit } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import type { PlanStep } from "#compiler/write/schedule/plan.ts"
import { changeLogin, compiledMembers } from "#test/support/change-login.ts"
import { storedReads } from "#test/support/sent.ts"

const Name = str.regex("^[a-z]{1,8}$")

/** A caller's account and its access, insert-only and in no unit, as metis's ServiceAccount: read at its whole key, a
 * fact outside every unit, which the gate judges (analysis/isolation/borrows.ts gateFaults). */
const Account = relation("Account", { subject: Name, access: int4 }, ["subject"])

/** A person, insert-only, in unit Person. */
const Person = relation("Person", { person: int4 }, ["person"])

/** A person's mail, open in unit Person, unique across every person's (its candidate key, key(on(Mail, "mail"))): a put's
 * relation, which a mail may move between persons, so its put is split (write/put/choose.ts uniqueSplit), three
 * statements. */
const Mail = relation("Mail", { person: int4, mail: Name }, ["person"])

/** A person's other mail, open in unit Person, of Mail's heading and its candidate key: the other put's relation. */
const Post = relation("Post", { person: int4, mail: Name }, ["person"])

/** The schema of the case named `name`, of its own, as a role sits in one login, and its writer. */
const writerOf = (name: string) => {
	const base = schema(
		name,
		[Account, Person, Mail, Post],
		[
			unit("Person", { person: int4 }, "keyed"),
			mutable(Mail),
			mutable(Post),
			key(on(Mail, "mail")),
			key(on(Post, "mail"))
		]
	)
	const writer = role(
		base,
		"writer",
		{ Account, Person, Mail, Post },
		{ writes: { Person: "insert", Mail: "write", Post: "write" }, contexts: [], scope: {} }
	)
	/** Who admits callers: the role inserting Account, so another call can make an admitting account true. */
	const admin = role(
		base,
		"admin",
		{ Account },
		{ writes: { Account: "insert" }, contexts: [], scope: {} }
	)
	return { base, writer, admin }
}

type Writer = ReturnType<typeof writerOf>["writer"]

/**
 * A case's one stratum, each action drawn through the admitting account, as metis's admitStudent draws each of its
 * writes: a put of Mail (three statements, its split, so its member is carried), a put of Post beside it or none, its member the
 * very query of Mail's (`same`), so the two are copies of one share, or one of a parameter of its own (`other`), and
 * an insert of the Person or none.
 */
export interface Drawn {
	readonly post: "none" | "same" | "other"
	readonly insert: boolean
}

/** Every case. */
const drawns = [
	{ post: "none", insert: false },
	{ post: "none", insert: true },
	{ post: "same", insert: false },
	{ post: "same", insert: true },
	{ post: "other", insert: false },
	{ post: "other", insert: true }
] as const satisfies ReadonlyArray<Drawn>

export const drawnGen: Gen<Drawn> = element(drawns)

/** A case's name, as a schema's name and a message read it. */
export const drawnName = (drawn: Drawn): string =>
	`post ${drawn.post}${drawn.insert ? ", insert" : ""}`

/** The caller admitted to write: the account at the subject the call names, of an access that is not 0. */
const admitting = (r: Rule<Writer>) => {
	const { access } = v(Account, "admitting")
	return r
		.match(Account, { subject: queryParam("subject", Name), access })
		.where(Logic.ne(access, 0))
}

/** The case's ChangeSet, each action drawn through `admitting`, its member a query of its own. */
const changeOf = (writer: Writer, drawn: Drawn) => {
	const person = () => queryParam("person", int4)
	const mailOf = (param: string) =>
		query(writer).rule((r) =>
			admitting(r).find({ person: person(), mail: queryParam(param, Name) })
		)
	const mail = ChangeSet.empty(writer).put(Mail, mailOf("mail"))
	const post =
		drawn.post === "none" ? mail : mail.put(Post, mailOf(drawn.post === "same" ? "mail" : "post"))
	return drawn.insert
		? post.insert(
				Person,
				query(writer).rule((r) => admitting(r).find({ person: person() }))
			)
		: post
}

/**
 * What a case compiles to: its plan's steps; how many times each of its statements reads the admitting fact, Account,
 * the stratum's fill statement first where it has one; and its member's borrow faults.
 */
interface Compiled {
	readonly steps: ReadonlyArray<PlanStep>
	readonly accountReads: ReadonlyArray<{ readonly carrier: boolean; readonly reads: number }>
	readonly faults: ReadonlyArray<string>
}

export const compiledOf = (drawn: Drawn): Compiled => {
	const { base, writer, admin } = writerOf(
		`HeldShares_${drawn.post}${drawn.insert ? "_insert" : ""}`
	)
	const change = changeOf(writer, drawn)
	const admit = ChangeSet.empty(admin).insert(Account, [])
	const members = compiledMembers(
		changeLogin(
			login(base, "app", [writer, admin], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: [workload(writer, { change }), workload(admin, { admit })]
			})
		)
	)
	const { compiled } = defined(
		Arr.findFirst(members, (m) => m.member === "change").pipe((found) =>
			found._tag === "Some" ? found.value : undefined
		),
		"the case's member"
	).entry
	return {
		steps: compiled.plan.steps,
		accountReads: Arr.map(compiled.artifact.statements, (s) => ({
			carrier: s.step.kind === "carrier",
			reads: storedReads(s.bound, "account")
		})),
		faults: Arr.map(
			compiled.locks.faults,
			(f) => `${f.relation}|${f.kind}${f.kind === "gate" ? `|${f.why}` : ""}`
		)
	}
}
