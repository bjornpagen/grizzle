/** What the property of negation.test.ts reads: its `not` operands, and what a schema negating each admits. */

import type { Json } from "@bjornpagen/grizzle-text/utf8"
import {
	boolean,
	type Gen,
	int,
	option,
	subarray,
	steeredAt,
	type Space
} from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Option, Record as Rec, String as Str } from "effect"
import { emitDomainSchemas } from "#emit/domain.ts"
import { nonAssertingKeywords } from "#model/annotation.ts"
import type { SpecLine } from "#model/spec-section.ts"
import { domainIdentifiers } from "#names/domain.ts"
import { normalizeSchemas } from "#normalize/schemas.ts"
import { documentAt, lineGen, resolvedAt } from "#test/support/normalizing.ts"

/**
 * A `not`'s operand: the boolean schema `true` (3.1 and later), or an object of keywords that assert nothing, each by
 * its roster, and an extension, with or without one keyword that asserts, `minLength`.
 */
type Operand =
	| Readonly<{ kind: "true" }>
	| Readonly<{
			kind: "object"
			annotations: ReadonlyArray<(typeof nonAssertingKeywords)[number]>
			extension: boolean
			minLength: Option.Option<number>
	  }>

/** A string schema negating `operand`, on `line`. */
type NegationSketch = Readonly<{ line: SpecLine; operand: Operand }>

export type NegationFeature =
	| "an empty operand"
	| "an annotated operand"
	| "an extension operand"
	| "the boolean true"
	| "an asserting operand"

/**
 * The keywords that assert nothing a schema of `line` may write: on 3.0, whose Schema Object is no JSON Schema
 * dialect, none of JSON Schema's own `$` keywords, `definitions` or `examples`.
 */
const writable = (line: SpecLine): ReadonlyArray<(typeof nonAssertingKeywords)[number]> =>
	line === "3.0"
		? Arr.filter(
				nonAssertingKeywords,
				(keyword) =>
					!Str.startsWith("$")(keyword) && keyword !== "definitions" && keyword !== "examples"
			)
		: nonAssertingKeywords

const operandOf: (line: SpecLine) => Gen<Operand> = (line) => (source) =>
	line !== "3.0" && boolean(source)
		? { kind: "true" }
		: {
				kind: "object",
				annotations: subarray(writable(line))(source),
				extension: boolean(source),
				minLength: option(int(1, 5))(source)
			}

const drawnNegation: Gen<NegationSketch> = (source) => {
	const line = lineGen(source)
	return { line, operand: operandOf(line)(source) }
}

const emptyNegation: Gen<NegationSketch> = (source) => ({
	line: lineGen(source),
	operand: { kind: "object", annotations: [], extension: false, minLength: Option.none() }
})

/** String schemas negating drawn operands, aimed at an empty operand while none has run. */
export const negationSpace = steeredAt(drawnNegation, {
	"an empty operand": emptyNegation
} satisfies { readonly [S in NegationFeature]?: Space<NegationSketch> })

/** A value of each annotation a schema may carry, as the operand writes it. */
const annotationValue = (keyword: string): Json =>
	keyword === "examples"
		? ["a"]
		: keyword === "$defs" || keyword === "definitions"
			? { Unused: { type: "string" } }
			: keyword === "deprecated" || keyword === "readOnly" || keyword === "writeOnly"
				? true
				: keyword === "$id"
					? "https://example.com/negated"
					: keyword === "$schema"
						? "https://json-schema.org/draft/2020-12/schema"
						: keyword === "$anchor"
							? "negated"
							: "a"

const operandJson = (operand: Operand): Json => {
	switch (operand.kind) {
		case "true":
			return true
		case "object":
			return {
				...Rec.fromEntries(
					Arr.map(operand.annotations, (keyword) => [keyword, annotationValue(keyword)] as const)
				),
				...(operand.extension ? { "x-note": "a" } : {}),
				...Option.match(operand.minLength, {
					onNone: () => ({}),
					onSome: (n) => ({ minLength: n })
				})
			}
	}
}

/** Whether an operand admits every value: JSON Schema's `true`, or an object asserting nothing (no `minLength`). */
const admitsAll = (operand: Operand): boolean =>
	operand.kind === "true" || Option.isNone(operand.minLength)

export const negationFeatures = (sketch: NegationSketch): ReadonlyArray<NegationFeature> => {
	const operand = sketch.operand
	switch (operand.kind) {
		case "true":
			return ["the boolean true"]
		case "object":
			return [
				...(Option.isSome(operand.minLength) ? ["an asserting operand" as const] : []),
				...(Arr.isReadonlyArrayNonEmpty(operand.annotations)
					? ["an annotated operand" as const]
					: []),
				...(operand.extension ? ["an extension operand" as const] : []),
				...(!Arr.isReadonlyArrayNonEmpty(operand.annotations) &&
				!operand.extension &&
				Option.isNone(operand.minLength)
					? ["an empty operand" as const]
					: [])
			]
	}
}

/**
 * What a string schema negating the sketch's operand comes to: whether normalize reports its `not` as asserted on the
 * client (no not-asserted notice), and whether the domain module reads the schema as admitting nothing.
 */
export interface NegationReading {
	readonly asserted: boolean
	readonly admitsNothing: boolean
}

/** The reading JSON Schema states: a `not` of an operand that admits everything admits nothing, and stays asserted. */
export const expectedOf = (sketch: NegationSketch): NegationReading => ({
	asserted: admitsAll(sketch.operand),
	admitsNothing: admitsAll(sketch.operand)
})

/** The reading normalize and the domain emitter give the sketch's schema, a component `Negated`. */
export const actualOf = (sketch: NegationSketch) =>
	Effect.gen(function* () {
		const document = documentAt(sketch.line, {
			paths: {},
			components: {
				schemas: { Negated: { type: "string", not: operandJson(sketch.operand) } }
			}
		})
		const resolution = yield* resolvedAt(sketch.line, document, [])
		const schemas = yield* normalizeSchemas(resolution)
		const keys = [...schemas.validation.definitions.keys()]
		const module = yield* emitDomainSchemas(
			schemas.validation.definitions,
			keys,
			domainIdentifiers(keys)
		)
		const reading: NegationReading = {
			asserted: !Arr.some(schemas.diagnostics, (d) => Str.endsWith("/not-asserted")(d.code)),
			admitsNothing: Str.includes("export const Negated = Read.nothing;")(module.content)
		}
		return reading
	})
