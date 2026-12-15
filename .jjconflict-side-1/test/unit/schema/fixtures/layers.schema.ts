/** A schema of three layers, a fixture of the description tests: identifiers, the callers' claims, and items over both. */

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import * as g from "@bjornpagen/grizzle-schema"
import { regex } from "arkregex"

export const Ids = g.schema("Ids")
export const Auth = g.layer("Auth", Ids)
export const Shop = g.layer("Shop", Ids, Auth)

export const BuyerId = Ids.refinement("BuyerId", g.str.matching(regex("^u_[0-9a-z]{1,32}$", "u")))
export const BuyerSession = Auth.claims("BuyerSession", { sub: BuyerId }, g.claimsFrom.token)

/** An order, keyed by its id, read by its buyer: the layer reads its bases' refinement and claims. */
export const Order = Shop.relation("Order", { id: g.int8, buyer: BuyerId }, ["id"])
/** A receipt whose digest the schema states: a computed attribute of an engine-typed expression (compute, field). */
export const Receipt = Shop.relation(
	"Receipt",
	{
		id: g.int8,
		buyer: BuyerId,
		digest: g.computed(g.sha256, (row) =>
			g.compute("framedSha256", row.field("id"), row.field("buyer"))
		),
		echo: g.computed(g.int8, (row) => row.field("id"))
	},
	["id"]
)
export const myOrders = Shop.query("myOrders", (q) => {
	const o = q.atomOn(Order, (m) => m.on("buyer", q.claim(BuyerSession, "sub")))
	return { id: o.id }
})
export const Buyer = Shop.principal("buyer", [BuyerSession], [myOrders], [], [], [])
export const buyerReadsOrders = Shop.readPolicy(Buyer, Order, ["id", "buyer"], g.allTuples)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
	g.withComputed({ id: g.int8, buyer: BuyerId, at: g.transactionTime(g.timestamp) }, (r) => ({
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
export const buyer = g.principal(
	"buyer",
	Shop,
	[BuyerSession],
	[myOrders],
	[],
	[],
	[],
	[g.policy(Order, g.allTuples)],
	[],
	[]
)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
