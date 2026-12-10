/** What the properties of text.test.ts read: its spaces, models and helpers. */

import * as Engine from "@bjornpagen/grizzle-text/base/result"
import { parsePattern } from "@bjornpagen/grizzle-text/regex/parse"
import { assert, assertNot, defined } from "@bjornpagen/testing/assert"
import {
	aimed,
	type Aimed,
	array,
	boolean,
	element,
	type Gen,
	int,
	map,
	uniqueKeys,
	weighted,
	steeredAt,
	type Steered
} from "@bjornpagen/testing/gen"
import { Array as Arr, Formatter, Option, Order, String as Str, Record as Rec } from "effect"
import type { CompileError } from "#compiler/core/errors.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import type { ExprDesc } from "#compiler/ir/desc.ts"
import { predicateTable, type ScalarExpr } from "#compiler/ir/expr.ts"
import type { PatternValue } from "#compiler/ir/pattern.ts"
import {
	compiledExpr,
	sqlNull,
	noParamLeaf,
	noValueLeaf
} from "#compiler/scalar/compute/evaluate.ts"
import { matchAre, matchPattern } from "#compiler/scalar/regex/admit.ts"
import { ProgramPatterns, tablePatterns } from "#compiler/scalar/regex/patterns.ts"
import type { HostValue } from "#compiler/scalar/values/identity.ts"
import { refusalLoc, succeeded } from "#test/support/assert.ts"
import { spelled } from "#test/support/fixtures/ir/scalar.ts"
import type { ModelValue } from "#test/support/oracle/evaluate/catalog.ts"
import { evaluate } from "#test/support/oracle/evaluate/catalog.ts"
import { patternMember } from "#test/support/oracle/reference/evaluate.ts"
import { type LeafBinding, testPg } from "#test/support/unit/compute/support.ts"
import {
	admittedPatternOver,
	families,
	type Family,
	type FiniteLanguage,
	finiteLanguageOver,
	mostFiniteMembers,
	patternOver,
	stringsOver
} from "#test/support/unit/text/generators.ts"

export const textColumn: LeafBinding = { kind: "column", type: testPg.text.scalar }

/** A text whose pattern bounds its bytes, which a query's `~` reads (lower.ts regexReadable). */
export const boundedColumn: LeafBinding = {
	kind: "column",
	type: testPg.regex("^.{0,64}$", "su").scalar
}

export const boolColumn: LeafBinding = { kind: "column", type: testPg.boolean.scalar }

/** A case's text values and its condition, by the column each binds: values the host and the reference hold alike. */
export type Row = ReadonlyMap<string, string | boolean>

/** A lowered predicate's value over a row, on the host and by the reference evaluator. */
export const values = (
	root: ScalarExpr,
	row: Row
): { readonly host: HostValue; readonly reference: ModelValue } => {
	const table = predicateTable(root)
	const host = succeeded(
		Engine.mapError(
			compiledExpr(table)(
				{
					value: noValueLeaf,
					column: (ref) => row.get(ref.name),
					closed: () => undefined,
					param: noParamLeaf
				},
				ProgramPatterns.of(tablePatterns(table))
			),
			(stop) => new Error(Formatter.format(stop))
		),
		"the host evaluates it"
	)
	assertNot(host, sqlNull, "the host's value is a value, no operand being NULL")
	const reference = evaluate(root, {
		kind: "row",
		column: (ref) => row.get(ref.name),
		param: () => undefined,
		regexMember: patternMember
	})
	if (reference._tag !== "Success") {
		return assert.fail(`the reference evaluates it: ${Formatter.format(reference.failure)}`)
	}
	return { host, reference: reference.success }
}

export const variable = (name: string): ExprDesc => ({ kind: "var", var: name })

export const text = (value: string): ExprDesc => ({ kind: "literal", value })

/** A Text.matches pattern literal: its pattern value. */
export const patternLiteral = (value: PatternValue): ExprDesc => ({ kind: "literal", value })

/** The pattern literal of `spelling`, admitted (spelled). */
const pattern = (spelling: string): ExprDesc => patternLiteral(spelled(spelling))

export const computeDesc = (
	fn: "matches" | "concat" | "startsWith" | "endsWith" | "contains",
	...args: ReadonlyArray<ExprDesc>
): ExprDesc => ({ kind: "compute", fn, args })

