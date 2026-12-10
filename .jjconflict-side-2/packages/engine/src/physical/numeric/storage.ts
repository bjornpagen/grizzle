import { isNonEmpty, mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import {
	exactParts,
	type FiniteParts,
	infinityParts,
	nanParts,
	negativeInfinityParts
} from "#compiler/core/decimal.ts"
import { identity } from "#compiler/core/identity.ts"
import {
	integerTypmodOf,
	type NumericBound,
	numericBoundOf,
	type ScalarType
} from "#compiler/ir/scalar.ts"
import type { ValueCheck } from "#compiler/physical/ddl/value-check.ts"
import { exactScaleOf } from "#compiler/scalar/exact.ts"
import { numericMaxFractionDigits, numericMaxIntegerDigits } from "#compiler/scalar/values/fault.ts"
import type { Expr } from "#compiler/sql/ast.ts"
import { and, binary, call, isIn, lit, lt, or, types } from "#compiler/sql/build.ts"

/**
 * An integer numeric's check, a storage form (physical/ddl/value-check.ts StorageForm).
 *
 * numeric(p, 0) is an integer type: its host value is a bigint (scalar/values/identity.ts CarrierSpec), and its column
 * `pg_catalog.numeric(p, 0) NOT NULL`. PostgreSQL's numeric(p, 0) holds NaN as well, which no bigint spells, so the
 * column, and a variant's arm field of it, carries the named CHECK of the integers:
 *
 *     CONSTRAINT "__ledger_points_integer_<digest>" CHECK (("points" <> 'NaN'::numeric) IS TRUE)
 *
 * The codec's host boundary admits a bigint alone, a literal of the type refuses NaN, and a cast into it is defined only
 * on a value proved no NaN (scalar/values/decimal.ts normalizeNumeric, scalar/compute/lower.ts fitsTarget), so it
 * refuses only a direct writer. Its name is the naming door's hashed integerCheck.
 */
export const integerNumeric = (type: ScalarType): ReadonlyArray<ValueCheck> =>
	integerTypmodOf(type) === undefined ? [] : [integerCheck]

const integerCheck: ValueCheck = {
	generationProves: false,
	named: identity.integerCheck,
	predicate: (value: Expr): Expr => binary("<>", value, lit.decimal(nanParts, types.numeric)),
	reason: {
		kind: "type",
		of: (relation: string, field: string): string =>
			`the integers a bigint spells of ${relation}.${field}: numeric(p, 0) holds no NaN`
	}
}

/**
 * An exact field's check, a storage form (physical/ddl/value-check.ts StorageForm).
 *
 * An exact integer or exact money field (scalar/exact.ts) is PostgreSQL's numeric of no typmod, its column
 * `pg_catalog.numeric NOT NULL`, which holds every display scale, NaN and the infinities as well, none of which its host
 * value spells: a bigint has no fraction, and a Money no other scale than money's. So the column, and a variant's arm
 * field of it, carries the named CHECK of the values at its type's one scale (exactScaleOf):
 *
 *     CONSTRAINT "__ledger_total_exact_<digest>" CHECK (("pg_catalog"."scale"("total") = 2) IS TRUE)
 *
 * scale() of NaN or an infinity is NULL, which IS TRUE refuses, so the one comparison refuses them too, and a value at
 * another scale, 5.0 for an integer, 1.5 for an amount, which would read back as another text. The codec's host boundary
 * admits a bigint or a Money alone, which it writes at that scale, and integer and money arithmetic make values at it,
 * so it refuses only a direct writer. Its name is the naming door's hashed exactCheck.
 */
export const exactNumeric = (type: ScalarType): ReadonlyArray<ValueCheck> => {
	const scale = exactScaleOf(type)
	return scale === undefined
		? []
		: [
				{
					generationProves: false,
					named: identity.exactCheck,
					predicate: (value: Expr): Expr =>
						binary("=", call("scale", [value]), lit.int(scale, types.integer)),
					reason: {
						kind: "type",
						of: (relation: string, field: string): string =>
							`the values its host spells of ${relation}.${field}: numeric at scale ${scale}, never NaN or an infinity`
					}
				}
			]
}

/**
 * 10^digits, the magnitude a bound's finite values stay below, as a numeric literal's parts: a coefficient of `digits`
 * zeros at scale 0, or 1 at scale -digits below one.
 */
const powerOfTen = (digits: number): FiniteParts =>
	digits >= 0 ? exactParts(10n ** BigInt(digits), 0) : exactParts(1n, -digits)

/**
 * The parts of a computed numeric's bound (ir/scalar.ts NumericBound) narrower than numeric's own limits, each a
 * predicate over a finite value: at most `scale` fraction digits, `min_scale(v) <= scale`, and below 10^digits in
 * magnitude, `abs(v) < 1e<digits>`, each left out where numeric's own limit states it already.
 */
const narrowerParts = (bound: NumericBound): ReadonlyArray<(value: Expr) => Expr> => [
	...(bound.scale < numericMaxFractionDigits
		? [
				(value: Expr): Expr =>
					binary("<=", call("min_scale", [value]), lit.int(bound.scale, types.integer))
			]
		: []),
	...(bound.digits < numericMaxIntegerDigits
		? [
				(value: Expr): Expr =>
					lt(call("abs", [value]), lit.decimal(powerOfTen(bound.digits), types.numeric))
			]
		: [])
]

/**
 * A computed numeric's check, a storage form (physical/ddl/value-check.ts StorageForm).
 *
 * numeric.within(digits, scale) is numeric of no typmod within a computed numeric's bound (ir/scalar.ts
 * NumericBound): its column is `pg_catalog.numeric NOT NULL`, which holds every numeric value, so the column, and a
 * variant's arm field of it, carries the named CHECK of the bound where some part of it is narrower than numeric's own
 * limits (narrowerParts), NaN and the infinities passing as numeric of no typmod holds them:
 *
 *     CONSTRAINT "__ledger_total_bound_<digest>" CHECK ((("total" IN ('NaN'::numeric, 'Infinity'::numeric,
 *       '-Infinity'::numeric)) OR ((min_scale("total") <= 2) AND (abs("total") < '100000'::numeric))) IS TRUE)
 *
 * The codec's host boundary admits a value of the bound alone, as a literal written into the column is (values/decimal.ts
 * withinBound), so it refuses only a direct writer. Its name is the naming door's hashed boundCheck.
 */
export const boundedNumeric = (type: ScalarType): ReadonlyArray<ValueCheck> => {
	const bound = numericBoundOf(type)
	const parts = bound === undefined ? [] : narrowerParts(bound)
	return bound === undefined || !isNonEmpty(parts)
		? []
		: [
				{
					generationProves: false,
					named: identity.boundCheck,
					predicate: (value: Expr): Expr =>
						or([
							isIn(value, [
								lit.decimal(nanParts, types.numeric),
								lit.decimal(infinityParts, types.numeric),
								lit.decimal(negativeInfinityParts, types.numeric)
							]),
							and(mapNonEmpty(parts, (part) => part(value)))
						]),
					reason: {
						kind: "type",
						of: (relation: string, field: string): string =>
							`the computed numeric bound of ${relation}.${field}: NaN, an infinity, or a value below 10^${bound.digits} in magnitude of at most ${bound.scale} fraction digits`
					}
				}
			]
}
