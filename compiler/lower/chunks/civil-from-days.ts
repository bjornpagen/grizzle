/** The civil date (astronomical year, month, day) of a day count since 1970-01-01: Howard Hinnant's civil-from-days. */
export const civilFromDays = (days: bigint): readonly [bigint, bigint, bigint] => {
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
