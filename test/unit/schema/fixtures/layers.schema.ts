/** A schema of three layers, a fixture of the description tests: identifiers, the callers' claims, and items over both. */

import * as g from "@bjornpagen/grizzle-schema"
import { regex } from "arkregex"

export const Ids = g.schema("Ids")
export const Auth = g.layer("Auth", Ids)
export const Shop = g.layer("Shop", Ids, Auth)

export const BuyerId = Ids.refinement("BuyerId", g.str.matching(regex("^u_[0-9a-z]{1,32}$", "u")))
export const BuyerSession = Auth.claims("BuyerSession", { sub: BuyerId }, g.claimsFrom.token)

/** An order, keyed by its id, read by its buyer: the layer reads its bases' refinement and claims. */
export const Order = Shop.relation("Order", { id: g.int8, buyer: BuyerId }, ["id"])
/** A buyer's lock group, and an insert-only note on its clock: the note's stamps share the buyer's head. */
export const BuyerGroup = Shop.lockGroup("BuyerGroup", { buyer: BuyerId }, "any", "keyed")
export const BuyerNote = Shop.relationUnder(
	BuyerGroup,
	"BuyerNote",
	{ buyer: BuyerId, note: g.str.bytes(64) },
	["buyer", "note"]
)
/**
 * A receipt whose digest the schema states: a computed attribute of an engine-typed expression (compute, field); its
 * commit time is the transaction time, a timestamp by the builder's own type.
 */
export const Receipt = Shop.relation(
	"Receipt",
	{
		id: g.int8,
		buyer: BuyerId,
		digest: g.computed(g.sha256, (row) =>
			g.compute("framedSha256", row.field("id"), row.field("buyer"))
		),
		echo: g.computed(g.int8, (row) => row.field("id")),
		at: g.transactionTime
	},
	["id"]
)
/** An allowance, granted or waived; an assignment states its kind's tag beside it (g.sumTag over a field). */
export const Allowance = Shop.sum("Allowance", {
	granted: { amount: g.int8 },
	waived: { amount: g.int8 }
})
export const Assignment = Shop.relation(
	"Assignment",
	{
		id: g.int8,
		allowance: Allowance,
		kind: g.computed(g.str.bytes(16), (row) => g.sumTag(row.field("allowance")))
	},
	["id"]
)
export const myOrders = Shop.query("myOrders", (q) => {
	const o = q.atomOn(Order, (m) => m.on("buyer", q.claim(BuyerSession, "sub")))
	return { id: o.id }
})
/** A watch over myOrders: its readers re-read it at most every half second. */
export const myOrdersWatch = Shop.watch("myOrdersWatch", myOrders, 500)
export const Buyer = Shop.principal("buyer", [BuyerSession], [myOrders], [], [], [])
export const buyerReadsOrders = Shop.readPolicy(Buyer, Order, ["id", "buyer"], g.allTuples)
