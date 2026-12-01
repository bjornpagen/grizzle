/**
 * A stored type's Effect Schema (adapter/public/domain.ts schemaOf, the domain entry's), its checker derived from the
 * field where the schema is built (domain/parser.ts fieldParserOf): a value of its base is read as its base's type,
 * then held to the field's type as a schema's compile types it, a domain's predicate and its base's refinements, a
 * pattern's, and decoded as itself where both hold it, else refused: by the codec's fault for one of no value of its
 * base, by its domain for one outside it. Each case is a value of one of three fields, qti-pie's SittingKey over int8
 * under a predicate of its range, a handle under a pattern and a predicate of its own, and a slug, a pattern of no
 * consumer's domain, drawn at every edge of each: int8's and the key's range's, the patterns', the predicate's and a
 * text holding NUL.
 *
 * The oracle is the fields' own admission within a schema, a second compile: rowEvaluator's admission of a row
 * holding the value at a field of the type (program/evaluate.ts admission). The schema decodes exactly the value
 * admission admits, the value itself, and refuses what it refuses, its parse by the same refusal.
 *
 * Features: each field's verdict, decoded, refused by its type or refused by its domain.
 */

import type * as EngineResult from "@bjornpagen/grizzle-text/base/result"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect, Result, Schema } from "effect"
import type { CodecFault } from "#compiler/core/errors.ts"
import type { FieldRefused } from "#compiler/domain/parser.ts"
import {
	evaluator,
	Handles,
	HandleSchema,
	handleParser,
	parseCaseGen,
	type ParseCase,
	SittingKeySchema,
	sittingKeyParser,
	Slugs,
	SlugSchema,
	slugParser,
	Stages
} from "#test/unit/program/schema-of.fixtures.ts"

type Situation =
	`${ParseCase["field"]} ${"decoded" | "refused by its type" | "refused by its domain"}`

/** A value's verdict, as the schema and the admission each state it: decoded as the value, or refused. */
type Verdict =
	| { readonly verdict: "decoded"; readonly value: bigint | string }
	| { readonly verdict: "ValueRefused"; readonly fault: CodecFault }
	| { readonly verdict: "DomainRefused" }

/** A parse's verdict: the value it decoded, or its refusal. */
const verdictOf = (parsed: EngineResult.Result<bigint | string, FieldRefused>): Verdict =>
	parsed.ok
		? { verdict: "decoded", value: parsed.value }
		: parsed.error._tag === "ValueRefused"
			? { verdict: "ValueRefused", fault: parsed.error.fault }
			: { verdict: "DomainRefused" }

/**
 * The schema's verdict on a case's value: its decode, which succeeds exactly where the field's parse does and with
 * the same value, read by the parse's refusal where it fails.
 */
const decodedVerdict = (k: ParseCase): Verdict => {
	const [decoded, parsed] = ((): readonly [
		Result.Result<bigint | string, unknown>,
		EngineResult.Result<bigint | string, FieldRefused>
	] => {
		switch (k.field) {
			case "SittingKey":
				return [
					Schema.decodeUnknownResult(SittingKeySchema)(k.value),
					sittingKeyParser.parse(k.value)
				]
			case "Handle":
				return [Schema.decodeUnknownResult(HandleSchema)(k.value), handleParser.parse(k.value)]
			case "Slug":
				return [Schema.decodeUnknownResult(SlugSchema)(k.value), slugParser.parse(k.value)]
		}
	})()
	assert.deepEqual(
		Result.isSuccess(decoded) ? { decoded: decoded.success } : { refused: true },
		parsed.ok ? { decoded: parsed.value } : { refused: true },
		`the schema of ${k.field} decodes ${String(k.value)} exactly as its parse does`
	)
	return verdictOf(parsed)
}

/** An admission's verdict on a row holding a value at its field, the value itself where admitted. */
const admissionVerdict = (
	value: bigint | string,
	admitted: ReturnType<typeof evaluator.admit>
): Verdict => {
	if (Result.isSuccess(admitted)) {
		return { verdict: "decoded", value }
	}
	const refusal = admitted.failure
	return refusal._tag === "ValueRefused"
		? { verdict: "ValueRefused", fault: refusal.fault }
		: { verdict: "DomainRefused" }
}

