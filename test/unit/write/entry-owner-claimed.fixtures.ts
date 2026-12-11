/** What the property of entry-owner-claimed.test.ts reads: a case's box and its login. */

import { element, finite, type FiniteSpace } from "@bjornpagen/testing/gen"
import { accumulated, drawn, int4, natural } from "#compiler/public/fields.ts"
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
import { changeSetOver } from "#compiler/write/changeset/value.ts"
import { unstated } from "#test/support/change-login.ts"

const Name = str.and(str.bytes(64), str.regex("^[a-z_0-9]+$"))
const Session = context.claims("Session", { sub: Name })

/**
 * Which field of the closed Owner the query entry MyOwner fixes to the session's sub, `by`, its counted family of
 * Member reads: none (metis's blueprint level, Owner(o, by) grouping its Members by `o`), the family's group field
 * (Owner keyed by `by`, its Members grouped by it), or a field its Members copy (Member(o, m, by), `by` accumulated
 * along the family's owner axis from its owner's, `o` and `by` contained in its owner's).
 */
type Claimed = "none" | "the group field" | "a copied field"

/** How the writer inserts Owner beside Members whole in one stratum: whole, or through MyOwner. */
type OwnerPath = "whole" | "entry"

export interface ClaimedCase {
	readonly claimed: Claimed
	readonly owner: OwnerPath
}

export const claimedGen: FiniteSpace<ClaimedCase> = finite((source) => ({
	claimed: source.draw(element(["none", "the group field", "a copied field"] as const)),
	owner: source.draw(element(["whole", "entry"] as const))
}))

/** The schema of a case's claimed field: Owner and Member, their counted family and, for a copied field, the
 * containment that copies it, and MyOwner, the claim's owners, its head every field of Owner but `by` and the count. */
const worldOf = (claimed: Claimed) => {
	switch (claimed) {
		case "none": {
			const Owner = relation("Owner", { o: int4, by: Name, members: drawn(natural) }, ["o"])
			const Member = relation("Member", { o: int4, m: int4 }, ["o", "m"])
			const base = schema(
				"ClaimedNone",
				[Owner, Member],
				[counted(on(Member, "o"), fin(Owner, "members"))]
			)
			const myOwners = query(base).rule((r) => {
				const { o, by } = v(Owner, "mine")
				return r.match(Session, { sub: by }).match(Owner, { o, by }).find({ o })
			})
			return { base, Owner, Member, myOwners }
		}
		case "the group field": {
			const Owner = relation("Owner", { by: Name, title: Name, members: drawn(natural) }, ["by"])
			const Member = relation("Member", { by: Name, m: int4 }, ["by", "m"])
			const base = schema(
				"ClaimedGroup",
				[Owner, Member],
				[counted(on(Member, "by"), fin(Owner, "members"))]
			)
			const myOwners = query(base).rule((r) => {
				const { by, title } = v(Owner, "mine")
				return r.match(Session, { sub: by }).match(Owner, { by, title }).find({ title })
			})
			return { base, Owner, Member, myOwners }
		}
		case "a copied field": {
			const Owner = relation("Owner", { o: int4, by: Name, members: drawn(natural) }, ["o"])
			const Member = relation("Member", { o: int4, m: int4, by: accumulated(Name, "nobody") }, [
				"o",
				"m"
			])
			const base = schema(
				"ClaimedCopied",
				[Owner, Member],
				[
					counted(on(Member, "o"), fin(Owner, "members")),
					contained(on(Member, "o", "by"), on(Owner, "o", "by"))
				]
			)
			const myOwners = query(base).rule((r) => {
				const { o, by } = v(Owner, "mine")
				return r.match(Session, { sub: by }).match(Owner, { o, by }).find({ o })
			})
			return { base, Owner, Member, myOwners }
		}
	}
}

/**
 * A case's login: the writer inserting Owner by its path beside Members whole in one stratum, built as a JavaScript
 * caller builds it, so a ChangeSet the types refuse is the engine's to judge.
 */
export const loginOf = (c: ClaimedCase) => {
	const { base, Owner, Member, myOwners } = worldOf(c.claimed)
	const writer = role(
		base,
		"writer",
		{ Owner, Member, MyOwner: myOwners },
		{
			writes:
				c.owner === "whole"
					? { Owner: "insert", Member: "insert" }
					: { MyOwner: "insert", Member: "insert" },
			contexts: [Session],
			scope: {}
		}
	)
	const write = changeSetOver
		.empty(writer)
		.insert(c.owner === "whole" ? writer.relations.Owner : writer.relations.MyOwner, [])
		.insert(writer.relations.Member, [])
	return login(base, "claimed_app", [writer], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [workload(writer, { write: unstated(write) })]
	})
}
