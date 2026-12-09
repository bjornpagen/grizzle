import { Array as Arr, Record as Rec } from "effect"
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
