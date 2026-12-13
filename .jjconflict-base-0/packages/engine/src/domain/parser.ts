/**
 * A field's values parsed on the host (fieldParserOf): the checked mint of a consumer's domain and the parse of any
 * other stored type, the one parse of a value of its base into its host type at a boundary, where mintOf(key) is the
 * unchecked one. Its checker is a fact of the field value alone, derived where the parser is built: the field's type
 * as a schema's compile types it, every domain's predicate a host-evaluable table (scalar/compute/total.ts
 * schemaEnvOf, over the rosters its type reads and a pattern table of its own), the codes of those rosters, first
 * drawn, and the automata its patterns are matched by; the parse runs the one judgment of a value's domain on the host
 * (runtime/write/witness.ts outsideDomain) over it. No file holds a checker, so a module that builds a parser reads
 * nothing `grizzle generate` writes: a configuration whose modules build parsers loads whatever its migrations
 * directory holds, and the generate that rewrites that directory always runs.
 */

import * as Result from "@bjornpagen/grizzle-text/base/result"
import { carrierSpecOf, rostersIn } from "#compiler/codec/scalar.ts"
import { nominal } from "#compiler/core/brand.ts"
import { orThrow } from "#compiler/core/canonical.ts"
import type { CodecFault } from "#compiler/core/errors.ts"
import { captureLoc, type SourceLoc } from "#compiler/core/loc.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { type ScalarType, typeLabel } from "#compiler/ir/scalar.ts"
import { judgeOf, outsideDomain } from "#compiler/runtime/write/witness.ts"
import { schemaEnvOf } from "#compiler/scalar/compute/total.ts"
import { admitMintKey } from "#compiler/scalar/domain.ts"
import { type Described, describeFieldOrThrow, scalarTypeOf } from "#compiler/scalar/registry.ts"
import { admitValue, type HostValue } from "#compiler/scalar/values/identity.ts"
import { AnalyzedPatterns } from "#compiler/text/refinement.ts"

/**
 * A value a field's type refuses on the host, as PostgreSQL refuses it before it stores it: one of no value of its base
 * type, which the type's input function refuses, by the codec's fault (ValueRefused); or one outside its domain, a
 * consumer's domain's predicate, a pattern or a variant's arm check, which a domain's CHECK refuses (23514,
 * DomainRefused).
 */
export type FieldRefused =
	| { readonly _tag: "ValueRefused"; readonly fault: CodecFault }
	| { readonly _tag: "DomainRefused" }

/**
 * A field's parse (fieldParserOf): its type as PostgreSQL names it, which a refusal names, and the parse of a value
 * into its host type H, the value its admission read where the field's type holds it, else its refusal.
 */
interface FieldParser<H> {
	readonly label: string
	readonly parse: (value: unknown) => Result.Result<H, FieldRefused>
}

/**
 * A field's check of a value (fieldCheckOf): its type as a schema's compile types it, its label, and the reading of a
 * value as the field holds it, the value its admission read, or its refusal.
 */
export interface FieldCheck {
	readonly type: ScalarType
	readonly label: string
	readonly check: (value: unknown) => Result.Result<HostValue | Uint8Array, FieldRefused>
}

/**
 * The check of the values of a field `described` describes, derived once, here (see the header): its type as a
 * schema's compile types it, read under `loc`. `check(value)` reads the value as its base's type by the admission
 * every caller's value of a field meets (scalar/values/identity.ts admitValue), under the codes of the rosters its type
 * reads, and holds it to the field's type by the one judgment of a value's domain on the host, over its patterns'
 * automata (runtime/write/witness.ts outsideDomain): the value the admission read where both hold it, which the
 * judgment judged and the caller's own value never stands in for (a variant's frozen record, a range's and a set's
 * copies), else its refusal (FieldRefused). A domain whose predicate does not type is refused, as its schema's compile
 * refuses it. A parse (fieldParserOf) and a variant's image (domain/digest.ts variantDigestOf) read a value by it.
 */
export const fieldCheckOf = (described: Described, loc: SourceLoc): FieldCheck => {
	const rosters = rostersIn(described.scalar)
	const patterns = new AnalyzedPatterns()
	const type = orThrow(
		scalarTypeOf(
			described.desc,
			schemaEnvOf((name) => rosters.find((roster) => roster.closed === name), patterns, new Map()),
			loc
		)
	)
	const spec = carrierSpecOf(type, firstCodebook(rosters))
	const judge = judgeOf(new Map(), patterns)
	const judged = [{ name: "value", type, writing: { kind: "caller" } }] as const
	return Object.freeze({
		type,
		label: typeLabel(type),
		check: (value: unknown): Result.Result<HostValue | Uint8Array, FieldRefused> => {
			const read = admitValue(spec, value)
			if (!read.ok) {
				return Result.err({ _tag: "ValueRefused", fault: read.error })
			}
			return outsideDomain(judge, judged, () => read.value) === undefined
				? read
				: Result.err({ _tag: "DomainRefused" })
		}
	})
}

/**
 * The parse of `field`'s values, its check derived once (fieldCheckOf), under `keys`, the keys a mint into the field
 * takes (types/fields MintKey), one for each consumer's domain the field holds a value of at any depth, a chain's own
 * first, a range's endpoint's and a variant's arms' fields' among them, each refused as mintOf refuses it, so only the
 * holder of a domain's keys builds a parser of a value holding one; a field of no consumer's domain takes none.
 * `parse(value)` is the check's reading of it, the value admitted, its host value H, else its refusal. A value that is
 * no descriptor, which a JavaScript caller may pass, is refused as MalformedDescription, as a builder refuses one.
 */
export const fieldParserOf = <H>(field: unknown, keys: ReadonlyArray<unknown>): FieldParser<H> => {
	const loc = captureLoc("schemaOf", [])
	const described = describeFieldOrThrow(field, loc)
	admitMintKey(
		described.desc,
		keys,
		loc,
		"schemaOf(field): a field of no consumer's domain takes no key",
		"schemaOf(field, ...keys)"
	)
	const { label, check } = fieldCheckOf(described, loc)
	/** The claim the parse proves: a value admission read and the judgment holds is one of the field's host type. */
	const held = nominal<unknown, H>()
	return Object.freeze({
		label,
		parse: (value: unknown): Result.Result<H, FieldRefused> => Result.map(check(value), held)
	})
}
