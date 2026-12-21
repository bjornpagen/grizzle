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
import type * as D from "@bjornpagen/grizzle-schema/desc"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import { repoRoot } from "#test/support/files.ts"

const Doc = g.relation("PatternDoc", { id: g.int8, title: g.str.any }, (d) => [d.id])
const L = g.schema("Patterns", [Doc], [])

const describe = (value: unknown) =>
	descOf(repoRoot, [
		{ module: "patterns.schema.ts", export: "L", value: L },
		{ module: "patterns.schema.ts", export: "read", value }
	])

/** The one query a description holds. */
const queryOf = (value: unknown): D.Query => {
	const described = describe(value)
	assert.ok(described.kind !== "refused", "the read is described")
	const input = Option.getOrElse(Arr.head(described.inputs), () => assert.fail("one installation"))
	const layer = Option.getOrElse(Arr.head(input.description.schemas), () =>
		assert.fail("the layer")
	)
	return Option.getOrElse(Arr.head(layer.queries), () => assert.fail("the query"))
}

/** The matches of a query's one rule's selection, each its subject and pattern as the test reads them. */
const matchesOf = (q: D.Query): ReadonlyArray<readonly [string, string]> => {
	assert.ok(q.body.kind === "rules", "the read is one rule")
	const shown = (e: D.Expr): string =>
		e.kind === "attribute"
			? `atom ${e.atom}.${e.attribute}`
			: e.kind === "param"
				? `param ${e.name}`
				: e.kind === "literal" && e.value.kind === "typed" && e.value.type.kind === "pattern"
					? `pattern [${Arr.join(e.value.type.flags, "")}] ${e.value.text}`
					: `<${e.kind}>`
	const walk = (e: D.Expr): ReadonlyArray<readonly [string, string]> =>
		e.kind === "compute" && e.fn === "matches"
			? [[shown(e.args[0] ?? e), shown(e.args[1] ?? e)]]
			: e.kind === "and" || e.kind === "or"
				? Arr.flatMap(e.args, walk)
				: []
	return Arr.flatMap(q.body.arms[0].selection, walk)
}

const cases = ["scalar parameter", "relation parameter attribute", "literal"] as const
type Case = (typeof cases)[number]

const reads: Readonly<Record<Case, () => unknown>> = {
	"scalar parameter": () =>
		g
			.query("titled", L)
			.params({ like: g.pattern("s", "i") })
			.rule((r, p) => {
				const { d } = r.vars({ d: Doc })
				return r
					.atom(Doc, { id: d.id, title: d.title })
					.select(g.matches(d.title, p.like))
					.project({ id: d.id })
			}),
	"relation parameter attribute": () =>
		g
			.query("titled", L)
			.params({ clauses: g.relationParam({ title: g.pattern("s") }) })
			.rule((r, p) => {
				const { d, c } = r.vars({ d: Doc, c: p.clauses })
				return r
					.atom(Doc, { id: d.id, title: d.title })
					.atom(p.clauses, { title: c.title })
					.select(g.matches(d.title, c.title))
					.project({ id: d.id })
			}),
	literal: () =>
		g.query("titled", L).rule((r) => {
			const { d } = r.vars({ d: Doc })
			return r
				.atom(Doc, { id: d.id, title: d.title })
				.select(g.matches(d.title, g.pattern("i").of("^a.c$")))
				.project({ id: d.id })
		})
}

const expectedParams: Readonly<Record<Case, ReadonlyArray<D.Param>>> = {
	"scalar parameter": [
		{ name: "like", type: { kind: "scalar", type: { kind: "pattern", flags: ["i", "s"] } } }
	],
	"relation parameter attribute": [
		{
			name: "clauses",
			type: {
				kind: "relation",
				heading: [{ name: "title", type: { kind: "pattern", flags: ["s"] } }]
			}
		}
	],
	literal: []
}

const expectedMatches: Readonly<Record<Case, ReadonlyArray<readonly [string, string]>>> = {
	"scalar parameter": [["atom 0.title", "param like"]],
	"relation parameter attribute": [["atom 0.title", "atom 1.title"]],
	literal: [["atom 0.title", "pattern [i] ^a.c$"]]
}

export const aPatternIsDescribedAsItsTypeAndItsMatch = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const q = queryOf(reads[c]())
				assert.deepEqual(
					q.params,
					expectedParams[c],
					"the pattern's type and its flags, a set in canonical order"
				)
				assert.deepEqual(matchesOf(q), expectedMatches[c], "matches over the text and the pattern")
			}),
		oracle: {
			kind: "specification",
			name: "desc.ts's Type pattern and MatchFlag; g.pattern and g.matches"
		},
		box: "a pattern as a scalar parameter, a relation parameter's attribute and a literal",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/index.ts",
				original: '\t\t[p, "poly"]\n',
				replacement: '\t\t[subject, "poly"]\n',
				why: "A match lowers its subject as its pattern."
			},
			{
				file: "packages/schema/src/index.ts",
				original: '() => ({ kind: "typed", type, text: source })',
				replacement: '() => ({ kind: "text", text: source })',
				why: "A pattern literal lowers as a text: its flags are lost."
			}
		]
	}
)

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
