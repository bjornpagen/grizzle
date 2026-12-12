/**
 * A content-addressed function's name, which certifies the statement that creates it (pending-lanes item 172): every
 * function a served statement calls is installed as `__<stem>_<digest>`, `digest` the whole SHA-256 of its CREATE
 * FUNCTION's tokens with its own name elided, in lowercase RFC 4648 base32 (core/sha256.ts sha256Base32, 52
 * characters), `stem` at most stemBytes ASCII letters naming its kind for a reader. A changed definition is a new
 * name, so a migration creates it beside the old one by plain CREATE FUNCTION, and a Db compiled at an earlier snapshot
 * keeps calling the one its statements name. Two statements share a name only where SHA-256 collides, so a CREATE
 * FUNCTION of a certified name is either the very statement that installed the standing function (and fails, being no
 * OR REPLACE) or new: it adds no overload of a name an earlier statement calls, whose arguments the digest covers. So
 * the migration classifier (deploy/ledger/compat.ts) proves it compatible from its text alone, recomputing the digest
 * with this module, whoever wrote it.
 *
 * The digest reads the statement as PostgreSQL's scanner does (sql/lexer.ts), never its spelling: its tokens in
 * order, each by its kind and its meaning, so whitespace, comments, the case of an unquoted word (folded as PostgreSQL
 * folds it, ASCII alone: scan.l downcase_identifier) and a dollar quote's tag move nothing, and two statements the
 * scanner reads differently never meet. A word and a quoted identifier stay apart even where they name one thing: a
 * quoted keyword is no keyword, so folding them together could make two statements meet. Each token is encoded as its
 * kind's letter and its text as its length and itself, so the encoding is injective. The name elided is the last
 * part of the qualified name after FUNCTION, the one the digest names; its schema stays.
 */
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { escaped, escapedValue } from "#compiler/sql/escape.ts"
import { lex, type Token } from "#compiler/sql/lexer.ts"
import { maxIdentifierBytes } from "#compiler/core/identity.ts"
import { sha256Base32, sha256Base32Chars } from "#compiler/core/sha256.ts"
import { wellFormed } from "#compiler/core/text.ts"

/** A certified name's lead, `__`, which no declared name has (core/identity.ts). */
const lead = "__"
/** The separator of a certified name's stem and its digest. */
const separator = "_"

/**
 * The bytes a certified name's stem may take: what PostgreSQL's longest identifier leaves of the lead, the separator
 * and the whole digest. A function has no array type, so no `_` lead is reserved for one. No limit of its own:
 * maxIdentifierBytes less the format's widths.
 */
export const stemBytes: number = maxIdentifierBytes - lead.length - separator.length - sha256Base32Chars

/** A stem: ASCII small letters, at most stemBytes of them. A kind of function names one, never a declaration. */
export type Stem = string & { readonly __stem: true }

/** The stem `text`, or a defect: a stem is a constant of the code that names a kind of function. */
export const stem = (text: string): Stem => {
	if (text.length === 0 || text.length > stemBytes || !/^[a-z]+$/.test(text)) {
		defect(`a certified name's stem is 1 to ${stemBytes} ASCII small letters, not ${JSON.stringify(text)}`)
	}
	return text as Stem
}

/** An unquoted word as PostgreSQL folds it, ASCII letters to lower case (scan.l downcase_identifier). */
const folded = (text: string): string => {
	let out = ""
	for (const ch of text) {
		const c = ch.charCodeAt(0)
		out += c >= 0x41 && c <= 0x5a ? String.fromCharCode(c + 0x20) : ch
	}
	return out
}

/** A text as its length in UTF-16 code units and itself: one field of the injective encoding. */
const field = (text: string): string => `${text.length}:${text}`

/**
 * Whether an escape string's content holds only the escapes grizzle writes (sql/escape.ts escaped): a backslash doubled,
 * \b \t \n \f \r, and \uXXXX of a code unit escaped writes so. Another escape reads no value here, so a statement
 * holding one certifies nothing, which only keeps a person's spelling from certifying.
 */
const grizzleEscapes = (content: string): boolean => {
	for (let k = content.indexOf("\\"); k !== -1; k = content.indexOf("\\", k)) {
		const name = content.charAt(k + 1)
		if ("\\btnfr".includes(name) && name !== "") {
			k += 2
		} else if (name === "u") {
			const digits = content.slice(k + 2, k + 6)
			if (!/^[0-9A-F]{4}$/.test(digits) || escaped(String.fromCharCode(Number.parseInt(digits, 16))) !== `\\u${digits}`) {
				return false
			}
			k += 6
		} else {
			return false
		}
	}
	return true
}

