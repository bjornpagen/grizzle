/**
 * A variant's identity image of a host value (variantDigestOf): Variant.digest as PostgreSQL computes it
 * (scalar/variant-digest.ts), the host's twin of the term, so a host that holds a value names it as a generated digest
 * field of it does.
 */

import * as Result from "@bjornpagen/grizzle-text/base/result"
import { malformedDescription } from "#compiler/core/errors.ts"
import { captureLoc } from "#compiler/core/loc.ts"
import { type FieldRefused, fieldCheckOf } from "#compiler/domain/parser.ts"
import { baseOf } from "#compiler/ir/scalar.ts"
import { describeFieldOrThrow } from "#compiler/scalar/registry.ts"
import { hostOf } from "#compiler/scalar/values/identity.ts"
import type { Sha256 } from "#compiler/scalar/values/sha256.ts"
import { variantImage } from "#compiler/scalar/variant-digest.ts"

/**
 * The identity image of `variant`'s values: a value read as the variant's column holds it, by the check a parse reads
 * it by (domain/parser.ts fieldCheckOf), its admission and its arms' checks and fields' domains, under the codes a
 * first installation of its rosters holds, then imaged as PostgreSQL images it (variantImage, its plan built once), which reads
 * handles, never codes; or its refusal for a value its column refuses, which no row holds, the codec's fault or its
 * domain's. It mints no value, so it takes no key. A descriptor that is no variant is refused as MalformedDescription.
 */
export const variantDigestOf = (
	variant: unknown
): ((value: unknown) => Result.Result<Sha256, FieldRefused>) => {
	const loc = captureLoc("digestOf", [])
	const described = describeFieldOrThrow(variant, loc)
	const base = baseOf(described.scalar)
	if (base.carrier !== "variant") {
		throw malformedDescription(loc, "a variant, variant(name, roster, arms)")
	}
	const { check } = fieldCheckOf(described, loc)
	const image = variantImage(base.variant)
	return (value) => Result.map(check(value), (admitted) => image(hostOf("variant", admitted)))
}
