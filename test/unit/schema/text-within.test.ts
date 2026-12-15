/**
 * A text type's stated byte bound and its description's bound are one value: `g.str.bytes(n)`,
 * `g.str.matchingWithin(p, n)`, `g.str.matchingAllWithin(ps, n)` and a refinement over each state `within: n`, and the
 * description lowers `{ atMost: n }` from that same value, so `g.TextWithin<n>` requires the bound the engine sizes
 * keys by.
 *
 * Oracle: the specification, value.ts Within's JSDoc and index.ts boundedText.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { repoRoot } from "#test/support/files.ts"

const forms = [
	"bytes",
	"matchingWithin",
	"matchingAllWithin",
	"a checked refinement over bytes"
] as const
type Form = (typeof forms)[number]

const word = g.regex("^[a-z]+$")
const short = g.regex("^.{1,9}$")

/** The counts a bound is stated at: the least, a short key's, qti-pie's learner key's and a B-tree entry's whole. */
const counts = [1, 40, 803, 2704] as const

/** The refinement `Named` over the form's type at `n` bytes, and the bound that type states. */
const namedOf = (
	form: Form,
	n: number
): {
	readonly named: g.Refinement<"Named", g.Text, string> & g.Within<number>
	readonly stated: number
} => {
	if (form === "bytes") {
		const t = g.str.bytes(n)
		return { named: g.refinement("Named", t), stated: t.within }
	}
	if (form === "matchingWithin") {
		const t = g.str.matchingWithin(word, n)
		return { named: g.refinement("Named", t), stated: t.within }
	}
	if (form === "matchingAllWithin") {
		const t = g.str.matchingAllWithin([word, short], n)
		return { named: g.refinement("Named", t), stated: t.within }
	}
	const t = g.str.bytes(n)
	return { named: g.checkedRefinement("Named", t, (v) => g.ne(v, t.of("x"))), stated: t.within }
}

export const aStatedBoundIsTheDescribedBound = property.exhaust(
	finite((source) => ({ form: source.draw(element(forms)), n: source.draw(element(counts)) })),
	{
		needs: {},
		situations: [],
		check:
			() =>
			({ form, n }: { readonly form: Form; readonly n: number }) =>
				Effect.sync(() => {
					const { named: Named, stated } = namedOf(form, n)
					const R = g.relation("R", { id: g.int8, text: Named }, (r) => [r.id])
					const L = g.schema("Bounds", [R], [])
					const described = descOf(repoRoot, [
						{ module: "bounds.schema.ts", export: "L", value: L }
					])
					assert.ok(described.kind === "described", "the layer is described")
					const [input] = described.inputs
					assert.ok(input !== undefined, "one installation")
					const named = Arr.findFirst(
						input.description.schemas[0].refinements,
						(r) => r.name === "Named"
					)
					assert.ok(named._tag === "Some", "Named is described")
					const base = named.value.base
					const bytes = base.kind === "text" ? base.bytes : { kind: "unbounded" }
					assert.ok(stated === n && Named.within === n, `the type states ${n} bytes`)
					assert.deepEqual(
						bytes,
						{ kind: "atMost", bytes: n },
						`the description bounds it at ${n} bytes`
					)
				}),
		oracle: { kind: "specification", name: "value.ts Within's JSDoc and index.ts boundedText" },
		box: "each bounded text constructor and a refinement over one, at 1, 40, 803 and 2,704 bytes",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/index.ts",
				original:
					"): Typed<Text, V> & Within<B> => ({ ...textType(patterns, textBound(bytes, span), of), within: bytes })",
				replacement:
					"): Typed<Text, V> & Within<B> => ({ ...textType(patterns, textBound(1, span), of), within: bytes })",
				why: "The description's bound is not the bound the type states."
			}
		]
	}
)
