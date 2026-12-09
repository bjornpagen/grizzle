/**
 * A variant's identity image of a host value (variantDigestOf): Variant.digest as PostgreSQL computes it
 * (scalar/variant-digest.ts), the host's twin of the term, so a host that holds a value names it as a generated digest
 * field of it does.
 */

import * as Result from "@bjornpagen/grizzle-text/base/result"
import { carrierSpecOf, rostersIn } from "#compiler/codec/scalar.ts"
import { malformedDescription, ruleRefused } from "#compiler/core/errors.ts"
import type { CodecFault } from "#compiler/core/errors.ts"
import { captureLoc } from "#compiler/core/loc.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { baseOf } from "#compiler/ir/scalar.ts"
import { describeFieldOrThrow } from "#compiler/scalar/registry.ts"
import { admitValue, hostOf } from "#compiler/scalar/values/identity.ts"
import type { Sha256 } from "#compiler/scalar/values/sha256.ts"
import { digestible, hostVariantDigest, undigestible } from "#compiler/scalar/variant-digest.ts"

/**
 * The identity image of `variant`'s values, its spec and its codes derived once, here: a value read as the variant's by
 * the admission every caller's value of a field meets (scalar/values/identity.ts admitValue), under the codes a first
 * installation of its rosters holds, then imaged as PostgreSQL images it (hostVariantDigest), which reads handles,
 * never codes; or the codec's fault for a value its column refuses, which no row holds. A descriptor that is no
 * variant is refused as MalformedDescription, and a variant of an arm whose field has no image as its digest term is.
 */
export const variantDigestOf = (
	variant: unknown
): ((value: unknown) => Result.Result<Sha256, CodecFault>) => {
	const loc = captureLoc("digestOf", [])
	const type = describeFieldOrThrow(variant, loc).scalar
	const base = baseOf(type)
	if (base.carrier !== "variant") {
		throw malformedDescription(loc, "a variant, variant(name, roster, arms)")
	}
	if (!digestible(base.variant)) {
		throw ruleRefused(loc, undigestible)
	}
	const spec = carrierSpecOf(type, firstCodebook(rostersIn(type)))
	return (value) =>
		Result.map(admitValue(spec, value), (admitted) =>
			hostVariantDigest(base.variant, hostOf("variant", admitted))
		)
}
