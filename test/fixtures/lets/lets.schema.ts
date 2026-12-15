/**
 * An update program's let read by two changes (lane N-LET): `release` binds its transition's relation parameter `held`
 * to the query `heldBy`, so `held` is a let of the program, evaluated once at the call's start; one change inserts
 * each held item's release, reading the let joined to the item's shelf, and the other inserts each held item's
 * receipt, reading the let alone; its read-back `released` reads the let after the changes, joined to the releases.
 * The let's relation `Holding` is read by the let alone, so a write function that evaluates it once reads `Holding`
 * in one statement, its read-back included.
 */

import * as g from "@bjornpagen/grizzle/schema"

const Holding = g.relation(
	"Holding",
	{
		holder: g.int8,
		item: g.int8
	},
	(h) => [h.holder, h.item]
)
const Item = g.relation(
	"Item",
	{
		item: g.int8,
		shelf: g.int8
	},
	(i) => [i.item]
)
const Release = g.relation(
	"Release",
	{
		item: g.int8,
		shelf: g.int8,
		holder: g.int8
	},
	(r) => [r.item, r.holder]
)
const Receipt = g.relation(
	"Receipt",
	{
		holder: g.int8,
		item: g.int8
	},
	(r) => [r.holder, r.item]
)

export const Lets = g.schema("Lets", [Holding, Item, Release, Receipt], [])

/** The items a holder holds. */
export const heldBy = g
	.query("heldBy", Lets)
	.params({ holder: g.int8 })
	.rule((r, p) => {
		const { h } = r.vars({ h: Holding })
		return r.atom(Holding, { holder: p.holder, item: h.item }).project({ item: h.item })
	})

/** The release of each held item, at its shelf, and the holder's receipt of it. */
const releaseOf = g
	.transition(Lets)
	.params({ held: g.relationParam({ item: g.int8 }), holder: g.int8 })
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
		}),
		u.readBack("released", (q) =>
			q.rule((r) => {
				const { h, x } = r.vars({ h: p.held, x: Release })
				return r
					.atom(p.held, { item: h.item })
					.atom(Release, { item: h.item, shelf: x.shelf, holder: p.holder })
					.project({ item: h.item, shelf: x.shelf })
			})
		)
	])

/** Releases every item a holder holds, reading what it holds once. */
export const release = g.updateProgram(
	"release",
	Lets,
	g.call,
	releaseOf.bind({ held: heldBy }),
	[],
	[],
	() => []
)

/** The holder's receipt of each held item. */
const receiptOf = g
	.transition(Lets)
	.params({ held: g.relationParam({ item: g.int8 }), holder: g.int8 })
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
export const holdThenReceive = g.updateProgram(
	"holdThenReceive",
	Lets,
	g.call,
	g.sequential(
		g
			.transition(Lets)
			.params({ holdings: g.tuplesOf(Holding) })
			.changes((u, p) => [u.insert(Holding, p.holdings)]),
		receiptOf.bind({ held: heldBy })
	),
	[],
	[],
	() => []
)

/** Stocks items and holdings. */
export const stock = g.updateProgram(
	"stock",
	Lets,
	g.call,
	g
		.transition(Lets)
		.params({ items: g.tuplesOf(Item), holdings: g.tuplesOf(Holding) })
		.changes((u, p) => [u.insert(Item, p.items), u.insert(Holding, p.holdings)]),
	[],
	[],
	() => []
)

export const clerk = g.principal(
	"clerk",
	Lets,
	[],
	[heldBy],
	[release, stock, holdThenReceive],
	[],
	[],
	[
		g.policy(Holding, g.allTuples),
		g.policy(Item, g.allTuples),
		g.policy(Release, g.allTuples),
		g.policy(Receipt, g.allTuples)
	],
	[],
	[]
)
export const desk = g.loginRole("desk", Lets, [clerk], 4, 1_000)
