import { codePoints, codePointsText, isAsciiDigit } from "@bjornpagen/grizzle-text/text"
import { defect } from "#text/base/invariant.ts"
import type { NonEmptyReadonlyArray } from "#text/base/nonempty.ts"
import * as Result from "#text/base/result.ts"
import { caseClosure } from "#text/regex/casefold.ts"
import {
	type CharSet,
	charSet,
	complement,
	digit,
	domain,
	dotU,
	has,
	type Interval,
	single,
	surrogateHi,
	surrogateLo,
	union,
	word
} from "#text/regex/charset.ts"
import { collatingNames } from "#text/regex/collating.ts"
import { allcases, classSet, enUs, isPosixClass, rangeCases, wordSet } from "#text/regex/ctype.ts"
import * as Ir from "#text/regex/ir.ts"
import { areMaxRepeat } from "#text/regex/print.ts"

/**
 * The count a repetition's numeral reads as in the IR: its value, exactly, up to 2^53, the least integer past which a
 * double holds no longer every integer, and 2^53 past it. That reading holds the language: no text has 2^53 code points
 * (a PostgreSQL value holds at most 1 GB, a V8 string at most 2^29 - 24 code units), an iteration of a body that matches
 * no empty string consumes one at least, so no text meets a least count of 2^53 or more and none passes a greatest one,
 * whichever it is; and a body that matches the empty string repeats as 0 to n consuming iterations whatever its least
 * count (nfa.ts NfaRepeat), fewer than 2^53 of them. grizzle's grammar and XML Schema's (xsd.ts) read their counts by it.
 */
export const countOf = (numeral: string): number =>
	Math.min(Number(numeral), Number.MAX_SAFE_INTEGER + 1)

/**
 * Whether the numeral `a` names a smaller number than `b`, both without leading zeros (a zero is "0"): by length, then
 * digit by digit, so two counts past any a double holds exactly are compared as written.
 */
export const numeralBelow = (a: string, b: string): boolean =>
	a.length === b.length ? a < b : a.length < b.length

/** One pattern as a text declares it: its source in grizzle's grammar and its flags. */
export interface PatternSource {
	readonly source: string
	readonly flags: RegexFlags
}

/**
 * A text's patterns, in declared order: a conjunction whose language is every text each member matches, the
 * intersection of the members' languages. str.regex declares one, str.and the members of each text it joins.
 */
export type Patterns = NonEmptyReadonlyArray<PatternSource>

/** The flags of a refinement's pattern (str.regex): `u`, and `s` where dot matches every code point. */
export type RegexFlags = "u" | "su"

export const isRegexFlags = (value: unknown): value is RegexFlags => value === "u" || value === "su"

/**
 * The flags of a match's pattern: a refinement's, or either with `i`, under which each atom reads its set's closure
 * under Unicode simple case folding (casefold.ts caseClosure), a class's members closed before a negation complements
 * them, so the pattern matches as ECMAScript's /iu does.
 */
export const matchFlagsRoster = ["u", "su", "iu", "isu"] as const
export type MatchFlags = (typeof matchFlagsRoster)[number]

export const isMatchFlags = (value: unknown): value is MatchFlags =>
	matchFlagsRoster.some((flags) => flags === value)

/** A precise diagnostic: where in the source (a code-point offset), which construct, and why. */
export interface RegexDiagnostic {
	/** Why, as the CompileError it becomes (text/refinement.ts): a malformed pattern, or a construct outside the fragment. */
	readonly reason: "MalformedDescription" | "UnsupportedOperation"
	/** The code-point offset of the construct in the source. */
	readonly offset: number
	/** The construct as written, for example "(?=" or "\\s". */
	readonly construct: string
	readonly message: string
}

/** The parser's refusal, thrown at the first one and caught by parsePattern. */
class Failure extends Error {
	readonly diagnostic: RegexDiagnostic

	constructor(fields: { readonly diagnostic: RegexDiagnostic }) {
		super()
		this.diagnostic = fields.diagnostic
	}
}

/**
 * The hex digits of a `\u` escape, `\uHHHH`: ECMAScript's RegExp syntax (ECMA-262 RegExpUnicodeEscapeSequence,
 * `u Hex4Digits`), which the parser reads and a refusal spells a code point in.
 *
 * @formatConstant the hex digits of ECMAScript's \uHHHH escape
 */
const hex4Digits = 4

/**
 * Whether `\\c` spells c itself: c is a printable ASCII character that is neither a letter nor a digit (a syntax
 * character, `/`, `-` or any other punctuation), as PostgreSQL's ARE reads a backslash before a character that is no
 * alphanumeric (an "identity escape", `\\-`, `\\"`, `\\'`), so a pattern written for an ARE means the same here. A letter
 * or a digit after a backslash is an escape that names something else in one grammar or the other, refused unless
 * the table spells it.
 */
const isIdentityEscape = (c: number): boolean =>
	c >= 0x21 && c <= 0x7e && !isAsciiLetter(c) && !isAsciiDigit(c)

/** The code point of a one-unit ASCII literal of the grammar. */
const cp = (ch: string): number => ch.charCodeAt(0)

/** The value of a hexadecimal digit, or none for any other code point. */
const hexValue = (c: number): number | undefined => {
	if (isAsciiDigit(c)) {
		return c - 0x30
	}
	if (c >= 0x41 && c <= 0x46) {
		return c - 0x41 + 0xa
	}
	if (c >= 0x61 && c <= 0x66) {
		return c - 0x61 + 0xa
	}
	return undefined
}

const isAsciiLetter = (c: number): boolean => (c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a)

const isSurrogate = (c: number): boolean => c >= surrogateLo && c <= surrogateHi
const isLeadSurrogate = (c: number): boolean => c >= 0xd800 && c <= 0xdbff
const isTrailSurrogate = (c: number): boolean => c >= 0xdc00 && c <= 0xdfff

/** A class atom: one code point, or a class escape that denotes a set and cannot be a range endpoint. */
type ClassAtom =
	| { readonly kind: "char"; readonly cp: number }
	| { readonly kind: "set"; readonly set: CharSet }

/** The character escapes a call's grammar reads as an ARE does, where ECMAScript reads them otherwise or not at all. */
const areEscapes = ["x", "u", "U", "a", "e", "c", "0"] as const
type AreEscape = (typeof areEscapes)[number]
const isAreEscape = (name: string): name is AreEscape => areEscapes.some((e) => e === name)

/** The most hexadecimal digits an ARE's `\\x` reads (regc_lex.c lexescape, lexdigits(v, 16, 1, 255)). */
const areMaxHexDigits = 255

/** A backreference, checked against the whole pattern once it is parsed: a group number or a group name. */
interface Reference {
	readonly at: number
	readonly construct: string
	readonly group: number | string
}

/** Where a construct sits: for each enclosing disjunction, outermost first, its id and the arm the construct is in. */
type ArmPath = ReadonlyArray<readonly [number, number]>

/**
 * Two named groups might both participate in a match unless some common disjunction holds them in different arms
 * (ECMA-262 MightBothParticipate); only then is a repeated name a syntax error.
 */
const mightBothParticipate = (a: ArmPath, b: ArmPath): boolean => {
	for (const [i, [da, aa]] of a.entries()) {
		const atB = b[i]
		if (atB === undefined) {
			break
		}
		const [db, ab] = atB
		if (da !== db) {
			return true
		}
		if (aa !== ab) {
			return false
		}
	}
	return true
}

/**
 * A capture group name character (ECMA-262 RegExpIdentifierStart and RegExpIdentifierPart): ASCII exactly; a
 * non-ASCII scalar is read as an identifier character, since the scanner carries no ID_Start or ID_Continue table.
 */
const isNameStart = (c: number): boolean =>
	isAsciiLetter(c) ||
	c === 0x24 ||
	c === 0x5f ||
	(c > 0x7f && !(c >= surrogateLo && c <= surrogateHi))

const isNamePart = (c: number): boolean =>
	isNameStart(c) || isAsciiDigit(c) || c === 0x200c || c === 0x200d

const isPropertyNameChar = (c: number): boolean => isAsciiLetter(c) || c === 0x5f
const isPropertyValueChar = (c: number): boolean => isPropertyNameChar(c) || isAsciiDigit(c)

/**
 * A placeholder for a construct already refused as unsupported: the parse goes on only to find a later syntax error,
 * and its IR is discarded.
 */
const refusedSet = domain

/**
 * What an open group's body becomes once the group closes: an atom; for a lookaround a stored pattern's grammar
 * refuses, an assertion whose IR is discarded; or, for a call's pattern, the lookaround itself (`look`).
 */
type Closes =
	| "node"
	| "assertion"
	| {
			readonly kind: "look"
			readonly direction: "ahead" | "behind"
			readonly sense: "holds" | "lacks"
	  }
	| {
			/** A capturing group of an ARE outside every lookaround: its group number, as PostgreSQL counts it (nsubexp). */
			readonly kind: "group"
			readonly index: number
	  }

/**
 * What the scan reads at an atom's position: a node a quantifier may follow; an assertion, which none may follow in
 * Unicode mode (ECMA-262 Term[U]) and whose placeholder is the empty string; or a group's opening, whose body the scan
 * reads next.
 */
type Atom =
	| { readonly kind: "node"; readonly node: Ir.RegexNode }
	| { readonly kind: "assertion" }
	| { readonly kind: "constraint"; readonly node: Ir.RegexNode }
	| { readonly kind: "group"; readonly at: number; readonly closes: Closes }

