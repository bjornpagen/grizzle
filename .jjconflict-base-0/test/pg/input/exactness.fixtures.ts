/** What the properties of exactness.test.ts read: its spaces, models and helpers. */

import {
	array,
	boolean,
	codePoint,
	element,
	type Gen,
	int,
	map,
	oneOf,
	string,
	weighted
} from "@bjornpagen/testing/gen"
import { bigint, double, float, uuid } from "@bjornpagen/testing/values"
import { Array as Arr, Record as Rec, String as Str } from "effect"
import { resultTextCasts } from "#compiler/codec/scalar.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import { wildcardText } from "#compiler/scalar/compute/types.ts"
import { plainType } from "#compiler/scalar/native.ts"
import { Numeric } from "#compiler/scalar/values/decimal.ts"
import {
	canonicalText,
	type Carrier,
	type CarrierSpec,
	compareValues,
	isHostValue
} from "#compiler/scalar/values/identity.ts"
import { Money } from "#compiler/scalar/values/money.ts"
import { scalarOf } from "#test/support/fixtures/ir/scalar.ts"
import { anyTexts } from "#test/support/storable.ts"
import { decimalGen } from "#test/support/unit/values/support.ts"

/**
 * The numeric(p, s) columns the property sends values of, each by its label, its precision and its scale beside it
 * (numericColumn holds the label to them).
 */
const numericShapes = {
	"numeric(5, 2)": [5, 2],
	"numeric(3, 0)": [3, 0],
	"numeric(10, 4)": [10, 4],
	"numeric(4, -2)": [4, -2],
	"numeric(2, 3)": [2, 3],
	"numeric(38, 12)": [38, 12]
} as const satisfies Readonly<Record<string, readonly [number, number]>>

type NumericLabel = keyof typeof numericShapes

/** The label of each column type (columns), the roster the property's features name. */
type ColumnLabel =
	| NumericLabel
	| "real"
	| "double precision"
	| "money"
	| "smallint"
	| "integer"
	| "bigint"
	| "uuid"
	| "date"
	| "text"
	| "boolean"

/** One column type the property sends values of: its label, its type, its PostgreSQL spelling and its values. */
interface Column {
	readonly label: ColumnLabel
	readonly type: ScalarType
	readonly sql: string
	readonly values: Gen<unknown>
}

/**
 * A numeric(p, s) column, its values any value of its host type, and now and then one of no numeric's: a Numeric and a
 * JavaScript number or text, but numeric(p, 0)'s host value a bigint since 4da9792ba, an integer type's, from the edges
 * of its precision and past them, beside a Numeric, a number and a text, none of which it admits.
 */
const numericColumn = (label: NumericLabel): Column => {
	const [precision, scale] = numericShapes[label]
	if (`numeric(${precision}, ${scale})` !== label) {
		throw new Error(
			`the column ${label} is labelled apart from its precision ${precision} and scale ${scale}`
		)
	}
	const edge = 10n ** BigInt(precision)
	return {
		label,
		type: scalarOf({ kind: "numeric", precision, scale }, {}),
		sql: `numeric(${precision},${scale})`,
		values:
			scale === 0
				? weighted<unknown>([
						[12, bigint(-2n * edge, 2n * edge)],
						[1, element<unknown>([Numeric.of("1"), 1.5, "1"])]
					])
				: weighted<unknown>([
						[12, decimalGen],
						[1, element<unknown>([1.5, "1.5"])]
					])
	}
}

/** Doubles of every kind: binary32 values, doubles between them, the edges of binary32's range, and the specials. */
const anyReal: Gen<number> = oneOf([
	float(-3.4e38, 3.4e38),
	double(-Number.MAX_VALUE, Number.MAX_VALUE),
	map(float(-3.4e38, 3.4e38), (x) => x * (1 + Number.EPSILON)),
	element([
		0.1,
		-0,
		1 + 2 ** -23,
		1 + 2 ** -24,
		2 ** -149,
		2 ** -150,
		3.4028234663852886e38,
		3.4028235677973366e38,
		Number.NaN,
		Number.POSITIVE_INFINITY,
		Number.NEGATIVE_INFINITY
	])
])

