/** What the properties of table.test.ts read: its spaces, models and helpers. */

import { defined, nonEmpty } from "@bjornpagen/testing/assert"
import { element, type Gen, map, oneOf } from "@bjornpagen/testing/gen"
import { Array as Arr, Order } from "effect"
import { allenAtomCount, allenAtoms, atomIndexable } from "#compiler/allen/atoms.ts"
import {
	type KeyArm,
	type KeyCode,
	type KeyLiteral,
	keyCodes,
	keyLiteral,
	keyLiteralMask
} from "#compiler/allen/endpoints.ts"
import { fullAllenMask } from "#compiler/allen/mask.ts"
import { generateAllenTable } from "#scripts/gen/allen/generate.ts"
import {
	type PairFacts,
	type RangeType,
	rangeTypes,
	universe,
	universePairs
} from "#test/support/oracle/allen.ts"

const pairsOf: ReadonlyMap<RangeType, ReturnType<typeof universePairs>> = new Map(
	Arr.map(rangeTypes, (type) => [type, universePairs(universe(type))] as const)
)

/** The element at an index the test knows is in range, failing the test where it is not. */
export const at = <A>(values: ArrayLike<A>, index: number): A =>
	defined(values[index], `an element at ${index}`)

export const pairs = (type: RangeType): ReadonlyArray<PairFacts> =>
	defined(pairsOf.get(type), `the pairs of ${type}`)

/** What the table's cases reach. */
export type EntryFeature =
	| "the empty mask"
	| "a key cover of one arm"
	| "a key cover of several arms"
	| "a comparison of the ranges"
	| "a range formula of one disjunct"
	| "a range formula of several disjuncts"
	| "a negated literal"
	| "the full mask"

export type CostFeature =
	| "a cover of one arm"
	| "a cover of several arms"
	| "a formula of at most three atoms"
	| "a formula of four atoms"
	| "a formula of more than four atoms"

/** What a key literal's truth on a pair reaches: each literal true and false. */
export type KeyFeature = `${string} held` | `${string} failed`

/** Literal codes compared lexicographically, a shorter prefix first. */
export const codeOrder: Order.Order<ReadonlyArray<number>> = Order.Array(Order.Number)

/** The cost of a set no term or cover reaches. */
const unreachable = 2 ** 30

/**
 * The least cost of covering each mask by the terms, `term[holds]` the cheapest term holding for exactly the relations
 * `holds`: a mask is one term, or the union of two masks, each covered on its own, which may overlap.
 */
const coverCosts = (term: Int32Array): Int32Array => {
	const f = new Int32Array(fullAllenMask + 1).fill(unreachable)
	for (let m = 1; m <= fullAllenMask; m++) {
		let best = at(term, m)
		for (let m1 = (m - 1) & m; m1 > 0; m1 = (m1 - 1) & m) {
			const c1 = at(f, m1)
			if (c1 >= best) {
				continue
			}
			const rest = m ^ m1
			for (let t = m1; ; t = (t - 1) & m1) {
				const m2 = rest | t
				if (m2 !== m) {
					const c = c1 + at(f, m2)
					if (c < best) {
						best = c
					}
				}
				if (t === 0) {
					break
				}
			}
		}
		f[m] = best
	}
	return f
}

/**
 * The fewest atoms of a conjunction with an unnegated indexable atom, by the set it holds for: every assignment of the
 * eleven atoms to a disjunct, left out, taken or negated.
 */
const atomTerms = (): Int32Array => {
	const term = new Int32Array(fullAllenMask + 1).fill(unreachable)
	const assignments = 3 ** allenAtomCount
	for (let assignment = 0; assignment < assignments; assignment++) {
		let holds: number = fullAllenMask
		let size = 0
		let indexable = false
		let rest = assignment
		for (let atom = 0; atom < allenAtomCount; atom++) {
			const state = rest % 3
			rest = (rest - state) / 3
			if (state === 0) {
				continue
			}
			const info = at(allenAtoms, atom)
			size++
			if (state === 1) {
				holds &= info.holds
				if (atomIndexable(info)) {
					indexable = true
				}
			} else {
				holds &= fullAllenMask ^ info.holds
			}
		}
		if (indexable && holds !== 0 && size < at(term, holds)) {
			term[holds] = size
		}
	}
	return term
}

/** What a key arm costs beside its literals: more than every literal of any cover, so fewer arms always win. */
const armWeight = 2 ** 16

