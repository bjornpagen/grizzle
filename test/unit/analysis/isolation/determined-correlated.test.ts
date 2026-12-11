/**
 * A read keyed only by the arms two of its UNIONs take together, neither within the other's arm, is refused with a
 * typed reason naming both UNIONs by the fields they bind (core/certificate.ts KeyMissing `correlated`,
 * analysis/isolation/borrows.ts determinedSites): whether every choice of every UNION's arms leaves the held fields a
 * determined key is NP-hard, so the borrow rules key by one UNION's arms at a time and say so, never an internal error
 * and never the plain unbound refusal, which a read bears only where some row truly holds no key.
 *
 * The box: R(u, a, b, c, d) insert-only under U at u (test/support/determined-read.ts), read with u unbound, a and b
 * bound to one UNION's two columns (arms (`:a`, an own column) and (an own column, `:b`)), c and d to another's alike;
 * `correlated`: R keyed (a, c), (a, d), (b, c) and (b, d), so every row holds a key, but only by both UNIONs' arms
 * together; `unbound`: R keyed (a, b), which no row holds both of.
 *
 * Oracle: the specification. `correlated` faults `key` at U, missing u, binding nothing at every choice, why
 * `correlated` with the UNIONs binding a, b and c, d; `unbound` faults `key` at U, why `unbound`.
 *
 * Features: both cases.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { memberBorrows } from "#compiler/analysis/isolation/borrows.ts"
import type { FieldBinding } from "#compiler/analysis/isolation/facts.ts"
import type { BorrowFault } from "#compiler/core/certificate.ts"
import {
	column,
	determinedInstallation,
	determinedRead,
	param,
	rowsOf
} from "#test/support/determined-read.ts"

type Which = "correlated" | "unbound"

const bound: ReadonlyArray<FieldBinding> = [
	{ field: "a", by: { kind: "union", rows: rowsOf(1), arms: [param("a"), column("x")] } },
	{ field: "b", by: { kind: "union", rows: rowsOf(1), arms: [column("y"), param("b")] } },
	{ field: "c", by: { kind: "union", rows: rowsOf(2), arms: [param("c"), column("z")] } },
	{ field: "d", by: { kind: "union", rows: rowsOf(2), arms: [column("w"), param("d")] } }
]

const keysOf = (which: Which): ReadonlyArray<ReadonlyArray<string>> =>
	which === "correlated"
		? [
				["a", "c"],
				["a", "d"],
				["b", "c"],
				["b", "d"]
			]
		: [["a", "b"]]

const expectedOf = (which: Which): ReadonlyArray<BorrowFault> => [
	{
		kind: "key",
		statement: 0,
		relation: "R",
		unit: "U",
		missing: ["u"],
		binds: [],
		why:
			which === "correlated"
				? {
						kind: "correlated",
						unions: [
							["a", "b"],
							["c", "d"]
						]
					}
				: { kind: "unbound" }
	}
]

export const aReadKeyedOnlyByTwoUnionsTogetherIsRefusedNamingBothAndAnUnkeyedOneAsUnbound =
	property.exhaust(
		finite((s) => s.draw(element(["correlated", "unbound"] as const))),
		{
			box: "R(u, a, b, c, d) under U at u, read with a, b at one UNION's columns and c, d at another's, each column a parameter at one arm; keyed (a, c), (a, d), (b, c), (b, d), or (a, b)",
			needs: {},
			situations: ["correlated", "unbound"] satisfies ReadonlyArray<Reached<Which>>,
			check: (_, c: Case<Which>) => (which: Which) =>
				Effect.sync(() => {
					c.note(which)
					const proof = memberBorrows(determinedRead(bound), determinedInstallation(keysOf(which)))
					assert.deepEqual(proof.borrows, [], `${which}: no borrow`)
					assert.deepEqual(proof.faults, expectedOf(which), `${which}: the fault`)
				}),
			oracle: {
				kind: "specification",
				name: "a correlated key fault naming the UNIONs binding a, b and c, d; an unbound one where no row holds (a, b)"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original: "\tconst beside = outside(first.at)\n",
					replacement: "\tconst beside = undefined as UnionBinding | undefined\n",
					why: "Every refusal called unbound: the correlated read, every row of which holds a key, is refused as if one row held none, naming no UNION."
				}
			]
		}
	)
