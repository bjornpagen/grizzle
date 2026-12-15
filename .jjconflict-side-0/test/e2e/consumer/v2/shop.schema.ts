/**
 * The end-to-end consumer's schema, version 2, migrated over a populated version 1: Product, products and
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * addProducts unchanged, and a new relation Review with its inclusion into Product, its read and its write.
 */

import * as g from "@bjornpagen/grizzle-schema"

export const Shop = g.schema("Shop")

export const Sku = Shop.refinement("Sku", g.str.bytes(32))
export const Product = Shop.relation("Product", { sku: Sku, name: g.str.bytes(120) }, ["sku"])
export const Review = Shop.relation(
	"Review",
	{ sku: Sku, author: g.str.bytes(64), body: g.str.bytes(400) },
	["sku", "author"]
)
export const reviewedProduct = Shop.inclusion(
	"reviewedProduct",
	"hidden",
	g.cols(Review, "sku"),
	g.cols(Product, "sku")
)

/** Every product. */
export const products = Shop.query("products", (q) => {
	const p = q.atom(Product)
	return { sku: p.sku, name: p.name }
})

/** The reviews of one product. */
export const reviewsOf = Shop.query("reviewsOf", (q) => {
	const r = q.atom(Review)
	q.select(g.eq(r.sku, q.param("sku", Sku)))
	return { author: r.author, body: r.body }
})

/** Adds products; a product whose sku is taken is refused by Product's key. */
export const addProducts = Shop.updateProgram(
	"addProducts",
	"call",
	(u) => [u.insert(Product).fromInput("products")],
	[]
)

/** Adds reviews; a review of no product is refused by reviewedProduct. */
export const addReviews = Shop.updateProgram(
	"addReviews",
	"call",
	(u) => [u.insert(Review).fromInput("reviews")],
	[]
)

export const Clerk = Shop.principal(
	"clerk",
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * addProducts unchanged, and a new relation Review with its inclusion into Product, its read and its write. A review's
 * author, a text of its key, is bounded beside the key's other field (`g.keyTextBytes([Sku])`): the engine sizes it,
 * and a write of a longer author is refused when its call is admitted.
 */

import * as g from "@bjornpagen/grizzle/schema"

const Sku = g.refinement("Sku", g.str.bytes(32))
const Product = g.relation("Product", { sku: Sku, name: g.str.bytes(120) }, (p) => [p.sku])
const Review = g.relation(
	"Review",
	{ sku: Sku, author: g.str.bytes(g.keyTextBytes([Sku])), body: g.str.bytes(400) },
	(r) => [r.sku, r.author]
)
const reviewedProduct = g.inclusion(
	"reviewedProduct",
	g.hidden,
	g.on(Review, (r) => [r.sku]),
	g.on(Product, (p) => [p.sku])
)

export const Shop = g.schema("Shop", [Product, Review], [reviewedProduct])

/** Every product. */
export const products = g.query("products", Shop).rule((r) => {
	const { p } = r.vars({ p: Product })
	return r.atom(Product, { sku: p.sku, name: p.name }).project({ sku: p.sku, name: p.name })
})

/** The reviews of one product. */
export const reviewsOf = g
	.query("reviewsOf", Shop)
	.params({ sku: Sku })
	.rule((r, p) => {
		const { v } = r.vars({ v: Review })
		return r
			.atom(Review, { sku: v.sku, author: v.author, body: v.body })
			.select(g.eq(v.sku, p.sku))
			.project({ author: v.author, body: v.body })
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

/** Adds reviews; a review of no product is refused by reviewedProduct. */
export const addReviews = g.updateProgram(
	"addReviews",
	Shop,
	g.call,
	g
		.transition(Shop)
		.params({ reviews: g.tuplesOf(Review) })
		.changes((u, p) => [u.insert(Review, p.reviews)]),
	[],
	[],
	() => []
)

export const clerk = g.principal(
	"clerk",
	Shop,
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
	[],
	[products, reviewsOf],
	[addProducts, addReviews],
	[],
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	[]
)
export const clerkReadsProducts = Shop.readPolicy(Clerk, Product, ["sku", "name"], g.allTuples)
export const clerkAddsProducts = Shop.insertPolicy(Clerk, Product, g.allTuples)
export const clerkReadsReviews = Shop.readPolicy(
	Clerk,
	Review,
	["sku", "author", "body"],
	g.allTuples
)
export const clerkAddsReviews = Shop.insertPolicy(Clerk, Review, g.allTuples)
export const Till = Shop.loginRole("till", [Clerk], 10, 1_000)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	[],
	[g.policy(Product, g.allTuples), g.policy(Review, g.allTuples)],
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
