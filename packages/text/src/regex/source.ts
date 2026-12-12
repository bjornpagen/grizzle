import { type CharSet, domain, union } from "#text/regex/charset.ts"
import { callOnlyOutsideCall } from "#text/regex/ir.ts"
import {
	end,
	folded,
	type LiveNode,
	RegexBuilder,
	type RegexNode,
	seq,
	set,
	start
} from "#text/regex/ir.ts"
import type { PatternSource, RegexFlags } from "#text/regex/parse.ts"
import { printSource } from "#text/regex/print.ts"

/** The flags a printed source is read under: its sets are explicit classes, so no dot is left for a flag to read. */
export const sourceFlags: RegexFlags = "u"

/** Whether every match a node makes starts at the value's start, or ends at its end: a sequence it opens or closes. */
export const anchoredAt = (node: LiveNode, side: "start" | "end"): boolean => {
	const edge = node.kind === "seq" ? (side === "start" ? node.items[0] : node.items.at(-1)) : node
	return edge?.kind === side
}

/** Every code point a node's sets hold. */
const setsOf = (node: LiveNode): CharSet =>
	folded(new Map<RegexNode, CharSet>(), node, (n, of): CharSet => {
		switch (n.kind) {
			case "set":
				return n.set
			case "seq":
				return union(n.items.map(of))
			case "alt":
				return union(n.arms.map(of))
			case "look":
			case "capture":
			case "backref":
				return callOnlyOutsideCall()
			case "repeat":
				return of(n.body)
			case "empty":
			case "start":
			case "end":
				return []
		}
	})

/**
 * Every code point a value of a pattern's language may hold: its sets', where it is anchored at both ends, and every
 * admitted code point otherwise, since a match anywhere admits any prefix and suffix.
 */
export const alphabetOf = (node: LiveNode): CharSet =>
	anchoredAt(node, "start") && anchoredAt(node, "end") ? setsOf(node) : domain

/** A node's matches at one edge: the code points the edge's code point may be, and whether a match consumes none. */
export interface Edge {
	readonly set: CharSet
	readonly empty: boolean
}

/** The edge of a node's matches at `side` (Edge): a sequence's items read from that side up to the first that consumes. */
const edgesOf = (node: LiveNode, side: "start" | "end"): Edge =>
	folded(new Map<RegexNode, Edge>(), node, (n, of): Edge => {
		switch (n.kind) {
			case "set":
				return { set: n.set, empty: false }
			case "seq": {
				const reached: Array<CharSet> = []
				for (const item of side === "start" ? n.items : n.items.toReversed()) {
					const edge = of(item)
					reached.push(edge.set)
					if (!edge.empty) {
						return { set: union(reached), empty: false }
					}
				}
				return { set: union(reached), empty: true }
			}
			case "alt": {
				const arms = n.arms.map(of)
				return { set: union(arms.map((a) => a.set)), empty: arms.some((a) => a.empty) }
			}
			case "look":
			case "capture":
			case "backref":
				return callOnlyOutsideCall()
			case "repeat": {
				const body = of(n.body)
				return { set: body.set, empty: n.min === 0 || body.empty }
			}
			case "empty":
			case "start":
			case "end":
				return { set: [], empty: true }
		}
	})

/**
 * A pattern's language at one edge (Edge): every code point a nonempty value of it may hold first (`start`) or last
 * (`end`), the sets a match reaches from that edge before it consumes where it is anchored at both ends, and every
 * admitted code point otherwise, as alphabetOf reads it; and whether the empty text is of it, a match consuming none.
 */
export const edgeOf = (node: LiveNode, side: "start" | "end"): Edge => {
	const edge = edgesOf(node, side)
	return anchoredAt(node, "start") && anchoredAt(node, "end")
		? edge
		: { set: domain, empty: edge.empty }
}

/**
 * A node's language as a pattern of grizzle's grammar anchored at both ends, `^node$`, under sourceFlags: its source
 * printed from its IR (print.ts printSource), its sets as they stand, what a computed text type states its language by,
 * so no such pattern is written by hand.
 */
export const anchoredSource = (node: RegexNode): PatternSource => ({
	source: printSource(seq([start, node, end]), (s) => s),
	flags: sourceFlags
})

/** Any run of admitted code points, `.*` under the flags "su". */
export const anyText = (): RegexNode => new RegexBuilder().repeat(set(domain), 0, "unbounded")
