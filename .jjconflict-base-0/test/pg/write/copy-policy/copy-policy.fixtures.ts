/**
 * What copy-policy.test.ts installs: Show(id, name, tickets drawn) and Ticket(id, seat, showName accumulated), mutable
 * in the unit Shows, Ticket counted by Show and contained at (id, showName) in Show (id, name), so a rename of a show
 * rewrites its tickets' copies; `editor` writes Show whole, `seller` writes Ticket whole, and `buyer` writes the
 * tickets of its claims' `sub` through a filtered query entry, which puts Ticket under row security.
 */
import { ChangeSet } from "#compiler/public/changeset.ts"
import { accumulated, drawn, int4, natural } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	contained,
	context,
	counted,
	fin,
	login,
	mutable,
	on,
	relation,
	role,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { migratedOnceTemplate } from "#test/support/installed.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"

export const showsAt = (name: string) => {
	const Show = relation("Show", { id: int4, name: int4, tickets: drawn(natural) }, ["id"])
	const Ticket = relation("Ticket", { id: int4, seat: int4, showName: accumulated(int4, 0) }, [
		"id",
		"seat"
	])
	const base = schema(
		name,
		[Show, Ticket],
		[
			counted(on(Ticket, "id"), fin(Show, "tickets")),
			contained(on(Ticket, "id", "showName"), on(Show, "id", "name")),
			unit("Shows", { id: int4 }),
			mutable(Show),
			mutable(Ticket)
		]
	)
	const Session = context.claims("Session", { sub: int4 })
	const mine = query(base).rule((r) => {
		const { id, seat } = v(Ticket, "t")
		return r.match(Ticket, { id, seat }).match(Session, { sub: id }).find({ id, seat })
	})
	const buyer = role(
		base,
		"buyer",
		{ MyTicket: mine },
		{ writes: { MyTicket: "write" }, contexts: [Session], scope: {} }
	)
	const seller = role(
		base,
		"seller",
		{ Ticket },
		{ writes: { Ticket: "write" }, contexts: [], scope: {} }
	)
	const editor = role(
		base,
		"editor",
		{ Show },
		{ writes: { Show: "write" }, contexts: [], scope: {} }
	)
	return {
		Show,
		Ticket,
		buyer,
		editor,
		seller,
		login: login(base, "shows", [buyer, editor, seller], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [
				workload(seller, {
					sell: ChangeSet.empty(seller).insert(seller.relations.Ticket, [])
				}),
				workload(editor, {
					rename: ChangeSet.empty(editor).put(editor.relations.Show, [])
				})
			]
		}),
		base
	}
}

export const showsTemplate = migratedOnceTemplate({
	declaredIn: import.meta,
	name: "copy policy",
	stored: [],
	live: [],
	options: {
		label: "shows",
		first: (name) => {
			const s = showsAt(name)
			return { schema: s.base, logins: [s.login] }
		},
		later: [],
		apply: { kind: "noPlaceholders" },
		declared: () => noDeclarations
	}
})
