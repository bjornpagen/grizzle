/** What the property of total-folds.test.ts reads: its schema, its reads, its facts and the host's model of them. */

import { type Gen, int, subset } from "@bjornpagen/testing/gen"
import { Array as Arr, Record as Rec } from "effect"
import { Logic } from "#compiler/public/compute.ts"
import { closedId, float8, int4, Money, money } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { closed, relation, schema } from "#compiler/public/schema.ts"
import { fixtureTemplate } from "#test/support/pg/reads/support.ts"

/** A parent, the rows every read attaches to. */
const P = relation("P", { k: int4 }, ["k"])

/** A parent's children, at its k, each with an integer, a float and an amount to sum. */
const C = relation("C", { k: int4, i: int4, x: int4, f: float8, m: money }, ["k", "i"])

/**
 * C's rows again, keyed by i before k, so no prefix of its key binds k: a fold of its rows at a parent's k is derived
 * whole, every k's group at once, and joined to the parents (lower/optimize/cte-policy attachmentRead `whole`), a
 * parent with no group given the fold's identities, where C's are read at each parent's k.
 */
const D = relation("D", { k: int4, i: int4, x: int4, f: float8, m: money }, ["i", "k"])

/** A closed relation of no row, keyed by a roster's id: a child that matches it is proved empty (ir/rel.ts emptiedBy). */
const Mark = closed.ordered("Mark", ["mark"])
const None = closed.relation("None", { mark: closedId(Mark) }, ["mark"], [])

export const TotalFolds = schema("TotalFolds", [Mark, P, C, D, None], [])

const parents = query(TotalFolds).rule((r) => {
	const { k } = v(P, "parent")
	return r.match(P, { k }).find({ k })
})

/**
 * Each read: every parent, its child one fold of C's rows at the parent's k, stated one: a count; a count of the rows
 * whose x is at least 1; a sum of an integer, of a float and of an amount; a count beside a sum; a count beside the
 * parent's k, a parent variable among the fold's terms; a count of C's rows beside None's, an input proved empty, and
 * one under a filter beside the parent's k, whose region the simplifier empties beneath the filter; a count beside
 * the parent's k under a filter fixing that k (equal to 2) or bounding it (at least 2), the fold's key restricted where
 * a parent fails it, so its child is the count 0 at its own k, never no row and never another parent's; and,
 * stated an array, two rules, each a count beside its own arm's literal, the second's beside None's; and, over D, whose
 * key binds no k, a count, a sum of an integer and of a float, and a count beside the parent's k, each derived whole.
 */