/** The node a lowered matches is: the op its lowering emits, its patterns beside its operands. */
export const matchNode = (root: ScalarExpr) => {
	if (root.kind !== "op" || !("patterns" in root)) {
		return assert.fail(`a matches node, not ${root.kind}`)
	}
	return root
}

/** One case of the matches search: a family, its one or two patterns, the batch, and the condition's value. */
interface MatchCase {
	readonly family: number
	readonly sources: Arr.NonEmptyReadonlyArray<string>
	readonly strings: ReadonlyArray<string>
	readonly pick: boolean
}

export type MatchFeature = "match" | "no match" | "dictionary of two" | "the empty language"

/** Code point order, by the code points themselves. */
const byCodePoints: Order.Order<string> = Order.mapInput(
	Order.Array(Order.Number),
	(text: string) =>
		Arr.map(Arr.fromIterable(text), (c) =>
			defined(Option.getOrUndefined(Str.codePointAt(0)(c)), "a code point")
		)
)

/**
 * The order a pattern table keeps its values in, as the specification states it: by their language's key, then by
 * their spelling, each in code point order.
 */
const byLanguage: Order.Order<PatternValue> = Order.combine(
	Order.mapInput(byCodePoints, (p: PatternValue) => p.pattern),
	Order.mapInput(byCodePoints, (p: PatternValue) => p.spelling)
)

/** The values a pattern table holds of `values`: each spelling once, by language (byLanguage). */
export const tableOf = (
	values: Arr.NonEmptyReadonlyArray<PatternValue>
): ReadonlyArray<PatternValue> =>
	Arr.sort(
		Arr.dedupeWith(values, (a, b) => a.spelling === b.spelling),
		byLanguage
	)

/** Code points either side of the surrogates, where UTF-16 code unit order and code point order part. */
const orderEdge = [0xd7ff, 0xe000, 0xffff, 0x10000, 0x10ffff] as const

const matchCase: Gen<MatchCase> = (source) => {
	const fi = source.draw(int(0, families.length - 1))
	const family: Family = defined(families[fi], "a family")
	const body: Gen<string> = weighted([
		[
			1,
			map(
				element(
					Arr.isReadonlyArrayNonEmpty(family.patterns) ? family.patterns : [["^$", "u"] as const]
				),
				([s]) => s
			)
		],
		[2, patternOver(family.alphabet)]
	])
	/** A body led by an optional edge code point, which matches what the body matches. */
	const led: Gen<string> = (s) =>
		`${String.fromCodePoint(s.draw(element(orderEdge)))}?${s.draw(body)}`
	const pattern: Gen<string> = weighted([
		[1, body],
		[1, led]
	])
	const first = source.draw(pattern)
	const second = source.draw(boolean) ? [source.draw(pattern)] : []
	return {
		family: fi,
		sources: [first, ...second],
		strings: source.draw(array(stringsOver(element(family.alphabet), 8), { min: 1, max: 24 })),
		pick: source.draw(boolean)
	}
}

/**
 * The pattern a case states of its sources' pattern values: its literal, or a conditional over the condition column
 * choosing between two.
 */
export const casePattern = (values: Arr.NonEmptyReadonlyArray<PatternValue>): ExprDesc => {
	const [first, second] = values
	return second === undefined
		? patternLiteral(first)
		: {
				kind: "cond",
				pred: variable("p"),
				onTrue: patternLiteral(first),
				onFalse: patternLiteral(second)
			}
}

/**
 * A pair of texts: whether the first begins with the second, ends with it or holds it between two texts by construction,
 * or a drawn pair.
 */
interface Affix {
	readonly kind: "prefix" | "suffix" | "infix" | "drawn"
	readonly whole: string
	readonly part: string
	readonly rest: string
}

/** Code points that split a surrogate pair's halves from the BMP's highest, where UTF-16 order and code points part. */
const alphabet = [0x61, 0x62, 0xffff, 0x1f600, 0x1f601, 0x10ffff] as const

const affixText = stringsOver(element(alphabet), 4)

const affix: Gen<Affix> = (source) => {
	const kind = source.draw(element(["prefix", "suffix", "infix", "drawn"] as const))
	const part = source.draw(affixText)
	const rest = source.draw(affixText)
	const whole =
		kind === "prefix"
			? `${part}${rest}`
			: kind === "suffix"
				? `${rest}${part}`
				: kind === "infix"
					? `${rest}${part}${source.draw(affixText)}`
					: source.draw(affixText)
	return { kind, whole, part, rest }
}