/**
 * A disjunction the scan is reading: the whole pattern's, or the body of an open group, which closes into a term of the
 * disjunction around it (`outer`). The open groups are a chain of these from the innermost out, the scan's explicit
 * stack, so a pattern nested to any depth is read in one loop: its depth costs heap, never the call stack, and needs no
 * bound.
 */
interface Disjunction {
	readonly of:
		| { readonly kind: "pattern" }
		| {
				readonly kind: "group"
				/** The code-point offset of the group's `(`. */
				readonly at: number
				readonly closes: Closes
				readonly outer: Disjunction
		  }
	/** The disjunction's number, in the order the scan opens them, by which an arm path names it. */
	readonly id: number
	/** The alternatives read whole, each the sequence of its terms. */
	readonly arms: Array<Ir.RegexNode>
	/** The terms of the alternative being read. */
	terms: Array<Ir.RegexNode>
}

/** Where the scan stands in `open`: for each disjunction from the outermost in, its id and the arm being read. */
const armPath = (open: Disjunction): ArmPath => {
	const path: Array<readonly [number, number]> = []
	for (
		let d: Disjunction | undefined = open;
		d !== undefined;
		d = d.of.kind === "group" ? d.of.outer : undefined
	) {
		path.push([d.id, d.arms.length])
	}
	return path.toReversed()
}

/** Whether `open` is a lookaround's body or lies within one, where an ARE's groups capture nothing. */
const withinLook = (open: Disjunction): boolean => {
	for (
		let d: Disjunction | undefined = open;
		d !== undefined;
		d = d.of.kind === "group" ? d.of.outer : undefined
	) {
		if (d.of.kind === "group" && typeof d.of.closes === "object" && d.of.closes.kind === "look") {
			return true
		}
	}
	return false
}

