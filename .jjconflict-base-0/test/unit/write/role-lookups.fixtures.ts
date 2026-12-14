/** What the property of role-lookups.test.ts reads: its worlds, its box and a case's login. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { bool, int4, natural } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import {
	contained,
	context,
	key,
	login,
	mutable,
	on,
	relation,
	role,
	schema,
	select,
	unit
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"

const Clerk = str.regex("^u_[a-z]{1,8}$")
const Session = context.claims("Session", { sub: Clerk })
const Tenant = context.claims("Tenant", { org: int4 })

/**
 * A tenant's documents and the notes its clerks write on them: Note under unit Nos by its key and under unit Docs by
 * the document it is on, so a write of a note locks its document's Docs, which a put or a delete at a note's key
 * learns by looking the note up.
 */
const Doc = relation("Doc", { id: int4, org: int4 }, ["id"])
const Note = relation("Note", { no: natural, doc: int4, author: Clerk }, ["no"])

const Notes = schema(
	"Notes",
	[Doc, Note],
	[
		contained(on(Note, "doc"), on(Doc, "id")),
		unit("Docs", { id: int4 }, "keyed"),
		unit("Nos", { no: natural }, "keyed"),
		mutable(Doc),
		mutable(Note)
	]
)

/** The notes a session's clerk wrote on its tenant's documents: a query entry's rows, a narrowing of Note's. */
const myNotes = () =>
	query(Notes).rule((r) => {
		const { no, doc } = v(Note, "note")
		const { sub } = v(Session, "session")
		const { org } = v(Tenant, "tenant")
		return r
			.match(Note, { no, doc, author: sub })
			.match(Session, { sub })
			.match(Tenant, { org })
			.match(Doc, { id: doc, org })
			.find({ no, doc, author: sub })
	})

/**
 * A clerk's notes seen at visits: Note under unit Docs by the document it is on, keyed by its document and number, and
 * Visit an insert-only fact in no unit, which another role inserts, so a read of it at a key is held under its rows lock.
 * A query entry of the notes whose visit is present reads Visit at each note's own `seen`, a payload field: a put
 * through it displaces the occupant of its key whose fields differ (write/put/choose.ts), so its borrow statement looks
 * the occupant up at its key to learn the visit its `seen` names, whose rows it locks.
 */
const Visit = relation("Visit", { no: int4, seq: int4 }, ["no"])
const SeenNote = relation("Note", { doc: int4, no: int4, author: Clerk, seen: int4 }, ["doc", "no"])

const Seen = schema(
	"Seen",
	[Visit, SeenNote],
	[unit("Docs", { doc: int4 }, "keyed"), mutable(SeenNote)]
)

/** The notes whose visit is present: a query entry's rows, a narrowing of Note's by a fact its payload names. */
const visitedNotes = () =>
	query(Seen).rule((r) => {
		const { doc, no, author, seen } = v(SeenNote, "note")
		return r
			.match(SeenNote, { doc, no, author, seen })
			.match(Visit, { no: seen })
			.find({ doc, no, author, seen })
	})

/**
 * Items under unit Holder by their id, at most one selected item of each `n`: a key over a selection, a UNIQUE over the
 * law column the selection fills, which the insert's probe binds.
 */
const Item = relation("Item", { id: int4, n: int4, on: bool }, ["id"])

const Items = schema(
	"Items",
	[Item],
	[
		key(
			on(
				select(Item, (r) => r.on),
				"n"
			)
		),
		unit("Holder", { id: int4 }, "keyed")
	]
)

/**
 * Items under unit Holder by their holder, each on a crew contained in Team's team, at most one selected item of each
 * holder's `n`: a key over a selection, whose law column a probe at the key's fields binds beside them
 * (program/isolation/extract.ts lawColumnsBound). A role updates or deletes Item, so no row of it is an immutable fact.
 */
const Team = relation("Team", { team: int4 }, ["team"])
const CrewItem = relation("Item", { id: int4, h: int4, crew: int4, n: int4, on: bool }, ["h", "id"])

