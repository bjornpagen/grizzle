/**
 * An opened layer beside a scope (test/pg/cli/access.test.ts): a content layer, Catalog, and a learner layer over it,
 * Ledger, whose Answer holds the scope's refinement. `learner`, scoped by its session's subject, opens Catalog: it reads
 * every item's title (itemTitles) at every tuple, and its own answers (myAnswers) only in its own rows.
 */

import * as g from "@bjornpagen/grizzle/schema"

const ItemId = g.refinement("ItemId", g.str.bytes(64))
const LearnerId = g.refinement("LearnerId", g.str.bytes(64))
const Item = g.relation("Item", { id: ItemId, title: g.str.bytes(200), cost: g.int8 }, (i) => [
	i.id
])
const Tag = g.relation("Tag", { item: ItemId, tag: g.str.bytes(32) }, (t) => [t.item, t.tag])

export const Catalog = g.schema("Catalog", [Item, Tag], [])

const Session = g.claims("Session", { sub: LearnerId }, g.fromToken)
const Answer = g.relation(
	"Answer",
	{ child: LearnerId, item: ItemId, value: g.str.bytes(64) },
	(a) => [a.child, a.item]
)

export const Ledger = g.layer("Ledger", [Catalog], [Answer], [Session])

/** Every item's id and title. */
export const itemTitles = g
	.query("itemTitles", Ledger)
	.scans(Item)
	.rule((r) => {
		const { i } = r.vars({ i: Item })
		return r.atom(Item, { id: i.id, title: i.title }).project({ id: i.id, title: i.title })
	})

/** The learner's own answers. */
export const myAnswers = g.query("myAnswers", Ledger).rule((r) => {
	const { a } = r.vars({ a: Answer })
	return r
		.atom(Answer, { child: Session.claim.sub, item: a.item, value: a.value })
		.project({ item: a.item, value: a.value })
})

export const learner = g.principal(
	"learner",
	Ledger,
	[Session],
	[myAnswers, itemTitles],
	[],
	[],
	[],
	[],
	[g.scope(LearnerId, Session, "sub")],
	[Catalog]
)
export const app = g.loginRole("app", Ledger, [learner], 4, 2_000)
