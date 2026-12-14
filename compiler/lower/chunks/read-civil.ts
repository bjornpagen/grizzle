import { daysFromCivil } from "./days-from-civil.ts"

/**
 * Days since 1970-01-01 of ISO date fields as PostgreSQL prints them (`year` four or more digits, `era` " BC" or
 * empty), refusing a field the calendar lacks, year 0 among them.
 */
export const readCivil = (
	year: string,
	month: string,
	day: string,
	era: string,
	cell: string
): bigint => {
	const written = BigInt(year)
	const y = era === " BC" ? 1n - written : written
	const m = BigInt(month)
	const days = daysFromCivil(y, m, BigInt(day))
	if (
		written === 0n ||
		m < 1n ||
		m > 12n ||
		day < "01" ||
		(day > "28" && days >= daysFromCivil(y, m + 1n, 1n))
	) {
		throw new RangeError(`not an ISO date: ${cell}`)
	}
	return days
}
