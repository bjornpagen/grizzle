/**
 * A union's keys rest on the same premises, and it names its column by the same name, in every order of its arms'
 * conjuncts (logical/props.ts FixedNames, commonNames). The names of a column an arm fixes are a set: its region's two
 * equalities `no = 0` and `no = 1` fix it to 0 and to 1 in either order. The column's first name, the one its closure
 * names it by, was given the closure's derivation of the column, which rests on everything the step's row reaches
 * beside it, where every later name rests on the steps that give it alone; and the union's names were in its first
 * arm's order. So the conjunct an arm states first decided which derivation a name the union shares rests on, and with
 * it whether the union's key rests on Visit's primary key, and which name the union names its column by.
 *
 * The box (conjunct-order.fixtures.ts), exhausted: a union of two reads of Visit, keyed by `no`, the first arm fixing
 * `no` by its head to 0 or by two equalities, to 0 and 1, 0 and the parameter p, or 1 and p, the second by two
 * equalities alike; each compiled in every order of its arms' equalities.
 *
 * Property, per case: every order's reading is the first order's: each node's keys, by its place in the DAG, with the
 * context and the premises each rests on, and the names the union fixes `no` to, in their order. Oracle:
 * specification, the analysis's own reading of another order of the same conjuncts.
 *
 * Features: the union sharing no name of `no`, one, or two.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	ordersOf,
	pairedGen,
	readingOf
} from "#test/unit/analysis/logical/conjunct-order.fixtures.ts"

type Feature = "no name shared" | "one name shared" | "two names shared"

/** A union's keys rest on the same premises, and it names its column alike, in every order of its arms' conjuncts. */
export const aUnionsKeysAndTheNameItFixesItsColumnByAreAlikeInEveryOrderOfItsArmsConjuncts =
	property.exhaust(finite(pairedGen), {
		box: "a union of two reads of Visit, the first fixing its key no by its head to 0 or by two equalities (0 and 1, 0 and the parameter p, 1 and p), the second by two equalities alike, in every order of each arm's equalities",
		needs: {},
		situations: ["no name shared", "one name shared", "two names shared"] satisfies ReadonlyArray<
			Reached<Feature>
		>,
		check: (_, c: Case<Feature>) => (paired) =>
			Effect.sync(() => {
				const [first, ...others] = Arr.map(ordersOf(paired), (orders) => ({
					orders,
					reading: readingOf(paired, orders)
				}))
				assert.ok(first !== undefined, "a case's first order")
				for (const other of others) {
					assert.deepEqual(
						other.reading,
						first.reading,
						`${paired.first} beside ${paired.second}, its equalities ${other.orders[0]} and ${other.orders[1]}: every node's keys and the union's names of no are those of its equalities as stated`
					)
				}
				const shared = first.reading.names.length
				c.note(
					shared === 0 ? "no name shared" : shared === 1 ? "one name shared" : "two names shared"
				)
			}),
		oracle: {
			kind: "specification",
			name: "the analysis's reading of the same union with its arms' equalities as stated: each node's keys with their contexts and premises, and the union's names of no"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/logical/props.ts",
				original:
					"\t\t\treaching.held.add([{ name: first, derivation: reaching.firstDerivation() }])\n",
				replacement:
					"\t\t\treaching.held.add([{ name: first, derivation: derivation(reached, [p]) }])\n",
				why: "A column's first name rests on the closure's derivation of it, everything the step's row reaches beside it: the union of Visit's rows at no 0 beside the arm fixing no to 0 and 1 is keyed by seq resting on Visit's primary key where that arm states no = 0 first, and on nothing where it states no = 1 first."
			},
			{
				file: "packages/engine/src/logical/props.ts",
				original:
					"\t\t.toSorted((a, b) => compareStrings(fixedNameKey(a.name), fixedNameKey(b.name)))\n",
				replacement: "",
				why: "The union's names of no are in its first arm's order: the union of two arms each fixing no to 0 and 1 names no by 0 where the first arm states no = 0 first, and by 1 where it states no = 1 first."
			}
		]
	})