const readsOf = {
	counted: parents.attach(
		"n",
		(p) =>
			query(TotalFolds).rule((r) => {
				const { i, x, f, m } = v(C, "c")
				return r.match(C, { k: p.k, i, x, f, m }).find({ n: r.count() })
			}),
		"one"
	),
	filtered: parents.attach(
		"n",
		(p) =>
			query(TotalFolds).rule((r) => {
				const { i, x, f, m } = v(C, "c")
				return r.match(C, { k: p.k, i, x, f, m }).where(Logic.ge(x, 1)).find({ n: r.count() })
			}),
		"one"
	),
	summed: parents.attach(
		"n",
		(p) =>
			query(TotalFolds).rule((r) => {
				const { i, x, f, m } = v(C, "c")
				return r.match(C, { k: p.k, i, x, f, m }).find({ s: r.sum(x) })
			}),
		"one"
	),
	floated: parents.attach(
		"n",
		(p) =>
			query(TotalFolds).rule((r) => {
				const { i, x, f, m } = v(C, "c")
				return r.match(C, { k: p.k, i, x, f, m }).find({ s: r.sum(f) })
			}),
		"one"
	),
	amounted: parents.attach(
		"n",
		(p) =>
			query(TotalFolds).rule((r) => {
				const { i, x, f, m } = v(C, "c")
				return r.match(C, { k: p.k, i, x, f, m }).find({ s: r.sum(m) })
			}),
		"one"
	),
	both: parents.attach(
		"n",
		(p) =>
			query(TotalFolds).rule((r) => {
				const { i, x, f, m } = v(C, "c")
				return r.match(C, { k: p.k, i, x, f, m }).find({ n: r.count(), s: r.sum(x) })
			}),
		"one"
	),
	keyed: parents.attach(
		"n",
		(p) =>
			query(TotalFolds).rule((r) => {
				const { i, x, f, m } = v(C, "c")
				return r.match(C, { k: p.k, i, x, f, m }).find({ k: p.k, n: r.count() })
			}),
		"one"
	),
	emptied: parents.attach(
		"n",
		(p) =>
			query(TotalFolds).rule((r) => {
				const { i, x, f, m } = v(C, "c")
				const { mark } = v(None, "none")
				return r.match(C, { k: p.k, i, x, f, m }).match(None, { mark }).find({ n: r.count() })
			}),
		"one"
	),
	emptiedFiltered: parents.attach(
		"n",
		(p) =>
			query(TotalFolds).rule((r) => {
				const { i, x, f, m } = v(C, "c")
				const { mark } = v(None, "none")
				return r
					.match(C, { k: p.k, i, x, f, m })
					.match(None, { mark })
					.where(Logic.ge(x, 1))
					.find({ k: p.k, n: r.count() })
			}),
		"one"
	),
	keyFixed: parents.attach(
		"n",
		(p) =>
			query(TotalFolds).rule((r) => {
				const { i, x, f, m } = v(C, "c")
				return r
					.match(C, { k: p.k, i, x, f, m })
					.where(Logic.eq(p.k, 2))
					.find({ k: p.k, n: r.count() })
			}),
		"one"
	),
	keyBounded: parents.attach(
		"n",
		(p) =>
			query(TotalFolds).rule((r) => {
				const { i, x, f, m } = v(C, "c")
				return r
					.match(C, { k: p.k, i, x, f, m })
					.where(Logic.ge(p.k, 2))
					.find({ k: p.k, n: r.count() })
			}),
		"one"
	),
	wholeCounted: parents.attach(
		"n",
		(p) =>
			query(TotalFolds).rule((r) => {
				const { i, x, f, m } = v(D, "d")
				return r.match(D, { k: p.k, i, x, f, m }).find({ n: r.count() })
			}),
		"one"
	),
	wholeSummed: parents.attach(
		"n",
		(p) =>
			query(TotalFolds).rule((r) => {
				const { i, x, f, m } = v(D, "d")
				return r.match(D, { k: p.k, i, x, f, m }).find({ s: r.sum(x) })
			}),
		"one"
	),
	wholeFloated: parents.attach(
		"n",
		(p) =>
			query(TotalFolds).rule((r) => {
				const { i, x, f, m } = v(D, "d")
				return r.match(D, { k: p.k, i, x, f, m }).find({ s: r.sum(f) })
			}),
		"one"
	),
	wholeKeyed: parents.attach(
		"n",
		(p) =>
			query(TotalFolds).rule((r) => {
				const { i, x, f, m } = v(D, "d")
				return r.match(D, { k: p.k, i, x, f, m }).find({ k: p.k, n: r.count() })
			}),
		"one"
	),
	united: parents.attach(
		"n",
		(p) =>
			query(TotalFolds)
				.rule((r) => {
					const { i, x, f, m } = v(C, "c")
					return r.match(C, { k: p.k, i, x, f, m }).find({ arm: 1, n: r.count() })
				})
				.rule((r) => {
					const { i, x, f, m } = v(C, "c")
					const { mark } = v(None, "none")
					return r
						.match(C, { k: p.k, i, x, f, m })
						.match(None, { mark })
						.find({ arm: 2, n: r.count() })
				}),
		"array"
	)
} as const

export type Read = keyof typeof readsOf
export const reads: ReadonlyArray<Read> = Rec.keys(readsOf)

/** Every read, by its name: the programs its login's workload holds. */
export const totalInstall = Object.freeze({ label: "totalfolds", programs: readsOf })

/** TotalFolds installed as `grizzle generate` drafts it, once per member: the template every case clones. */
export const totalTemplate = fixtureTemplate(import.meta, TotalFolds, totalInstall)

interface Child {
	readonly k: number
	readonly i: number
	readonly x: number
}

