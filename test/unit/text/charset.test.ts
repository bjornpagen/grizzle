/**
 * The set algebra of admitted code points (packages/text/src/regex/charset.ts): union, intersection, complement, within
 * and single, each a walk of canonical interval lists, over drawn sets whose bounds lie near the domain's edges: its
 * start, the surrogate gap's two sides and its end, and a few low code points.
 *
 * - each result is canonical: charSet, the normalizer, leaves it as it is;
 * - a code point is in the union exactly when it is in either set, in the intersection exactly when it is in both, in
 *   the complement exactly when it is admitted and not in the set, and within holds exactly when every point of the
 *   first set is in the second;
 * - single holds its one code point where it is admitted, and nothing where it is not.
 *
 * Oracle: membership restated over the sets' own bounds. Between two consecutive bounds of the two sets and of the
 * domain, every code point is in a set or out of it alike, so one probe at each segment's start decides each operation
 * over the whole segment, and the definitions above are checked at every probe.
 *
 * Features: disjoint sets, a set within the other, overlapping sets, a set across the surrogate gap, an empty set, a
 * union of several sets.
 */

import {
	charSet,
	complement,
	domain,
	has,
	type Interval,
	intersection,
	isAdmittedCodePoint,
	single,
	surrogateHi,
	surrogateLo,
	union,
	within
} from "@bjornpagen/grizzle-text/regex/charset"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { array, element, type Gen, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Number as Num, Order } from "effect"

type CharSetFeature =
	| "disjoint sets"
	| "a set within the other"
	| "overlapping sets"
	| "a set across the surrogate gap"
	| "an empty set"
	| "a union of several sets"

/** The code points the drawn bounds lie near: the domain's start and end, the surrogate gap's sides, and low ones. */
const anchors = [0x1, 0x30, surrogateLo, surrogateHi + 1, 0x10_ffff] as const

/** A code point near an anchor, the surrogates and NUL among them, which the normalizer clips away. */
const nearAnchor: Gen<number> = (source) => {
	const anchor = source.draw(element(anchors))
	return Num.clamp(anchor + source.draw(int(-3, 3)), { minimum: 0, maximum: 0x10_ffff })
}

/** Raw intervals, ends in either order, each at most a few. */
const rawIntervals: Gen<ReadonlyArray<Interval>> = array(
	(source) => {
		const a = source.draw(nearAnchor)
		const b = source.draw(nearAnchor)
		return [Math.min(a, b), Math.max(a, b)] as const
	},
	{ min: 0, max: 4 }
)

interface SetCase {
	readonly sets: ReadonlyArray<ReadonlyArray<Interval>>
	readonly point: number
}

const setCaseGen: Gen<SetCase> = (source) => ({
	sets: source.draw(array(rawIntervals, { min: 2, max: 5 })),
	point: source.draw(nearAnchor)
})

/** The probes that decide every operation over the sets: each segment's start between their bounds and the domain's. */
const probes = (sets: ReadonlyArray<ReadonlyArray<Interval>>): ReadonlyArray<number> => {
	const bounds = new Set<number>([0, surrogateLo, surrogateHi + 1, 0x10_ffff])
	for (const set of [...sets, domain]) {
		for (const [lo, hi] of set) {
			bounds.add(lo)
			bounds.add(hi + 1)
		}
	}
	return Arr.sort(
		Arr.filter([...bounds], (cp) => cp <= 0x10_ffff),
		Order.Number
	)
}

