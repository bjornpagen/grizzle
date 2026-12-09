/**
 * What the property of path-item-line.test.ts reads: an entry of each line whose one path is a reference to a Path
 * Item in a fragment of the set, that Path Item's one member a method name as drawn, holding an operation whose one
 * response is a reference nothing in the set answers.
 */

import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { element, type FiniteSpace, finite } from "@bjornpagen/testing/gen"
import { Cause, Effect, Exit, Option } from "effect"
import { fixedDocumentUri } from "#model/brands.ts"
import type { SpecLine } from "#model/spec-section.ts"
import { resolve } from "#resolve/index.ts"

/** A Path Item member: a method every line has, or `query`, a 3.2 method. */
export type Method = "get" | "query"

/** An entry line and the Path Item's member. */
export type PathItemCase = Readonly<{ line: SpecLine; method: Method }>

/** Every line with each method once. */
export const pathItemCases: FiniteSpace<PathItemCase> = finite((s) => ({
	line: s.draw(element<SpecLine>(["3.0", "3.1", "3.2"])),
	method: s.draw(element<Method>(["get", "query"]))
}))

const entry = fixedDocumentUri("https://example.com/openapi.json")

const member = fixedDocumentUri("https://example.com/items.json")

const versions: Readonly<Record<SpecLine, string>> = {
	"3.0": "3.0.4",
	"3.1": "3.1.2",
	"3.2": "3.2.0"
}

/** The resolution's outcome: resolved, or refused with its diagnostic's code. */
export type Outcome = Readonly<{ kind: "resolved" }> | Readonly<{ kind: "refused"; code: string }>

/**
 * The outcome design 3.3 gives: the resolver walks a Path Item's operations by its line's methods (model/path-item.ts
 * methodMembers), so a `query` member is an operation only on 3.2, and its unanswered reference is refused
 * `REF-18/unresolvable` there alone; elsewhere `query` is no field the resolver walks. A `get` is walked on every line.
 */
export const expectedOf = (c: PathItemCase): Outcome =>
	c.method === "get" || c.line === "3.2"
		? { kind: "refused", code: "REF-18/unresolvable" }
		: { kind: "resolved" }

/** The resolver's outcome over the case's entry and its fragment. */
export const actualOf = (c: PathItemCase) => {
	const operation: Json = { responses: { "200": { $ref: "#/nowhere" } } }
	return Effect.map(
		Effect.exit(
			resolve({
				document: entry,
				line: c.line,
				members: [{ document: member, kind: "fragment", value: { P: { [c.method]: operation } } }],
				value: {
					info: { title: "t", version: "1" },
					openapi: versions[c.line],
					paths: { "/items": { $ref: `${member}#/P` } }
				}
			})
		),
		(exit): Outcome =>
			Exit.match(exit, {
				onSuccess: () => ({ kind: "resolved" }),
				onFailure: (cause) => ({
					kind: "refused",
					code: Option.match(Cause.findErrorOption(cause), {
						onNone: () => "a defect",
						onSome: (refusal) => refusal.diagnostic.code
					})
				})
			})
	)
}
