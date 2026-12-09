/** What the properties of compare.test.ts read: its spaces, models and helpers. */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import { TupleMap } from "@bjornpagen/grizzle-text/base/tuple-map"
import { assert } from "@bjornpagen/testing/assert"
import {
	array,
	constant,
	element,
	type Gen,
	int,
	shuffled,
	weighted
} from "@bjornpagen/testing/gen"
import { Array as Arr, Formatter } from "effect"
import { emptyCodebook } from "#compiler/ir/codes.ts"
import { plainType } from "#compiler/scalar/native.ts"
import { numericOwnLimits } from "#compiler/scalar/registry.ts"
import type { ValueIdentity } from "#test/support/kernel/identity.ts"
import { type RunCell, type Run, unstated, wholeRun } from "#test/support/oracle/compare.ts"
import type { RawRow } from "#test/support/oracle/install/capture.ts"
import { at } from "#test/support/oracle/pick.ts"

/** The cells a raw row is drawn from: spellings of one value, the empty text, and a word. */
const cells: Arr.NonEmptyReadonlyArray<string> = ["0", "1", "-0", "1.0", "", "x"]

const rowGen: Gen<RawRow> = array(element(cells), { min: 1, max: 2 })

/** How the right side of a multiset pair is made from the left. */
type Change = "reordered" | "a row repeated" | "a row dropped" | "a cell changed" | "drawn apart"

interface MultisetPair {
	readonly change: Change
	readonly left: ReadonlyArray<RawRow>
	readonly right: ReadonlyArray<RawRow>
}

/** The rows at `order`'s positions of `rows`. */
const permuted = <A>(rows: ReadonlyArray<A>, order: ReadonlyArray<number>): ReadonlyArray<A> =>
	Arr.map(order, (i) => at(rows, i))

/** A permutation of `n` positions, drawn whole. */
const permutationOf = (n: number): Gen<ReadonlyArray<number>> =>
	shuffled(indices(n), { min: n, max: n })

/** The left rows, then the right ones made from them by a change: a change that edits a row draws at least one. */
export const multisetPairGen: Gen<MultisetPair> = weighted<MultisetPair>([
	[
		2,
		(s) => {
			const left = s.draw(array(rowGen, { min: 0, max: 6 }))
			return {
				change: "reordered",
				left,
				right: permuted(left, s.draw(permutationOf(left.length)))
			}
		}
	],
	[
		1,
		(s) => {
			const left = s.draw(array(rowGen, { min: 1, max: 6 }))
			const right = [...left, at(left, s.draw(int(0, left.length - 1)))]
			return {
				change: "a row repeated",
				left,
				right: permuted(right, s.draw(permutationOf(right.length)))
			}
		}
	],
	[
		1,
		(s) => {
			const left = s.draw(array(rowGen, { min: 1, max: 6 }))
			return {
				change: "a row dropped",
				left,
				right: Arr.remove(left, s.draw(int(0, left.length - 1)))
			}
		}
	],
	[
		1,
		(s) => {
			const left = s.draw(array(rowGen, { min: 1, max: 6 }))
			const row = s.draw(int(0, left.length - 1))
			const edited = at(left, row)
			const cell = s.draw(int(0, edited.length - 1))
			const others = Arr.filter(cells, (x) => x !== at(edited, cell))
			const value = s.draw(element([at(others, 0), ...others.slice(1)]))
			return {
				change: "a cell changed",
				left,
				right: Arr.map(left, (r, i) =>
					i === row ? Arr.map(r, (x, j) => (j === cell ? value : x)) : r
				)
			}
		}
	],
	[
		1,
		(s) => ({
			change: "drawn apart",
			left: s.draw(array(rowGen, { min: 0, max: 6 })),
			right: s.draw(array(rowGen, { min: 0, max: 6 }))
		})
	]
])

/** Each distinct row of `rows` with its count. */
export const countsOf = (rows: ReadonlyArray<RawRow>): TupleMap<RawRow, number> =>
	Arr.reduce(rows, new TupleMap<RawRow, number>(), (m, row) => m.set(row, (m.get(row) ?? 0) + 1))

/** The rows `a` holds more often than `b`, each with how many more times. */
export const excessOf = (
	a: TupleMap<RawRow, number>,
	b: TupleMap<RawRow, number>
): TupleMap<RawRow, number> =>
	Arr.reduce([...a], new TupleMap<RawRow, number>(), (out, [row, n]) => {
		const more = n - (b.get(row) ?? 0)
		return more > 0 ? out.set(row, more) : out
	})

/** That a reported list of rows with counts is exactly the model's, as sets of rows with counts. */
export const sameExcess = (
	reported: ReadonlyArray<{ readonly row: RawRow; readonly count: number }>,
	model: TupleMap<RawRow, number>,
	what: string
): void => {
	const read = Arr.reduce(reported, new TupleMap<RawRow, number>(), (m, e) =>
		m.set(e.row, (m.get(e.row) ?? 0) + e.count)
	)
	assert.equal(read.size, reported.length, `${what} names a row twice`)
	assert.equal(read.size, model.size, `${what}: how many rows`)
	for (const [row, n] of model) {
		assert.equal(read.get(row), n, `${what}: ${Formatter.format(row)}`)
	}
}

