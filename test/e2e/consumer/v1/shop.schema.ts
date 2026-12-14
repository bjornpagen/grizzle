/** The end-to-end consumer's schema, version 1: one keyed relation, one read, one write, one principal and its login. */

import * as g from "@bjornpagen/grizzle/schema"

const Sku = g.refinement("Sku", g.str.bytes(32))
const Product = g.relation("Product", { sku: Sku, name: g.str.bytes(120) }, (p) => [p.sku])

export const Shop = g.schema("Shop", [Product], [])

/** Every product. */
export const products = g.query("products", Shop).rule((r) => {
	const { p } = r.vars({ p: Product })
	return r.atom(Product, { sku: p.sku, name: p.name }).project({ sku: p.sku, name: p.name })
})

/** Adds products; a product whose sku is taken is refused by Product's key. */
export const addProducts = g.updateProgram(
	"addProducts",
	Shop,
	g.call,
	g
		.transition(Shop)
		.params({ products: g.tuplesOf(Product) })
		.changes((u, p) => [u.insert(Product, p.products)]),
	[],
	[],
	() => []
)

export const clerk = g.principal("clerk", Shop, [], [products], [addProducts], [], [])
export const policies = [
	g.readPolicy(clerk, Product, (p) => [p.sku, p.name], g.allTuples),
	g.insertPolicy(clerk, Product, g.allTuples)
]
export const till = g.loginRole("till", Shop, [clerk], 10, 1_000)
