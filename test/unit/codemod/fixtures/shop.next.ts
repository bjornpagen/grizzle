/** A shop: products, their stock and the orders placed for them. */

import * as g from "@bjornpagen/grizzle-schema"

const Sku = g.str.matching(g.regex("^[A-Z0-9]{3,12}$"))
const Kind = g.unorderedEnumeration("Kind", ["book", "toy"])

export const Product = g.relation(
	"Product",
	{ sku: Sku, name: g.str.bytes(120), kind: Kind.one, price: g.int8 },
	(r) => [r.sku]
)
export const Stock = g.relation("Stock", { sku: Sku, count: g.natural }, (r) => [r.sku])
export const Order = g.relation("Order", { sku: Sku, at: g.natural }, (r) => [r.sku, r.at])
export const Discontinued = g.relation("Discontinued", { sku: Sku }, (r) => [r.sku])

export const Shop = g.schema(
	"Shop",
	[Product, Stock, Order, Discontinued],
	[
		g.inclusion("Stock_sku_in_Product_sku", g.hidden, g.on(Stock, (x) => [x.sku]), g.on(Product, (x) => [x.sku])),
		g.inclusion("Order_sku_pred_at_in_Order_sku_at", g.hidden, g.on(Order, (x) => [x.sku, g.pred(x.at)]), g.on(Order, (x) => [x.sku, x.at])),
		g.key("Product_name_key", g.hidden, g.on(Product, (x) => [x.name])),
		g.tupleConstraint("PricePositive", g.hidden, Product, (p) => g.gt(p.price, 0n)),
		g.inclusion("Discontinued_sku_in_Stock_where_sku", g.hidden, g.on(Discontinued, (x) => [x.sku]), g.on(g.select(Stock, (s) => g.eq(s.count, 0n)), (x) => [x.sku])), g.inclusion("Stock_where_sku_in_Discontinued_sku", g.hidden, g.on(g.select(Stock, (s) => g.eq(s.count, 0n)), (x) => [x.sku]), g.on(Discontinued, (x) => [x.sku]))
	]
)

/** Each product in stock of a kind, cheapest first, with its orders. */
export const inStock = g
	.query("inStock", Shop).params({ kind: Kind.one })
	.rule((r, p) => {
		const { sku, name, price } = r.vars({ product: Product }).product
		const { count } = r.vars({ stock: Stock }).stock
		return r
			.atom(Product, { sku, name, kind: p.kind, price })
			.atom(Stock, { sku, count })
			.select(g.and(g.gt(count, 0n), r.antijoin(Discontinued, { sku })))
			.project({ sku, name, price })
	})
	.nest(
		{ orders: (q, product) =>
			q.rule((r) => {
				const { at } = r.vars({ order: Order }).order
				return r.atom(Order, { sku: product.sku, at }).project({ at })
			}) }, g.many
	)
	.orderBy((h) => [g.asc(h.price), g.desc(h.sku)])
