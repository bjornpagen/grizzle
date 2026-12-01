/** What schema-of.test.ts reads: its fields, their schemas, the schema its oracle admits rows of, its space. */

import { array, characterOf, type Gen, int } from "@bjornpagen/testing/gen"
import { Array as Arr, Result } from "effect"
import { schemaOf } from "#adapter/public/domain.ts"
import { rowEvaluator } from "#adapter/public/host.ts"
import { fieldParserOf } from "#compiler/domain/parser.ts"
import { Logic, Num, Text } from "#compiler/public/compute.ts"
import { relation } from "#compiler/public/dynamic.ts"
import { domain, type Infer, int8 } from "#compiler/public/fields.ts"
import { schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"

const sittingKeyKey = Symbol("SittingKey")
const handleKey = Symbol("Handle")

/**
 * A sitting's key as qti-pie declares it (its ledger's keys.ts SittingKey), the domain metis's essay binding reads a
 * sitting's stage by: any nonnegative bigint, its base int8.
 */
const SittingKey = domain<typeof sittingKeyKey>()("SittingKey", int8, (k) =>
	Num.within(k, 0n, 2n ** 63n - 1n)
)

/**
 * A handle: a text of one to eight lowercase letters, its base's pattern, and of at most four characters, its own
 * predicate, so a value is refused by either level of its domain.
 */
const Handle = domain<typeof handleKey>()("Handle", str.regex("^[a-z]{1,8}$"), (v) =>
	Logic.le(Text.charLength(v), 4)
)

/** A slug: a refined text of no consumer's domain, one to three lowercase letters, as metis's Email is a pattern alone. */
const Slug = str.regex("^[a-z]{1,3}$")

/**
 * Each field's schema, its checker derived from the field where it is built, a domain's by its key's holder, as
 * qti-pie builds SittingKey's beside its mint; and each field's parse beneath it, whose refusal says which level
 * refused a value.
 */
export const SittingKeySchema = schemaOf(SittingKey, sittingKeyKey)
export const HandleSchema = schemaOf(Handle, handleKey)
export const SlugSchema = schemaOf(Slug)
export const sittingKeyParser = fieldParserOf<Infer<typeof SittingKey>>(SittingKey, [sittingKeyKey])
export const handleParser = fieldParserOf<Infer<typeof Handle>>(Handle, [handleKey])
export const slugParser = fieldParserOf<Infer<typeof Slug>>(Slug, [])

/**
 * The relations the oracle admits a row of each value in, by the dynamic door, whose rows are records of any value, so a
 * case states a value its type refuses, which no row of a typed relation holds.
 */
export const Stages = relation("Stages", { stage: SittingKey }, ["stage"])
export const Handles = relation("Handles", { handle: Handle }, ["handle"])
export const Slugs = relation("Slugs", { slug: Slug }, ["slug"])

/** The oracle: rowEvaluator's admission of a row, which holds each field to its type and its domain within a schema. */
export const evaluator = Result.getOrThrow(
	rowEvaluator(schema("Parsed", [Stages, Handles, Slugs], []))
)

/** A case: a value of one field's base, as a caller hands it to the field's schema. */
export type ParseCase =
	| { readonly field: "SittingKey"; readonly value: bigint }
	| { readonly field: "Handle"; readonly value: string }
	| { readonly field: "Slug"; readonly value: string }

/**
 * A bigint at a power of two, by sign, exponent and a step of at most two either side: zero and one, every edge of int8
 * (2^63 - 1, -2^63 and one past each) and of the key's own range (0 and -1), and values far past int8 either way.
 */
const bigintGen: Gen<bigint> = (source) => {
	const negative = source.draw(int(0, 1)) === 1
	const exponent = source.draw(int(0, 65))
	const step = source.draw(int(-2, 2))
	return (negative ? -1n : 1n) * 2n ** BigInt(exponent) + BigInt(step)
}

/**
 * A text of up to ten characters of lowercase letters, an uppercase one and NUL: inside the patterns and the handle's
 * predicate, past its predicate's four characters and the slug's three, outside the patterns, empty, and holding NUL,
 * which text's input function refuses before any domain reads it.
 */
const textGen: Gen<string> = (source) =>
	Arr.join(source.draw(array(characterOf(["a", "b", "Z", "\u0000"]), { min: 0, max: 10 })), "")

/** A case of any field. */
export const parseCaseGen: Gen<ParseCase> = (source) => {
	switch (source.draw(int(0, 2))) {
		case 0:
			return { field: "SittingKey", value: source.draw(bigintGen) }
		case 1:
			return { field: "Handle", value: source.draw(textGen) }
		default:
			return { field: "Slug", value: source.draw(textGen) }
	}
}
