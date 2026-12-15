/**
 * A read outside every policy through a derived relation (test/pg/cli/access.test.ts): `clerk` holds a policy over Item
 * alone and serves a query over Tagged, a derived relation whose body reads Tag; the derived relation's read reaches the
 * proofs as its body, so Tag, neither policied, scoped nor opened, is refused at compile (GZ0702 NoReadPolicy).
 */

import * as g from "@bjornpagen/grizzle/schema"

const ItemId = g.refinement("ItemId", g.str.bytes(64))
const Item = g.relation("Item", { id: ItemId, title: g.str.bytes(200) }, (i) => [i.id])
const Tag = g.relation("Tag", { item: ItemId, tag: g.str.bytes(32) }, (t) => [t.item, t.tag])
/** The items carrying a tag. */
const Tagged = g.derivedRelation("Tagged", (r) => {
	const { t } = r.vars({ t: Tag })
	return r.atom(Tag, { item: t.item, tag: t.tag }).project({ item: t.item })
})

export const BareDerived = g.schema("BareDerived", [Item, Tag, Tagged], [])

/** Every tagged item. */
export const taggedItems = g
	.query("taggedItems", BareDerived)
	.scans(Tagged)
	.rule((r) => {
		const { d } = r.vars({ d: Tagged })
		return r.atom(Tagged, { item: d.item }).project({ item: d.item })
	})

export const clerk = g.principal(
	"clerk",
	BareDerived,
	[],
	[taggedItems],
	[],
	[],
	[],
	[g.policy(Item, g.allTuples)],
	[],
	[]
)
export const app = g.loginRole("app", BareDerived, [clerk], 4, 2_000)
