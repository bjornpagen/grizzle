/**
 * The bindings a statement's reads joined on each other hold are the least fixpoint of its equalities (program/
 * isolation/extract.ts statementFacts `held`), each field of each read a node evaluated once and again only when a node
 * it reads grows: O(nodes + edges) evaluations for each value a node can hold, never once for each path. At 0a6e28ed a
 * read in a cycle of joined reads was resolved again on every path to it (metis's startAsStudent, 28.8 s for one
 * statement: n! paths through a class of n reads joined on each other), and, keyed by the reads above it on its path,
 * still n 2^(n - 1) times.
 *
 * The box: SELECT 1 FROM app.r AS r0 WHERE r0.c_a = $1 AND EXISTS (SELECT 1 FROM app.s AS s1, ..., app.s AS s<n-1>
 * WHERE s1.c_a = r0.c_a AND s1.c_a = s2.c_a AND ... AND s<n-2>.c_a = s<n-1>.c_a), one class of n - 1 joined reads and
 * the read they are equal to, for n from 3 to 8.
 *
 * Oracle: a model: every s<i>'s a bound to $1, which r0 holds; and the counted evaluations (kernel/calls.ts callCounts
 * of `evaluated`), against the bound the fixpoint proves: the n nodes once each, and each of the (n - 1)^2 edges once
 * for the one value r0's a holds.
 *
 * Budget: at most n + (n - 1)^2 evaluations: 57 for eight reads.
 */

import { assert } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { memberFacts } from "#compiler/program/isolation/extract.ts"
import {
	col,
	core,
	eq,
	exists,
	operandSelect,
	param,
	proved,
	select,
	table,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { writtenCorrelated } from "#compiler/sql/written.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import type { CountedFunction } from "#test/support/kernel/coverage.ts"
import { NAMES } from "#test/unit/program/isolation/extract.fixtures.ts"

/** The one function that evaluates a node of the statement's bindings. */
const evaluationSites = Object.freeze({
	evaluated: {
		file: "packages/engine/src/program/isolation/extract.ts",
		name: "evaluated"
	} satisfies CountedFunction
})

const one = targetAs(
	{ kind: "literal", value: { kind: "int", value: 1n }, type: types.integer },
	"x"
)

/** r0 at $1, and a class of `n - 1` reads of app.s beneath it, the first equal to r0's a, each to the next's. */
const joinedOf = (n: number) => {
	const inner = Array.from({ length: n - 1 }, (_, i) => `s${String(i + 1)}`)
	return select(
		proved(
			"keyed",
			core(
				[one],
				[table("app", "r", "r0")],
				[
					eq(col("r0", "c_a"), param(1, types.integer)),
					exists(writtenCorrelated, () =>
						operandSelect(
							core(
								[one],
								Arr.map(inner, (alias) => table("app", "s", alias)),
								[
									eq(col("s1", "c_a"), col("r0", "c_a")),
									...Array.from({ length: n - 2 }, (_, i) =>
										eq(col(`s${String(i + 1)}`, "c_a"), col(`s${String(i + 2)}`, "c_a"))
									)
								]
							)
						)
					)
				]
			)
		)
	)
}

/** A class of n - 1 joined reads beneath the read they equal settles in at most n + (n - 1)^2 evaluations. */
export const aClassOfJoinedReadsSettlesInEvaluationsLinearInItsEdges = property.exhaust(
	finite((source) => source.draw(element([3, 4, 5, 6, 7, 8]))),
	{
		box: "r0 at $1 and EXISTS over app.s s1..s<n-1>, s1.c_a = r0.c_a, each s<i>.c_a = s<i+1>.c_a, n from 3 to 8",
		needs: { calls: callCounting },
		situations: [],
		check: () => (n: number) =>
			Effect.gen(function* () {
				const [facts, counted] = yield* callCounts(
					Effect.sync(() =>
						memberFacts("member", [joinedOf(n)], NAMES, (_s, slot) => ({
							kind: "param",
							name: `p${String(slot)}`
						}))
					),
					evaluationSites
				)
				const inner = Arr.filter(facts.statements[0].reads, (r) => r.relation === "S")
				assert.equal(inner.length, n - 1, "one read of each s")
				for (const read of inner) {
					assert.deepEqual(
						read.bound,
						[{ field: "a", by: { kind: "param", name: "p1" } }],
						"each s's a bound to $1, which r0's a holds"
					)
				}
				const bound = n + (n - 1) ** 2
				assert.ok(
					counted.evaluated <= bound,
					`${String(n)} reads evaluated ${String(counted.evaluated)} times, at most ${String(bound)}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the counted evaluations, at most each node once and each edge once for the one value held"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\tconst n = nodeAt(body, read, field)\n\t\tsettle()\n",
				replacement: "\t\tnodes.clear()\n\t\tconst n = nodeAt(body, read, field)\n\t\tsettle()\n",
				why: "Each resolution settles the fields it asks for afresh, as a search per path did: a class of n reads settles its closure once for each of its members' columns, and the property fails."
			}
		]
	}
)
