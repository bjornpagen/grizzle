/**
 * A read outside every policy (test/pg/cli/access.test.ts): `clerk` holds a policy over Item alone and serves a query
 * joining Item with Tag; Tag is neither policied, scoped nor in an opened layer, so the engine refuses the read at
 * compile (GZ0702 NoReadPolicy), and no table is installed with row security on and no policy for a role granted it.
 */

import * as g from "@bjornpagen/grizzle/schema"

const ItemId = g.refinement("ItemId", g.str.bytes(64))
const Item = g.relation("Item", { id: ItemId, title: g.str.bytes(200) }, (i) => [i.id])
const Tag = g.relation("Tag", { item: ItemId, tag: g.str.bytes(32) }, (t) => [t.item, t.tag])

export const Bare = g.schema("Bare", [Item, Tag], [])

/** Each item's tags, beside its title. */
export const taggedTitles = g
	.query("taggedTitles", Bare)
	.scans(Item)
	.rule((r) => {
		const { i, t } = r.vars({ i: Item, t: Tag })
		return r
			.atom(Item, { id: i.id, title: i.title })
			.atom(Tag, { item: i.id, tag: t.tag })
			.project({ id: i.id, title: i.title, tag: t.tag })
	})

export const clerk = g.principal(
	"clerk",
	Bare,
	[],
	[taggedTitles],
	[],
	[],
	[],
	[g.policy(Item, g.allTuples)],
	[],
	[]
)
export const app = g.loginRole("app", Bare, [clerk], 4, 2_000)
