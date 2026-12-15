/**
 * A rule's set-returning builtins as the description holds them: `r.rest`, `r.split`, `r.splitLast`, `r.tokens` and
 * `r.series` are each an atom whose source is the builtin's own arm, its arguments the terms the rule wrote (a variable
 * an earlier atom binds as that atom's attribute, a JavaScript string or bigint as its literal), a separator as its
 * text, and the builtin's heading the attributes its atom binds.
 *
 * Oracle: the specification, desc.ts's BuiltinSource (rest, split, splitLast, tokens, series with their members).
 */

import * as g from "@bjornpagen/grizzle-schema"
import type * as D from "@bjornpagen/grizzle-schema/desc"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Order } from "effect"
=======
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { repoRoot } from "#test/support/files.ts"

const Line = g.relation(
	"SetLine",
	{ id: g.int8, text: g.str.any, low: g.int8, high: g.int8 },
	(f) => [f.id]
)
const L = g.schema("SetSources", [Line], [])

const builtins = ["rest", "split", "splitLast", "tokens", "series"] as const
type BuiltinCase = (typeof builtins)[number]

/** Each case's read: Line, then the builtin over its attributes, projecting what the builtin binds. */
const reads: Readonly<Record<BuiltinCase, () => unknown>> = {
	rest: () =>
		g.query("rests", L).rule((r) => {
			const { f } = r.vars({ f: Line })
			const rest = r.rest(f.text, "a/")
			const { s } = r.vars({ s: rest })
			return r
				.atom(Line, { id: f.id, text: f.text })
				.atom(rest, { rest: s.rest })
				.project({ id: f.id, rest: s.rest })
		}),
	split: () =>
		g.query("pieces", L).rule((r) => {
			const { f } = r.vars({ f: Line })
			const split = r.split(f.text, ",")
			const { s } = r.vars({ s: split })
			return r
				.atom(Line, { id: f.id, text: f.text })
				.atom(split, { at: s.at, piece: s.piece })
				.project({ id: f.id, at: s.at, piece: s.piece })
		}),
	splitLast: () =>
		g.query("halves", L).rule((r) => {
			const { f } = r.vars({ f: Line })
			const split = r.splitLast(f.text, "/")
			const { s } = r.vars({ s: split })
			return r
				.atom(Line, { id: f.id, text: f.text })
				.atom(split, { before: s.before, after: s.after })
				.project({ id: f.id, before: s.before, after: s.after })
		}),
	tokens: () =>
		g.query("tokens", L).rule((r) => {
			const { f } = r.vars({ f: Line })
			const tokens = r.tokens(f.text)
			const { s } = r.vars({ s: tokens })
			return r
				.atom(Line, { id: f.id, text: f.text })
				.atom(tokens, { at: s.at, token: s.token })
				.project({ id: f.id, at: s.at, token: s.token })
		}),
	series: () =>
		g.query("series", L).rule((r) => {
			const { f } = r.vars({ f: Line })
			const series = r.series(f.low, f.high)
			const { s } = r.vars({ s: series })
			return r
				.atom(Line, { id: f.id, low: f.low, high: f.high })
				.atom(series, { at: s.at })
				.project({ id: f.id, at: s.at })
		})
}

/** An argument as the test reads it: the first atom's attribute it names, or a literal's text. */
const argOf = (e: D.Expr): string =>
	e.kind === "attribute" && e.atom === 0
		? e.attribute
		: e.kind === "literal" && e.value.kind === "text"
			? `"${e.value.text}"`
			: `<${e.kind}>`

/** A source with its arguments read (argOf), or its kind where it is no builtin. */
const shapeOf = (s: D.Source): ReadonlyArray<string> => {
	switch (s.kind) {
		case "rest":
			return ["rest", argOf(s.text), argOf(s.prefix)]
		case "split":
		case "splitLast":
			return [s.kind, argOf(s.text), s.separator]
		case "tokens":
			return ["tokens", argOf(s.text)]
		case "series":
			return ["series", argOf(s.low), argOf(s.high)]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		default:
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		case "relation":
		case "query":
		case "relationParam":
		case "let":
		case "self":
		case "call":
		case "added":
		case "sumArm":
		case "request":
		case "requestSequence":
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			return [s.kind]
	}
}

const expected: Readonly<Record<BuiltinCase, ReadonlyArray<string>>> = {
	rest: ["rest", "text", '"a/"'],
	split: ["split", "text", ","],
	splitLast: ["splitLast", "text", "/"],
	tokens: ["tokens", "text"],
	series: ["series", "low", "high"]
}

