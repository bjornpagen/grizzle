import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { TextView } from "@bjornpagen/grizzle-text/chunks"
import { isAsciiDigit } from "@bjornpagen/grizzle-text/text"
import { nominal } from "#compiler/core/brand.ts"
import { everyProperty } from "#compiler/core/canonical.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import { digest } from "#compiler/core/fingerprint.ts"
import { type Lexeme, lex, lexemesOf, type Token } from "#compiler/sql/lexer.ts"
import { placeholderToken } from "#compiler/sql/print.ts"

export const noTransactionMarker = "-- grizzle: no-transaction"
export const placeholderMarker = "-- grizzle: placeholder"
/** A confirm: statements the reviewer keeps whole or removes whole, drafted below this line, which says why and how. */
export const confirmMarker = "-- grizzle: confirm"
/** A loss: a statement that loses stored data, drafted commented below this line, which says what it loses and how to
 * decide it. The decision is the statement itself, written in or left out (`lossDecisions`), so the
 * line is no marker `grizzle migrate` refuses: it may stay. */
export const lossMarker = "-- grizzle: data loss"

/** The line above a drafted Structure file's reviewer re-check (deploy/diff/plan.ts Action `reviewerRecheck`), which
 * `grizzle migrate` runs only where a reviewer's statement stands in the file (reviewerRecheck). */
export const reviewerRecheckMarker = "-- grizzle: reviewer re-check"

/** The line above a drafted Structure file's reviewer probe, a transient index's build or drop (deploy/diff/plan.ts
 * Action `reviewerProbe`), which `grizzle migrate` runs only where a reviewer's statement stands in the file, as it
 * runs the reviewer re-check. */
export const reviewerProbeMarker = "-- grizzle: reviewer probe"

/**
 * The lines of a text, a trailing carriage return dropped from each, each read from the text alone.
 *
 * @yields each line of the text, in order, its trailing carriage return dropped
 */
export const textLines = function* (text: TextView): Generator<string> {
	for (let from = 0; ;) {
		const end = text.indexOf("\n", from)
		const line = text.slice(from, end === -1 ? text.length : end)
		yield line.endsWith("\r") ? line.slice(0, -1) : line
		if (end === -1) {
			return
		}
		from = end + 1
	}
}

/** Lowercase ASCII letters and digits in words joined by single `_` or `-`. */
export const isWords = (text: string): boolean => {
	let separator = true
	for (const ch of text) {
		const joins = ch === "_" || ch === "-"
		if (joins ? separator : !(isAsciiDigit(ch.charCodeAt(0)) || (ch >= "a" && ch <= "z"))) {
			return false
		}
		separator = joins
	}
	return !separator
}

type MarkerKind = "placeholder" | "confirm"

interface FoundMarker {
	readonly kind: MarkerKind
	/** 1-based line number. */
	readonly line: number
}

/** The offsets of the placeholder token in `text` at or after `from`, in order, at most `limit` of them. */
const tokenOffsets = (text: TextView, from: number, limit: number): ReadonlyArray<number> => {
	const out: Array<number> = []
	for (let at = text.indexOf(placeholderToken, from); at !== -1 && out.length < limit;) {
		out.push(at)
		at = text.indexOf(placeholderToken, at + 1)
	}
	return out
}

/** A lexeme's text, holding as many placeholder tokens as the lexeme's source: a quoted identifier's or a string
 * constant's content reads each doubled quote as one, which never joins or splits a placeholder token, since it holds
 * no quote; a dollar-quoted string is its tags and body; a positional parameter is `$` and digits; a refused run is its
 * source; a terminator is its semicolon. */
const lexemeText = (t: Lexeme): string => {
	switch (t.kind) {
		case "word":
		case "quotedIdent":
		case "string":
		case "number":
		case "operator":
		case "punct":
		case "refused":
			return t.text
		case "dollar":
			return `${t.tag}${t.body}${t.tag}`
		case "param":
			return ""
		case "terminator":
			return ";"
	}
}

/** The 0-based lines holding a placeholder token in the SQL of `text`: in a lexeme PostgreSQL's scanner reads, a run
 * it refuses among them, never in a line or block comment. A lexeme's source begins at its start, so the placeholder
 * tokens its text holds are the first that many from there. Past a quote or block comment the text never closes
 * nothing is known to be a comment, so every placeholder token there counts. */
