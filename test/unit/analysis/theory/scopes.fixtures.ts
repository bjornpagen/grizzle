/** What the property of scopes.test.ts reads: its box, its model and its schema. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Record as Rec, String as Str } from "effect"
import {
	contained,
	f,
	on,
	relation,
	type SchemaDesc,
	unit
} from "#test/support/fixtures/ir/desc.ts"
import { schemaOf } from "#test/support/unit/analysis/theory/support.ts"

/**
 * One case of the box: the unit U over the heading (k, m) or (m, k), or none; A, a clock of child (k, m), (m, k),
 * (k, m, j) or (m, k, j); B, a clock of child (k, m) or (m, k); C, a clock of child (c), which no unit's heading leads;
 * and R, keyed by r, whose `at` is a reference A's clock stamps at the child R carries to A's, R's fields (rk, rm, rj)
 * paired with A's (k, m, j). A heading and a key list one unit's fields in any order (ir/desc.ts leadsWithHeading).
 */
interface ScopesCase {
	readonly unit: "k,m" | "m,k" | "none"
	readonly aChild: "k,m" | "m,k" | "k,m,j" | "m,k,j"
	readonly bChild: "k,m" | "m,k"
}

export const scopesGen: Gen<ScopesCase> = (source) => ({
	unit: source.draw(element(["k,m", "m,k", "none"] as const)),
	aChild: source.draw(element(["k,m", "m,k", "k,m,j", "m,k,j"] as const)),
	bChild: source.draw(element(["k,m", "m,k"] as const))
})

const fieldsOf = (spelled: string): ReadonlyArray<string> => Str.split(spelled, ",")

/** R's field that A's field `name` pairs with. */
const inR = (name: string): string => `r${name}`

/** The case's schema: A, B, C and R, R's containment into A, and U where the case declares it. */
export const scopesSchema = (c: ScopesCase): SchemaDesc => {
	const child = fieldsOf(c.aChild)
	return schemaOf(
		[
			relation("A", { k: f.integer, m: f.integer, j: f.integer, at: f.instant }, [...child, "at"]),
			relation("B", { k: f.integer, m: f.integer, at: f.instant }, [...fieldsOf(c.bChild), "at"]),
			relation("C", { c: f.integer, at: f.instant }, ["c", "at"]),
			relation("R", { r: f.integer, rk: f.integer, rm: f.integer, rj: f.integer, at: f.instant }, [
				"r"
			])
		],
		[
			contained(on("R", [...Arr.map(child, inR), "at"]), on("A", [...child, "at"])),
			...(c.unit === "none"
				? []
				: [unit("U", Rec.fromEntries(Arr.map(fieldsOf(c.unit), (k) => [k, f.integer] as const)))])
		]
	)
}

/** A scope as the model states it: a unit's, by name, or a clock's own child's, by its clock; and its key's fields. */
interface ModelScope {
	readonly scope: string
	readonly key: ReadonlyArray<string>
}

/**
 * The rule over the case: A and B, whose keys lead with k and m in either order, sit in U where the case declares it,
 * and share its scope, keyed by U's heading in the heading's order, each read at its own fields of the heading's names;
 * every other clock is its own child's scope, keyed by its child; R's reference is stamped from A's scope at R's fields
 * paired with A's that hold its key, in the key's order. The heads are each scope once.
 */
export const modelOf = (
	c: ScopesCase
): {
	readonly clocks: ReadonlyMap<string, ModelScope>
	readonly reference: ModelScope
	readonly heads: number
} => {
	const own = (clock: string, key: ReadonlyArray<string>): ModelScope => ({
		scope: `${clock}.at`,
		key
	})
	const scoped = (clock: string, child: string): ModelScope =>
		c.unit === "none" ? own(clock, fieldsOf(child)) : { scope: "unit U", key: fieldsOf(c.unit) }
	const a = scoped("A", c.aChild)
	return {
		clocks: new Map([
			["A", a],
			["B", scoped("B", c.bChild)],
			["C", own("C", ["c"])]
		]),
		reference: { scope: a.scope, key: Arr.map(a.key, inR) },
		heads: c.unit === "none" ? 3 : 2
	}
}

export type ScopesFeature =
	| "a unit's two clocks share its head"
	| "a unit's clock of a child longer than its key"
	| "a unit's clock keyed in another order than its heading"
	| "clocks of no unit, each its own child's"
	| "a clock outside the unit beside its clocks"
	| "a reference stamped at its unit's key"

export const scopesNotes = (c: ScopesCase): ReadonlyArray<ScopesFeature> =>
	c.unit === "none"
		? ["clocks of no unit, each its own child's"]
		: [
				"a unit's two clocks share its head",
				"a clock outside the unit beside its clocks",
				"a reference stamped at its unit's key",
				...(Str.endsWith("j")(c.aChild)
					? (["a unit's clock of a child longer than its key"] as const)
					: []),
				...(!Str.startsWith(c.unit)(c.aChild) || c.bChild !== c.unit
					? (["a unit's clock keyed in another order than its heading"] as const)
					: [])
			]

/** A scope's fields as their names, in order. */
export const names = (fields: ReadonlyArray<{ readonly name: string }>): ReadonlyArray<string> =>
	Arr.map(fields, (x) => x.name)
