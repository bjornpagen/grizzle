import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { TupleMap } from "@bjornpagen/grizzle-text/base/tuple-map"
import { type DfaOutcome, minimalDfa } from "@bjornpagen/grizzle-text/regex/dfa"
import type { Inclusion } from "@bjornpagen/grizzle-text/regex/inclusion"
import type { LiveNode, RegexNode } from "@bjornpagen/grizzle-text/regex/ir"
import { regexDfaLimits } from "@bjornpagen/grizzle-text/regex/limits"
import { Matcher } from "@bjornpagen/grizzle-text/regex/match"
import { buildNfa, type Nfa } from "@bjornpagen/grizzle-text/regex/nfa"
import {
	parsePattern,
	type PatternSource,
	type RegexDiagnostic,
	type RegexFlags
} from "@bjornpagen/grizzle-text/regex/parse"
import { Lazy } from "#compiler/core/lazy.ts"
import type { ExprTable } from "#compiler/ir/expr.ts"
import {
	admitParsed,
	matchFlags,
	type PatternRefusal,
	type PatternValue,
	patternValueOf
} from "#compiler/ir/pattern.ts"
import { type RegexRef, regexRefOf, type ScalarType } from "#compiler/ir/scalar.ts"
import { MatcherTable, memberOf, type PatternReads } from "#compiler/scalar/regex/matcher.ts"
import type { TextLookup } from "#compiler/scalar/registry.ts"

/**
 * An admitted pattern parsed: its node, which a translation's image reads, and the matcher of its automaton (match.ts
 * Matcher), whose NFA the language proofs read and whose search language membership runs. The node is a refinement
 * member's language, which has a member (text/refinement.ts analyzeText), or a Text.matches pattern's, which may be the
 * empty language (admit.ts admitMatch), whose matcher matches no text.
 */
export interface ParsedPattern {
	readonly node: RegexNode
	readonly matcher: Matcher
}

/**
 * One pattern as a table holds it (CompilePatterns), each part made the first time a reader reads it and read from the
 * entry after: its parse (parse.ts parsePattern), made where the table first meets the pattern; its admission over that
 * parse (ir/pattern.ts admitParsed); its NFA; its parse with its matcher (ParsedPattern); its canonical DFA within the
 * text analysis's bounds (dfa.ts minimalDfa at regexDfaLimits); and, of a Text.matches pattern, its pattern value
 * (ir/pattern.ts patternValueOf). So a table parses, builds the automaton of, determinizes and minimizes each pattern
 * once, whatever reads it: its admission, the text analysis, a proof or a membership.
 */
class PatternEntry {
	readonly #pattern: PatternSource
	readonly #parse: Result.Result<RegexNode, RegexDiagnostic>
	readonly #admission = new Lazy<Result.Result<RegexNode, PatternRefusal>>()
	readonly #nfa = new Lazy<Nfa>()
	readonly #parsed = new Lazy<ParsedPattern>()
	readonly #outcome = new Lazy<DfaOutcome>()
	readonly #value = new Lazy<Result.Result<PatternValue, PatternRefusal>>()

	constructor(pattern: PatternSource) {
		this.#pattern = pattern
		this.#parse = parsePattern(pattern.source, pattern.flags)
	}

	/** The pattern's admission: its IR, or why PostgreSQL's regex compiler or the grammar refuses it. */
	admission(): Result.Result<RegexNode, PatternRefusal> {
		return this.#admission.read(() => admitParsed(this.#parse))
	}

