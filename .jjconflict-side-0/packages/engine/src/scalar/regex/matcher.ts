import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { type CharSet, sameCharSet } from "@bjornpagen/grizzle-text/regex/charset"
import { Matcher } from "@bjornpagen/grizzle-text/regex/match"
import type { CountOp, Nfa, NfaEdge } from "@bjornpagen/grizzle-text/regex/nfa"
import type { PatternSource, RegexFlags } from "@bjornpagen/grizzle-text/regex/parse"
import { entry } from "@bjornpagen/grizzle-text/regex/table"
import { utf8Length } from "@bjornpagen/grizzle-text/utf8"
import { matchFlags } from "#compiler/ir/pattern.ts"
import type { RegexCheck, RegexRef } from "#compiler/ir/scalar.ts"

/**
 * Whether a text is a member of a regex refinement, as its check (ir/scalar.ts RegexCheck) enforces it, each of its
 * patterns' matchers read by `matcherOf`: of a finite check, one of its members, the whole language; of a pattern's
 * check, a match of every member's automaton; of a byte bound, within it and a member of the check beside it, or of the
 * patterns where the bound stands alone. So a language a byte bound cuts to a finite list (text/refinement.ts
 * withinBytes) is its list, as PostgreSQL's `VALUE IN (...)` reads it.
 */
export const memberOf = (
	regex: RegexRef,
	matcherOf: (pattern: PatternSource) => Matcher,
	text: string
): boolean => {
	const matched = (): boolean => regex.patterns.every((pattern) => matcherOf(pattern).matches(text))
	const checked = (check: RegexCheck): boolean => {
		switch (check.kind) {
			case "finite":
				return check.members.includes(text)
			case "regex":
				return matched()
			case "octets":
				return (
					utf8Length(text) <= check.octets &&
					(check.check === undefined ? matched() : checked(check.check))
				)
		}
	}
	return checked(regex.check)
}

/**
 * What the evaluator reads of admitted patterns, from the table its compile or its compiled program holds, never
 * parsing one per evaluation: a text's membership in a regex refinement and its match of a Text.matches pattern, each
 * by the pattern's automaton, never RegExp.
 */
export interface PatternReads {
	readonly member: (regex: RegexRef, text: string) => boolean
	readonly matches: (source: string, text: string) => boolean
}

/**
 * The code of a served automaton's edge (ServedMatcher edges): `^`, `$` and ε by their own codes, and a step on a char
 * set by `set` plus the set's index in the file's table (ServedMatchers sets).
 */
const edgeCode = { start: 0, end: 1, eps: 2, set: 3 } as const

/**
 * The code of an operation on a repetition's counter (nfa.ts CountOp) in a served automaton, each negative, so no edge's
 * code is one: the five on the top counter by their own codes, and a consumed operation of the counter k under the top
 * by `consumed` less k.
 */
const countCode = {
	enter: -1,
	again: -2,
	counted: -3,
	loop: -4,
	leave: -5,
	consumed: -6
} as const

/**
 * An admitted pattern and its automaton as `grizzle generate` built it (nfa.ts buildNfa over the pattern's parse), held
 * as data where a served file carries it: its start and accepting states; each state's outgoing edges as integers, two
 * per edge, its code (edgeCode) and then the state it leads to, each edge after its counter operations, two per
 * operation, its code (countCode) and then the repetition it counts; and each repetition as its least count, its copies
 * and whether it loops and counts only consuming iterations, 1 or 0 (nfa.ts NfaRepeat). A load rebuilds the automaton
 * buildNfa made from them and parses nothing (MatcherTable ofServed).
 */
export interface ServedMatcher {
	readonly pattern: PatternSource
	readonly start: number
	readonly accept: number
	readonly edges: ReadonlyArray<ReadonlyArray<number>>
	readonly repeats: ReadonlyArray<readonly [number, number, number, number]>
}

/**
 * Every automaton a served file carries: each char set their edges step on, once, and each pattern's automaton over
 * them, in the order the compile's table first met the patterns (MatcherTable served).
 */
export interface ServedMatchers {
	readonly sets: ReadonlyArray<CharSet>
	readonly matchers: ReadonlyArray<ServedMatcher>
}

/** The edge of code `code` leading to `to` after the operations `counts`, its set read from `sets` (ServedMatcher edges). */
const edgeOf = (
	sets: ReadonlyArray<CharSet>,
	code: number,
	to: number,
	counts: ReadonlyArray<CountOp>
): NfaEdge => {
	switch (code) {
		case edgeCode.start:
			return { kind: "start", to, counts }
		case edgeCode.end:
			return { kind: "end", to, counts }
		case edgeCode.eps:
			return { kind: "eps", to, counts }
		default:
			return { kind: "set", set: entry(sets, code - edgeCode.set), to, counts }
	}
}

/** The counter operation of code `code` on the repetition `repeat` (ServedMatcher edges). */
const countOf = (code: number, repeat: number): CountOp => {
	switch (code) {
		case countCode.enter:
			return { kind: "enter", repeat }
		case countCode.again:
			return { kind: "again", repeat }
		case countCode.counted:
			return { kind: "counted", repeat }
		case countCode.loop:
			return { kind: "loop", repeat }
		case countCode.leave:
			return { kind: "leave", repeat }
		default:
			return { kind: "consumed", repeat, below: countCode.consumed - code }
	}
}

