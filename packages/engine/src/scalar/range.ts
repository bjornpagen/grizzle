import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { orThrow } from "#compiler/core/canonical.ts"
import { type Column, convertColumn } from "#compiler/core/decoder.ts"
import { malformedBy } from "#compiler/core/errors.ts"
import { int4Max, int8Max } from "#compiler/core/integers.ts"
import { captureLoc, SourceLoc } from "#compiler/core/loc.ts"
import { dayNumber, lastCalendarDate } from "#compiler/ir/date.ts"
import type { RangeCarrier } from "#compiler/ir/scalar.ts"
import type { RangeSql } from "#compiler/scalar/compute/tables.ts"
import {
	carrierSql,
	defineField,
	describeFieldOrThrow,
	partsEnv,
	rangeType
} from "#compiler/scalar/registry.ts"
import type { RangeValue } from "#compiler/scalar/values/range.ts"

/**
 * The width as the caller gave it, admitted, or the refusal: a positive value of the endpoint's base type, a count of
 * days over date, at most the days from 0001-01-01 to 9999-12-31. It is the caller's value itself, so the range's
 * `width` member is the value its caller typed.
 */
const widthOf = <W>(carrier: RangeCarrier, width: W): W & (number | bigint) => {
	switch (carrier) {
		case "rangeDate": {
			const most = dayNumber(lastCalendarDate)
			if (typeof width !== "number" || !Number.isInteger(width) || width < 1 || width > most) {
				throw malformedBy(captureLoc("range width", []), {
					kind: "declaration",
					fault: { kind: "rangeWidth", over: "date", most: String(most) }
				})
			}
			return width
		}
		case "range4":
			if (typeof width !== "number" || !Number.isInteger(width) || width < 1 || width > int4Max) {
				throw malformedBy(captureLoc("range width", []), {
					kind: "declaration",
					fault: { kind: "rangeWidth", over: "int4", most: String(int4Max) }
				})
			}
			return width
		case "range8":
			if (typeof width !== "bigint" || width < 1n || width > int8Max) {
				throw malformedBy(captureLoc("range width", []), {
					kind: "declaration",
					fault: { kind: "rangeWidth", over: "int8", most: String(int8Max) }
				})
			}
			return width
	}
}

/** A range's column of the carrier its range term's admission gave (query/build/terms.ts r.range). */
export const rangeColumn = <A>(carrier: RangeCarrier): Column<RangeValue<A>> =>
	convertColumn({ carrier })

/**
 * A range's endpoint as the admission core reads it: its descriptor, admitted by the one door of range endpoints
 * (scalar/registry.ts rangeType), which a JavaScript caller can pass anything as, and the range's carrier and column.
 *
 * RangeValue support is a separately admitted capability: an endpoint is a descriptor whose type has the registry's
 * rangeEndpoint capability, which is exactly int4, int8, date and domains over them, aliases included, an instant
 * never. Every other endpoint is refused with a capability diagnostic naming the endpoint type, the operation and the
 * missing capability: smallint (int4range plus endpoint bounds would be required), numeric, the floats, money and an
 * instant. There is no slow mode and no custom range type.
 *
 * The range is of the carrier the registry gives its endpoint's type: range4, int4range, over an integer endpoint,
 * range8, int8range, over a bigint one and rangeDate, daterange, over a date; a domain endpoint keeps the base range,
 * and its endpoints are branded. The range's column reads range_out's "[start,end)" once and converts each endpoint by
 * its carrier's conversion (scalar/values/convert.ts), its host type A its caller's (public/fields.ts range): over a
 * domain, the branded endpoints, so range(Cents) yields RangeValue<Cents>.
 */
const rangeEndpoint = <A>(endpoint: unknown, label: string, extra: ReadonlyArray<unknown>) => {
	if (extra.length > 0) {
		throw malformedBy(captureLoc(label, []), {
			kind: "declaration",
			fault: { kind: "extraArguments", label }
		})
	}
	const described = describeFieldOrThrow(endpoint, SourceLoc("range endpoint", []))
	const loc = captureLoc(`${label}(${described.sql})`, [])
	const { carrier } = orThrow(rangeType(described.scalar, undefined, loc))
	return { described, carrier, column: rangeColumn<A>(carrier), loc }
}

/**
 * A range's SQL type as its caller states it, `sqlOf`, read only once its endpoint is admitted (rangeEndpoint, or
 * query/build/terms.ts rangeTyping), so a caller's typed statement of it (public/fields.ts range, r.range, the range
 * over its endpoint's own SQL type) never reads a value no endpoint is: the SQL type of its carrier (carrierSql), held
 * to it, a defect otherwise.
 */
export const rangeSql = <S extends RangeSql>(
	carrier: RangeCarrier,
	sqlOf: (carrier: RangeCarrier) => S
): S => {
	const sql = sqlOf(carrier)
	if (sql !== carrierSql[carrier]) {
		defect(`a range over ${carrier}'s endpoint stated as ${sql}, not ${carrierSql[carrier]}`)
	}
	return sql
}

/**
 * range(endpoint): a bounded half-open extent over an integer or a date endpoint (rangeEndpoint), of any width. Its SQL
 * name is its carrier's (rangeSql) and its environment its endpoint's (partsEnv), so the descriptor is of the type
 * its endpoint's makes.
 */
export const rangeField = <A, S extends RangeSql>(
	endpoint: unknown,
	sqlOf: (carrier: RangeCarrier) => S,
	extra: ReadonlyArray<unknown>
) => {
	const { described, carrier, column, loc } = rangeEndpoint<A>(endpoint, "range", extra)
	return defineField(
		{},
		rangeSql(carrier, sqlOf),
		{ kind: "range", endpoint: described.desc, width: undefined },
		{ endpoint: described, column },
		loc,
		partsEnv([described.scalar])
	)
}

/**
 * range.fixed(endpoint, width): a range over `endpoint` (rangeEndpoint) whose every value is `width` wide, upper -
 * lower, a positive value of the endpoint's base type: a JavaScript integer up to int4Max over integer, a bigint up to
 * int8Max over bigint (core/integers.ts), a JavaScript integer count of days over date (widthOf). Every argument is
 * read once, here; the Description holds the width normalized and the descriptor the width as given.
 */
export const fixedRangeField = <A, W, S extends RangeSql>(
	endpoint: unknown,
	width: W,
	sqlOf: (carrier: RangeCarrier) => S,
	extra: ReadonlyArray<unknown>
) => {
	const { described, carrier, column, loc } = rangeEndpoint<A>(endpoint, "range.fixed", extra)
	const given = widthOf(carrier, width)
	return defineField(
		{},
		rangeSql(carrier, sqlOf),
		{ kind: "range", endpoint: described.desc, width: BigInt(given) },
		{ endpoint: described, width: given, column },
		loc,
		partsEnv([described.scalar])
	)
}