/**
 * One token's encoding, its kind's letter, then its meaning's fields, or none where it reads no value here: a string
 * constant is its value whatever its spelling, a standard string, an escape string of grizzle's escapes or a
 * dollar-quoted body alike (`c`), as PostgreSQL reads them as one constant and a migration file may respell one as
 * another (deploy/render/filed.ts); a string of another prefix (U&, B, X, N) is its prefix and its text as spelled.
 */
const encodeToken = (t: Token): string | undefined => {
	switch (t.kind) {
		case "word":
			return `w${field(folded(t.text))}`
		case "quotedIdent":
			return `q${field(t.text)}`
		case "string": {
			const prefix = t.prefix === undefined ? "" : folded(t.prefix)
			if (prefix === "") {
				return `c${field(t.text)}`
			}
			if (prefix === "e") {
				return grizzleEscapes(t.text) ? `c${field(escapedValue(t.text))}` : undefined
			}
			return `s${field(prefix)}${field(t.text)}`
		}
		case "dollar":
			return `c${field(t.body)}`
		case "param":
			return `p${field(String(t.index))}`
		case "number":
			return `n${field(t.text)}`
		case "operator":
			return `o${field(t.text)}`
		case "punct":
			return `u${field(t.text)}`
	}
}

/** The elided name's encoding: a letter no token's kind has. */
const elided = "x"

/** Whether the token is the word `upper`. */
const isWord = (t: Token | undefined, upper: string): boolean => t?.kind === "word" && t.upper === upper

/** Whether the token is the punctuation `text`. */
const isPunct = (t: Token | undefined, text: string): boolean => t?.kind === "punct" && t.text === text

/** Whether the token names an identifier: an unquoted word or a quoted identifier. */
const isName = (t: Token | undefined): boolean => t?.kind === "word" || t?.kind === "quotedIdent"

/**
 * Where the name of the function a CREATE [OR REPLACE] FUNCTION creates stands among its tokens: the last part of the
 * qualified name after FUNCTION, right before its parameters' `(`; none where the tokens are no such statement.
 */
const nameAt = (tokens: ReadonlyArray<Token>): number | undefined => {
	let at = 0
	if (!isWord(tokens[at], "CREATE")) {
		return undefined
	}
	at += 1
	if (isWord(tokens[at], "OR") && isWord(tokens[at + 1], "REPLACE")) {
		at += 2
	}
	if (!isWord(tokens[at], "FUNCTION")) {
		return undefined
	}
	at += 1
	if (!isName(tokens[at])) {
		return undefined
	}
	while (isPunct(tokens[at + 1], ".") && isName(tokens[at + 2])) {
		at += 2
	}
	return isPunct(tokens[at + 1], "(") ? at : undefined
}

/**
 * What a statement is to the certifying digest: `function`, a CREATE [OR REPLACE] FUNCTION the scanner reads whole, its
 * name as written (a word folded, a quoted identifier as itself) and its digest; `other`, anything else.
 */
export type Certifiable =
	| { readonly kind: "function"; readonly name: string; readonly digest: string; readonly orReplace: boolean }
	| { readonly kind: "other" }

/** The certifying digest of `statement` (see the header), with the name it creates. */
export const certifiable = (statement: string): Certifiable => {
	const { tokens, error } = lex(statement)
	if (error !== undefined) {
		return { kind: "other" }
	}
	const at = nameAt(tokens)
	const named = at === undefined ? undefined : tokens[at]
	if (at === undefined || named === undefined || (named.kind !== "word" && named.kind !== "quotedIdent")) {
		return { kind: "other" }
	}
	const significant = isPunct(tokens.at(-1), ";") ? tokens.slice(0, -1) : tokens
	const encoded = significant.map((t, i) => (i === at ? elided : encodeToken(t)))
	if (encoded.some((e) => e === undefined)) {
		return { kind: "other" }
	}
	const encoding = encoded.join("")
	return {
		kind: "function",
		name: named.kind === "word" ? folded(named.text) : named.text,
		digest: sha256Base32(wellFormed(encoding)),
		orReplace: isWord(tokens[1], "OR")
	}
}

/** The certified name of the function of stem `s` whose CREATE FUNCTION has the certifying digest `digest`. */
export const certifiedName = (s: Stem, digest: string): string => `${lead}${s}${separator}${digest}`

/**
 * Whether `statement` is a plain CREATE FUNCTION (no OR REPLACE) whose name its own digest certifies: what the
 * migration classifier reads as `functionCreated`.
 */
export const certifiesItself = (statement: string): boolean => {
	const c = certifiable(statement)
	if (c.kind !== "function" || c.orReplace) {
		return false
	}
	const tail = `${separator}${c.digest}`
	if (!c.name.startsWith(lead) || !c.name.endsWith(tail)) {
		return false
	}
	const s = c.name.slice(lead.length, c.name.length - tail.length)
	return s.length > 0 && s.length <= stemBytes && /^[a-z]+$/.test(s)
}
