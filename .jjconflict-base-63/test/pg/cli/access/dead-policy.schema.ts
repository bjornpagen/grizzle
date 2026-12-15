/**
 * A dead policy (test/pg/cli/access.test.ts): `browser` serves itemTitles, which reads Item alone, and holds a policy
 * over Tag too, a relation no program it serves touches; the engine refuses it at the policy (GZ0718 DeadPolicy).
 */

import * as g from "@bjornpagen/grizzle/schema"

const ItemId = g.refinement("ItemId", g.str.bytes(64))
const Item = g.relation("Item", { id: ItemId, title: g.str.bytes(200) }, (i) => [i.id])
const Tag = g.relation("Tag", { item: ItemId, tag: g.str.bytes(32) }, (t) => [t.item, t.tag])

export const Dead = g.schema("Dead", [Item, Tag], [])

/** Every item's id and title. */
export const itemTitles = g
	.query("itemTitles", Dead)
	.scans(Item)
	.rule((r) => {
		const { i } = r.vars({ i: Item })
		return r.atom(Item, { id: i.id, title: i.title }).project({ id: i.id, title: i.title })
	})

export const browser = g.principal(
	"browser",
	Dead,
	[],
	[itemTitles],
	[],
	[],
	[],
	[g.policy(Item, g.allTuples), g.policy(Tag, g.allTuples)],
	[],
	[]
)
export const app = g.loginRole("app", Dead, [browser], 4, 2_000)
