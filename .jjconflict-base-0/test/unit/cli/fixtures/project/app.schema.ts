/** The command line tests' schema module: one installation, two base relations and an inclusion dependency. */

import * as g from "@bjornpagen/grizzle/schema"

const ItemId = g.refinement("ItemId", g.str.bytes(64))
const Item = g.relation("Item", { id: ItemId, title: g.str.bytes(200) }, (i) => [i.id])
const Tag = g.relation("Tag", { item: ItemId, tag: g.str.bytes(40) }, (t) => [t.item, t.tag])
const tagged = g.inclusion(
	"tagged",
	g.hidden,
	g.on(Tag, (t) => [t.item]),
	g.on(Item, (i) => [i.id])
)

export const Shop = g.schema("Shop", [Item, Tag], [tagged])
