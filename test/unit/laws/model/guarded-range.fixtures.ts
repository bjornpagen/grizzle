/** What the properties of guarded-range.test.ts read: its spaces, models and helpers. */

import { boolean, type Gen, shuffled } from "@bjornpagen/testing/gen"
import { range, int4, int8 } from "#compiler/public/fields.ts"
import { logicValue } from "#compiler/query/build/logic.ts"
import { relationBuilder as relation } from "#compiler/schema/relation.ts"
import { schemaBuilder as schema } from "#compiler/schema/schema.ts"
import { keyBuilder, onBuilder, selectBuilder } from "#compiler/schema/statements.ts"
import type { RowTerm } from "#compiler/schema/terms.ts"
import { Id } from "#test/support/ids.ts"

/** A range key of T: over every fact or a selection of them, and the scalars it compares beside its range, in order. */
interface RangeKey {
	readonly selected: boolean
	readonly scalars: ReadonlyArray<"a" | "b">
}

export const rangeKeyGen: Gen<RangeKey> = (source) => ({
	selected: source.draw(boolean),
	scalars: source.draw(shuffled(["a", "b"] as const, { min: 0, max: 2 }))
})

type TRow = { readonly kind: RowTerm }

/** The schema whose one relation T states the range key `k`. */
export const schemaOf = (k: RangeKey) => {
	const T = relation("T", { id: Id, kind: int4, a: Id, b: int4, during: range(int8) }, ["id"], [])
	const side = k.selected ? selectBuilder(T, (r: TRow) => logicValue.eq(r.kind, 1), []) : T
	return schema(
		"GuardedRange",
		[T],
		[keyBuilder(onBuilder(side, [...k.scalars, "during"]), [])],
		[]
	)
}

export type Feature =
	| "a range-alone key over a selection"
	| "a range-alone key over every fact"
	| "a guarded range key with a scalar"
	| "a range key with a scalar over every fact"
