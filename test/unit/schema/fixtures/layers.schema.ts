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
export const myOrders = Shop.query("myOrders", (q) => {
	const o = q.atomOn(Order, (m) => m.on("buyer", q.claim(BuyerSession, "sub")))
	return { id: o.id }
})
export const Buyer = Shop.principal("buyer", [BuyerSession], [myOrders], [], [], [])
export const buyerReadsOrders = Shop.readPolicy(Buyer, Order, ["id", "buyer"], g.allTuples)
