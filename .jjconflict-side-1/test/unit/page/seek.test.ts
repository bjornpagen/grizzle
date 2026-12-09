/**
 * The seeks of the window variants (packages/engine/src/lower/shapes/page/seek.ts).
 *
 * A window's start past an anchor is its seeks (seekRanges), each the keys before a run of one direction equal to
 * their boundaries and the run strictly past its own, one comparison; a window's rows are each seek's in turn. Checked
 * exhaustively against their definition, the declared lexicographic order: for every comparator sequence of one to
 * three keys in every direction combination, each key's values bounded by the window's own conditions on no side, from
 * below, from above or both, each seek (strictly after or before), and every tuple and boundary over a three-value
 * domain, a direct evaluation of the emitted SQL expressions finds the tuple in a seek exactly where the declared order
 * puts it past the boundary, in one seek at most, every tuple of a seek before every tuple of the seeks after it in the
 * fetch order; there is one seek for each run of keys of one direction whose first key is bounded on no side its
 * comparison starts from, an equality prefix and one strict comparison, so a window whose keys share a direction and no
 * bound is one, and no row comparison is led by a key bounded on the side it starts from, which nbtree would start its
 * scan at (seek.ts Seek); the seek predicate, their disjunction, agrees with the order; and the empty comparison tuple
 * of the zero-column relation, which nothing strictly follows or precedes, is one seek of no rows.
 *
 * A backward fetch reverses every direction of an order, and reversing twice is the order: checked on every order of
 * one to four keys.
 *
 * Oracles: the declared lexicographic order, a specification, for the seeks; each key's opposite direction for the
 * reversal.
 *
 * Features: zero to three keys; keys of mixed directions, several seeks; a key bounded on its seek's side, several
 * seeks of one direction.
 */