export type MultisetFeature = Change | "equal" | "missing only" | "extra only" | "missing and extra"

/** The values of a column of the canonical comparison: each value class with the output texts that spell it. */
const numericClasses: Arr.NonEmptyReadonlyArray<Arr.NonEmptyReadonlyArray<string>> = [
	["0", "0.0", "0.000000000000000000000000"],
	["1", "1.0", "1.00"],
	["-1.5", "-1.50", "-1.5000000000"],
	["NaN"],
	["0.1", "0.10"]
]

/**
 * A float's two zeros are two values, each spelled one way: a read row's identity tells -0 from 0 as the fact identity
 * does (codec/read.ts cellText, c067533e8), where they were two spellings of one.
 */
const floatClasses: Arr.NonEmptyReadonlyArray<Arr.NonEmptyReadonlyArray<string>> = [
	["0"],
	["-0"],
	["1.5"],
	["NaN"],
	["-Infinity"]
]

/** The columns of a drawn run: a numeric of no typmod and a double precision, each with its classes. */
const columns = [
	{ type: numericOwnLimits, classes: numericClasses },
	{ type: plainType("float8"), classes: floatClasses }
] as const

/** A cell: a value class of its column and one of its spellings. */
interface Cell {
	readonly cls: number
	readonly sp: number
}

export type Row = readonly [Cell, Cell]

/** How the right run was made from the left: respelled and reordered, one value changed, or one row more. */
type RunChange = "respelled" | "a value changed" | "a row repeated"

interface RunPair {
	readonly left: ReadonlyArray<Row>
	readonly right: ReadonlyArray<Row>
}

export type CanonicalFeature =
	| "agree across spellings"
	| "a value told apart"
	| "a count told apart"
	| "a repeat told apart"

const cellGen: Gen<Cell> = (source) => ({ cls: source.draw(int(0, 4)), sp: source.draw(int(0, 2)) })

const canonicalRowGen: Gen<Row> = (source) => [source.draw(cellGen), source.draw(cellGen)]

/** The right run from the left by a drawn change, each row respelled and the rows drawn in a new order. */
export const runPairGen: Gen<RunPair> = (source) => {
	const left = source.draw(array(canonicalRowGen, { min: 1, max: 6 }))
	const change = source.draw(
		weighted<RunChange>([
			[2, constant("respelled")],
			[1, constant("a value changed")],
			[1, constant("a row repeated")]
		])
	)
	const respelled = Arr.map(left, (row): Row => [
		{ cls: row[0].cls, sp: source.draw(int(0, 2)) },
		{ cls: row[1].cls, sp: source.draw(int(0, 2)) }
	])
	const reordered = permuted(respelled, source.draw(permutationOf(respelled.length)))
	const changed = source.draw(int(0, reordered.length - 1))
	switch (change) {
		case "respelled":
			return { left, right: reordered }
		case "a value changed":
			return {
				left,
				right: Arr.map(reordered, (row, i): Row =>
					i === changed ? [{ cls: (row[0].cls + 1) % numericClasses.length, sp: 0 }, row[1]] : row
				)
			}
		case "a row repeated":
			return { left, right: [...reordered, at(reordered, changed)] }
	}
}

const textOf = (row: Row): ReadonlyArray<string> =>
	Arr.map(row, (c, i) => at(at(columns[i === 0 ? 0 : 1].classes, c.cls), c.sp))

export const runOf = (name: string, rows: ReadonlyArray<Row>): Run => keyedRunOf(name, rows, 0)

/** A run of `rows` as an attachment's whose first `parentKeyWidth` columns are its parent key. */
const keyedRunOf = (name: string, rows: ReadonlyArray<Row>, parentKeyWidth: number): Run => ({
	name,
	extent: wholeRun,
	statements: [
		{
			label: "main",
			columns: ["n", "f"],
			parentKeyWidth,
			types: Arr.map(columns, (c) => c.type),
			rows: Arr.map(rows, textOf),
			codes: emptyCodebook
		}
	]
})

/** The oracle's identity of a row: its cells' value classes, which read no spelling. */
export const valueKey = (row: Row): ValueIdentity => [row[0].cls, row[1].cls]

/** A cell of the reference's run: a value class and its spelling, or unstated. */
type PartialCell = Cell | "unstated"

type PartialRow = readonly [PartialCell, PartialCell]

/**
 * How the reference's run was made from the database's: its rows respelled and reordered, each cell unstated or not,
 * then nothing more, one stated cell changed, a row dropped, or a row of the database's added again.
 */
type PartialChange = "cells unstated" | "a stated cell changed" | "a row dropped" | "a row added"

interface PartialPair {
	readonly left: ReadonlyArray<Row>
	readonly right: ReadonlyArray<PartialRow>
}

export type PartialFeature =
	| "agree with cells unstated"
	| "told apart"
	| "told apart with every column unstated in some row"

