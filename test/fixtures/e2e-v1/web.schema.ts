/** The first end-to-end schema of grizzle v2: two base relations, an inclusion dependency, a query, an update program, a principal, its policies and a login role; no flow, no pattern. */

import * as g from "@bjornpagen/grizzle/schema"

const ItemId = g.refinement("ItemId", g.str.bytes(64))
const Item = g.relation("Item", { id: ItemId, title: g.str.bytes(200) }, (i) => [i.id])
const Tag = g.relation("Tag", { item: ItemId, tag: g.str.bytes(32) }, (t) => [t.item, t.tag])
const taggedItem = g.inclusion(
	"taggedItem",
	g.hidden,
	g.on(Tag, (t) => [t.item]),
	g.on(Item, (i) => [i.id])
)

export const Web = g.schema("Web", [Item, Tag], [taggedItem])

/** The items carrying one tag. */
export const itemsByTag = g
	.query("itemsByTag", Web)
	.params({ tag: g.str.bytes(32) })
	.rule((r, p) => {
		const { t, i } = r.vars({ t: Tag, i: Item })
		return r
			.atom(Tag, { item: t.item, tag: t.tag })
			.atom(Item, { id: t.item, title: i.title })
			.select(g.eq(t.tag, p.tag))
			.project({ id: t.item, title: i.title })
	})

/** Tags items. */
export const tagItems = g.updateProgram(
	"tagItems",
	Web,
	g.call,
	g
		.transition(Web)
		.params({ tags: g.tuplesOf(Tag) })
		.changes((u, p) => [u.insert(Tag, p.tags)]),
	[],
	[],
	() => []
)

export const visitor = g.principal("visitor", Web, [], [itemsByTag], [tagItems], [], [])
export const policies = [
	g.readPolicy(visitor, Item, (i) => [i.id, i.title], g.allTuples),
	g.readPolicy(visitor, Tag, (t) => [t.item, t.tag], g.allTuples),
	g.insertPolicy(visitor, Tag, g.allTuples)
]
export const site = g.loginRole("site", Web, [visitor], 10, 1_000)