/** The column types of no typmod, each spelled as PostgreSQL names it. */
const plainColumns: Arr.NonEmptyReadonlyArray<Column> = [
	{ label: "real", type: plainType("float4"), sql: "real", values: anyReal },
	{
		label: "double precision",
		type: plainType("float8"),
		sql: "double precision",
		values: oneOf<unknown>([anyReal, element<unknown>(["1.5", 1n, true])])
	},
	{
		label: "money",
		type: plainType("money"),
		sql: "money",
		values: oneOf<unknown>([
			map(bigint(-(2n ** 63n), 2n ** 63n - 1n), (n) => Money.of(n)),
			map(bigint(2n ** 63n, 2n ** 64n), (n) => Money.exact(n)),
			element<unknown>([12.5, "12.50"])
		])
	},
	{
		label: "smallint",
		type: plainType("int2"),
		sql: "smallint",
		values: oneOf<unknown>([int(-40000, 40000), element<unknown>([1.5, -0, 32767, -32768])])
	},
	{
		label: "integer",
		type: plainType("int4"),
		sql: "integer",
		values: oneOf<unknown>([
			int(-(2 ** 31), 2 ** 31 - 1),
			element<unknown>([2 ** 31, -(2 ** 31) - 1, 0.5, 1n])
		])
	},
	{
		label: "bigint",
		type: plainType("int8"),
		sql: "bigint",
		values: oneOf<unknown>([
			bigint(-(2n ** 64n), 2n ** 64n),
			element<unknown>([2n ** 63n - 1n, -(2n ** 63n), 1])
		])
	},
	{
		label: "uuid",
		type: scalarOf({ kind: "uuid" }, {}),
		sql: "uuid",
		values: oneOf<unknown>([
			uuid(4),
			map(uuid(7), (u) => Str.toUpperCase(u)),
			element<unknown>([
				"a0eebc999c0b4ef8bb6d6bb9bd380a11",
				"{a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11}"
			])
		])
	},
	{
		label: "date",
		type: plainType("date"),
		sql: "date",
		values: element<unknown>([
			"2026-11-11",
			"0001-01-01",
			"9999-12-31",
			"2024-02-29",
			"2023-02-29",
			"2026-1-1",
			"20261111",
			"10000-01-01"
		])
	},
	{
		label: "text",
		type: wildcardText,
		sql: "text",
		values: oneOf<unknown>([
			anyTexts(string(codePoint(0x20, 0x10ffff), { min: 0, max: 8 })),
			element<unknown>(["a\u0000b", "\ud800", "é", ""])
		])
	},
	{
		label: "boolean",
		type: plainType("bool"),
		sql: "boolean",
		values: oneOf<unknown>([boolean, element<unknown>([0, "true"])])
	}
]

export const columns: Arr.NonEmptyReadonlyArray<Column> = Arr.appendAll(
	Arr.map(Rec.keys(numericShapes), numericColumn),
	plainColumns
)

/** One case: a column and the values it sends, each with its position. */
interface Case {
	readonly column: Column
	readonly values: ReadonlyArray<unknown>
}

export const caseGen: Gen<Case> = (source) => {
	const column = source.draw(element(columns))
	return { column, values: source.draw(array(column.values, { min: 1, max: 40 })) }
}

export type ExactFeature =
	| `${ColumnLabel} stored exactly`
	| `${ColumnLabel} refused`
	| "numeric past its scale refused"
	| "real no binary32 value refused"

/**
 * Whether the parse kept the value drawn, `drawn`, as `parsed`: equal under the carrier's own order (identity.ts
 * compareValues), a uuid drawn in its lowercase spelling, the one spelling the parse changes beside a float's -0.
 */
export const keptValue = (spec: CarrierSpec, parsed: unknown, drawnValue: unknown): boolean => {
	const value =
		spec.carrier === "uuid" && typeof drawnValue === "string"
			? Str.toLowerCase(drawnValue)
			: drawnValue
	return sameHost(spec, parsed, value)
}

/** Whether two values are one host value of the spec's carrier, by its order and its one text. */
export const sameHost = (spec: CarrierSpec, a: unknown, b: unknown): boolean => {
	const carrier: Carrier = spec.carrier
	return (
		isHostValue(carrier, a) &&
		isHostValue(carrier, b) &&
		compareValues(spec, a, b) === 0 &&
		canonicalText(spec, a) === canonicalText(spec, b)
	)
}

/** The cast a column's stored value is read back through, as a delivery casts it (codec/scalar.ts resultTextCasts). */
export const readBackSql = (column: Column): string =>
	Arr.reduce(
		resultTextCasts(column.type),
		column.type.carrier === "money" ? "((c.v::numeric)::money)" : `(c.v::${column.sql})`,
		(expr, cast) => `(${expr})::${cast}`
	)
