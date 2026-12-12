import { maxUtf8Width } from "@bjornpagen/grizzle-text/regex/charset"
import { type TextBounds, textBounds } from "@bjornpagen/grizzle-text/regex/dfa"
import { folded, callOnlyOutsideCall, type RegexNode } from "@bjornpagen/grizzle-text/regex/ir"

interface Extent {
	readonly length: number
	readonly bytes: number
}

/** The longest path of one kind: its extent, or none where no path of that kind exists. */
type Reach = { readonly kind: "none" } | ({ readonly kind: "path" } & Extent)

/** Indexed by (passes ^ ? 1 : 0) + (passes $ ? 2 : 0). */
type Paths = readonly [Reach, Reach, Reach, Reach]

const noPath: Reach = { kind: "none" }
const reach = (length: number, bytes: number): Reach => ({ kind: "path", length, bytes })
const empty: Reach = reach(0, 0)

const none: Paths = [noPath, noPath, noPath, noPath]
const unit: Paths = [empty, noPath, noPath, noPath]

const maxExtent = (a: Reach, b: Reach): Reach =>
	a.kind === "none"
		? b
		: b.kind === "none"
			? a
			: reach(Math.max(a.length, b.length), Math.max(a.bytes, b.bytes))

const unite = (a: Paths, b: Paths): Paths => [
	maxExtent(a[0], b[0]),
	maxExtent(a[1], b[1]),
	maxExtent(a[2], b[2]),
	maxExtent(a[3], b[3])
]

/** A path of extent `x` followed by one of extent `y`; none when either is none. */
const joined = (x: Reach, y: Reach): Reach =>
	x.kind === "none" || y.kind === "none" ? noPath : reach(x.length + y.length, x.bytes + y.bytes)

/** Each kind `k` of a path of `a` followed by one of `b`: the longest of every pair whose kinds unite to k. */
const concat = (a: Paths, b: Paths): Paths => {
	const kind = (k: number): Reach =>
		a.reduce(
			(acc, x, i) =>
				b.reduce((held, y, j) => ((i | j) === k ? maxExtent(held, joined(x, y)) : held), acc),
			noPath
		)
	return [kind(0), kind(1), kind(2), kind(3)]
}

/** The kinds `star` reaches with any number of further iterations of `body`. */
const starKinds = (star: Paths, body: Paths): Paths => {
	const grown = unite(star, concat(star, body))
	return sameKinds(grown, star) ? star : starKinds(grown, body)
}

const sameKinds = (a: Paths, b: Paths): boolean =>
	a[0].kind === b[0].kind &&
	a[1].kind === b[1].kind &&
	a[2].kind === b[2].kind &&
	a[3].kind === b[3].kind

/** Each node's longest path of each kind, from its children's (`of`), folded children first, so of any depth. */
const pathsOf = (root: RegexNode): Paths =>
	folded(new Map<RegexNode, Paths>(), root, (node, of): Paths => {
		switch (node.kind) {
			case "empty":
				return unit
			case "never":
				return none
			case "set":
				return [reach(1, maxUtf8Width(node.set)), noPath, noPath, noPath]
			case "look":
			case "capture":
			case "backref":
				return callOnlyOutsideCall()
			case "start":
				return [noPath, empty, noPath, noPath]
			case "end":
				return [noPath, noPath, empty, noPath]
			case "seq":
				return node.items.reduce((acc, item) => concat(acc, of(item)), unit)
			case "alt":
				return node.arms.reduce((acc, arm) => unite(acc, of(arm)), none)
			case "repeat": {
				const body = of(node.body)
				let current = unit
				for (let k = 0; k < node.min; k++) {
					current = concat(current, body)
				}
				if (node.max !== "unbounded") {
					let acc = current
					for (let k = node.min; k < node.max; k++) {
						current = concat(current, body)
						acc = unite(acc, current)
					}
					return acc
				}
				/**
				 * body*: the kinds reachable by any number of iterations; unbounded length once an iteration can consume.
				 */
				const star = starKinds(unit, body)
				const consumes = body.some((x) => x.kind === "path" && x.length > 0)
				const stretch = (x: Reach): Reach =>
					x.kind === "none" || !consumes
						? x
						: reach(Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY)
				const starred: Paths = [
					stretch(star[0]),
					stretch(star[1]),
					stretch(star[2]),
					stretch(star[3])
				]
				return concat(current, starred)
			}
		}
	})

/**
 * Proved length and byte bounds of a pattern's members.
 *
 * A member is a value in which a match exists, so it is a prefix, a match and a suffix. A match path that passes `^`
 * forces the prefix to be empty and one that passes `$` forces the suffix to be empty; any other path lets the value
 * grow without bound. So a value's length is bounded exactly when every match path passes both assertions and has a
 * bounded length, which is what an anchored pattern such as `^[a-z]{1,32}$` provides.
 *
 * The analysis is structural and runs on every admitted pattern: each node maps the four combinations of "passes ^"
 * and "passes $" to the longest path of that kind, in code points and in UTF-8 bytes (a code point takes at most four). It is an upper bound, sound even for paths no value can take, such as `a^b`; the exact bound of a
 * finite language comes from its members (refinement.ts). It feeds the key representability check.
 *
 * Upper bounds on every member's length and byte size, or undefined when members can be arbitrarily long.
 */
export const structuralBounds = (node: RegexNode): TextBounds | undefined => {
	const paths = pathsOf(node)
	if (paths[0].kind === "path" || paths[1].kind === "path" || paths[2].kind === "path") {
		return undefined
	}
	const anchored = paths[3]
	if (anchored.kind === "none") {
		return textBounds(0, 0)
	}
	if (!Number.isFinite(anchored.length) || !Number.isFinite(anchored.bytes)) {
		return undefined
	}
	return textBounds(anchored.length, anchored.bytes)
}
