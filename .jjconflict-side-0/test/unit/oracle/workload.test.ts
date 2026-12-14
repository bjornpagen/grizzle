/**
 * The oracle's workload draws (packages/oracle/src/workload/pattern.ts) and its canonical JSON
 * (packages/oracle/src/json.ts), which every comparison of the two sides' answers reads.
 *
 * - Property: over every pattern of the roster and drawn seeds, the text drawn for a pattern matches it. Oracle: a
 *   second implementation, V8's ECMAScript regular expressions with the `u` flag, which JSON Schema's patterns use.
 * - Property: over drawn JSON texts of objects whose members come in either order, canonical text is one text for
 *   both orders and reads back as itself. Oracle: the specification, RFC 8259's object as an unordered set of members.
 *
 * - Property: over drawn OpenAPI documents of one route whose `ready` event reaches its `x-stream` through a chain of
 *   `$ref`s, the route's stream ends at `ready` exactly where that `x-stream` names no event after it (a live read).
 *   Oracle: the specification, grizzle's OpenAPI documents' `x-stream` (an answered read's `ready` names its `end`).
 *
 * Features: an escaped code point, a negated class, alternatives, a shorthand class.
 */

import { choices } from "@bjornpagen/grizzle-oracle/choice"
import { canonical, parseJson } from "@bjornpagen/grizzle-oracle/json"
import { drawPattern } from "@bjornpagen/grizzle-oracle/pattern"
import { routesOf } from "@bjornpagen/grizzle-oracle/routes"
import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite, type Gen, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import { type PatternSituation, patternGen } from "#test/unit/oracle/workload.fixtures.ts"

/** A pattern of the roster and a seed its draw is made from. */
const drawGen: Gen<{ readonly pattern: string; readonly seed: number }> = (source) => ({
	pattern: source.draw(patternGen),
	seed: source.draw(int(0, 2_147_483_647))
})

const situationsOf = (pattern: string): ReadonlyArray<PatternSituation> => [
	...(Str.includes("\\u{")(pattern) ? ["an escaped code point" as const] : []),
	...(Str.includes("[^")(pattern) ? ["a negated class" as const] : []),
	...(Str.includes("|")(pattern) ? ["alternatives" as const] : []),
	...(Str.includes("\\d")(pattern) ? ["a shorthand class" as const] : [])
]

/** The text drawn for a pattern matches the pattern, as ECMAScript reads it with the `u` flag. */
export const theTextDrawnForAPatternMatchesIt = property.explore(drawGen, {
	needs: {},
	situations: [
		"an escaped code point",
		"a negated class",
		"alternatives",
		"a shorthand class"
	] satisfies ReadonlyArray<Reached<PatternSituation>>,
	check: (_, c: Case<PatternSituation>) => (k) =>
		Effect.sync(() => {
			for (const note of situationsOf(k.pattern)) {
				c.note(note)
			}
			const text = drawPattern(k.pattern, choices(k.seed))
			assert.equal(regex.as(k.pattern, "u").test(text), true, `${k.pattern} drew ${text}`)
		}),
	oracle: {
		kind: "second-implementation",
		name: "V8's ECMAScript regular expressions with the u flag"
	},
	kept: [],
	kills: [
		{
			file: "packages/oracle/src/workload/pattern.ts",
			original: '\t\t\treturn [{ low: code, high: code }]\n\t\t}\n\t\tif (ch === "u") {',
			replacement: '\t\t\treturn [{ low: code + 1, high: code + 1 }]\n\t\t}\n\t\tif (ch === "u") {',
			why: "A \\u{...} escape draws the next code point, so a pattern's literal prefix is drawn wrong."
		},
		{
			file: "packages/oracle/src/workload/pattern.ts",
			original:
				"\t\t\tif (!Arr.some(ranges, (r) => Num.between({ minimum: r.low, maximum: r.high })(code))) {",
			replacement:
				"\t\t\tif (Arr.some(ranges, (r) => Num.between({ minimum: r.low, maximum: r.high })(code))) {",
			why: "A negated class draws a code point inside the class it excludes."
		}
	]
})

/** Two member orders of one object's JSON text, the second its members reversed. */
const orderGen: Gen<{ readonly a: string; readonly b: string; readonly n: number }> = (source) => ({
	a: String(source.draw(int(0, 999))),
	b: String(source.draw(int(0, 999))),
	n: source.draw(int(-5, 5))
})

