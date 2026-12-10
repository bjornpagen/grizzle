/**
 * A read-back's surroundings, what decides its lowering besides its query, its names and its law model
 * (write/readback/lower.ts surroundings), digest no view of its catalog: its views are its law model's derived
 * relations' evidence, which the law model it is kept under fixes, where each read-back asked for digested every view's
 * keys and containments again (metis's suite generate at grizzle 55681334: 13 s of the change members' 41 s of
 * read-back lowering in `surroundings`, over an installation of 1,878 tables).
 *
 * The box: three of readback-placement's sketches (test/unit/write/readback-placement.fixtures.ts), each compiled over a
 * subject of its own, then compiled again over it twice, every read-back's program then kept and its query's digest
 * taken, and again over its artifacts with 1, 8 or 64 containments more among relations no query reads in their views.
 * The work is counted, never timed (kernel/calls.ts everyCallCount): the calls of the canonical encoder
 * (core/canonical.ts), which the surroundings' digest runs, and of the read-back module, whose loweredAfresh is a
 * lowering made.
 *
 * Oracle: the specification, a compile again over views of more containments working as one over its own.
 */

import { assert } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect, Formatter, Number as Num, String as Str } from "effect"
import { statedFieldName } from "#compiler/core/field-name.ts"
import type { ExistenceConstraint } from "#compiler/ir/evidence.ts"
import { everyCallCount } from "#test/support/kernel/calls.ts"
import {
	compiledSketch,
	freshSubject,
	type Sketch
} from "#test/unit/write/readback-placement.fixtures.ts"

/** Whether a module is the canonical encoder's or the read-back lowering's, whose calls a compile's read-back work is. */
const isCounted = (file: string): boolean =>
	Str.endsWith("core/canonical.ts")(file) || Str.endsWith("write/readback/lower.ts")(file)

/** `n` containments among relations no query reads, each its own pair. */
const unread = (n: number): ReadonlyArray<ExistenceConstraint> =>
	Array.from({ length: n }, (_, i) => ({
		from: { relation: `Unread${String(i)}` },
		to: { relation: `UnreadTarget${String(i)}` },
		fields: [{ from: statedFieldName("id"), to: statedFieldName("id") }],
		laws: [],
		context: "immediate"
	}))

/**
 * The sketches compiled, one for each source a read-back reads beside M's delta: nothing, another relation's delta, and
 * another relation's state, by an insert, a delete and a put of M.
 */
const sketches: readonly [Sketch, Sketch, Sketch] = [
	{
		op: "insert",
		beside: false,
		again: false,
		sides: "added",
		other: "A",
		written: "none",
		reads: "nothing"
	},
	{
		op: "delete",
		beside: true,
		again: false,
		sides: "removed",
		other: "Z",
		written: "first",
		reads: "delta"
	},
	{
		op: "put",
		beside: false,
		again: true,
		sides: "both",
		other: "A",
		written: "second",
		reads: "state"
	}
]

/**
 * A read-back's kept program is found whatever its catalog's views hold: compiled again over its artifacts with views of
 * 1, 8 or 64 containments more, a sketch makes as many calls of the canonical encoder and the read-back module as
 * compiled again over its own, lowering nothing afresh.
 */
export const aReadBacksSurroundingsDigestNoViewOfItsCatalog = property.exhaust(
	finite((s) => ({ sketch: s.draw(element(sketches)), more: s.draw(element([1, 8, 64])) })),
	{
		needs: { calls: callCounting },
		box: "three sketches, by an insert, a delete and a put, their read-backs reading nothing, a delta and a state beside M's, each compiled again over views of 1, 8 or 64 containments more",
		situations: [],
		check: () => (d) =>
			Effect.gen(function* () {
				const at = freshSubject()
				const work = (over: typeof at) =>
					Effect.map(
						everyCallCount(
							Effect.sync(() => compiledSketch(d.sketch, over)),
							isCounted
						),
						([, counts]) => Num.sumAll(counts.values())
					)
				/** Two compiles: the first keeps its programs; the second takes each kept query's digest, at its first comparison. */
				const warming = Effect.andThen(work(at), work(at))
				yield* warming
				const own = yield* work(at)
				const views = at.artifacts.views
				const more = yield* work({
					...at,
					artifacts: {
						...at.artifacts,
						views: { ...views, containments: [...views.containments, ...unread(d.more)] }
					}
				})
				assert.equal(
					more,
					own,
					`compiled again over views of ${String(d.more)} containments more, it works as over its own: ${Formatter.format(d)}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the canonical encoder's and the read-back module's calls, counted (kernel/calls.ts everyCallCount), alike over views of more containments"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/readback/lower.ts",
				original: "\t\t\tat.admission,\n\t\t\toptions.names.schema\n\t\t],\n",
				replacement:
					"\t\t\tat.admission,\n\t\t\toptions.names.schema,\n\t\t\toptions.schema.views\n\t\t],\n",
				why: "Each read-back's surroundings digest its catalog's views again: the work grows with every view's containment, and a kept program is missed over views of more, which it lowers again."
			}
		]
	}
)
