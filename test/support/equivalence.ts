import { type Equivalence, equivalence } from "@bjornpagen/testing/oracle"
import { Array as Arr, Equal, Formatter, Hash, Order, Record as Rec } from "effect"
import { Numeric } from "#compiler/scalar/values/decimal.ts"

/** Whether an object is a plain record: of Object's prototype or none. */
const isPlainRecord = (value: object): value is Readonly<Record<string, unknown>> => {
	const proto: unknown = Object.getPrototypeOf(value)
	return proto === Object.prototype || proto === null
}

/**
 * Two values one, `numbers` comparing two doubles: a Numeric by numeric equality (1.0 is 1.00, whatever the display
 * scale), arrays and plain records element by element so a Numeric or a double anywhere inside is compared so too, and
 * every other value by Effect's structural equality.
 */
const sameValueBy = (numbers: (left: number, right: number) => boolean) => {
	const same = (left: unknown, right: unknown): boolean => {
		if (typeof left === "number" && typeof right === "number") {
			return numbers(left, right)
		}
		if (left instanceof Numeric || right instanceof Numeric) {
			return left instanceof Numeric && right instanceof Numeric && left.equals(right)
		}
		if (Arr.isArray(left) && Arr.isArray(right)) {
			return left.length === right.length && Arr.every(left, (l, i) => same(l, right[i]))
		}
		if (
			typeof left === "object" &&
			left !== null &&
			typeof right === "object" &&
			right !== null &&
			isPlainRecord(left) &&
			isPlainRecord(right)
		) {
			const keys = Rec.keys(left)
			return (
				keys.length === Rec.keys(right).length &&
				Arr.every(keys, (k) => Rec.has(right, k) && same(left[k], right[k]))
			)
		}
		return Equal.equals(left, right)
	}
	return same
}

/**
 * A value's hash, which both sameValueBy comparisons keep: a Numeric by its one text, arrays element by element in
 * order, plain records over their keys in sorted order, and every other value by Effect's structural hash, which
 * Equal.equals keeps and Object.is refines.
 */
const valueHash = (value: unknown): number => {
	if (value instanceof Numeric) {
		return Hash.string(value.toString())
	}
	if (Arr.isArray(value)) {
		return Arr.reduce(value, Hash.number(value.length), (h, item) =>
			Hash.combine(h, valueHash(item))
		)
	}
	if (typeof value === "object" && value !== null && isPlainRecord(value)) {
		return Arr.reduce(Arr.sort(Rec.keys(value), Order.String), 0, (h, key) =>
			Hash.combine(h, Hash.combine(Hash.string(key), valueHash(value[key])))
		)
	}
	return Hash.hash(value)
}

/**
 * The testing library's exact for the values grizzle delivers: structural equality, but a Numeric compared as
 * PostgreSQL's numeric equality compares it, which no structural comparison of its fields can.
 */
export const exactValue: Equivalence<unknown> = equivalence(
	sameValueBy((left, right) => Equal.equals(left, right)),
	valueHash,
	Formatter.format
)

/**
 * Two deliveries identical, as every value is delivered in its one form: exactValue, but a double by Object.is, so a
 * delivered -0 is no 0 and NaN is NaN.
 */
export const identicalValue: Equivalence<unknown> = equivalence(
	sameValueBy((left, right) => Object.is(left, right)),
	valueHash,
	Formatter.format
)
