import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import {
	flatMapNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { TupleMap } from "@bjornpagen/grizzle-text/base/tuple-map"
import { utf8Width } from "@bjornpagen/grizzle-text/regex/charset"
import { type TextBounds, textBounds } from "@bjornpagen/grizzle-text/regex/dfa"
import {
	bytesWithinDfa,
	type CanonicalDfa,
	dfaKey,
	fewestBytes,
	intersectionDfa,
	isUniversal,
	longest,
	membersWithin
} from "@bjornpagen/grizzle-text/regex/dfa"
import { regexDfaLimits, regexDfaMaxStates } from "@bjornpagen/grizzle-text/regex/limits"
import type { PatternSource, Patterns } from "@bjornpagen/grizzle-text/regex/parse"
import { toAre } from "@bjornpagen/grizzle-text/regex/print"
import { codePoints } from "@bjornpagen/grizzle-text/text"
import { utf8Length } from "@bjornpagen/grizzle-text/utf8"
import type { EmptyTextCut } from "#compiler/core/causes.ts"
import { CompileError } from "#compiler/core/errors.ts"
import { childLoc, SourceLoc } from "#compiler/core/loc.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { alphabetNfc, dfaNfc, type NfcProof } from "#compiler/core/text.ts"
import {
	type Known,
	knownOf,
	ownKey,
	type PatternAnalysis,
	type TextCheck,
	type TextRefinement,
	type Testing
} from "#compiler/ir/pattern.ts"
import {
	finiteCheck,
	languageKey,
	octetsCheck,
	type PatternCheck,
	type PatternLanguage,
	patternsText,
	regexCheck,
	refinedLanguage,
	type TextBytes,
	type TextLanguage
} from "#compiler/ir/scalar.ts"
import { refusalAt } from "#compiler/scalar/regex/admit.ts"
import { CompilePatterns, type PatternAutomata } from "#compiler/scalar/regex/patterns.ts"
import type { TextLookup } from "#compiler/scalar/registry.ts"
import { structuralBounds } from "#compiler/text/bounds.ts"

/** The check of patterns every admitted text matches: none, one frozen value for every such conjunction. */
const tautology: TextCheck = Object.freeze({ kind: "tautology" })

const boundsOfMembers = (members: ReadonlyArray<string>): TextBounds => {
	let length = 0
	let bytes = 0
	for (const m of members) {
		const cps = codePoints(m)
		length = Math.max(length, cps.length)
		bytes = Math.max(
			bytes,
			cps.reduce((n, c) => n + utf8Width(c), 0)
		)
	}
	return textBounds(length, bytes)
}

/** A nontrivial check with the UTF-8 bytes its predicate prints in (predicateBytes). */
interface Measured {
	readonly check: PatternCheck
	readonly bytes: number
}

const measured = (check: PatternCheck): Measured => ({ check, bytes: predicateBytes(check) })

/**
 * The enforcement of a finite language whose predicate prints in fewer bytes, the IN list where the two print alike.
 * Both recognize exactly the language, so their printed size is all that tells them apart.
 */
const shorter = (inList: Measured, regex: Measured): Measured =>
	inList.bytes <= regex.bytes ? inList : regex

/** The bounds a pattern proves of its own language: its automaton's longest member, or its IR's structure's. */
const ownBounds = (pattern: PatternAnalysis): TextBounds | undefined => {
	switch (pattern.known.kind) {
		case "automaton":
			return longest(pattern.known.dfa)
		case "structure":
			return structuralBounds(pattern.ir)
	}
}

/** The tighter of two proved bounds, each holding every member of the intersection of their languages. */
const tighter = (a: TextBounds, b: TextBounds): TextBounds =>
	textBounds(Math.min(a.length, b.length), Math.min(a.bytes, b.bytes))

/**
 * The enforcement of a conjunction's language, from what it tests (`testing`) and its language as the analysis knows it:
 * a tautology where no member tests anything; else, from its intersection's automaton, whichever of two equivalent forms
 * prints shorter (shorter), the testing members' AREs with the automaton's bounds or, for a finite language,
 * `VALUE IN (...)` of its members; from its structure alone, the testing members' AREs with the tightest of their own
 * bounds.
 *
 * The regex is measured first, and the members are listed only while they could still print within its bytes: each
 * member's literal prints in at least memberBytes and the member's own UTF-8 bytes, so the IN list of members that
 * weigh more (membersWithin) is longer than the regex, and a large language with short patterns is never listed.
 *
 * Beside it, what the language proves of its members' normal form (core/text.ts NfcProof): its canonical automaton's
 * alphabet's (dfaNfc) within the automaton's bounds, its `analyzed` members' structure's (alphabetNfc) past them, whichever
 * form enforces it; none for a tautology, whose column is plain text.
 */
const choose = (
	testing: ReadonlyArray<Testing>,
	known: Known,
	analyzed: NonEmptyReadonlyArray<PatternAnalysis>
): { readonly check: TextCheck; readonly nfc: NfcProof } => {
	if (!isNonEmpty(testing)) {
		return { check: tautology, nfc: "unproved" }
	}
	const ares = mapNonEmpty(testing, (t) => t.pattern.are)
	switch (known.kind) {
		case "automaton": {
			const { dfa } = known
			const regex = measured(regexCheck(ares, longest(dfa)))
			const members = membersWithin(dfa, memberBytes, regex.bytes)
			if (members === undefined || !isNonEmpty(members)) {
				return { check: regex.check, nfc: dfaNfc(dfa) }
			}
			const inList = measured(finiteCheck(members, boundsOfMembers(members)))
			return { check: shorter(inList, regex).check, nfc: dfaNfc(dfa) }
		}
		case "structure": {
			const [first, ...rest] = testing.flatMap((t) => {
				const bounds = ownBounds(t.pattern)
				return bounds === undefined ? [] : [bounds]
			})
			return {
				check: regexCheck(ares, first === undefined ? undefined : rest.reduce(tighter, first)),
				nfc: alphabetNfc(mapNonEmpty(analyzed, (m) => m.ir))
			}
		}
	}
}

/**
 * The canonical key of a conjunction's language (TextRefinement.key): its intersection's minimal DFA's canonical text,
 * or the testing members' own keys in their order (testingOf) above the DFA bound, so one pattern's key is its own and
 * a conjunction's is its members' in any order.
 */
const keyOf = (testing: ReadonlyArray<Testing>, known: Known): string => {
	switch (known.kind) {
		case "automaton":
			return `dfa:${dfaKey(known.dfa)}`
		case "structure":
			return testing.map((t) => t.key).join("&")
	}
}

/**
 * The members of a conjunction that test anything, in the order of their own keys (ir/pattern.ts ownKey), whatever
 * order they were declared in: each but those the analysis proves every admitted text matches, which add no test to the
 * conjunction, each of one language once, by the least of its AREs, which tests what each does, and, where the conjunction's language is
 * its intersection's automaton, each whose test the others' intersection already makes (redundant), read in that
 * order. They are what the conjunction's check reads and what its key names above the DFA bound, so a conjunction's
 * check is one for its members in any order and beside any member another holds.
 */
const testingOf = (
	members: ReadonlyArray<PatternAnalysis>,
	known: Known
): ReadonlyArray<Testing> => {
	const byKey = new Map<string, PatternAnalysis>()
	for (const pattern of members) {
		const key = ownKey(pattern.ir, pattern.known)
		const held = byKey.get(key)
		if (
			!(pattern.known.kind === "automaton" && isUniversal(pattern.known.dfa)) &&
			(held === undefined || compareStrings(pattern.are, held.are) < 0)
		) {
			byKey.set(key, pattern)
		}
	}
	const ordered = [...byKey]
		.toSorted(([a], [b]) => compareStrings(a, b))
		.map(([key, pattern]): Testing => ({ pattern, key }))
	return known.kind === "automaton"
		? ordered.reduce<ReadonlyArray<Testing>>(
				(kept, t) => (redundant(kept, t, known.dfa) ? kept.filter((k) => k !== t) : kept),
				ordered
			)
		: ordered
}

/**
 * Whether `t`, a member of `kept`, tests nothing the others of `kept` do not: their intersection's canonical DFA within
 * the DFA bounds is the conjunction's own, `whole`. Past the bounds it is kept, proved redundant by nothing.
 */
const redundant = (kept: ReadonlyArray<Testing>, t: Testing, whole: CanonicalDfa): boolean => {
	const others = kept.flatMap((k) =>
		k === t || k.pattern.known.kind !== "automaton" ? [] : [k.pattern.known.dfa]
	)
	if (!isNonEmpty(others) || others.length !== kept.length - 1) {
		return false
	}
	const product = intersectionDfa(others, regexDfaLimits)
	return product.kind === "minimal" && dfaKey(product.dfa) === dfaKey(whole)
}

/**
 * One pattern analyzed alone, read from `table`, the table of the compile it serves: admitted as every pattern grizzle
 * hands PostgreSQL is admitted (ir/pattern.ts admitParsed), its grammar with source-located diagnostics and
 * PostgreSQL's regex compile space, a pattern past one of its measures refused as ResourceBound (scalar/regex/admit.ts
 * refusalAt); else its IR, its ARE (scalar/regex/print.ts) and its language as the host's bounds let the analysis know
 * it (ir/pattern.ts knownOf, of the table's minimal DFA). The empty language is one as any other here; a conjunction of
 * it, alone or beside others, is refused as every conjunction no text matches is (analyzeText). `loc` places a refusal;
 * diagnostics point one level deeper, at the pattern offset of the construct (`... .pattern[3]`).
 */
const analyzePattern = (
	pattern: PatternSource,
	loc: SourceLoc,
	table: CompilePatterns
): Result.Result<PatternAnalysis, CompileError> => {
	const { source, flags } = pattern
	const admitted = table.admitted(pattern)
	if (!admitted.ok) {
		return Result.err(refusalAt(admitted.error, source, flags, loc))
	}
	const ir = admitted.value
	return Result.ok(
		Object.freeze({ source, flags, ir, are: toAre(ir), known: knownOf(table.minimal(pattern)) })
	)
}

/** Each pattern analyzed alone (analyzePattern) in order, or the first one's refusal. */
const analyzeEach = (
	patterns: Patterns,
	loc: SourceLoc,
	table: CompilePatterns
): Result.Result<NonEmptyReadonlyArray<PatternAnalysis>, CompileError> => {
	const [first, ...rest] = patterns
	const head = analyzePattern(first, loc, table)
	if (!head.ok) {
		return head
	}
	const tail: Array<PatternAnalysis> = []
	for (const pattern of rest) {
		const analyzed = analyzePattern(pattern, loc, table)
		if (!analyzed.ok) {
			return analyzed
		}
		tail.push(analyzed.value)
	}
	return Result.ok([head.value, ...tail])
}

/**
 * The language of a conjunction of analyzed patterns: its intersection's canonical automaton where every member's
 * automaton is known and their product stays within the DFA bounds (scalar/regex/dfa.ts intersectionDfa), one member's
 * its own; else its members' structure.
 */
const conjunctionKnown = (members: NonEmptyReadonlyArray<PatternAnalysis>): Known => {
	const dfas = members.flatMap((pattern) =>
		pattern.known.kind === "automaton" ? [pattern.known.dfa] : []
	)
	const product =
		dfas.length === members.length && isNonEmpty(dfas)
			? intersectionDfa(dfas, regexDfaLimits)
			: undefined
	return product?.kind === "minimal"
		? { kind: "automaton", dfa: product.dfa }
		: { kind: "structure" }
}

/**
 * Text refinements: declared patterns, checked, analyzed and lowered.
 *
 * `analyzeText` is what schema compilation calls for every text descriptor, str.regex's one pattern or str.and's
 * conjunction. It analyzes each pattern alone (analyzePattern), so each is held to PostgreSQL's limits on its own, and
 * refuses, as UnsupportedOperation, a conjunction no admitted text value matches, which the intersection of the
 * members' automata proves within the DFA bounds; past them the conjunction is admitted, and PostgreSQL's CHECK refuses
 * every value of an empty one. Then it chooses the PostgreSQL enforcement:
 *
 * - a tautology over admitted text erases: no CHECK, no domain, the column is plain text;
 * - a proved finite language becomes `VALUE IN (...)`, which recognizes exactly the same values, where that predicate
 *   prints in no more bytes than the regexes' (choose);
 * - anything else is `VALUE ~ '<ARE>'` of each testing member's translated pattern (scalar/regex/are.ts), joined by
 *   AND.
 *
 * It also derives the canonical key that domain sharing uses (core/identity.ts textDomain), and the proved length and
 * byte bounds that the key representability check consumes. Nothing here validates application data.
 *
 * Checks, analyzes and lowers declared patterns, whose sources and flags the description's boundary admitted
 * (field.ts admitRegex, the description decoder). `loc` is the descriptor's source location, where every refusal is
 * placed; a pattern's diagnostic names it. It reads each pattern from a table of its own (analyzeTextIn); a compile
 * analyzes in its own table (AnalyzedPatterns).
 */
export const analyzeText = (
	patterns: Patterns,
	loc: SourceLoc
): Result.Result<TextRefinement, CompileError> =>
	analyzeTextIn(patterns, loc, new CompilePatterns())

/** The text analysis of `patterns` (analyzeText), each pattern read from `table`. */
const analyzeTextIn = (
	patterns: Patterns,
	loc: SourceLoc,
	table: CompilePatterns
): Result.Result<TextRefinement, CompileError> =>
	Result.flatMap(analyzeEach(patterns, loc, table), (members) =>
		refinementOf(members, patterns, loc)
	)

/**
 * The refinement of a conjunction of analyzed patterns, `patterns` as its diagnostics name them: its language, refused
 * at `loc` where no admitted text matches every member, its testing members, its check and its key.
 */
const refinementOf = (
	members: NonEmptyReadonlyArray<PatternAnalysis>,
	patterns: Patterns,
	loc: SourceLoc
): Result.Result<TextRefinement, CompileError> => {
	const known = conjunctionKnown(members)
	if (known.kind === "automaton" && known.dfa.states.length === 0) {
		return Result.err(emptyText(patterns, { kind: "language" }, loc))
	}
	const testing = testingOf(members, known)
	const key = keyOf(testing, known)
	const { check, nfc } = choose(testing, known, members)
	return Result.ok(
		Object.freeze({
			members,
			known,
			check,
			key,
			digest: languageKey(key),
			testing,
			nfc
		})
	)
}

/**
 * The refinement of a conjunction of texts, each by the refinement its builder analyzed (str.and): its members are
 * theirs, each pattern analyzed once where its own builder was called, so a conjunction parses, admits and minimizes no
 * pattern again, `patterns` its declared patterns as its diagnostics name them, refused at `loc` as analyzeText refuses
 * a conjunction no admitted text matches.
 */
export const conjoined = (
	refinements: NonEmptyReadonlyArray<TextRefinement>,
	patterns: Patterns,
	loc: SourceLoc
): Result.Result<TextRefinement, CompileError> =>
	refinementOf(
		flatMapNonEmpty(refinements, (r) => r.members),
		patterns,
		loc
	)

/**
 * What a text descriptor carries of its analyzed patterns (ir/scalar.ts TextLanguage): a proved tautology admits every
 * value; any other conjunction carries its language's key and its enforcement, with the bounds that proves.
 */
export const textLanguage = (refinement: TextRefinement): PatternLanguage => {
	const check = refinement.check
	return check.kind === "tautology"
		? Object.freeze({ kind: "every" })
		: refinedLanguage(refinement.digest, check, refinement.nfc)
}

/**
 * The refusal at `loc` of a text no admitted value is: patterns of no common member (`language`), or none within a
 * byte bound (`within`).
 */
const emptyText = (patterns: Patterns, cut: EmptyTextCut, loc: SourceLoc): CompileError =>
	CompileError.make({
		_tag: "UnsupportedOperation",
		at: childLoc(loc, "pattern"),
		capability: {
			kind: "emptyText",
			patterns: mapNonEmpty(patterns, (p) => patternsText([p])),
			cut
		}
	})

/**
 * The language of a text of `refinement`'s patterns within `bytes`, its byte bound, as str.bytes and a guard of a text's
 * bytes state it, analyzed with the patterns: the patterns' own where the bound is none or every member fits it, so the
 * two spell one language, one key and one domain; else, within the DFA bounds, the language of the members of at most
 * so many bytes, the intersection of the patterns' automaton with every text within the bound (dfa.ts bytesWithinDfa),
 * a finite language keyed by its own canonical automaton, so a language and a bound have one key however they are
 * reached, refused as matching no admitted text where no member is within the bound (dfa.ts fewestBytes), and enforced
 * as `VALUE IN (...)` of its members where that prints in no more bytes than the patterns' tests, else by
 * `octet_length(VALUE) <= octets` before the patterns' tests; past the DFA bounds, the members within the bound by
 * that test, keyed by the patterns' own key and the bound. Every text within the bound is its test alone.
 */
export const withinBytes = (
	refinement: TextRefinement,
	patterns: Patterns,
	bytes: TextBytes,
	loc: SourceLoc
): Result.Result<TextLanguage, CompileError> => {
	const own = textLanguage(refinement)
	if (bytes.kind === "unbounded") {
		return Result.ok(own)
	}
	const { octets } = bytes
	if (own.kind === "every") {
		return Result.ok(
			refinedLanguage(languageKey(`octets<=${octets}`), octetsCheck(octets, undefined), "unproved")
		)
	}
	if (own.check.bounds !== undefined && own.check.bounds.bytes <= octets) {
		return Result.ok(own)
	}
	const pastBounds: TextLanguage = refinedLanguage(
		languageKey(`${own.key}&octets<=${octets}`),
		octetsCheck(octets, own.check),
		own.nfc
	)
	const { known } = refinement
	if (known.kind === "structure") {
		return Result.ok(pastBounds)
	}
	const fewest = fewestBytes(known.dfa)
	if (fewest === undefined || fewest > octets) {
		return Result.err(emptyText(patterns, { kind: "within", octets }, loc))
	}
	const cut =
		octets < regexDfaMaxStates
			? intersectionDfa([known.dfa, bytesWithinDfa(octets)], regexDfaLimits)
			: undefined
	if (cut?.kind !== "minimal") {
		return Result.ok(pastBounds)
	}
	const regex = measured(
		regexCheck(
			mapNonEmpty(nonEmptyTesting(refinement.testing), (t) => t.pattern.are),
			longest(cut.dfa)
		)
	)
	const members = membersWithin(cut.dfa, memberBytes, regex.bytes)
	const inList =
		members !== undefined && isNonEmpty(members)
			? measured(finiteCheck(members, boundsOfMembers(members)))
			: undefined
	const check =
		inList !== undefined && inList.bytes <= regex.bytes
			? inList.check
			: octetsCheck(octets, regex.check)
	return Result.ok(refinedLanguage(languageKey(`dfa:${dfaKey(cut.dfa)}`), check, dfaNfc(cut.dfa)))
}

/** The testing members of a refinement whose language some admitted text is no member of, which tests at least one. */
const nonEmptyTesting = (testing: ReadonlyArray<Testing>): NonEmptyReadonlyArray<Testing> =>
	isNonEmpty(testing)
		? testing
		: defect("a refined language's testing members, at least one, since its check is no tautology")

/**
 * The analyzed language of a conjunction of patterns within a byte bound, its patterns read from `table`, a refusal
 * located at `loc`.
 */
const languageIn = (
	patterns: Patterns,
	bytes: TextBytes,
	loc: SourceLoc,
	table: CompilePatterns
): Result.Result<TextLanguage, CompileError> =>
	Result.flatMap(analyzeTextIn(patterns, loc, table), (refinement) =>
		withinBytes(refinement, patterns, bytes, loc)
	)

/**
 * The analyzed language of a conjunction of patterns within a byte bound, a refusal located at the patterns, from a table
 * of its own: what a text a computation makes is typed by where no compile's table is in reach.
 */
export const textLookup: TextLookup = (patterns, bytes) =>
	languageIn(patterns, bytes, SourceLoc(patternsText(patterns), []), new CompilePatterns())

/**
 * The patterns one compile meets (scalar/regex/patterns.ts CompilePatterns) with the text analysis of each conjunction
 * of them the compile types (scalar/regex/patterns.ts PatternAutomata `language`), analyzed the first time it is read
 * over the table's own admissions and minimal DFAs and read from the table after: the language of a conjunction is its
 * patterns' alone, in their order, so a compile's every typing of a text of one conjunction, a Logic.when's match or a
 * byte guard over a text of its patterns, reads one analysis: O(c) analyses for the c distinct conjunctions a compile
 * types, where each of its typings analyzed every member again. Over edullm's QTI schema's laws (qti-pie 1bf7dcc's lawsOf) 90 typings of 15 conjunctions analyzed 173 members of
 * 9 patterns; with the compile's one table (scalar/regex/patterns.ts CompilePatterns) lawsOf's CPU went from 5,549 ms
 * to 5,215 ms median, eight interleaved runs on the loaded machine. The text analysis is a layer above the patterns, so
 * it is this module's to add to the compile's table.
 */
export class AnalyzedPatterns extends CompilePatterns implements PatternAutomata {
	/** Each conjunction's language within each byte bound, by the bound and its patterns' flags and sources in order. */
	readonly #languages = new TupleMap<
		ReadonlyArray<string | number>,
		Result.Result<TextLanguage, CompileError>
	>()

	readonly language: TextLookup = (patterns, bytes) =>
		this.#languages.getOrInsertComputed(
			[
				bytes.kind,
				...(bytes.kind === "within" ? [bytes.octets] : []),
				...patterns.flatMap((p) => [p.flags, p.source])
			],
			() => languageIn(patterns, bytes, SourceLoc(patternsText(patterns), []), this)
		)
}

