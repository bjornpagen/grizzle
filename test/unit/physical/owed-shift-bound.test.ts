/**
 * A generated shift whose constant is its carrier's least value owes nothing (physical/access/catalog.ts
 * shiftedSourceOf): `g = s + k` at k = -9223372036854775808, s a natural, holds every row's g in int8, but its shift,
 * -k, is past int8's greatest value, so `s = LEAST(v, -1) + 9223372036854775808` would be a literal no bigint holds,
 * refused by PostgreSQL wherever a read binds g. A shift int8 holds is owed as any other.
 *
 * Oracle: the specification, over the installation's printed statements: no bigint literal past int8's greatest value,
 * and the owed equality stated exactly where the shift is a value of int8.
 *
 * Features: a shift past the carrier; a shift within it.
 */

import { assert } from "@bjornpagen/testing/assert"
import { boolean } from "@bjornpagen/testing/gen"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { Num, Type } from "#compiler/public/compute.ts"
import { generated, int8, natural } from "#compiler/public/fields.ts"
import { contained, key, mutable, on, relation, schema, unit } from "#compiler/public/schema.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { succeeded } from "#test/support/assert.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { owning } from "#test/support/policy.ts"

type Feature = "a shift past the carrier" | "a shift within it"

/** X's g, s moved by int8's least value or by -1; Ref names an X by g, which the containment's probe reads X at. */
const statementsOf = (past: boolean): ReadonlyArray<string> => {
	const X = relation.generated("X", { s: natural, u: int8 }, ["u", "s"], (r) => ({
		g: generated(int8, Type.cast(Num.add(Type.base(r.s), past ? -(2n ** 63n) : -1n), int8))
	}))
	const Ref = relation("Ref", { g: int8, u: int8 }, ["u", "g"])
	const owned = owning(
		schema(
			"owed_bound",
			[X, Ref],
			[
				unit("U", { u: int8 }, "keyed"),
				mutable(X),
				mutable(Ref),
				key(on(X, "u", "g")),
				contained(on(Ref, "u", "g"), on(X, "u", "g"))
			]
		)
	)
	const installation = succeeded(
		fixtureInstallation(owned, installOptions(owned, testKey, "pinned"))
	)
	return Arr.map(installation.statements, printStatement)
}

export const aShiftPastItsCarrierOwesNothing = property.exhaust(finite(boolean), {
	needs: {},
	situations: ["a shift past the carrier", "a shift within it"],
	check: (_, k: Case<Feature>) => (past: boolean) =>
		Effect.sync(() => {
			const texts = statementsOf(past)
			assert.ok(
				!Arr.some(texts, Str.includes("9223372036854775808::bigint")),
				"no statement holds a bigint literal past int8's greatest value"
			)
			const owed = Arr.some(texts, Str.includes('"s" = LEAST('))
			assert.equal(
				owed,
				!past,
				`the probe of X at g owes s exactly where the shift is a value of int8`
			)
			k.note(past ? "a shift past the carrier" : "a shift within it")
		}),
	oracle: {
		kind: "specification",
		name: "an owed equality's literals are values of its carrier"
	},
	box: "X's g generated as s + k, k int8's least value or -1, read by a containment's probe at g",
	kept: [],
	kills: [
		{
			file: "packages/engine/src/physical/access/catalog.ts",
			original: "\tconst fits = shifted.shift >= target.low && shifted.shift <= target.high\n",
			replacement: "\tconst fits = shifted.shift >= target.low\n",
			why: "A shift past its carrier is owed: the probe of X at g states s = LEAST(v, -1) + 9223372036854775808, a literal no bigint holds, which PostgreSQL refuses whenever a Ref is written."
		}
	]
})
