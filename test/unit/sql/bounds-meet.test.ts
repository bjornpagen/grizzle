/**
 * A level whose comparisons of one column with constants no value meets reads no row, PostgreSQL's equivalence classes'
 * false `const = const` and more (sql/bind.ts contradictoryClass): each comparison of a column with a constant, `=`,
 * `<>`, `<`, `<=`, `>` or `>=`, is a bound of the column's class, and two bounds no value meets both of, a lower bound
 * above an upper one, or equal to it where either is open, or a fixed value outside a bound, make the level empty. A
 * text's constants are ordered by their code points, pg_c_utf8's and C.UTF-8's order, and a UUID's by its bytes,
 * uuid_cmp's, read from its one spelling (sql/bind.ts spelledOrders). The binding compared a class's constants by `=`
 * and `<>` alone, so serving's read of a UUID between `ffff…` and `a0ee…`, which no value meets, was a range PostgreSQL
 * read through its index at every execution, the advice of an index the read never needed.
 *
 * Property: over R(id, k, x, t, u), a union of a read of R at two comparisons of x, t or u with constants, beside
 * `k = $1` or not, and a read of R at `k = 2`, reads both where some value of a dense order meets both comparisons
 * (bounds-meet.fixtures.ts `meet`); else its first read is pruned where it reads no placeholder, and read
 * `WHERE false` beside $1 where it reads one (sql/bind.ts Binder body, `emptyWhere`).
 *
 * A range beside an OR of a column it binds reads each of the OR's arms by a seek of its own (sql/bind.ts besideArms,
 * Binder `#armed`), the range's bounds beside the arm, so its column is read once, by each seek's index condition,
 * never again in a filter beside the range's (Law 2), and a seek whose arm the range meets not is an arm of the seeks'
 * union no value meets, pruned. An arm that fixes the column at a point reads the range's bounds at the point
 * (sql/bind.ts besideArm), `$3 >= $1 AND $3 <= $2` beside `x = $3`, gates that read no row, so its equality answers
 * every condition of its seek that reads one.
 *
 * Property: over R, a read at `k = 1`, a range of x and an OR, of x, of id, of x one of whose arms the range meets not,
 * or of x at two points, reads the seeks the specification states (bounds-meet.fixtures.ts `rangeSpecified`), each
 * with the comparisons of x and the gates it holds.
 *
 * Oracle: the specification of the binding's bounds (sql/bind.ts contradictoryClass) and of its arms (Binder
 * `#armed`).
 *
 * Features: each type's two constants in each order, each pair of comparisons, with and without a placeholder; each
 * OR beside a range.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { bindSelect } from "#compiler/sql/bind.ts"
import { AdviceScope } from "#compiler/sql/naming.ts"
import {
	type Bound,
	type Bounds,
	catalog,
	comparisons,
	type Kind,
	kindList,
	meet,
	type Or,
	ors,
	rangeSpecified,
	rangeStatementOf,
	readsOf,
	seekConditionsOf,
	specified,
	unionOf
} from "#test/unit/sql/bounds-meet.fixtures.ts"

/** Every bound of a column: each comparison at each of its type's two constants. */
const bounds = Arr.flatMap(comparisons, (op) =>
	Arr.map([0, 1] as const, (rank): Bound => ({ op, rank }))
)

/** Every case of the union: each type, each pair of its bounds, with and without $1. */
const unions = Arr.flatMap(kindList, (kind) =>
	Arr.flatMap(bounds, (first) =>
		Arr.flatMap(bounds, (second) =>
			Arr.map([false, true] as const, (placeholder): Bounds => ({
				kind,
				bounds: [first, second],
				placeholder
			}))
		)
	)
)

const situations = [
	"an integer's bounds that meet",
	"an integer's bounds no value meets",
	"a text's bounds that meet",
	"a text's bounds no value meets",
	"a UUID's bounds that meet",
	"a UUID's bounds no value meets"
] as const

type Situation = (typeof situations)[number]

const kindNames = {
	integer: "an integer's",
	text: "a text's",
	uuid: "a UUID's"
} as const satisfies { readonly [K in Kind]: string }

