/**
 * The engine's facade for a stored type's host codec, its parse (domain/parser.ts) and a variant's identity image
 * (domain/digest.ts), which the shell's domain entry (@bjornpagen/grizzle/domain) reads the engine through: the parse,
 * the image and the types they are stated over, and nothing a served process loads, so the runtime facade
 * (plan/runtime.ts) holds none of it.
 */

export { variantDigestOf } from "#compiler/domain/digest.ts"
export { fieldParserOf, type FieldRefused } from "#compiler/domain/parser.ts"
export type { CodecFault } from "#compiler/core/errors.ts"
export type { Sha256 } from "#compiler/scalar/values/sha256.ts"
export type { Unmarked } from "#compiler/types/core/phantom.ts"
export type {
	FieldBase,
	Infer,
	MintKey,
	NoWriting,
	VariantField,
	VariantValueOf
} from "#compiler/types/fields/field.ts"
