/** What the property of closed-key.test.ts reads: its fixture, its box and its model. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { closedId, int8 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { closed, relation, schema } from "#compiler/public/schema.ts"
import { fixtureTemplate } from "#test/support/pg/reads/support.ts"

/** The roster every key field is typed by: two handles. */
const tiers = ["Low", "High"] as const
type Tier = (typeof tiers)[number]
const Tier = closed.ordered("Tier", tiers)

/** The fields of a closed relation keyed by one tier, with a payload no read reads. */
const tierFields = Object.freeze({ tier: closedId(Tier), w: closedId(Tier) })

/** The facts at the tiers `at`, each its tier's payload. */
const factsAt = (at: Arr.NonEmptyReadonlyArray<Tier>) => Arr.map(at, (tier) => ({ tier, w: tier }))

/** The facts of each closed relation keyed by one tier: one fact at each handle, and both. */
const held = {
	low: ["Low"],
	high: ["High"],
	both: ["Low", "High"]
} as const satisfies Readonly<Record<string, Arr.NonEmptyReadonlyArray<Tier>>>

const Low = closed.relation("Low", tierFields, ["tier"], factsAt(held.low))
const High = closed.relation("High", tierFields, ["tier"], factsAt(held.high))
const Both = closed.relation("Both", tierFields, ["tier"], factsAt(held.both))

/** A closed relation of one fact keyed by two tiers, (Low, High). */
const pair = { a: "Low", b: "High" } as const
const Pair = closed.relation(
	"Pair",
	{ a: closedId(Tier), b: closedId(Tier), w: closedId(Tier) },
	["a", "b"],
	[{ ...pair, w: "Low" }]
)

/** The items each read matches, each at a tier. */
const Item = relation("Item", { id: int8, tier: closedId(Tier) }, ["id"])
const items = [
	{ id: 1n, tier: "Low" },
	{ id: 2n, tier: "High" }
] as const

export const ClosedKeys = schema("ClosedKeys", [Tier, Low, High, Both, Pair, Item], [])

const programs = Object.freeze({
	load: ChangeSet.empty(ClosedKeys).insert(Item, []),
	/** Every item, matched beside Low at the key the parameter t fixes. */
	low: query(ClosedKeys).rule((r) => {
		const { id, tier } = v(Item, "item")
		return r
			.match(Item, { id, tier })
			.match(Low, { tier: r.param("t", closedId(Tier)) })
			.find({ id })
	}),
	/** Every item, matched beside High at the key the parameter t fixes. */
	high: query(ClosedKeys).rule((r) => {
		const { id, tier } = v(Item, "item")
		return r
			.match(Item, { id, tier })
			.match(High, { tier: r.param("t", closedId(Tier)) })
			.find({ id })
	}),
	/** Every item, matched beside Both at the key the parameter t fixes. */
	both: query(ClosedKeys).rule((r) => {
		const { id, tier } = v(Item, "item")
		return r
			.match(Item, { id, tier })
			.match(Both, { tier: r.param("t", closedId(Tier)) })
			.find({ id })
	}),
	roster: query(ClosedKeys).rule((r) => {
		const { id, tier } = v(Item, "item")
		return r
			.match(Item, { id, tier })
			.match(Tier, { id: r.param("t", closedId(Tier)) })
			.find({ id })
	}),
	pairFirst: query(ClosedKeys).rule((r) => {
		const { id, tier } = v(Item, "item")
		return r
			.match(Item, { id, tier })
			.match(Pair, { a: tier, b: r.param("t", closedId(Tier)) })
			.find({ id })
	}),
	pairSecond: query(ClosedKeys).rule((r) => {
		const { id, tier } = v(Item, "item")
		return r
			.match(Item, { id, tier })
			.match(Pair, { a: r.param("t", closedId(Tier)), b: tier })
			.find({ id })
	})
})

/** The reads a case runs, each a key of a closed relation bound by the parameter t. */
const reads = [
	"low",
	"high",
	"both",
	"roster",
	"pairFirst",
	"pairSecond"
] as const satisfies ReadonlyArray<keyof typeof programs>
type Read = (typeof reads)[number]

/** A case: a read and the parameter's tier. */
export interface Sketch {
	readonly read: Read
	readonly t: Tier
}

export const sketchGen: Gen<Sketch> = (source) => ({
	read: source.draw(element(reads)),
	t: source.draw(element(tiers))
})

/** The reads whose relation holds every tier, at a key held whatever t is. */
const total = ["both", "roster"] as const
type Partial = Exclude<Read, (typeof total)[number]>
const partial = (read: Read): read is Partial => !Arr.contains(total, read)

/** Each read at a key its relation holds, and each that holds not every tier at one it does not. */
export type Feature = `${Read} at a held key` | `${Partial} at a key not held`
export const features: ReadonlyArray<Feature> = [
	...Arr.map(reads, (read) => `${read} at a held key` as const),
	...Arr.map(Arr.filter(reads, partial), (read) => `${read} at a key not held` as const)
]

export const closedKeysInstall = Object.freeze({ label: "closed_keys", programs })
export const closedKeysTemplate = fixtureTemplate(import.meta, ClosedKeys, closedKeysInstall)

/** The items' facts. */
export const itemFacts = Object.freeze({ Item: items })

/**
 * The model: the ids of the items each read matches at t, each item whose key into the closed relation, the parameter
 * beside its own tier where the read binds one, is a fact the relation declares.
 */
export const expected = (s: Sketch): ReadonlyArray<bigint> =>
	Arr.map(
		Arr.filter(items, (item) => {
			switch (s.read) {
				case "low":
				case "high":
				case "both":
					return Arr.contains(held[s.read], s.t)
				case "roster":
					return Arr.contains(tiers, s.t)
				case "pairFirst":
					return item.tier === pair.a && s.t === pair.b
				case "pairSecond":
					return s.t === pair.a && item.tier === pair.b
			}
		}),
		(item) => item.id
	)

/** The feature a case reaches: its read at a key the relation holds, where the model matches an item, else at one it does not. */
export const featureOf = (s: Sketch): Feature =>
	partial(s.read) && !Arr.isReadonlyArrayNonEmpty(expected(s))
		? `${s.read} at a key not held`
		: `${s.read} at a held key`
