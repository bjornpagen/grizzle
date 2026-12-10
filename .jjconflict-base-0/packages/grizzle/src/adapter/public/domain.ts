import { Effect, type Result, Schema, SchemaIssue } from "effect"
import { toResult } from "#adapter/engine.ts"
import {
	type FieldBase,
	fieldParserOf,
	type FieldRefused,
	type Infer,
	type MintKey,
	type NoWriting,
	type Sha256,
	type Unmarked,
	type VariantField,
	variantDigestOf,
	type VariantValueOf
} from "#compiler/plan/domain.ts"

/**
 * Public barrel: a stored type's host codec (engine domain/parser.ts, domain/digest.ts), which the domain entry
 * @bjornpagen/grizzle/domain re-exports, apart from the runtime entry, so a process that serves a login and decodes no
 * stored type's values loads none of the text analysis and the predicate lowering a checker is derived by.
 */

/**
 * schemaOf(field, ...keys): the Effect Schema of a stored type's values, the one decode of a value from outside, a
 * request's, a step input's, a wire's, into the field's host type, where mintOf(key) is the unchecked mint: a
 * consumer's domain, a closed id, a refined text, a variant, any field a relation declares. Its checker is derived from
 * the field where the schema is built (engine domain/parser.ts fieldParserOf), so no file holds it, and a module that
 * builds one reads nothing `grizzle generate` writes. It decodes a value exactly where PostgreSQL would store it in a
 * column of the field: one of no value of its base's type is refused by the codec's fault, one outside a domain's
 * predicate, a pattern or an arm's check by the domain, each an InvalidValue naming the type; any other value is
 * itself, its host type, `Marked<bigint, typeof centsKey>` for a domain over int8. Its encoded side is the host type
 * under no consumer's key (Unmarked), so `Schema.BigInt.pipe(Schema.decodeTo(schemaOf(Cents, centsKey)))` decodes a
 * wire's decimal text. `keys` are the keys a mint into the field takes (MintKey), one for each consumer's domain it
 * holds a value of at any depth: a domain's own first, then its base's; a range's or a variant's the keys of the
 * domains its endpoint or its arms' fields hold, `schemaOf(range(Cents), centsKey)`. Each is refused as mintOf refuses
 * it, so only their holder builds the schema, beside its mint: `export const Cents = gDomain.schemaOf(CentsField,
 * centsKey)`; a field of no consumer's domain takes none. A domain whose predicate does not
 * type is refused, thrown, as its schema's compile refuses it.
 */
export const schemaOf = <F extends FieldBase>(
	field: F & NoWriting<F>,
	...keys: MintKey<F>
): Schema.Codec<Infer<F>, Unmarked<Infer<F>>> => {
	const parser = fieldParserOf<Infer<F>>(field, keys)
	return Schema.declareConstructor<Infer<F>, Unmarked<Infer<F>>>()(
		[],
		() => (input, _, options) => {
			const parsed = parser.parse(input)
			if (parsed.ok) {
				return Effect.succeed(parsed.value)
			}
			const refusal = parsed.error
			return Effect.fail(
				new SchemaIssue.InvalidValue(
					{
						message:
							refusal._tag === "ValueRefused"
								? `no value of ${parser.label} (${refusal.fault})`
								: `a value outside ${parser.label}`
					},
					input,
					options
				)
			)
		},
		{ expected: parser.label }
	)
}

/**
 * digestOf(variant): a variant's identity image of a host value, `variant.digest` as PostgreSQL computes it
 * (scalar/variant-digest.ts), byte for byte: the SHA-256 of its arm's handle's digest and each of its fields'
 * fixed-width images, so a host that holds a value names the row a generated `digest` field keys it by. Every field an
 * arm holds has an image. A value its column would refuse is refused as schemaOf refuses it, a text holding NUL or an
 * int8 past its range by the codec's fault (ValueRefused), one an arm's check or a field's domain refuses by its domain
 * (DomainRefused), as no row holds it. It mints no value, so it takes no key.
 */
export const digestOf = <Name extends string, C, Arms>(
	variant: VariantField<Name, C, Arms>
): ((value: VariantValueOf<Arms>) => Result.Result<Sha256, FieldRefused>) => {
	const digest = variantDigestOf(variant)
	return (value) => toResult(digest(value))
}
