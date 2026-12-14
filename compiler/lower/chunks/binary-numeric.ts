import { binaryFixed } from "./binary-fixed.ts"

/**
 * A finite decimal's (isDecimal) binary numeric, numeric_recv's input: base-10000 digit groups without leading or
 * trailing zero groups, the weight of the first, the sign, and the text's fraction digits as its display scale.
 */
export const binaryNumeric = (value: string): Uint8Array => {
	const negative = value.startsWith("-")
	const unsigned = negative ? value.slice(1) : value
	const point = unsigned.indexOf(".")
	const integer = (point < 0 ? unsigned : unsigned.slice(0, point)).replace(/^0+/, "")
	const fraction = point < 0 ? "" : unsigned.slice(point + 1)
	const intPadded = integer.padStart(Math.ceil(integer.length / 4) * 4, "0")
	const fracPadded = fraction.padEnd(Math.ceil(fraction.length / 4) * 4, "0")
	const groups: Array<number> = []
	for (let i = 0; i < intPadded.length; i += 4) {
		groups.push(Number(intPadded.slice(i, i + 4)))
	}
	for (let i = 0; i < fracPadded.length; i += 4) {
		groups.push(Number(fracPadded.slice(i, i + 4)))
	}
	let weight = intPadded.length / 4 - 1
	let first = 0
	while (first < groups.length && groups[first] === 0) {
		first++
		weight--
	}
	let last = groups.length
	while (last > first && groups[last - 1] === 0) {
		last--
	}
	const digits = groups.slice(first, last)
	return binaryFixed(8 + digits.length * 2, (view) => {
		view.setInt16(0, digits.length)
		view.setInt16(2, digits.length === 0 ? 0 : weight)
		view.setUint16(4, negative && digits.length > 0 ? 0x4000 : 0x0000)
		view.setInt16(6, fraction.length)
		digits.forEach((d, i) => view.setInt16(8 + i * 2, d))
	})
}
