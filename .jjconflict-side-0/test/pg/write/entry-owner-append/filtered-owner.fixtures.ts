/** What the property of filtered-owner.test.ts reads: its schema, its box and each case's call. */
import { element, type Gen } from "@bjornpagen/testing/gen"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { drawn, int4, natural } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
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
 * The schema under `name`, metis's blueprint level's shape (BP-LEVEL "grizzle findings" item 4): the immutable
 * Owner(o, by) owns the counted family of Member(o, m) by `o` at `members`. Three writers insert an Owner beside its
 * Members in one stratum, each its own role: `whole` holds Owner whole; `entry` writes it through MyOwner, its rows the
 * session's subject's, `by` fixed to the claim and left out of its fields; `stated` through MyOwner stating `by`, bound
 * to the claim; the Members whole.
 */
export const filteredAt = (name: string) => {
	const Owner = relation("Owner", { o: int4, by: Name, members: drawn(natural) }, ["o"])
	const Member = relation("Member", { o: int4, m: int4 }, ["o", "m"])
	const family = counted(on(Member, "o"), fin(Owner, "members"))
	const base = schema(name, [Owner, Member], [family])
	const myOwners = query(base).rule((r) => {
		const { o, by } = v(Owner, "mine")
		return r.match(Session, { sub: by }).match(Owner, { o, by }).find({ o })
	})
	const statedOwners = query(base).rule((r) => {
		const { o, by } = v(Owner, "stated")
		return r.match(Session, { sub: by }).match(Owner, { o, by }).find({ o, by })
	})
	const whole = role(
		base,
		"whole",
		{ Owner, Member },
		{ writes: { Owner: "insert", Member: "insert" }, contexts: [], scope: {} }
	)
	const stated = role(
		base,
		"stated",
		{ Owner, Member, MyOwner: statedOwners },
		{ writes: { MyOwner: "insert", Member: "insert" }, contexts: [Session], scope: {} }
	)
	const entry = role(
		base,
		"entry",
		{ Owner, Member, MyOwner: myOwners },
		{ writes: { MyOwner: "insert", Member: "insert" }, contexts: [Session], scope: {} }
	)
	return {
		Owner,
		Member,
		family,
		base,
		login: login(base, "filtered_app", [whole, entry, stated], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [
				workload(whole, {
					wholeWrite: ChangeSet.empty(whole)
						.insert(whole.relations.Owner, [])
						.insert(whole.relations.Member, [])
				}),
				workload(entry, {
					entryWrite: ChangeSet.empty(entry)
						.insert(entry.relations.MyOwner, [])
						.insert(entry.relations.Member, [])
				}),
				workload(stated, {
					statedWrite: ChangeSet.empty(stated)
						.insert(stated.relations.MyOwner, [])
						.insert(stated.relations.Member, [])
				})
			]
		})
	}
}

/** The schema installed once per member through its generated migration, each case's clone of it. */
export const filteredTemplate = migratedOnceTemplate({
	declaredIn: import.meta,
	name: "entry owner filtered",
	stored: [],
	live: [],
	options: {
		label: "filtered",
		first: (name) => {
			const filtered = filteredAt(name)
			return { schema: filtered.base, logins: [filtered.login] }
		},
		later: [],
		apply: { kind: "noPlaceholders" },
		declared: () => noDeclarations
	}
})

/** The writer of a case: `whole`, or `entry` or `stated`, the session's subject ann. */
export type Writer = "whole" | "entry" | "stated"

/**
 * Where the case's Member goes, its call inserting a fresh owner of ann's beside it: into that fresh owner; into a
 * stored owner of ann's or of bob's, holding a member or none; or into no owner.
 */
export type Target =
	| "the fresh owner"
	| "ann's stored owner"
	| "ann's empty owner"
	| "bob's stored owner"
	| "bob's empty owner"
	| "no owner"

export interface FilteredCase {
	readonly writer: Writer
	readonly target: Target
}

const targets = [
	"the fresh owner",
	"ann's stored owner",
	"ann's empty owner",
	"bob's stored owner",
	"bob's empty owner",
	"no owner"
] as const

export const filteredGen: Gen<FilteredCase> = (source) => ({
	writer: source.draw(element(["whole", "entry", "stated"] as const)),
	target: source.draw(element(targets))
})

/** The stored owners every case starts from: ann's 1, holding Member (1, 1), and 4, of none; bob's 2, holding (2, 1),
 * and 3, of none. */
export const storedOwners = [
	{ o: 1, by: "ann" },
	{ o: 2, by: "bob" },
	{ o: 3, by: "bob" },
	{ o: 4, by: "ann" }
] as const
export const storedMembers = [
	{ o: 1, m: 1 },
	{ o: 2, m: 1 }
] as const

/** The fresh owner every case inserts, ann's. */
export const fresh = { o: 10, by: "ann" } as const

/**
 * How a case's call ends, by its target (docs/schema.md "A closed owner's family is fixed when the owner is
 * inserted"): accepted where its Member goes into the fresh owner; refused on the family's law alone otherwise, in its
 * statement where the Member's group holds stored members, read off the members' own rows, and at the commit by the
 * Member's deferred foreign key where it holds none, whether the writer's role sees the owner or not.
 */
type Outcome = "accepted" | "statement" | "commit"

export const outcomeOf = (target: Target): Outcome => {
	switch (target) {
		case "the fresh owner":
			return "accepted"
		case "ann's stored owner":
		case "bob's stored owner":
			return "statement"
		case "ann's empty owner":
		case "bob's empty owner":
		case "no owner":
			return "commit"
	}
}

/** The Member a case's target names. */
export const memberOf = (target: Target): { readonly o: number; readonly m: number } => {
	switch (target) {
		case "the fresh owner":
			return { o: fresh.o, m: 1 }
		case "ann's stored owner":
			return { o: 1, m: 2 }
		case "ann's empty owner":
			return { o: 4, m: 1 }
		case "bob's stored owner":
			return { o: 2, m: 2 }
		case "bob's empty owner":
			return { o: 3, m: 1 }
		case "no owner":
			return { o: 99, m: 1 }
	}
}
