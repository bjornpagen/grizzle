import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { has } from "@bjornpagen/grizzle-text/regex/charset"
import { enUs } from "@bjornpagen/grizzle-text/regex/ctype"
import {
	type MatchFlags,
	parseCallPattern,
	parsePattern,
	type RegexFlags
} from "@bjornpagen/grizzle-text/regex/parse"
import { toAre } from "@bjornpagen/grizzle-text/regex/print"
import { requiredRun } from "@bjornpagen/grizzle-text/regex/runs"
import { CompileError, prose, resourceBound } from "#compiler/core/errors.ts"
import { childLoc, type SourceLoc } from "#compiler/core/loc.ts"
import {
	type AdmittedSpelling,
	admitParsed,
	admitSpelling,
	diagnosticText,
	matchFlags,
	type PatternRefusal,
	type PatternValue
} from "#compiler/ir/pattern.ts"

/**
 * The refusal of the pattern `/source/flags` placed at `loc`: a diagnostic one level deeper, at the construct's offset
 * in the pattern (`... .pattern[3]`); a compile space past its limit at the pattern, as ResourceBound naming it. What a
 * str.regex refinement's analysis places a refused member's admission by (text/refinement.ts analyzePattern).
 */
export const refusalAt = (
	refusal: PatternRefusal,
	source: string,
	flags: RegexFlags,
	loc: SourceLoc
): CompileError => {
	switch (refusal.kind) {
		case "diagnostic":
			return CompileError.make(
				prose(
					refusal.diagnostic.reason,
					childLoc(childLoc(loc, "pattern"), refusal.diagnostic.offset),
					diagnosticText(refusal.diagnostic, source, flags)
				)
			)
		case "compileSpace":
			return resourceBound(childLoc(loc, "pattern"), {
				kind: "regexCompileSpace",
				pattern: `/${source}/${flags}`,
				measure: refusal.measure
			})
	}
}

/**
 * A Text.matches pattern, its source, admitted where its value is first held (admitMatch): admitted, with its
 * pattern value (ir/pattern.ts PatternValue), or refused with why, which a lowering reading it places at the match
 * (matchValueAt).
 */
export type MatchAdmission<S extends string = string> =
	| { readonly kind: "admitted"; readonly source: S; readonly value: PatternValue }
	| { readonly kind: "refused"; readonly source: S; readonly refusal: PatternRefusal }

/**
 * A Text.matches pattern by its admission: refused exactly where its admission refuses it, else with its pattern value.
 * A pattern no text matches, the empty language's (an empty class, or an order of anchors no match can pass, ir.ts), is
 * a language as any other: its match holds of no text, as a closed pattern table's row for a domain that admits no
 * value states. Its ARE is translated only where SQL prints it (matchAre).
 */
export const matchAdmission = <S extends string>(
	source: S,
	admitted: Result.Result<PatternValue, PatternRefusal>
): MatchAdmission<S> =>
	admitted.ok
		? { kind: "admitted", source, value: admitted.value }
		: { kind: "refused", source, refusal: admitted.error }

/**
 * A Text.matches pattern admitted alone (ir/pattern.ts admitSpelling, matchAdmission), where a schema's term is built;
 * a compile admits the patterns it reads in its table (scalar/regex/patterns.ts CompilePatterns spelling).
 */
export const admitMatch = <S extends string>(source: S): MatchAdmission<S> =>
	matchAdmission(source, admitSpelling(source))

/**
 * The pattern value of an admitted Text.matches pattern, or its refusal placed at `loc`, as refusalAt places one.
 */
export const matchValueAt = (
	admission: MatchAdmission,
	loc: SourceLoc
): Result.Result<PatternValue, CompileError> =>
	admission.kind === "admitted"
		? Result.ok(admission.value)
		: Result.err(matchRefusalAt(admission, loc))

/** The refusal of a Text.matches pattern its admission refused, placed at `loc` as refusalAt places one. */
export const matchRefusalAt = (
	admission: Extract<MatchAdmission, { readonly kind: "refused" }>,
	loc: SourceLoc
): CompileError => refusalAt(admission.refusal, admission.source, matchFlags, loc)

/** A Text.matches pattern admitted (admitMatch) and placed at `loc` (matchValueAt). */
export const matchPattern = (
	source: string,
	loc: SourceLoc
): Result.Result<PatternValue, CompileError> => matchValueAt(admitMatch(source), loc)

/** The ARE of a spelling its admission admitted: its IR under matchFlags translated (print.ts toAre). */
const areOf = (source: string): string => {
	const parsed = parsePattern(source, matchFlags)
	if (!parsed.ok) {
		defect(`a Text.matches pattern its admission admitted: /${source}/${matchFlags}`)
	}
	return toAre(parsed.value)
}

/**
 * The ARE `~` reads in place of an admitted spelling (ir/pattern.ts AdmittedSpelling): its IR under matchFlags translated
 * (print.ts toAre). It runs where SQL prints the pattern, the one reader of its ARE; its spelling's type holds it
 * admitted, so a parse that fails here is a defect.
 */
