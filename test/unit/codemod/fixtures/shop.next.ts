/** A shop: products, their stock and the orders placed for them. */

import * as g from "@bjornpagen/grizzle/schema"

const Sku = g.str.matching(g.regex("^[A-Z0-9]{3,12}$"))
const Kind = g.unorderedEnumeration("Kind", ["book", "toy"])

export const Product = g.relation(
	"Product",
	{ sku: Sku, name: g.str.bytes(120), kind: Kind.one, price: g.int8 },
	(r) => [r.sku]
)
const ProductLockGroup = g.lockGroup("Product", { sku: Sku }, g.anyFirstInsert, g.keyed, g.kept)

export const Stock = g.mutable(ProductLockGroup, "Stock", { sku: Sku, count: g.natural }, (r) => [r.sku])
export const Order = g.relation("Order", { sku: Sku, at: g.natural }, (r) => [r.sku, r.at])
export const Discontinued = g.relation("Discontinued", { sku: Sku }, (r) => [r.sku])

export const Shop = g.schema(
	"shop",
	[Product, Stock, Order, Discontinued],
	[
		ProductLockGroup,
		// source: the catalog
		g.inclusion("stockedProduct", g.hidden, g.on(Stock, (x) => [x.sku]), g.on(Product, (x) => [x.sku])),
		g.inclusion("Order_sku_pred_at_in_Order_sku_at", g.hidden, g.on(Order, (x) => [x.sku, g.pred(x.at)]), g.on(Order, (x) => [x.sku, x.at])),
		g.key("Product_name_key", g.hidden, g.on(Product, (x) => [x.name])),
		g.tupleConstraint("PricePositive", g.hidden, Product, (p) => g.gt(p.price, 0n)),
		g.tupleConstraint("PriceBounded", g.hidden, Product, (p) => g.le(p.price, g.numeric.of(g.Decimal.fromText("9.5")))),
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

/** Every product, read once, with its name's digest. */
export const products = g.query("products", Shop).rule((r) => {
		const { sku, name, price } = r.vars({ product: Product }).product
		return r.atom(Product, { sku, name, price }).project({
			sku,
			name,
			digest: g.sha256Of(name)
		})
	})

/** Places the caller's orders and restocks a product as another stands, answering with its stock. */
export const placeOrders = g.updateProgram("placeOrders", Shop, g.call, g.transition(Shop).params({ order: g.tuplesOf(Order), like: Sku }).changes((u, p) => [u.insert(Order, p.order), u.update(Stock,
		(r, p) => {
			const { sku, count } = r.vars({ stock: Stock }).stock
			return r.atom(Stock, { sku: p.like, count }).atom(Stock, { sku }).project({ sku, count })
		}
	), u.readBack("stock", (q) => q.rule((r) => {
			const { sku, count } = r.vars({ stock: Stock }).stock
			return r.atom(Stock, { sku, count }).project({ sku, count })
		})
	)]), [], [], () => [])

/** A read built by a factory, named where it is called. */
const stockOf = (queryName: string) =>
	g.query(queryName, Shop).rule((r) => {
		const { sku, count } = r.vars({ stock: Stock }).stock
		return r.atom(Stock, { sku, count }).project({ sku, count })
	})
export const stockNow = stockOf("stockNow")

/** A child read an attachment names: a read of its own, bound to the parent attributes it reads. */
const ordersOf = g.query("ordersOf", Shop).params({ sku: Product.heading.sku }).rule((r, p) => {
		const { at } = r.vars({ order: Order }).order
		return r.atom(Order, { sku: p.sku, at }).project({ at })
	})
export const productOrders = g
	.query("productOrders", Shop)
	.rule((r) => {
		const { sku, name } = r.vars({ product: Product }).product
		return r.atom(Product, { sku, name }).project({ sku, name })
	})
	.nest({ orders: (q, o) => q.rule((r) => { const source = ordersOf.bind({ sku: o.sku }); const { row } = r.vars({ row: source }); return r.atom(source, { at: row.at }).project({ at: row.at }) }) }, g.many)

/** A note: a bounded text of a pattern. */
const Note = g.str.matchingWithin(g.regexDotAll("^.+$"), 200)
export const ProductNote = g.relation("ProductNote", { sku: Sku, note: Note }, (r) => [r.sku])

/** A derived relation over a read declared beside it. */
const stocked = g.query("stocked", Shop).rule((r) => {
	const { sku, count } = r.vars({ stock: Stock }).stock
	return r.atom(Stock, { sku, count }).project({ sku, count })
})
export const Stocked = g.derivedRelation("Stocked", (r) => { const source = stocked.bind({}); const { row } = r.vars({ row: source }); return r.atom(source, { sku: row.sku, count: row.count }).project({ sku: row.sku, count: row.count }) })

/** Several reads of one snapshot: a product's stock and its orders. */
export const shelf = g.snapshot("shelf", Shop).params({ sku: Sku }).bodies((q) => ({
	stock: q.rule((r, p) => {
		const { count } = r.vars({ stock: Stock }).stock
		return r.atom(Stock, { sku: p.sku, count }).project({ count })
	}),
	orders: q.rule((r, p) => {
		const { at } = r.vars({ order: Order }).order
		return r.atom(Order, { sku: p.sku, at }).project({ at })
	})
}))

/** The rules of Known, one per arm of its union. */
const KnownRules = g
		.query("KnownRules", Shop)
		.rule((r) => {
			const { sku } = r.vars({ stock: Stock }).stock
			return r.atom(Stock, { sku }).project({ sku })
		})
		.rule((r) => {
			const { sku } = r.vars({ order: Order }).order
			return r.atom(Order, { sku }).project({ sku })
		})

/** A derived relation over a union: every sku stocked or ordered. */
export const Known = g.derivedRelation("Known", (r) => { const source = KnownRules.bind({}); const { row } = r.vars({ row: source }); return r.atom(source, { sku: row.sku }).project({ sku: row.sku }) })

/** A load of the caller's rows of several relations. */
export const loadOrders = g.updateProgram("loadOrders", Shop, g.call, g.transition(Shop).params({ order: g.tuplesOf(Order), discontinued: g.tuplesOf(Discontinued) }).changes((u, p) => [u.insert(Order, p.order), u.insert(Discontinued, p.discontinued)]), [], [], () => [])

/** A child read of the parent row and a constant, its parameter typed by the column it is compared to. */
const ordersAt = g.query("ordersAt", Shop).params({ sku: Product.heading.sku, when: Order.heading.at }).rule((r, p) => {
		const { at } = r.vars({ order: Order }).order
		return r.atom(Order, { sku: p.sku, at }).select(g.ge(at, p.when)).project({ at })
	})
export const productFirstOrders = g
	.query("productFirstOrders", Shop)
	.rule((r) => {
		const { sku, name } = r.vars({ product: Product }).product
		return r.atom(Product, { sku, name }).project({ sku, name })
	})
	.nest({ first: (q, o) => q.rule((r) => { const source = ordersAt.bind({ sku: o.sku, when: Order.heading.at.of(0n) }); const { row } = r.vars({ row: source }); return r.atom(source, { at: row.at }).project({ at: row.at }) }) }, g.many)

/** A read declared beside, with a child: a read of its own over it. */
const listedProducts = g.query("listedProducts", Shop).rule((r) => {
	const { sku, name } = r.vars({ product: Product }).product
	return r.atom(Product, { sku, name }).project({ sku, name })
})
export const listedWithOrders = g.query("listedWithOrders", Shop).rule((r) => { const source = listedProducts.bind({  }); const { row } = r.vars({ row: source }); return r.atom(source, { sku: row.sku, name: row.name }).project({ sku: row.sku, name: row.name }) }).nest({ orders: (q, o) => q.rule((r) => { const source = ordersOf.bind({ sku: o.sku }); const { row } = r.vars({ row: source }); return r.atom(source, { at: row.at }).project({ at: row.at }) }) }, g.many)

/** A sum type: an order's source, a shop or a reseller, its arms the tags of an enumeration. */
const SourceKind = g.unorderedEnumeration("SourceKind", ["shop", "reseller"])
export const OrderSource = g.sum("OrderSource", SourceKind, { shop: {}, reseller: { sku: Sku } }, { shop: g.noCheck, reseller: g.noCheck })

/** A source's host value, a reseller's source made, the shop's tag and every tag. */
export type OrderSourceValue = g.SumValueOf<typeof OrderSource>
export const resold = OrderSource.make.reseller({ sku: "ABC" })
export const shopTag = SourceKind.value.shop
export const sourceTags = SourceKind.values
export type SourceTags = typeof SourceKind.values

/** Change sets composed: a restock beside a discontinuation, then an order of the same call. */
const restock = g.transition(Shop).params({ stock: g.tuplesOf(Stock) }).changes((u, p) => [u.insert(Stock, p.stock)])
const retireOf = () => g.transition(Shop).params({ discontinued: g.tuplesOf(Discontinued) }).changes((u, p) => [u.insert(Discontinued, p.discontinued)])
export const restockAndRetire = g.updateProgram("restockAndRetire", Shop, g.call, g.sequential(
	g.parallel(restock, retireOf()),
	g.transition(Shop).params({ order: g.tuplesOf(Order) }).changes((u, p) => [u.insert(Order, p.order)])
), [], [], () => [])

/** Names past PostgreSQL's 63 bytes: an inclusion whose derived name drops its attributes, then abbreviates to fit. */
export const AdaptivePoolItemPlacementHistory = g.relation("AdaptivePoolItemPlacementHistory", { pkg: Sku, section: Sku }, (r) => [r.pkg, r.section])
export const AdaptiveSectionPlacementRowHistory = g.relation("AdaptiveSectionPlacementRowHistory", { pkg: Sku, section: Sku }, (r) => [r.pkg, r.section])
export const Placements = g.schema(
	"placements",
	[AdaptivePoolItemPlacementHistory, AdaptiveSectionPlacementRowHistory],
	[g.inclusion("APIPH_in_ASPRH", g.hidden, g.on(AdaptivePoolItemPlacementHistory, (x) => [x.pkg, x.section]), g.on(AdaptiveSectionPlacementRowHistory, (x) => [x.pkg, x.section]))]
)

/** A source's digest, by the sum's own SHA-256 image. */
export const sourceDigest = g.sumDigest(resold)

/** A text type of a byte bound and a pattern a const holds, and an empty disjunction and the numeric zero. */
const SKU_PATTERN = "^[A-Z]+$"
const SkuShape = g.pattern(SKU_PATTERN)
export const ShortSku = g.str.matchingWithin(g.regex("^[A-Z]+$"), 12)
export const nothing = g.bool.of(false)
export const none = g.Decimal.zero

/** A change set deleting a read's whole rows: the read's head is its relation's attributes. */
const stockRows = g.query("stockRows", Shop).rule((r) => {
	const row = r.vars({ row: Stock }).row
	return r.atom(Stock, row).project(row)
})
export const clearStock = g.updateProgram("clearStock", Shop, g.call, g.transition(Shop).changes((u) => [u.delete(Stock, (r, p) => { const source = stockRows.bind({  }); const { row } = r.vars({ row: source }); return r.atom(source, { sku: row.sku, count: row.count }).project({ sku: row.sku, count: row.count }) })]), [], [], () => [])