/** The attributes each builtin's atom binds: its heading. */
const heading: Readonly<Record<BuiltinCase, ReadonlyArray<string>>> = {
	rest: ["rest"],
	split: ["at", "piece"],
	splitLast: ["after", "before"],
	tokens: ["at", "token"],
	series: ["at"]
}

const describe = (value: unknown) =>
	descOf(repoRoot, [
		{ module: "set-sources.schema.ts", export: "L", value: L },
		{ module: "set-sources.schema.ts", export: "read", value }
	])

export const aBuiltinIsDescribedAsItsOwnSourceOverItsArguments = property.exhaust(
	finite((source) => source.draw(element(builtins))),
	{
		needs: {},
		situations: [],
		check: () => (c: BuiltinCase) =>
			Effect.sync(() => {
				const described = describe(reads[c]())
				assert.ok(described.kind !== "refused", `${c} is described`)
				const input = Option.getOrElse(Arr.head(described.inputs), () =>
					assert.fail("one installation")
				)
				const layer = Option.getOrElse(Arr.head(input.description.schemas), () =>
					assert.fail("the layer")
				)
				const query = Option.getOrElse(Arr.head(layer.queries), () => assert.fail("the query"))
				assert.ok(query.body.kind === "rules", "the read is one rule")
				const atoms = query.body.arms[0].atoms
				assert.deepEqual(
					Arr.map(atoms, (a) => shapeOf(a.source)),
					[["relation"], expected[c]],
					"Line, then the builtin over Line's attributes"
				)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
				assert.deepEqual(
					Arr.sort(
						Arr.flatMap(query.body.arms[0].projection, (p) =>
							p.head.kind === "term" && p.head.value.kind === "attribute" && p.head.value.atom === 1
								? [p.head.value.attribute]
								: []
						),
						Order.String
					),
					Arr.copy(heading[c]),
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				assertThat(
					Arr.flatMap(query.body.arms[0].projection, (p) =>
						p.head.kind === "term" && p.head.value.kind === "attribute" && p.head.value.atom === 1
							? [p.head.value.attribute]
							: []
					),
					setOf(heading[c]),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					"the projection reads the builtin's heading as its atom's attributes"
				)
			}),
		oracle: {
			kind: "specification",
			name: "desc.ts's BuiltinSource: rest, split, splitLast, tokens, series and their members"
		},
		box: "each set-returning builtin a rule matches",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/rule.ts",
				original: "prefix: p.expr(l)",
				replacement: "prefix: t.expr(l)",
				why: "A rest's prefix lowers as its text: the prefix is lost."
			},
			{
				file: "packages/schema/src/rule.ts",
				original: "high: hi.expr(l)",
				replacement: "high: lo.expr(l)",
				why: "A series' high end lowers as its low end."
			},
			{
				file: "packages/schema/src/rule.ts",
				original: '(l) => ({ kind: "splitLast", text: t.expr(l), separator })',
				replacement: '(l) => ({ kind: "split", text: t.expr(l), separator })',
				why: "A split at the last separator lowers as a split into every piece."
			}
		]
	}
)

/** A separator of no character, or of two, is refused where the builtin is built (GZ0102). */
export const aSeparatorIsOneCharacter = property.exhaust(
	finite((source) => source.draw(element(["", ",,", "ab", "\u0000"] as const))),
	{
		needs: {},
		situations: [],
		check: () => (separator: string) =>
			Effect.sync(() => {
				const read = g.query("pieces", L).rule((r) => {
					const { f } = r.vars({ f: Line })
					const split = r.split(f.text, separator)
					const { s } = r.vars({ s: split })
					return r
						.atom(Line, { id: f.id, text: f.text })
						.atom(split, { piece: s.piece })
						.project({ id: f.id, piece: s.piece })
				})
				const described = describe(read)
				assert.ok(described.kind === "refused", `the separator [${separator}] is refused`)
			}),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		oracle: { kind: "specification", name: "desc.ts's BuiltinSource: a separator is one Unicode scalar value but U+0000" },
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		oracle: {
			kind: "specification",
			name: "desc.ts's BuiltinSource: a separator is one Unicode scalar value but U+0000"
		},
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		box: "separators that are no single character",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/rule.ts",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
				original: "return points.length === 1 && s !== \"\\u0000\"",
=======
				original: 'return points.length === 1 && s !== "\\u0000"',
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				original: 'return points.length === 1 && s !== "\\u0000"',
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				original: 'return points.length === 1 && s !== "\\u0000"',
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				replacement: "return true",
				why: "Every separator is taken: a two-character one splits at a character pair."
			}
		]
	}
)
