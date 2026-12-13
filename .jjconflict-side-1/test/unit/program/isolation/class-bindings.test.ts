/**
 * A column whose equality class holds no value the call holds is bound to every stored column the class holds, each
 * once, in the order the class's equalities name them (program/isolation/extract.ts bindingsOf, facts.ts ReadBinding
 * `stored` `at`), so a rule can take any of them (analysis/isolation/class-keys.test.ts); before, it was bound to the
 * class's anchor alone (metis G3, lane GREEN4).
 *
 * The box: SELECT 1 FROM app.w AS w, app.r AS r, app.s AS s WHERE <two equalities of their a columns>, the class
 * {w.c_a, r.c_a, s.c_a}, its equalities drawn in each order of s = w and w = r: 2 cases.
 *
 * Oracle: a model: each read's a is bound to the other two reads' a, in the order the equalities first name them.
 */

import { assert } from "@bjornpagen/testing/assert"
import { boolean, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { storedFields } from "#compiler/analysis/isolation/facts.ts"
import { memberFacts } from "#compiler/program/isolation/extract.ts"
import { col, core, eq, proved, select, table, targetAs, types } from "#compiler/sql/build.ts"
import { NAMES } from "#test/unit/program/isolation/extract.fixtures.ts"

const PAIRS = { "s = w": ["s", "w"], "w = r": ["w", "r"] } as const

type Pair = keyof typeof PAIRS

/** The equalities' order: s = w first, or w = r first. */
const orderOf = (wFirst: boolean): readonly [Pair, Pair] =>
	wFirst ? ["w = r", "s = w"] : ["s = w", "w = r"]

const READS = ["w", "r", "s"] as const

/** Each read's a bound to the other reads' a, by their place in FROM, in the order the equalities first name them. */
const expectedOf = (order: readonly [Pair, Pair]) =>
	Arr.map(READS, (alias) =>
		Arr.map(
			Arr.filter(Arr.dedupe(Arr.flatMap(order, (p) => PAIRS[p])), (other) => other !== alias),
			(other) => ({ uses: [], read: READS.indexOf(other), field: "a" })
		)
	)

export const aColumnWhoseClassHoldsOnlyStoredColumnsIsBoundToEachOfThem = property.exhaust(
	finite(boolean),
	{
		box: "SELECT 1 FROM app.w, app.r, app.s WHERE s.c_a = w.c_a and w.c_a = r.c_a, in each order",
		needs: {},
		situations: [],
		check: () => (wFirst: boolean) =>
			Effect.sync(() => {
				const order = orderOf(wFirst)
				const statement = select(
					proved(
						"keyed",
						core(
							[
								targetAs(
									{ kind: "literal", value: { kind: "int", value: 1n }, type: types.integer },
									"x"
								)
							],
							Arr.map(READS, (alias) => table("app", alias, alias)),
							Arr.map(order, (p) => eq(col(PAIRS[p][0], "c_a"), col(PAIRS[p][1], "c_a")))
						)
					)
				)
				const facts = memberFacts("member", [statement], NAMES, (_s, n) => ({
					kind: "param",
					name: `p${n}`
				}))
				assert.deepEqual(
					Arr.map(facts.statements[0].reads, (r) =>
						Arr.flatMap(r.bound, (b) => storedFields(b.by))
					),
					expectedOf(order),
					`${Arr.join(order, ", ")}: each read's a bound to the other two reads' a`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "a model: each read bound to the other reads' column, in the order the equalities first name them"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					'\t\treturn two === undefined ? one : { kind: "class", members: [one, two, ...more] }\n',
				replacement: "\t\treturn one\n",
				why: "A class is bound to its anchor alone, as before GREEN4: each read's a names one other read; the property fails."
			}
		]
	}
)