export type AffixFeature =
	| "prefix held"
	| "suffix held"
	| "prefix refused"
	| "suffix refused"
	| "containment held"
	| "containment refused"
	| "equation held"
	| "equation refused"

/** Whether a pattern under the flags u is the empty language: it parses, and no admitted text matches it (ir.ts never). */
export const emptyLanguage = (source: string): boolean => {
	const parsed = parsePattern(source, "u")
	return parsed.ok && parsed.value.kind === "never"
}

/** A fault planted in a valid text term, one for each refusal of the text terms. */
export type Fault =
	| "a pattern past the compile space"
	| "a construct outside the grammar"
	| "a malformed pattern"
	| "a pattern value of another spelling's key"
	| "a pattern no text matches"
	| "a column as the pattern"
	| "a parameter as the pattern"
	| "a computed pattern"
	| "a subject that is no text"
	| "an unbounded subject in a query"
	| "concat in a query"
	| "a literal past the compile space at the builder"
	| "a literal outside a match guard's language"

const faults: Arr.NonEmptyReadonlyArray<Fault> = [
	"a pattern past the compile space",
	"a construct outside the grammar",
	"a malformed pattern",
	"a pattern value of another spelling's key",
	"a pattern no text matches",
	"a column as the pattern",
	"a parameter as the pattern",
	"a computed pattern",
	"a subject that is no text",
	"an unbounded subject in a query",
	"concat in a query",
	"a literal past the compile space at the builder",
	"a literal outside a match guard's language"
]

/**
 * Constructs ECMAScript reads and the admitted grammar does not, and syntax errors, each refused at its own first
 * code point wherever it is planted: the dictionaries of the parser's two refusals.
 */
const outsideGrammar = [
	"(?=x)",
	"(?!x)",
	"(?<=x)",
	"(?<!x)",
	"\\b",
	"\\B",
	"\\s",
	"\\S",
	"\\p{L}",
	"(?<n>x)",
	"(?i:x)",
	"\\0"
] as const

const malformed = ["(", ")", "["] as const

/** How a planted pattern is left with no member: a code point after its end, one before its start, an empty class. */
type Emptying = "a code point after the end" | "a code point before the start" | "an empty class"

/**
 * Where a literal pattern is read: a match's (`Text.matches`), or a guard's (`Logic.when`), which reads the same
 * pattern and states its refusal one level below its own.
 */
type Site = "matches" | "when"

/**
 * A valid term and the fault planted in it: a pattern str.regex admits under the flags u over a family's alphabet, a
 * finite language of that alphabet a guard reads, the site and mode the term is lowered in, and the parts a fault
 * is built from, two of the family's code points and a count of copies whose pattern passes regexMaxDepth.
 */
interface Planted {
	readonly fault: Fault
	readonly site: Site
	readonly mode: "check" | "query"
	readonly pattern: string
	readonly language: FiniteLanguage
	readonly point: number
	readonly other: number
	readonly copies: number
	readonly construct: string
	readonly emptying: Emptying
}

/** The planted case of `fault` over a family's alphabet, the rest of its parts drawn. */
const plantedOver =
	(alphabet: Arr.NonEmptyReadonlyArray<number>, fault: Fault): Gen<Planted> =>
	(source) => ({
		fault,
		site: source.draw(element<Site>(["matches", "when"])),
		mode: source.draw(element(["check", "query"] as const)),
		pattern: source.draw(admittedPatternOver(alphabet)),
		language: source.draw(finiteLanguageOver(alphabet, mostFiniteMembers)),
		point: source.draw(element(alphabet)),
		other: source.draw(element(alphabet)),
		copies: source.draw(int(17, 24)),
		construct: source.draw(
			fault === "a malformed pattern" ? element(malformed) : element(outsideGrammar)
		),
		emptying: source.draw(
			element<Emptying>([
				"a code point after the end",
				"a code point before the start",
				"an empty class"
			])
		)
	})

const plantedGen: Gen<Planted> = (source) => {
	const { alphabet } = source.draw(element(families))
	return source.draw(plantedOver(alphabet, source.draw(element(faults))))
}

/** The planted case of `fault`, over a drawn family's alphabet. */
const plantedAt =
	(fault: Fault): Gen<Planted> =>
	(source) =>
		source.draw(plantedOver(source.draw(element(families)).alphabet, fault))

/**
 * The planted faults' space: plantedGen, and a steered case whose turn aims at a pending fault planted with it
 * (plantedAt), which the property notes on every draw, so the steered phase reaches every situation in at most as many
 * cases as there are.
 */
