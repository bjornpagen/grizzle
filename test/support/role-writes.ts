import { Array as Arr, Record as Rec } from "effect"
import { trusted } from "#compiler/core/trusted.ts"
import type { WriteMode } from "#compiler/ir/desc.ts"
import type { RoleWrites } from "#compiler/public/schema.ts"

/**
 * A role's writes from the names it writes under each mode, `insert` and then `write`: the record role(...) takes, each
 * name under one mode, a name under both written by `write`.
 */
export const writesOf = (insert: Iterable<string>, write: Iterable<string>): RoleWrites =>
	Rec.fromEntries([
		...Arr.map(Arr.fromIterable(insert), (name) => [name, "insert"] as const),
		...Arr.map(Arr.fromIterable(write), (name) => [name, "write"] as const)
	])

/** The writes of a role writing each of `names` by `mode`, typed by the names themselves. */
export const writesUnder = <const M extends WriteMode, const N extends string>(
	mode: M,
	names: ReadonlyArray<N>
): { readonly [K in N]: M } =>
	trusted<{ readonly [K in N]: M }>(
		Rec.fromEntries(Arr.map(names, (name) => [name, mode] as const))
	)
