import { readCivil } from "./read-civil.ts"

/**
 * A timestamptz's or a timestamp's text as PostgreSQL 19's timestamp_out prints it under DateStyle ISO, in any
 * TimeZone, as microseconds since the Unix epoch, exact: a fraction of one to six digits, a UTC offset of hours and
 * maybe minutes and seconds (none for a timestamp, read as UTC), years past 9999 and BC. Throws on text PostgreSQL
 * cannot print (infinity among them: no bigint holds it).
 */
export const readTimestamp = (cell: string): bigint => {
	const read =
		/^(\d{4,})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(?:([+-])(\d{2})(?::(\d{2})(?::(\d{2}))?)?)?( BC)?$/.exec(
			cell
		)
	if (read === null) {
		throw new RangeError(`not an ISO timestamp: ${cell}`)
	}
	const [
		,
		year = "",
		month = "",
		day = "",
		h = "",
		min = "",
		s = "",
		fraction = "",
		sign = "",
		zh = "0",
		zm = "0",
		zs = "0",
		era = ""
	] = read
	if (h > "23" || min > "59" || s > "59" || zh > "23" || zm > "59" || zs > "59") {
		throw new RangeError(`not an ISO timestamp: ${cell}`)
	}
	const days = readCivil(year, month, day, era, cell)
	const offset = ((BigInt(zh) * 60n + BigInt(zm)) * 60n + BigInt(zs)) * (sign === "-" ? -1n : 1n)
	const seconds = (BigInt(h) * 60n + BigInt(min)) * 60n + BigInt(s)
	return (days * 86_400n + seconds - offset) * 1_000_000n + BigInt(fraction.padEnd(6, "0"))
}
