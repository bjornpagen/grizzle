/** What stratum-fills.test.ts reads: its drawn ChangeSets, each compiled for READ COMMITTED as generate compiles it. */

import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Option, String as Str } from "effect"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, type Rule, v } from "#compiler/public/query.ts"
import { key, login, mutable, on, relation, role, schema, unit } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import { changeSetOver, type ChangeSetValue } from "#compiler/write/changeset/value.ts"
import type { PlanStep } from "#compiler/write/schedule/plan.ts"
import { changeLogin, compiledMembers, unstated } from "#test/support/change-login.ts"

const Name = str.regex("^[a-z]{1,8}$")

/** A caller's account and its access, insert-only and in no unit, as metis's ServiceAccount: read at its whole key, a
 * fact outside every unit, which the gate judges (analysis/isolation/borrows.ts gateFaults). */
const Account = relation("Account", { subject: Name, access: int4 }, ["subject"])

/** A person, insert-only, in unit Person. */
const Person = relation("Person", { person: int4 }, ["person"])

/** A person's mail, open in unit Person, unique across every person's (its candidate key, key(on(Mail, "mail"))): a put's
 * relation, which a mail may move between persons, so its put is split (write/put/choose.ts uniqueSplit), three
 * statements reading its member. */
const Mail = relation("Mail", { person: int4, mail: Name }, ["person"])

/** A person's tags, open in unit Person: a delete's relation. */
const Tag = relation("Tag", { person: int4, tag: Name }, ["person", "tag"])

/** The schema of the case named `name`, of its own, as a role sits in one login, and its writer. */
const writerOf = (name: string) => {
	const base = schema(
		name,
		[Account, Person, Mail, Tag],
		[unit("Person", { person: int4 }, "keyed"), mutable(Mail), mutable(Tag), key(on(Mail, "mail"))]
	)
	const writer = role(
		base,
		"writer",
		{ Account, Person, Mail, Tag },
		{ writes: { Person: "insert", Mail: "write", Tag: "write" }, contexts: [], scope: {} }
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

/** One action of the case's one stratum, its member drawn through the admitting account, as metis's admitStudent
 * draws each of its writes: the insert of a Person, the put of their Mail (three statements, so its member is carried),
 * the delete of one of their Tags. */
type Action = "insert Person" | "put Mail" | "delete Tag"

/** A case: the stratum's actions, one at least, each at most once, in their order. */
export type Drawn = ReadonlyArray<Action>

/** Every case: each nonempty subset of the three actions, in their order. */
const drawns = [
	["insert Person"],
	["put Mail"],
	["delete Tag"],
	["insert Person", "put Mail"],
	["insert Person", "delete Tag"],
	["put Mail", "delete Tag"],
	["insert Person", "put Mail", "delete Tag"]
] as const satisfies ReadonlyArray<Drawn>

export const drawnGen: Gen<Drawn> = element(drawns)

/** The caller admitted to write: the account at the subject the call names, of an access that is not 0. */
const admitting = (r: Rule<Writer>) => {
	const { access } = v(Account, "admitting")
	return r.match(Account, { subject: param("subject", Name), access }).where(Logic.ne(access, 0))
}

/** The case's ChangeSet, each action drawn through `admitting`, its member a query of its own. */
const changeOf = (writer: Writer, drawn: Drawn): ChangeSetValue =>
	Arr.reduce(drawn, changeSetOver.empty(writer), (change, action) => {
		const person = () => param("person", int4)
		switch (action) {
			case "insert Person":
				return change.insert(
					Person,
					query(writer).rule((r) => admitting(r).find({ person: person() }))
				)
			case "put Mail":
				return change.put(
					Mail,
					query(writer).rule((r) =>
						admitting(r).find({ person: person(), mail: param("mail", Name) })
					)
				)
			case "delete Tag":
				return change.delete(
					Tag,
					query(writer).rule((r) => {
						const { tag } = v(Tag, "tag")
						return admitting(r)
							.match(Tag, { person: person(), tag })
							.where(Logic.eq(tag, param("tag", Name)))
							.find({ person: person(), tag })
					})
				)
		}
	})

/** What a case compiles to: its plan's steps, and its member's borrow faults. */
interface Compiled {
	readonly steps: ReadonlyArray<PlanStep>
	readonly faults: ReadonlyArray<string>
}

export const compiledOf = (drawn: Drawn): Compiled => {
	const { base, writer, admin } = writerOf(
		`StratumFills_${Arr.join(
			Arr.map(drawn, (a) => Arr.lastNonEmpty(Str.split(" ")(a))),
			""
		)}`
	)
	const change = changeOf(writer, drawn)
	const admit = changeSetOver.empty(admin).insert(Account, [])
	const members = compiledMembers(
		changeLogin(
			login(base, "app", [writer, admin], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: [
					workload(writer, { change: unstated(change) }),
					workload(admin, { admit: unstated(admit) })
				]
			})
		)
	)
	const { compiled } = defined(
		Option.getOrUndefined(Arr.findFirst(members, (m) => m.member === "change")),
		"the case's member"
	).entry
	return {
		steps: compiled.plan.steps,
		faults: Arr.map(
			compiled.locks.faults,
			(f) => `${f.relation}|${f.kind}${f.kind === "gate" ? `|${f.why}` : ""}`
		)
	}
}
