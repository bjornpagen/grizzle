import { assert } from "@bjornpagen/testing/assert"

/**
 * A call's arguments as a tuple of a length written in source, at most ten: what a test hands a function of its own
 * arity through Reflect.apply, never a list of unbounded length on the call stack. Ten is the most parameters a function
 * of the schema surface takes (g.principal's); a longer call is the test's own mistake, refused where it is made.
 */
export type Arguments =
	| readonly []
	| readonly [unknown]
	| readonly [unknown, unknown]
	| readonly [unknown, unknown, unknown]
	| readonly [unknown, unknown, unknown, unknown]
	| readonly [unknown, unknown, unknown, unknown, unknown]
	| readonly [unknown, unknown, unknown, unknown, unknown, unknown]
	| readonly [unknown, unknown, unknown, unknown, unknown, unknown, unknown]
	| readonly [unknown, unknown, unknown, unknown, unknown, unknown, unknown, unknown]
	| readonly [unknown, unknown, unknown, unknown, unknown, unknown, unknown, unknown, unknown]
	| readonly [
			unknown,
			unknown,
			unknown,
			unknown,
			unknown,
			unknown,
			unknown,
			unknown,
			unknown,
			unknown
	  ]

/** `values` as Arguments, the tuple of their length. */
export const argumentsOf = (values: ReadonlyArray<unknown>): Arguments => {
	const [a, b, c, d, e, f, g, h, i, j] = values
	switch (values.length) {
		case 0:
			return []
		case 1:
			return [a]
		case 2:
			return [a, b]
		case 3:
			return [a, b, c]
		case 4:
			return [a, b, c, d]
		case 5:
			return [a, b, c, d, e]
		case 6:
			return [a, b, c, d, e, f]
		case 7:
			return [a, b, c, d, e, f, g]
		case 8:
			return [a, b, c, d, e, f, g, h]
		case 9:
			return [a, b, c, d, e, f, g, h, i]
		case 10:
			return [a, b, c, d, e, f, g, h, i, j]
		default:
			return assert.fail(`${String(values.length)} arguments, past the ten Arguments holds`)
	}
}