interface Facts {
	readonly parents: ReadonlyArray<number>
	readonly children: ReadonlyArray<Child>
}

/** Parents, a subset of k 1 to 3, and children, a subset of k 1 to 4 (4 no parent's) and i 1 to 2, x 0 to 2 each. */
export const factsGen: Gen<Facts> = (source) => ({
	parents: source.draw(subset([1, 2, 3], { min: 1, max: 3 })),
	children: Arr.map(
		source.draw(
			subset(
				Arr.flatMap([1, 2, 3, 4], (k) => Arr.map([1, 2], (i) => ({ k, i }))),
				{ min: 0, max: 5 }
			)
		),
		(c) => ({ ...c, x: source.draw(int(0, 2)) })
	)
})

/** A child's stored row: its float x - 1 and its amount x minor units, so a float total of no row is IEEE 754's -0. */
export const storedOf = (c: Child) => ({ ...c, f: c.x - 1, m: Money.of(BigInt(c.x)) })

/**
 * A parent's child as a read delivers it, each cell as text: its fold's values by their head names; an array's, each
 * element's count by its arm.
 */
export type Delivered = Readonly<Record<string, string>>

/** A float as its text, -0 apart from 0. */
const floatText = (x: number): string => (Object.is(x, -0) ? "-0" : String(x))

/**
 * The model: each parent's one child, a fold over its rows of C, every fold its identity where the parent has none: a
 * count 0, a sum of integers 0, of amounts 0 minor units, of floats -0, the sum of no float and of only -0s.
 */
export const expected = (read: Read, facts: Facts): ReadonlyArray<readonly [number, Delivered]> =>
	Arr.map(facts.parents, (k) => {
		const rows = Arr.filter(facts.children, (c) => c.k === k)
		const counted = (cs: ReadonlyArray<Child>) => String(cs.length)
		const summed = (cs: ReadonlyArray<Child>) => String(Arr.reduce(cs, 0, (t, c) => t + c.x))
		const children: Readonly<Record<Read, Delivered>> = {
			counted: { n: counted(rows) },
			filtered: { n: counted(Arr.filter(rows, (c) => c.x >= 1)) },
			summed: { s: summed(rows) },
			floated: { s: floatText(Arr.reduce(rows, -0, (t, c) => t + (c.x - 1))) },
			amounted: { s: summed(rows) },
			both: { n: counted(rows), s: summed(rows) },
			keyed: { k: String(k), n: counted(rows) },
			emptied: { n: "0" },
			emptiedFiltered: { k: String(k), n: "0" },
			keyFixed: { k: String(k), n: counted(k === 2 ? rows : []) },
			keyBounded: { k: String(k), n: counted(k >= 2 ? rows : []) },
			wholeCounted: { n: counted(rows) },
			wholeSummed: { s: summed(rows) },
			wholeFloated: { s: floatText(Arr.reduce(rows, -0, (t, c) => t + (c.x - 1))) },
			wholeKeyed: { k: String(k), n: counted(rows) },
			united: { "1": counted(rows), "2": "0" }
		}
		return [k, children[read]] as const
	})

export type TotalFeature =
	| "a parent with no child row"
	| "a parent with several child rows"
	| "a parent whose rows the filter drops"
	| "a child of no parent"

/** What the facts reach: a parent with no child, one with several, one whose filter drops each, a child of none. */
export const featuresOf = (facts: Facts): ReadonlyArray<TotalFeature> => {
	const of = (k: number) => Arr.filter(facts.children, (c) => c.k === k)
	return [
		...(Arr.some(facts.parents, (k) => of(k).length === 0)
			? (["a parent with no child row"] as const)
			: []),
		...(Arr.some(facts.parents, (k) => of(k).length > 1)
			? (["a parent with several child rows"] as const)
			: []),
		...(Arr.some(facts.parents, (k) => of(k).length > 0 && Arr.every(of(k), (c) => c.x < 1))
			? (["a parent whose rows the filter drops"] as const)
			: []),
		...(Arr.some(facts.children, (c) => !Arr.contains(facts.parents, c.k))
			? (["a child of no parent"] as const)
			: [])
	]
}
