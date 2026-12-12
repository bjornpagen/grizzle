/** What the property of call-pattern.test.ts reads: its schema, its reads, its space and its model. */

import { has } from "@bjornpagen/grizzle-text/regex/charset"
import { enUs } from "@bjornpagen/grizzle-text/regex/ctype"
import type { MatchFlags } from "@bjornpagen/grizzle-text/regex/parse"
import { codePoints, codePointsText } from "@bjornpagen/grizzle-text/text"
import { assert, defined } from "@bjornpagen/testing/assert"
import { array, constant, element, type Gen, int, map, weighted } from "@bjornpagen/testing/gen"
import { Array as Arr, String as Str } from "effect"
import { Logic, Text } from "#compiler/public/compute.ts"
import { query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { answered, paged } from "#compiler/public/workload.ts"
import { AdmittedCallPattern } from "#compiler/scalar/regex/admit.ts"
import { bareRecord } from "#test/support/assert.ts"
import { Id } from "#test/support/ids.ts"
import { fixtureTemplate } from "#test/support/pg/reads/support.ts"
import { jsMatcher } from "#test/support/regex.ts"
import { patternOver } from "#test/support/unit/text/generators.ts"

/** A document's title: a text within 64 bytes, so a match's subject is proved within PostgreSQL's regex bound. */
const Title = str.bytes(64)

const Doc = relation("Doc", { id: Id, title: Title }, ["id"])

/** A metadata key: orgId or authorId, as TimeBack's test filters name them. */
const Key = str.bytes(16)

/** A document's metadata string of a key, at most one per document and key, as qti-pie's MetadataString. */
const Meta = relation("Meta", { doc: Id, key: Key, value: Title }, ["doc", "key"])

export const Docs = schema("Docs", [Doc, Meta], [])

/** The documents whose title holds a match of the call's pattern `q`, under `flags`. */
const matchedUnder = <const F extends MatchFlags>(flags: F) =>
	query(Docs).rule((r) => {
		const { id, title } = v(Doc, "doc")
		return r
			.match(Doc, { id, title })
			.where(Text.matches(title, Text.patternParam("q", flags)))
			.find({ id })
	})

const matchedIsu = matchedUnder("isu")

/** The documents matchedIsu delivers, read through an import of it that passes the importer's `q` through. */
const boundOnce = query(Docs).rule((r) => {
	const inner = matchedIsu.bind({ q: Text.patternParam("q", "isu") })
	const { id } = v(inner, "once")
	return r.match(inner, { id }).find({ id })
})

/** boundOnce's documents through a second import that passes `q` through. */
const boundTwice = query(Docs).rule((r) => {
	const inner = boundOnce.bind({ q: Text.patternParam("q", "isu") })
	const { id } = v(inner, "twice")
	return r.match(inner, { id }).find({ id })
})

/** boundTwice's documents through a third import that passes `q` through: three binds deep, as TimeBack's members. */
const boundThrice = query(Docs).rule((r) => {
	const inner = boundTwice.bind({ q: Text.patternParam("q", "isu") })
	const { id } = v(inner, "thrice")
	return r.match(inner, { id }).find({ id })
})

/**
 * The documents some (key, pattern) row of the call's filters matches: a metadata value of the row's key holds a match
 * of its pattern, ANY of the rows, as TimeBack's `metadata.orgId~a OR metadata.authorId~b` reads.
 */
const anyFilter = query(Docs).rule((r) => {
	const filters = r.relation("filters", { key: Key, pattern: Text.patternColumn("isu") })
	const { doc, key, value } = v(Meta, "meta")
	const { pattern } = v(filters, "filter")
	return r
		.match(Meta, { doc, key, value })
		.match(filters, { key, pattern })
		.where(Text.matches(value, pattern))
		.find({ doc })
})

/**
 * The documents whose title holds a match of EVERY pattern of the call's filters, as TimeBack's
 * `rawXml~a AND rawXml~b` reads: no document whose title fails one, the negation of the stage of failing documents, so
 * an empty list keeps every document.
 */
const everyFilter = query(Docs).rule((r) => {
	const failing = r.interior((inner) => {
		const patterns = inner.relation("patterns", { pattern: Text.patternColumn("isu") })
		const { id, title } = v(Doc, "failed")
		const { pattern } = v(patterns, "failing")
		return inner
			.match(Doc, { id, title })
			.match(patterns, { pattern })
			.where(Logic.not(Text.matches(title, pattern)))
			.find({ id })
	})
	const { id } = v(Doc, "doc")
	return r.match(Doc, { id }).where(r.not(failing, { id })).find({ id })
})

/** A clause's number among a call's clauses, as TimeBack's list members number theirs. */
const Clause = str.bytes(8)

/** The clauses of a call: each a number, a key and a pattern. */
const clauseHeading = { clause: Clause, key: Key, pattern: Text.patternColumn("isu") } as const

/**
 * Each document and each clause some metadata value of the clause's key holds a match of: the clause's own number in
 * the result, so a join of the clauses, never an existence test of them.
 */
const matchedClauses = query(Docs).rule((r) => {
	const clauses = r.relation("clauses", clauseHeading)
	const { doc, key, value } = v(Meta, "matchedMeta")
	const { clause, pattern } = v(clauses, "matchedClause")
	return r
		.match(clauses, { clause, key, pattern })
		.match(Meta, { doc, key, value })
		.where(Text.matches(value, pattern))
		.find({ clause, doc })
})

/**
 * Each clause with each document whose orgId holds a match of its pattern: the clause's number in the result, so a join
 * of the clauses, and the key a constant, which binds the metadata where no column of the clauses does, so nothing but
 * the patterns' order fixes which rows are tested together.
 */
const orgClauses = query(Docs).rule((r) => {
	const clauses = r.relation("orgClauses", { clause: Clause, pattern: Text.patternColumn("isu") })
	const { doc, value } = v(Meta, "orgMeta")
	const { clause, pattern } = v(clauses, "orgClause")
	return r
		.match(clauses, { clause, pattern })
		.match(Meta, { doc, key: "orgId", value })
		.where(Text.matches(value, pattern))
		.find({ clause, doc })
})

/**
 * The documents every clause holds of, TimeBack's `metadata.orgId~a AND metadata.orgId~b` over a metadata relation a
 * document may lack a key of, as qti-pie's list members spell it two existence tests deep: no document fails, and a
 * document fails where some clause matches none of its values of the clause's key, a document lacking the key among
 * them; an empty list keeps every document.
 */
const everyClause = query(Docs).rule((r) => {
	const failing = r.interior((inner) => {
		const clauses = inner.relation("clauses", clauseHeading)
		const matched = matchedClauses.bind({ clauses })
		const { id } = v(Doc, "failingDoc")
		const { clause } = v(clauses, "failingClause")
		return inner
			.match(Doc, { id })
			.match(clauses, { clause })
			.where(inner.not(matched, { clause, doc: id }))
			.find({ id })
	})
	const { id } = v(Doc, "everyDoc")
	return r.match(Doc, { id }).where(r.not(failing, { id })).find({ id })
})

/** The heading of a list of (key, pattern) rows, as anyFilter reads its filters. */
const filterHeading = { key: Key, pattern: Text.patternColumn("isu") } as const

/**
 * The documents some row of either list matches, `metadata.orgId~a OR metadata.authorId~b` as TimeBack's list members
 * spell it: each list's ANY an existence test of the document, OR of the two, the documents listed a page at a time in
 * title order, through an import of the matching documents as TimeBack's members list theirs.
 */
const eitherMatching = query(Docs).rule((r) => {
	const hits = anyFilter.bind({ filters: r.relation("filters", filterHeading) })
	const moreHits = anyFilter.bind({ filters: r.relation("moreFilters", filterHeading) })
	const { id } = v(Doc, "eitherDoc")
	return r
		.match(Doc, { id })
		.where(Logic.or([r.exists(hits, { doc: id }), r.exists(moreHits, { doc: id })]))
		.find({ id })
})

const eitherPaged = query(Docs)
	.rule((r) => {
		const matching = eitherMatching.bind({
			filters: r.relation("filters", filterHeading),
			moreFilters: r.relation("moreFilters", filterHeading)
		})
		const { id, title } = v(Doc, "pagedDoc")
		return r.match(matching, { id }).match(Doc, { id, title }).find({ id, title })
	})
	.orderBy(["title", "asc"], ["id", "asc"])

/** The reads a case calls, one per flags, and the read under isu again through three binds that pass its pattern through. */
const readsByFlags = {
	u: matchedUnder("u"),
	su: matchedUnder("su"),
	iu: matchedUnder("iu"),
	isu: matchedIsu,
	isuBound: boundThrice,
	anyFilter,
	everyFilter,
	everyClause,
	orgClauses,
	eitherPaged: answered(paged(eitherPaged))
} as const

/**
 * The alphabet of titles and patterns: ASCII, where the ARE upstream's PostgreSQL read under en_US.UTF-8 (parse.ts
 * parseCallPattern) and ECMAScript's Unicode mode agree on every construct both spell: letters each of two cases, a
 * newline, which dot under u refuses, a space, a digit, and characters no case maps. Past ASCII the two part (`\\w` holds
 * every en_US letter, `i` reads each character's two en_US cases where /iu folds), which the replay of TimeBack's calls
 * against Aurora's answers holds.
 */
const alphabet = [0x6b, 0x4b, 0x73, 0x53, 0x69, 0x49, 0x0a, 0x20, 0x30, 0x2d, 0x5f] as const

/**
 * Sources a call's grammar refuses: an unbalanced group, a backreference before its group, a letter's escape an ARE
 * names no meaning of, and a possessive quantifier.
 */
const refusedSources = ["(abc", "\\1(a)", "a\\q", "a++"] as const

/**
 * A drawn pattern of a stored pattern's grammar spelled as both ECMAScript and an ARE read it alike: each `\\u{H}` and
 * `\\xHH` as `\\u00HH`'s four digits, which both read as one code point, where an ARE reads `\\u{` as no escape and
 * `\\x` as taking every hexadecimal digit that follows.
 */
const isHex = (c: string): boolean => Str.includes(c)("0123456789abcdefABCDEF")
const respelled = (source: string): string => {
	const cs = Array.from(source)
	let out = ""
	for (let i = 0; i < cs.length; i += 1) {
		const c = cs[i] ?? ""
		const next = cs[i + 1] ?? ""
		if (c !== "\\") {
			out += c
		} else if (next === "u" && cs[i + 2] === "{") {
			const close = cs.indexOf("}", i + 3)
			out += `\\u${Str.padStart(4, "0")(Arr.join(cs.slice(i + 3, close), ""))}`
			i = close
		} else if (next === "x" && isHex(cs[i + 2] ?? "") && isHex(cs[i + 3] ?? "")) {
			out += `\\u00${cs[i + 2] ?? ""}${cs[i + 3] ?? ""}`
			i += 3
		} else {
			out += c + next
			i += 1
		}
	}
	return out
}
const commonPattern: Gen<string> = map(patternOver(alphabet), respelled)

/** The characters a stored title holds: the alphabet and a backslash, which a call's `\\B` names, each in NFC. */
const titleAlphabet = [...alphabet, 0x5c] as const

/** A title of up to six characters in NFC each, none composing with its neighbour, so the title is in NFC. */
const titleGen: Gen<string> = map(array(element(titleAlphabet), { min: 0, max: 6 }), codePointsText)

/**
 * A source of one or two cased letters, which most drawn titles hold in one case or the other: what reaches a title
 * matched under i that case-sensitive matching refuses, which a drawn pattern, matching most texts whole or none,
 * rarely does.
 */
const casedWord: Gen<string> = map(
	array(element(["k", "K", "s", "S", "i", "I"]), { min: 1, max: 2 }),
	(cs) => Arr.join(cs, "")
)

/**
 * A title of no newline, which a case without s stores: there a call's grammar reads dot and `[^...]` as PostgreSQL's
 * REG_NLSTOP does, and ECMAScript's u reads `[^...]` as holding a newline, so the two part only at one.
 */
const lineGen: Gen<string> = map(
	array(element([0x6b, 0x4b, 0x73, 0x53, 0x69, 0x49, 0x20, 0x30, 0x2d, 0x5f, 0x5c] as const), {
		min: 0,
		max: 6
	}),
	codePointsText
)

/** A case: the titles stored, the source the call states, and the flags of the read it calls. */
interface CallPatternCase {
	readonly titles: ReadonlyArray<string>
	readonly source: string
	readonly flags: MatchFlags
}

export const callPatternCaseGen: Gen<CallPatternCase> = (source) => {
	const flags = source.draw(element<MatchFlags>(["u", "su", "iu", "isu"]))
	return {
		titles: source.draw(
			array(flags === "su" || flags === "isu" ? titleGen : lineGen, { min: 0, max: 8 })
		),
		source: source.draw(
			weighted([
				[2, commonPattern],
				[1, casedWord],
				[1, element(refusedSources)]
			])
		),
		flags
	}
}

/**
 * A source of the constructs a call's grammar reads beyond a stored pattern's, over the alphabet: lookahead and
 * lookbehind of either sense, `\\s` `\\d` `\\w` and their complements, POSIX classes in and beside a bracket expression
 * (`[[:upper:]k]`, which `i` reads as alpha), `\\B` (a backslash) and `\\b` (a backspace), an ARE's character escapes
 * (`\\x` reading every hexadecimal digit that follows, `\\u` four, `\\U` eight, `\\c`, octal `\\012`, `\\a`, `\\e`),
 * `\\A` and `\\Z`, lazy quantifiers, the word constraints, collating elements and equivalence classes (an unknown name
 * among them), `{` `}` `]` as themselves and `{` before a bound in expanded syntax, escaped punctuation and space, `#`
 * (a comment under `(?x)`), `(?#...)` comments, and digits after a backslash that name no group opened before them, an
 * octal escape (`\\89`, no octal digit, refused).
 */
const callOnlyAtom: Gen<string> = weighted<string>([
	[
		4,
		map(element(alphabet), (c) =>
			c === 0x0a ? "\\n" : c === 0x2d ? "\\-" : String.fromCodePoint(c)
		)
	],
	[1, element([".", "\\s", "\\S", "\\d", "\\D", "\\w", "\\W", "\\B", "\\b"])],
	[
		1,
		element([
			"\\x6b",
			"\\x4B",
			"\\x5f",
			"\\u0073",
			"\\U00000053",
			"\\cJ",
			"\\012",
			"\\a",
			"\\e",
			"\\x2d"
		])
	],
	[
		1,
		element([
			"[[:alpha:]]",
			"[[:digit:]]",
			"[[:space:]]",
			"[^[:alnum:]]",
			"[[:upper:]k]",
			"[[:lower:][:digit:]]",
			"[^[:punct:]s]"
		])
	],
	[1, element(["\\m", "\\M", "\\y", "\\Y", "[[:<:]]", "[[:>:]]"])],
	[
		1,
		element([
			"[[.k.]]",
			"[[=s=]]",
			"[[.hyphen.]]",
			"[[.space.]k]",
			"[^[.low-line.]]",
			"[[.0.]-[.9.]]",
			"[[=K=][.newline.]]",
			"[\\B]",
			"[[.nonesuch.]]"
		])
	],
	[1, element(["{", "}", "]", "{k", "\\ ", "\\#", "\\_", "\\~", "#", "(?#c)", "{ 1}"])],
	[1, element(["\\12", "\\113", "\\163", "\\400", "\\18", "[\\113s]", "(k)\\12", "\\89"])]
])
const callOnlyQuantifier = weighted<string>([
	[3, constant("")],
	[1, element(["*", "+", "?", "*?", "+?", "??", "{1,2}?"])]
])
const callOnlyRun: Gen<string> = map(
	array((s) => s.draw(callOnlyAtom) + s.draw(callOnlyQuantifier), { min: 1, max: 3 }),
	(pieces) => Arr.join(pieces, "")
)
const callOnlyTerm: Gen<string> = weighted<string>([
	[3, callOnlyRun],
	[2, (s) => `(?${s.draw(element(["=", "!", "<=", "<!"]))}${s.draw(callOnlyRun)})`]
])
/**
 * A source's director and embedded options as an ARE reads them at its start (regc_lex.c prefixes): none most often,
 * `***:` and `***=`, each option letter that changes a flag (case, newlines, expanded syntax, a literal, an ERE), a few
 * in combination, a later letter overriding an earlier, and letters no ARE defines.
 */
const callOnlyPrefix: Gen<string> = weighted<string>([
	[6, constant("")],
	[
		3,
		element([
			"***:",
			"***=",
			"(?i)",
			"(?c)",
			"(?n)",
			"(?m)",
			"(?w)",
			"(?p)",
			"(?s)",
			"(?x)",
			"(?t)",
			"(?q)",
			"(?e)",
			"(?ix)",
			"(?nc)",
			"(?qi)",
			"(?eq)",
			"(?qe)",
			"***:(?xn)",
			"(?z)",
			"(?i",
			"***?",
			"***k"
		])
	]
])
const callOnlySource: Gen<string> = (s) =>
	`${s.draw(callOnlyPrefix)}${s.draw(element(["", "^", "\\A"]))}${Arr.join(s.draw(array(callOnlyTerm, { min: 1, max: 3 })), "")}${s.draw(element(["", "$", "\\Z"]))}`

/** A call-only case: the titles stored, a source of the call's grammar alone, and the flags of the read it calls. */
interface CallOnlyCase {
	readonly titles: ReadonlyArray<string>
	readonly source: string
	readonly flags: MatchFlags
}

/**
 * Sources whose repetition count reaches RE_DUP_MAX (255) or passes it, which PostgreSQL refuses past it: upstream's own
 * (`.{0,400}`, `[\\s\\S]{0,400}`, `.{0,4000}`, each answered 400) and counts at the edge.
 */
const countEdge: Gen<string> = weighted<string>([
	[
		1,
		element([
			"qti-simple-choice.{0,400}<audio",
			"qti-simple-choice[^>]*>[\\s\\S]{0,400}<img",
			"<svg[^>]*>.{0,4000}<text"
		])
	],
	[
		1,
		(s) => {
			const n = s.draw(element([254, 255, 256, 1000]))
			return s.draw(element([`k{${n}}`, `k{0,${n}}`, `k{${n},}`, `(?:ks){0,${n}}`]))
		}
	]
])

/**
 * Sources holding a backreference: of a group of one character or a class, of several groups in either order, of a
 * group in an alternative or repeated, quantified, across alternatives (`(k)|s\\1`, never matching), of a group no
 * text takes part in, and those PostgreSQL refuses (before its group closes, inside a lookaround). Under `i` only under
 * `(?c)`, which reads it case-sensitively, or one PostgreSQL refuses: grizzle refuses a backreference read blind to
 * case, which PostgreSQL compares by its server's case map.
 */
const backrefSource = (flags: MatchFlags): Gen<string> => {
	const cased = [
		"(k)\\1",
		"(k|s)\\1",
		"(?:(k)|s)\\1",
		"(k)(s)\\2\\1",
		"(k*)\\1",
		"(k)\\1*",
		"(k)\\1{2}",
		"(\\s)\\1",
		"([[:alpha:]])\\1",
		"(k)|s\\1",
		"(?:(k)|s\\1)+",
		"k^(s)|(i)\\2",
		"(?:k^(s)|i)\\1",
		"(k)(s)(i)(K)(S)(I)(0)(-)(_)(k)\\10",
		"\\Ak(.)\\1"
	]
	const refused = ["\\1(k)", "(k\\1)", "(k)(?=\\1)", "(?=(k))\\1", "(k)\\2"]
	return flags === "iu" || flags === "isu"
		? weighted([
				[3, map(element(cased), (c) => `(?c)${c}`)],
				[1, element(refused)]
			])
		: weighted([
				[3, element(cased)],
				[1, element(refused)]
			])
}

export const callOnlyCaseGen: Gen<CallOnlyCase> = (source) => {
	const flags = source.draw(element<MatchFlags>(["u", "su", "iu", "isu"]))
	return {
		titles: source.draw(array(titleGen, { min: 1, max: 8 })),
		source: source.draw(
			weighted([
				[6, callOnlySource],
				[1, countEdge],
				[1, backrefSource(flags)]
			])
		),
		flags
	}
}

/**
 * The statement PostgreSQL answers a call-only case by, the source as written, as upstream ran it: each title's index
 * whose title its own `~` (`~*` under i) finds a match in, under s; without s, jsonpath's like_regex (`flag "i"` under
 * i), which compiles the source with REG_NLSTOP, its director and embedded options read at its start; the titles
 * ASCII, where this server's ctype and en_US agree.
 */
export const rawMatchQuery = (flags: MatchFlags): string =>
	`SELECT (i - 1)::int FROM unnest($1::text[]) WITH ORDINALITY AS t(title, i) WHERE ${flags === "su" || flags === "isu" ? `title ${flags === "isu" ? "~*" : "~"} $2::text` : `jsonb_path_exists(to_jsonb(title), ('$ ? (@ like_regex ' || to_jsonb($2::text)::text || '${flags === "iu" ? ' flag "i"' : ""})')::jsonpath)`} ORDER BY i`

/** What a case reaches. */
export type Feature =
	| "a source admitted"
	| "a source refused"
	| "a title matched under i that case-sensitive matching refuses"
	| "a title refused"
	| "a seekable source matched"
	| "a pattern passed through three binds"

/** Whether grizzle admits the source under the flags as a Seekable call pattern (AdmittedCallPattern `seek`). */
export const seekable = (source: string, flags: MatchFlags): boolean => {
	const admitted = AdmittedCallPattern.admit(source, flags)
	return admitted.ok && admitted.value.seek === "seekable"
}

/** The longest run of the title's characters en_US.UTF-8 classes alnum, as pg_trgm reads a trigram's characters. */
export const longestAlnumRun = (title: string): number =>
	codePoints(title).reduce<{ readonly run: number; readonly most: number }>(
		(acc, c) => {
			const run = has(enUs.classes.alnum, c) ? acc.run + 1 : 0
			return { run, most: Math.max(acc.most, run) }
		},
		{ run: 0, most: 0 }
	).most

/** Whether grizzle admits the source under the flags as a call's pattern, inside PostgreSQL's regex compile space. */
export const admitted = (c: CallPatternCase): boolean =>
	AdmittedCallPattern.admit(c.source, c.flags).ok

/** The titles' indexes whose title ECMAScript's RegExp under the case's flags finds a match in: the model's rows. */
export const matchedTitles = (c: CallPatternCase): ReadonlyArray<number> => {
	const test = jsMatcher(c.source, c.flags)
	return Arr.flatMap(c.titles, (title, i) => (test(title) ? [i] : []))
}

/** The documents a case stores, each its id by its title's index. */
export const docId = (i: number): string =>
	`00000000-0000-4000-8000-${Str.padStart(12, "0")(i.toString(16))}`

/** How the module's fixture is installed: its label and the programs its login's workload holds. */
export const callPatternInstall = Object.freeze({ label: "real", programs: readsByFlags })

/** Docs installed as `grizzle generate` drafts it, once per member: the template every case clones. */
export const callPatternTemplate = fixtureTemplate(import.meta, Docs, callPatternInstall)

/** The keys a metadata row and a filter row name. */
const keys = ["orgId", "authorId"] as const

/** A metadata row a set case stores: a document's value of a key. */
interface MetaRow {
	readonly doc: number
	readonly key: (typeof keys)[number]
	readonly value: string
}

/** A filter row a set case's call states: a key and a pattern's source. */
interface FilterRow {
	readonly key: (typeof keys)[number]
	readonly pattern: string
}

/**
 * How a set case's read combines its rows: ANY of (key, pattern) rows over metadata (anyFilter), EVERY pattern over
 * titles (everyFilter), EVERY (key, pattern) clause over metadata a document may lack a key of (everyClause), or each
 * clause with each document whose orgId it matches (orgClauses), a join of the clauses.
 */
type Combine = "any" | "every" | "everyKey" | "pairs"

/** The parameter each combination's read takes its rows as. */
export const setParam: { readonly [C in Combine]: string } = {
	any: "filters",
	every: "patterns",
	everyKey: "clauses",
	pairs: "orgClauses"
}

/** The params of a set case's call, each row's pattern as `pattern` gives it of its source. */
export const setParams = (
	c: PatternSetCase,
	pattern: (source: string) => unknown
): Readonly<Record<string, unknown>> => {
	switch (c.combine) {
		case "any":
			return { filters: Arr.map(c.filters, (f) => ({ key: f.key, pattern: pattern(f.pattern) })) }
		case "every":
			return { patterns: Arr.map(c.filters, (f) => ({ pattern: pattern(f.pattern) })) }
		case "everyKey":
			return {
				clauses: Arr.map(c.filters, (f, at) => ({
					clause: String(at),
					key: f.key,
					pattern: pattern(f.pattern)
				}))
			}
		case "pairs":
			return {
				orgClauses: Arr.map(c.filters, (f, at) => ({
					clause: String(at),
					pattern: pattern(f.pattern)
				}))
			}
	}
}

/** A set case: titles, metadata, the call's filter rows, of any number, and which read it calls. */
export interface PatternSetCase {
	readonly titles: ReadonlyArray<string>
	readonly meta: ReadonlyArray<MetaRow>
	readonly filters: ReadonlyArray<FilterRow>
	readonly combine: Combine
}

export const patternSetCaseGen: Gen<PatternSetCase> = (source) => {
	const titles = source.draw(array(titleGen, { min: 1, max: 6 }))
	const meta = Arr.flatMap(titles, (_, doc) =>
		Arr.flatMap(keys, (key) =>
			source.draw(element([true, false])) ? [{ doc, key, value: source.draw(titleGen) }] : []
		)
	)
	/**
	 * One list in four with each row's pattern followed by its position, so its patterns are distinct: over the
	 * alphabet's few characters drawn patterns repeat, and a list of more than 32 distinct ones is otherwise rare.
	 */
	const numbered = source.draw(
		weighted([
			[3, constant(false)],
			[1, constant(true)]
		])
	)
	const drawn = source.draw(
		array((s): FilterRow => ({ key: s.draw(element(keys)), pattern: s.draw(commonPattern) }), {
			min: 0,
			max: 40
		})
	)
	const admitted = numbered
		? Arr.map(drawn, (row, i): FilterRow => ({ ...row, pattern: `(?:${row.pattern})${i}` }))
		: drawn
	/** One row in seven of a nonempty list replaced by a source grizzle refuses, so a long list is admitted as often. */
	const refused =
		admitted.length > 0 &&
		source.draw(
			weighted([
				[6, element([false])],
				[1, element([true])]
			])
		)
	const replaced: ReadonlyArray<number> = refused ? [source.draw(int(0, admitted.length - 1))] : []
	const filters = Arr.map(admitted, (row, i): FilterRow =>
		Arr.contains(replaced, i) ? { ...row, pattern: source.draw(element(refusedSources)) } : row
	)
	return {
		titles,
		meta,
		filters,
		combine: source.draw(element(["any", "every", "everyKey", "pairs"] as const))
	}
}

/** What a set case reaches. */
export type SetFeature =
	| "any matched"
	| "every matched"
	| "an empty filter list"
	| "a refused row"
	| "more than 32 distinct patterns"
	| "every clause of its key matched"
	| "a clause's documents matched"

/** The index of the first filter row grizzle refuses under isu, or none. */
export const refusedRow = (c: PatternSetCase): number | undefined => {
	const at = Arr.findFirstIndex(c.filters, (f) => !AdmittedCallPattern.admit(f.pattern, "isu").ok)
	return at._tag === "Some" ? at.value : undefined
}

/**
 * The rows the model gives: ANY, each document a metadata value of a row's key matching its pattern; EVERY, each
 * document whose title matches all; EVERY by key, each document holding, for each clause, a value of the clause's key
 * matching its pattern; pairs, each clause with each document whose orgId it matches.
 */
export const setRows = (c: PatternSetCase): ReadonlyArray<Readonly<Record<string, string>>> => {
	const matches = (pattern: string, text: string): boolean => jsMatcher(pattern, "isu")(text)
	const docs = (indexes: ReadonlyArray<number>, column: string) =>
		Arr.map(indexes, (i) => bareRecord({ [column]: docId(i) }))
	switch (c.combine) {
		case "any":
			return docs(
				Arr.dedupe(
					Arr.flatMap(c.meta, (m) =>
						Arr.some(c.filters, (f) => f.key === m.key && matches(f.pattern, m.value))
							? [m.doc]
							: []
					)
				),
				"doc"
			)
		case "every":
			return docs(
				Arr.flatMap(c.titles, (title, i) =>
					Arr.every(c.filters, (f) => matches(f.pattern, title)) ? [i] : []
				),
				"id"
			)
		case "everyKey":
			return docs(
				Arr.flatMap(c.titles, (_, i) =>
					Arr.every(c.filters, (f) =>
						Arr.some(c.meta, (m) => m.doc === i && m.key === f.key && matches(f.pattern, m.value))
					)
						? [i]
						: []
				),
				"id"
			)
		case "pairs":
			return Arr.flatMap(c.filters, (f, at) =>
				Arr.flatMap(c.meta, (m) =>
					m.key === "orgId" && matches(f.pattern, m.value)
						? [bareRecord({ clause: String(at), doc: docId(m.doc) })]
						: []
				)
			)
	}
}

/** A call TimeBack served, as a set case: its name, the call's filter rows and the documents it reads over. */
export interface AcceptanceCase {
	readonly name: string
	readonly set: PatternSetCase
}

const elpidioOrgs = [
	"f9f7318b-f23c-402d-ab49-43b9ee30e915",
	"dd4909b7-05ff-4efc-b103-24e6f5ac815c",
	"superbuilders-ui-org"
] as const
const elpidioAuthor = "ebaee76e-f5d1-489d-ab3e-26d755b6ba2c"

/**
 * The calls the pattern sets were accepted on: elpidio's tests list, `metadata.orgId~a OR metadata.orgId~b OR
 * metadata.orgId~c OR metadata.authorId~d` over UUIDs and a name, read as containment, a stored value that holds the
 * UUID inside a longer one among its matches; and AND chains of `~` over one field, `identifier~'aplit' AND
 * identifier~'essay'`, `title~'SAT' AND title~'Vocab'`, and rawXml's `rawXml~'tts-audio-title-0' AND
 * rawXml~'<qti-modal-feedback[^>]*>.*</qti-item-body>'`, and the same chain's third row `^(?!.*<qti-prompt)`, a
 * negative lookahead, read as upstream's ARE reads it.
 */
export const acceptanceCases: Arr.NonEmptyReadonlyArray<AcceptanceCase> = [
	{
		name: "elpidio's tests list, ANY of three orgIds and an authorId",
		set: {
			titles: ["a", "b", "c", "d", "e", "f"],
			meta: [
				{ doc: 0, key: "orgId", value: elpidioOrgs[0] },
				{ doc: 1, key: "orgId", value: `x${elpidioOrgs[1]}y` },
				{ doc: 2, key: "orgId", value: "SUPERBUILDERS-UI-ORG" },
				{ doc: 3, key: "orgId", value: elpidioAuthor },
				{ doc: 3, key: "authorId", value: "0b0e1a2c-0000-4000-8000-000000000000" },
				{ doc: 4, key: "authorId", value: elpidioAuthor },
				{ doc: 5, key: "orgId", value: "f9f7318b-f23c-402d-ab49-43b9ee30e916" }
			],
			filters: [
				...Arr.map(elpidioOrgs, (pattern) => ({ key: "orgId" as const, pattern })),
				{ key: "authorId", pattern: elpidioAuthor }
			],
			combine: "any"
		}
	},
	{
		name: "an AND chain over identifiers, aplit and essay",
		set: {
			titles: ["ap-lit-essay", "aplit-essay-03", "APLIT-ESSAY", "aplit-mcq", "essay-only"],
			meta: [],
			filters: [
				{ key: "orgId", pattern: "aplit" },
				{ key: "orgId", pattern: "essay" }
			],
			combine: "every"
		}
	},
	{
		name: "an AND chain over titles, SAT and Vocab",
		set: {
			titles: ["SAT Vocab 1", "Vocab for the SAT", "SAT Math", "vocab sat", "ACT Vocab"],
			meta: [],
			filters: [
				{ key: "orgId", pattern: "SAT" },
				{ key: "orgId", pattern: "Vocab" }
			],
			combine: "every"
		}
	},
	{
		name: "rawXml's AND chain, its rows a literal and a negated class",
		set: {
			titles: [
				'<qti-modal-feedback id="f">x</qti-item-body> tts-audio-title-0',
				"<qti-modal-feedback>x</qti-item-body>",
				"tts-audio-title-0 <qti-modal-feedback",
				"tts-audio-title-0 <qti-modal-feedback a>\n</qti-item-body>"
			],
			meta: [],
			filters: [
				{ key: "orgId", pattern: "tts-audio-title-0" },
				{ key: "orgId", pattern: "<qti-modal-feedback[^>]*>.*</qti-item-body>" }
			],
			combine: "every"
		}
	},
	{
		name: "rawXml's AND chain with its lookahead row",
		set: {
			titles: [
				'<qti-modal-feedback id="f">x</qti-item-body> tts-audio-title-0',
				"tts-audio-title-0<qti-modal-feedback>x</qti-item-body>",
				"tts-audio-title-0<qti-prompt><qti-modal-feedback>",
				"tts-audio-title-0"
			],
			meta: [],
			filters: [
				{ key: "orgId", pattern: "tts-audio-title-0" },
				{ key: "orgId", pattern: "<qti-modal-feedback[^>]*>.*</qti-item-body>" },
				{ key: "orgId", pattern: "^(?!.*<qti-prompt)" }
			],
			combine: "every"
		}
	},
	{
		name: "rawXml's lookahead row alone, across a newline and under i",
		set: {
			titles: [
				"<qti-item-body>x</qti-item-body>",
				"<qti-item-body><qti-prompt>p</qti-prompt>",
				"<qti-item-body>\n<QTI-PROMPT>",
				"<qti-promp"
			],
			meta: [],
			filters: [{ key: "orgId", pattern: "^(?!.*<qti-prompt)" }],
			combine: "every"
		}
	}
]

/**
 * The largest call TimeBack served of a tests list's ANY: 79 `metadata.orgId~` patterns and one `metadata.authorId~`,
 * UUIDs and organization names, the call a live client makes on every page of its list (QTI-service's request logs, 86
 * days).
 */
const largestCall = {
	orgIds: [
		"cf49acb1-1e67-48c6-8d53-8b3c6a404852",
		"952db03a-fbcc-4dcb-b923-56c7e65ba6b9",
		"aie-elite-prep",
		"all-american-prep",
		"f9f7318b-f23c-402d-ab49-43b9ee30e915",
		"cf311ee2-8702-406f-bb23-2a50a8873e4b",
		"0a4ed27d-908b-4fd0-a587-501e58023bae",
		"049da66e-2403-4c26-9ab6-e42ef77b0fd8",
		"6970ca61-3305-427d-9bea-af6a745401b2",
		"486ef3f2-9aa4-4a60-a1b1-2bef4d10aa30",
		"3f7cae6b-5bf6-45ce-a2f6-6ca1b26dd80b",
		"alphak-8",
		"9372fc96-6e77-4c76-bbf0-872e9d04ab1a",
		"f251f08b-61de-4ffa-8ff3-3e56e1d75a60",
		"dd4909b7-05ff-4efc-b103-24e6f5ac815c",
		"2b31f221-790c-4f36-90a4-158998579b39",
		"7033c6dd-a474-445b-bf86-de0234c8da66",
		"8f905bfc-d4f9-4300-a590-711b72431423",
		"541a71cf-c5ee-443e-8fee-b57f9539ff6a",
		"fbb1ff6a-abc5-45fb-99e8-3f2fb33e6ade",
		"832e1969-e116-4502-b9f8-32a27c4cf1fa",
		"d3265cb0-f6ef-45a6-9184-1c57ae3d54df",
		"7c8c8be9-3969-46a4-a6c0-63193fb0fde2",
		"e38514a0-9090-4bda-bd98-4eb6d9b9757a",
		"2b54e9ad-651e-43d0-87db-32c84bbc065f",
		"f26e8ef2-962d-49c7-8908-dee11c620c0e",
		"6e35838a-eb5d-44be-94ce-c867b9528fb2",
		"5140b6b4-629b-4fc4-80a2-e3c9bd1f74cd",
		"6d5401f4-db1d-4c0a-a20a-4c0750f3b01b",
		"e2c2375d-61d7-4300-9682-bd617c8c95ff",
		"107c3a45-188f-4f38-aa22-cdc82e8b05b1",
		"281f751d-be29-4967-860f-e31f9cbbfdeb",
		"8a3d1da1-f3aa-4be4-83c9-57f63fed3220",
		"443bc662-6db1-4fcb-98e6-cae89567dbda",
		"1f841037-a12a-4abf-a89f-3904fb897444",
		"3ba224ab-682c-4398-af55-178246e2e593",
		"48d7e76b-104b-4aa3-a4c9-32ab254edc18",
		"957bfcdd-d12e-4246-ace2-6d79b9790d95",
		"241016e9-2fbc-4d9b-bd68-e8667ed3f356",
		"8f75e73c-8bc2-47fd-a90c-eb0c2d2ecf70",
		"f16aa5d4-457c-46b0-b0a9-9b11bdc3ea45",
		"a02779a5-e16c-4644-8e7e-bb4a036fb22c",
		"c4193e41-26ef-482a-99f3-6a708e16c97b",
		"a4e89acb-277f-4d26-858b-0ee0e5bffafe",
		"5c133770-c5e0-4085-b8c3-7b630696ec13",
		"be47aac9-3043-410b-a460-bbe86bb9b638",
		"9a5e111e-797b-4569-98f5-0b19dea8d8e1",
		"b5185171-641f-4233-b10f-778096daa97e",
		"7bd74c74-f0e3-4e58-84b5-d1956d518d8a",
		"mock-school-org",
		"modern-samurai-academy",
		"d2350827-3439-4238-b845-3438224b7df0",
		"09d4eced-113a-4ce3-a8e6-8ba3e4685ee9",
		"af710255-219d-494d-baad-5cd267acd945",
		"59d2c41b-249b-4a7d-bf60-297f0b861dfd",
		"37a7f6ae-458c-4296-9e03-f36fc09c5aef",
		"5137cb49-0d87-475d-858b-db4309a49b6b",
		"b25ec77d-86f7-4a0a-8529-a306445a6d60",
		"efb21a2f-b00b-4d3e-9fb7-66b2a481be1e",
		"a616dcba-f2ed-43a8-95c5-1e9c8592f9b7",
		"ff6fc8fd-798e-4ab9-9edc-4a0a02bb6233",
		"PLAYCADEMY",
		"d8a91ca8-13ab-4ba2-81de-9e663956bcb1",
		"703d7301-d8d5-4a26-a8a6-84bc1aeffaa5",
		"7c475cf4-12b4-40ed-8857-dc6e624a5fa1",
		"powerpath-ui-org",
		"a200f67a-5020-4507-9034-0d02c67ee437",
		"superbuilders-ui-org",
		"org_1756938828996",
		"ec708eeb-7bc5-443d-a2c9-f954ade865b1",
		"9fbb6593-9e38-45db-8ed2-3ae103075a3f",
		"the-bennett-school",
		"b47f014a-0a9e-4bec-a8b9-a0ae99b424c0",
		"7661ddaa-d966-49d8-a1aa-252f9aae9540",
		"bcb00d2a-f507-43bd-af85-e94596a5b1f6",
		"7535593b-903e-4b63-8fbf-a959476763bd",
		"7a42c7d7-18af-40d6-88dd-f1a8f3e4b500",
		"e57cb46d-b6b0-4f45-96ed-327441b5d068",
		"6685b6ff-6353-4949-9a6f-508422a66cc1"
	],
	authorId: "3315385d-b60f-4926-85e6-95cdc60972e8"
} as const

/**
 * A case of the order law: a read over a list of more than 32 distinct patterns, each a distinct source, so a test read
 * row by row would recompile each at every row past PostgreSQL's 32 cached regexes; its name and the set case.
 */
export interface OrderCase {
	readonly name: string
	readonly set: PatternSetCase
}

/** The rows an order case stores: more than any list's length, so a node run once per row is no node run per pattern. */
const orderRows = 400

/** A UUID of the order cases' own, `n`'s: distinct for each `n`. */
const orderId = (n: number): string =>
	`c0ffee00-0000-4000-8000-${Str.padStart(12, "0")(n.toString(16))}`

/** An ANY of `count` UUID patterns over orderRows documents' orgIds, every third matching one of them. */
const anyOf = (count: number): PatternSetCase => ({
	titles: Arr.makeBy(orderRows, () => "t"),
	meta: Arr.makeBy(orderRows, (doc) => ({
		doc,
		key: "orgId" as const,
		value: doc % 3 === 0 ? orderId(doc % count) : orderId(count + doc)
	})),
	filters: Array.from({ length: count }, (_, n) => ({
		key: "orgId" as const,
		pattern: orderId(n)
	})),
	combine: "any"
})

/** An EVERY of `count` distinct sources each matching an `a`, over orderRows titles, every other one holding an `a`. */
const everyOf = (count: number): PatternSetCase => ({
	titles: Arr.makeBy(orderRows, (doc) => (doc % 2 === 0 ? "bab" : "bcb")),
	meta: [],
	filters: Array.from({ length: count }, (_, n) => ({ key: "orgId" as const, pattern: `a|z${n}` })),
	combine: "every"
})

/** The largest call TimeBack served (largestCall) over orderRows documents, every fourth an org of its list. */
const largestCallCase: PatternSetCase = {
	titles: Arr.makeBy(orderRows, () => "t"),
	meta: Arr.flatMap(
		Arr.makeBy(orderRows, (doc) => doc),
		(doc) => [
			{
				doc,
				key: "orgId" as const,
				value:
					doc % 4 === 0
						? defined(largestCall.orgIds[doc % largestCall.orgIds.length], "an org of the list")
						: orderId(doc)
			},
			{
				doc,
				key: "authorId" as const,
				value: doc % 50 === 1 ? largestCall.authorId : orderId(orderRows + doc)
			}
		]
	),
	filters: [
		...Arr.map(largestCall.orgIds, (pattern) => ({ key: "orgId" as const, pattern })),
		{ key: "authorId", pattern: largestCall.authorId }
	],
	combine: "any"
}

/** The order law's cases: the largest call, and ANY and EVERY of 33 and 64 patterns. */
export const orderCases: Arr.NonEmptyReadonlyArray<OrderCase> = [
	{ name: "the largest call TimeBack served, 79 orgIds and an authorId", set: largestCallCase },
	{ name: "ANY of 33 patterns", set: anyOf(33) },
	{ name: "ANY of 64 patterns", set: anyOf(64) },
	{ name: "EVERY of 33 patterns", set: everyOf(33) },
	{ name: "EVERY of 64 patterns", set: everyOf(64) },
	{ name: "EVERY clause of 33 by key", set: { ...anyOf(33), combine: "everyKey" } },
	{ name: "EVERY clause of 64 by key", set: { ...anyOf(64), combine: "everyKey" } },
	{
		name: "each clause of 33 with the documents it matches",
		set: { ...anyOf(33), combine: "pairs" }
	},
	{
		name: "each clause of 64 with the documents it matches",
		set: { ...anyOf(64), combine: "pairs" }
	}
]

/**
 * The clauses of a wide call: more than any count a relation of patterns was ever thought to be bounded by. PostgreSQL
 * bounds no list grizzle binds by its rows (a relation parameter is one array a column, `MaxAllocSize` its only
 * limit); upstream bound a filter by none either.
 */
const wideClauses = 1000

/**
 * An EVERY of `count` distinct sources in the ARE's own constructs, upstream's `rawXml~a AND rawXml~b ...`: a POSIX
 * class, `\s`, a lookahead and an alternative of its own, over orderRows titles of which every other holds an `a`,
 * every fourth in upper case, so each source matches exactly the titles holding one.
 */
const everyAreOf = (count: number): PatternSetCase => ({
	titles: Arr.makeBy(orderRows, (doc) => (doc % 4 === 0 ? "bAb" : doc % 2 === 0 ? "b ab" : "bcb")),
	meta: [],
	filters: Array.from({ length: count }, (_, n) => ({
		key: "orgId" as const,
		pattern: `[[:alpha:]]\\s?(?=a)a|z${n}\\S`
	})),
	combine: "every"
})

/** The wide calls: EVERY and ANY of wideClauses patterns, each matched against PostgreSQL's own `~*` (wideOracle). */
export const wideCases: Arr.NonEmptyReadonlyArray<OrderCase> = [
	{ name: `EVERY of ${wideClauses} ARE patterns`, set: everyAreOf(wideClauses) },
	{ name: `ANY of ${wideClauses} patterns`, set: anyOf(wideClauses) }
]

/**
 * Upstream's statement over a wide case, its clauses spelled one by one as its SQL spelled them, each source as
 * written: EVERY, the titles' indexes `title ~* $2 AND title ~* $3 ...` holds of; ANY, the documents some metadata
 * value of a clause's key holds `value ~* $n` of, `OR` over the clauses. Its params, in order.
 */
export const wideOracle = (
	c: PatternSetCase
): { readonly sql: string; readonly params: ReadonlyArray<unknown> } => {
	switch (c.combine) {
		case "every":
			return {
				sql: `SELECT (i - 1)::int FROM unnest($1::text[]) WITH ORDINALITY AS t(title, i) WHERE ${Arr.map(c.filters, (_, at) => `title ~* $${at + 2}::text`).join(" AND ")} ORDER BY i`,
				params: [c.titles, ...Arr.map(c.filters, (f) => f.pattern)]
			}
		case "any":
			return {
				sql: `SELECT DISTINCT doc FROM unnest($1::int[], $2::text[], $3::text[]) AS m(doc, key, value) WHERE ${Arr.map(c.filters, (_, at) => `(key = $${2 * at + 4}::text AND value ~* $${2 * at + 5}::text)`).join(" OR ")} ORDER BY doc`,
				params: [
					Arr.map(c.meta, (m) => m.doc),
					Arr.map(c.meta, (m) => m.key),
					Arr.map(c.meta, (m) => m.value),
					...Arr.flatMap(c.filters, (f) => [f.key, f.pattern])
				]
			}
		case "everyKey":
		case "pairs":
			return assert.fail(`a wide case is EVERY or ANY: ${c.combine}`)
	}
}

/** The read an order case calls, its program as the fixture's login serves it. */
export const orderRead = (c: PatternSetCase): unknown =>
	({ any: anyFilter, every: everyFilter, everyKey: everyClause, pairs: orgClauses })[c.combine]

/** The params an order case's call binds, each source as the ARE its admission binds (AdmittedCallPattern). */
export const orderParams = (c: PatternSetCase): Readonly<Record<string, unknown>> =>
	setParams(c, (source) => {
		const admitted = AdmittedCallPattern.admit(source, "isu")
		return admitted.ok
			? admitted.value.are
			: assert.fail(`an order case's source is admitted: ${source}`)
	})
