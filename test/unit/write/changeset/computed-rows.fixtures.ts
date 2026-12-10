/** What the property of computed-rows.test.ts reads: its schema, the compositions of its box and their verdicts. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { int8 } from "#compiler/public/fields.ts"
import { param } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { changeSetOver as ChangeSet, type ChangeSetValue } from "#compiler/write/changeset/value.ts"

const T = relation("T", { k: int8, x: int8 }, ["k"])
export const Rows = schema("Rows", [T], [])

/** T's rows at the keys `keys`, x computed by the record {x: p}, the scalar parameter p. */
const computing = (keys: ReadonlyArray<bigint>): ChangeSetValue =>
	ChangeSet.empty(Rows).insertAllComputed(
		{ T: Arr.map(keys, (k) => ({ k })) },
		{ x: param("p", int8) }
	)

/** T's rows at the keys `keys`, each stating x. */
const whole = (keys: ReadonlyArray<bigint>): ChangeSetValue =>
	ChangeSet.empty(Rows).insert(
		T,
		Arr.map(keys, (k) => ({ k, x: k }))
	)

/** An array member as a case expects it: its stratum, whether its rows are whole or computed, and how many facts. */
interface ExpectedArray {
	readonly stratum: number
	readonly rows: "whole" | "computed"
	readonly facts: number
}

/** The compositions of the box, by name. */
type CompositionFeature =
	| "whole rows beside computed rows in one stratum"
	| "computed rows of one record twice"
	| "computed rows of two records, a union of two bindings"
	| "computed rows, then whole rows a stratum later"
	| "whole rows twice"

/**
 * A composition's write as the front end decides it: it compiles, or it is refused UnsupportedOperation naming its two
 * members of one stratum by the ChangeSet calls that state them, each one `names` lists.
 */
type Verdict =
	| { readonly kind: "compiles" }
	| { readonly kind: "refused"; readonly names: readonly [string, string] }

/**
 * A composition of inserts of T, its ChangeSet, the array members it holds (each stratum's, in canonical order: whole
 * rows before computed ones), and its write's verdict: a stratum's inserts of T are one statement, which fills the
 * computed field for every row it writes, so it compiles exactly where each stratum's arrays of T are rows of one kind
 * and one record.
 */
interface Composition {
	readonly name: CompositionFeature
	readonly value: () => ChangeSetValue
	readonly arrays: ReadonlyArray<ExpectedArray>
	readonly verdict: Verdict
}

const compiles: Verdict = { kind: "compiles" }

const compositions: readonly [Composition, ...ReadonlyArray<Composition>] = [
	{
		name: "whole rows beside computed rows in one stratum",
		value: () => whole([1n]).insertAllComputed({ T: [{ k: 2n }] }, { x: param("p", int8) }),
		arrays: [
			{ stratum: 0, rows: "whole", facts: 1 },
			{ stratum: 0, rows: "computed", facts: 1 }
		],
		verdict: {
			kind: "refused",
			names: ["(ChangeSet.insertAllComputed) beside", "(ChangeSet.insert), in one stratum"]
		}
	},
	{
		name: "computed rows of one record twice",
		value: () => ChangeSet.union(computing([1n]), computing([2n])),
		arrays: [{ stratum: 0, rows: "computed", facts: 2 }],
		verdict: compiles
	},
	{
		name: "computed rows of two records, a union of two bindings",
		value: () => ChangeSet.union(computing([1n]).bind({ p: 1n }), computing([2n]).bind({ p: 2n })),
		arrays: [
			{ stratum: 0, rows: "computed", facts: 1 },
			{ stratum: 0, rows: "computed", facts: 1 }
		],
		verdict: {
			kind: "refused",
			names: [
				"(ChangeSet.insertAllComputed) beside",
				"(ChangeSet.insertAllComputed), in one stratum"
			]
		}
	},
	{
		name: "computed rows, then whole rows a stratum later",
		value: () => ChangeSet.sequence(computing([1n]), whole([2n])),
		arrays: [
			{ stratum: 0, rows: "computed", facts: 1 },
			{ stratum: 1, rows: "whole", facts: 1 }
		],
		verdict: compiles
	},
	{
		name: "whole rows twice",
		value: () => ChangeSet.union(whole([1n]), whole([2n])),
		arrays: [{ stratum: 0, rows: "whole", facts: 2 }],
		verdict: compiles
	}
]

export const compositionGen: Gen<Composition> = element(compositions)
