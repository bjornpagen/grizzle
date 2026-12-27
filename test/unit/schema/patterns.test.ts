/**
 * A caller pattern as the description holds it: `g.pattern(...flags)` is the type `{ kind: "pattern", flags }`, its
 * flags a set of `i` and `s` in canonical order, the type of a scalar parameter or of a relation parameter's attribute;
 * `g.matches(text, p)` is the compute `matches` over the text and the pattern; a literal (`.of(source)`) is a typed
 * literal of the pattern type. A flag stated twice, and a literal restating its flags (an ARE director `***` or
 * embedded options `(?`), are refused where they are built (GZ0102).
 *
 * Oracle: the specification, desc.ts's Type `pattern` and MatchFlag, and index.ts's g.pattern and g.matches.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { repoRoot } from "#test/support/files.ts"

const Doc = g.relation("PatternDoc", { id: g.int8, title: g.str.any }, (d) => [d.id])
const L = g.schema("Patterns", [Doc], [])

const describe = (value: unknown) =>
	descOf(repoRoot, [
		{ module: "patterns.schema.ts", export: "L", value: L },
		{ module: "patterns.schema.ts", export: "read", value }
	])

const refusedCases = ["a flag twice", "embedded options", "a director"] as const
type RefusedCase = (typeof refusedCases)[number]

const refusedReads: Readonly<Record<RefusedCase, () => unknown>> = {
	"a flag twice": () =>
		g
			.query("titled", L)
			.params({ like: g.pattern("i", "i") })
			.rule((r, p) => {
				const { d } = r.vars({ d: Doc })
				return r
					.atom(Doc, { id: d.id, title: d.title })
					.select(g.matches(d.title, p.like))
					.project({ id: d.id })
			}),
	"embedded options": () =>
		g.query("titled", L).rule((r) => {
			const { d } = r.vars({ d: Doc })
			return r
				.atom(Doc, { id: d.id, title: d.title })
				.select(g.matches(d.title, g.pattern().of("(?i)abc")))
				.project({ id: d.id })
		}),
	"a director": () =>
		g.query("titled", L).rule((r) => {
			const { d } = r.vars({ d: Doc })
			return r
				.atom(Doc, { id: d.id, title: d.title })
				.select(g.matches(d.title, g.pattern().of("***=a.b")))
				.project({ id: d.id })
		})
}

export const aSharedComputedPatternRefusalIsReportedOnce = property.exhaust(
	finite((source) =>
		source.draw(element(["an unclosed character class shared across relation, query and update"]))
	),
	{
		needs: {},
		situations: [],
		check: () => () =>
			Effect.sync(() => {
				const word = g.str.matchingWithin(g.regexOf(Str.concat("^[a-z", "+$")), 64)
				const Word = g.relation("Word", { id: g.int8, word }, (w) => [w.id])
				const Words = g.schema("Words", [Word], [])
				const words = g
					.query("words", Words)
					.scans(Word)
					.rule((r) => {
						const { w } = r.vars({ w: Word })
						return r.atom(Word, { id: w.id, word: w.word }).project({ id: w.id, word: w.word })
					})
				const put = g.updateProgram(
					"put",
					Words,
					g.call,
					g
						.transition(Words)
						.params({ words: g.tuplesOf(Word) })
						.changes((u, p) => [u.insert(Word, p.words)]),
					[],
					[],
					() => []
				)
				const described = descOf(repoRoot, [
					{ module: "words.schema.ts", export: "Word", value: Word },
					{ module: "words.schema.ts", export: "Words", value: Words },
					{ module: "words.schema.ts", export: "words", value: words },
					{ module: "words.schema.ts", export: "put", value: put }
				])
				assert.ok(described.kind === "refused", "the unclosed class is refused")
				assert.deepEqual(
					Arr.map(described.refusals, (r) => r.code),
					["GZ0208"],
					"the shared g.regexOf refusal is emitted once, not duplicated per use site"
				)
			}),
		oracle: {
			kind: "specification",
			name: "index.ts regexOf: an unreadable computed source is refused GZ0208 once at its call"
		},
		box: "one unreadable g.regexOf FieldType shared across a relation, query and tuplesOf update program",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/desc-of.ts",
				original: "refusals: uniqueLocated(root, refusals)",
				replacement: "refusals: refusals.map((r) => located(root, r))",
				why: "A shared FieldType refusal is duplicated across every declaration referencing it."
			}
		]
	}
)

export const aPatternRestatingItsFlagsIsRefused = property.exhaust(
	finite((source) => source.draw(element(refusedCases))),
	{
		needs: {},
		situations: [],
		check: () => (c: RefusedCase) =>
			Effect.sync(() => {
				const described = describe(refusedReads[c]())
				assert.ok(described.kind === "refused", `${c} is refused`)
				assert.ok(
					Arr.some(described.refusals, (r) => r.code === "GZ0102"),
					`${c} is refused as an invalid value (GZ0102)`
				)
			}),
		oracle: {
			kind: "specification",
			name: "g.pattern: its flags a set; a source beginning *** or (? refused"
		},
		box: "a flag twice, a source of embedded options, a source of a director",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/index.ts",
				original: "\t\tnew Set(flags).size !== flags.length,\n",
				replacement: "\t\tfalse,\n",
				why: "A flag stated twice is taken."
			},
			{
				file: "packages/schema/src/index.ts",
				original: 'source.startsWith("***") || source.startsWith("(?")',
				replacement: 'source.startsWith("***")',
				why: "A source of embedded options restates its flags unrefused."
			},
			{
				file: "packages/schema/src/index.ts",
				original: 'source.startsWith("***") || source.startsWith("(?")',
				replacement: 'source.startsWith("(?")',
				why: "A source of a director restates its flags unrefused."
			}
		]
	}
)
