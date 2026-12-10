/** What the properties of lone-factor.test.ts read: its schemas, its spaces and the reads it compiles over them. */

import { Array as Arr, Record as Rec } from "effect"
import { float8, int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { logicValue } from "#compiler/query/build/logic.ts"
import { queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { changeSetDesc, changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile, writeOver } from "#test/support/compile.ts"
import { argumentsOf } from "#test/support/list.ts"
import { checking } from "#test/support/policy.ts"

const Rest = relation("Rest", { a: int4, b: int4, c: int4, f: int4 }, ["a"])
const Factor = relation("Factor", { a: int4, c: int4, e: int4, f: int4 }, ["c"])
const Listed = relation("Listed", { id: int4, list: str.regex("^.*$", "su"), n: int4 }, ["id"])

/** Rest beside Factor, the reads of a factor. */
export const Lone = schema("Lone", [Rest, Factor], [])

/** Rest beside Listed, the reads of a call of a region's variables and of a constant reading a column. */
export const Called = schema("Called", [Rest, Listed], [])

export const factors = [
	"at one column",
	"at two columns",
	"at a column beside a literal",
	"at a column beside its key, a literal",
	"at its key",
	"at every column"
] as const

/** What the Factor occurrence binds and holds. */
export type FactorShape = (typeof factors)[number]

export const placings = [
	"apart from the rest",
	"tested by a condition of its own",
	"sharing a variable with the rest",
	"joined to the rest by a condition"
] as const

/** How the Factor occurrence stands to Rest's. */
export type Placing = (typeof placings)[number]

export const readers = ["a projection", "a projection of the rest alone", "a first row"] as const

/** What reads the region. */
export type Reader = (typeof readers)[number]

export interface Shape {
	readonly factor: FactorShape
	readonly placing: Placing
	readonly reader: Reader
}

/**
 * The columns a factor binds, each to a variable of its own the reader reads, and those it holds at a literal; and
 * whether that leaves its source's key unheld and a column unread, so a factor apart from the rest is lone.
 */
export const boundOf = (
	factor: FactorShape
): {
	readonly read: Arr.NonEmptyReadonlyArray<string>
	readonly literals: ReadonlyArray<readonly [string, number]>
	readonly repeats: boolean
} => {
	switch (factor) {
		case "at one column":
			return { read: ["e"], literals: [], repeats: true }
		case "at two columns":
			return { read: ["e", "f"], literals: [], repeats: true }
		case "at a column beside a literal":
			return { read: ["e"], literals: [["f", 7]], repeats: true }
		case "at a column beside its key, a literal":
			return { read: ["e"], literals: [["c", 1]], repeats: false }
		case "at its key":
			return { read: ["c", "e"], literals: [], repeats: false }
		case "at every column":
			return { read: ["a", "c", "e", "f"], literals: [], repeats: false }
	}
}

/**
 * The shape's read: Rest at a and b beside the factor, under the placing's condition; the reader reads a, b and every
 * variable the factor binds, but a projection of the rest alone, a and b alone; a first row is ordered by every column
 * it delivers.
 */
export const readOf = (shape: Shape) => {
	const bound = boundOf(shape.factor)
	const rule = queryOver(Lone).rule((r: RuleValue) => {
		const rest = varsOver(Rest, "rest")
		const factor = varsOver(Factor, "factor")
		const matched = r
			.match(
				Rest,
				shape.placing === "sharing a variable with the rest"
					? { a: rest["a"], b: rest["b"], c: factor["e"] }
					: { a: rest["a"], b: rest["b"] }
			)
			.match(Factor, {
				...Rec.fromEntries(Arr.map(bound.read, (column) => [column, factor[column]] as const)),
				...Rec.fromEntries(bound.literals)
			})
		const conditioned =
			shape.placing === "tested by a condition of its own"
				? matched.where(logicValue.lt(factor["e"], 6))
				: shape.placing === "joined to the rest by a condition"
					? matched.where(logicValue.lt(factor["e"], rest["b"]))
					: matched
		return shape.reader === "a projection of the rest alone"
			? conditioned.find({ ra: rest["a"], rb: rest["b"] })
			: conditioned.find({
					ra: rest["a"],
					rb: rest["b"],
					...Rec.fromEntries(
						Arr.map(bound.read, (column) => [`x${column}`, factor[column]] as const)
					)
				})
	})
	return shape.reader === "a first row"
		? rule
				.orderBy(
					...argumentsOf(
						Arr.appendAll(
							[["ra", "asc"] as const, ["rb", "asc"] as const],
							Arr.map(bound.read, (column) => [`x${column}`, "asc"] as const)
						)
					)
				)
				.take(1)
		: rule
}

export const listings = ["Listed read whole", "Listed read at its list alone"] as const

/** What the Listed occurrence binds: its every column, or the list the split reads alone. */
export type Listing = (typeof listings)[number]

export const splits = ["at both its columns", "at the text after alone"] as const

/** What the split's occurrence binds of its call. */
export type Split = (typeof splits)[number]

export const callReaders = ["a projection", "a first row"] as const

/** What reads the region of the split. */
export type CallReader = (typeof callReaders)[number]

export interface CallShape {
	readonly listing: Listing
	readonly split: Split
	readonly reader: CallReader
}

/**
 * The call shape's read: Rest at a and b beside Listed, whole or at its list alone, and the split of that list at its
 * last comma, at both its columns or at the text after alone; the reader reads every variable the region binds, so
 * Listed's whole read outlives the heading's pruning, and a first row is ordered by every column it delivers.
 */
export const calledReadOf = (shape: CallShape) => {
	const whole = shape.listing === "Listed read whole"
	const both = shape.split === "at both its columns"
	const rule = queryOver(Called).rule((r: RuleValue) => {
		const rest = varsOver(Rest, "rest")
		const row = varsOver(Listed, "row")
		const split = r.splitLast(row["list"], ",")
		const parts = varsOver(split, "split")
		return r
			.match(Rest, { a: rest["a"], b: rest["b"] })
			.match(
				Listed,
				whole ? { id: row["id"], list: row["list"], n: row["n"] } : { list: row["list"] }
			)
			.match(
				split,
				both ? { before: parts["before"], after: parts["after"] } : { after: parts["after"] }
			)
			.find({
				ra: rest["a"],
				rb: rest["b"],
				...(whole ? { xid: row["id"], xn: row["n"] } : {}),
				...(both ? { before: parts["before"] } : {}),
				after: parts["after"]
			})
	})
	const delivered = Arr.appendAll(
		Arr.appendAll(["ra", "rb"], whole ? ["xid", "xn"] : []),
		both ? ["before", "after"] : ["after"]
	)
	return shape.reader === "a first row"
		? rule.orderBy(...argumentsOf(Arr.map(delivered, (column) => [column, "asc"] as const))).take(1)
		: rule
}

/**
 * Listed at the key `p` the read is bound at, at its list and n, beside Rest at a, its every column bound or held: the
 * sub-read a region binds at its row's key.
 */
const listedAt = queryOver(Called).rule((r: RuleValue) => {
	const row = varsOver(Listed, "row")
	const other = varsOver(Rest, "other")
	return r
		.match(Listed, { id: param("p", Listed.fields.id), list: row["list"], n: row["n"] })
		.match(Rest, { a: other["a"] })
		.find({ list: row["list"], n: row["n"], oa: other["a"] })
})

/**
 * Rest at a, and listedAt bound at that a: the sub-read's region holds Listed's id as a constant reading the outer
 * row's column; a first row is ordered by every column it delivers.
 */
export const heldReadOf = (reader: CallReader) => {
	const rule = queryOver(Called).rule((r: RuleValue) => {
		const rest = varsOver(Rest, "rest")
		const bound = listedAt.bind({ p: rest["a"] })
		const sub = varsOver(bound, "sub")
		return r
			.match(Rest, { a: rest["a"] })
			.match(bound, { list: sub["list"], n: sub["n"], oa: sub["oa"] })
			.find({ ra: rest["a"], list: sub["list"], n: sub["n"], oa: sub["oa"] })
	})
	return reader === "a first row"
		? rule
				.orderBy(
					...argumentsOf(Arr.map(["ra", "list", "n", "oa"], (column) => [column, "asc"] as const))
				)
				.take(1)
		: rule
}

/** The rows a carrier's write makes: Rest's key beside a given fact, and the given facts alone. */
const Made = relation("Made", { a: int4, t: int4 }, ["a", "t"])
const Given = relation("Given", { t: int4 }, ["t"])

/** Rest beside the facts a call gives, the reads and the write of a lone factor over a relation parameter. */
export const Carried = schema("Carried", [Rest, Made, Given], [])

export const carriers = [
	"a relation parameter",
	"a relation parameter of a float",
	"a carrier its write binds"
] as const

/** What the lone factor beside Rest reads: the call's facts, or the rows of a query its write binds. */
export type GivenFacts = (typeof carriers)[number]

/** The call's facts at one int4 column, the relation parameter the reads and the write match beside Rest. */
const givenInt = { t: int4 } as const

/** Rest beside the call's facts, read whole and sharing nothing with Rest: a lone factor over a relation parameter. */
export const givenReadOf = (carrier: Exclude<GivenFacts, "a carrier its write binds">) =>
	carrier === "a relation parameter"
		? query(Carried).rule((r) => {
				const { a } = v(Rest, "rest")
				const { t } = v(r.relation("given", givenInt), "given")
				return r.match(Rest, { a }).match(r.relation("given", givenInt), { t }).find({ a, t })
			})
		: query(Carried).rule((r) => {
				const { a } = v(Rest, "rest")
				const { g } = v(r.relation("given", { g: float8 }), "given")
				return r
					.match(Rest, { a })
					.match(r.relation("given", { g: float8 }), { g })
					.find({ a, g })
			})

/**
 * A write of Rest beside the facts its `given` holds, a lone factor, after a write of those facts alone, its `given`
 * bound to Rest's keys at the call's b: read by two statements, it is a carrier, filled once (write/carriers), which
 * each statement reads as a relation parameter of its own (InputSet `bound`).
 */
const carriedWrite = ChangeSet.sequence(
	ChangeSet.empty(Carried).insert(
		Given,
		query(Carried).rule((r) => {
			const { t } = v(r.relation("given", givenInt), "given")
			return r.match(r.relation("given", givenInt), { t }).find({ t })
		})
	),
	ChangeSet.empty(Carried).insert(Made, givenReadOf("a relation parameter"))
).bind({
	given: query(Carried).rule((r) => {
		const { a } = v(Rest, "keyed")
		return r.match(Rest, { a, b: param("b", int4) }).find({ t: a })
	})
})

/** Carried's stored relations as a write is compiled against them. */
const carriedReality = writeOver(succeeded(testArtifacts(Carried, testCompile)))

/** The compile of the write of Rest beside the carrier its write binds (`carriedWrite`). */
export const carriedWriteCompiled = () => {
	const desc = changeSetDesc(carriedWrite)
	if (desc === undefined) {
		throw new Error("the carrier's write is a ChangeSet value")
	}
	return compileWrite(checking(Carried), desc, carriedReality)
}
