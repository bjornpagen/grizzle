/**
 * A pattern's source is read by grizzle's grammar where the TypeScript API writes it (packages/schema/src/
 * pattern-source.ts), the description reader's own (Grizzle.Regex.Ir's parseRegex, read under either flag at Desc's
 * PatternSource): every source the reader takes is taken, every one it refuses is refused at the same code-point offset
 * and length for the same reason, and `g.regexOf` of a refused source carries GZ0208 at its call, so no description
 * holds a source its reader refuses.
 *
 * Oracle: the specification, Grizzle.Regex.Ir's lexer and parser, each case's fault read off its clauses by hand.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { type PatternReason, readSource } from "@bjornpagen/grizzle-schema/pattern-source"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"

type Expected = Readonly<{
	source: string
	refused: readonly [number, number, PatternReason] | "source"
}>

const cases: readonly [Expected, ...Array<Expected>] = [
	{ source: "^[a-z]{2,3}$", refused: "source" },
	{ source: "^(?:[A-Za-z0-9+/]{4})*$", refused: "source" },
	{ source: "a|b|", refused: "source" },
	{ source: "[]", refused: "source" },
	{ source: "[a-]", refused: "source" },
	{ source: "[\\b\\-]", refused: "source" },
	{ source: "\\u{1F600}\\uD83D\\uDE00", refused: "source" },
	{ source: "\\cJ\\x41\\/", refused: "source" },
	{ source: "(a)", refused: "source" },
	{ source: "a(?=b)", refused: [1, 3, "Lookahead"] },
	{ source: "a(?!b)", refused: [1, 3, "Lookahead"] },
	{ source: "(?<=a)b", refused: [0, 4, "Lookbehind"] },
	{ source: "(?<n>a)", refused: [0, 3, "NamedGroup"] },
	{ source: "(?i)a", refused: [0, 3, "InlineModifiers"] },
	{ source: "(?x)", refused: [0, 2, "InvalidGroup"] },
	{ source: "a+?", refused: [1, 2, "LazyQuantifier"] },
	{ source: "a{2,3}?", refused: [1, 6, "LazyQuantifier"] },
	{ source: "*a", refused: [0, 1, "NothingToRepeat"] },
	{ source: "^*", refused: [1, 1, "NothingToRepeat"] },
	{ source: "a**", refused: [2, 1, "NothingToRepeat"] },
	{ source: "(ab", refused: [0, 1, "UnterminatedGroup"] },
	{ source: "a(b(c)", refused: [1, 1, "UnterminatedGroup"] },
	{ source: "ab)", refused: [2, 1, "UnmatchedClose"] },
	{ source: "[ab", refused: [0, 1, "UnterminatedClass"] },
	{ source: "[z-a]", refused: [1, 3, "ClassRangeOutOfOrder"] },
	{ source: "[\\d-z]", refused: [1, 4, "ClassRangeOfSet"] },
	{ source: "a{", refused: [1, 1, "IncompleteQuantifier"] },
	{ source: "a{3,1}", refused: [1, 5, "QuantifierOutOfOrder"] },
	{ source: "a{1,", refused: [1, 1, "IncompleteQuantifier"] },
	{ source: "a}", refused: [1, 1, "LoneBracket"] },
	{ source: "a]", refused: [1, 1, "LoneBracket"] },
	{ source: "a\\", refused: [1, 1, "TrailingBackslash"] },
	{ source: "\\q", refused: [0, 2, "InvalidEscape"] },
	{ source: "\\u{110000}", refused: [0, 3, "InvalidUnicodeEscape"] },
	{ source: "\\u12", refused: [0, 2, "InvalidUnicodeEscape"] },
	{ source: "\\uD83Dx", refused: [0, 2, "LoneSurrogate"] },
	{ source: "\\xG1", refused: [0, 2, "InvalidHexEscape"] },
	{ source: "\\c1", refused: [0, 2, "InvalidControlEscape"] },
	{ source: "\\0", refused: [0, 2, "NulCharacter"] },
	{ source: "\\01", refused: [0, 2, "InvalidEscape"] },
	{ source: "\\1", refused: [0, 2, "Backreference"] },
	{ source: "\\k<n>", refused: [0, 2, "NamedBackreference"] },
	{ source: "\\p{L}", refused: [0, 2, "PropertyEscape"] },
	{ source: "a\\sb", refused: [1, 2, "WhitespaceClass"] },
	{ source: "\\bword", refused: [0, 2, "WordBoundary"] },
	// The lexer reads the whole source first: a lexical fault after a parse fault is the one refused.
	{ source: ")\\s", refused: [1, 2, "WhitespaceClass"] }
]

export const patternSourcesReadAsTheEngineReadsThem = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Expected) =>
			Effect.sync(() => {
				const read = readSource(c.source)
				const actual: Expected["refused"] =
					read.kind === "source"
						? "source"
						: [read.fault.offset, read.fault.span, read.fault.reason]
				assert.deepEqual(
					actual,
					c.refused,
					`${JSON.stringify(c.source)}: ${JSON.stringify(c.refused)}`
				)
				const refusals = Arr.map(g.regexOf(c.source).refusals, (r) => r.code)
				assert.deepEqual(
					refusals,
					c.refused === "source" ? [] : ["GZ0208"],
					`g.regexOf(${JSON.stringify(c.source)})`
				)
			}),
		oracle: { kind: "specification", name: "Grizzle.Regex.Ir's lexer and parser (parseRegex)" },
		box: "every reason a source is refused, at its offset and length, sources of every construct the grammar takes, and a lexical fault after a parse fault",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/pattern-source.ts",
				original: 'if (m === "=" || m === "!") return fault(offset, 3, "Lookahead")',
				replacement: 'if (m === "=") return fault(offset, 3, "Lookahead")',
				why: "A negative lookahead read as a group: a source the engine's reader refuses written into the description."
			},
			{
				file: "packages/schema/src/pattern-source.ts",
				original: "if (t.lazy) return",
				replacement: "if (false) return",
				why: "A lazy quantifier taken: a source the engine's reader refuses written into the description."
			},
			{
				file: "packages/schema/src/index.ts",
				original: 'refusals: read.kind === "refused" ?',
				replacement: 'refusals: read.kind === "nothing" ?',
				why: "A source outside the grammar written with no refusal: the engine's reader refuses the whole description."
			}
		]
	}
)