/** The set algebra's walks give canonical sets, each holding exactly the code points its definition states. */
export const theCharSetAlgebrasWalksGiveCanonicalSetsHoldingExactlyTheCodePointsTheirDefinitionsState =
	property.explore(setCaseGen, {
		needs: {},
		situations: [
			"disjoint sets",
			"a set within the other",
			"overlapping sets",
			"a set across the surrogate gap",
			"an empty set",
			"a union of several sets"
		] satisfies ReadonlyArray<Reached<CharSetFeature>>,
		kept: [],
		check: (_, c: Case<CharSetFeature>) => (k) =>
			Effect.sync(() => {
				const sets = Arr.map(k.sets, (raw) => charSet(raw))
				const [a, b] = sets
				assert.ok(a !== undefined && b !== undefined, "two sets at least")
				const shown = Formatter.format(sets)
				const meet = intersection(a, b)
				const join = union([a, b])
				const all = union(sets)
				const outside = complement(a)
				for (const [name, result] of [
					["intersection", meet],
					["union", join],
					["union of all", all],
					["complement", outside]
				] as const) {
					assert.deepEqual(charSet(result), result, `${shown}: the ${name} is canonical`)
				}
				let aWithinB = true
				let bWithinA = true
				let shared = false
				for (const cp of probes(sets)) {
					const inA = has(a, cp)
					const inB = has(b, cp)
					assert.equal(has(meet, cp), inA && inB, `${shown}: the intersection at ${cp}`)
					assert.equal(has(join, cp), inA || inB, `${shown}: the union at ${cp}`)
					assert.equal(
						has(all, cp),
						Arr.some(sets, (s) => has(s, cp)),
						`${shown}: the union of all at ${cp}`
					)
					assert.equal(
						has(outside, cp),
						isAdmittedCodePoint(cp) && !inA,
						`${shown}: the complement at ${cp}`
					)
					aWithinB &&= !inA || inB
					bWithinA &&= !inB || inA
					shared ||= inA && inB
				}
				assert.equal(within(a, b), aWithinB, `${shown}: the first within the second`)
				assert.equal(within(b, a), bWithinA, `${shown}: the second within the first`)
				const lone = single(k.point)
				assert.deepEqual(
					lone,
					isAdmittedCodePoint(k.point) ? [[k.point, k.point]] : [],
					`single(${k.point})`
				)
				if (a.length === 0 || b.length === 0) {
					c.note("an empty set")
				} else if (aWithinB || bWithinA) {
					c.note("a set within the other")
				} else {
					c.note(shared ? "overlapping sets" : "disjoint sets")
				}
				if (Arr.some(sets, (s) => has(s, surrogateLo - 1) && has(s, surrogateHi + 1))) {
					c.note("a set across the surrogate gap")
				}
				if (sets.length > 2) {
					c.note("a union of several sets")
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "membership of each operation's definition, probed at every segment the two sets' bounds and the domain's cut"
		},
		budget: { floor: 100, steered: 0 },
		kills: [
			{
				file: "packages/text/src/regex/charset.ts",
				original: "\t\t\thi = mid - 1",
				replacement: "\t\t\thi = mid - 2",
				why: "Census mutant cd0910928b (regex/charset.ts has, `hi = mid - 0`, a search that never ends once the code point lies below an interval, so its trial hangs and is never judged), restated as the search stepping past the interval below: a code point in an interval just before the one the search tried is read as outside the set."
			},
			{
				file: "packages/text/src/regex/charset.ts",
				original: "\t\tconst hi = Math.min(ahi, bhi)",
				replacement: "\t\tconst hi = Math.max(ahi, bhi)",
				why: "the intersection keeps the longer of two overlapping intervals: a code point in one set alone is in it."
			},
			{
				file: "packages/text/src/regex/charset.ts",
				original: "\t\tif (lo < blo || hi > bhi) {",
				replacement: "\t\tif (hi > bhi) {",
				why: "within reads an interval as inside one of the other set's that ends past it, however early it starts: a set reaching below the other's is within it."
			},
			{
				file: "packages/text/src/regex/charset.ts",
				original: "\t\tif (hi >= surrogateHi + 1) {",
				replacement: "\t\tif (hi > 0x10ffff) {",
				why: "the complement drops every gap's part above the surrogates: a code point above them in no set is in no complement."
			},
			{
				file: "packages/text/src/regex/charset.ts",
				original:
					"\t\tconst fromA = j >= b.length || (i < a.length && entry(a, i)[0] <= entry(b, j)[0])",
				replacement: "\t\tconst fromA = i < a.length",
				why: "the union takes every interval of the first set before any of the second's: an interval of the second set below the first's last is merged out of order, and a code point between is held."
			},
			{
				file: "packages/text/src/regex/charset.ts",
				original: "freezeSet(isAdmittedCodePoint(cp) ? [[cp, cp]] : [])",
				replacement: "freezeSet([[cp, cp]])",
				why: "single holds a surrogate or NUL, which no admitted text holds."
			}
		]
	})
