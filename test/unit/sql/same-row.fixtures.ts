/**
 * What same-row.test.ts reads: a level reading `t` as `o` at `o.k = $1`, tested by an EXISTS or NOT EXISTS of one
 * shape each, the statement the fold must print of it (sql/same-row.ts), and whether it folds.
 *
 * Every shape's test reads `t` again as `a`. A shape folds where its query reads, of `a`, only columns it equates to
 * `o`'s same ones, directly or by the value `o`'s level fixes, each of an identical equality, through derived tables
 * and UNION arms that read its rows for existence alone; every other shape is left as it stands.
 */

import { Array as Arr } from "effect"
import type {
	Expr,
	FromItem,
	OperandSelect,
	Select,
	SelectCore,
	SqlStatement
} from "#compiler/sql/ast.ts"
import {
	binary,
	call,
	col,
	core,
	countStar,
	derived,
	eq,
	exists,
	lit,
	not,
	notExists,
	operandSelect,
	operandUnionAll,
	param,
	provedCore,
	select,
	table,
	target,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import type { Identical, Keyed } from "#compiler/sql/same-row.ts"
import { writtenSublink } from "#compiler/sql/written.ts"

/** Each shape of a test (the module header), and what it states. */
export const shapes = [
	"direct",
	"negated",
	"orArm",
	"wrapped",
	"unionArm",
	"nested",
	"keyed",
	"placeheld",
	"listed",
	"inWrite",
	"unequated",
	"notIdentical",
	"otherValue",
	"fixedOnly",
	"leftJoined",
	"otherTable",
	"counted",
	"limited",
	"volatile"
] as const

export type Shape = (typeof shapes)[number]

/** Whether a shape folds (the module header). */
export const folds = (shape: Shape): boolean =>
	shape === "direct" ||
	shape === "negated" ||
	shape === "orArm" ||
	shape === "wrapped" ||
	shape === "unionArm" ||
	shape === "nested" ||
	shape === "keyed" ||
	shape === "placeheld" ||
	shape === "listed"

export type SameRowFeature = `the ${Shape} shape`

export const sameRowFeatures: ReadonlyArray<SameRowFeature> = Arr.map(
	shapes,
	(s) => `the ${s} shape` as const
)

const schema = "s"
const one = lit.int(1, types.integer)
const kind = param(1, types.smallint)
/** A placeholder only the test's target reads (`placeheld`), which no fold may drop from the statement's text. */
const held = param(2, types.integer)

/** The columns of `t` whose equality is identity: every one but `f`, a float's. */
export const identical: Identical = (_table, column) => column !== "f"

/** The unique keys of `t`: `(id, k, at)` alone, so `(id, k)` reads several rows. */
export const keyed: Keyed = (_table, columns) => Arr.every(["id", "k", "at"], (c) => columns.has(c))

/**
 * A call's list of patterns, one row of its placeholder behind a fence no printer pulls up (`listed`), read beside `a`,
 * whose `x` the equalities tie to `o` by `t`'s key (`id`, `k`, `at`).
 */
const listOf = (): FromItem =>
	derived(
		{ ...operandSelect(core([targetAs(param(2, types.text), "p")], [], [])), fence: "barrier" },
		"c",
		false
	)

/** A match of `alias`'s `x` against the list's pattern (`listed`). */
const matchOn = (alias: string): Expr => binary("~", col(alias, "x"), col("c", "p"))

/**
 * `a` reading `t` (or `u`, `otherTable`), at `o.id` and the kind `o`'s level fixes, beside `extra`; beside a call's list
 * of patterns, `a`'s `x` matched against it (`listed`).
 */
const leafOf = (shape: Shape, extra: ReadonlyArray<Expr>): SelectCore =>
	core(
		[targetAs(shape === "placeheld" ? held : col("a", "id"), "id")],
		[
			table(schema, shape === "otherTable" ? "u" : "t", "a"),
			...(shape === "listed" ? [listOf()] : [])
		],
		[
			...(shape === "fixedOnly" ? [] : [eq(col("a", "id"), col("o", "id"))]),
			eq(col("a", "k"), shape === "otherValue" ? param(2, types.smallint) : kind),
			...(shape === "notIdentical" ? [eq(col("a", "f"), col("o", "f"))] : []),
			...(shape === "keyed" || shape === "listed" ? [eq(col("a", "at"), col("o", "at"))] : []),
			...(shape === "listed" ? [matchOn("a")] : []),
			...extra
		]
	)

/** The condition the test asks of `a`'s row, on `a` or, folded, on `o`. */
const conditionOn = (shape: Shape, alias: string): Expr =>
	shape === "unequated" || shape === "keyed"
		? binary(">", col(alias, "x"), one)
		: shape === "notIdentical"
			? binary(">", col(alias, "f"), one)
			: binary(">", col(alias, "id"), one)

/** The FROM of the level: `o`, or `o` LEFT JOINed to `p` where `o` is the step's source. */
const levelFrom = (shape: Shape): ReadonlyArray<FromItem> =>
	shape === "leftJoined"
		? [
				{
					kind: "joins",
					first: table(schema, "p", "p"),
					steps: [
						{
							kind: "left",
							source: table(schema, "t", "o"),
							on: eq(col("p", "id"), col("o", "id"))
						}
					]
				}
			]
		: [table(schema, "t", "o")]

/** The test's query, `a`'s leaf under the shape's wrappers. */
const testQuery = (shape: Shape): OperandSelect => {
	const leaf = leafOf(shape, [conditionOn(shape, "a")])
	switch (shape) {
		case "wrapped":
			return operandSelect(core([target(one)], [derived(operandSelect(leaf), "d", false)], []))
		case "unionArm":
			return operandSelect(
				operandUnionAll([
					leaf,
					core(
						[targetAs(col("b", "id"), "id")],
						[table(schema, "u", "b")],
						[eq(col("b", "id"), col("o", "id"))]
					)
				])
			)
		case "counted":
			return operandSelect(
				core([target(countStar())], [derived(operandSelect(leaf), "d", false)], [])
			)
		case "limited":
			return { ...operandSelect(leaf), limit: { kind: "count", count: one } }
		case "volatile":
			return operandSelect(
				leafOf(shape, [
					conditionOn(shape, "a"),
					eq(call("pg_try_advisory_xact_lock", [lit.int(5, types.bigint)]), lit.bool(true))
				])
			)
		case "direct":
		case "negated":
		case "orArm":
		case "nested":
		case "keyed":
		case "placeheld":
		case "listed":
		case "inWrite":
		case "unequated":
		case "notIdentical":
		case "otherValue":
		case "fixedOnly":
		case "leftJoined":
		case "otherTable":
			return operandSelect(leaf)
	}
}

/** The level's test, as the shape states it. */
const testOf = (shape: Shape): Expr => {
	if (shape === "nested") {
		const inner = operandSelect(
			core(
				[targetAs(col("c", "id"), "id")],
				[table(schema, "t", "c")],
				[
					eq(col("c", "id"), col("a", "id")),
					eq(col("c", "k"), kind),
					binary(">", col("c", "id"), one)
				]
			)
		)
		return exists(writtenSublink, () =>
			operandSelect(leafOf(shape, [notExists(writtenSublink, () => inner)]))
		)
	}
	const test =
		shape === "negated"
			? notExists(writtenSublink, () => testQuery(shape))
			: exists(writtenSublink, () => testQuery(shape))
	return shape === "orArm"
		? { kind: "or", args: [test, eq(col("o", "id"), lit.int(7, types.integer))] }
		: test
}

/** The level of a shape: `SELECT o.id FROM t AS o WHERE o.k = $1 AND <test>`. */
const levelOf = (shape: Shape): Select =>
	select(
		provedCore("keyed", [targetAs(col("o", "id"), "id")], levelFrom(shape), [
			eq(col("o", "k"), kind),
			testOf(shape)
		])
	)

/**
 * The statement of a shape: its level; or, `inWrite`, a DELETE of `u` whose USING reads the level, a statement
 * PostgreSQL may re-read under EvalPlanQual, where a concurrent update swaps the new version of a row into `o` while
 * `a`'s scan reads the snapshot's, so no fold stands there.
 */
export const statementOf = (shape: Shape): SqlStatement =>
	shape === "inWrite"
		? {
				kind: "delete",
				with: { kind: "none" },
				table: { schema, name: "u" },
				alias: "w",
				using: [derived(levelOf("direct"), "l", false)],
				where: [eq(col("w", "id"), col("l", "id"))],
				returning: []
			}
		: levelOf(shape)

/** The statement the fold prints of a shape that folds (`folds`), built by hand. */
export const foldedByHand = (shape: Shape): Select => {
	const holds = conditionOn(shape, "o")
	/** The condition read as a WHERE reads it, NULL as false, where a NULL and a false differ (under OR or NOT). */
	const truth: Expr = { kind: "isTrue", expr: holds }
	const test: Expr = (() => {
		switch (shape) {
			case "negated":
				return not(truth)
			case "orArm":
				return { kind: "or", args: [truth, eq(col("o", "id"), lit.int(7, types.integer))] }
			case "unionArm":
				return exists(writtenSublink, () =>
					operandSelect(
						operandUnionAll([
							core([targetAs(col("o", "id"), "id")], [], [holds]),
							core(
								[targetAs(col("b", "id"), "id")],
								[table(schema, "u", "b")],
								[eq(col("b", "id"), col("o", "id"))]
							)
						])
					)
				)
			case "nested":
				return not(truth)
			case "placeheld":
				return exists(writtenSublink, () =>
					operandSelect(core([targetAs(held, "id")], [], [holds]))
				)
			case "listed":
				return exists(writtenSublink, () =>
					operandSelect(core([targetAs(col("o", "id"), "id")], [listOf()], [matchOn("o"), holds]))
				)
			case "direct":
			case "wrapped":
			case "keyed":
			case "unequated":
			case "notIdentical":
			case "otherValue":
			case "fixedOnly":
			case "leftJoined":
			case "otherTable":
			case "counted":
			case "limited":
			case "volatile":
			case "inWrite":
				return holds
		}
	})()
	return select(
		provedCore("keyed", [targetAs(col("o", "id"), "id")], levelFrom(shape), [
			eq(col("o", "k"), kind),
			test
		])
	)
}
