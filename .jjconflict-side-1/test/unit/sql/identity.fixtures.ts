/**
 * The fixtures of the structural identities' property (test/unit/sql/identity.test.ts): every expression of a statement,
 * and a value written again with every object's fields in the other order.
 */

import { assert, deepEquals } from "@bjornpagen/testing/assert"
import { Array as Arr, Record as Rec } from "effect"
import type { Expr, SqlStatement } from "#compiler/sql/ast.ts"
import { identityHooks, transformStatement } from "#compiler/sql/transform.ts"

/** Every expression of `s`, at every depth, as a rewrite meets each (sql/transform.ts transformStatement). */
export const expressions = (s: SqlStatement): ReadonlyArray<Expr> => {
	const out: Array<Expr> = []
	transformStatement(s, {
		...identityHooks,
		expr: (rebuilt, original) => {
			out.push(original)
			return rebuilt
		}
	})
	return out
}

/** `value` built again, every object's fields at every depth in reverse order, each array's elements in their own. */
const builtReversed = (value: unknown): unknown => {
	if (Arr.isArray(value)) {
		return Arr.map(value, builtReversed)
	}
	if (typeof value !== "object" || value === null) {
		return value
	}
	return Rec.fromEntries(
		Arr.map(Arr.reverse(Rec.toEntries(value)), ([field, v]): [string, unknown] => [
			field,
			builtReversed(v)
		])
	)
}

/** Whether `value` is `original`'s structure, every field of every object equal whatever their order, so of its type. */
const isStructureOf = <A>(original: A, value: unknown): value is A =>
	deepEquals<unknown>(value, original)

/**
 * `value` with every object's fields written in reverse order, at every depth: one structure with `value`, as a builder
 * that writes each object's fields in the other order makes it.
 */
export const reversed = <A>(value: A): A => {
	const built = builtReversed(value)
	assert.ok(
		isStructureOf(value, built),
		"a value built again in another order of its fields is its structure"
	)
	return built
}
