/**
 * Whether a finite decimal (isDecimal) fits numeric(precision, scale) exactly, as PostgreSQL 19 stores it without
 * rounding: its value is an integer N times 10^-scale with N of at most `precision` digits. Under scale >= 0 the text
 * holds at most `scale` fraction digits (trailing zeros count: a value is refused, never rounded to fit); under
 * scale < 0 it holds none and its integer part ends in -scale zeros.
 */
export const fitsNumeric = (value: string, precision: number, scale: number): boolean => {
	const unsigned = value.startsWith("-") ? value.slice(1) : value
	const point = unsigned.indexOf(".")
	const whole = point < 0 ? unsigned : unsigned.slice(0, point)
	const fraction = point < 0 ? "" : unsigned.slice(point + 1)
	const significant = (whole + fraction).replace(/^0+/, "")
	if (scale >= 0) {
		return (
			fraction.length <= scale &&
			(significant.length === 0 || significant.length + scale - fraction.length <= precision)
		)
	}
	const integer = whole.replace(/^0+/, "")
	return (
		fraction.length === 0 &&
		(integer.length === 0 ||
			(integer.endsWith("0".repeat(-scale)) && integer.length + scale <= precision))
	)
}