const Crews = schema(
	"Crews",
	[Team, CrewItem],
	[
		unit("Holder", { h: int4 }, "keyed"),
		contained(on(CrewItem, "crew"), on(Team, "team")),
		key(
			on(
				select(CrewItem, (r) => r.on),
				"h",
				"n"
			)
		),
		mutable(CrewItem)
	]
)

/** Every item: a query entry's rows, all of Item's, whose write probes Item's keys at the fields the role holds. */
const everyItem = () =>
	query(Crews).rule((r) => {
		const { id, h, crew, n, on: selected } = v(CrewItem, "item")
		return r
			.match(CrewItem, { id, h, crew, n, on: selected })
			.find({ id, h, crew, n, on: selected })
	})

/**
 * Documents and the shares over them that no role writes: Doc and Share both under unit Docs by their id, Share keyed
 * by a document and a clerk. A query entry of the documents no share names at the document's own `org` reads Share
 * at a field of the row a put or a delete finds at its key, which the role, holding Doc through the entry alone, could
 * not look up: the read is sealed (analysis/isolation/seals.ts ReadSeal `unwritten`), no call changing Share's rows, so
 * it takes no borrow and nothing is looked up to key it.
 */
const SharedDoc = relation("Doc", { id: int4, org: int4 }, ["id"])
const Share = relation("Share", { id: int4, user: Clerk }, ["id", "user"])

const Shares = schema(
	"Shares",
	[SharedDoc, Share],
	[unit("Docs", { id: int4 }, "keyed"), mutable(SharedDoc)]
)

/**
 * The documents no share names at their `org`: a query entry's rows, a narrowing of Doc's by a relation no role
 * writes.
 */
const unsharedDocs = () =>
	query(Shares).rule((r) => {
		const { id, org } = v(SharedDoc, "doc")
		return r
			.match(SharedDoc, { id, org })
			.where(r.not(Share, { id: org }))
			.find({ id, org })
	})

/**
 * How the member role holds Note: whole beside the query entry MyNote it writes, MyNote alone, or the query entry
 * itself named Note, under its write list.
 */
type Holding = "whole" | "narrowed" | "named"

type Write = "insert" | "put" | "delete"

/**
 * A case: a write of the member's notes under a holding; a put of a note seen at a visit, the member holding Note whole
 * beside the query entry it writes or the entry alone; an insert of Item by a role that writes Item whole, whose probe
 * binds its selection key's law column; an insert of a crew's item through the query entry of every item, the member
 * holding Item whole beside it or the entry alone, which counts the crew's items; or a put or a delete of a document
 * through the query entry of the documents no share names, Doc held through it alone.
 */
export type LookupCase =
	| { readonly world: "notes"; readonly holding: Holding; readonly write: Write }
	| { readonly world: "seen"; readonly holding: Extract<Holding, "whole" | "narrowed"> }
	| { readonly world: "items" }
	| { readonly world: "crews"; readonly holding: Extract<Holding, "whole" | "narrowed"> }
	| { readonly world: "shares"; readonly write: Exclude<Write, "insert"> }

/** Every case, the insert of Item first. */
const cases: readonly [LookupCase, ...ReadonlyArray<LookupCase>] = [
	{ world: "items" },
	...Arr.flatMap(["whole", "narrowed", "named"] as const, (holding) =>
		Arr.map(["insert", "put", "delete"] as const, (write): LookupCase => ({
			world: "notes",
			holding,
			write
		}))
	),
	...Arr.map(["whole", "narrowed"] as const, (holding): LookupCase => ({ world: "seen", holding })),
	...Arr.map(["whole", "narrowed"] as const, (holding): LookupCase => ({
		world: "crews",
		holding
	})),
	...Arr.map(["put", "delete"] as const, (write): LookupCase => ({ world: "shares", write }))
]

export const lookupGen: Gen<LookupCase> = (source) => source.draw(element(cases))

/** The admin role, which writes Doc and Note whole. */
const admin = () =>
	role(
		Notes,
		"admin",
		{ Doc, Note },
		{ writes: { Doc: "write", Note: "write" }, contexts: [], scope: {} }
	)