/** What a case's schema must answer: the admission's verdict on a row holding its value at its field. */
const expectedVerdict = (k: ParseCase): Verdict => {
	switch (k.field) {
		case "SittingKey":
			return admissionVerdict(k.value, evaluator.admit(Stages, { stage: k.value }))
		case "Handle":
			return admissionVerdict(k.value, evaluator.admit(Handles, { handle: k.value }))
		case "Slug":
			return admissionVerdict(k.value, evaluator.admit(Slugs, { slug: k.value }))
	}
}

/** The situation a case's verdict reaches. */
const situationOf = (k: ParseCase, verdict: Verdict): Situation => {
	switch (verdict.verdict) {
		case "decoded":
			return `${k.field} decoded`
		case "ValueRefused":
			return `${k.field} refused by its type`
		case "DomainRefused":
			return `${k.field} refused by its domain`
	}
}

/**
 * A field's schema decodes exactly the values its type's admission within a schema admits, each as itself, and refuses
 * every other, its parse by the admission's refusal, by the codec's fault for one of no value of its base.
 */
export const aFieldsSchemaDecodesExactlyWhatItsTypeAdmitsAndRefusesTheRest = property.explore(
	parseCaseGen,
	{
		needs: {},
		situations: [
			"SittingKey decoded",
			"SittingKey refused by its type",
			"SittingKey refused by its domain",
			"Handle decoded",
			"Handle refused by its type",
			"Handle refused by its domain",
			"Slug decoded",
			"Slug refused by its type",
			"Slug refused by its domain"
		] satisfies ReadonlyArray<Reached<Situation>>,
		check: (_, c: Case<Situation>) => (k: ParseCase) =>
			Effect.sync(() => {
				const expected = expectedVerdict(k)
				assert.deepEqual(decodedVerdict(k), expected, `${k.field} ${String(k.value)}`)
				c.note(situationOf(k, expected))
			}),
		oracle: {
			kind: "second-implementation",
			name: "rowEvaluator's admission of a row holding the value at a field of the type, the schema's compile of it"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/program/schema-of.test.ts#aFieldsSchemaDecodesExactlyWhatItsTypeAdmitsAndRefusesTheRest:-:0.1.0.0"
				),
				reason:
					"a sitting key of -1n, an int8 outside qti-pie's SittingKey, which a step input of metis's essay binding decodes through the key's schema: refused by the declared domain, never decoded (the floor's first failure under the parse that skips the member check)",
				since: "2026-11-27"
			}
		],
		kills: [
			{
				file: "packages/engine/src/domain/parser.ts",
				original:
					'\tconst judged = [{ name: "value", type, writing: { kind: "caller" } }] as const\n',
				replacement:
					'\tconst judged = [{ name: "value", type: described.scalar, writing: { kind: "caller" } }] as const\n',
				why: "The checker is the type the builder read the field as, outside any schema, which holds no predicate table: a negative sitting key and a handle past four characters, which the domain's predicate refuses, are decoded where admission refuses them, or the judge finds no predicate to evaluate."
			},
			{
				file: "packages/engine/src/domain/parser.ts",
				original: "\t\t\treturn outsideDomain(judge, judged, () => read.value) === undefined\n",
				replacement: "\t\t\treturn true\n",
				why: "The parse skips the member check and decodes every value of its base: a negative sitting key, a handle past four characters or outside its pattern, a slug past three, which the type refuses, is decoded where admission refuses it."
			},
			{
				file: "packages/engine/src/domain/parser.ts",
				original: "\t\t\tconst read = admitValue(spec, value)\n",
				replacement: "\t\t\tconst read = Result.ok(value)\n",
				why: "The parse reads no value as its base's type: a sitting key past int8's range is held to the predicate alone, refused by its domain where admission refuses it by its type, and a text holding NUL reaches the pattern."
			}
		]
	}
)
