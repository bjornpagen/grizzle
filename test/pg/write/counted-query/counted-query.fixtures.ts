/** What counted-query.test.ts reads: its cases, each a run of numbered changes, and what they leave stored. */

import { array, element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { type Owner, ownerGen } from "#test/support/families/numbered.ts"

/** One call of the numbered write: its key and the tags it states, a set. */
interface NumberedCall {
	readonly k: "a" | "b"
	readonly tags: ReadonlyArray<"x" | "y" | "z">
}

/** A case: how the tag set's owner is written, and the calls, in order, after each key's first change is seeded. */
interface NumberedCase {
	readonly owner: Owner
	readonly calls: ReadonlyArray<NumberedCall>
}

export type NumberedFeature =
	| `owner ${Owner["source"]} ${Owner["mutability"]}`
	| "tags copying their set's count"
	| "a change with no tags"
	| "a change with several tags"
	| "a key changed twice"

export const numberedFeatures: Arr.NonEmptyReadonlyArray<NumberedFeature> = [
	"owner query closed",
	"owner query mutable",
	"owner array closed",
	"owner array mutable",
	"tags copying their set's count",
	"a change with no tags",
	"a change with several tags",
	"a key changed twice"
]

export const numberedGen: Gen<NumberedCase> = (source) => ({
	owner: source.draw(ownerGen),
	calls: source.draw(
		array(
			(s) => ({
				k: s.draw(element(["a", "b"] as const)),
				tags: Arr.dedupe(s.draw(array(element(["x", "y", "z"] as const), { min: 0, max: 3 })))
			}),
			{ min: 1, max: 4 }
		)
	)
})

/** Each call's change number: one past the key's changes before it, its first change, seeded, numbered 0. */
export const numbered = (
	calls: ReadonlyArray<NumberedCall>
): ReadonlyArray<NumberedCall & { readonly seq: number }> =>
	Arr.map(calls, (call, i) => ({
		...call,
		seq: 1 + Arr.filter(calls.slice(0, i), (c) => c.k === call.k).length
	}))

export const featuresOf = (c: NumberedCase): ReadonlyArray<NumberedFeature> => [
	`owner ${c.owner.source} ${c.owner.mutability}`,
	...(c.owner.copies === "count" ? (["tags copying their set's count"] as const) : []),
	...(Arr.some(c.calls, (call) => call.tags.length === 0)
		? (["a change with no tags"] as const)
		: []),
	...(Arr.some(c.calls, (call) => call.tags.length > 1)
		? (["a change with several tags"] as const)
		: []),
	...(Arr.some(numbered(c.calls), (call) => call.seq > 1) ? (["a key changed twice"] as const) : [])
]
