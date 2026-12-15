/** The end-to-end consumer's schema, version 1: one keyed relation, one read, one write, one principal and its login. */

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import * as g from "@bjornpagen/grizzle-schema"

export const Shop = g.schema("Shop")

export const Sku = Shop.refinement("Sku", g.str.bytes(32))
export const Product = Shop.relation("Product", { sku: Sku, name: g.str.bytes(120) }, ["sku"])

/** Every product. */
export const products = Shop.query("products", (q) => {
	const p = q.atom(Product)
	return { sku: p.sku, name: p.name }
})

/** Adds products; a product whose sku is taken is refused by Product's key. */
export const addProducts = Shop.updateProgram(
	"addProducts",
	"call",
	(u) => [u.insert(Product).fromInput("products")],
	[]
)

export const Clerk = Shop.principal("clerk", [], [products], [addProducts], [], [])
export const clerkReadsProducts = Shop.readPolicy(Clerk, Product, ["sku", "name"], g.allTuples)
export const clerkAddsProducts = Shop.insertPolicy(Clerk, Product, g.allTuples)
export const Till = Shop.loginRole("till", [Clerk], 10, 1_000)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

export const clerk = g.principal(
	"clerk",
	Shop,
	[],
	[products],
	[addProducts],
	[],
	[],
	[g.policy(Product, g.allTuples)],
	[],
	[]
)
export const till = g.loginRole("till", Shop, [clerk], 10, 1_000)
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