/** The member's write of its notes under `holding`: an insert or a put of the stated note, or a delete at a key. */
const notesLogin = (holding: Holding, write: Write) => {
	switch (holding) {
		case "whole": {
			const member = role(
				Notes,
				"member",
				{ Doc, Note, MyNote: myNotes() },
				{ writes: { MyNote: "write" }, contexts: [Session, Tenant], scope: {} }
			)
			const note = query(member).rule((r) =>
				r.find({
					no: param("no", natural),
					doc: param("doc", int4),
					author: param("author", Clerk)
				})
			)
			const empty = ChangeSet.empty(member)
			const act =
				write === "insert"
					? empty.insert(member.relations.MyNote, note)
					: write === "put"
						? empty.put(member.relations.MyNote, note)
						: empty.deleteWhere({ MyNote: { no: param("no", natural) } })
			return login(Notes, "notes", [admin(), member], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: [workload(member, { act })]
			})
		}
		case "narrowed": {
			const member = role(
				Notes,
				"member",
				{ Doc, MyNote: myNotes() },
				{ writes: { MyNote: "write" }, contexts: [Session, Tenant], scope: {} }
			)
			const note = query(member).rule((r) =>
				r.find({
					no: param("no", natural),
					doc: param("doc", int4),
					author: param("author", Clerk)
				})
			)
			const empty = ChangeSet.empty(member)
			const act =
				write === "insert"
					? empty.insert(member.relations.MyNote, note)
					: write === "put"
						? empty.put(member.relations.MyNote, note)
						: empty.deleteWhere({ MyNote: { no: param("no", natural) } })
			return login(Notes, "notes", [admin(), member], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: [workload(member, { act })]
			})
		}
		case "named": {
			const member = role(
				Notes,
				"member",
				{ Doc, Note: myNotes() },
				{ writes: { Note: "write" }, contexts: [Session, Tenant], scope: {} }
			)
			const note = query(member).rule((r) =>
				r.find({
					no: param("no", natural),
					doc: param("doc", int4),
					author: param("author", Clerk)
				})
			)
			const empty = ChangeSet.empty(member)
			const act =
				write === "insert"
					? empty.insert(member.relations.Note, note)
					: write === "put"
						? empty.put(member.relations.Note, note)
						: empty.deleteWhere({ Note: { no: param("no", natural) } })
			return login(Notes, "notes", [admin(), member], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: [workload(member, { act })]
			})
		}
	}
}

/**
 * The member's put of the stated note through the query entry Visited of the notes whose visit is present, holding Note
 * whole beside it or the entry alone; the admin inserts visits.
 */
const seenLogin = (holding: Extract<Holding, "whole" | "narrowed">) => {
	const admin = role(
		Seen,
		"admin",
		{ Visit },
		{ writes: { Visit: "insert" }, contexts: [], scope: {} }
	)
	const record = ChangeSet.empty(admin).insert(
		admin.relations.Visit,
		query(admin).rule((r) => r.find({ no: param("no", int4), seq: param("seq", int4) }))
	)
	switch (holding) {
		case "whole": {
			const member = role(
				Seen,
				"member",
				{ Note: SeenNote, Visited: visitedNotes() },
				{ writes: { Visited: "write" }, contexts: [], scope: {} }
			)
			const note = query(member).rule((r) =>
				r.find({
					doc: param("doc", int4),
					no: param("no", int4),
					author: param("author", Clerk),
					seen: param("seen", int4)
				})
			)
			const act = ChangeSet.empty(member).put(member.relations.Visited, note)
			return login(Seen, "seen", [admin, member], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: [workload(member, { act }), workload(admin, { record })]
			})
		}
		case "narrowed": {
			const member = role(
				Seen,
				"member",
				{ Visited: visitedNotes() },
				{ writes: { Visited: "write" }, contexts: [], scope: {} }
			)
			const note = query(member).rule((r) =>
				r.find({
					doc: param("doc", int4),
					no: param("no", int4),
					author: param("author", Clerk),
					seen: param("seen", int4)
				})
			)
			const act = ChangeSet.empty(member).put(member.relations.Visited, note)
			return login(Seen, "seen", [admin, member], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: [workload(member, { act }), workload(admin, { record })]
			})
		}
	}
}