	/**
	 * The IR of a pattern its admission admitted (admitParsed), the one site of the fact that such a pattern is admitted,
	 * so no automaton is built for a pattern PostgreSQL's regex compiler refuses: a RegexRef is minted only from a
	 * pattern its text analysis admitted (text/refinement.ts analyzeText), a lexical form is grizzle's own
	 * (scalar/lexical.ts formSource), and a Text.matches pattern is admitted where its node is typed (admit.ts
	 * matchPattern).
	 */
	#ir(): RegexNode {
		const admitted = this.admission()
		if (!admitted.ok) {
			const { source, flags } = this.#pattern
			defect(`a pattern its admission admitted: /${source}/${flags}`)
		}
		return admitted.value
	}

	#automaton(): Nfa {
		return this.#nfa.read(() => buildNfa(this.#ir()))
	}

	parsed(): ParsedPattern {
		return this.#parsed.read(() => ({ node: this.#ir(), matcher: Matcher.of(this.#automaton()) }))
	}

	outcome(): DfaOutcome {
		return this.#outcome.read(() => minimalDfa(this.#automaton(), regexDfaLimits))
	}

	/** The pattern value of a Text.matches pattern, its spelling the source, or why its admission refuses it. */
	value(): Result.Result<PatternValue, PatternRefusal> {
		return this.#value.read(() =>
			Result.map(this.admission(), (ir) => patternValueOf(this.#pattern.source, ir, this.outcome()))
		)
	}
}

/**
 * The parse of a member of a text type's conjunction (ir/scalar.ts textPatterns), read from `patterns`: a language with
 * a member, since the text analysis admits a refinement's member only with one (text/refinement.ts analyzeText), where a
 * Text.matches pattern, which no image or alphabet of a refinement reads, may be the empty language.
 */
export const memberNode = (pattern: PatternSource, patterns: PatternAutomata): LiveNode => {
	const { node } = patterns.parse(pattern)
	if (node.kind === "never") {
		defect(`a refinement's member with a member: /${pattern.source}/${pattern.flags}`)
	}
	return node
}

/**
 * What typing, membership, inclusion and translation read of admitted patterns, from the table of the compile they
 * serve (text/refinement.ts AnalyzedPatterns), so none is parsed, minimized or analyzed per reader.
 */
export interface PatternAutomata extends PatternReads {
	/** The parse of an admitted pattern: a refinement's member, a lexical form's, or a Text.matches pattern's. */
	readonly parse: (pattern: PatternSource) => ParsedPattern
	/**
	 * The canonical DFA of an admitted pattern's search language within the text analysis's bounds (dfa.ts minimalDfa
	 * of its matcher's automaton at regexDfaLimits), or its bound: what the inclusion and length proofs compare
	 * (scalar/regex/inclusion.ts) and the text analysis knows a pattern's language by.
	 */
	readonly minimal: (pattern: PatternSource) => DfaOutcome
	/**
	 * The language of a conjunction of patterns as the text analysis proves it (text/refinement.ts analyzeText,
	 * textLanguage), a refusal located at the patterns: what a typing types a text a computation makes by.
	 */
	readonly language: TextLookup
	/**
	 * The inclusion judgments of the compile, each of two bounded languages judged once (scalar/regex/inclusion.ts
	 * languageIncludes, Judged): a judgment is its languages' alone, each a conjunction's flags and sources and its byte
	 * bound, so every guarantee, cast and parse of the compile that asks it again reads the one verdict.
	 */
	readonly judgments: Judged
}

/**
 * Inclusion judgments by their languages (scalar/regex/inclusion.ts judgmentKey): the inner language's byte bound and
 * its count of patterns, each pattern's flags and source, then the outer language's bound and its patterns'.
 */
type Judged = TupleMap<ReadonlyArray<string | number | undefined>, Inclusion["kind"]>

/**
 * The patterns one compile meets, by flags and then source, each entered the first time it is met (PatternEntry) and
 * read from the table after: a compile's own explicit state, created where the compile begins and passed to what it
 * compiles, never shared by two compiles, so it holds only what its compile meets. A compile parses, admits, builds the
 * automaton of and minimizes each distinct pattern once, whatever reads it: O(p) constructions for its p distinct
 * patterns and a lookup for each of its r reads, where a reader of a table of its own, or of none, built again what
 * another had, O(r) constructions. Over edullm's QTI schema's laws (qti-pie 1bf7dcc's lawsOf), whose 440 distinct
 * patterns were parsed 512 times beside their admissions' own parses and minimized 82 times over 5 by the proofs, each
 * is now parsed, built and minimized once.
 */
