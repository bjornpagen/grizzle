import * as Result from "@bjornpagen/grizzle-text/base/result"
import { assert, defined } from "@bjornpagen/testing/assert"
import { carrierSpecOf } from "#compiler/codec/scalar.ts"
import { type CompileError, malformedDescription } from "#compiler/core/errors.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import type { Codebook } from "#compiler/ir/codes.ts"
import type { CompletedOrder } from "#compiler/ir/rel.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import { Numeric } from "#compiler/scalar/values/decimal.ts"
import {
	type CarrierHost,
	type CarrierSpec,
	compareFacts
} from "#compiler/scalar/values/identity.ts"
import { Money } from "#compiler/scalar/values/money.ts"
import type { RangeValue } from "#compiler/scalar/values/range.ts"
import { isVector } from "#compiler/scalar/values/vector.ts"

/** The runtime merge of heading-group statements (R21), as a test orders decoded rows. */
interface MergeSpec {
	/** The common completed order, the discriminant among its keys. */
	readonly order: CompletedOrder
	/** The type of each ordered column, as the statements' decoders produce its host value. */
	readonly types: Readonly<Record<string, ScalarType>>
	/** The installation's codes: a closed id orders by its code, which its handle decodes from. */
	readonly codes: Codebook
}

type DecodedRow = { readonly [column: string]: unknown }

/** A range host value: both endpoints of one integer carrier (scalar/values/range.ts). */
const isRangeValue = (value: unknown): value is RangeValue<number> | RangeValue<bigint> =>
	typeof value === "object" &&
	value !== null &&
	"start" in value &&
	"end" in value &&
	((typeof value.start === "number" && typeof value.end === "number") ||
		(typeof value.start === "bigint" && typeof value.end === "bigint"))

/** A decoded value of an ordered column: the host value of some carrier (scalar/values/identity.ts CarrierHost). */
const isHostValue = (value: unknown): value is CarrierHost[keyof CarrierHost] =>
	typeof value === "number" ||
	typeof value === "bigint" ||
	typeof value === "boolean" ||
	typeof value === "string" ||
	value instanceof Numeric ||
	value instanceof Money ||
	isVector(value) ||
	isRangeValue(value)

/**
 * The comparator of decoded rows under a completed order: PostgreSQL's B-tree order per column (values/identity.ts
 * compareValues: numeric and float with NaN last, text in code point order, enums in roster order), reversed for a
 * descending key, and rows whose values tie then by their floats' zero signs (values/identity.ts compareFacts), as an
 * ORDER BY over facts orders them. A row whose ordered value is no host value fails the test.
 */
export const mergeComparator = (
	spec: MergeSpec
): Result.Result<(a: DecodedRow, b: DecodedRow) => number, CompileError> => {
	const keys: Array<{
		readonly column: string
		readonly sign: 1 | -1
		readonly spec: CarrierSpec
	}> = []
	for (const k of spec.order.keys) {
		const type = spec.types[k.column]
		if (type === undefined) {
			return Result.err(
				malformedDescription(
					SourceLoc(`heading-group merge on ${k.column}`, []),
					"an ordered column with a type"
				)
			)
		}
		keys.push({
			column: k.column,
			sign: k.dir === "asc" ? 1 : -1,
			spec: carrierSpecOf(type, spec.codes)
		})
	}
	/** A decoded row's value of the ordered column at `at`. */
	const valueOf =
		(row: DecodedRow) =>
		(at: number): CarrierHost[keyof CarrierHost] => {
			const { column } = defined(keys[at], "an ordered column")
			const value = row[column]
			assert.ok(isHostValue(value), `a decoded value of the ordered column ${column}`)
			return value
		}
	return Result.ok((a, b) => compareFacts(keys, valueOf(a), valueOf(b)))
}
