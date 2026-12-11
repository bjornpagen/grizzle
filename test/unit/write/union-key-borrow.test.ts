/**
 * A read whose key fields are bound to a UNION's columns is keyed at each choice of the UNION's arms, through the
 * declared key each arm's values determine (analysis/isolation/borrows.ts keyFrom, armBindings): two inserts into R in
 * one stratum, each copying a row at a parameter, compile to one INSERT over the UNION ALL of their rows, and its check
 * of R's key (b, c) reads R at the UNION's (b, c). Each insert alone keys that read by a learned lookup of R at its
 * row's (b, c); together, keyValue holds no one value for a UNION of two, so the read bound nothing and the change was
 * refused BorrowRefused (unit Writer, a missing, binds nothing), at every commit the witness runs on back to 2026-12-01
 * (lane PHYS-NAMES, found replaying the write oracle's seed 0x2feb7012, case 419). Each row the read finds lies at one
 * arm's (b, c), so the read is keyed at every arm's lookup.
 *
 * The box, exhausted: R and T(a, b, c, d) keyed by a in unit Writer, R keyed by (b, c) over every row or where d holds;
 * a stratum of two or three inserts into R, each copying T's or R's own row at `$p<i>` into Writer at `$q<i>`. Three
 * axes: 8 cases.
 *
 * Oracle: the specification. The change compiles with no site unproved, as each insert alone does.
 *
 * Features: each source, key and count of inserts.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type Drawn,
	drawnGen,
	type Feature,
	faultsOf
} from "#test/unit/write/union-key-borrow.fixtures.ts"

/** Inserts into one relation in one stratum, each copying a row at a parameter, borrow as each one alone does. */
export const aStratumsInsertsIntoOneRelationAreKeyedAtEachInsertsRow = property.exhaust(
	finite(drawnGen),
	{
		box: "R and T keyed by a in unit Writer, R keyed by (b, c) or by (b, c) where d holds; two or three inserts into R in one stratum, each copying T's or R's row at a parameter",
		needs: {},
		situations: [
			"from T, a plain key, two inserts",
			"from T, a plain key, three inserts",
			"from T, a selected key, two inserts",
			"from T, a selected key, three inserts",
			"from R, a plain key, two inserts",
			"from R, a plain key, three inserts",
			"from R, a selected key, two inserts",
			"from R, a selected key, three inserts"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (drawn: Drawn) =>
			Effect.sync(() => {
				const named = `${drawn.source}, ${drawn.keyed}, ${drawn.inserts}` as const
				c.note(named)
				assert.deepEqual(faultsOf(drawn), [], `no site goes unproved: ${named}`)
			}),
		oracle: {
			kind: "specification",
			name: "the change compiles with every site proved, as each of its inserts alone does"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\tconst union = bys.map((by) => openUnion(by, from, pick)).find((u) => u !== undefined)\n",
				replacement: "\tconst union = undefined as UnionBinding | undefined\n",
				why: "A read's bindings are taken whole, a UNION's column holding no one value, as before: the check of R's key over two inserts' rows binds nothing, and the change is refused."
			}
		]
	}
)
