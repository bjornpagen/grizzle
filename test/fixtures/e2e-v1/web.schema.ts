/** The first end-to-end schema of grizzle v2: two base relations, an inclusion dependency, a query, an update program, a principal, its policies and a login role; no flow, no pattern. */

import * as g from "@bjornpagen/grizzle-schema"

export const Web = g.schema("Web")

export const ItemId = Web.refinement("ItemId", g.str.bytes(64))
export const Item = Web.relation(g.noLockGroup, "Item", { id: ItemId, title: g.str.bytes(200) }, [
	"id"
])
export const Tag = Web.relation(g.noLockGroup, "Tag", { item: ItemId, tag: g.str.bytes(32) }, [
	"item",
	"tag"
])
export const taggedItem = Web.inclusion(
	"taggedItem",
	"hidden",
	g.cols(Tag, "item"),
	g.cols(Item, "id")
)

/** The items carrying one tag. */
export const itemsByTag = Web.query("itemsByTag", (q) => {
	const t = q.atom(Tag)
	const i = q.atomOn(Item, (m) => m.on("id", t.item))
	q.select(g.eq(t.tag, q.param("tag", g.str.bytes(32))))
	return { id: i.id, title: i.title }
})

/** Tags items. */
export const tagItems = Web.updateProgram(
	"tagItems",
	"call",
	(u) => [u.insert(Tag).fromInput("tags")],
	[]
)

export const Visitor = Web.principal("visitor", [], [itemsByTag], [tagItems], [], [], [])
export const visitorReadsItems = Web.readPolicy(Visitor, Item, ["id", "title"], g.allTuples)
export const visitorReadsTags = Web.readPolicy(Visitor, Tag, ["item", "tag"], g.allTuples)
export const visitorTags = Web.insertPolicy(Visitor, Tag, g.allTuples)
export const Site = Web.loginRole("site", [Visitor], 10, 1_000)
