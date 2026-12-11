/** What the property of member-entry.test.ts reads: its schema, its box and each case's call. */
import { element, type Gen } from "@bjornpagen/testing/gen"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { drawn, int4, natural } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	contained,
	context,
	counted,
	fin,
	login,
	on,
	relation,
	role,
	schema
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import { migratedOnceTemplate } from "#test/support/installed.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"

const Name = str.and(str.bytes(64), str.regex("^[a-z_0-9]+$"))

/** The session's subject, the token's claim. */
const Session = context.claims("Session", { sub: Name })

/**
 * The schema under `name`, metis's blueprint level's shape (a Version and its VersionFrameworks, a Conflict and its
 * ConflictMembers): the closed Owner(o, by) owns the counted family of Member(o, m, by) by `o` at `members`, and a
 * member's `by` is its owner's (`Members`, a containment); Editor(sub) names the subjects who may edit, as metis's gate
 * does. Three writers: `whole` holds every relation whole (the seed's); `split` inserts Owner whole, stating its `by`,
 * and its Members through MyMember, whose filter fixes `by` to the session's subject, an editor, and leaves it out of
 * its fields, its `owner` binding Member's `o`, so its facts are in words of its own; `entries` inserts Owner through MyOwner, fixing its `by` to the subject, and its Members through
 * MyMember, from arrays (`entriesWrite`) or by queries over the call's relation parameters (`queriedWrite`).
 */
export const memberEntryAt = (name: string) => {
	const Owner = relation("Owner", { o: int4, by: Name, members: drawn(natural) }, ["o"])
	const Member = relation("Member", { o: int4, m: int4, by: Name }, ["o", "m"])
	const Editor = relation("Editor", { sub: Name }, ["sub"])
	const family = counted(on(Member, "o"), fin(Owner, "members"))
	const members = contained(on(Member, "o", "by"), on(Owner, "o", "by"))
	const base = schema(name, [Owner, Member, Editor], [family, members])
	const myOwners = query(base).rule((r) => {
		const { o, by } = v(Owner, "mine")
		return r.match(Session, { sub: by }).match(Owner, { o, by }).find({ o })
	})
	const myMembers = query(base).rule((r) => {
		const { o, m, by } = v(Member, "mine")
		return r
			.match(Session, { sub: by })
			.match(Editor, { sub: by })
			.match(Member, { o, m, by })
			.find({ owner: o, m })
	})
	/** `entries`'s facts as queries over the call's relation parameters, `owners` (o) and `members` (owner, m), in the
	 * entries' words, so its family statement reads them through each entry's fill over the query's rows. */
	const givenOwners = query(base).rule((r) => {
		const given = r.relation("owners", { o: Owner.fields.o })
		const { o } = v(given, "g")
		return r.match(given, { o }).find({ o })
	})
	const givenMembers = query(base).rule((r) => {
		const given = r.relation("members", { owner: Member.fields.o, m: Member.fields.m })
		const { owner, m } = v(given, "g")
		return r.match(given, { owner, m }).find({ owner, m })
	})
	const whole = role(
		base,
		"whole",
		{ Owner, Member, Editor },
		{
			writes: { Owner: "insert", Member: "insert", Editor: "insert" },
			contexts: [],
			scope: {}
		}
	)
	const split = role(
		base,
		"split",
		{ Owner, Member, Editor, MyMember: myMembers },
		{ writes: { Owner: "insert", MyMember: "insert" }, contexts: [Session], scope: {} }
	)
	const entries = role(
		base,
		"entries",
		{ Owner, Member, Editor, MyOwner: myOwners, MyMember: myMembers },
		{ writes: { MyOwner: "insert", MyMember: "insert" }, contexts: [Session], scope: {} }
	)
	return {
		Owner,
		Member,
		Editor,
		family,
		members,
		base,
		split,
		login: login(base, "member_entry_app", [whole, split, entries], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [
				workload(whole, {
					seed: ChangeSet.empty(whole).insert(whole.relations.Editor, [])
				}),
				workload(split, {
					splitWrite: ChangeSet.empty(split)
						.insert(split.relations.Owner, [])
						.insert(split.relations.MyMember, [])
				}),
				workload(entries, {
					entriesWrite: ChangeSet.empty(entries)
						.insert(entries.relations.MyOwner, [])
						.insert(entries.relations.MyMember, []),
					queriedWrite: ChangeSet.empty(entries)
						.insert(entries.relations.MyOwner, givenOwners)
						.insert(entries.relations.MyMember, givenMembers)
				})
			]
		})
	}
}

