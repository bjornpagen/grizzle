/**
 * An astronomical year, a month and a day as ISO text, the way PostgreSQL's date_out and timestamp_out print them:
 * the year at least four digits, a year of 0 or less written as its BC year (1 - year), marked by the caller.
 */
export const civilText = (year: bigint, month: bigint, day: bigint): string =>
	`${String(year > 0n ? year : 1n - year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