export const matchAre = (source: AdmittedSpelling): string => areOf(source)

/**
 * The ARE of a closed relation's str.pattern value, which its rows hold as text (physical/ddl/constants.ts plannedAre):
 * admitted where the relation was checked (check/closed.ts payloadPatterns), its text carrying no type of it.
 * docs/open-work.md CLOSED-PATTERN-ADMITTED owes the rows' literals the admitted spelling, which makes this matchAre.
 */
export const closedPayloadAre = (text: string): string => areOf(text)

/**
 * The characters of one of pg_trgm's trigrams (contrib/pg_trgm/trgm.h `LPADDING`/`RPADDING` aside, three characters of
 * a word): a run of fewer alphanumerics than this in every match yields a pattern no trigram every match holds.
 *
 * @limitKind published
 * @owner PostgreSQL 19.0's pg_trgm
 * @unit characters
 * @scope one trigram pg_trgm extracts of a word or of a pattern's graph
 * @constraint compile-time constant
 * @source https://github.com/postgres/postgres/blob/REL_19_0/contrib/pg_trgm/trgm.h
 * @quote typedef char trgm[3];
 * @verified 2026-12-12
 */
const trigramLength = 3

/**
 * Whether a call's pattern is read through the trigram indexes of the texts it is matched on (the read's seek, sql/bind.ts
 * SeekMint): `seekable` where every match of its language holds a run of at least three alphanumeric literal positions
 * (text/regex/runs.ts requiredRun), each one character up to case, from which pg_trgm extracts a trigram every match
 * holds (trgm_regexp.c createTrgmNFA), so the GIN search reads the candidates that hold it; `unseekable` else, where its
 * extraction may find no trigram and read every entry of the index (trgm_gin.c gin_extract_query_trgm,
 * GIN_SEARCH_MODE_ALL), so the read reads its rows as it reads any filter. The variant chooses the read's cost alone:
 * both arms recheck `~` on every row they return, so the answer is the pattern's either way.
 */
export type PatternSeek = "seekable" | "unseekable"

/**
 * Whether a containment test's term is read through the trigram indexes of the texts it is tested on (Text.contains, the
 * read's seek, sql/bind.ts SeekMint `term`): `seekable` where it holds a run of at least three consecutive alphanumeric
 * characters (the ctype's alnum, as a pattern's runs read it), a word from which pg_trgm extracts a trigram of the LIKE
 * pattern its test is read by (trgm_op.c generate_wildcard_trgm), every text holding the term holding it; `unseekable`
 * else. As a pattern's (PatternSeek), the variant chooses the read's cost alone: both arms recheck the test.
 */
export const termSeek = (term: string): PatternSeek => {
	let run = 0
	for (const character of term) {
		run = has(enUs.classes.alnum, character.codePointAt(0) ?? defect("a character's code point"))
			? run + 1
			: 0
		if (run >= trigramLength) {
			return "seekable"
		}
	}
	return "unseekable"
}

/**
 * A pattern parameter's source as its read admits it where the call's parameters are read (Text.patternParam): parsed
 * under its flags as the ARE upstream's PostgreSQL read it under en_US.UTF-8 (parse.ts parseCallPattern: lookaround,
 * POSIX classes and `\\s` `\\d` `\\w` as that ctype's, `\\b` as backspace, each character under `i` as its two cases) and
 * admitted inside PostgreSQL's regex compile space as every pattern grizzle sends is (ir/pattern.ts admitParsed), with
 * the ARE its IR prints, which its placeholder binds (codec/scalar.ts patternEncoder). The one door is `admit`, so a
 * value of this class is an admitted pattern, and no source reaches PostgreSQL unadmitted: an encoder handed anything
 * else is a defect, since the read's boundary hands it only these.
 */
export class AdmittedCallPattern {
	readonly source: string
	readonly flags: MatchFlags
	readonly are: string
	readonly seek: PatternSeek

	private constructor(source: string, flags: MatchFlags, are: string, seek: PatternSeek) {
		this.source = source
		this.flags = flags
		this.are = are
		this.seek = seek
	}

	/** The source admitted under `flags`, or why its admission refuses it (PatternRefusal). */
	static admit(
		source: string,
		flags: MatchFlags
	): Result.Result<AdmittedCallPattern, PatternRefusal> {
		return Result.map(admitParsed(parseCallPattern(source, flags)), (ir) =>
			Object.freeze(
				new AdmittedCallPattern(
					source,
					flags,
					toAre(ir),
					requiredRun(ir, enUs.classes.alnum) >= trigramLength ? "seekable" : "unseekable"
				)
			)
		)
	}

	/** Whether `value` is an admitted pattern: `admit` made it. */
	static is(value: unknown): value is AdmittedCallPattern {
		return value instanceof AdmittedCallPattern
	}
}
