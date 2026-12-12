import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import {
	type CanonicalDfa,
	type DfaOutcome,
	dfaKey,
	minimalDfa
} from "@bjornpagen/grizzle-text/regex/dfa"
import {
	canonicalText,
	loopsThroughAnchor,
	type RegexNode
} from "@bjornpagen/grizzle-text/regex/ir"
import { regexDfaLimits } from "@bjornpagen/grizzle-text/regex/limits"
import { buildNfa } from "@bjornpagen/grizzle-text/regex/nfa"
import {
	type MatchFlags,
	parsePattern,
	type RegexDiagnostic,
	type RegexFlags
} from "@bjornpagen/grizzle-text/regex/parse"
import { nominal } from "#compiler/core/brand.ts"
import { type Presenting, presentationTag } from "#compiler/core/canonical.ts"
import { type RegexSpaceMeasure, regexSpaceText } from "#compiler/core/errors.ts"
import { compareStrings } from "#compiler/core/order.ts"
import type { NfcProof } from "#compiler/core/text.ts"
import { pastCompileSpace } from "#compiler/ir/pattern-space.ts"
import { languageKey, type PatternCheck, type RegexKey } from "#compiler/ir/scalar.ts"

/** The flags every Text.matches pattern is read under: str.regex's default. */
export const matchFlags: RegexFlags = "u"

/**
 * A non-empty language as the analysis knows it: by its canonical automaton when the DFA bounds reach one, and
 * otherwise by its normalized IR alone, a conjunction's by its members' IRs.
 */
export type Known =
	| { readonly kind: "automaton"; readonly dfa: CanonicalDfa }
	| { readonly kind: "structure" }

/**
 * How PostgreSQL enforces the refinement: no check for a tautology over admitted text, else its language's enforcement
 * (ir/scalar.ts PatternCheck), with the bounds it proves on every member.
 */
export type TextCheck = { readonly kind: "tautology" } | PatternCheck

/**
 * One pattern of a text's conjunction as the analysis knows it alone: its source and flags as declared, its normalized
 * IR with the flags folded in, never for the empty language, which the conjunction's analysis refuses, the ARE translation of the IR (the differential
 * tests run it for every pattern), and its language as the analysis knows it.
 */
export interface PatternAnalysis {
	readonly source: string
	readonly flags: RegexFlags
	readonly ir: RegexNode
	readonly are: string
	readonly known: Known
}

export interface TextRefinement {
	/** Each pattern of the conjunction, in declared order, analyzed alone. */
	readonly members: NonEmptyReadonlyArray<PatternAnalysis>
	/** The conjunction's language: its intersection's canonical automaton within the DFA bounds, else its structure. */
	readonly known: Known
	readonly check: TextCheck
	/**
	 * The canonical key of the conjunction's language: the canonical text of its intersection's minimal DFA ("dfa:...")
	 * when the bounded constructions succeed, otherwise the keys of the members that test anything (text/refinement.ts testingOf), joined
	 * by "&" in the order of the keys, each its own minimal DFA's text or its normalized IR ("ir:..."). Equal keys
	 * recognize the same values; the converse holds for two "dfa:" keys.
	 */
	readonly key: string
	/** SHA-256 of the key, the language's identity (ir/scalar.ts languageKey). */
	readonly digest: RegexKey
	/** The members that test anything, in the order of their keys, which its check reads (text/refinement.ts testingOf). */
	readonly testing: ReadonlyArray<Testing>
	/** Whether every member of the conjunction's language is in NFC, as its check proves it (text/refinement.ts nfcOf). */
	readonly nfc: NfcProof
}

/** A member of a conjunction that tests something, with its own key (ownKey). */
export interface Testing {
	readonly pattern: PatternAnalysis
	readonly key: string
}

/**
 * The language of a pattern's IR as the analysis knows it, from the outcome of its NFA's subset construction within the
 * text analysis's bounds (dfa.ts minimalDfa at regexDfaLimits): its canonical automaton where the bounds reach one,
 * which has no state exactly for the empty language, the IR never, and otherwise its structure, which the IR of a
 * language with a member alone can pass.
 */
