/** What founded-spared.test.ts reads: its space and each case's schema, compiled. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Formatter } from "effect"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { check, contained, derived, on, relation, schema, unit } from "#compiler/public/schema.ts"
import { succeeded } from "#test/support/assert.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { owning } from "#test/support/policy.ts"

/** One case: Rare's rows contained in Item's at the place or not, and Joined's rule matching Item first or Rare. */
interface Spared {
	readonly containment: "rare in item" | "none"
	readonly first: "Item" | "Rare"
}

export const sparedGen: Gen<Spared> = (s) => ({
	containment: s.draw(element<Spared["containment"]>(["rare in item", "none"])),
	first: s.draw(element<Spared["first"]>(["Item", "Rare"]))
})

export type Reached =
	| "a containment spares Item's added side"
	| "no containment"
	| "Item matched first"
	| "Rare matched first"

const Item = relation("Item", { doc: int4, at: int4 }, ["doc", "at"])
const Rare = relation("Rare", { doc: int4, at: int4 }, ["doc", "at"])

/** The case's schema: Item and Rare sealed in their document, Joined, Item ⋈ Rare at the place, stored, a check of it. */
const schemaOf = (c: Spared) => {
	const Base = schema(
		"founded_spared",
		[Item, Rare],
		[
			unit.sealed("Doc", { doc: int4 }, "keyed"),
			...(c.containment === "rare in item"
				? [contained(on(Rare, "doc", "at"), on(Item, "doc", "at"))]
				: [])
		]
	)
	const Joined = derived(
		"Joined",
		query(Base).rule((r) => {
			const { doc, at } = v(Item, "i")
			return c.first === "Item"
				? r.match(Item, { doc, at }).match(Rare, { doc, at }).find({ doc, at })
				: r.match(Rare, { doc, at }).match(Item, { doc, at }).find({ doc, at })
		})
	)
	return schema.extend(
		[Base],
		"founded_spared_1",
		[Joined],
		[check("J", Joined, (j) => Logic.ge(j.at, 0))]
	)
}

/**
 * Compiles case `c`: the installation compiles, its upkeep of Joined founded at the document's founding by needs over
 * the sides the judge captures, never a read of Item's added side a containment spares.
 */
export const sparedCompiles = (c: Spared, note: (r: Reached) => void): void => {
	const owned = owning(schemaOf(c))
	note(
		c.containment === "rare in item" ? "a containment spares Item's added side" : "no containment"
	)
	note(c.first === "Item" ? "Item matched first" : "Rare matched first")
	succeeded(
		fixtureInstallation(owned, installOptions(owned, testKey, "pinned")),
		Formatter.format(c)
	)
}
