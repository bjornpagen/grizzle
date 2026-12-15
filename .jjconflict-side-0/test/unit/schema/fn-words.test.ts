/**
 * A function's language and volatility as an untyped caller gives them (metis's port passed the texts "sql" and
 * "volatile" to g.fn): a value of no language or volatility of the surface is refused GZ0102, naming the function, the
 * argument and what was given, never written as a word the description does not hold (describe's GZ0001 at the
 * layer's line).
 *
 * Oracle: the specification, schema.ts givenWord's JSDoc.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { repoRoot } from "#test/support/files.ts"

const cases = ["a language as a text", "a volatility as a text", "both of the surface"] as const
type Case = (typeof cases)[number]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
/** g.fn as an untyped caller calls it: the language and volatility each case gives. */
const fnOf = (
	c: Case
): ReturnType<typeof g.fn<"keyed", { readonly key: typeof g.str.any }, g.Prim<"sha256">>> =>
	Reflect.apply(g.fn, undefined, [
		"keyed",
		{ key: g.str.any },
		g.sha256,
		c === "a language as a text" ? "sql" : g.sql,
		c === "a volatility as a text" ? "volatile" : g.immutable,
		"select sha256(convert_to(key, 'UTF8'))"
	])
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** g.fn as each case's caller calls it: the language and volatility it gives, a text where an untyped caller writes one,
 * which tsc refuses (the expected errors). */
const fnOf = (c: Case) => {
	const body = "select sha256(convert_to(key, 'UTF8'))"
	switch (c) {
		case "a language as a text":
			// @ts-expect-error a language is g.sql or g.plpgsql: a text is refused by type
			return g.fn("keyed", { key: g.str.any }, g.sha256, "sql", g.immutable, body)
		case "a volatility as a text":
			// @ts-expect-error a volatility is g.immutable, g.stable or g.volatile: a text is refused by type
			return g.fn("keyed", { key: g.str.any }, g.sha256, g.sql, "volatile", body)
		case "both of the surface":
			return g.fn("keyed", { key: g.str.any }, g.sha256, g.sql, g.immutable, body)
	}
}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export const aFunctionsWordsAreTheSurfaces = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const R = g.relation("R", { id: g.int8 }, (r) => [r.id])
				const keyed = fnOf(c)
				const described = descOf(repoRoot, [
					{ module: "fn.schema.ts", export: "L", value: g.schema("Fns", [R], [keyed]) },
					{ module: "fn.schema.ts", export: "keyed", value: keyed }
				])
				if (c === "both of the surface") {
					assert.ok(described.kind !== "refused", "a function of the surface's words is described")
					return
				}
				const argument = c === "a language as a text" ? "language" : "volatility"
				assert.ok(
					described.kind === "refused" &&
						Arr.some(
							described.refusals,
							(r) =>
								r.code === "GZ0102" &&
								Str.includes(`function keyed's ${argument} is the text`)(r.message)
						),
					`${c} is refused GZ0102, naming the function and the argument`
				)
			}),
		oracle: { kind: "specification", name: "schema.ts givenWord's JSDoc" },
		box: "a function given a bare language text, a bare volatility text, and the surface's own values",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/schema.ts",
				original: "!words.some((w) => w === word),",
				replacement: "false,",
				why: "A bare text is written as the function's language, a word the description refuses at the layer's line."
			}
		]
	}
)