import { assert, nonEmpty } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { array, element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { statedFieldName } from "#compiler/core/field-name.ts"
import { directions, opposite } from "#compiler/core/order.ts"
import type { CompletedOrder } from "#compiler/ir/rel.ts"
import {
	rangePredicate,
	reversedCompletedOrder,
	reversedOrder,
	seekPredicate,
	seekRanges
} from "#compiler/lower/shapes/page/seek.ts"
import { asc, col, desc } from "#compiler/sql/build.ts"
import {
	boundSequences,
	declared,
	directionSets,
	evaluate,
	expected,
	keysOf,
	ledUnbounded,
	names,
	runsOf,
	shownBounds,
	type SeekFeature,
	seekShape,
	seeks,
	shownTuple,
	tuples
} from "#test/unit/page/seek.fixtures.ts"

/**
 * A window's seeks hold exactly the tuples the declared order puts past the boundary, each in one seek, in the fetch
 * order, one seek a run of keys of one direction led by a key bounded on no side it starts from, each an equality prefix
 * and one strict comparison.
 */
export const aWindowsSeeksHoldTheTuplesPastItsBoundaryEachInOneInTheFetchOrderOneARunOfOneDirection =
	property.exhaust(
		finite((source) => {
			const m = source.draw(element([0, 1, 2, 3]))
			return {
				dirs: source.draw(element(nonEmpty(directionSets(m), "the direction sets"))),
				bounds: source.draw(element(nonEmpty(boundSequences(m), "the bound sequences"))),
				seek: source.draw(element(seeks)),
				m
			}
		}),
		{
			needs: {},
			situations: [
				"0 keys",
				"1 keys",
				"2 keys",
				"3 keys",
				"keys of mixed directions, several seeks",
				"a key bounded on its seek's side leads no run of several"
			] satisfies ReadonlyArray<Reached<SeekFeature>>,
			check:
				(_, c: Case<SeekFeature>) =>
				({ dirs, bounds, seek, m }) =>
					Effect.sync(() => {
						c.note(m === 0 ? "0 keys" : m === 1 ? "1 keys" : m === 2 ? "2 keys" : "3 keys")
						const keys = keysOf(dirs, bounds)
						const ranges = seekRanges(keys, seek, names)
						const predicates = Arr.map(ranges, (r) => rangePredicate(keys, r, seek, names))
						const shown = `${Arr.join(dirs, ",")} bounded ${shownBounds(bounds)} ${Formatter.format(seek)}`
						assert.equal(
							ranges.length,
							runsOf(dirs, bounds, seek),
							`${shown}: one seek a run of one direction, led by a key bounded on no side it starts from`
						)
						if (runsOf(dirs, [], seek) > 1) {
							c.note("keys of mixed directions, several seeks")
						}
						if (ranges.length > runsOf(dirs, [], seek)) {
							c.note("a key bounded on its seek's side leads no run of several")
						}
						for (const p of predicates) {
							assert.ok(
								seekShape(p),
								`${shown}: a seek is an equality prefix and one strict comparison`
							)
							assert.ok(
								ledUnbounded(p, bounds),
								`${shown}: a row comparison is led by a key bounded on no side it starts from`
							)
						}
						const predicate = seekPredicate(keys, seek, names)
						for (const bound of tuples(m)) {
							const placed = Arr.map(tuples(m), (t) => ({
								t,
								seeks: Arr.filter(
									Arr.map(predicates, (p, at) => ({ p, at })),
									({ p }) => evaluate(p, t, bound) === true
								)
							}))
							for (const { t, seeks: holding } of placed) {
								const past = expected(seek, declared(dirs)(t, bound))
								const at = `${shown} ${shownTuple(t)} vs ${shownTuple(bound)}`
								assert.equal(
									holding.length,
									past ? 1 : 0,
									`${at}: in one seek exactly where past the boundary`
								)
								assert.equal(
									evaluate(predicate, t, bound) === true,
									past,
									`${at}: the seek predicate`
								)
							}
							for (const a of placed) {
								for (const b of placed) {
									const [sa, sb] = [a.seeks[0]?.at, b.seeks[0]?.at]
									if (sa !== undefined && sb !== undefined && sa < sb) {
										assert.ok(
											expected(seek, declared(dirs)(b.t, a.t)),
											`${shown} past ${shownTuple(bound)}: ${shownTuple(a.t)} of seek ${String(sa)} before ${shownTuple(b.t)} of seek ${String(sb)} in the fetch order`
										)
									}
								}
							}
						}
					}),
			oracle: { kind: "specification", name: "the declared lexicographic order" },
			box: "every direction set of zero to three keys, every bound of each key, each seek, every tuple and boundary over three values",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/sql/build.ts",
					original: '\targs.length === 1 ? args[0] : { kind: "or", args }',
					replacement: '\targs.length === 1 ? { kind: "or", args } : args[0]',
					why: 'Operator mutant (arm-swap) at packages/engine/src/sql/build.ts:285 in or: `args.length === 1 ? args[0] : { kind: "or", args }` becomes `args.length === 1 ? { kind: "or", args } : args[0]`; the property fails (lane CATCH, grizzle 0baff5d6).'
				},
				{
					file: "packages/engine/src/lower/shapes/page/seek.ts",
					original: "\tleader.direction === next.direction &&\n",
					replacement: "",
					why: "A run of keys ranges both directions: a keyset of mixed directions is one row comparison, whose one operator compares the descending key as ascending, and the seek holds the tuples before the boundary."
				},
				{
					file: "packages/engine/src/lower/shapes/page/seek.ts",
					original: "keys.length })).toReversed()\n",
					replacement: "keys.length }))\n",
					why: "The seeks run in the FROM order of their runs, the shortest equality prefix first: the window concatenates the rows past the first key's boundary before those tying it, out of the fetch order."
				},
				{
					file: "packages/engine/src/lower/shapes/page/seek.ts",
					original: "\t!leader.bounds.has(startSide(operator(leader.direction, seek))) &&\n",
					replacement: "",
					why: "A key the window's own conditions bound on its seek's side leads a row comparison of several keys: den's queue before (a, s) under `available <= now` reads `ROW(available, step) < (a, s)`, which nbtree starts at now, reading every entry between now and a."
				},
				{
					file: "packages/engine/src/lower/shapes/page/seek.ts",
					original: '(op === ">" ? "lower" : "upper")',
					replacement: '(op === ">" ? "upper" : "lower")',
					why: "A key's bound is read on the side its comparison ends at: a key bounded on the side its row comparison starts from leads it, and one bounded at the far end, which nbtree reads past alone, is a seek of its own."
				},
				{
					file: "packages/engine/src/lower/shapes/page/seek.ts",
					original: "\t\t\t\t? runs\n",
					replacement: "\t\t\t\t? { leader: k, starts: runs.starts }\n",
					why: "A run's bound is read at its last key, not its first: a key bounded on its seek's side past a run's first splits the run, a seek more than its row comparison needs, and one leading it after an unbounded key leads it still."
				}
			]
		}
	)

/** Window variants reverse every direction of an order for a backward fetch, and reversing twice is the order. */
export const windowVariantsReverseEveryDirectionOfAnOrderForABackwardFetchAndReversingTwiceIsTheOrder =
	property.exhaust(finite(array(element(directions), { min: 1, max: 4 })), {
		needs: {},
		situations: [],
		check: () => (dirs) =>
			Effect.sync(() => {
				const items = Arr.map(dirs, (d, i) =>
					d === "asc" ? asc(col("r", `c${i}`)) : desc(col("r", `c${i}`))
				)
				assert.deepEqual(
					reversedOrder(items),
					Arr.map(dirs, (d, i) =>
						opposite(d) === "asc" ? asc(col("r", `c${i}`)) : desc(col("r", `c${i}`))
					)
				)
				const order: CompletedOrder = {
					keys: Arr.map(dirs, (dir, i) => ({ column: statedFieldName(`c${i}`), dir }))
				}
				assert.deepEqual(reversedCompletedOrder(order), {
					keys: Arr.map(dirs, (dir, i) => ({
						column: statedFieldName(`c${i}`),
						dir: opposite(dir)
					}))
				})
				assert.deepEqual(reversedCompletedOrder(reversedCompletedOrder(order)), order)
			}),
		oracle: { kind: "specification", name: "each key's opposite direction" },
		box: "every order of one to four keys",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/page/seek.ts",
				original: "\titems.map(reversedItem)",
				replacement: "\titems.map((item, i) => (i > 0 ? item : reversedItem(item)))",
				why: "reversedOrder reverses the first key alone; the reversal property fails."
			}
		]
	})
