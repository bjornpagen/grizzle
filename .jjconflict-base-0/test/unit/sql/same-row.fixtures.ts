/**
 * What same-row.test.ts reads: a bound level reading `t` as `o` at `o.k = $1`, tested by an EXISTS or NOT EXISTS of one
 * shape each, the statement the fold must print of it (sql/same-row.ts), and whether it folds. Every read is bound
 * (FromSource `read`), as the fold reads a statement after the binding: whole, its conditions its level's WHERE, or
 * (`sought`) a seek, `o` at its kind and `a` at `o`'s id and kind, its conditions its access's (sql/ast.ts
 * readConditions).
 *
 * Every shape's test reads `t` again as `a`. A shape folds where its query reads, of `a`, only columns it equates to
 * `o`'s same ones, directly or by the value `o`'s level fixes, each of an identical equality, through derived tables
 * and UNION arms that read its rows for existence alone; every other shape is left as it stands.
 */

import { Array as Arr } from "effect"
import type {
	Expr,
	FromItem,
	FromSource,
	OperandSelect,
	Select,
	SelectCore,
	SeekBinding,
	SqlStatement
} from "#compiler/sql/ast.ts"
import {
	and,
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
	objectName,
	operandSelect,
	operandUnionAll,
	param,
	provedCore,
	select,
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
	"gatedArm",
	"lateralArm",
	"lateralRead",
	"nested",
	"keyed",
	"placeheld",
	"listed",
	"sought",
	"twice",
	"gatedLeaf",
	"throughDerived",
	"keyedCounted",
	"inWrite",
	"unequated",
	"notIdentical",
	"otherValue",
	"fixedOnly",
	"leftJoined",
	"otherTable",
	"negatedFact",
	"counted",
	"limited",
	"volatile",
	"volatileArm"
] as const

export type Shape = (typeof shapes)[number]

/** Whether a shape folds (the module header). */
export const folds = (shape: Shape): boolean =>
	shape === "direct" ||
	shape === "negated" ||
	shape === "orArm" ||
	shape === "wrapped" ||
	shape === "unionArm" ||
	shape === "gatedArm" ||
	shape === "lateralArm" ||
	shape === "lateralRead" ||
	shape === "volatileArm" ||
	shape === "nested" ||
	shape === "keyed" ||
	shape === "placeheld" ||
	shape === "listed" ||
	shape === "sought" ||
	shape === "twice" ||
	shape === "gatedLeaf" ||
	shape === "throughDerived" ||
	shape === "keyedCounted"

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

/** A bound read of every row of `schema.name` as `alias`, its conditions its level's WHERE. */
const table = (from: string, name: string, alias: string): FromSource => ({
	kind: "read",
	table: objectName(from, name),
	alias,
	access: { kind: "whole" }
})

/** A bound read of `t` as `alias` sought at `bound`, its conditions its access's. */
const sought = (
	alias: string,
	bound: readonly [SeekBinding, ...Array<SeekBinding>]
): FromSource => ({
	kind: "read",
	table: objectName(schema, "t"),
	alias,
	access: { kind: "seek", bound }
})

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

/**
 * A gate of the test (`gatedLeaf`): the existence of the call's own rows, one of its placeholder behind a fence, reading
 * no column of the level, so PostgreSQL decides it once, a one-time filter, as qti-pie's `r.exists(<clauses>, {})`.
 */
const gate: Expr = exists(writtenSublink, () =>
	operandSelect(
		core(
			[target(one)],
			[
				derived(
					{
						...operandSelect(core([targetAs(param(2, types.text), "p")], [], [])),
						fence: "barrier"
					},
					"g",
					false
				)
			],
			[]
		)
	)
)

/**
 * A row of `u` behind a fence (`throughDerived`), its `id` (a stored column's, so its equality is identity) equated to `o`'s by the
 * test's level: `a`, an EXISTS beneath it, is equated to `o` only through this output, as qti-pie's owner arm reads its
 * entry at a matched clause row's key.
 */
const viaOf = (): FromItem =>
	derived(
		{
			...operandSelect(core([targetAs(col("v", "id"), "id")], [table(schema, "u", "v")], [])),
			fence: "barrier"
		},
		"m",
		false
	)

/** A match of `alias`'s `x` against the list's pattern (`listed`). */
const matchOn = (alias: string): Expr => binary("~", col(alias, "x"), col("c", "p"))