const placeholderLines = (text: TextView): ReadonlySet<number> => {
	if (text.indexOf(placeholderToken, 0) === -1) {
		return new Set()
	}
	const { lexemes, unclosed } = lexemesOf(text)
	const offsets: Array<number> = []
	for (const t of lexemes) {
		const held = tokenOffsets(lexemeText(t), 0, Number.POSITIVE_INFINITY).length
		if (held > 0) {
			appendAll(offsets, tokenOffsets(text, t.start, held))
		}
	}
	if (unclosed !== undefined) {
		appendAll(offsets, tokenOffsets(text, unclosed.offset, Number.POSITIVE_INFINITY))
	}
	const lines = new Set<number>()
	let line = 0
	let scanned = 0
	for (const at of offsets) {
		for (
			let feed = text.indexOf("\n", scanned);
			feed !== -1 && feed < at;
			feed = text.indexOf("\n", feed + 1)
		) {
			line += 1
		}
		scanned = Math.max(scanned, at)
		lines.add(line)
	}
	return lines
}

/** Every unresolved placeholder and confirm in a file's text: a line that starts with a marker, or holds a
 * placeholder token in its SQL.
 *
 * The markers of drafted migration files, and the reading of a file `grizzle migrate` runs.
 *
 * - `-- grizzle: no-transaction` as a file's first line: each statement of the file runs alone.
 * - A placeholder: a drafted value the generator cannot invent, which the reviewer must supply. It is
 *   the bare token `__GRIZZLE_PLACEHOLDER__` where the value goes, which no SQL accepts as a value (PostgreSQL reads it
 *   as a column reference, refused in DEFAULT), preceded by a `-- grizzle: placeholder` line that says what to supply.
 * - A confirm: a `-- grizzle: confirm` line before drafted statements the reviewer keeps whole or removes whole, such
 *   as a holder renamed aside.
 * - A reviewer re-check: a `-- grizzle: reviewer re-check` line above each DO block a drafted Structure file re-checks
 *   its rules and stored relations over a closed relation by after its data steps (deploy/diff/plan.ts Action
 *   `reviewerRecheck`), a kept stored relation's refill or every rule's check, which `grizzle migrate` runs only
 *   where a reviewer's statement stands in the file (render/folder.ts isReviewerRecheck, RecordedStanding). No
 *   decision: the reviewer leaves it in place.
 * - A loss: a `-- grizzle: data loss` line above a commented statement that loses stored data, which the reviewer
 *   writes in to accept the loss; meta.json records it, and `grizzle check` reads the decision from the SQL.
 *
 * A reviewed statement is compared with a drafted one as PostgreSQL's scanner reads both (statementTokens, writtenAs),
 * never as text.
 *
 * `grizzle migrate` refuses a file that still contains a placeholder token in its SQL or either marker line, before any
 * statement of its folder runs (findMarkers). A reviewer resolves a marker by supplying the value or confirming the
 * statements, and then deletes the marker line. A token in a comment is no placeholder: a commented loss may hold one,
 * and it becomes SQL, with its placeholder line, only when the reviewer uncomments it. */
export const findMarkers = (text: TextView): ReadonlyArray<FoundMarker> => {
	const out: Array<FoundMarker> = []
	const placeholders = placeholderLines(text)
	let i = -1
	for (const raw of textLines(text)) {
		i += 1
		const line = raw.trimStart()
		if (line.startsWith(placeholderMarker) || placeholders.has(i)) {
			out.push({ kind: "placeholder", line: i + 1 })
		} else if (line.startsWith(confirmMarker)) {
			out.push({ kind: "confirm", line: i + 1 })
		}
	}
	return out
}

/** Whether a file runs statement by statement: its first line is exactly the no-transaction marker, trailing spaces
 * aside. */
export const isNoTransaction = (text: TextView): boolean => {
	const end = text.indexOf("\n", 0)
	return text.slice(0, end === -1 ? text.length : end).trimEnd() === noTransactionMarker
}

/** The statements of a file, for a no-transaction file that runs each alone: the text split at the terminators psql's
 * scanner reads (lexemesOf), so a semicolon in a comment, a quoted identifier, a string constant, a dollar-quoted body,
 * a parenthesis or the BEGIN block of a routine's body never splits, and pieces that hold only comments and whitespace
 * dropped. Each statement keeps its leading comments and loses its terminator. A run the scanner refuses, such as
 * `""`, is part of its statement, which PostgreSQL then refuses alone when it runs. A quote or comment the text opens
 * and never closes takes the rest of the text into the piece it starts, which PostgreSQL then refuses when it runs; a
 * block comment left open is no statement of its own. */
export const splitStatements = (text: TextView): ReadonlyArray<string> => {
	const { lexemes, unclosed } = lexemesOf(text)
	const out: Array<string> = []
	let start = 0
	let substantive = false
	for (const t of lexemes) {
		const ends = t.kind === "terminator"
		if (ends && substantive) {
			out.push(text.slice(start, t.start).trim())
		}
		if (ends) {
			start = t.start + 1
		}
		substantive = !ends
	}
	if (substantive || (unclosed !== undefined && unclosed.opener !== "block comment")) {
		out.push(text.slice(start, text.length).trim())
	}
	return out
}

