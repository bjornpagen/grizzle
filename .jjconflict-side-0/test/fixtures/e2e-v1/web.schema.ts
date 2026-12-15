/** The first end-to-end schema of grizzle v2: two base relations, an inclusion dependency, a query, an update program, a principal, its policies and a login role; no flow, no pattern. */

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import * as g from "@bjornpagen/grizzle-schema"

export const Web = g.schema("Web")

export const ItemId = Web.refinement("ItemId", g.str.bytes(64))
export const Item = Web.relation("Item", { id: ItemId, title: g.str.bytes(200) }, ["id"])
export const Tag = Web.relation("Tag", { item: ItemId, tag: g.str.bytes(32) }, ["item", "tag"])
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

export const Visitor = Web.principal("visitor", [], [itemsByTag], [tagItems], [], [])
export const visitorReadsItems = Web.readPolicy(Visitor, Item, ["id", "title"], g.allTuples)
export const visitorReadsTags = Web.readPolicy(Visitor, Tag, ["item", "tag"], g.allTuples)
export const visitorTags = Web.insertPolicy(Visitor, Tag, g.allTuples)
export const Site = Web.loginRole("site", [Visitor], 10, 1_000)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

export const visitor = g.principal(
	"visitor",
	Web,
	[],
	[itemsByTag],
	[tagItems],
	[],
	[],
	[g.policy(Item, g.allTuples), g.policy(Tag, g.allTuples)],
	[],
	[]
)
export const site = g.loginRole("site", Web, [visitor], 10, 1_000)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