export const knownOf = (outcome: DfaOutcome): Known => {
	switch (outcome.kind) {
		case "bounded":
			return { kind: "structure" }
		case "minimal":
			return { kind: "automaton", dfa: outcome.dfa }
	}
}

/**
 * A pattern's own canonical key, from its normalized IR and its language as the analysis knows it (knownOf): its
 * minimal DFA's canonical text ("dfa:...") within the DFA bounds, or its normalized IR ("ir:...") past them. Equal keys
 * recognize the same values; the converse holds for two "dfa:" keys.
 */
export const ownKey = (ir: RegexNode, known: Known): string => {
	switch (known.kind) {
		case "automaton":
			return `dfa:${dfaKey(known.dfa)}`
		case "structure":
			return `ir:${canonicalText(ir)}`
	}
}

/**
 * A Text.matches pattern's spelling its admission admitted under matchFlags (admitIr): minted where a pattern value is
 * (patternValueOf), so a spelling of this type parses, inside PostgreSQL's regex compile space, and a reader of it, the
 * ARE printer among them (scalar/regex/admit.ts matchAre), parses nothing it could refuse. An installation's spellings
 * (Spellings) are of it. A committed snapshot's are read as it through its seal, the proof at that boundary: the seal
 * digests the files under this grizzle's format (core/trusted.ts), so a snapshot that seals holds the spellings its
 * compile admitted, as written, and reading them as admitted parses once, where the file is read, never again.
 */
export type AdmittedSpelling = string & { readonly [admittedSpellingBrand]: true }
declare const admittedSpellingBrand: unique symbol
const admittedSpelling = nominal<string, AdmittedSpelling>()

/**
 * A Text.matches pattern as a value: its language, by the key of its own canonical key (ownKey, ir/scalar.ts
 * languageKey), which is its identity, and its spelling, its source in grizzle's pattern grammar under matchFlags, which
 * typing, lowering, evaluation and admission read. The spelling presents it (core/canonical.ts presentationTag), no
 * part of its semantic identity, so two spellings of one language are one law, one check and one query; an
 * installation keeps one spelling of each language it installs. Its one door is admitSpelling, so its spelling is
 * admitted, its key is always its spelling's and its spelling is marked as presenting it.
 */
export interface PatternValue extends Presenting<"spelling"> {
	readonly pattern: RegexKey
	readonly spelling: AdmittedSpelling
}

/**
 * Every pattern value patternValueOf made, each its own key: the record a walk of a schema finds its pattern values by
 * (patternsIn), so an object is one exactly when the one door made it, never by its shape. A WeakMap holds nothing
 * alive.
 */
const mintedPatterns = new WeakMap<object, PatternValue>()

/** The members of a pattern value that present it: its spelling. */
const patternPresentation = Object.freeze(["spelling"] as const)

/**
 * Why an admission refuses a pattern, wherever the pattern is read: a construct outside the admitted grammar, with its
 * diagnostic; or a size past a limit of PostgreSQL's regex compiler, with the measure it passes.
 */
export type PatternRefusal =
	| { readonly kind: "diagnostic"; readonly diagnostic: RegexDiagnostic }
	| { readonly kind: "compileSpace"; readonly measure: RegexSpaceMeasure }

/** A diagnostic of the pattern `/source/flags` as prose: the construct, its offset in the pattern, and why. */
export const diagnosticText = (
	diagnostic: RegexDiagnostic,
	source: string,
	flags: MatchFlags
): string =>
	`${diagnostic.construct} at offset ${diagnostic.offset} of /${source}/${flags}: ${diagnostic.message}`

/**
 * A refusal of the pattern `/source/flags` as prose: its diagnostic's (diagnosticText), or the measure past PostgreSQL's
 * regex compile space it compiles to (core/errors.ts regexSpaceText).
 */
export const patternRefusalText = (
	refusal: PatternRefusal,
	source: string,
	flags: MatchFlags
): string => {
	switch (refusal.kind) {
		case "diagnostic":
			return diagnosticText(refusal.diagnostic, source, flags)
		case "compileSpace":
			return `/${source}/${flags} ${regexSpaceText(refusal.measure)}, past PostgreSQL's regex compile space`
	}
}

