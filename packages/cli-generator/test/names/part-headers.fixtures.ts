/**
 * What the property of part-headers.test.ts reads: a multipart body of two `multipart/form-data` media, each with a
 * binary part `doc` whose Encoding rule declares one header, typed under each medium; and the flags the names plan
 * drafts for that header, with its refusals and fold notices.
 */

import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { element, finite, type FiniteSpace } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Order, String as Str } from "effect"
import { planNames } from "#names/index.ts"
import { authorConfigOf, configUri, documentAt, normalizedAt } from "#test/support/normalizing.ts"

/** A header's schema type under one medium: a scalar, or a list of strings, given once per item. */
type HeaderType = "boolean" | "integer" | "string" | "string list"

/** The header's name: a plain one, one led by a digit (the fold prefixes `n`), and one with nothing to fold. */
type HeaderName = "X-Tag" | "2x" | "~"

/** One case: the header's name and its type under each of the two media. */
export type PartHeaderCase = Readonly<{ name: HeaderName; first: HeaderType; second: HeaderType }>

const headerType = element<HeaderType>(["boolean", "integer", "string", "string list"])

/** Every header name with every pair of types. */
export const partHeaderSpace: FiniteSpace<PartHeaderCase> = finite((source) => ({
	name: source.draw(element<HeaderName>(["X-Tag", "2x", "~"])),
	first: source.draw(headerType),
	second: source.draw(headerType)
}))

const media = ["multipart/form-data", "multipart/form-data; charset=utf-8"] as const

const schemaOf = (type: HeaderType): Json => {
	switch (type) {
		case "boolean":
		case "integer":
		case "string":
			return { type }
		case "string list":
			return { items: { type: "string" }, type: "array" }
	}
}

const contentOf = (c: PartHeaderCase, type: HeaderType): Json => ({
	encoding: { doc: { headers: { [c.name]: { schema: schemaOf(type) } } } },
	schema: { properties: { doc: { format: "binary", type: "string" } }, type: "object" }
})

const documentOf = (c: PartHeaderCase): Json =>
	documentAt("3.1", {
		paths: {
			"/docs": {
				post: {
					operationId: "upload",
					requestBody: {
						content: { [media[0]]: contentOf(c, c.first), [media[1]]: contentOf(c, c.second) }
					},
					responses: { "204": { description: "done" } }
				}
			}
		}
	})

/** What the plan gives the header: its flags (name, whether boolean, the media it applies to), refusals and notices. */
export type PartHeaderPlan = Readonly<{
	flags: ReadonlyArray<readonly [name: string, boolean: boolean, media: ReadonlyArray<string>]>
	refusals: ReadonlyArray<string>
	notices: ReadonlyArray<string>
}>

const sorted = (codes: ReadonlyArray<string>): ReadonlyArray<string> =>
	Arr.sort(Arr.dedupe(codes), Order.String)

export const actualOf = (c: PartHeaderCase) =>
	Effect.gen(function* () {
		const { api } = yield* normalizedAt("3.1", documentOf(c), {})
		const config = yield* authorConfigOf({})
		const plan = yield* planNames(api, { config, configDocument: configUri, strict: false })
		const commands = [...plan.root, ...Arr.flatMap(plan.groups, (group) => group.commands)]
		const flags = Arr.flatMap(commands, (command) =>
			Arr.flatMap(command.flags, (flag) =>
				flag.source._tag === "PartOption" && flag.source.option.kind === "header"
					? [[flag.name, flag.boolean, Arr.sort(flag.source.media, Order.String)] as const]
					: []
			)
		)
		const result: PartHeaderPlan = {
			flags,
			refusals: sorted(
				Arr.flatMap(plan.diagnostics, (d) =>
					d.severity === "refusal" && Str.startsWith("RQB-03")(d.code) ? [d.code] : []
				)
			),
			notices: sorted(
				Arr.flatMap(plan.diagnostics, (d) =>
					d.severity === "notice" && Str.startsWith("RQB-03")(d.code) ? [d.code] : []
				)
			)
		}
		return result
	})

/**
 * Design 4.5 and 6.3's part header flags: a header is the flag `--doc-<its kebab fold>`, boolean when its schema is,
 * one flag for both media only when it is the same flag under each, given as one input (a boolean, an integer, a
 * string, or a string per item); a header typed differently under the two is two flags of one name, a collision the
 * plan refuses (RQB-03/flag-collision). A fold that adds a prefix is noticed
 * (RQB-03/folded) on a command the plan keeps; a name with nothing to fold is refused (RQB-03/empty-name), never left
 * to the emitter. A refusal refuses the operation, so it keeps no flag.
 */
export const expectedOf = (c: PartHeaderCase): PartHeaderPlan => {
	if (c.name === "~") {
		return { flags: [], refusals: ["RQB-03/empty-name"], notices: [] }
	}
	const flag = c.name === "X-Tag" ? "doc-x-tag" : "doc-n-2x"
	return c.first === c.second
		? {
				flags: [[flag, c.first === "boolean", Arr.sort(media, Order.String)]],
				refusals: [],
				notices: c.name === "2x" ? ["RQB-03/folded"] : []
			}
		: { flags: [], refusals: ["RQB-03/flag-collision"], notices: [] }
}

export type PartHeaderFeature =
	| "one flag for both media"
	| "a header typed apart refused"
	| "a digit-led header noticed"
	| "a header with nothing to fold refused"

export const partHeaderFeatures = (c: PartHeaderCase): ReadonlyArray<PartHeaderFeature> => [
	...(c.name !== "~" && c.first === c.second ? ["one flag for both media" as const] : []),
	...(c.name !== "~" && c.first !== c.second ? ["a header typed apart refused" as const] : []),
	...(c.name === "2x" && c.first === c.second ? ["a digit-led header noticed" as const] : []),
	...(c.name === "~" ? ["a header with nothing to fold refused" as const] : [])
]
