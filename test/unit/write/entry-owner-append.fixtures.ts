/** What the property of entry-owner-append.test.ts reads beside its box (test/support/families/entry-owner-append.ts): a
 * case's login. */

import { drawn, natural } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	context,
	counted,
	fin,
	login,
	mutable,
	on,
	ordered,
	relation,
	role,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import { changeSetOver, type ChangeSetValue } from "#compiler/write/changeset/value.ts"
import { unstated } from "#test/support/change-login.ts"
import type { AppendCase, Mutability } from "#test/support/families/entry-owner-append.ts"
import { Id } from "#test/support/ids.ts"

const Sub = str.regex("^[a-z]{1,8}$")
const Session = context.claims("Session", { sub: Sub })

/**
 * The box's schema: Owner(o, by) owns two counted families, of Member by `o` at `members` and of Line by `o` at
 * `lines`; Sheet owns the ordered family of Line by `sheet` at `count`, so an insert of a Sheet nests Lines, each one
 * appended to its Owner's family as a Member's own insert appends it.
 */
const baseOf = (mutability: Mutability) => {
	const Owner = relation(
		"Owner",
		{ o: Id, by: Sub, members: drawn(natural), lines: drawn(natural) },
		["o"]
	)
	const Member = relation("Member", { id: Id, o: Id }, ["id"])
	const Sheet = relation("Sheet", { id: Id, count: drawn(natural) }, ["id"])
	const Line = relation("Line", { id: Id, sheet: Id, at: drawn(natural), o: Id }, ["id"])
	const base = schema(
		mutability === "immutable" ? "AppendFixed" : "AppendMutable",
		[Owner, Member, Sheet, Line],
		[
			counted(on(Member, "o"), fin(Owner, "members")),
			counted(on(Line, "o"), fin(Owner, "lines")),
			ordered(on(Line, "sheet", "at"), fin(Sheet, "count")),
			...(mutability === "mutable" ? [unit("Owners", { o: Id }, "keyed"), mutable(Owner)] : [])
		]
	)
	return { base, Owner, Member, Sheet, Line }
}

/**
 * A case's login: the writer inserting Owner by its path and the appended rows, in one stratum or two, built as a
 * JavaScript caller builds it, so a ChangeSet the types refuse is the engine's to judge.
 */
export const loginOf = (c: AppendCase) => {
	const { base, Owner, Member, Sheet, Line } = baseOf(c.mutability)
	const myOwners = query(base).rule((r) => {
		const { o, by } = v(Owner, "mine")
		return r.match(Session, { sub: by }).match(Owner, { o, by }).find({ o })
	})
	const writer = role(
		base,
		"writer",
		{ Owner, Member, Sheet, Line, MyOwner: myOwners },
		{
			writes:
				c.owner === "whole"
					? { Owner: "insert", Member: "insert", Sheet: "insert", Line: "insert" }
					: { MyOwner: "insert", Member: "insert", Sheet: "insert", Line: "insert" },
			contexts: [Session],
			scope: {}
		}
	)
	const owners = changeSetOver
		.empty(writer)
		.insert(c.owner === "whole" ? writer.relations.Owner : writer.relations.MyOwner, [])
	const appends = (onto: ChangeSetValue): ChangeSetValue =>
		onto.insert(c.appended === "members" ? writer.relations.Member : writer.relations.Sheet, [])
	const write =
		c.placement === "together"
			? appends(owners)
			: changeSetOver.sequence(owners, appends(changeSetOver.empty(writer)))
	return login(base, "append_app", [writer], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [workload(writer, { write: unstated(write) })]
	})
}
