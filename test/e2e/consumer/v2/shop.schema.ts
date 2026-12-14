/**
 * The end-to-end consumer's schema, version 2, migrated over a populated version 1: Product, products and
 * addProducts unchanged, and a new relation Review with its inclusion into Product, its read and its write.
 */

import * as g from "@bjornpagen/grizzle-schema"

export const Shop = g.schema("Shop")

export const Sku = Shop.refinement("Sku", g.str.bytes(32))
export const Product = Shop.relation(
	g.noLockGroup,
	"Product",
	{ sku: Sku, name: g.str.bytes(120) },
	["sku"]
)
export const Review = Shop.relation(
	g.noLockGroup,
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
export const addProducts = Shop.updateProgram("addProducts", "call", (u) => [
	u.insert(Product).fromInput("products")
])

/** Adds reviews; a review of no product is refused by reviewedProduct. */
export const addReviews = Shop.updateProgram("addReviews", "call", (u) => [
	u.insert(Review).fromInput("reviews")
])

export const Clerk = Shop.principal(
	"clerk",
	"anonymous",
	[products, reviewsOf],
	[addProducts, addReviews],
	[],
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