/**
 * The one admission of a pattern grizzle hands PostgreSQL, over its parse (parse.ts parsePattern): a str.regex
 * refinement's (text/refinement.ts analyzeText) and every pattern value's (admitSpelling), whether a compile's table
 * holds the parse (scalar/regex/patterns.ts CompilePatterns) or a pattern is admitted alone (admitIr). The parser reads
 * the admitted grammar at any length and nesting depth; a parse is refused here past a limit of PostgreSQL's regex
 * compiler (pattern-space.ts pastCompileSpace), the one limit on a pattern's size, which is PostgreSQL's own. The limits
 * are checked in a fixed order, a loop through an anchor first, so one pattern has one refusal. Its result is the
 * pattern's normalized IR, the flags folded in, or its refusal, which a reader places where it reads the pattern.
 */
export const admitParsed = (
	parsed: Result.Result<RegexNode, RegexDiagnostic>
): Result.Result<RegexNode, PatternRefusal> => {
	if (!parsed.ok) {
		return Result.err({ kind: "diagnostic", diagnostic: parsed.error })
	}
	const ir = parsed.value
	if (loopsThroughAnchor(ir)) {
		return Result.err({ kind: "compileSpace", measure: { kind: "anchorLoop" } })
	}
	const past = ir.kind === "never" ? undefined : pastCompileSpace(ir)
	if (past !== undefined) {
		return Result.err({ kind: "compileSpace", measure: past })
	}
	return Result.ok(ir)
}

/** A pattern admitted alone, by its parse (admitParsed). */
export const admitIr = (
	source: string,
	flags: MatchFlags
): Result.Result<RegexNode, PatternRefusal> => admitParsed(parsePattern(source, flags))

/**
 * The pattern value of `spelling`, a pattern its admission admitted under matchFlags: its language's key, computed from
 * its IR and the outcome of its NFA's subset construction (knownOf), and the spelling.
 */
export const patternValueOf = (
	spelling: string,
	ir: RegexNode,
	outcome: DfaOutcome
): PatternValue => {
	const value: PatternValue = Object.freeze({
		pattern: languageKey(ownKey(ir, knownOf(outcome))),
		spelling: admittedSpelling(spelling),
		[presentationTag]: patternPresentation
	})
	mintedPatterns.set(value, value)
	return value
}

/**
 * The pattern value of `spelling` admitted alone under matchFlags (admitIr), so its automaton is built only for a
 * pattern PostgreSQL compiles (patternValueOf), or why the admission refuses it: the door of a pattern value no compile's
 * table holds, Text.pattern's admission where a schema is built, a lexical form's and a decode's. A compile admits the
 * values it reads in its table (scalar/regex/patterns.ts CompilePatterns spelling).
 */
export const admitSpelling = (spelling: string): Result.Result<PatternValue, PatternRefusal> =>
	Result.map(admitIr(spelling, matchFlags), (ir) =>
		patternValueOf(spelling, ir, minimalDfa(buildNfa(ir), regexDfaLimits))
	)

/**
 * An installation's spelling of each pattern language it installs, by the language's key (PatternValue `pattern`), drawn
 * as a roster's codes are: the installation's history, so a language it installs keeps its spelling however its schema
 * spells it after, and its SQL, which reads a pattern by its spelling's ARE, moves only where a language does.
 */
export type Spellings = ReadonlyMap<string, AdmittedSpelling>

/** The spellings of an installation that installs no pattern. */
export const noSpellings: Spellings = new Map()

/** The pattern value `x` is, where patternValueOf made it: the one record of which objects are pattern values. */
const heldPattern = (x: object): PatternValue | undefined => mintedPatterns.get(x)

/**
 * The pattern values each object holds that no walk can see change (patternsIn): a frozen object whose every object is
 * one, so its own properties are its for good and so is every object under them; a pattern value is one when it is
 * frozen, its properties read alone. An installation's schema at each level shares its descriptions with every level
 * above it, and each level's plan walks its schema (physical/install/plan.ts planInstallation), so each shared object
 * is walked once, where each level's walk went through every object of its schema again (metis's suite generate: 5.2 s
 * of CPU over its levels).
 */
