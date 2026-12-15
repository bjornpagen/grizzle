/**
 * A refusal's violating rows and a call's principal, as packages/run's types state them:
 * - refused confirms the keys a read found, each row its own key beside that key's JSON, and finds a concurrent change
 *   where the read found none; a Confirmed refusal of no row is unwritable;
 * - a Principal is what principal minted from a role and its claims; a plain object of a principal's members is none.
 *
 * Each unwritable value is a compile-fail case (compiler/test/negatives.sh) beside its control, the same value made the
 * one way the types allow.
 *
 * Oracle: the specification, packages/run/src/errors.ts refused and packages/run/src/principal.ts principal.
 */
import type { Json } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { refused, type ViolatingRows } from "#run/errors.ts"
import { type Principal, principal } from "#run/principal.ts"
import type { Role } from "#run/program.ts"

/** A role whose claims are a `sub`, run as `r_author`. */
const author: Role<"web", "author", { readonly sub: string }> = {
	login: "web",
	name: "author",
	dbRole: "r_author",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
	admission: { tag: "AllOpen", open: [] },
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	admission: { tag: "AllOpen", open: [] },
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	admission: { tag: "AllOpen", open: [] },
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	claims: () => ({ tag: "Encoded", value: { sub: "user_1" } }),
	json: (claims) => `{"sub":"${claims.sub}"}`
}

/** The control of a minted principal: the author's, by principal. */
const minted: Principal<"web", "author"> = principal(author, { sub: "user_1" })

/** The control of a Confirmed refusal: one violating row, its key beside its JSON. */
const confirmed: ViolatingRows<{ readonly id: string }> = {
	tag: "Confirmed",
	rows: [{ key: { id: "i_1" }, json: "i_1" }]
}

/** How many violating keys a refusal's read found. */
type Found = "none" | "one" | "two"

const counts: Readonly<Record<Found, ReadonlyArray<{ readonly id: string }>>> = {
	none: [],
	one: [{ id: "i_1" }],
	two: [{ id: "i_1" }, { id: "i_2" }]
}

/**
 * refused of the keys a read found is ConcurrentChange for none and Confirmed otherwise, each row its own key's JSON;
 * principal mints the role's database role and its claims' JSON; and neither a Confirmed of no row nor a principal
 * written as a plain object typechecks.
 */
export const aRefusalConfirmsEachFoundKeyWithItsOwnJsonAndOnlyPrincipalMintsAPrincipal =
	property.exhaust(
		finite((source) => source.draw(element(["none", "one", "two"] as const))),
		{
			box: "a refusal whose read found no key, one, and two; the author's principal",
			needs: {},
			situations: ["none", "one", "two"] satisfies ReadonlyArray<Reached<Found>>,
			check: (_, c: Case<Found>) => (found) =>
				Effect.sync(() => {
					c.note(found)
					const r = refused("Item.key", counts[found], (key) => key.id)
					assert.equal(r.constraint, "Item.key", "the refusal names its constraint")
					const rows = r.violating.tag === "Confirmed" ? r.violating.rows : []
					assert.deepEqual(
						Arr.map(rows, (row) => row.key.id),
						Arr.map(counts[found], (key) => key.id),
						"each found key"
					)
					assert.deepEqual(
						Arr.map(rows, (row) => row.json),
						Arr.map(counts[found], (key): Json => key.id),
						"each beside its own JSON"
					)
					assert.equal(
						r.violating.tag,
						found === "none" ? "ConcurrentChange" : "Confirmed",
						"none found is a concurrent change"
					)
					assert.deepEqual(
						[minted.role, minted.dbRole, minted.claims],
						["author", "r_author", `{"sub":"user_1"}`],
						"a principal is its role's database role and its claims' JSON"
					)
					// @ts-expect-error bug B38 (control confirmed): a Confirmed refusal naming no violating row, which the edge answered as an empty keys array
					const empty: ViolatingRows<{ readonly id: string }> = { tag: "Confirmed", rows: [] }
					assert.notDeepEqual(empty, confirmed, "an empty Confirmed is no refusal's")
					// @ts-expect-error bug B38 (control minted): a principal written as a plain object, its database role and claims never the role's
					const forged: Principal<"web", "author"> = {
						login: "web",
						role: "author",
						dbRole: "postgres",
						claims: "{}"
					}
					assert.notEqual(forged, minted, "a forged principal is no minted one")
				}),
			oracle: { kind: "specification", name: "packages/run refused and principal" },
			kept: [],
			kills: [
				{
					file: "packages/run/src/errors.ts",
					original:
						'\t\t\t? { tag: "Confirmed", rows: Arr.map(keys, (key) => ({ key, json: keyJson(key) })) }\n',
					replacement:
						'\t\t\t? { tag: "Confirmed", rows: Arr.map(keys, (key) => ({ key, json: keyJson(keys[0]) })) }\n',
					why: "Every violating row answers the first key's JSON: the edge names one row many times and the others never."
				}
			]
		}
	)
