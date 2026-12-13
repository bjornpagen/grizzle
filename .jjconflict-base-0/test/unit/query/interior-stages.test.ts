/**
 * A rule's Description holds the interior stages its clauses read, each once, numbered in the order the rule first reads
 * them (query/build/rule.ts finishRule), and no stage it made and never read: a stage made on a branch the callback did
 * not take, or made and never matched, is in no Description, so two callbacks that return one rule describe it alike.
 *
 * - **Property:** over each way a callback makes a stage it does not read, makes two and reads them out of order, or
 *   reads one twice, its rule's Description is the Description of the callback that makes exactly the stages it reads,
 *   in the order it reads them. Oracle: that callback, a second implementation.
 *
 * Features: a stage never matched, two read in the order opposite their making, one read twice.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { query, v } from "#compiler/public/query.ts"
import { Booking, descOf, Schedule } from "#test/support/unit/query/fixtures.ts"

type StageFeature =
	| "a stage never matched"
	| "two stages read opposite their making"
	| "a stage read twice"

/**
 * Each case: a callback's query, the query of the callback that makes exactly the stages it reads in the order it reads
 * them, and how many stages it reads.
 */
const cases = [
	{
		feature: "a stage never matched",
		stages: 1,
		made: () =>
			query(Schedule).rule((r) => {
				r.interior((inner) => {
					const { room } = v(Booking, "unread")
					return inner.match(Booking, { room }).find({ room })
				})
				const read = r.interior((inner) => {
					const { room } = v(Booking, "read")
					return inner.match(Booking, { room }).find({ room })
				})
				const { room } = v(read, "s")
				const { guest } = v(Booking, "sBooking")
				return r.match(read, { room }).match(Booking, { room, guest }).find({ guest })
			}),
		written: () =>
			query(Schedule).rule((r) => {
				const read = r.interior((inner) => {
					const { room } = v(Booking, "read")
					return inner.match(Booking, { room }).find({ room })
				})
				const { room } = v(read, "s")
				const { guest } = v(Booking, "sBooking")
				return r.match(read, { room }).match(Booking, { room, guest }).find({ guest })
			})
	},
	{
		feature: "two stages read opposite their making",
		stages: 2,
		made: () =>
			query(Schedule).rule((r) => {
				const second = r.interior((inner) => {
					const { room } = v(Booking, "second")
					return inner.match(Booking, { room }).find({ room })
				})
				const first = r.interior((inner) => {
					const { room, guest } = v(Booking, "first")
					return inner.match(Booking, { room, guest }).find({ room, guest })
				})
				const { room, guest } = v(first, "f")
				return r.match(first, { room, guest }).match(second, { room }).find({ guest })
			}),
		written: () =>
			query(Schedule).rule((r) => {
				const first = r.interior((inner) => {
					const { room, guest } = v(Booking, "first")
					return inner.match(Booking, { room, guest }).find({ room, guest })
				})
				const second = r.interior((inner) => {
					const { room } = v(Booking, "second")
					return inner.match(Booking, { room }).find({ room })
				})
				const { room, guest } = v(first, "f")
				return r.match(first, { room, guest }).match(second, { room }).find({ guest })
			})
	},
	{
		feature: "a stage read twice",
		stages: 1,
		made: () =>
			query(Schedule).rule((r) => {
				const stage = r.interior((inner) => {
					const { room } = v(Booking, "read")
					return inner.match(Booking, { room }).find({ room })
				})
				const { room } = v(stage, "s")
				const { room: other } = v(stage, "t")
				return r.match(stage, { room }).match(stage, { room: other }).find({ room, other })
			}),
		written: () =>
			query(Schedule).rule((r) => {
				const stage = r.interior((inner) => {
					const { room } = v(Booking, "read")
					return inner.match(Booking, { room }).find({ room })
				})
				const { room } = v(stage, "s")
				const { room: other } = v(stage, "t")
				return r.match(stage, { room }).match(stage, { room: other }).find({ room, other })
			})
	}
] as const

/** A rule's Description holds exactly the interior stages its clauses read, in the order it first reads them. */
export const aRulesDescriptionHoldsExactlyTheInteriorStagesItsClausesReadInTheOrderItFirstReadsThem =
	property.exhaust(
		finite((source) => source.draw(element(cases))),
		{
			needs: {},
			situations: [
				"a stage never matched",
				"two stages read opposite their making",
				"a stage read twice"
			] satisfies ReadonlyArray<Reached<StageFeature>>,
			check: (_, c: Case<StageFeature>) => (cell) =>
				Effect.sync(() => {
					const made = descOf(cell.made())
					const written = descOf(cell.written())
					const [arm] = made.stage.kind === "rules" ? made.stage.arms : []
					assert.ok(arm !== undefined, "the query has its one arm")
					assert.equal(arm.interiors.length, cell.stages, "one stage for each the rule reads")
					assert.deepEqual(
						Arr.map(arm.interiors, (i) => i.id),
						Arr.map(arm.interiors, (_, n) => `i${String(n)}`),
						"the stages are numbered in the order the rule reads them"
					)
					assert.deepEqual(made, written)
					c.note(cell.feature)
				}),
			oracle: {
				kind: "second-implementation",
				name: "the callback that makes exactly the stages it reads, in the order it reads them"
			},
			box: "each way a callback makes a stage it does not read, reads two out of order, or reads one twice",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/query/build/rule.ts",
					original:
						"\t\t\tconst known = interiors.get(ref)\n\t\t\tif (known !== undefined) {\n\t\t\t\treturn known.id\n\t\t\t}\n",
					replacement: "",
					why: "a stage read twice is recorded twice, under two ids, so the rule's Description holds a stage twice and its matches read two."
				}
			]
		}
	)
