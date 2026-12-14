/**
 * Days since 1970-01-01 of a proleptic Gregorian civil date, its year astronomical (1 BC is year 0): Howard Hinnant's
 * days-from-civil, exact for every year, where Date.UTC reads years 0 to 99 as 1900 to 1999.
 */
export const daysFromCivil = (year: bigint, month: bigint, day: bigint): bigint => {
	const y = month <= 2n ? year - 1n : year
	const era = (y >= 0n ? y : y - 399n) / 400n
	const yoe = y - era * 400n
	const doy = (153n * (month > 2n ? month - 3n : month + 9n) + 2n) / 5n + day - 1n
	const doe = yoe * 365n + yoe / 4n - yoe / 100n + doy
	return era * 146_097n + doe - 719_468n
}
