import { defect } from "#text/base/invariant.ts"
import { caseClosure } from "#text/regex/casefold.ts"
import { type CharSet, single, within } from "#text/regex/charset.ts"
import { folded, type RegexNode } from "#text/regex/ir.ts"

/**
 * What every match of a node holds of runs of literal positions (`literal`): each a code point of a set whose members
 * are one case class of one character the run's class admits. A node is either `fixed`, every match of it exactly
 * `length` literal positions and nothing else (a zero-width assertion or lookaround among them, which consumes nothing
 * and so never parts two positions); or `mixed`, every match of it beginning with at least `lead` literal positions,
 * ending with at least `tail`, and holding somewhere a run of at least `inner` of them, `inner` never below `lead` or
 * `tail`.
 */
type Runs =
	| { readonly kind: "fixed"; readonly length: number }
	| { readonly kind: "mixed"; readonly lead: number; readonly tail: number; readonly inner: number }

const none: Runs = { kind: "mixed", lead: 0, tail: 0, inner: 0 }

/** The least run every match holds of a node's runs: its whole length, or its inner run. */
const leastRun = (r: Runs): number => (r.kind === "fixed" ? r.length : r.inner)
const leadOf = (r: Runs): number => (r.kind === "fixed" ? r.length : r.lead)
const tailOf = (r: Runs): number => (r.kind === "fixed" ? r.length : r.tail)

/** The runs of a match of `a` followed by one of `b`. */
const followedBy = (a: Runs, b: Runs): Runs =>
	a.kind === "fixed" && b.kind === "fixed"
		? { kind: "fixed", length: a.length + b.length }
		: {
				kind: "mixed",
				lead: a.kind === "fixed" ? a.length + leadOf(b) : a.lead,
				tail: b.kind === "fixed" ? tailOf(a) + b.length : b.tail,
				inner: Math.max(leastRun(a), leastRun(b), tailOf(a) + leadOf(b))
			}

/**
 * The runs every match of one arm or the other holds: each the lesser of the two arms', and fixed only where both are,
 * at one length. Each figure is a bound every match of either arm meets, so the runs of several arms are this of the
 * first two and the next, and so on.
 */
const either = (a: Runs, b: Runs): Runs => {
	if (a.kind === "fixed" && b.kind === "fixed" && a.length === b.length) {
		return a
	}
	const lead = Math.min(leadOf(a), leadOf(b))
	const tail = Math.min(tailOf(a), tailOf(b))
	return {
		kind: "mixed",
		lead,
		tail,
		inner: Math.max(lead, tail, Math.min(leastRun(a), leastRun(b)))
	}
}

/** The runs every match of `min` or more copies of a body of runs `body` holds, at most `max`. */
const repeatedRuns = (body: Runs, min: number, max: number | "unbounded"): Runs => {
	if (min === 0) {
		return body.kind === "fixed" && body.length === 0 ? body : none
	}
	if (body.kind === "fixed") {
		const length = body.length * min
		return max === min
			? { kind: "fixed", length }
			: { kind: "mixed", lead: length, tail: length, inner: length }
	}
	return {
		kind: "mixed",
		lead: body.lead,
		tail: body.tail,
		inner: Math.max(body.inner, min >= 2 ? body.tail + body.lead : 0)
	}
}

/**
 * The longest run of literal positions every match of `node` holds (Runs): a position a set reads that is one case class
 * of one character of `admits` (a single code point, or its case-folding class or a part of it, as a pattern's `i`
 * spells a letter), consecutive in the text where nothing but zero-width assertions and lookarounds come between them.
 * The empty language holds every run, and is read as holding none.
 */
export const requiredRun = (node: RegexNode, admits: CharSet): number => {
	const literal = (set: CharSet): boolean => {
		const first = set[0]
		return first !== undefined && within(set, admits) && within(set, caseClosure(single(first[0])))
	}
	return leastRun(
		folded(new Map<RegexNode, Runs>(), node, (n, of): Runs => {
			switch (n.kind) {
				case "set":
					return literal(n.set) ? { kind: "fixed", length: 1 } : none
				case "seq":
					return n.items.map((item) => of(item)).reduce(followedBy, { kind: "fixed", length: 0 })
				case "alt": {
					const [first, ...rest] = n.arms.map((arm) => of(arm))
					return first === undefined
						? defect("an alternation of two arms or more")
						: rest.reduce(either, first)
				}
				case "repeat":
					return repeatedRuns(of(n.body), n.min, n.max)
				case "empty":
				case "start":
				case "end":
				case "look":
					return { kind: "fixed", length: 0 }
				case "capture":
					return of(n.body)
				case "never":
				case "backref":
					return none
			}
		})
	)
}