/** An arm's cost: an arm, then its literals. */
export const armCost = (arm: KeyArm): number => armWeight + arm.length

/** Every subset of `values`, each in their order. */
const subsets = <A>(values: ReadonlyArray<A>): ReadonlyArray<ReadonlyArray<A>> => {
	const none: ReadonlyArray<ReadonlyArray<A>> = [[]]
	return Arr.reduce(values, none, (sets, value) => [
		...sets,
		...Arr.map(sets, (set) => [...set, value])
	])
}

const coded = Arr.map(keyCodes, (code) => ({ code, literal: keyLiteral(code) }))

/** The keys a literal compares: x of A and y of B. */
type KeyPair = readonly [KeyLiteral["x"], KeyLiteral["y"]]

/**
 * The cheapest arm one B-tree of either range's keys seeks, by the set it holds for, enumerated by an arm's shape: any
 * set of equalities, and any set of the ranging comparisons of one key of A with one key of B, x and y, which no
 * equality compares on its own side. So each side's B-tree has its fixed keys leading and at most one key ranged past
 * them.
 */
const keyTerms = (): Int32Array => {
	const term = new Int32Array(fullAllenMask + 1).fill(unreachable)
	const full: number = fullAllenMask
	const equalities = Arr.filter(coded, ({ literal }) => literal.cmp === "eq")
	const ranging = Arr.filter(coded, ({ literal }) => literal.cmp !== "eq")
	const keyPairs = Arr.dedupeWith(
		Arr.map(ranging, ({ literal }): KeyPair => [literal.x, literal.y]),
		(p: KeyPair, q: KeyPair) => p[0] === q[0] && p[1] === q[1]
	)
	for (const fixed of subsets(equalities)) {
		const shapes = [
			[],
			...Arr.flatMap(keyPairs, ([x, y]) =>
				Arr.filter(
					subsets(Arr.filter(ranging, ({ literal }) => literal.x === x && literal.y === y)),
					(set) =>
						set.length > 0 && !Arr.some(fixed, ({ literal }) => literal.x === x || literal.y === y)
				)
			)
		]
		for (const ranged of shapes) {
			const arm = Arr.sort(
				Arr.map([...fixed, ...ranged], ({ code }) => code),
				Order.Number
			)
			const holds = Arr.reduce(arm, full, (mask, code) => mask & keyLiteralMask(keyLiteral(code)))
			if (arm.length > 0 && holds !== 0 && armCost(arm) < at(term, holds)) {
				term[holds] = armCost(arm)
			}
		}
	}
	return term
}

/** A side's key of a literal: A's x, or B's y. */
type Side = "x" | "y"

/**
 * Whether one B-tree of one side's keys seeks an arm's rows as one index condition: the keys the side's equalities fix
 * leading, then at most one key ranged, which no equality fixes.
 */
export const seekable = (arm: KeyArm, side: Side): boolean => {
	const literals: ReadonlyArray<KeyLiteral> = Arr.map(arm, keyLiteral)
	const fixed = Arr.map(
		Arr.filter(literals, (literal) => literal.cmp === "eq"),
		(literal) => literal[side]
	)
	const ranged = Arr.dedupe(
		Arr.map(
			Arr.filter(literals, (literal) => literal.cmp !== "eq"),
			(literal) => literal[side]
		)
	)
	return ranged.length <= 1 && !Arr.some(ranged, (key) => fixed.includes(key))
}

/** Whether an arm compares the ranges themselves. */
export const comparesRanges = (arm: KeyArm): boolean =>
	Arr.some(arm, (code: KeyCode) => keyLiteral(code).x === "range")

/** Every ordered pair of both universes, with its type. */
export const typedPairs: Gen<{ readonly type: RangeType; readonly pair: PairFacts }> = oneOf(
	Arr.map(rangeTypes, (type) =>
		map(element(nonEmpty(pairs(type), `the ${type} pairs`)), (pair) => ({ type, pair }))
	)
)

/** What an atom's truth on a pair reaches: each atom true and false. */
export type AtomFeature = `${string} held` | `${string} failed`

export const generated = generateAllenTable()

/** The least atom count of a range formula of every mask, by mask (the exact cost property). */
export const exactFormula = coverCosts(atomTerms())

/** The least cost of a key cover of every mask, by mask, `unreachable` where the key arms inside it unite to less. */
export const exactCover = coverCosts(keyTerms())

/** Whether a mask has a cover by key arms (exactCover). */
export const covered = (mask: number): boolean => at(exactCover, mask) < unreachable