/** Canonical text is one text for an object's members in either order, and reads back as itself. */
export const canonicalTextIsOneTextForEitherMemberOrder = property.explore(orderGen, {
	needs: {},
	situations: [],
	check: () => (k) =>
		Effect.sync(() => {
			const first = defined(
				Option.getOrUndefined(parseJson(`{"x${k.a}":${String(k.n)},"y${k.b}":[true,null,"t"]}`)),
				"the first order's text is JSON"
			)
			const second = defined(
				Option.getOrUndefined(parseJson(`{"y${k.b}":[true,null,"t"],"x${k.a}":${String(k.n)}}`)),
				"the second order's text is JSON"
			)
			assert.equal(canonical(first), canonical(second))
			const again = defined(
				Option.getOrUndefined(parseJson(canonical(first))),
				"canonical text is JSON"
			)
			assert.equal(canonical(again), canonical(first))
		}),
	oracle: { kind: "specification", name: "RFC 8259's object, an unordered set of members" },
	kept: [],
	kills: [
		{
			file: "packages/text/src/json.ts",
			original:
				'\t\t\t\t\torder === "built" ? v.members : [...v.members].sort(([a], [b]) => compareCodePoints(a, b))',
			replacement: "\t\t\t\t\tv.members",
			why: "Members print in the order they were built, so one object's two orders print as two texts."
		}
	]
})

/** A route's `ready` event: how many `$ref`s stand before its schema, and whether its `x-stream` names its `end`. */
const streamGen: Gen<{ readonly hops: number; readonly answered: boolean }> = (source) => ({
	hops: source.draw(int(1, 4)),
	answered: source.draw(int(0, 1)) === 1
})

/** One route's document: its `ready` mapped to `#/components/schemas/c1`, each `cN` referring to the next, the last stating `x-stream`. */
const streamDocument = (hops: number, answered: boolean): string => {
	const stream = answered ? '{"role":"ready","next":"end"}' : '{"role":"ready"}'
	const components = Array.from({ length: hops }, (_, i) =>
		i + 1 === hops
			? `"c${String(i + 1)}":{"type":"object","x-stream":${stream}}`
			: `"c${String(i + 1)}":{"$ref":"#/components/schemas/c${String(i + 2)}"}`
	)
	return `{"paths":{"/l/r/p":{"post":{"operationId":"p","responses":{"200":{"content":{"text/event-stream":{"itemSchema":{"discriminator":{"propertyName":"event","mapping":{"ready":"#/components/schemas/c1"}}}}}}}}}},"components":{"schemas":{${Arr.join(components, ",")}}}}`
}

/** A route's stream ends at `ready` exactly where its `ready` event's `x-stream`, past every `$ref`, names no event after it. */
export const aLiveReadEndsAtReadyAndAnAnsweredReadAtEnd = property.exhaust(finite(streamGen), {
	needs: {},
	situations: [],
	check: () => (k) =>
		Effect.sync(() => {
			const document = defined(
				Option.getOrUndefined(parseJson(streamDocument(k.hops, k.answered))),
				"the document is JSON"
			)
			const route = defined(routesOf(document)[0], "the document holds one route")
			assert.equal(route.ends, k.answered ? "end" : "ready")
		}),
	oracle: {
		kind: "specification",
		name: "grizzle's OpenAPI x-stream, whose answered ready names its end"
	},
	box: "one to four $refs before the ready event's schema, a live and an answered read",
	kept: [],
	kills: [
		{
			file: "packages/oracle/src/workload/routes.ts",
			original:
				'\t\tif (Option.isNone(next) || typeof next.value !== "string" || seen.has(next.value)) {',
			replacement: "\t\tif (Option.isSome(found)) {",
			why: "A $ref is not followed, so a live read whose ready refers to a shared component reads as answered and hangs."
		},
		{
			file: "packages/oracle/src/workload/routes.ts",
			original: '\t\tOption.filter((stream) => Option.isNone(member(stream, "next"))),',
			replacement: '\t\tOption.filter((stream) => Option.isSome(member(stream, "next"))),',
			why: "An answered read is read as live, so its stream is cut at ready and its end is never compared."
		}
	]
})
