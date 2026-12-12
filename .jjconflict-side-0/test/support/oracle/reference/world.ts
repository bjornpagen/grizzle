import { Array as Arr, Order } from "effect"

/** One answer: its column names in order, and its rows' texts, sorted and distinct. */
interface TextAnswer {
	readonly columns: ReadonlyArray<string>
	readonly rows: ReadonlyArray<ReadonlyArray<string>>
}

/** The order of rows: their texts compared in turn, then the shorter first. */
const rowOrder = Order.Array(Order.String)

/** Rows as an answer's: each row's texts, the rows sorted by their texts in turn, repeats dropped. */
export const textAnswer = (
	columns: ReadonlyArray<string>,
	rows: ReadonlyArray<ReadonlyArray<string>>
): TextAnswer => ({
	columns,
	rows: Arr.dedupeAdjacentWith(Arr.sort(rows, rowOrder), (a, b) => rowOrder(a, b) === 0)
})
