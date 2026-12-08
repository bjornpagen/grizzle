/** What bind-work.test.ts reads: its levels by size and the calls the binding makes binding one. */

import type { CallCounter } from "@bjornpagen/testing/calls"
import { Effect } from "effect"
import type { Expr, Select } from "#compiler/sql/ast.ts"
import { bindSelect } from "#compiler/sql/bind.ts"
import {
	and,
	binary,
	col,
	eq,
	keyedSet,
	param,
	select,
	table,
	target,
	types
} from "#compiler/sql/build.ts"
import { AdviceScope } from "#compiler/sql/naming.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import type { CountedFunction } from "#test/support/kernel/coverage.ts"
import { catalog } from "#test/unit/sql/bind.fixtures.ts"

/**
 * The functions whose calls a binding's work is counted by: the walk that reads an expression's facts, once an
 * expression (sql/bind.ts walkedFacts), and every Transform made (sql/transform.ts Transform), a rewrite's.
 */
const sites = {
	factWalks: { file: "packages/engine/src/sql/bind.ts", name: "walkedFacts" },
	transforms: { file: "packages/engine/src/sql/transform.ts", name: "Transform" }
} as const satisfies Readonly<Record<string, CountedFunction>>

export type Site = keyof typeof sites

export const siteNames: ReadonlyArray<Site> = ["factWalks", "transforms"]

/** A table's written alias, the `i`-th entry of a level. */
const aliasOf = (i: number): string => `t${String(i)}`

/**
 * A level of `n` reads of T (bind.fixtures.ts catalog), each joined to the one before by an equality of `a` and a
 * comparison of `b`, and each one's `b` at most $1: 3n − 2 conjuncts over n aliases, each of which the binding weighs for
 * every alias it binds (`bindingOf`, `rangeOf`).
 */
const levelOf = (n: number): Select => {
	const conjuncts: ReadonlyArray<Expr> = Array.from({ length: n }, (_, i): ReadonlyArray<Expr> => [
		binary("<=", col(aliasOf(i), "b"), param(1, types.integer)),
		...(i === 0
			? []
			: [
					eq(col(aliasOf(i - 1), "a"), col(aliasOf(i), "a")),
					binary("<", col(aliasOf(i - 1), "b"), col(aliasOf(i), "b"))
				])
	]).flat()
	const [first, ...rest] = conjuncts
	return select(
		keyedSet(
			[target(col(aliasOf(0), "a"))],
			Array.from({ length: n }, (_, i) => table("app", "t", aliasOf(i))),
			first === undefined ? undefined : rest.length === 0 ? first : and([first, ...rest]),
			"a level of T's reads"
		)
	)
}

/** The calls of each site the binding of the level of `n` entries makes (bindSelect), counted alone. */
export const bindingWork = (
	n: number
): Effect.Effect<Readonly<Record<Site, number>>, never, CallCounter> =>
	Effect.map(
		callCounts(
			Effect.sync(() => bindSelect(levelOf(n), new AdviceScope(), catalog)),
			sites
		),
		([, counts]) => counts
	)
