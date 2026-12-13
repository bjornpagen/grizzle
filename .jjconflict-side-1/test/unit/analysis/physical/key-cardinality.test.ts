/**
 * A stored relation's rows are bounded by a key of finite domains (analysis/physical/cardinality.ts keyCardinality):
 * over drawn keys of booleans, closed ids of rosters of drawn sizes and integers, a key of booleans and closed ids alone
 * bounds its relation at the product of their domains (bool × bool at 4, a closed id of a roster of n handles at n, the
 * empty key at 1), and a key holding an integer bounds nothing.
 *
 * Oracle: the product of the drawn columns' value counts, unbounded where any column's is.
 */
import { assert, nonEmpty } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { array, element, type Gen, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { keyCardinality } from "#compiler/analysis/physical/cardinality.ts"
import { justify } from "#compiler/analysis/physical/fds.ts"
import { parseDeclaredName } from "#compiler/core/identity.ts"
import { closedIdCapabilities, Roster, type ScalarType } from "#compiler/ir/scalar.ts"
import { plainType } from "#compiler/scalar/native.ts"
import { succeeded } from "#test/support/assert.ts"

/** A key column as drawn: a boolean, a closed id of a roster of `handles` handles, or an integer. */
type Column =
	| { readonly kind: "bool" }
	| { readonly kind: "code"; readonly handles: number }
	| { readonly kind: "int4" }

type Feature =
	| "a key of booleans"
	| "a key with a closed id"
	| "a key with an integer"
	| "the empty key"

const columnGen: Gen<Column> = (s) => {
	const kind = s.draw(element(["bool", "code", "int4"] as const))
	return kind === "code" ? { kind, handles: s.draw(int(1, 6)) } : { kind }
}

/** A drawn column's type. */
const typeOf = (c: Column): ScalarType => {
	switch (c.kind) {
		case "bool":
			return plainType("bool")
		case "int4":
			return plainType("int4")
		case "code": {
			const roster = Roster.of(
				succeeded(parseDeclaredName("Kind")),
				"ordered",
				nonEmpty(Array.from({ length: c.handles }, (_, i) => `h${i}`))
			)
			return Object.freeze({
				carrier: "code",
				caps: closedIdCapabilities(roster),
				domain: undefined,
				roster,
				only: undefined
			})
		}
	}
}

/** The oracle: the product of the columns' value counts, none where a column has no count. */
const expected = (key: ReadonlyArray<Column>): bigint | "unbounded" =>
	Arr.reduce<Column, bigint | "unbounded">(key, 1n, (product, c) =>
		product === "unbounded" || c.kind === "int4"
			? "unbounded"
			: product * (c.kind === "bool" ? 2n : BigInt(c.handles))
	)

export const aKeyOfFiniteDomainsBoundsItsRelationAtTheProductOfThem = property.explore(
	array(columnGen, { min: 0, max: 3 }),
	{
		needs: {},
		situations: [
			"a key of booleans",
			"a key with a closed id",
			"a key with an integer",
			"the empty key"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (key) =>
			Effect.sync(() => {
				c.note(
					key.length === 0
						? "the empty key"
						: Arr.some(key, (k) => k.kind === "int4")
							? "a key with an integer"
							: Arr.some(key, (k) => k.kind === "code")
								? "a key with a closed id"
								: "a key of booleans"
				)
				const bound = keyCardinality(Arr.map(key, typeOf), justify({}))
				assert.deepEqual(
					bound.kind === "unbounded" ? "unbounded" : bound.rows,
					expected(key),
					"the key bounds its relation at the product of its columns' domains"
				)
			}),
		oracle: { kind: "specification", name: "the product of the drawn key columns' value counts" },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/physical/cardinality.ts",
				original: "\t\t\t? atMost(BigInt((base.only ?? base.roster.handles).length), just)\n",
				replacement: "\t\t\t? unbounded\n",
				why: "A closed id whose roster's codes no bound counts leaves a key of closed ids unbounded, its relation's whole read refused though its rows fit a page."
			},
			{
				file: "packages/engine/src/analysis/physical/cardinality.ts",
				original: "\t\t? atMost(2n, just)\n",
				replacement: "\t\t? atMost(4n, just)\n",
				why: "A boolean counted at more values than its two overstates a key of booleans' bound, admitting a whole read of a table its rows may not fit one page of."
			}
		]
	}
)
