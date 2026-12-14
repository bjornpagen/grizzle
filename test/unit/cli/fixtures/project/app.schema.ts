/** The command line tests' schema module: one installation, two base relations and an inclusion dependency. */

import * as g from "@bjornpagen/grizzle-schema"

export const Shop = g.schema("Shop")
export const ItemId = Shop.refinement("ItemId", g.str.bytes(64))
export const Item = Shop.relation(g.noLockGroup, "Item", { id: ItemId, title: g.str.bytes(200) }, [
	"id"
])
export const Tag = Shop.relation(g.noLockGroup, "Tag", { item: ItemId, tag: g.str.bytes(40) }, [
	"item",
	"tag"
])
export const tagged = Shop.inclusion("tagged", "hidden", g.cols(Tag, "item"), g.cols(Item, "id"))