/** A token of a statement as PostgreSQL's scanner reads it, in the form two statements are compared in: an unquoted
 * word by its ASCII uppercase form, since PostgreSQL folds an unquoted word's case, keyword or name; a quoted
 * identifier and a string constant by their content, the string with its prefix's letters (none for an unprefixed one), so a doubled quote and its escape
 * compare alike; a dollar-quoted string by its body, since its tag only quotes it; every other token by its text; and
 * what the scanner could not read, from where it stopped, as one unread rest. Whitespace and comments are no tokens. A
 * quoted identifier is never an unquoted word: `"current_user"` names a column where `current_user` calls a function. */
export type StatementToken =
	| { readonly kind: "word"; readonly upper: string }
	| {
			readonly kind: "quotedIdent" | "number" | "operator" | "punct" | "unread"
			readonly text: string
	  }
	| { readonly kind: "string"; readonly prefix: string; readonly text: string }
	| { readonly kind: "dollar"; readonly body: string }
	| { readonly kind: "param"; readonly index: number }

/** One token in the form two statements are compared in. */
const statementToken = (t: Token): StatementToken => {
	switch (t.kind) {
		case "word":
			return { kind: "word", upper: t.upper }
		case "quotedIdent":
		case "number":
		case "operator":
		case "punct":
			return { kind: t.kind, text: t.text }
		case "string":
			return { kind: "string", prefix: t.prefix ?? "", text: t.text }
		case "dollar":
			return { kind: "dollar", body: t.body }
		case "param":
			return { kind: "param", index: t.index }
	}
}

/** The tokens of a statement (StatementToken), as `grizzle check` compares a reviewed statement with a drafted one. */
export const statementTokens = (statement: string): ReadonlyArray<StatementToken> => {
	const { tokens, error } = lex(statement)
	const out = tokens.map((t) => statementToken(t))
	return error === undefined
		? out
		: [...out, { kind: "unread", text: statement.slice(error.offset) }]
}

const sameToken = (a: StatementToken, b: StatementToken): boolean => {
	switch (a.kind) {
		case "word":
			return b.kind === "word" && a.upper === b.upper
		case "quotedIdent":
		case "number":
		case "operator":
		case "punct":
		case "unread":
			return b.kind === a.kind && a.text === b.text
		case "string":
			return b.kind === "string" && a.prefix === b.prefix && a.text === b.text
		case "dollar":
			return b.kind === "dollar" && a.body === b.body
		case "param":
			return b.kind === "param" && a.index === b.index
	}
}

const placeholderUpper = placeholderToken.toUpperCase()

/** Whether a drafted token is the placeholder token, a hole the reviewer's value fills. */
const isHole = (t: StatementToken): boolean => t.kind === "word" && t.upper === placeholderUpper

/** Whether a drafted statement holds a placeholder token, a hole the reviewer's value fills (writtenAs). */
export const holdsPlaceholder = (tokens: ReadonlyArray<StatementToken>): boolean =>
	tokens.some(isHole)

/** Whether tokens nest their parentheses and brackets, as a value's do. */
const balanced = (tokens: ReadonlyArray<StatementToken>): boolean => {
	let depth = 0
	for (const t of tokens) {
		if (t.kind !== "punct") {
			continue
		}
		if (t.text === "(" || t.text === "[") {
			depth++
		} else if (t.text === ")" || t.text === "]") {
			depth--
		}
		if (depth < 0) {
			return false
		}
	}
	return depth === 0
}

/** Whether a written statement is a drafted one (both statementTokens): token for token, each placeholder token of the
 * drafted statement filled by one token or more whose parentheses and brackets balance, the value the reviewer wrote
 * there. A drafted statement without a placeholder is written exactly when the tokens are the same. */
export const writtenAs = (
	drafted: ReadonlyArray<StatementToken>,
	written: ReadonlyArray<StatementToken>
): boolean => {
	/** Whether the drafted tokens from `i` are written from `j`: alike up to the next hole, then the hole filled by each
	 * balanced run in turn. */
	const from = (i: number, j: number): boolean => {
		let n = 0
		for (;;) {
			const d = drafted[i + n]
			if (d === undefined) {
				return j + n === written.length
			}
			if (isHole(d)) {
				break
			}
			const w = written[j + n]
			if (w === undefined || !sameToken(d, w)) {
				return false
			}
			n++
		}
		const at = j + n
		for (let k = at + 1; k <= written.length; k++) {
			if (balanced(written.slice(at, k)) && from(i + n + 1, k)) {
				return true
			}
		}
		return false
	}
	return from(0, 0)
}

declare const statementDigestBrand: unique symbol