/** Two comparisons of one column with constants that no value meets make their level empty, whatever the column's type. */
export const aLevelWhoseBoundsNoValueMeetsReadsNoRow = property.exhaust(
	finite((source) => source.draw(element(unions))),
	{
		needs: {},
		situations: situations satisfies ReadonlyArray<Reached<Situation>>,
		check: (_, c: Case<Situation>) => (b) =>
			Effect.sync(() => {
				c.note(`${kindNames[b.kind]} bounds ${meet(b.bounds) ? "that meet" : "no value meets"}`)
				const bound = bindSelect(unionOf(b), new AdviceScope(), catalog)
				assert.deepEqual(
					readsOf(bound.statement),
					specified(b),
					"what the union reads of each of its reads"
				)
			}),
		oracle: {
			kind: "specification",
			name: "the binding's bounds of a class (sql/bind.ts contradictoryClass)"
		},
		show: Formatter.format,
		box: "integers 1 and 2, texts B and a, UUIDs a0ee… and B000…, each pair of the six comparisons at them, beside $1 and not",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\t"<": { ">": ">", ">=": ">" },\n',
				replacement: '\t"<": {},\n',
				why: "An open upper bound below a lower one meets it: `x < 1 AND x > 2` is a read of R, as serving's UUID between `ffff…` and `a0ee…` was read through its index."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\t"<=": { ">": ">", ">=": ">=" },\n',
				replacement: '\t"<=": { ">": ">=", ">=": ">=" },\n',
				why: "A closed upper bound meets an open lower one at its own value: `x <= 1 AND x > 1` is a read of R."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t? spelledOrders[l.kind](l.text, r.text)\n",
				replacement: "\t\t? (l.text === r.text ? 0 : undefined)\n",
				why: "Texts and UUIDs are ordered by their equality alone, as before: `t >= 'a' AND t <= 'B'` and serving's UUID between `ffff…` and `a0ee…` are reads of R."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\ttext: (a, b) => compareValues({ carrier: "text" }, a, b),\n',
				replacement: "\ttext: (a, b) => Math.sign(a.localeCompare(b)) as -1 | 0 | 1,\n",
				why: "A text is ordered by a natural language's collation, `a` before `B`, where a grizzle column's and a literal's are pg_c_utf8's and C.UTF-8's code points: `t >= 'B' AND t <= 'a'`, which `B`, 66, meets, is pruned."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\t\treturn uuid.ok ? { kind: "uuid", text: uuid.value } : undefined\n',
				replacement: '\t\treturn uuid.ok ? { kind: "uuid", text: v.text } : undefined\n',
				why: "A UUID is ordered by its spelling's text, the uppercase `B000…` before `a0ee…`, where uuid_cmp orders its bytes, 0xa0 before 0xb0: `u >= 'a0ee…' AND u <= 'B000…'`, which `a0ee…` meets, is pruned."
			}
		]
	}
)

/** A range beside an OR of a column it binds reads each arm by a seek of its own, and prunes an arm the range meets not. */
export const aRangeBesideAnOrOfItsKeyReadsEachArmByASeek = property.exhaust(
	finite((source) => source.draw(element(ors))),
	{
		needs: {},
		situations: ors satisfies ReadonlyArray<Reached<Or>>,
		check: (_, c: Case<Or>) => (o) =>
			Effect.sync(() => {
				c.note(o)
				const bound = bindSelect(rangeStatementOf(o), new AdviceScope(), catalog)
				assert.deepEqual(
					seekConditionsOf(bound.statement),
					rangeSpecified(o),
					`${o}: the comparisons of x and the gates each seek holds`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the binding's arms of an OR (sql/bind.ts Binder #armed)"
		},
		show: Formatter.format,
		box: "a read of R at k = 1 and a range of x beside each of four ORs",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\t\t\t\tarms: (c) => exprFacts(c).columns.some((x) => x.table === written && bound.has(x.column)),\n",
				replacement: "\t\t\t\tarms: () => false,\n",
				why: "A range's OR is never read by its arms: an OR of x is a filter beside the range, x read again at each entry the range finds (Law 2), as serving's UUID range beside `u <= $6 OR u = '0000…'` was."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\treturn beside.flatMap((c) => asCondition(readAtValues(c, written, values)))\n",
				replacement: "\treturn beside\n",
				why: "An arm's seek reads the range beside it as the range stands, `x >= $1 AND x <= $2` beside `x = $3`, which the arm's equality answers not: the OR of points stays a filter of the range's one read, x read again at each entry the range finds (Law 2)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t\tconst conjuncts = stated.filter((s) => qualifiersOf(s).has(written))\n",
				replacement: "\t\t\t\tconst conjuncts = stated\n",
				why: "An arm's gates are asked of its index, `$3 >= $1`, which reads no row and which no index answers: the OR of points stays a filter of the range's one read, x read again at each entry the range finds (Law 2)."
			}
		]
	}
)
