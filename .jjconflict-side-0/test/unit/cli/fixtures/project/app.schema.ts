/** The command line tests' schema module: one installation, two base relations and an inclusion dependency. */

<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import * as g from "@bjornpagen/grizzle-schema"

export const Shop = g.schema("Shop")
export const ItemId = Shop.refinement("ItemId", g.str.bytes(64))
export const Item = Shop.relation("Item", { id: ItemId, title: g.str.bytes(200) }, ["id"])
export const Tag = Shop.relation("Tag", { item: ItemId, tag: g.str.bytes(40) }, ["item", "tag"])
export const tagged = Shop.inclusion("tagged", "hidden", g.cols(Tag, "item"), g.cols(Item, "id"))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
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
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