/**
 * `a` reading `t` (or `u`, `otherTable`), at `o.id` and the kind `o`'s level fixes, beside `extra`; beside a call's list
 * of patterns, `a`'s `x` matched against it (`listed`).
 */
const leafOf = (shape: Shape, extra: ReadonlyArray<Expr>): SelectCore =>
	shape === "sought"
		? core(
				[targetAs(col("a", "id"), "id")],
				[
					sought("a", [
						{ column: "id", condition: eq(col("a", "id"), col("o", "id")) },
						{ column: "k", condition: eq(col("a", "k"), kind) }
					])
				],
				extra
			)
		: unsoughtLeafOf(shape, extra)

/** `a` read whole, its conditions its level's WHERE (`leafOf`). */
const unsoughtLeafOf = (shape: Shape, extra: ReadonlyArray<Expr>): SelectCore =>
	core(
		[targetAs(shape === "placeheld" ? held : col("a", "id"), "id")],
		[
			table(schema, shape === "otherTable" ? "u" : "t", "a"),
			...(shape === "listed" ? [listOf()] : [])
		],
		[
			...(shape === "fixedOnly"
				? []
				: shape === "throughDerived"
					? [eq(col("a", "id"), col("m", "id"))]
					: [eq(col("a", "id"), col(shape === "negatedFact" ? "b" : "o", "id"))]),
			...(shape === "twice" ? [eq(col("a", "id"), col("b", "id"))] : []),
			eq(col("a", "k"), shape === "otherValue" ? param(2, types.smallint) : kind),
			...(shape === "notIdentical" ? [eq(col("a", "f"), col("o", "f"))] : []),
			...(shape === "keyed" ||
			shape === "lateralArm" ||
			shape === "lateralRead" ||
			shape === "listed" ||
			shape === "keyedCounted" ||
			shape === "throughDerived"
				? [eq(col("a", "at"), col("o", "at"))]
				: []),
			...(shape === "listed" ? [matchOn("a")] : []),
			...(shape === "gatedLeaf" ? [gate] : []),
			...extra
		]
	)

/** The condition the test asks of `a`'s row, on `a` or, folded, on `o`. */
const conditionOn = (shape: Shape, alias: string): Expr =>
	shape === "unequated" || shape === "keyed" || shape === "keyedCounted"
		? binary(">", col(alias, "x"), one)
		: shape === "notIdentical"
			? binary(">", col(alias, "f"), one)
			: binary(">", col(alias, "id"), one)

/** The FROM of the level: `o`, or `o` LEFT JOINed to `p` where `o` is the step's source. */
const levelFrom = (shape: Shape): ReadonlyArray<FromItem> =>
	shape === "twice" || shape === "negatedFact"
		? [table(schema, "t", "o"), table(schema, "u", "b")]
		: shape === "sought"
			? [sought("o", [{ column: "k", condition: eq(col("o", "k"), kind) }])]
			: shape === "leftJoined"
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

/**
 * `u`'s row at `o`'s id beside a LATERAL derived table of `leaf` (`lateralArm`), its output read by the targets alone, an
 * existence test's own of `leaf` once folded; or by the WHERE too (`lateralRead`), so the table stands.
 */
const lateralCore = (shape: "lateralArm" | "lateralRead", leaf: OperandSelect): SelectCore =>
	core(
		[targetAs(col("d", "id"), "id")],
		[
			{
				kind: "joins",
				first: table(schema, "u", "b"),
				steps: [{ kind: "cross", source: derived(leaf, "d", true) }]
			}
		],
		[
			eq(col("b", "id"), col("o", "id")),
			...(shape === "lateralRead" ? [eq(col("d", "id"), col("b", "id"))] : [])
		]
	)