export class CompilePatterns implements PatternReads {
	readonly #entries = new Map<RegexFlags, Map<string, PatternEntry>>()

	#entry(pattern: PatternSource): PatternEntry {
		const bySource = this.#entries.getOrInsertComputed(
			pattern.flags,
			() => new Map<string, PatternEntry>()
		)
		return bySource.getOrInsertComputed(pattern.source, () => new PatternEntry(pattern))
	}

	/** A pattern's admission (ir/pattern.ts admitParsed): its IR, or why it is refused, which its reader places. */
	readonly admitted = (pattern: PatternSource): Result.Result<RegexNode, PatternRefusal> =>
		this.#entry(pattern).admission()

	/** A Text.matches pattern's value (ir/pattern.ts patternValueOf), or why its admission refuses it. */
	readonly spelling = (source: string): Result.Result<PatternValue, PatternRefusal> =>
		this.#entry({ source, flags: matchFlags }).value()

	readonly parse = (pattern: PatternSource): ParsedPattern => this.#entry(pattern).parsed()

	readonly minimal = (pattern: PatternSource): DfaOutcome => this.#entry(pattern).outcome()

	readonly member = (regex: RegexRef, text: string): boolean =>
		memberOf(regex, (pattern) => this.parse(pattern).matcher, text)

	readonly matches = (source: string, text: string): boolean =>
		this.parse({ source, flags: matchFlags }).matcher.matches(text)

	readonly judgments: Judged = new TupleMap()
}

/**
 * The matchers of `patterns` (matcher.ts MatcherTable), each distinct one's parse read from `compile`, the table of the
 * compile it serves: what a compiled program checks, every one parsed when the program compiles and none after, which
 * the host's fill and check paths read per row.
 */
export const compileMatchers = (
	patterns: Iterable<PatternSource>,
	compile: CompilePatterns
): MatcherTable => MatcherTable.of(patterns, (pattern) => compile.parse(pattern).matcher)

/** The matchers of `patterns`, each distinct one parsed once, in a table of their own (compileMatchers). */
export const patternMatchers = (patterns: Iterable<PatternSource>): MatcherTable =>
	compileMatchers(patterns, new CompilePatterns())

/**
 * Every admitted pattern a value of `t` is checked against: each domain level's base refinement's members and the
 * patterns its predicate reads, every level down to the base; and a variant's, every pattern each of its arms' fields is
 * checked against and each arm's check reads, as its domain's CHECK judges a value (scalar/compute/evaluate.ts
 * variantMembership).
 */
export const typePatterns = (t: ScalarType): ReadonlyArray<PatternSource> => {
	if (t.carrier === "variant") {
		return t.variant.arms.flatMap((arm) => [
			...arm.fields.flatMap((f) => typePatterns(f.type)),
			...(arm.check === undefined ? [] : tablePatterns(arm.check))
		])
	}
	const own = regexRefOf(t)?.patterns ?? []
	const { domain } = t
	return domain === undefined
		? own
		: [
				...own,
				...(domain.predicate === undefined ? [] : tablePatterns(domain.predicate)),
				...typePatterns(domain.base)
			]
}

/** Every admitted pattern an expression table's evaluation reads: its expressions' types', and its matches' values. */
export const tablePatterns = (table: ExprTable): ReadonlyArray<PatternSource> =>
	Object.values(table.exprs).flatMap((e) => [
		...typePatterns(e.type),
		...(e.kind === "op" && e.form === "match"
			? e.patterns.map((p) => ({ source: p.spelling, flags: matchFlags }))
			: [])
	])