/** The schema installed once per member through its generated migration, each case's clone of it. */
export const memberEntryTemplate = migratedOnceTemplate({
	declaredIn: import.meta,
	name: "member entry",
	options: {
		label: "member entry",
		first: (name) => {
			const at = memberEntryAt(name)
			return { schema: at.base, logins: [at.login] }
		},
		later: [],
		apply: { kind: "noPlaceholders" },
		declared: () => noDeclarations
	}
})

/**
 * A case: its writer, `split`, `entries`, or `direct`, a session of the role `split` inserting Member rows by SQL whose
 * `by` is bob's, as no served program can; the session's subject, ann, an editor, or carl, none; whose subject the
 * owner's `by` names, the session's or bob's, which `split` states, `entries` leaves to the claim and `direct` states
 * as bob's; and how many members it inserts.
 */
export interface MemberEntryCase {
	readonly writer: "split" | "entries" | "queried" | "direct"
	readonly session: "an editor" | "no editor"
	readonly owner: "the session's" | "another's"
	readonly members: 1 | 2
}

export const memberEntryGen: Gen<MemberEntryCase> = (source) => {
	const writer = source.draw(element(["split", "entries", "queried", "direct"] as const))
	return {
		writer,
		session: source.draw(element(["an editor", "no editor"] as const)),
		owner:
			writer === "split"
				? source.draw(element(["the session's", "another's"] as const))
				: writer === "entries" || writer === "queried"
					? "the session's"
					: "another's",
		members: source.draw(element([1, 2] as const))
	}
}

/** The editors every case starts from: ann alone. */
export const editors = [{ sub: "ann" }] as const

/** A case's session's subject: ann, an editor, or carl, none. */
export const subjectOf = (c: MemberEntryCase): string =>
	c.session === "an editor" ? "ann" : "carl"

/** The subject a case's owner's `by` names: the session's, or bob's. */
export const ownerByOf = (c: MemberEntryCase): string =>
	c.owner === "the session's" ? subjectOf(c) : "bob"

/** The fresh owner every case inserts, at `o` 10, and its members by `m`, in the entry's words, `owner` binding `o`. */
export const freshOwner = 10
export const memberRows = (
	n: 1 | 2
): ReadonlyArray<{ readonly owner: number; readonly m: number }> =>
	n === 1
		? [{ owner: freshOwner, m: 1 }]
		: [
				{ owner: freshOwner, m: 1 },
				{ owner: freshOwner, m: 2 }
			]

/**
 * How a case ends (docs/access.md "Writing through a role"): a direct writer's Member row, whose `by` is not the
 * session's subject, is refused by PostgreSQL, 42501, under MyMember's row policy;
 * a served call by a session no editor is refused as outside MyMember (`outsideWorld`) before any member is written; an
 * editor's call is accepted where its owner is the session's, and refused by the database at the commit where its
 * owner is bob's, the member's `by` being the session's.
 */
type Outcome = "accepted" | "outsideWorld" | "commit" | "row policy"

export const outcomeOf = (c: MemberEntryCase): Outcome => {
	if (c.writer === "direct") {
		return "row policy"
	}
	if (c.session === "no editor") {
		return "outsideWorld"
	}
	return c.owner === "the session's" ? "accepted" : "commit"
}
