import { orThrow } from "#compiler/core/canonical.ts"
import { type Column, convertColumn } from "#compiler/core/decoder.ts"
import { malformedDescription } from "#compiler/core/errors.ts"
import { int4Max, int8Max } from "#compiler/core/integers.ts"
import { captureLoc, SourceLoc } from "#compiler/core/loc.ts"
import { dayNumber, lastCalendarDate } from "#compiler/ir/date.ts"
import type { RangeCarrier } from "#compiler/ir/scalar.ts"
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
				throw malformedDescription(
					captureLoc("range width", []),
					`a range width over date: a JavaScript integer count of days 1-${most}`
				)
			}
			return width
		}
		case "range4":
			if (typeof width !== "number" || !Number.isInteger(width) || width < 1 || width > int4Max) {
				throw malformedDescription(
					captureLoc("range width", []),
					`a range width over int4: a JavaScript integer 1-${int4Max}`
				)
			}
			return width
		case "range8":
			if (typeof width !== "bigint" || width < 1n || width > int8Max) {
				throw malformedDescription(
					captureLoc("range width", []),
					`a range width over int8: a bigint 1-${int8Max}`
				)
			}
			return width
	}
}

/** A range's column of the carrier its range term's admission gave (query/build/terms.ts r.range). */
export const rangeColumn = <A>(carrier: RangeCarrier): Column<RangeValue<A>> =>
	convertColumn({ carrier })

/**
 * range(endpoint, width?): a bounded half-open extent over an integer or a date endpoint.
 *
 * RangeValue support is a separately admitted capability: an endpoint is a descriptor whose type has the
 * registry's rangeEndpoint capability, which is exactly int4, int8, date and domains over them, aliases
 * included. Every other endpoint is refused with a capability diagnostic naming the endpoint type, the operation and
 * the missing capability: smallint (int4range plus endpoint bounds would be required), numeric, the floats and money.
 * There is no slow mode and no custom range type.
 *
 * The range is of the carrier the registry gives its endpoint's type (scalar/registry.ts rangeType): range4, int4range,
 * over an integer endpoint, range8, int8range, over a bigint one and rangeDate, daterange, over a date; a domain
 * endpoint keeps the base range, and its endpoints are branded. Its SQL name is its carrier's (carrierSql) and its
 * environment its endpoint's (partsEnv), so the descriptor is of the type its endpoint's makes. The optional width fixes
 * the extent's length, upper - lower, a positive value of the endpoint's base type: a JavaScript integer up to int4Max
 * over integer, a bigint up to int8Max over bigint (core/integers.ts), a JavaScript integer count of days over date.
 *
 * The range's column reads range_out's "[start,end)" once and converts each endpoint by its carrier's conversion
 * (scalar/values/convert.ts), its host type A its caller's (public/fields.ts range): over a domain, the branded
 * endpoints, so range(Cents) yields RangeValue<Cents>.
 *
 * The admission core of range: a JavaScript caller can pass anything as the endpoint, as the width and in `extra`, the
 * arguments after it: an undefined width is range(endpoint), one width range(endpoint, width), and more are refused.
 * Every argument is read once, here; the Description holds the width normalized and the descriptor the width as given.
 */
export const rangeField = <A, W>(
	endpoint: unknown,
	width: W | undefined,
	extra: ReadonlyArray<unknown>
) => {
	if (extra.length > 0) {
		throw malformedDescription(captureLoc("range", []), "range(endpoint) or range(endpoint, width)")
	}
	const described = describeFieldOrThrow(endpoint, SourceLoc("range endpoint", []))
	const loc = captureLoc(`range(${described.sql})`, [])
	const { carrier } = orThrow(rangeType(described.scalar, undefined, loc))
	const given = width === undefined ? undefined : widthOf(carrier, width)
	const column = rangeColumn<A>(carrier)
	return defineField(
		{},
		carrierSql[carrier],
		{
			kind: "range",
			endpoint: described.desc,
			width: given === undefined ? undefined : BigInt(given)
		},
		given === undefined
			? { endpoint: described, column }
			: { endpoint: described, width: given, column },
		loc,
		partsEnv([described.scalar])
	)
}
