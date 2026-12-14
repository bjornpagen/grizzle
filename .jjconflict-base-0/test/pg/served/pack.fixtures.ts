/** What the properties of pack.test.ts read: the schema, its cases and the greedy oracle. */

import { element, type Gen, int, steeredAt } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { int4 } from "#compiler/public/fields.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { fixtureTemplate } from "#test/support/pg/reads/support.ts"

/**
 * A change member's units packed into calls (adapter/apply/pack.ts packedCalls): a loader's units, each a facts record
 * of the member `add`, which inserts Items, packed in order into fitted calls under a flight bound the case draws.
 */
export const Entry = relation("Entry", { id: int4, score: int4 }, ["id"])

export const Items = schema("Items", [Entry], [])

/** What every case installs: Items, its login's workload holding no member of its own. */
export const itemsInstall = { label: "items", programs: {} } as const

/** Items installed once per member, which each case's own clone holds. */
export const itemsTemplate = fixtureTemplate(import.meta, Items, itemsInstall)

/** An item as a unit states it. */
export type ItemFact = Readonly<{ id: number; score: number }>

/** A unit: the member's facts record, its Items. */
export interface ItemUnit {
	readonly insert: { readonly Entry: ReadonlyArray<ItemFact> }
}

/**
 * What a case plants among its units: nothing, its units disjoint; a unit repeating an earlier one exactly, which a
 * call holds once; or a unit `at` stating an earlier unit `of`'s items at their ids with other scores, which no call
 * holds with it, and, at each of `later`, a unit doing so of unit 0, whose ids are the smallest, so the whole run's
 * first conflict by key is not the first pair by position.
 */
type Plant =
	| { readonly kind: "disjoint" }
	| { readonly kind: "repeat"; readonly of: number; readonly at: number }
	| {
			readonly kind: "conflict"
			readonly of: number
			readonly at: number
			readonly later: ReadonlyArray<number>
	  }

/** A case: its units, in order, the plant among them, and the prefix whose fitted flight bounds each call. */
interface PackCase {
	readonly units: ReadonlyArray<ItemUnit>
	readonly plant: Plant
	readonly bound: number
}

export type PackFeature =
	| "one call"
	| "several calls"
	| "a unit repeated"
	| "two units in conflict"
	| "a later conflict at a smaller key"

/** `count` disjoint units of one to four items each, ids counted up from 1. */
const disjointUnits =
	(count: number): Gen<ReadonlyArray<ItemUnit>> =>
	(source) => {
		let next = 1
		return Array.from({ length: count }, () => {
			const size = source.draw(int(1, 4))
			const items = Array.from({ length: size }, () => ({
				id: next++,
				score: source.draw(int(-5, 5))
			}))
			return { insert: { Entry: items } }
		})
	}

/** A unit stating `unit`'s items at their ids with other scores. */
const conflicting = (unit: ItemUnit): ItemUnit => ({
	insert: {
		Entry: Arr.map(unit.insert.Entry, (item) => ({ id: item.id, score: item.score + 100 }))
	}
})

/** A case of a plant of `kind`, its units and its bound drawn. */
const caseOf =
	(kind: Plant["kind"]): Gen<PackCase> =>
	(source) => {
		const count = source.draw(int(kind === "disjoint" ? 1 : 2, 12))
		const units = source.draw(disjointUnits(count))
		const bound = source.draw(int(1, count))
		if (kind === "disjoint") {
			return { units, plant: { kind }, bound }
		}
		const at = source.draw(int(1, count - 1))
		const of =
			kind === "conflict" && at > 1 ? source.draw(int(1, at - 1)) : source.draw(int(0, at - 1))
		const earlier = units[of]
		const first = units[0]
		if (earlier === undefined || first === undefined) {
			return { units, plant: { kind: "disjoint" }, bound }
		}
		if (kind === "repeat") {
			return {
				units: Arr.map(units, (unit, i) => (i === at ? earlier : unit)),
				plant: { kind, of, at },
				bound
			}
		}
		const later = of > 0 && at + 1 < count ? [source.draw(int(at + 1, count - 1))] : []
		return {
			units: Arr.map(units, (unit, i) =>
				i === at ? conflicting(earlier) : later.includes(i) ? conflicting(first) : unit
			),
			plant: { kind, of, at, later },
			bound: count
		}
	}

/** A conflict case with a later conflict at unit 0's keys: twelve units, the first pair at 1 and 2, the later at 3. */
const laterConflict: Gen<PackCase> = (source) => {
	const units = source.draw(disjointUnits(12))
	const [u0, u1] = [units[0], units[1]]
	if (u0 === undefined || u1 === undefined) {
		return { units, plant: { kind: "disjoint" }, bound: 12 }
	}
	return {
		units: Arr.map(units, (unit, i) =>
			i === 2 ? conflicting(u1) : i === 3 ? conflicting(u0) : unit
		),
		plant: { kind: "conflict", of: 1, at: 2, later: [3] },
		bound: 12
	}
}

/** A case of any plant, aimed at each situation. */
export const packCases = steeredAt<PackCase, PackFeature>(
	(source) =>
		source.draw(caseOf(source.draw(element(["disjoint", "repeat", "conflict"] as const)))),
	{
		"one call": (source) => ({ ...source.draw(caseOf("disjoint")), bound: 12 }),
		"several calls": (source) => ({
			units: source.draw(disjointUnits(12)),
			plant: { kind: "disjoint" },
			bound: source.draw(int(3, 6))
		}),
		"a unit repeated": caseOf("repeat"),
		"two units in conflict": caseOf("conflict"),
		"a later conflict at a smaller key": (source) => {
			const c = source.draw(caseOf("conflict"))
			return c.plant.kind === "conflict" && c.plant.later.length > 0
				? c
				: source.draw(laterConflict)
		}
	}
)

/** The items `units` state, each id once: a repeated unit's items once. */
export const itemsOf = (units: ReadonlyArray<ItemUnit>): ReadonlyArray<ItemFact> => {
	const byId = new Map<number, ItemFact>()
	for (const unit of units) {
		for (const item of unit.insert.Entry) {
			byId.set(item.id, item)
		}
	}
	return [...byId.values()]
}