export const plantedSpace: Aimed<Planted, Fault> = aimed(plantedGen, {
	"a pattern past the compile space": plantedAt("a pattern past the compile space"),
	"a construct outside the grammar": plantedAt("a construct outside the grammar"),
	"a malformed pattern": plantedAt("a malformed pattern"),
	"a pattern value of another spelling's key": plantedAt(
		"a pattern value of another spelling's key"
	),
	"a pattern no text matches": plantedAt("a pattern no text matches"),
	"a column as the pattern": plantedAt("a column as the pattern"),
	"a parameter as the pattern": plantedAt("a parameter as the pattern"),
	"a computed pattern": plantedAt("a computed pattern"),
	"a subject that is no text": plantedAt("a subject that is no text"),
	"an unbounded subject in a query": plantedAt("an unbounded subject in a query"),
	"concat in a query": plantedAt("concat in a query"),
	"a literal past the compile space at the builder": plantedAt(
		"a literal past the compile space at the builder"
	),
	"a literal outside a match guard's language": plantedAt(
		"a literal outside a match guard's language"
	)
})

export const vars: Readonly<Record<string, LeafBinding>> = {
	v: textColumn,
	w: textColumn,
	b: boundedColumn,
	n: { kind: "column", type: testPg.integer.scalar }
}

/** A code point as its braced escape, which means itself inside a class and out. */
export const escaped = (c: number): string => `\\u{${c.toString(16)}}`

/** The path of a refusal of a term lowered at the test's root. */
export const pathOf = (error: CompileError): ReadonlyArray<string | number> =>
	refusalLoc(error).path

export type Spelling =
	| "a literal's ARE"
	| "a conditional of one value"
	| "a conditional of two values"

/** A matches pattern, a literal or a conditional over the condition column, and the sources its literals state. */
interface PatternSpelling {
	readonly desc: ExprDesc
	readonly sources: Arr.NonEmptyReadonlyArray<string>
}

/** A pattern over `pool`: one of its sources, or within `depth` conditionals, a conditional between two such. */
const spellingOver = (
	pool: Arr.NonEmptyReadonlyArray<string>,
	depth: number
): Gen<PatternSpelling> => {
	const literal = map(element(pool), (s): PatternSpelling => ({ desc: pattern(s), sources: [s] }))
	if (depth === 0) {
		return literal
	}
	const inner = spellingOver(pool, depth - 1)
	return weighted<PatternSpelling>([
		[1, literal],
		[
			1,
			(source) => {
				const onTrue = source.draw(inner)
				const onFalse = source.draw(inner)
				return {
					desc: { kind: "cond", pred: variable("p"), onTrue: onTrue.desc, onFalse: onFalse.desc },
					sources: [...onTrue.sources, ...onFalse.sources]
				}
			}
		]
	])
}

/** A pattern over one admitted pattern or two distinct ones, two conditionals deep at most. */
const spellingGen: Gen<PatternSpelling> = (source) => {
	const { alphabet } = source.draw(element(families))
	const [first, ...rest] = source.draw(
		uniqueKeys(admittedPatternOver(alphabet), { min: 1, max: 2 })
	)
	return source.draw(spellingOver([defined(first, "an admitted pattern"), ...rest], 2))
}

/** The ARE str.regex prints for an admitted pattern. */
export const areOf = (source: string): string =>
	matchAre(succeeded(matchPattern(source, SourceLoc("pattern", []))).spelling)

/**
 * A matches case of one literal pattern or two, `a` or `a` and `b`, over the first family, its batch the texts
 * `strings`: an ASCII letter is admitted and matches itself and no other letter.
 */
const letterCase = (
	sources: Arr.NonEmptyReadonlyArray<string>,
	strings: Arr.NonEmptyReadonlyArray<string>
): Gen<MatchCase> => map(boolean, (pick): MatchCase => ({ family: 0, sources, strings, pick }))

/**
 * Each situation of the matches property beside the case that reaches it on every draw: a letter's pattern over that
 * letter, and over another; a dictionary of two letters; and an anchor between two letters, `a^b`, whose language holds
 * no text. The situations are read off it, so none lacks its aim.
 */
const matchAims = {
	match: letterCase(["a"], ["a"]),
	"no match": letterCase(["a"], ["b"]),
	"dictionary of two": letterCase(["a", "b"], ["a", "b"]),
	"the empty language": letterCase(["a^b"], ["a", "ab"])
} as const satisfies { readonly [S in MatchFeature]?: Gen<MatchCase> }

