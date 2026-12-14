/**
 * The sharing rewrite's work over nested guarded closed reads is polynomial in the term (lower/conservative/expr/share.ts
 * #rewrite): a split is measured with its arms as substituted and folded, and only the split taken has its arms
 * rewritten, so no split's arms are explored to measure it.
 *
 * Each case, one of every depth d from one to four and roster of v keys from three to eight: a closed relation R keyed
 * by a level and two keys, holding a row at each of d levels and every pair of distinct keys, its `next` taking all v
 * keys, and a stored relation whose generated field reads it nested, one read per level, each guarded by its own
 * presence and keyed by its level, the read above it and a column of the row:
 * `Logic.when(R.has(l0, k, c), () => Logic.when(R.has(l1, x0, c), ...), k)`, x0 = `R.at("next", l0, k, c)`, the shape of
 * qti-pie pantry's Node.state (C.at total, 211ecc7e). Each read under a guard is never NULL and is read more than once,
 * so it is a split candidate of v values at every conditional that holds it, and a split's arm at one of its values
 * still reads the column, so no arm folds away.
 *
 * - Work: compiling the installation substitutes (share.ts #substituted) at most d² · v times: each of the d
 *   conditionals measures a split on each of the at most d reads it holds at each of its v values once. Measuring a
 *   split by rewriting its arms explored every combination of the nested reads' values, v^(d-1) substitutions (pantry's
 *   Node.state, 25 values by 333, ran out of its 4 GB heap).
 *
 * Oracle: specification, the bound stated here, over the substitutions counted (kernel/calls.ts callCounts), never
 * timed.
 *
 * Features: one guarded read, and reads nested two deep or more.
 */

import { assert } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { type Reached } from "@bjornpagen/testing/features"
import { finite, type Gen, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { closedId, int4 } from "#compiler/public/fields.ts"
import { closed, schema } from "#compiler/public/schema.ts"
import { computeCore as C } from "#compiler/scalar/compute/builders.ts"
import { generatedField, generatedRelation } from "#compiler/schema/relation.ts"
import { succeeded } from "#test/support/assert.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { owning } from "#test/support/policy.ts"

type NestedFeature = "one guarded read" | "nested reads"

/** A case: how deep the reads nest, and how many keys each read takes its values from. */
interface Nested {
	readonly depth: number
	readonly values: number
}

/** Every case: one to four reads deep, of three to eight keys. */
const nestedSpace: Gen<Nested> = (source) => ({
	depth: source.draw(int(1, 4)),
	values: source.draw(int(3, 8))
})

/**
 * The schema of a case: the roster K of its keys, the roster L of its levels, R, keyed by a level and two keys, holding
 * a row at each level and every pair of distinct keys whose `next` is a key of their sum and the level, and Value,
 * whose generated field g reads R nested, one read per level, each under its own presence, at its level, the read above
 * it and the row's `c`. Built by the untyped builders (scalar/compute/builders.ts computeCore), as a term of drawn depth
 * is.
 */
const schemaOf = ({ depth, values }: Nested) => {
	const K = closed.ordered(
		"K",
		Array.from({ length: values }, (_, i) => `k${i}`)
	)
	const L = closed.ordered(
		"L",
		Array.from({ length: depth }, (_, i) => `l${i}`)
	)
	const keys = Array.from({ length: values }, (_, i) => i)
	const R = closed.relation(
		"R",
		{ level: closedId(L), a: closedId(K), b: closedId(K), next: closedId(K) },
		["level", "a", "b"],
		Array.from({ length: depth }, (_, level) =>
			Arr.flatMap(keys, (a) =>
				Arr.flatMap(keys, (b) =>
					a === b
						? []
						: [{ level: `l${level}`, a: `k${a}`, b: `k${b}`, next: `k${(a + b + level) % values}` }]
				)
			)
		).flat()
	)
	const reads: ClosedReads = R
	const Value = generatedRelation(
		"Value",
		{ id: int4, k: closedId(K), c: closedId(K) },
		["id"],
		(r) => {
			/** The reads from `level` down, the first at `x`. */
			const at = (level: number, x: unknown): unknown =>
				level === depth
					? x
					: C.when(
							reads.has(`l${level}`, x, r["c"]),
							() => at(level + 1, reads.at("next", `l${level}`, x, r["c"])),
							x
						)
			return { g: generatedField(closedId(K), at(0, r["k"]), []) }
		},
		[]
	)
	return schema("Nested", [K, L, R, Value], [])
}

/** A closed relation's reads as the untyped builders take them. */
interface ClosedReads {
	at(field: string, ...key: ReadonlyArray<unknown>): unknown
	has(...key: ReadonlyArray<unknown>): unknown
}

/** The calls the rewrite's work is counted by: an expression substituted at a value (share.ts #substituted). */
const work = Object.freeze({
	substituted: {
		file: "packages/engine/src/lower/conservative/expr/share.ts",
		name: "#substituted"
	}
})

/** Nested guarded closed reads compile with at most depth² · values substitutions: the rewrite explores no split's arms to measure it. */
export const nestedGuardedClosedReadsCompileWithSubstitutionsPolynomialInTheirDepthAndValues =
	property.exhaust(finite(nestedSpace), {
		box: "one to four reads deep, of three to eight keys",
		needs: { calls: callCounting },
		situations: ["one guarded read", "nested reads"] satisfies ReadonlyArray<
			Reached<NestedFeature>
		>,
		check: (_, c: Case<NestedFeature>) => (nested) =>
			Effect.gen(function* () {
				c.note(nested.depth === 1 ? "one guarded read" : "nested reads")
				const owned = owning(schemaOf(nested))
				const [, counts] = yield* callCounts(
					Effect.sync(() =>
						succeeded(fixtureInstallation(owned, installOptions(owned, testKey, "pinned")))
					),
					work
				)
				const bound = nested.depth * nested.depth * nested.values
				assert.ok(
					counts.substituted <= bound,
					`${nested.depth} nested reads of ${nested.values} values each substitute at most ${bound} times, not ${counts.substituted}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "at most depth² · values substitutions (share.ts #substituted), counted (kernel/calls.ts callCounts)"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/conservative/expr/share.ts",
				original: "\t\t\t\tconst measured = this.#split(e, s, facts, asItIs)\n",
				replacement:
					"\t\t\t\tconst measured = this.#split(e, s, facts, (x, at) => this.#rewrite(x, at))\n",
				why: "Each candidate split is measured with its arms rewritten, so a refused split's arms are explored, every combination of the nested reads' values: v^(d-1) substitutions, pantry's Node.state out of its 4 GB heap."
			}
		]
	})
