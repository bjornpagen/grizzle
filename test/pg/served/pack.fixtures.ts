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
type ItemFact = Readonly<{ id: number; score: number }>

/** A unit: the member's facts record, its Items. */
export interface ItemUnit {
	readonly insert: { readonly Entry: ReadonlyArray<ItemFact> }
}

/**
 * What a case plants among its units: nothing, its units disjoint; a unit repeating an earlier one exactly, which a
 * call holds once; or a unit stating an earlier unit's item at its id with another score, which no call holds with it.
 */
type Plant =
	| { readonly kind: "disjoint" }
	| { readonly kind: "repeat"; readonly of: number; readonly at: number }
	| { readonly kind: "conflict"; readonly of: number; readonly at: number }

/** A case: its units, in order, the plant among them, and the prefix whose fitted flight bounds each call. */
interface PackCase {
	readonly units: ReadonlyArray<ItemUnit>
	readonly plant: Plant
	readonly bound: number
}

export type PackFeature = "one call" | "several calls" | "a unit repeated" | "two units in conflict"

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
		const of = source.draw(int(0, at - 1))
		const earlier = units[of]
		if (earlier === undefined) {
			return { units, plant: { kind: "disjoint" }, bound }
		}
		const planted: ItemUnit =
			kind === "repeat"
				? earlier
				: {
						insert: {
							Entry: Arr.map(earlier.insert.Entry, (item) => ({
								id: item.id,
								score: item.score + 100
							}))
						}
					}
		return {
			units: Arr.map(units, (unit, i) => (i === at ? planted : unit)),
			plant: { kind, of, at },
			bound: kind === "conflict" ? count : bound
		}
	}

/** A case of any plant, aimed at each situation. */
export const packCases = steeredAt<PackCase, PackFeature>(
	(source) =>
		source.draw(caseOf(source.draw(element(["disjoint", "repeat", "conflict"] as const)))),
	{
		"one call": (source) => ({ ...source.draw(caseOf("disjoint")), bound: 12 }),
		"several calls": (source) => source.draw(caseOf("disjoint")),
		"a unit repeated": caseOf("repeat"),
		"two units in conflict": caseOf("conflict")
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