/** The matches property's situations, one per aim. */
export const matchSituations: ReadonlyArray<MatchFeature> = Rec.keys(matchAims)

/**
 * The matches property's space: matchCase, and a steered case whose turn aims at a pending situation drawn at it
 * (matchAims), so the steered phase reaches every situation in at most as many cases as there are.
 */
export const matchSpace: Steered<MatchCase, MatchFeature> = steeredAt(matchCase, matchAims)

/** A text built to begin or to end with a drawn part, which holds it, and is the part's concatenation with the rest. */
const builtAffix =
	(kind: "prefix" | "suffix"): Gen<Affix> =>
	(source) => {
		const part = source.draw(affixText)
		const rest = source.draw(affixText)
		return { kind, whole: kind === "prefix" ? `${part}${rest}` : `${rest}${part}`, part, rest }
	}

/**
 * The empty text against a part of at least one code point: it neither begins nor ends with the part, holds it, nor is
 * its concatenation with the rest.
 */
const emptyAgainstPart: Gen<Affix> = (source) => ({
	kind: "drawn",
	whole: "",
	part: `${String.fromCodePoint(source.draw(element(alphabet)))}${source.draw(affixText)}`,
	rest: source.draw(affixText)
})

/**
 * Each situation of the affix property beside the case that reaches it on every draw: a text built from its part,
 * which begins, ends with or holds it, and the empty text, which holds no part of a code point; the situations are read
 * off it, so none lacks its aim.
 */
const affixAims = {
	"prefix held": builtAffix("prefix"),
	"suffix held": builtAffix("suffix"),
	"prefix refused": emptyAgainstPart,
	"suffix refused": emptyAgainstPart,
	"containment held": builtAffix("prefix"),
	"containment refused": emptyAgainstPart,
	"equation held": builtAffix("prefix"),
	"equation refused": emptyAgainstPart
} as const satisfies { readonly [S in AffixFeature]?: Gen<Affix> }

/** The affix property's situations, one per aim. */
export const affixSituations: ReadonlyArray<AffixFeature> = Rec.keys(affixAims)

/**
 * The affix property's space: affix, and a steered case whose turn aims at a pending situation drawn at it (affixAims),
 * so the steered phase reaches every situation in at most as many cases as there are.
 */
export const affixSpace: Steered<Affix, AffixFeature> = steeredAt(affix, affixAims)

/** A literal pattern of `source`, and a conditional between two literals of `first` and `second`. */
const literalSpelling = (source: string): PatternSpelling => ({
	desc: pattern(source),
	sources: [source]
})

const condSpelling = (first: string, second: string): PatternSpelling => ({
	desc: { kind: "cond", pred: variable("p"), onTrue: pattern(first), onFalse: pattern(second) },
	sources: [first, second]
})

/** Two distinct admitted patterns over a drawn family's alphabet. */
const twoPatterns: Gen<readonly [string, string]> = (source) => {
	const { alphabet } = source.draw(element(families))
	const [first, second] = source.draw(uniqueKeys(admittedPatternOver(alphabet), { min: 2, max: 2 }))
	return [
		defined(first, "an admitted pattern"),
		defined(second, "a second admitted pattern")
	] as const
}

/**
 * Each situation of the spelling property beside the case that reaches it on every draw: a literal, a conditional of
 * one pattern in both arms, and a conditional of two distinct patterns; the situations are read off it, so none lacks
 * its aim.
 */
const spellingAims = {
	"a literal's ARE": map(twoPatterns, ([first]) => literalSpelling(first)),
	"a conditional of one value": map(twoPatterns, ([first]) => condSpelling(first, first)),
	"a conditional of two values": map(twoPatterns, ([first, second]) => condSpelling(first, second))
} as const satisfies { readonly [S in Spelling]?: Gen<PatternSpelling> }

/** The spelling property's situations, one per aim. */
export const spellingSituations: ReadonlyArray<Spelling> = Rec.keys(spellingAims)

/**
 * The spelling property's space: spellingGen, and a steered case whose turn aims at a pending situation drawn at it
 * (spellingAims), so the steered phase reaches every situation in at most as many cases as there are.
 */
export const spellingSpace: Steered<PatternSpelling, Spelling> = steeredAt(
	spellingGen,
	spellingAims
)
