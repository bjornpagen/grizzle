import { codePointAt, codePointUnits } from "@bjornpagen/grizzle-text/text"
import * as Result from "#text/base/result.ts"
import { domain } from "#text/regex/charset.ts"
import { type CanonicalDfa, type DfaBounded, minimalDfa } from "#text/regex/dfa.ts"
import { regexDfaLimits } from "#text/regex/limits.ts"
import type { Nfa } from "#text/regex/nfa.ts"
import { partitionOf } from "#text/regex/partition.ts"
import { cell, entry } from "#text/regex/table.ts"

/**
 * A pattern's whole search automaton as membership runs it: the canonical minimal DFA of its NFA's search language
 * (dfa.ts minimalDfa), built in full where the matcher is made, within the text analysis's bounds (limits.ts
 * regexDfaLimits), and laid out as one table of targets by state and atom. A matcher exists only for a pattern whose
 * construction completes within those bounds: one past them is refused with what the construction spent where it
 * stopped (dfa.ts DfaBounded), so no text a matcher reads makes it build, allocate or forget anything.
 *
 * A text of n code points costs n steps, each the binary search of its code point's segment of the alphabet and one
 * lookup of the target: linear in the text with a constant no pattern moves, the least any matcher of the language can
 * cost. It is the membership of an application's own pattern, a value an author writes and grades by (qti-pie's
 * `pattern-mask` and `qti-pattern-match`), whose matcher the bound makes cost at most the bounded construction, once,
 * however its counts nest; the lazy Matcher (match.ts), whose subsets a counted repetition's nesting multiplies, is the
 * compiler's own membership of the patterns a schema declares.
 *
 * A code point no admitted text holds, a NUL or a lone surrogate, lies in no segment, and its text belongs to no
 * language, since no PostgreSQL text value spells it.
 */
export class WholeMatcher {
	/** The DFA's states. */
	readonly states: number
	/** The alphabet's atoms, the columns of the table. */
	readonly atoms: number
	/** Each segment of the alphabet's least and greatest code point, and its atom, in code point order. */
	readonly #segmentLows: Int32Array
	readonly #segmentHighs: Int32Array
	readonly #segmentAtoms: Int32Array
	/** The target of state s on atom a at s × atoms + a; the dead state, which the canonical DFA omits, is -1. */
	readonly #next: Int32Array
	/** Whether each state accepts a text that ends there. */
	readonly #accepts: Uint8Array

	private constructor(dfa: CanonicalDfa) {
		const { states } = dfa
		const sets = states.flatMap((s) => s.edges.map((e) => e.set))
		const alphabet = partitionOf(sets, domain)
		this.states = states.length
		this.atoms = alphabet.atomCount
		this.#segmentLows = Int32Array.from(alphabet.segments, ([lo]) => lo)
		this.#segmentHighs = Int32Array.from(alphabet.segments, ([, hi]) => hi)
		this.#segmentAtoms = alphabet.atomOf
		this.#next = new Int32Array(this.states * this.atoms).fill(-1)
		this.#accepts = Uint8Array.from(states, (s) => (s.accept ? 1 : 0))
		let set = 0
		for (const [s, state] of states.entries()) {
			for (const e of state.edges) {
				for (const atom of entry(alphabet.setAtoms, set)) {
					this.#next[s * this.atoms + atom] = e.to
				}
				set += 1
			}
		}
	}

	/**
	 * The matcher of an NFA's search language, or the bound its whole construction would pass, with what it spent up to
	 * there: the one way a WholeMatcher is made.
	 */
	static of(nfa: Nfa): Result.Result<WholeMatcher, DfaBounded> {
		const built = minimalDfa(nfa, regexDfaLimits)
		return built.kind === "minimal" ? Result.ok(new WholeMatcher(built.dfa)) : Result.err(built)
	}

	/**
	 * Whether an admitted text value belongs to the pattern's language. A string that is not admitted text (it holds NUL
	 * or a lone surrogate) belongs to no language, because no PostgreSQL text value spells it.
	 */
	matches(value: string): boolean {
		if (this.states === 0) {
			return false
		}
		let state = 0
		for (let i = 0; i < value.length;) {
			const point = codePointAt(value, i)
			const atom = this.#atomOf(point)
			if (atom < 0) {
				return false
			}
			state = cell(this.#next, state * this.atoms + atom)
			if (state < 0) {
				return false
			}
			i += codePointUnits(point)
		}
		return entry(this.#accepts, state) === 1
	}

	/** The atom of a code point, by the segment that holds it; -1 for a code point no admitted text holds. */
	#atomOf(point: number): number {
		let lo = 0
		let hi = this.#segmentLows.length - 1
		while (lo <= hi) {
			const mid = (lo + hi) >> 1
			if (point < cell(this.#segmentLows, mid)) {
				hi = mid - 1
			} else if (point > cell(this.#segmentHighs, mid)) {
				lo = mid + 1
			} else {
				return cell(this.#segmentAtoms, mid)
			}
		}
		return -1
	}
}