const fixedPatterns = new WeakMap<object, ReadonlyArray<PatternValue>>()

/** The patterns of an object that holds none. */
const noPatterns: ReadonlyArray<PatternValue> = Object.freeze([])

/**
 * Every pattern value `value` holds, each object once, in the order its arrays and properties hold them: through data
 * properties alone, so no getter a description's object defines is run, whatever it computes. An object whose patterns
 * a walk has fixed (fixedPatterns) is not walked again: its patterns are each object's it holds first, in its order,
 * and those a walk has already met it meets again, since every object it holds was walked whole, none cyclic.
 */
const patternsIn = (value: unknown): ReadonlyArray<PatternValue> => {
	const out: Array<PatternValue> = []
	const met = new Set<PatternValue>()
	const seen = new Set<object>()
	const emit = (patterns: ReadonlyArray<PatternValue>): void => {
		for (const p of patterns) {
			if (!met.has(p)) {
				met.add(p)
				out.push(p)
			}
		}
	}
	/** Walks `x`, and the patterns it holds when they are fixed: undefined when they are not, or `x` was met before. */
	const visit = (x: object): ReadonlyArray<PatternValue> | undefined => {
		const fixed = fixedPatterns.get(x)
		if (fixed !== undefined) {
			emit(fixed)
			return fixed
		}
		if (seen.has(x)) {
			return undefined
		}
		seen.add(x)
		const held = Array.isArray(x) ? undefined : heldPattern(x)
		if (held !== undefined) {
			const patterns = [held]
			emit(patterns)
			if (!Object.isFrozen(x)) {
				return undefined
			}
			fixedPatterns.set(x, patterns)
			return patterns
		}
		let holds: Array<PatternValue> | undefined = Object.isFrozen(x) ? [] : undefined
		for (const property of Object.values(Object.getOwnPropertyDescriptors(x))) {
			const inner: unknown = "value" in property ? property.value : undefined
			if (typeof inner === "object" && inner !== null) {
				const under = visit(inner)
				if (holds !== undefined) {
					holds =
						under === undefined ? undefined : under.length === 0 ? holds : [...holds, ...under]
				}
			}
		}
		if (holds !== undefined) {
			const patterns = holds.length === 0 ? noPatterns : [...new Set(holds)]
			fixedPatterns.set(x, patterns)
			return patterns
		}
		return undefined
	}
	if (typeof value === "object" && value !== null) {
		visit(value)
	}
	return out
}

/**
 * How an installation spells the patterns it installs: `table`, its spelling of each language, which its record keeps;
 * and `of`, the spelling it installs a pattern written `spelling` as, its language's, so every spelling of one language
 * is one ARE in its SQL, and a spelling of no language it installs, which only a program a layer compiles reads, as
 * written.
 */
export interface InstalledSpellings {
	readonly table: Spellings
	readonly of: (spelling: AdmittedSpelling) => AdmittedSpelling
}

/**
 * The spellings of an installation of the schema `held`, whose installation held `history` before: each language of a
 * pattern value `held` holds that `history` spells keeps that spelling, and each other takes the least of the spellings
 * of it `held` holds, by code unit, a choice of the spellings alone, so the order a schema states its patterns in
 * spells none of them. A language `held` no longer holds leaves the table.
 */
export const installedSpellings = (history: Spellings, held: unknown): InstalledSpellings => {
	const patterns = patternsIn(held)
	/** Each language's least spelling `held` holds. */
	const least = new Map<string, AdmittedSpelling>()
	for (const p of patterns) {
		const spelled = least.get(p.pattern) ?? p.spelling
		least.set(p.pattern, compareStrings(p.spelling, spelled) < 0 ? p.spelling : spelled)
	}
	const table: Spellings = new Map(
		[...least].map(([pattern, spelled]) => [pattern, history.get(pattern) ?? spelled] as const)
	)
	const authored = new Map(
		patterns.map(
			(p) => [p.spelling, defined(table.get(p.pattern), "a held pattern's language")] as const
		)
	)
	return Object.freeze({
		table,
		of: (spelling: AdmittedSpelling): AdmittedSpelling => authored.get(spelling) ?? spelling
	})
}
