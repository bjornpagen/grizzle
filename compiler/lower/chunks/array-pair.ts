import { arrayElements } from "./array-elements.ts"

/** The two elements of an array literal of exactly two (a binding refusal's DETAIL {owner,relation}); any other count throws. */
export const arrayPair = (cell: string): readonly [string, string] => {
	const [first, second, ...rest] = arrayElements(cell)
	if (first === undefined || second === undefined || rest.length > 0) {
		throw new RangeError(`not an array of two elements: ${cell}`)
	}
	return [first, second]
}
