import { defined } from "@bjornpagen/grizzle-text/base/invariant"

/** A fact: each field it holds, by name, its codec's host value (scalar/values/identity.ts CarrierHost). */
export type Fact = { readonly [field: string]: unknown }

/** The fact of `fields` read from `values` from position `offset` on: a frozen record without a prototype, so a field
 * named like a member of `Object.prototype` is an own property like any other. */
export const factOf = (
	fields: ReadonlyArray<string>,
	values: ReadonlyArray<unknown>,
	offset: number
): Fact => {
	const out: Record<string, unknown> = { __proto__: null }
	for (let i = 0; i < fields.length; i += 1) {
		out[defined(fields[i], "a field of the fact")] = values[offset + i]
	}
	return Object.freeze(out)
}
