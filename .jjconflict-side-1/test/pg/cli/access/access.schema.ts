/**
 * Derived least privilege (test/pg/cli/access.test.ts): one content layer, Catalog, and two principals opening it. Each
 * principal's roles hold exactly what the programs it serves touch:
 *
 * - `browser` reads Item's id and title (itemTitles): its read role selects those two columns and nothing else;
 * - `tagger` inserts Tags (tagItems): its writer role inserts Tag's columns and nothing else.
 */

import * as g from "@bjornpagen/grizzle/schema"

const ItemId = g.refinement("ItemId", g.str.bytes(64))
const Item = g.relation("Item", { id: ItemId, title: g.str.bytes(200), cost: g.int8 }, (i) => [
	i.id
])
const Tag = g.relation("Tag", { item: ItemId, tag: g.str.bytes(32) }, (t) => [t.item, t.tag])

export const Catalog = g.schema("Catalog", [Item, Tag], [])

/** Every item's id and title. */
export const itemTitles = g
	.query("itemTitles", Catalog)
	.scans(Item)
	.rule((r) => {
		const { i } = r.vars({ i: Item })
		return r.atom(Item, { id: i.id, title: i.title }).project({ id: i.id, title: i.title })
	})

/** Tags items. */
export const tagItems = g.updateProgram(
	"tagItems",
	Catalog,
	g.call,
	g
		.transition(Catalog)
		.params({ tags: g.tuplesOf(Tag) })
		.changes((u, p) => [u.insert(Tag, p.tags)]),
	[],
	[],
	() => []
)

export const browser = g.principal(
	"browser",
	Catalog,
	[],
	[itemTitles],
	[],
	[],
	[],
	[],
	[],
	[Catalog]
)
export const tagger = g.principal("tagger", Catalog, [], [], [tagItems], [], [], [], [], [Catalog])
export const app = g.loginRole("app", Catalog, [browser, tagger], 4, 2_000)
