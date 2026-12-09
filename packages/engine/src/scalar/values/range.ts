import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { ValueFault } from "#compiler/core/errors.ts"
import { int4Max, int4Min, int8Max, int8Min } from "#compiler/core/integers.ts"
import { type CalendarDate, dayNumber, toCalendarDate } from "#compiler/ir/date.ts"
import type { RangeEndpointCarrier } from "#compiler/ir/scalar.ts"

/**
 * The RangeValue carrier of range(endpoint).
 *
 * A range is a nonempty bounded half-open interval [start, end) of integers or of days: start < end, both finite.
 * Endpoints are int4 (int4range, a JavaScript integer number), int8 (int8range, a bigint), or a domain
 * over one of them, whose brand the type parameter carries, or date (daterange, a CalendarDate, the days of its text
 * order, which is the calendar's). There are no unbounded, empty or closed-bound ranges, so the host
 * value is exactly the two endpoints, and the half-open text '[start,end)' is PostgreSQL's canonical range output.
 * An exclusive end equal to the type's maximum is valid. A fixed-width range type, range.fixed(endpoint, width),
 * admits only a value whose end - start is that width, a count of days over date, so a grizzle write never reaches the
 * column's width CHECK (physical/range/storage.ts).
 */
export type RangeValue<E> = { readonly start: E; readonly end: E }

/**
 * Whether a value has a range's host type over endpoints `is` holds: an object of a start and an end, each one. It checks
 * the type only, never a range's order or width, which its admission reads (rangeOf, live/wire.ts's parse).
 */
export const isRangeOf =
	<E>(is: (value: unknown) => value is E) =>
	(value: unknown): value is RangeValue<E> =>
		typeof value === "object" &&
		value !== null &&
		"start" in value &&
		"end" in value &&
		is(value.start) &&
		is(value.end)

/**
 * The host type of each endpoint representation: a JavaScript integer for int4range, a bigint for int8range, a
 * CalendarDate for daterange.
 */
export interface RangeEndpointHost {
	readonly int4: number
	readonly int8: bigint
	readonly date: CalendarDate
}

const endpointChecks: {
	readonly [P in RangeEndpointCarrier]: (
		value: unknown
	) => Result.Result<RangeEndpointHost[P], ValueFault>
} = {
	int4: (value) => {
		if (
			typeof value !== "number" ||
			!Number.isInteger(value) ||
			value < int4Min ||
			value > int4Max
		) {
			return Result.err("rangeEndpoint")
		}
		return Result.ok(value === 0 ? 0 : value)
	},
	int8: (value) => {
		if (typeof value !== "bigint" || value < int8Min || value > int8Max) {
			return Result.err("rangeEndpoint")
		}
		return Result.ok(value)
	},
	date: (value) => {
		const day = toCalendarDate(value)
		return day.ok ? day : Result.err("rangeEndpoint")
	}
}

/** Each endpoint's units from its type's origin, by its carrier: an integer itself, a date its day number. */
const endpointUnits: {
	readonly [P in RangeEndpointCarrier]: (value: RangeEndpointHost[P]) => bigint
} = {
	int4: BigInt,
	int8: (value) => value,
	date: (value) => BigInt(dayNumber(value))
}

const checkEndpoint = <P extends RangeEndpointCarrier>(
	endpoint: P,
	value: unknown
): Result.Result<RangeEndpointHost[P], ValueFault> => {
	const check: (value: unknown) => Result.Result<RangeEndpointHost[P], ValueFault> =
		endpointChecks[endpoint]
	return check(value)
}

/**
 * A range from a host value: an object with exactly the own fields start and end, both endpoints of `endpoint`, with
 * start < end and, for a fixed width, end - start = width, computed exactly. The result is a fresh frozen object, so
 * no caller keeps a mutable handle on it.
 *
 * Own members, so `in` holds; it narrows the value to an object that has them.
 */
export const admitRange = <P extends RangeEndpointCarrier>(
	endpoint: P,
	value: unknown,
	width: bigint | undefined
): Result.Result<RangeValue<RangeEndpointHost[P]>, ValueFault> => {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		return Result.err("rangeType")
	}
	const proto: unknown = Object.getPrototypeOf(value)
	if (proto !== Object.prototype && proto !== null) {
		return Result.err("rangeType")
	}
	const keys = Reflect.ownKeys(value)
	if (keys.length !== 2 || !Object.hasOwn(value, "start") || !Object.hasOwn(value, "end")) {
		return Result.err("rangeType")
	}
	if (!("start" in value) || !("end" in value)) {
		return Result.err("rangeType")
	}
	const range = makeRange(endpoint, value.start, value.end)
	if (width === undefined || !range.ok) {
		return range
	}
	const units: (value: RangeEndpointHost[P]) => bigint = endpointUnits[endpoint]
	return units(range.value.end) - units(range.value.start) === width
		? range
		: Result.err("rangeWidth")
}

/** A range from its two endpoints. */
export const makeRange = <P extends RangeEndpointCarrier>(
	endpoint: P,
	start: unknown,
	end: unknown
): Result.Result<RangeValue<RangeEndpointHost[P]>, ValueFault> => {
	const s = checkEndpoint(endpoint, start)
	if (!s.ok) {
		return Result.err(s.error)
	}
	const e = checkEndpoint(endpoint, end)
	if (!e.ok) {
		return Result.err(e.error)
	}
	if (!(s.value < e.value)) {
		return Result.err("rangeOrder")
	}
	return Result.ok(Object.freeze({ start: s.value, end: e.value }))
}

/** PostgreSQL's range order over nonempty bounded ranges (range_cmp): by start, then by end. */
export const compareRange = <E extends number | bigint | CalendarDate>(
	a: RangeValue<E>,
	b: RangeValue<E>
): -1 | 0 | 1 => {
	if (a.start !== b.start) {
		return a.start < b.start ? -1 : 1
	}
	if (a.end !== b.end) {
		return a.end < b.end ? -1 : 1
	}
	return 0
}

/** The canonical range text, as int4range, int8range and daterange output write a half-open range. */
export const rangeText = <E extends number | bigint | CalendarDate>(range: RangeValue<E>): string =>
	`[${range.start},${range.end})`