/**
 * How the printer spells a pattern check's predicate over a domain's VALUE (text/membership.ts membership, which
 * sql/print.ts prints), as data: `VALUE IN (<literal>, <literal>)` of a finite language's members, `VALUE = <literal>`
 * of its one member (sql/build.ts isIn), `VALUE ~ <literal>` of each ARE joined by ` AND `, each literal its text
 * between quotes, a quote inside doubled, cast to text. It is what
 * choose compares two equivalent checks' bytes by, read here without the printer, so the text analysis, which a domain's
 * parser runs where it is built, loads no SQL printer; test/unit/text/check-bytes.test.ts holds it to the printer's text.
 */
const checkSpelling = {
	value: "VALUE",
	equals: " = ",
	inOpen: " IN (",
	inSeparator: ", ",
	inClose: ")",
	match: " ~ ",
	conjunction: " AND ",
	quote: "'",
	textCast: '::"pg_catalog"."text"'
} as const

/** The UTF-8 bytes of a spelling of checkSpelling. */
const spelled = (part: keyof typeof checkSpelling): number => utf8Length(checkSpelling[part])

/** The UTF-8 bytes a text literal of `text` prints in: its text between quotes, each quote inside doubled, cast to text. */
const literalBytes = (text: string): number =>
	utf8Length(text) +
	(text.split(checkSpelling.quote).length - 1) * spelled("quote") +
	2 * spelled("quote") +
	spelled("textCast")