class Parser {
	readonly #cps: ReadonlyArray<number>
	readonly #grammar: Grammar
	/** What dot matches: under the s and u flags, every code point. */
	readonly #dot: CharSet
	/**
	 * What a negated bracket expression never matches beside its members: under a call's grammar without s, a newline,
	 * as PostgreSQL's REG_NLSTOP reads `[^...]` (regcomp.c cbracket); nothing otherwise.
	 */
	readonly #negatedStops: CharSet
	/** The set a pattern character outside a bracket expression reads (Reading `literal`). */
	readonly #literalSet: (c: number) => CharSet
	/** The set a bracket expression's characters and ranges read (Reading `bracket`). */
	readonly #bracketSet: (set: CharSet) => CharSet
	/** A stored pattern's closure under case folding under `i` (casefold.ts caseClosure), else itself. */
	readonly #cased: (set: CharSet) => CharSet
	#pos: number
	/**
	 * The first construct outside the fragment, reported once the whole pattern is known to be valid ECMAScript, or
	 * none met yet.
	 */
	#deferred: { readonly kind: "met"; readonly failure: Failure } | { readonly kind: "none" } = {
		kind: "none"
	}
	#captures = 0
	/**
	 * The capturing groups an ARE has opened so far outside every lookaround, PostgreSQL's nsubexp (regcomp.c parseqatom
	 * counts no group a lookaround constraint holds), by which a backslash before digits reads a backreference or an
	 * octal escape (#digitEscape).
	 */
	#areGroups = 0
	/**
	 * Each group of an ARE closed so far, by its number: whether some text can take part in it (`live`) or none can
	 * (`dead`, its body the empty language), which a backreference of it reads (#backref).
	 */
	readonly #closedGroups = new Map<number, "live" | "dead">()
	/** The groups a backreference read, whose captures the IR holds (Grammar `call`'s `captures`). */
	readonly #referenced = new Set<number>()
	readonly #named: Array<{ readonly name: string; readonly path: ArmPath }> = []
	readonly #references: Array<Reference> = []
	#disjunctions = 0
	/** The builder of the pattern's IR, whose analyses of its nodes last the parse. */
	readonly #ir = new Ir.RegexBuilder()

	constructor(cps: ReadonlyArray<number>, grammar: Grammar, from: number) {
		this.#cps = cps
		this.#grammar = grammar
		this.#pos = from
		switch (grammar.kind) {
			case "stored": {
				const flags = grammar.flags
				const dotAll = flags === "su" || flags === "isu"
				this.#cased = flags === "iu" || flags === "isu" ? caseClosure : (set) => set
				this.#literalSet = (c) => this.#cased(single(c))
				this.#bracketSet = this.#cased
				this.#dot = this.#cased(dotAll ? domain : dotU)
				this.#negatedStops = charSet([])
				break
			}
			case "call": {
				const { icase, nlstop } = grammar.reading
				this.#cased = (set) => set
				this.#literalSet = icase ? (c) => allcases(enUs, c) : single
				this.#bracketSet = icase ? (set) => rangeCases(enUs, set) : (set) => set
				this.#dot = nlstop ? complement(single(0x0a)) : domain
				this.#negatedStops = nlstop ? single(0x0a) : charSet([])
				break
			}
		}
	}

	/** The reading of a call's pattern, or none for a stored pattern's. */
	#reading(): AreReading | undefined {
		return this.#grammar.kind === "call" ? this.#grammar.reading : undefined
	}

	/** Whether the pattern is a call's, read under `syntax`. */
	#syntax(syntax: AreReading["syntax"]): boolean {
		return this.#reading()?.syntax === syntax
	}

	/**
	 * Moves the cursor past what an ARE reads as no token where a token starts (regc_lex.c next): under REG_EXPANDED,
	 * white space (its ctype's `space`) and a `#` comment to the end of its line (skip); in an ARE, a `(?#...)` comment
	 * through its `)`, or to the end of the pattern, which no ERE reads.
	 */
	#skip(): void {
		const reading = this.#reading()
		if (reading === undefined || (reading.syntax !== "advanced" && reading.syntax !== "extended")) {
			return
		}
		for (;;) {
			const before = this.#pos
			this.#skipSpace()
			if (
				reading.syntax === "advanced" &&
				this.#is("(", 0) &&
				this.#is("?", 1) &&
				this.#is("#", 2)
			) {
				this.#pos += 3
				while (this.#peek(0) !== undefined && !this.#is(")", 0)) {
					this.#pos += 1
				}
				if (this.#peek(0) !== undefined) {
					this.#pos += 1
				}
			}
			if (this.#pos === before) {
				return
			}
		}
	}

	/**
	 * Moves the cursor past white space and `#` comments under REG_EXPANDED (regc_lex.c skip), which PostgreSQL skips
	 * before each token outside a bracket expression, a bound's among them; nothing otherwise.
	 */
	#skipSpace(): void {
		if (this.#reading()?.expanded !== true) {
			return
		}
		for (let c = this.#peek(0); c !== undefined; c = this.#peek(0)) {
			if (has(enUs.classes.space, c)) {
				this.#pos += 1
			} else if (c === cp("#")) {
				while (this.#peek(0) !== undefined && !this.#is("\n", 0)) {
					this.#pos += 1
				}
			} else {
				return
			}
		}
	}

	#peek(ahead: number): number | undefined {
		return this.#cps[this.#pos + ahead]
	}

	#is(ch: string, ahead: number): boolean {
		return this.#peek(ahead) === cp(ch)
	}

	/** Whether the code point `ahead` of the cursor is in the pattern and one `holds` holds. */
	#isAt(holds: (c: number) => boolean, ahead: number): boolean {
		const c = this.#peek(ahead)
		return c !== undefined && holds(c)
	}

	/** The value of the hexadecimal digit `ahead` of the cursor, or none where no digit is there. */
	#hexAt(ahead: number): number | undefined {
		const c = this.#peek(ahead)
		return c === undefined ? undefined : hexValue(c)
	}

	#text(from: number, to: number): string {
		return codePointsText(this.#cps.slice(from, to))
	}

	#fail(
		reason: RegexDiagnostic["reason"],
		offset: number,
		construct: string,
		message: string
	): Failure {
		return new Failure({ diagnostic: { reason, offset, construct, message } })
	}

	#malformed(offset: number, construct: string, message: string): Failure {
		return this.#fail("MalformedDescription", offset, construct, message)
	}

	/** Records a construct outside the fragment and lets the scan go on, so a later syntax error still wins. */
	#unsupported(offset: number, construct: string, message: string): void {
		if (this.#deferred.kind === "none") {
			this.#deferred = {
				kind: "met",
				failure: this.#fail("UnsupportedOperation", offset, construct, message)
			}
		}
	}

	/**
	 * The pattern, read in one loop over its code points: `|` ends an alternative, a group's opening opens a disjunction
	 * on the chain of open ones and `)` closes it into a term of the one around it, and anything else is a term of the
	 * alternative being read.
	 */
	parse(): Ir.RegexNode {
		const reading = this.#reading()
		if (reading?.syntax === "quote") {
			return this.#quoted()
		}
		if (reading?.syntax === "basic") {
			throw this.#fail(
				"UnsupportedOperation",
				this.#pos,
				this.#text(0, this.#pos),
				"an embedded b option reads the rest of the pattern as a POSIX basic regular expression, which a call's grammar does not read"
			)
		}
		let open = this.#open({ kind: "pattern" })
		this.#skip()
		for (let c = this.#peek(0); c !== undefined; this.#skip(), c = this.#peek(0)) {
			if (c === cp("|")) {
				this.#pos += 1
				open.arms.push(Ir.seq(open.terms))
				open.terms = []
			} else if (c === cp(")")) {
				const group = open.of
				if (group.kind === "pattern" && this.#syntax("extended")) {
					this.#pos += 1
					open.terms.push(this.#term({ kind: "node", node: Ir.set(this.#literalSet(c)) }))
					continue
				}
				if (group.kind === "pattern") {
					throw this.#malformed(this.#pos, ")", "unmatched ')'")
				}
				this.#pos += 1
				const body = this.#closed(open)
				open = group.outer
				const closes = group.closes
				open.terms.push(
					closes === "node"
						? this.#term({ kind: "node", node: body })
						: closes === "assertion"
							? this.#term({ kind: "assertion" })
							: closes.kind === "group"
								? this.#term({ kind: "node", node: this.#groupClosed(closes.index, body) })
								: this.#lookTerm(Ir.look(closes.direction, closes.sense, body))
				)
			} else if (c === cp("^") || c === cp("$")) {
				open.terms.push(this.#anchor(c))
			} else {
				const atom = this.#atom(c, open)
				if (atom.kind === "group") {
					open = this.#open({ kind: "group", at: atom.at, closes: atom.closes, outer: open })
				} else {
					open.terms.push(this.#term(atom))
				}
			}
		}
		if (open.of.kind === "group") {
			throw this.#malformed(open.of.at, "(", "unterminated group")
		}
		const node = this.#closed(open)
		for (const ref of this.#references) {
			if (typeof ref.group === "number" && ref.group > this.#captures) {
				throw this.#malformed(
					ref.at,
					ref.construct,
					`invalid escape in Unicode mode: a reference to group ${ref.group}, and the pattern has ${this.#captures} capture group${this.#captures === 1 ? "" : "s"}`
				)
			}
			if (typeof ref.group === "string" && !this.#named.some((g) => g.name === ref.group)) {
				throw this.#malformed(
					ref.at,
					ref.construct,
					`invalid named reference: the pattern has no group named ${ref.group}`
				)
			}
		}
		if (this.#deferred.kind === "met") {
			throw this.#deferred.failure
		}
		return node
	}

	/**
	 * A literal pattern (AreReading `quote`, `***=` or `(?q)`): every code point past its prefix as itself, as PostgreSQL's
	 * L_Q context reads it, under REG_ICASE its two cases (Reading `literal`).
	 */
	#quoted(): Ir.RegexNode {
		const items: Array<Ir.RegexNode> = []
		for (let c = this.#peek(0); c !== undefined; c = this.#peek(0)) {
			const at = this.#pos
			this.#pos += 1
			items.push(Ir.set(this.#literalSet(this.#literal(c, at, this.#text(at, at + 1)))))
		}
		if (this.#deferred.kind === "met") {
			throw this.#deferred.failure
		}
		return Ir.seq(items)
	}

	/** A disjunction opened at the cursor, numbered in the order the scan opens them. */
	#open(of: Disjunction["of"]): Disjunction {
		this.#disjunctions += 1
		return { of, id: this.#disjunctions, arms: [], terms: [] }
	}

	/** The alternation of a disjunction's arms, the alternative being read the last of them. */
	#closed(d: Disjunction): Ir.RegexNode {
		return this.#ir.alt([...d.arms, Ir.seq(d.terms)])
	}

	/**
	 * `^` or `$` at the cursor: an assertion, which is not quantifiable in Unicode mode, nor in an ARE, which reads a
	 * quantifier after it as one with nothing to repeat (regcomp.c parseqatom). Under REG_NLANCH (AreReading `nlanch`)
	 * `^` also holds right after a newline and `$` right before one (parseqatom's BEHIND and AHEAD arcs of the newline's
	 * color): the start or end of the text, or a lookaround of a newline.
	 */
	#anchor(c: number): Ir.RegexNode {
		this.#pos += 1
		if (this.#quantifierAhead()) {
			throw this.#malformed(this.#pos, this.#text(this.#pos, this.#pos + 1), "nothing to repeat")
		}
		const anchor = c === cp("^") ? Ir.start : Ir.end
		return this.#reading()?.nlanch === true
			? this.#ir.alt([
					anchor,
					Ir.look(c === cp("^") ? "behind" : "ahead", "holds", Ir.set(single(0x0a)))
				])
			: anchor
	}

	/**
	 * A word constraint of an ARE (regcomp.c parseqatom `<`, `>`, WBDRY, NWBDRY), with the cursor past it: `\m` and
	 * `[[:<:]]`, a word starts (no word character, or the text's start, behind; a word character ahead); `\M` and
	 * `[[:>:]]`, a word ends; `\y`, either; `\Y`, neither, a word character on both sides or on neither. A word
	 * character is the ctype's `\w` (wordchrs, `[[:alnum:]_]`, whatever the case flag), and the text's start and end
	 * hold none, as nonword's `^` and `$` arcs read them: each a lookaround of that set. No quantifier follows one, as
	 * parseqatom returns before reading any.
	 */
	#wordConstraint(which: "m" | "M" | "y" | "Y"): Ir.RegexNode {
		if (this.#quantifierAhead()) {
			throw this.#malformed(this.#pos, this.#text(this.#pos, this.#pos + 1), "nothing to repeat")
		}
		const w = Ir.set(wordSet(enUs))
		const side = (behind: "holds" | "lacks", ahead: "holds" | "lacks"): Ir.RegexNode =>
			Ir.seq([Ir.look("behind", behind, w), Ir.look("ahead", ahead, w)])
		switch (which) {
			case "m":
				return side("lacks", "holds")
			case "M":
				return side("holds", "lacks")
			case "y":
				return this.#ir.alt([side("lacks", "holds"), side("holds", "lacks")])
			case "Y":
				return this.#ir.alt([side("holds", "holds"), side("lacks", "lacks")])
		}
	}

	/** The term an atom makes: a node with the quantifier that follows it, or an assertion, which none may follow. */
	#term(atom: Exclude<Atom, { readonly kind: "group" }>): Ir.RegexNode {
		switch (atom.kind) {
			case "constraint":
				return atom.node
			case "assertion":
				if (this.#quantifierAhead()) {
					throw this.#malformed(
						this.#pos,
						this.#text(this.#pos, this.#pos + 1),
						"nothing to repeat: an assertion is not quantifiable in Unicode mode"
					)
				}
				return Ir.empty
			case "node":
				return this.#quantified(atom.node)
		}
	}

	/** A call's lookaround, closed: an assertion, which no quantifier may follow, as ECMAScript and an ARE both read it. */
	#lookTerm(node: Ir.RegexNode): Ir.RegexNode {
		if (this.#quantifierAhead()) {
			throw this.#malformed(
				this.#pos,
				this.#text(this.#pos, this.#pos + 1),
				"nothing to repeat: a lookaround is not quantifiable"
			)
		}
		return node
	}

	/**
	 * Whether a quantifier starts at the next token: under a call's grammar a `{` only before a digit (past white space
	 * under REG_EXPANDED), as an ARE reads any other `{` as itself (regc_lex.c next).
	 */
	#quantifierAhead(): boolean {
		this.#skip()
		return (
			this.#is("*", 0) ||
			this.#is("+", 0) ||
			this.#is("?", 0) ||
			(this.#is("{", 0) && (this.#grammar.kind === "stored" || this.#boundAhead()))
		)
	}

	/** Whether the `{` at the cursor opens an ARE's bound: a digit follows it, past white space under REG_EXPANDED. */
	#boundAhead(): boolean {
		const at = this.#pos
		this.#pos += 1
		this.#skipSpace()
		const digit = this.#isAt(isAsciiDigit, 0)
		this.#pos = at
		return digit
	}

	/** The bounds the quantifier at the cursor states, consumed; undefined when no quantifier follows. */
	#quantifier(): { readonly min: number; readonly max: number | "unbounded" } | undefined {
		if (!this.#quantifierAhead()) {
			return undefined
		}
		if (this.#is("*", 0)) {
			this.#pos += 1
			return { min: 0, max: "unbounded" }
		}
		if (this.#is("+", 0)) {
			this.#pos += 1
			return { min: 1, max: "unbounded" }
		}
		if (this.#is("?", 0)) {
			this.#pos += 1
			return { min: 0, max: 1 }
		}
		return this.#grammar.kind === "call" ? this.#areBound() : this.#braces()
	}

	/**
	 * An ARE's bound `{m}`, `{m,}` or `{m,n}` with the cursor on its `{`, a digit after it (#boundAhead), consumed, as
	 * regcomp.c parseqatom and scannum read it: each count a run of digits at most RE_DUP_MAX (#withinAreCount), white
	 * space between its tokens skipped under REG_EXPANDED, the least count no more than the most; a bound unterminated
	 * at the end of the pattern is REG_EBRACE and any other character in it REG_BADBR.
	 */
	#areBound(): { readonly min: number; readonly max: number | "unbounded" } {
		const at = this.#pos
		this.#pos += 1
		const count = (): string | undefined => {
			const digits: Array<number> = []
			for (this.#skipSpace(); this.#isAt(isAsciiDigit, 0); this.#skipSpace()) {
				digits.push(this.#peek(0) ?? 0)
				this.#pos += 1
			}
			if (digits.length === 0) {
				return undefined
			}
			const numeral = codePointsText(digits).replace(/^0+(?=.)/u, "")
			this.#withinAreCount(at, numeral)
			return numeral
		}
		const close = (): void => {
			this.#skipSpace()
			if (this.#peek(0) === undefined) {
				throw this.#malformed(at, "{", "an ARE's bound is unterminated")
			}
			if (!this.#is("}", 0)) {
				throw this.#malformed(
					at,
					this.#text(at, this.#pos + 1),
					"an ARE's bound holds only digits and a comma"
				)
			}
			this.#pos += 1
		}
		const min = count() ?? defect("an ARE's bound opens before a digit")
		this.#skipSpace()
		if (!this.#is(",", 0)) {
			close()
			return { min: countOf(min), max: countOf(min) }
		}
		this.#pos += 1
		const upper = count()
		close()
		if (upper === undefined) {
			return { min: countOf(min), max: "unbounded" }
		}
		if (numeralBelow(upper, min)) {
			throw this.#malformed(at, this.#text(at, this.#pos), "numbers out of order in the quantifier")
		}
		return { min: countOf(min), max: countOf(upper) }
	}

	#quantified(atom: Ir.RegexNode): Ir.RegexNode {
		const at = this.#pos
		const bounds = this.#quantifier()
		if (bounds === undefined) {
			return atom
		}
		const { min, max } = bounds
		if (this.#is("?", 0) && !this.#syntax("extended")) {
			if (this.#grammar.kind === "stored") {
				this.#unsupported(
					at,
					this.#text(at, this.#pos + 1),
					"lazy quantifiers are not admitted; membership needs no match preference"
				)
			}
			this.#pos += 1
		}
		return this.#ir.repeat(atom, min, max)
	}

	/**
	 * `{m}`, `{m,}` or `{m,n}`, any whole numbers in order, as ECMAScript sets no bound on them: PostgreSQL's RE_DUP_MAX
	 * binds only the ARE printed for the pattern, which spells a count past it as pieces of counts within it (print.ts
	 * quantified), and the host's automaton counts a repetition rather than copying its body (nfa.ts), so a count costs
	 * it no state; the order is judged on the numerals as written (numeralBelow), each read by countOf. Anything else
	 * after `{` is a SyntaxError in Unicode mode.
	 */
	#braces(): { readonly min: number; readonly max: number | "unbounded" } {
		const at = this.#pos
		this.#pos += 1
		const min = this.#numeral()
		if (min === undefined) {
			throw this.#malformed(at, "{", "incomplete quantifier")
		}
		const comma = this.#is(",", 0)
		if (comma) {
			this.#pos += 1
		}
		const upper = comma ? this.#numeral() : min
		if (!this.#is("}", 0)) {
			throw this.#malformed(at, "{", "incomplete quantifier")
		}
		this.#pos += 1
		this.#withinAreCount(at, min)
		if (upper === undefined) {
			return { min: countOf(min), max: "unbounded" }
		}
		if (numeralBelow(upper, min)) {
			throw this.#malformed(at, this.#text(at, this.#pos), "numbers out of order in the quantifier")
		}
		this.#withinAreCount(at, upper)
		return { min: countOf(min), max: countOf(upper) }
	}

	/**
	 * A call's repetition count within an ARE's: PostgreSQL refuses a bound above RE_DUP_MAX (regcomp.c scannum, "invalid
	 * repetition count(s)"), so a call's pattern does, as upstream's did; a stored pattern's count is its own grammar's
	 * and prints as pieces within the bound (print.ts areMaxRepeat).
	 */
	#withinAreCount(at: number, count: string): void {
		if (this.#grammar.kind === "call" && numeralBelow(String(areMaxRepeat), count)) {
			throw this.#malformed(
				at,
				this.#text(at, this.#pos),
				`an ARE's repetition count is at most ${areMaxRepeat} (RE_DUP_MAX), and this one is ${count}`
			)
		}
	}

	/** Decimal digits as written, without their leading zeros (a zero is "0"), or none where no digit comes next. */
	#numeral(): string | undefined {
		const from = this.#pos
		let first = from
		for (let c = this.#peek(0); c !== undefined && isAsciiDigit(c); c = this.#peek(0)) {
			if (c === cp("0") && first === this.#pos) {
				first += 1
			}
			this.#pos += 1
		}
		if (this.#pos === from) {
			return undefined
		}
		return first === this.#pos ? "0" : this.#text(first, this.#pos)
	}

	/** The decimal digits from the current position, whose code point is `first`, a digit. */
	#decimalFrom(first: number): { readonly value: number } {
		let value = 0
		for (let c: number | undefined = first; c !== undefined && isAsciiDigit(c); c = this.#peek(0)) {
			value = Math.min(value * 10 + (c - 0x30), Number.MAX_SAFE_INTEGER)
			this.#pos += 1
		}
		return { value }
	}

	/** The atom at the current position, whose code point `c` is, in the disjunction `open`. */
	#atom(c: number, open: Disjunction): Atom {
		const at = this.#pos
		switch (c) {
			case cp("."):
				this.#pos += 1
				return { kind: "node", node: Ir.set(this.#dot) }
			case cp("("):
				return this.#group(open)
			case cp("["): {
				const constraint = this.#bracketConstraint()
				return constraint === undefined
					? { kind: "node", node: this.#class() }
					: { kind: "constraint", node: this.#wordConstraint(constraint) }
			}
			case cp("\\"):
				return this.#escape(open)
			case cp("*"):
			case cp("+"):
			case cp("?"):
				throw this.#malformed(at, this.#text(at, at + 1), "nothing to repeat")
			case cp("{"):
			case cp("}"):
			case cp("]"):
				if (this.#grammar.kind === "call") {
					if (c === cp("{") && this.#boundAhead()) {
						throw this.#malformed(at, "{", "nothing to repeat")
					}
					this.#pos += 1
					return { kind: "node", node: Ir.set(this.#literalSet(c)) }
				}
				throw this.#malformed(
					at,
					this.#text(at, at + 1),
					"lone quantifier or class bracket in Unicode mode"
				)
			default:
				this.#pos += 1
				return {
					kind: "node",
					node: Ir.set(this.#literalSet(this.#literal(c, at, this.#text(at, at + 1))))
				}
		}
	}

	/** A literal code point: never NUL and never a lone surrogate, which is no Unicode scalar. */
	#literal(c: number, at: number, construct: string): number {
		if (c === 0) {
			this.#unsupported(at, construct, "NUL is not admitted text, so a pattern may not spell it")
		} else if (isSurrogate(c)) {
			this.#unsupported(
				at,
				construct.length === 1
					? `\\u${c.toString(16).toUpperCase().padStart(hex4Digits, "0")}`
					: construct,
				"a lone surrogate is not admitted text"
			)
		}
		return c
	}

	/**
	 * A group's opening at the cursor, in the disjunction `open`, consumed through its `(`, `(?:`, lookaround, name or
	 * modifiers: the scan reads its body next, as a disjunction of its own.
	 */
	#group(open: Disjunction): Extract<Atom, { readonly kind: "group" }> {
		const at = this.#pos
		this.#pos += 1
		if (this.#syntax("extended") && this.#is("?", 0)) {
			throw this.#malformed(this.#pos, "?", "nothing to repeat: an ERE reads no (? construct")
		}
		if (!this.#is("?", 0)) {
			this.#captures += 1
			if (this.#grammar.kind === "call" && !withinLook(open)) {
				this.#areGroups += 1
				return { kind: "group", at, closes: { kind: "group", index: this.#areGroups } }
			}
			return { kind: "group", at, closes: "node" }
		}
		if (this.#is(":", 1)) {
			this.#pos += 2
			return { kind: "group", at, closes: "node" }
		}
		if (this.#is("=", 1) || this.#is("!", 1)) {
			const sense = this.#is("=", 1) ? "holds" : "lacks"
			if (this.#grammar.kind === "stored") {
				this.#unsupported(at, this.#text(at, at + 3), "lookahead assertions are not admitted")
			}
			this.#pos += 2
			return {
				kind: "group",
				at,
				closes:
					this.#grammar.kind === "call" ? { kind: "look", direction: "ahead", sense } : "assertion"
			}
		}
		if (this.#is("<", 1) && (this.#is("=", 2) || this.#is("!", 2))) {
			const sense = this.#is("=", 2) ? "holds" : "lacks"
			if (this.#grammar.kind === "stored") {
				this.#unsupported(at, this.#text(at, at + 4), "lookbehind assertions are not admitted")
			}
			this.#pos += 3
			return {
				kind: "group",
				at,
				closes:
					this.#grammar.kind === "call" ? { kind: "look", direction: "behind", sense } : "assertion"
			}
		}
		if (this.#is("<", 1)) {
			this.#unsupported(
				at,
				"(?<",
				"named capture groups are not admitted; use (?:...), captures are not outputs"
			)
			this.#pos += 1
			const name = this.#groupName(at)
			const path = armPath(open)
			if (this.#named.some((g) => g.name === name && mightBothParticipate(g.path, path))) {
				throw this.#malformed(at, this.#text(at, this.#pos), `duplicate capture group name ${name}`)
			}
			this.#named.push({ name, path })
			this.#captures += 1
			return { kind: "group", at, closes: "node" }
		}
		this.#modifiers(at)
		return { kind: "group", at, closes: "node" }
	}

	/**
	 * `(?ims-ims:`, a modifiers group (valid ECMAScript since ES2025, not admitted), with the cursor on its `?`. Each of
	 * i, m and s appears at most once across both sides, and a `-` needs a flag on one of them; anything else after
	 * `(?` is an invalid group.
	 */
	#modifiers(at: number): void {
		const seen = new Set<number>()
		let dash = false
		let i = 1
		for (;;) {
			const c = this.#peek(i)
			if (c === cp(":")) {
				break
			}
			if (c === cp("-") && !dash) {
				dash = true
			} else if (c === cp("i") || c === cp("m") || c === cp("s")) {
				if (seen.has(c)) {
					throw this.#malformed(
						at,
						this.#text(at, this.#pos + i + 1),
						"a repeated flag in a modifiers group"
					)
				}
				seen.add(c)
			} else {
				throw this.#malformed(at, "(?", "invalid group")
			}
			i += 1
		}
		if (seen.size === 0) {
			throw this.#malformed(at, this.#text(at, this.#pos + i + 1), "an empty modifiers group")
		}
		this.#unsupported(
			at,
			this.#text(at, this.#pos + i + 1),
			"inline modifiers are not admitted; they are refused with the flags, which are only u and su"
		)
		this.#pos += i + 1
	}

	/** A capture group name `<name>`, with the cursor on its `<`; consumes it through the `>`. */
	#groupName(at: number): string {
		this.#pos += 1
		const name: Array<number> = []
		const invalid = (): Failure =>
			this.#malformed(at, this.#text(at, this.#pos + 1), "invalid capture group name")
		for (;;) {
			const c = this.#peek(0)
			if (c === undefined) {
				throw invalid()
			}
			if (c === cp(">")) {
				break
			}
			const escaped = c === cp("\\")
			const value = escaped ? this.#nameEscape(invalid) : c
			if (!(name.length === 0 ? isNameStart(value) : isNamePart(value))) {
				throw invalid()
			}
			if (!escaped) {
				this.#pos += 1
			}
			name.push(value)
		}
		if (name.length === 0) {
			throw invalid()
		}
		this.#pos += 1
		return codePointsText(name)
	}

	/** A `\uHHHH`, `\uHHHH\uHHHH` or `\u{H...}` escape in a group name, with the cursor on its backslash. */
	#nameEscape(invalid: () => Failure): number {
		if (!this.#is("u", 1)) {
			throw invalid()
		}
		if (this.#is("{", 2)) {
			let i = 3
			let value = 0
			for (let h = this.#hexAt(i); h !== undefined; h = this.#hexAt(i)) {
				value = Math.min(value * 16 + h, 0x110000)
				i += 1
			}
			if (i === 3 || !this.#is("}", i) || value > 0x10ffff) {
				throw invalid()
			}
			this.#pos += i + 1
			return value
		}
		const lead = this.#hex4(2)
		if (lead === undefined) {
			throw invalid()
		}
		if (isLeadSurrogate(lead) && this.#is("\\", 6) && this.#is("u", 7)) {
			const trail = this.#hex4(8)
			if (trail !== undefined && isTrailSurrogate(trail)) {
				this.#pos += 12
				return 0x10000 + ((lead - 0xd800) << 10) + (trail - 0xdc00)
			}
		}
		this.#pos += 6
		return lead
	}

	/**
	 * `\p{...}` or `\P{...}`, with the cursor on its backslash: a property name, a property value, or name=value, each
	 * of the shape ECMAScript reads. Whether the name is one Unicode defines needs a table this scanner does not carry
	 * (see the header); a well-shaped escape is refused as unsupported.
	 */
	#propertyEscape(at: number, name: string): void {
		const invalid = (): Failure => this.#malformed(at, `\\${name}`, "invalid property name")
		if (!this.#is("{", 2)) {
			throw invalid()
		}
		let i = 3
		let equals: number | undefined
		for (;;) {
			const c = this.#peek(i)
			if (c === undefined) {
				throw invalid()
			}
			if (c === cp("}")) {
				break
			}
			if (c === cp("=") && equals === undefined) {
				equals = i
			} else if (!isPropertyValueChar(c)) {
				throw invalid()
			}
			i += 1
		}
		if (equals === undefined) {
			if (i === 3) {
				throw invalid()
			}
		} else {
			if (equals === 3 || equals === i - 1) {
				throw invalid()
			}
			for (let j = 3; j < equals; j++) {
				if (!this.#isAt(isPropertyNameChar, j)) {
					throw invalid()
				}
			}
		}
		this.#unsupported(at, `\\${name}`, "Unicode property escapes are not admitted")
		this.#pos += i + 1
	}

	/** An escape at the cursor outside a class: a set, a character, an assertion (\b, \B) or a reference. */
	#escape(open: Disjunction): Atom {
		const at = this.#pos
		const next = this.#peek(1)
		if (next === undefined) {
			throw this.#malformed(at, "\\", "\\ at end of pattern")
		}
		const name = String.fromCodePoint(next)
		if (this.#syntax("extended")) {
			this.#pos += 2
			return {
				kind: "node",
				node: Ir.set(this.#literalSet(this.#literal(next, at, this.#text(at, this.#pos))))
			}
		}
		if (
			this.#grammar.kind === "call" &&
			(name === "m" || name === "M" || name === "y" || name === "Y")
		) {
			this.#pos += 2
			return { kind: "constraint", node: this.#wordConstraint(name) }
		}
		if (this.#grammar.kind === "call" && (name === "A" || name === "Z")) {
			this.#pos += 2
			if (this.#quantifierAhead()) {
				throw this.#malformed(this.#pos, this.#text(this.#pos, this.#pos + 1), "nothing to repeat")
			}
			return { kind: "node", node: name === "A" ? Ir.start : Ir.end }
		}
		switch (name) {
			case "d":
			case "D":
			case "w":
			case "W": {
				this.#pos += 2
				return { kind: "node", node: Ir.set(this.#shorthand(name)) }
			}
			case "b":
			case "B":
				if (this.#grammar.kind === "call") {
					this.#pos += 2
					return { kind: "node", node: Ir.set(single(name === "b" ? 0x08 : 0x5c)) }
				}
				this.#unsupported(at, `\\${name}`, "word-boundary assertions are not admitted")
				this.#pos += 2
				return { kind: "assertion" }
			case "k": {
				this.#pos += 2
				if (!this.#is("<", 0)) {
					throw this.#malformed(at, "\\k", "invalid named reference in Unicode mode")
				}
				const group = this.#groupName(at)
				this.#references.push({ at, construct: this.#text(at, this.#pos), group })
				this.#unsupported(at, "\\k", "named backreferences are not admitted")
				return { kind: "node", node: Ir.empty }
			}
			case "s":
			case "S":
				if (this.#grammar.kind === "call") {
					this.#pos += 2
					return { kind: "node", node: Ir.set(this.#spaceShorthand(name)) }
				}
				this.#refusedClassEscape(at, name)
				return { kind: "node", node: Ir.set(refusedSet) }
			case "p":
			case "P":
				this.#refusedClassEscape(at, name)
				return { kind: "node", node: Ir.set(refusedSet) }
			default: {
				if (next >= cp("1") && next <= cp("9") && this.#grammar.kind === "call") {
					const read = this.#digitEscape(at)
					if (read.kind === "char") {
						return { kind: "node", node: Ir.set(this.#literalSet(read.cp)) }
					}
					return { kind: "node", node: this.#backref(at, read.index, open) }
				}
				if (next >= cp("1") && next <= cp("9")) {
					this.#pos += 1
					const group = this.#decimalFrom(next).value
					this.#references.push({ at, construct: this.#text(at, this.#pos), group })
					this.#unsupported(at, this.#text(at, this.#pos), "backreferences are not admitted")
					return { kind: "node", node: Ir.empty }
				}
				return {
					kind: "node",
					node: Ir.set(this.#literalSet(this.#characterEscape(at, next, false)))
				}
			}
		}
	}

	/**
	 * A capturing group of an ARE closed over `body`: its capture (ir.ts capture) where a backreference reads it
	 * (Grammar `call`'s `captures`), else the body as any group, PostgreSQL's numbering of the groups after it unchanged
	 * by either, since the printer numbers the captures it prints (ir.ts capturesIn). Recorded as closed, live or not.
	 */
	#groupClosed(index: number, body: Ir.RegexNode): Ir.RegexNode {
		this.#closedGroups.set(index, body.kind === "never" ? "dead" : "live")
		return this.#grammar.kind === "call" && this.#grammar.captures.has(index)
			? Ir.capture(index, body)
			: body
	}

	/**
	 * A backreference of group `index` at `at`, in the disjunction `open`, as PostgreSQL's parseqatom admits one: outside
	 * every lookaround and of a group already closed (REG_ESUBREG); of a group no text takes part in, the empty language.
	 * Under REG_ICASE PostgreSQL compares a backreference by the case map of the server's ctype (regexec.c cbrdissect),
	 * never upstream's en_US.UTF-8, so a source read under it holding one is refused.
	 */
	#backref(at: number, index: number, open: Disjunction): Ir.RegexNode {
		const construct = this.#text(at, this.#pos)
		if (withinLook(open)) {
			throw this.#malformed(at, construct, "a lookaround constraint holds no backreference")
		}
		const closed = this.#closedGroups.get(index)
		if (closed === undefined) {
			throw this.#malformed(
				at,
				construct,
				`a backreference to group ${index}, which no group closed before it is`
			)
		}
		if (this.#reading()?.icase === true) {
			this.#unsupported(
				at,
				construct,
				"a backreference read blind to case compares by the case map of grizzle's server, not upstream's en_US.UTF-8, so a call's pattern read under i holds none"
			)
		}
		this.#referenced.add(index)
		return closed === "dead" ? Ir.never : Ir.backref(index)
	}

	/** The groups a backreference read, once the pattern is parsed. */
	referenced(): ReadonlySet<number> {
		return this.#referenced
	}

	/**
	 * An ARE's backslash before a digit 1 to 9, with the cursor on the backslash, consumed as regc_lex.c lexescape reads
	 * it: a backreference where one digit follows, or where the digits that follow name a group already opened (at most
	 * #areGroups); else an octal escape of up to three octal digits from the first, the last dropped where they pass
	 * 0xFF, the digits after it the pattern's own.
	 */
	#digitEscape(
		at: number
	):
		| { readonly kind: "backref"; readonly index: number }
		| { readonly kind: "char"; readonly cp: number } {
		let digits = 0
		let value = 0
		for (
			let c = this.#peek(1 + digits);
			c !== undefined && isAsciiDigit(c);
			c = this.#peek(1 + digits)
		) {
			value = Math.min(value * 10 + (c - 0x30), Number.MAX_SAFE_INTEGER)
			digits += 1
		}
		if (digits === 1 || value <= this.#areGroups) {
			this.#pos += 1 + digits
			return { kind: "backref", index: value }
		}
		let octal = 0
		let read = 0
		for (
			let d = this.#digitAt(1 + read, 8);
			d !== undefined && read < 3;
			d = this.#digitAt(1 + read, 8)
		) {
			octal = octal * 8 + d
			read += 1
		}
		if (read === 0) {
			throw this.#malformed(
				at,
				this.#text(at, at + 2),
				"an ARE's octal escape starts with an octal digit"
			)
		}
		if (octal > 0xff) {
			octal >>= 3
			read -= 1
		}
		this.#pos += 1 + read
		return { kind: "char", cp: this.#literal(octal, at, this.#text(at, this.#pos)) }
	}

	/**
	 * \s, \S, \p{...} or \P{...}, with the cursor on its backslash: valid ECMAScript outside the fragment, recorded and
	 * consumed so the scan goes on.
	 */
	#refusedClassEscape(at: number, name: "s" | "S" | "p" | "P"): void {
		if (name === "p" || name === "P") {
			this.#propertyEscape(at, name)
			return
		}
		this.#unsupported(
			at,
			`\\${name}`,
			"the \\s and \\S shorthands are not admitted; spell an explicit class"
		)
		this.#pos += 2
	}

	/** A call's \\s or \\S: en_US's `space` class (ctype.ts), or its complement. */
	#spaceShorthand(name: "s" | "S"): CharSet {
		return name === "s" ? enUs.classes.space : complement(enUs.classes.space)
	}

	/**
	 * A shorthand's set: a stored pattern's \\d and \\w read as the flags read an atom (#cased), \\D and \\W their
	 * complements; a call's, its ctype's `digit` and `[[:alnum:]_]` classes and their complements, as an ARE reads them
	 * (no case expansion, regc_locale.c cclass).
	 */
	#shorthand(name: "d" | "D" | "w" | "W"): CharSet {
		if (this.#grammar.kind === "call") {
			const set = name === "d" || name === "D" ? enUs.classes.digit : wordSet(enUs)
			return name === "d" || name === "w" ? set : complement(set)
		}
		switch (name) {
			case "d":
				return this.#cased(digit)
			case "D":
				return complement(this.#cased(digit))
			case "w":
				return this.#cased(word)
			case "W":
				return complement(this.#cased(word))
		}
	}

	/**
	 * A CharacterEscape (ECMA-262 22.2.1, Unicode mode) at `at`, the backslash; consumes it and returns its code
	 * point. In a class, \b is backspace; a backslash before ASCII punctuation is that character (isIdentityEscape).
	 */
	#characterEscape(at: number, next: number, inClass: boolean): number {
		const name = String.fromCodePoint(next)
		const escapeText = (): string => this.#text(at, this.#pos)
		if (this.#grammar.kind === "call" && isAreEscape(name)) {
			return this.#areCharacterEscape(at, name)
		}
		switch (name) {
			case "t":
				this.#pos += 2
				return 0x09
			case "n":
				this.#pos += 2
				return 0x0a
			case "v":
				this.#pos += 2
				return 0x0b
			case "f":
				this.#pos += 2
				return 0x0c
			case "r":
				this.#pos += 2
				return 0x0d
			case "c": {
				const letter = this.#peek(2)
				if (letter === undefined || !isAsciiLetter(letter)) {
					throw this.#malformed(at, "\\c", "invalid control escape in Unicode mode")
				}
				this.#pos += 3
				return letter % 32
			}
			case "0": {
				const third = this.#peek(2)
				if (third !== undefined && isAsciiDigit(third)) {
					throw this.#malformed(
						at,
						this.#text(at, at + 3),
						"invalid decimal escape in Unicode mode"
					)
				}
				this.#pos += 2
				return this.#literal(0, at, "\\0")
			}
			case "x": {
				const h1 = this.#hexAt(2)
				const h2 = this.#hexAt(3)
				if (h1 === undefined || h2 === undefined) {
					throw this.#malformed(at, "\\x", "invalid hexadecimal escape in Unicode mode")
				}
				this.#pos += 4
				return this.#literal(h1 * 16 + h2, at, escapeText())
			}
			case "u":
				return this.#unicodeEscape(at)
			default: {
				if (inClass && name === "b") {
					this.#pos += 2
					return 0x08
				}
				if (
					isIdentityEscape(next) ||
					(this.#grammar.kind === "call" && !isAsciiLetter(next) && !isAsciiDigit(next))
				) {
					this.#pos += 2
					return this.#literal(next, at, escapeText())
				}
				if (inClass && isAsciiDigit(next)) {
					throw this.#malformed(at, `\\${name}`, "invalid class escape in Unicode mode")
				}
				throw this.#malformed(at, `\\${name}`, "invalid escape in Unicode mode")
			}
		}
	}

	/**
	 * A character escape a call's grammar reads as an ARE does where ECMAScript reads it otherwise or not at all
	 * (regc_lex.c lexescape): `\\x` and as many hexadecimal digits as follow, `\\u` and exactly four, `\\U` and exactly
	 * eight, `\\a` (alert), `\\e` (escape), `\\c` and any character (its low five bits), `\\0` and up to two more octal
	 * digits; none of these otherwise, the escapes both read alike.
	 */
	#areCharacterEscape(at: number, name: AreEscape): number {
		const digits = (
			offset: number,
			radix: number,
			most: number
		): { value: number; count: number } => {
			let value = 0
			let count = 0
			for (
				let d = this.#digitAt(offset, radix);
				d !== undefined && count < most;
				d = this.#digitAt(offset + count, radix)
			) {
				value = Math.min(value * radix + d, 0x110000)
				count += 1
			}
			return { value, count }
		}
		const exactly = (n: number): number => {
			const read = digits(2, 16, n)
			if (read.count !== n || read.value > 0x10ffff) {
				throw this.#malformed(
					at,
					`\\${name}`,
					`an ARE's \\${name} takes exactly ${n} hexadecimal digits`
				)
			}
			this.#pos += 2 + n
			return this.#literal(read.value, at, this.#text(at, this.#pos))
		}
		switch (name) {
			case "x": {
				const read = digits(2, 16, areMaxHexDigits)
				if (read.count === 0 || read.value > 0x10ffff) {
					throw this.#malformed(
						at,
						"\\x",
						"an ARE's \\x takes hexadecimal digits naming a code point"
					)
				}
				this.#pos += 2 + read.count
				return this.#literal(read.value, at, this.#text(at, this.#pos))
			}
			case "u":
				return exactly(4)
			case "U":
				return exactly(8)
			case "a":
				this.#pos += 2
				return 0x07
			case "e":
				this.#pos += 2
				return 0x1b
			case "c": {
				const c = this.#peek(2)
				if (c === undefined) {
					throw this.#malformed(at, "\\c", "\\c at end of pattern")
				}
				this.#pos += 3
				return this.#literal(c & 0x1f, at, this.#text(at, this.#pos))
			}
			case "0": {
				const read = digits(1, 8, 3)
				this.#pos += 1 + read.count
				return this.#literal(read.value, at, this.#text(at, this.#pos))
			}
		}
	}

	/** The digit of `radix` at the cursor plus `offset`, or none. */
	#digitAt(offset: number, radix: number): number | undefined {
		const c = this.#peek(offset)
		if (c === undefined) {
			return undefined
		}
		const d = Number.parseInt(String.fromCodePoint(c), radix)
		return Number.isNaN(d) ? undefined : d
	}

	#hex4(offset: number): number | undefined {
		let value = 0
		for (let i = 0; i < hex4Digits; i++) {
			const h = this.#hexAt(offset + i)
			if (h === undefined) {
				return undefined
			}
			value = value * 16 + h
		}
		return value
	}

	/** \uHHHH, a \uHHHH\uHHHH surrogate pair, or \u{H...}. */
	#unicodeEscape(at: number): number {
		if (this.#is("{", 2)) {
			let i = 3
			let value = 0
			let digits = 0
			for (let h = this.#hexAt(i); h !== undefined; h = this.#hexAt(i)) {
				value = Math.min(value * 16 + h, 0x110000)
				digits += 1
				i += 1
			}
			if (digits === 0 || !this.#is("}", i) || value > 0x10ffff) {
				throw this.#malformed(at, "\\u{", "invalid Unicode escape")
			}
			this.#pos += i + 1
			return this.#literal(value, at, this.#text(at, this.#pos))
		}
		const lead = this.#hex4(2)
		if (lead === undefined) {
			throw this.#malformed(at, "\\u", "invalid Unicode escape")
		}
		if (isLeadSurrogate(lead) && this.#is("\\", 6) && this.#is("u", 7)) {
			const trail = this.#hex4(8)
			if (trail !== undefined && isTrailSurrogate(trail)) {
				this.#pos += 12
				return 0x10000 + ((lead - 0xd800) << 10) + (trail - 0xdc00)
			}
		}
		this.#pos += 6
		return this.#literal(lead, at, this.#text(at, this.#pos))
	}

	/**
	 * `[[:<:]]` or `[[:>:]]` at the cursor in a call's pattern, consumed: the word constraints an ARE and an ERE read
	 * them as, `\\m` and `\\M` (regc_lex.c next), exactly these six characters after the `[`; none otherwise.
	 */
	#bracketConstraint(): "m" | "M" | undefined {
		if (
			this.#grammar.kind !== "call" ||
			!this.#is("[", 1) ||
			!this.#is(":", 2) ||
			!(this.#is("<", 3) || this.#is(">", 3)) ||
			!this.#is(":", 4) ||
			!this.#is("]", 5) ||
			!this.#is("]", 6)
		) {
			return undefined
		}
		const which = this.#is("<", 3) ? "m" : "M"
		this.#pos += 7
		return which
	}

	#class(): Ir.RegexNode {
		const at = this.#pos
		this.#pos += 1
		const negated = this.#is("^", 0)
		if (negated) {
			this.#pos += 1
		}
		const parts: Array<CharSet> = []
		const ranges: Array<Interval> = []
		for (let c = this.#peek(0); c !== cp("]"); c = this.#peek(0)) {
			if (c === undefined) {
				throw this.#malformed(at, "[", "unterminated character class")
			}
			const from = this.#pos
			const first = this.#classAtom(c)
			const after = this.#peek(1)
			if (this.#is("-", 0) && after !== undefined && after !== cp("]")) {
				this.#pos += 1
				const second = this.#classAtom(after)
				if (first.kind === "set" || second.kind === "set") {
					throw this.#malformed(
						from,
						this.#text(from, this.#pos),
						"a class escape cannot bound a range in Unicode mode"
					)
				}
				if (first.cp > second.cp) {
					throw this.#malformed(from, this.#text(from, this.#pos), "range out of order in class")
				}
				ranges.push([first.cp, second.cp])
			} else if (first.kind === "set") {
				parts.push(first.set)
			} else {
				ranges.push([first.cp, first.cp])
			}
		}
		this.#pos += 1
		const members =
			this.#grammar.kind === "stored"
				? this.#cased(union([charSet(ranges), ...parts]))
				: union([this.#bracketSet(charSet(ranges)), ...parts])
		return Ir.set(negated ? complement(union([members, this.#negatedStops])) : members)
	}

	/**
	 * A POSIX class `[:name:]` in a call's bracket expression, with the cursor on its `[`: its ctype's set under the
	 * flags (ctype.ts classSet), consumed through `:]`; a name no ARE defines is malformed, as PostgreSQL refuses it.
	 */
	#posixClass(at: number, icase: boolean): CharSet {
		let i = 2
		const name: Array<number> = []
		for (let c = this.#peek(i); c !== cp(":") || !this.#is("]", i + 1); c = this.#peek(i)) {
			if (c === undefined) {
				throw this.#malformed(at, "[:", "unterminated character class name")
			}
			name.push(c)
			i += 1
		}
		const text = codePointsText(name)
		if (!isPosixClass(text)) {
			throw this.#malformed(
				at,
				this.#text(at, this.#pos + i + 2),
				`invalid character class ${text}`
			)
		}
		this.#pos += i + 2
		return classSet(enUs, text, icase)
	}

	/**
	 * A collating element `[.name.]` or an equivalence class's `[=name=]` in a call's bracket expression, with the cursor
	 * on its `[`, consumed through its closing `.]` or `=]`: the code point it names, as regc_locale.c element reads it, a
	 * name of one character that character and a longer one PostgreSQL's table's (collating.ts collatingNames); an empty
	 * or unknown name, or one left open, is malformed, as PostgreSQL refuses it (REG_ECOLLATE, REG_EBRACK). An
	 * equivalence class holds that code point alone, its two cases under REG_ICASE (regc_locale.c eclass).
	 */
	#collatingElement(at: number, mark: "." | "="): number {
		let i = 2
		for (; !(this.#is(mark, i) && this.#is("]", i + 1)); i += 1) {
			if (this.#peek(i) === undefined) {
				throw this.#malformed(at, `[${mark}`, "unterminated collating element")
			}
		}
		const name = this.#cps.slice(this.#pos + 2, this.#pos + i)
		const [only] = name
		const element =
			name.length === 1 && only !== undefined ? only : collatingNames.get(codePointsText(name))
		if (element === undefined) {
			throw this.#malformed(
				at,
				this.#text(at, this.#pos + i + 2),
				`invalid collating element ${codePointsText(name)}`
			)
		}
		this.#pos += i + 2
		return this.#literal(element, at, this.#text(at, this.#pos))
	}

	/** The class atom at the current position, whose code point `c` is. */
	#classAtom(c: number): ClassAtom {
		const at = this.#pos
		const reading = this.#reading()
		if (c === cp("[") && reading !== undefined) {
			if (this.#is(":", 1)) {
				return { kind: "set", set: this.#posixClass(at, reading.icase) }
			}
			if (this.#is(".", 1)) {
				return { kind: "char", cp: this.#collatingElement(at, ".") }
			}
			if (this.#is("=", 1)) {
				const element = this.#collatingElement(at, "=")
				return {
					kind: "set",
					set: reading.icase ? allcases(enUs, element) : single(element)
				}
			}
		}
		if (c === cp("\\") && reading?.syntax === "extended") {
			this.#pos += 1
			return { kind: "char", cp: c }
		}
		if (c !== cp("\\")) {
			this.#pos += 1
			return { kind: "char", cp: this.#literal(c, at, this.#text(at, at + 1)) }
		}
		const next = this.#peek(1)
		if (next === undefined) {
			throw this.#malformed(at, "\\", "\\ at end of pattern")
		}
		const name = String.fromCodePoint(next)
		if (name === "d" || name === "D" || name === "w" || name === "W") {
			this.#pos += 2
			return { kind: "set", set: this.#shorthand(name) }
		}
		if ((name === "s" || name === "S") && this.#grammar.kind === "call") {
			this.#pos += 2
			return { kind: "set", set: this.#spaceShorthand(name) }
		}
		if (name === "s" || name === "S" || name === "p" || name === "P") {
			this.#refusedClassEscape(at, name)
			return { kind: "set", set: refusedSet }
		}
		if (name === "B" && reading !== undefined) {
			this.#pos += 2
			return { kind: "char", cp: 0x5c }
		}
		if (reading !== undefined && next >= cp("1") && next <= cp("9")) {
			const read = this.#digitEscape(at)
			if (read.kind === "backref") {
				throw this.#malformed(
					at,
					this.#text(at, this.#pos),
					"a backreference in a bracket expression"
				)
			}
			return { kind: "char", cp: read.cp }
		}
		if (name === "k" || name === "B") {
			throw this.#malformed(at, `\\${name}`, "invalid class escape in Unicode mode")
		}
		return { kind: "char", cp: this.#characterEscape(at, next, true) }
	}
}

/**
 * The admitted source grammar, parsed into the checked regex IR.
 *
 * The grammar is ECMAScript's `u`-mode pattern syntax (ECMA-262 22.2.1 with [+UnicodeMode], no Annex B leniency),
 * with ARE's identity escapes of ASCII punctuation, restricted to the regular fragment this table admits:
 *
 * | Construct                                   | Here                                                            |
 * | ------------------------------------------- | --------------------------------------------------------------- |
 * | literal scalars, supported literal escapes  | \t \n \v \f \r, \cX, \xHH, \uHHHH, \u{H..}, a \u surrogate pair, |
 * |                                             | `\` before ASCII punctuation, as ARE reads it; `\b` in a class  |
 * | concatenation, alternation, groups          | `|`, `(...)`, `(?:...)`; captures are not outputs               |
 * | classes                                     | `[...]`, `[^...]`, ranges over code points                      |
 * | \d \D \w \W                                 | ECMAScript's ASCII sets and their complements                   |
 * | dot                                         | u: every admitted scalar but LF, CR, U+2028, U+2029; su: all    |
 * | i (match patterns, MatchFlags)              | each atom's set closed under simple case folding, before `^`    |
 * | ^ $                                         | absolute start and end of the value (no `m` flag)               |
 * | ? * + {m} {m,} {m,n}                        | greedy only, any whole-number bounds in order                   |
 *
 * Everything else fails with its location and reason: a pattern ECMAScript itself refuses is MalformedDescription; a
 * valid ECMAScript construct outside the admitted fragment (backreferences, lookarounds, \b and \B assertions, named
 * groups, modifiers, \s \S, \p \P, lazy quantifiers, NUL, lone surrogates) is UnsupportedOperation.
 * Only the documented spellings are admitted: the table is not permission to forward unknown syntax. The grammar sets
 * no bound on a pattern's length or nesting, and neither does PostgreSQL's (its regex documentation: "No particular
 * limit is imposed on the length of REs in this implementation"); what PostgreSQL bounds is the automaton the pattern
 * compiles to, which text/refinement.ts measures once the pattern is parsed.
 *
 * Precedence follows ECMAScript: a pattern that is a syntax error anywhere is MalformedDescription, even when a
 * construct outside the fragment comes first, so an unsupported construct is recorded and the scan goes on to the end
 * of the pattern. References are checked against the whole pattern, as ECMA-262's early errors are: a `\N` past the
 * number of capture groups or a `\k<name>` naming no group is a syntax error, while a reference to an existing group
 * is a well-formed backreference outside the fragment. Of several non-syntax refusals the first in source order is
 * reported.
 *
 * Two ECMAScript checks need Unicode tables this scanner does not carry: the property names of \p{...} and the
 * ID_Start and ID_Continue sets of a non-ASCII capture group name. Their shape is checked; a well-shaped but unknown
 * property name, or a non-ASCII name character, is read as valid and refused as UnsupportedOperation with the rest of
 * those constructs.
 *
 * The parser is a plain scanner over code points, one loop whose open groups are a chain of Disjunction frames on the
 * heap, so a group nested to any depth costs no call stack. It constructs no RegExp and never evaluates the pattern.
 *
 * Parses an admitted source pattern into normalized IR, or reports why it is refused: a syntax error anywhere in the
 * pattern, else its first construct outside the fragment. The parser throws its Failure at the first
 * refusal; anything else it throws is a defect and propagates.
 */
export const parsePattern = (
	source: string,
	flags: MatchFlags
): Result.Result<Ir.RegexNode, RegexDiagnostic> => parsedUnder(source, { kind: "stored", flags })

/**
 * Which grammar a pattern is read under: a stored pattern's (str.regex, Text.pattern), the fragment parsePattern's
 * table states, whose language grizzle analyses; or a call's (Text.patternParam, Text.patternColumn), read as the ARE
 * upstream's PostgreSQL read it under its en_US.UTF-8 ctype (ctype.ts enUs): beside a stored pattern's fragment, lookahead and lookbehind (ir.ts
 * Shape `look`), POSIX classes `[[:name:]]`, `\\s` `\\S`, `\\d` `\\w` and their complements as the ctype's
 * classes, `\\b` as backspace and `\\B` as a backslash, as an ARE spells them, lazy quantifiers as their greedy
 * ones (a match's existence reads no preference), under `i` each character as its ctype's lower and upper case
 * (regc_locale.c allcases), a bracket expression's ranges as themselves and their cases, and without `s` dot and a
 * negated bracket expression never a newline, REG_NLSTOP, as jsonpath's like_regex compiles a pattern of no s flag;
 * the word constraints `\\m` `\\M` `\\y` `\\Y` `[[:<:]]` `[[:>:]]` as lookarounds of the ctype's `\\w`, collating
 * elements and equivalence classes, `{` `}` `]` where they are no bound or bracket as themselves, any character but an
 * ASCII letter or digit after a backslash as itself, digits after a backslash that name no group an octal escape,
 * `(?#...)` comments, and the director and embedded options its start states (AreReading, prefixed).
 */
export type Grammar =
	| { readonly kind: "stored"; readonly flags: MatchFlags }
	| {
			readonly kind: "call"
			readonly reading: AreReading
			/** The groups some backreference reads, whose captures the IR holds (Parser groupClosed). */
			readonly captures: ReadonlySet<number>
	  }

/**
 * How PostgreSQL reads a call's pattern past its director and embedded options (regc_lex.c prefixes): the compile
 * flags of the regex the pattern is, beginning at the flags its match states (MatchFlags: `i` REG_ICASE, no `s`
 * REG_NLSTOP, as `~*` and jsonpath's like_regex compile it) and changed by them.
 *
 * - `syntax`: `advanced`, an ARE; `extended`, a POSIX ERE (`(?e)`), whose backslash escapes nothing and which reads no
 *   `(?` construct and no lazy quantifier; `quote`, every code point past the prefix as itself (`***=`, `(?q)`);
 *   `basic`, a POSIX BRE (`(?b)`).
 * - `icase`, REG_ICASE: each character as its ctype's two cases (`i`, `(?i)`; `(?c)` clears it).
 * - `nlstop`, REG_NLSTOP: dot and a negated bracket expression never a newline (no `s`, `(?n)` `(?m)` `(?p)`).
 * - `nlanch`, REG_NLANCH: `^` also after a newline and `$` also before one (`(?n)` `(?m)` `(?w)`).
 * - `expanded`, REG_EXPANDED: white space and `#` comments between tokens are no part of the pattern (`(?x)`).
 */
export interface AreReading {
	readonly syntax: "advanced" | "extended" | "quote" | "basic"
	readonly icase: boolean
	readonly nlstop: boolean
	readonly nlanch: boolean
	readonly expanded: boolean
}

/**
 * A call's pattern's prefixes read as PostgreSQL reads them (regc_lex.c prefixes): a director `***=` (the rest a
 * literal) or `***:` (the rest an ARE), then, for an ARE, embedded options `(?xyz)`, each letter changing the flags in
 * order, so a later letter overrides an earlier one. Its reading and the code-point offset the pattern proper starts
 * at, or the prefix's refusal: `***?` or `***` before anything else (REG_BADPAT, REG_BADRPT), an option letter no ARE
 * defines or options that do not end in `)` (REG_BADOPT).
 */
const prefixed = (
	cps: ReadonlyArray<number>,
	flags: MatchFlags
): { readonly reading: AreReading; readonly from: number } => {
	const malformed = (offset: number, construct: string, message: string): Failure =>
		new Failure({ diagnostic: { reason: "MalformedDescription", offset, construct, message } })
	let at = 0
	let quote = false
	let advf = true
	let extended = true
	let icase = flags === "iu" || flags === "isu"
	let nlstop = !(flags === "su" || flags === "isu")
	let nlanch = false
	let expanded = false
	const reading = (): AreReading => ({
		syntax: quote ? "quote" : extended ? (advf ? "advanced" : "extended") : "basic",
		icase,
		nlstop,
		nlanch,
		expanded
	})
	if (cps.length >= 4 && cps[0] === cp("*") && cps[1] === cp("*") && cps[2] === cp("*")) {
		switch (cps[3]) {
			case cp("="):
				return {
					reading: { syntax: "quote", icase, nlstop: false, nlanch: false, expanded: false },
					from: 4
				}
			case cp(":"):
				at = 4
				break
			case cp("?"):
				throw malformed(0, "***?", "an ARE's director ***? is invalid")
			default:
				throw malformed(0, "***", "an ARE's director *** is followed by = or :")
		}
	}
	const alpha = (offset: number): boolean => {
		const c = cps[offset]
		return c !== undefined && has(enUs.classes.alpha, c)
	}
	if (cps.length - at >= 3 && cps[at] === cp("(") && cps[at + 1] === cp("?") && alpha(at + 2)) {
		const open = at
		for (at += 2; alpha(at); at += 1) {
			switch (cps[at]) {
				case cp("b"):
					advf = false
					extended = false
					quote = false
					break
				case cp("c"):
					icase = false
					break
				case cp("e"):
					extended = true
					advf = false
					quote = false
					break
				case cp("i"):
					icase = true
					break
				case cp("m"):
				case cp("n"):
					nlstop = true
					nlanch = true
					break
				case cp("p"):
					nlstop = true
					nlanch = false
					break
				case cp("q"):
					quote = true
					advf = false
					extended = false
					break
				case cp("s"):
					nlstop = false
					nlanch = false
					break
				case cp("t"):
					expanded = false
					break
				case cp("w"):
					nlstop = false
					nlanch = true
					break
				case cp("x"):
					expanded = true
					break
				default:
					throw malformed(
						at,
						codePointsText(cps.slice(at, at + 1)),
						"an ARE's embedded options are among b c e i m n p q s t w x"
					)
			}
		}
		if (cps[at] !== cp(")")) {
			throw malformed(open, codePointsText(cps.slice(open, at)), "embedded options end in )")
		}
		at += 1
		if (quote) {
			expanded = false
			nlstop = false
			nlanch = false
		}
	}
	return { reading: reading(), from: at }
}

/** A call's pattern parsed under its flags and its prefixes (Grammar `call`, prefixed). */
export const parseCallPattern = (
	source: string,
	flags: MatchFlags
): Result.Result<Ir.RegexNode, RegexDiagnostic> =>
	Result.mapError(
		Result.catchSignal(Failure, () => {
			const cps = codePoints(source)
			const { reading, from } = prefixed(cps, flags)
			const first = new Parser(cps, { kind: "call", reading, captures: new Set() }, from)
			const ir = first.parse()
			const captures = first.referenced()
			return captures.size === 0
				? ir
				: new Parser(cps, { kind: "call", reading, captures }, from).parse()
		}),
		(failure) => failure.diagnostic
	)

const parsedUnder = (
	source: string,
	grammar: Grammar
): Result.Result<Ir.RegexNode, RegexDiagnostic> =>
	Result.mapError(
		Result.catchSignal(Failure, () => new Parser(codePoints(source), grammar, 0).parse()),
		(failure) => failure.diagnostic
	)
