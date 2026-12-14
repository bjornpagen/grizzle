/**
 * An update program's let read by two changes (lane N-LET): `release` binds its transition's relation parameter `held`
 * to the query `heldBy`, so `held` is a let of the program, evaluated once at the call's start; one change inserts
 * each held item's release, reading the let joined to the item's shelf, and the other inserts each held item's
 * receipt, reading the let alone. The let's relation `Holding` is read by the let alone, so a write function that
 * evaluates it once reads `Holding` in one statement.
 */

import * as gSchema from "@bjornpagen/grizzle/schema"

const Holding = gSchema.relation(
	"Holding",
	{
		holder: gSchema.int8,
		item: gSchema.int8
	},
	(h) => [h.holder, h.item]
)
const Item = gSchema.relation(
	"Item",
	{
		item: gSchema.int8,
		shelf: gSchema.int8
	},
	(i) => [i.item]
)
const Release = gSchema.relation(
	"Release",
	{
		item: gSchema.int8,
		shelf: gSchema.int8,
		holder: gSchema.int8
	},
	(r) => [r.item, r.holder]
)
const Receipt = gSchema.relation(
	"Receipt",
	{
		holder: gSchema.int8,
		item: gSchema.int8
	},
	(r) => [r.holder, r.item]
)

export const Lets = gSchema.schema("Lets", [Holding, Item, Release, Receipt], [])

/** The items a holder holds. */
export const heldBy = gSchema
	.query("heldBy", Lets)
	.params({ holder: gSchema.int8 })
	.rule((r, p) => {
		const { h } = r.vars({ h: Holding })
		return r.atom(Holding, { holder: p.holder, item: h.item }).project({ item: h.item })
	})

/** The release of each held item, at its shelf, and the holder's receipt of it. */
const releaseOf = gSchema
	.transition(Lets)
	.params({ held: gSchema.relationParam({ item: gSchema.int8 }), holder: gSchema.int8 })
	.changes((u, p) => [
		u.insert(Release, (r) => {
			const { h, i } = r.vars({ h: p.held, i: Item })
			return r
				.atom(p.held, { item: h.item })
				.atom(Item, { item: h.item, shelf: i.shelf })
				.project({ item: h.item, shelf: i.shelf, holder: p.holder })
		}),
		u.insert(Receipt, (r) => {
			const { h } = r.vars({ h: p.held })
			return r.atom(p.held, { item: h.item }).project({ holder: p.holder, item: h.item })
		})
	])

/** Releases every item a holder holds, reading what it holds once. */
export const release = gSchema.updateProgram(
	"release",
	Lets,
	gSchema.call,
	releaseOf.bind({ held: heldBy }),
	[],
	[],
	() => []
)

/** The holder's receipt of each held item. */
const receiptOf = gSchema
	.transition(Lets)
	.params({ held: gSchema.relationParam({ item: gSchema.int8 }), holder: gSchema.int8 })
	.changes((u, p) => [
		u.insert(Receipt, (r) => {
			const { h } = r.vars({ h: p.held })
			return r.atom(p.held, { item: h.item }).project({ holder: p.holder, item: h.item })
		})
	])

/**
 * Gives a holder holdings, then receipts of everything it then holds: the let `held` is evaluated at its stratum's
 * start, after the first stratum's holdings are written, so it reads them.
 */
export const holdThenReceive = gSchema.updateProgram(
	"holdThenReceive",
	Lets,
	gSchema.call,
	gSchema.sequential(
		gSchema
			.transition(Lets)
			.params({ holdings: gSchema.tuplesOf(Holding) })
			.changes((u, p) => [u.insert(Holding, p.holdings)]),
		receiptOf.bind({ held: heldBy })
	),
	[],
	[],
	() => []
)

/** Stocks items and holdings. */
export const stock = gSchema.updateProgram(
	"stock",
	Lets,
	gSchema.call,
	gSchema
		.transition(Lets)
		.params({ items: gSchema.tuplesOf(Item), holdings: gSchema.tuplesOf(Holding) })
		.changes((u, p) => [u.insert(Item, p.items), u.insert(Holding, p.holdings)]),
	[],
	[],
	() => []
)

export const clerk = gSchema.principal(
	"clerk",
	Lets,
	[],
	[heldBy],
	[release, stock, holdThenReceive],
	[],
	[],
	[
		gSchema.policy(Holding, gSchema.allTuples),
		gSchema.policy(Item, gSchema.allTuples),
		gSchema.policy(Release, gSchema.allTuples),
		gSchema.policy(Receipt, gSchema.allTuples)
	],
	[],
	[]
)
export const desk = gSchema.loginRole("desk", Lets, [clerk], 4, 1_000)