/**
 * The fewest UTF-8 bytes a member adds to `VALUE IN (...)`, the empty text's literal: any member's literal is that one
 * with the member's UTF-8 bytes inside its quotes, and more where a quote is doubled.
 */
const memberBytes = literalBytes("")

/**
 * The UTF-8 bytes a check's predicate over VALUE prints in (checkSpelling), what choose compares two equivalent checks
 * by. Every CHECK prints its predicate in one place whatever its form, alone inside `CHECK (VALUE IS NOT DISTINCT FROM NULL OR (...) IS
 * TRUE)` or as a term of a domain's conjunction, so the predicates' bytes order the statements as the statements' own
 * bytes do.
 */
export const predicateBytes = (check: PatternCheck): number => {
	switch (check.kind) {
		case "finite": {
			const [member, ...others] = check.members
			return isNonEmpty(others)
				? spelled("value") +
						spelled("inOpen") +
						check.members.reduce((bytes, m) => bytes + literalBytes(m), 0) +
						others.length * spelled("inSeparator") +
						spelled("inClose")
				: spelled("value") + spelled("equals") + literalBytes(member)
		}
		case "regex":
			return (
				check.ares.reduce(
					(bytes, are) => bytes + spelled("value") + spelled("match") + literalBytes(are),
					0
				) +
				(check.ares.length - 1) * spelled("conjunction")
			)
	}
}