/** The member's insert of the stated item, Item held and written whole. */
const itemsLogin = () => {
	const admin = role(
		Items,
		"admin",
		{ Item },
		{ writes: { Item: "insert" }, contexts: [], scope: {} }
	)
	const member = role(
		Items,
		"member",
		{ Item },
		{ writes: { Item: "insert" }, contexts: [], scope: {} }
	)
	const act = ChangeSet.empty(member).insert(
		member.relations.Item,
		query(member).rule((r) =>
			r.find({ id: param("id", int4), n: param("n", int4), on: param("on", bool) })
		)
	)
	return login(Items, "items", [admin, member], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [workload(member, { act })]
	})
}

/**
 * The member's insert of the stated item through the query entry MyItem of every item, holding Item whole beside it or
 * the entry alone, where the item's crew holds fewer than two items: a count of the group Item(crew) -> Team(team), so
 * the insert borrows Team at the crew of each row it writes.
 */
const crewsLogin = (holding: Extract<Holding, "whole" | "narrowed">) => {
	switch (holding) {
		case "whole": {
			const member = role(
				Crews,
				"member",
				{ Team, Item: CrewItem, MyItem: everyItem() },
				{ writes: { MyItem: "write" }, contexts: [], scope: {} }
			)
			const counted = query(member).rule((r) => {
				const { id, h } = v(member.relations.MyItem, "item")
				return r
					.match(member.relations.MyItem, { id, h, crew: param("crew", int4) })
					.find({ items: r.count() })
			})
			const act = ChangeSet.empty(member).insert(
				member.relations.MyItem,
				query(member).rule((r) => {
					const count = counted.bind({ crew: param("crew", int4) })
					const { items } = v(count, "count")
					return r
						.match(count, { items })
						.where(Logic.lt(items, 2n))
						.find({
							id: param("id", int4),
							h: param("h", int4),
							crew: param("crew", int4),
							n: param("n", int4),
							on: param("on", bool)
						})
				})
			)
			return login(Crews, "crews", [member], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: [workload(member, { act })]
			})
		}
		case "narrowed": {
			const member = role(
				Crews,
				"member",
				{ Team, MyItem: everyItem() },
				{ writes: { MyItem: "write" }, contexts: [], scope: {} }
			)
			const counted = query(member).rule((r) => {
				const { id, h } = v(member.relations.MyItem, "item")
				return r
					.match(member.relations.MyItem, { id, h, crew: param("crew", int4) })
					.find({ items: r.count() })
			})
			const act = ChangeSet.empty(member).insert(
				member.relations.MyItem,
				query(member).rule((r) => {
					const count = counted.bind({ crew: param("crew", int4) })
					const { items } = v(count, "count")
					return r
						.match(count, { items })
						.where(Logic.lt(items, 2n))
						.find({
							id: param("id", int4),
							h: param("h", int4),
							crew: param("crew", int4),
							n: param("n", int4),
							on: param("on", bool)
						})
				})
			)
			return login(Crews, "crews", [member], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: [workload(member, { act })]
			})
		}
	}
}

/**
 * The member's put of the stated document, or its delete at a key, through the query entry MyDocs, which it alone
 * holds.
 */
const sharesLogin = (write: Exclude<Write, "insert">) => {
	const member = role(
		Shares,
		"member",
		{ MyDocs: unsharedDocs() },
		{ writes: { MyDocs: "write" }, contexts: [], scope: {} }
	)
	const doc = query(member).rule((r) => r.find({ id: param("id", int4), org: param("org", int4) }))
	const empty = ChangeSet.empty(member)
	const act =
		write === "put"
			? empty.put(member.relations.MyDocs, doc)
			: empty.deleteWhere({ MyDocs: { id: param("id", int4) } })
	return login(Shares, "shares", [member], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [workload(member, { act })]
	})
}

/** The case's login, its member role's one program `act`. */
export const loginOf = (c: LookupCase) => {
	switch (c.world) {
		case "notes":
			return notesLogin(c.holding, c.write)
		case "seen":
			return seenLogin(c.holding)
		case "items":
			return itemsLogin()
		case "crews":
			return crewsLogin(c.holding)
		case "shares":
			return sharesLogin(c.write)
	}
}