/** The test's query, `a`'s leaf under the shape's wrappers. */
const testQuery = (shape: Shape): OperandSelect => {
	const leaf = leafOf(shape, [conditionOn(shape, "a")])
	switch (shape) {
		case "wrapped":
			return operandSelect(core([target(one)], [derived(operandSelect(leaf), "d", false)], []))
		case "unionArm":
		case "gatedArm":
			return operandSelect(
				operandUnionAll([
					leaf,
					core(
						[targetAs(col("b", "id"), "id")],
						[table(schema, "u", "b")],
						[eq(col("b", "id"), col("o", "id")), ...(shape === "gatedArm" ? [gate] : [])]
					)
				])
			)
		case "lateralArm":
		case "lateralRead":
			return operandSelect(lateralCore(shape, operandSelect(leaf)))
		case "throughDerived":
			return operandSelect(
				core(
					[target(one)],
					[viaOf()],
					[eq(col("m", "id"), col("o", "id")), exists(writtenSublink, () => operandSelect(leaf))]
				)
			)
		case "counted":
		case "keyedCounted":
			return operandSelect(
				core([target(countStar())], [derived(operandSelect(leaf), "d", false)], [])
			)
		case "limited":
			return { ...operandSelect(leaf), limit: { kind: "count", count: one } }
		case "volatileArm":
			return operandSelect(
				operandUnionAll([
					leaf,
					core(
						[targetAs(col("o", "id"), "id")],
						[],
						[eq(call("pg_try_advisory_xact_lock", [lit.int(5, types.bigint)]), lit.bool(true))]
					)
				])
			)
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
		case "sought":
		case "twice":
		case "gatedLeaf":
		case "negatedFact":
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
			...levelKind(shape),
			testOf(shape)
		])
	)

/** The level's own `o.k = $1`, a conjunct of its WHERE where `o` is read whole, its access's where it is sought. */
const levelKind = (shape: Shape): ReadonlyArray<Expr> =>
	shape === "sought"
		? []
		: shape === "negatedFact"
			? [
					eq(col("o", "k"), kind),
					notExists(writtenSublink, () =>
						operandSelect(
							core([target(one)], [table(schema, "u", "c")], [eq(col("b", "id"), col("o", "id"))])
						)
					)
				]
			: [eq(col("o", "k"), kind)]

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
	const holds =
		shape === "twice"
			? and([eq(col("o", "id"), col("b", "id")), conditionOn(shape, "o")])
			: conditionOn(shape, "o")
	/** The condition read as a WHERE reads it, NULL as false, where a NULL and a false differ (under OR or NOT). */
	const truth: Expr = { kind: "isTrue", expr: holds }
	const test: Expr = (() => {
		switch (shape) {
			case "negated":
				return not(truth)
			case "orArm":
				return { kind: "or", args: [truth, eq(col("o", "id"), lit.int(7, types.integer))] }
			case "unionArm":
				return {
					kind: "or",
					args: [
						truth,
						exists(writtenSublink, () =>
							operandSelect(
								core(
									[targetAs(col("b", "id"), "id")],
									[table(schema, "u", "b")],
									[eq(col("b", "id"), col("o", "id"))]
								)
							)
						)
					]
				}
			case "gatedArm":
				return {
					kind: "or",
					args: [
						truth,
						{
							kind: "case",
							whens: [
								{
									when: gate,
									result: exists(writtenSublink, () =>
										operandSelect(
											core(
												[targetAs(col("b", "id"), "id")],
												[table(schema, "u", "b")],
												[eq(col("b", "id"), col("o", "id"))]
											)
										)
									)
								}
							],
							else: lit.bool(false)
						}
					]
				}
			case "lateralArm":
				return exists(writtenSublink, () =>
					operandSelect(
						core(
							[target(one)],
							[table(schema, "u", "b")],
							[eq(col("b", "id"), col("o", "id")), holds]
						)
					)
				)
			case "volatileArm":
				return exists(writtenSublink, () =>
					operandSelect(
						operandUnionAll([
							core([targetAs(col("o", "id"), "id")], [], [holds]),
							core(
								[targetAs(col("o", "id"), "id")],
								[],
								[eq(call("pg_try_advisory_xact_lock", [lit.int(5, types.bigint)]), lit.bool(true))]
							)
						])
					)
				)
			case "lateralRead":
				return exists(writtenSublink, () =>
					operandSelect(
						lateralCore(shape, operandSelect(core([targetAs(col("o", "id"), "id")], [], [holds])))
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
			case "gatedLeaf":
				return { kind: "case", whens: [{ when: gate, result: holds }], else: lit.bool(false) }
			case "throughDerived":
				return exists(writtenSublink, () =>
					operandSelect(core([target(one)], [viaOf()], [eq(col("m", "id"), col("o", "id")), holds]))
				)
			case "keyedCounted":
				return exists(writtenSublink, () =>
					operandSelect(
						core(
							[target(countStar())],
							[
								derived(
									operandSelect(core([targetAs(col("o", "id"), "id")], [], [holds])),
									"d",
									false
								)
							],
							[]
						)
					)
				)
			case "direct":
			case "sought":
			case "twice":
			case "negatedFact":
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
			...levelKind(shape),
			test
		])
	)
}
