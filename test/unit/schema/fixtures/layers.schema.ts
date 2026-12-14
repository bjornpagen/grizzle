/** A schema of three layers, a fixture of the description tests: identifiers, the callers' claims, and items over both. */

import * as g from "@bjornpagen/grizzle/schema"

const BuyerId = g.refinement("BuyerId", g.str.matching(g.regex("^u_[0-9a-z]{1,32}$")))

export const Ids = g.schema("Ids", [], [])

const BuyerSession = g.claims("BuyerSession", { sub: BuyerId }, g.fromToken)

export const Auth = g.layer("Auth", [Ids], [], [BuyerSession])

/** An order, keyed by its id, read by its buyer: the layer reads its bases' refinement and claims. */
const Order = g.relation("Order", { id: g.int8, buyer: BuyerId }, (o) => [o.id])
/** A buyer's lock group, and an insert-only note on its clock: the note's stamps share the buyer's head. */
const BuyerGroup = g.lockGroup("BuyerGroup", { buyer: BuyerId }, g.anyFirstInsert, g.keyed, g.kept)
const BuyerNote = g.relationUnder(
	BuyerGroup,
	"BuyerNote",
	{ buyer: BuyerId, note: g.str.bytes(64) },
	(n) => [n.buyer, n.note]
)
/**
 * A receipt whose digest the schema states: computed attributes over its stored attributes; its commit time is the
 * transaction time, a timestamp by the builder's own type.
 */
const Receipt = g.relation(
	"Receipt",
	g.withComputed({ id: g.int8, buyer: BuyerId, at: g.transactionTime }, (r) => ({
		digest: g.computed(g.sha256, g.framedSha256(r.id, r.buyer)),
		echo: g.computed(g.int8, r.id)
	})),
	(r) => [r.id]
)
/** An allowance, granted or waived; an assignment states its kind's tag beside it (g.sumTag over a stored attribute, a value of AllowanceKind). */
const AllowanceKind = g.unorderedEnumeration("AllowanceKind", ["granted", "waived"])
const Allowance = g.sum(
	"Allowance",
	AllowanceKind,
	{
		granted: { amount: g.int8 },
		waived: { amount: g.int8 }
	},
	{ granted: g.noCheck, waived: g.noCheck }
)
const Assignment = g.relation(
	"Assignment",
	g.withComputed({ id: g.int8, allowance: Allowance }, (a) => ({
		kind: g.computed(AllowanceKind.one, g.sumTag(a.allowance))
	})),
	(a) => [a.id]
)

export const Shop = g.layer(
	"Shop",
	[Ids, Auth],
	[Order, BuyerNote, Receipt, Assignment],
	[BuyerGroup]
)

export const myOrders = g.query("myOrders", Shop).rule((r) => {
	const { o } = r.vars({ o: Order })
	return r.atom(Order, { buyer: BuyerSession.claim.sub, id: o.id }).project({ id: o.id })
})
/** A watch over myOrders: its readers re-read it at most every half second. */
export const myOrdersWatch = g.watch("myOrdersWatch", myOrders, 500)
export const buyer = g.principal("buyer", Shop, [BuyerSession], [myOrders], [], [], [])
export const buyerReadsOrders = g.readPolicy(buyer, Order, (o) => [o.id, o.buyer], g.allTuples)
