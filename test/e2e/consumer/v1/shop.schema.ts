/** The end-to-end consumer's schema, version 1: one keyed relation, one read, one write, one principal and its login. */

import * as g from "@bjornpagen/grizzle-schema"

export const Shop = g.schema("Shop")

export const Sku = Shop.refinement("Sku", g.str.bytes(32))
export const Product = Shop.relation(
	g.noLockGroup,
	"Product",
	{ sku: Sku, name: g.str.bytes(120) },
	["sku"]
)

/** Every product. */
export const products = Shop.query("products", (q) => {
	const p = q.atom(Product)
	return { sku: p.sku, name: p.name }
})

/** Adds products; a product whose sku is taken is refused by Product's key. */
export const addProducts = Shop.updateProgram("addProducts", "call", (u) => [
	u.insert(Product).fromInput("products")
])

export const Clerk = Shop.principal("clerk", "anonymous", [products], [addProducts], [], [])
export const clerkReadsProducts = Shop.readPolicy(Clerk, Product, ["sku", "name"], g.allTuples)
export const clerkAddsProducts = Shop.insertPolicy(Clerk, Product, g.allTuples)
export const Till = Shop.loginRole("till", [Clerk], 10, 1_000)
