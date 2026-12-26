/**
 * A semijoin eliminated by an inclusion dependency (test/pg/cli/access.test.ts). Every EntryOwner row is an Entry's at
 * that entry's kind (`ownedEntryOfItsKind`). `visible` states the entries of a kind an owner holds as
 * `Entry{kind} ⋉ EntryOwner{identifier, owner}`: pre-Opt, its term reads Entry(identifier, kind) and
 * EntryOwner(identifier, owner), never EntryOwner.kind or EntryOwner.secret. Post-Opt, `SemijoinByInclusion` rewrites
 * the query to read EntryOwner alone, filtering on EntryOwner.kind — a column admitted by `keeper`'s policy views and
 * read by the post-Opt proved logical IR, while EntryOwner.secret remains unread. `note` inserts a Note and reads
 * `visible` back, so its write function runs the same post-Opt query as `w__Ledger__keeper`. Both roles must hold
 * SELECT on EntryOwner.kind (and never on EntryOwner.secret), and both calls must succeed on PostgreSQL 19.
 */

import * as g from "@bjornpagen/grizzle/schema"

const Entry = g.relation("Entry", { identifier: g.int8, kind: g.int8 }, (e) => [e.identifier])
const EntryOwner = g.relation(
	"EntryOwner",
	{ identifier: g.int8, kind: g.int8, owner: g.int8, secret: g.int8 },
	(o) => [o.identifier]
)
const Note = g.relation("Note", { identifier: g.int8 }, (n) => [n.identifier])

const entryOfItsKind = g.key(
	"entryOfItsKind",
	g.hidden,
	g.on(Entry, (e) => [e.identifier, e.kind])
)
const ownedEntryOfItsKind = g.inclusion(
	"ownedEntryOfItsKind",
	g.hidden,
	g.on(EntryOwner, (o) => [o.identifier, o.kind]),
	g.on(Entry, (e) => [e.identifier, e.kind])
)

export const Ledger = g.schema(
	"Ledger",
	[Entry, EntryOwner, Note],
	[entryOfItsKind, ownedEntryOfItsKind]
)

/** The entries of `kind` that `owner` holds. */
export const visible = g
	.query("visible", Ledger)
	.params({ kind: g.int8, owner: g.int8 })
	.rule((r, p) => {
		const { e } = r.vars({ e: Entry })
		return r
			.atom(Entry, { identifier: e.identifier, kind: p.kind })
			.select(r.semijoin(EntryOwner, { identifier: e.identifier, owner: p.owner }))
			.project({ identifier: e.identifier })
	})

/** Notes `identifier`, then reads back the entries of `kind` that `owner` holds. */
export const note = g.updateProgram(
	"note",
	Ledger,
	g.call,
	g
		.transition(Ledger)
		.params({ identifier: g.int8, kind: g.int8, owner: g.int8 })
		.changes((u, p) => [
			u.insert(Note, (r) => r.project({ identifier: p.identifier })),
			u.readBack("visible", (q) =>
				q.rule((r) => {
					const { e } = r.vars({ e: Entry })
					return r
						.atom(Entry, { identifier: e.identifier, kind: p.kind })
						.select(r.semijoin(EntryOwner, { identifier: e.identifier, owner: p.owner }))
						.project({ identifier: e.identifier })
				})
			)
		]),
	[],
	[],
	() => []
)

export const keeper = g.principal("keeper", Ledger, [], [visible], [note], [], [], [], [], [Ledger])
export const app = g.loginRole("app", Ledger, [keeper], 4, 2_000)