/** A database run's rows: distinct values, so the run is a set. */
const distinctRowsGen: Gen<ReadonlyArray<Row>> = (source) =>
	Arr.dedupeWith(source.draw(array(canonicalRowGen, { min: 1, max: 5 })), (a, b) =>
		Arr.every(valueKey(a), (k, i) => k === valueKey(b)[i])
	)

/** A row of the database's respelled, each cell unstated where `drop` says. */
const partialOf = (
	row: Row,
	spellings: readonly [number, number],
	drop: readonly [boolean, boolean]
): PartialRow => [
	drop[0] ? "unstated" : { cls: row[0].cls, sp: spellings[0] },
	drop[1] ? "unstated" : { cls: row[1].cls, sp: spellings[1] }
]

/** The reference's run from the database's by a drawn change, its cells unstated by a fair coin each. */
export const partialPairGen: Gen<PartialPair> = (source) => {
	const left = source.draw(distinctRowsGen)
	const change = source.draw(
		weighted<PartialChange>([
			[2, constant("cells unstated")],
			[2, constant("a stated cell changed")],
			[1, constant("a row dropped")],
			[1, constant("a row added")]
		])
	)
	const coin = int(0, 1)
	const partial = (row: Row): PartialRow =>
		partialOf(
			row,
			[source.draw(int(0, 2)), source.draw(int(0, 2))],
			[source.draw(coin) === 1, source.draw(coin) === 1]
		)
	const right = permuted(Arr.map(left, partial), source.draw(permutationOf(left.length)))
	const at_ = source.draw(int(0, right.length - 1))
	switch (change) {
		case "cells unstated":
			return { left, right }
		case "a stated cell changed": {
			const changed = (cell: PartialCell, classes: number): PartialCell =>
				cell === "unstated" ? cell : { cls: (cell.cls + 1) % classes, sp: 0 }
			return {
				left,
				right: Arr.map(right, (row, i): PartialRow =>
					i === at_
						? row[0] === "unstated"
							? [row[0], changed(row[1], floatClasses.length)]
							: [changed(row[0], numericClasses.length), row[1]]
						: row
				)
			}
		}
		case "a row dropped":
			return { left, right: Arr.filter(right, (_, i) => i !== at_) }
		case "a row added":
			return { left, right: [...right, partial(at(left, source.draw(int(0, left.length - 1))))] }
	}
}

/** Whether a reference cell agrees with a database cell: unstated, or the same value class. */
const cellAgrees = (p: PartialCell, c: Cell): boolean => p === "unstated" || p.cls === c.cls

/**
 * The model of a comparison of a database run with a reference run leaving cells unstated: they agree exactly when
 * some one-to-one pairing of their rows has each pair agreeing on every cell the reference's row states, found by
 * trying every order of the database's rows.
 */
export const pairable = (left: ReadonlyArray<Row>, right: ReadonlyArray<PartialRow>): boolean => {
	if (left.length !== right.length) {
		return false
	}
	const tryFrom = (i: number, used: ReadonlySet<number>): boolean =>
		i === right.length ||
		Arr.some(
			left,
			(row, j) =>
				!used.has(j) &&
				cellAgrees(at(right, i)[0], row[0]) &&
				cellAgrees(at(right, i)[1], row[1]) &&
				tryFrom(i + 1, new Set([...used, j]))
		)
	return tryFrom(0, new Set())
}

/** Whether every column is unstated in some row of the reference's run: what a projection onto stated columns misses. */
export const everyColumnUnstatedSomewhere = (right: ReadonlyArray<PartialRow>): boolean =>
	Arr.every([0, 1] as const, (i) => Arr.some(right, (row) => row[i] === "unstated"))

/** The reference's run of `rows`, an unstated cell as compare.ts's. */
export const partialRunOf = (name: string, rows: ReadonlyArray<PartialRow>): Run<RunCell> => ({
	name,
	extent: wholeRun,
	statements: [
		{
			label: "main",
			columns: ["n", "f"],
			parentKeyWidth: 0,
			types: Arr.map(columns, (c) => c.type),
			rows: Arr.map(rows, (row) =>
				Arr.map(row, (c, i): RunCell =>
					c === "unstated" ? unstated : at(at(columns[i === 0 ? 0 : 1].classes, c.cls), c.sp)
				)
			),
			codes: emptyCodebook
		}
	]
})

/** Two runs of one rows, each stitched by a parent key of a drawn width, none to every column. */
export const keyWidthPairGen: Gen<{ readonly left: Run; readonly right: Run }> = (source) => {
	const rows = source.draw(array(canonicalRowGen, { min: 0, max: 4 }))
	return {
		left: keyedRunOf("left", rows, source.draw(int(0, 2))),
		right: keyedRunOf("right", rows, source.draw(int(0, 2)))
	}
}

export type KeyWidthFeature = "one parent key" | "parent keys of other widths"

/** The parent key width of a run's one statement. */
export const keyWidthOf = (run: Run): number => at(run.statements, 0).parentKeyWidth