/** The automaton a served matcher holds, its edges' sets read from `sets`. */
const nfaOf = (sets: ReadonlyArray<CharSet>, matcher: ServedMatcher): Nfa => {
	const edges: Array<ReadonlyArray<NfaEdge>> = []
	for (const flat of matcher.edges) {
		const out: Array<NfaEdge> = []
		let counts: Array<CountOp> = []
		for (let at = 0; at < flat.length; at += 2) {
			const code = entry(flat, at)
			const operand = entry(flat, at + 1)
			if (code < 0) {
				counts.push(countOf(code, operand))
			} else {
				out.push(edgeOf(sets, code, operand, counts))
				counts = []
			}
		}
		edges.push(out)
	}
	return {
		start: matcher.start,
		accept: matcher.accept,
		edges,
		repeats: matcher.repeats.map(([least, copies, loops, consuming]) => ({
			least,
			copies,
			loops: loops === 1,
			consuming: consuming === 1
		}))
	}
}

/** A counter operation as a served automaton writes it, its code and its repetition (countCode). */
const countCodes = (op: CountOp): readonly [number, number] => {
	switch (op.kind) {
		case "consumed":
			return [countCode.consumed - op.below, op.repeat]
		case "enter":
		case "again":
		case "counted":
		case "loop":
		case "leave":
			return [countCode[op.kind], op.repeat]
	}
}

/**
 * The char sets a served file's automata step on, each once, in the order their edges first met them, and the code of
 * an edge over them (edgeCode): sets are found among those of their interval count, then compared whole (charset.ts
 * sameCharSet).
 */
class SetTable {
	readonly sets: Array<CharSet> = []
	readonly #byLength = new Map<number, Array<number>>()

	codeOf(e: NfaEdge): number {
		switch (e.kind) {
			case "start":
				return edgeCode.start
			case "end":
				return edgeCode.end
			case "eps":
				return edgeCode.eps
			case "set":
				return edgeCode.set + this.#indexOf(e.set)
		}
	}

	#indexOf(set: CharSet): number {
		const candidates = this.#byLength.getOrInsertComputed(set.length, () => [])
		for (const at of candidates) {
			if (sameCharSet(entry(this.sets, at), set)) {
				return at
			}
		}
		const at = this.sets.length
		this.sets.push(set)
		candidates.push(at)
		return at
	}
}

/**
 * The matchers of the patterns a program checks, by flags and then source, each one's automaton built once: what a
 * refined value's membership and a match a program evaluates are judged by, every one of them read and none parsed per
 * row. It has two doors, a compile's parses (of, which scalar/regex/patterns.ts compileMatchers reads a compile's table
 * through) and a served file's automata (ofServed), which a load builds without the parser; and its automata are what a
 * served file carries (served), the one codec of them, written and read here. A pattern outside the table is a defect
 * of whoever built it: the collection that read every pattern the program's types and expressions hold
 * (scalar/regex/patterns.ts typePatterns, tablePatterns), or the generate that wrote the file.
 */
export class MatcherTable implements PatternReads {
	readonly #table: ReadonlyMap<RegexFlags, ReadonlyMap<string, Matcher>>

	private constructor(table: ReadonlyMap<RegexFlags, ReadonlyMap<string, Matcher>>) {
		this.#table = table
	}

	/** The table of `patterns`, each distinct one's matcher read once from `matcherOf`, in the order first met. */
	static of(
		patterns: Iterable<PatternSource>,
		matcherOf: (pattern: PatternSource) => Matcher
	): MatcherTable {
		const table = new Map<RegexFlags, Map<string, Matcher>>()
		for (const pattern of patterns) {
			table
				.getOrInsertComputed(pattern.flags, () => new Map<string, Matcher>())
				.getOrInsertComputed(pattern.source, () => matcherOf(pattern))
		}
		return new MatcherTable(table)
	}

	/** The table of `served`, each pattern by the matcher of its automaton, rebuilt once over the file's sets. */
	static ofServed(served: ServedMatchers): MatcherTable {
		const table = new Map<RegexFlags, Map<string, Matcher>>()
		for (const matcher of served.matchers) {
			table
				.getOrInsertComputed(matcher.pattern.flags, () => new Map<string, Matcher>())
				.set(matcher.pattern.source, Matcher.of(nfaOf(served.sets, matcher)))
		}
		return new MatcherTable(table)
	}

	/** The matcher of `pattern`. */
	readonly matcher = (pattern: PatternSource): Matcher => {
		const known = this.#table.get(pattern.flags)?.get(pattern.source)
		if (known === undefined) {
			defect(`a pattern its program's matchers hold: /${pattern.source}/${pattern.flags}`)
		}
		return known
	}

	readonly member = (regex: RegexRef, text: string): boolean => memberOf(regex, this.matcher, text)

	readonly matches = (source: string, text: string): boolean =>
		this.matcher({ source, flags: matchFlags }).matches(text)

	/**
	 * Each pattern of the table with its automaton, in the order the table first met them, over one table of the char
	 * sets their edges step on: what a served file carries of the patterns its types read, so its load builds every
	 * matcher without the parser (ofServed).
	 */
	served(): ServedMatchers {
		const sets = new SetTable()
		const matchers = [...this.#table].flatMap(([flags, bySource]) =>
			[...bySource].map(([source, { nfa }]): ServedMatcher => ({
				pattern: { source, flags },
				start: nfa.start,
				accept: nfa.accept,
				edges: nfa.edges.map((out) =>
					out.flatMap((e) => [...e.counts.flatMap(countCodes), sets.codeOf(e), e.to])
				),
				repeats: nfa.repeats.map(
					(r) => [r.least, r.copies, r.loops ? 1 : 0, r.consuming ? 1 : 0] as const
				)
			}))
		)
		return { sets: sets.sets, matchers }
	}
}