/** A statement's token digest (statementDigest): 64 lowercase hex characters. */
export type StatementDigest = string & { readonly [statementDigestBrand]: true }

const mintStatementDigest = nominal<string, StatementDigest>()

/** A statement token as a digest meta.json records encodes it (digestEncodings): each kind's record, by every field
 * sameToken compares it by, a string constant's prefix stated or, where it has none, absent. */
type RecordedToken =
	| { readonly kind: "word"; readonly upper: string }
	| {
			readonly kind: "quotedIdent" | "number" | "operator" | "punct" | "unread"
			readonly text: string
	  }
	| { readonly kind: "string"; readonly prefix: string; readonly text: string }
	| { readonly kind: "string"; readonly text: string }
	| { readonly kind: "dollar"; readonly body: string }
	| { readonly kind: "param"; readonly index: number }

/** Each token as an encoding states it (RecordedToken), every kind but a string constant as each states it, the
 * string by `string`. */
const encoding =
	(string: (t: Extract<StatementToken, { readonly kind: "string" }>) => RecordedToken) =>
	(t: StatementToken): RecordedToken => {
		switch (t.kind) {
			case "word":
				return { kind: "word", upper: t.upper }
			case "quotedIdent":
			case "number":
			case "operator":
			case "punct":
			case "unread":
				return { kind: t.kind, text: t.text }
			case "string":
				return string(t)
			case "dollar":
				return { kind: "dollar", body: t.body }
			case "param":
				return { kind: "param", index: t.index }
		}
	}

/**
 * An encoding of a statement's tokens a digest meta.json records is taken over (statementDigest), and the encodings
 * meta.json's one format has recorded digests under (core/crossing.ts metaFormat), each written out here and never read
 * off StatementToken's shape, so a change of how grizzle holds a token in memory moves no digest a committed folder
 * records, which `grizzle check` and `grizzle migrate` hold its files to (recordsDigest) and the ledger holds applied:
 * - `stated`: every string constant states its prefix, the empty one for an unprefixed string; the encoding generate
 *   drafts under (grizzle e35e062f on; qti-pie's folders);
 * - `absent`: an unprefixed string constant states no prefix (grizzle before e35e062f; metis's analytics folders, applied
 *   on its production).
 * The two differ exactly over a statement holding an unprefixed string constant, and each is one to one: a canonical
 * text `stated` gives states every string's prefix and one `absent` gives an unprefixed string's none, so tokens whose
 * digest under one encoding is another tokens' under the other are those same tokens, SHA-256 colliding aside
 * (test/unit/deploy/recorded-digests.test.ts holds a folder drafted under each).
 */
const digestEncodings = {
	stated: encoding((t) => ({ kind: "string", prefix: t.prefix, text: t.text })),
	absent: encoding((t) =>
		t.prefix === ""
			? { kind: "string", text: t.text }
			: { kind: "string", prefix: t.prefix, text: t.text }
	)
} as const

/** The digest of `tokens` under `encode` (statementDigest). */
const digestUnder = (
	tokens: ReadonlyArray<StatementToken>,
	encode: (t: StatementToken) => RecordedToken
): Result.Result<StatementDigest, CompileError> =>
	Result.map(digest("statement-tokens", tokens.map(encode), everyProperty), mintStatementDigest)

/**
 * The digest of a statement's tokens (statementTokens), as meta.json records a drafted statement that holds no
 * placeholder (render/folder.ts MetaStep): core/fingerprint.ts digest under the domain "statement-tokens", SHA-256 of
 * the frame and the canonical text of the tokens as generate's encoding states them (digestEncodings `stated`), each
 * token's kind and every field sameToken compares it by. Two token lists have one canonical text exactly when each
 * token of either is the other's (sameToken), so two statements' digests are one exactly when their tokens are,
 * SHA-256 colliding aside. Refused, as every digest is, where that canonical text passes V8's longest string, as
 * ResourceBound.
 */
export const statementDigest = (
	tokens: ReadonlyArray<StatementToken>
): Result.Result<StatementDigest, CompileError> => digestUnder(tokens, digestEncodings.stated)

/**
 * Whether `recorded`, a digest a committed meta.json records of a drafted statement holding no placeholder, is the
 * digest of the written tokens `tokens` under an encoding meta.json has recorded digests under (digestEncodings): so a
 * written statement is a drafted one that holds no placeholder (writtenAs) exactly when this holds, whichever grizzle
 * drafted its folder. Written tokens with no digest, their canonical text past V8's longest string, are no drafted
 * statement's, whose tokens had one.
 */
export const recordsDigest = (
	recorded: StatementDigest,
	tokens: ReadonlyArray<StatementToken>
): boolean =>
	Object.values(digestEncodings).some((encode) => {
		const digested = digestUnder(tokens, encode)
		return digested.ok && digested.value === recorded
	})
