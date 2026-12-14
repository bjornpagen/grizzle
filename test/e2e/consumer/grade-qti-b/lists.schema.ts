/**
 * QTI's TimebackLists level as version B adds it over A: a list of a course's items by course and position, with its
 * write, its read and its login (Timeback's schema.ts list shape, restated small).
 */

import * as g from "@bjornpagen/grizzle-schema"

export const TimebackLists = g.schema("TimebackLists")

export const Course = TimebackLists.refinement("Course", g.str.bytes(256))

export const ListedItem = TimebackLists.relation(
	"ListedItem",
	{ course: Course, position: g.int8, item: g.sha256 },
	["course", "position"]
)

export const itemsOf = TimebackLists.query("itemsOf", (q) => {
	const l = q.atom(ListedItem)
	q.select(g.eq(l.course, q.param("course", Course)))
	return { position: l.position, item: l.item }
})

export const list = TimebackLists.updateProgram(
	"list",
	"call",
	(u) => [u.insert(ListedItem).fromInput("items")],
	[]
)

export const Lister = TimebackLists.principal("lister", [], [itemsOf], [list], [], [])
export const listerReadsItem = TimebackLists.readPolicy(
	Lister,
	ListedItem,
	["course", "position", "item"],
	g.allTuples
)
export const listerAddsItem = TimebackLists.insertPolicy(Lister, ListedItem, g.allTuples)
export const ListsApp = TimebackLists.loginRole("timeback_lists_app", [Lister], 8, 1_000)
