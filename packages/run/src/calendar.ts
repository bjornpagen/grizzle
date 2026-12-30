import { regex } from "arkregex"
import { Number as Num, Option, String as Str } from "effect"

const microsPerDay = 86_400_000_000n

/**
 * The civil date of a day count since 1970-01-01 (Howard Hinnant's days-to-civil, proleptic Gregorian): exact for
 * every day an int8 timestamp can name.
 */
const civil = (days: bigint): readonly [bigint, bigint, bigint] => {
	const z = days + 719_468n
	const era = (z >= 0n ? z : z - 146_096n) / 146_097n
	const doe = z - era * 146_097n
	const yoe = (doe - doe / 1460n + doe / 36_524n - doe / 146_096n) / 365n
	const doy = doe - (365n * yoe + yoe / 4n - yoe / 100n)
	const mp = (5n * doy + 2n) / 153n
	const day = doy - (153n * mp + 2n) / 5n + 1n
	const month = mp < 10n ? mp + 3n : mp - 9n
	return [yoe + era * 400n + (month <= 2n ? 1n : 0n), month, day]
}

const padded = (n: bigint, width: number): string => Str.padStart(width, "0")(n.toString())

/**
 * Days since 1970-01-01 of a proleptic Gregorian civil date (Howard Hinnant's days-from-civil): exact for every year,
 * where Date.UTC reads years 0 to 99 as 1900 to 1999.
 */
const daysFromCivil = (year: bigint, month: bigint, day: bigint): bigint => {
	const y = month <= 2n ? year - 1n : year
	const era = (y >= 0n ? y : y - 399n) / 400n
	const yoe = y - era * 400n
	const doy = (153n * (month > 2n ? month - 3n : month + 9n) + 2n) / 5n + day - 1n
	const doe = yoe * 365n + yoe / 4n - yoe / 100n + doy
	return era * 146_097n + doe - 719_468n
}

/**
 * PostgreSQL 19's first finite day is Julian day zero. The last date precedes DATE_END_JULIAN,
 * and the last timestamp precedes TIMESTAMP_END_JULIAN, each at midnight UTC.
 *
 * @limitKind derived
 * @owner PostgreSQL 19
 * @unit days since 1970-01-01
 * @scope finite date and timestamp values
 * @derivation convert the civil boundaries in datatype/timestamp.h to Unix epoch days
 */
export const firstDay = Number(daysFromCivil(-4713n, 11n, 24n))
export const lastDay = Number(daysFromCivil(5_874_897n, 12n, 31n))
const firstMicros = BigInt(firstDay) * microsPerDay
const endMicros = daysFromCivil(294_277n, 1n, 1n) * microsPerDay

export const finiteTimestamp = (value: bigint): boolean => value >= firstMicros && value < endMicros

/** PostgreSQL has no year zero. The era suffix follows both date and time. */
const civilText = (days: bigint, clock: string): string => {
	const [y, month, day] = civil(days)
	const year = y > 0n ? y : 1n - y
	return `${padded(year, 4)}-${padded(month, 2)}-${padded(day, 2)}${clock}${y > 0n ? "" : " BC"}`
}

export const dateOf = (days: number): string => civilText(BigInt(days), "")

/** A non-empty finite PostgreSQL int4range. The upper endpoint is exclusive. */
export interface Int4Range {
	readonly start: number
	readonly end: number
}

/** A non-empty finite PostgreSQL int8range. The upper endpoint is exclusive. */
export interface Int8Range {
	readonly start: bigint
	readonly end: bigint
}

/** A non-empty finite PostgreSQL daterange, measured in epoch days. The upper endpoint is exclusive. */
export interface DateRange {
	readonly start: number
	readonly end: number
}

/** A non-empty finite PostgreSQL tstzrange, measured in epoch microseconds. The upper endpoint is exclusive. */
export interface TimestampRange {
	readonly start: bigint
	readonly end: bigint
}

/** PostgreSQL's canonical discrete int4range text: `[start,end)`. */
export const int4RangeOf = (value: Int4Range): string => `[${value.start},${value.end})`

/** PostgreSQL's canonical discrete int8range text: `[start,end)`. */
export const int8RangeOf = (value: Int8Range): string =>
	`[${value.start.toString()},${value.end.toString()})`

