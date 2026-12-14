/**
 * The end-to-end consumer's schema, version 2, migrated over a populated version 1: Product, products and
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
	[],
	[products, reviewsOf],
	[addProducts, addReviews],
	[],
	[]
)
export const policies = [
	g.readPolicy(clerk, Product, (p) => [p.sku, p.name], g.allTuples),
	g.insertPolicy(clerk, Product, g.allTuples),
	g.readPolicy(clerk, Review, (r) => [r.sku, r.author, r.body], g.allTuples),
	g.insertPolicy(clerk, Review, g.allTuples)
]
export const till = g.loginRole("till", Shop, [clerk], 10, 1_000)