const dateBound = (days: number): string => {
	const text = dateOf(days)
	return Str.endsWith(" BC")(text) ? `"${text}"` : text
}

/** The range output function quotes dates containing a space, including every BC date. */
export const dateRangeOf = (value: DateRange): string =>
	`[${dateBound(value.start)},${dateBound(value.end)})`

/** Microseconds since the Unix epoch as UTC ISO text with all six fractional digits. */
export const timestampOf = (micros: bigint): string => {
	const days = (micros >= 0n ? micros : micros - microsPerDay + 1n) / microsPerDay
	const inDay = micros - days * microsPerDay
	const seconds = inDay / 1_000_000n
	return civilText(
		days,
		` ${padded(seconds / 3600n, 2)}:${padded((seconds / 60n) % 60n, 2)}:${padded(seconds % 60n, 2)}.${padded(inDay % 1_000_000n, 6)}`
	)
}

/** Trailing zeros stripped from a six-digit microsecond fraction (PostgreSQL AppendSeconds). */
const pgFraction = (micros: bigint): string => {
	if (micros === 0n) {
		return ""
	}
	const raw = padded(micros, 6)
	let end = raw.length
	while (end > 0 && raw[end - 1] === "0") {
		end--
	}
	return `.${Str.slice(0, end)(raw)}`
}

/** Microseconds since the Unix epoch as PostgreSQL 19's UTC ISO `timestamptz_out` text (`+00`, trimmed fraction). */
const pgTimestampOf = (micros: bigint): string => {
	const days = (micros >= 0n ? micros : micros - microsPerDay + 1n) / microsPerDay
	const inDay = micros - days * microsPerDay
	const seconds = inDay / 1_000_000n
	return civilText(
		days,
		` ${padded(seconds / 3600n, 2)}:${padded((seconds / 60n) % 60n, 2)}:${padded(seconds % 60n, 2)}${pgFraction(inDay % 1_000_000n)}+00`
	)
}

/** A finite half-open tstzrange as parameter and cursor text: both timestamps quoted with six fractional digits. */
export const timestampRangeOf = (value: TimestampRange): string =>
	`["${timestampOf(value.start)}","${timestampOf(value.end)}")`

/** PostgreSQL 19's `tstzrange_out` text under `DateStyle = ISO, YMD` and `TimeZone = UTC`: both bounds quoted. */
export const pgTimestampRangeOf = (value: TimestampRange): string =>
	`["${pgTimestampOf(value.start)}","${pgTimestampOf(value.end)}")`

const datePattern = regex("^([0-9]{4,7})-([0-9]{2})-([0-9]{2})( BC)?$")
const timePattern = regex(
	"^([0-9-]{10,12}) ([0-9]{2}):([0-9]{2}):([0-9]{2})(?:\\.([0-9]{1,6}))?( BC)?$"
)

/** Invert the civil date to reject invalid days and noncanonical years without normalizing either. */
export const dateFromText = (text: string): Option.Option<number> => {
	const fields = datePattern.exec(text)
	if (fields === null) {
		return Option.none()
	}
	const [, year, month, day, era] = fields
	const y = BigInt(year)
	const days = Number(daysFromCivil(era === " BC" ? 1n - y : y, BigInt(month), BigInt(day)))
	return Num.between({ minimum: firstDay, maximum: lastDay })(days) && dateOf(days) === text
		? Option.some(days)
		: Option.none()
}

/** A UTC clock reading. The database's UTC suffix belongs to the wire reader alone. */
export const timestampFromText = (text: string): Option.Option<bigint> => {
	const fields = timePattern.exec(text)
	if (fields === null) {
		return Option.none()
	}
	const [, day, hour, minute, second, fraction, era] = fields
	const days = dateFromText(day + (era ?? ""))
	if (Option.isNone(days) || hour >= "24" || minute >= "60" || second >= "60") {
		return Option.none()
	}
	const seconds = BigInt(hour) * 3600n + BigInt(minute) * 60n + BigInt(second)
	const micros =
		BigInt(days.value) * microsPerDay +
		seconds * 1_000_000n +
		BigInt(Str.padEnd(6, "0")(fraction ?? ""))
	return finiteTimestamp(micros) ? Option.some(micros) : Option.none()
}
