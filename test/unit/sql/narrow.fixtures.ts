/**
 * What the property of narrow.test.ts reads: a listed relation, a derived table fenced from every pull-up, a
 * MATERIALIZED CTE or a UNION ALL of two arms, over s.T0 (columns x and y), of two targets each of one kind (a column,
 * a computed value, an aggregate, a VOLATILE call, a placeholder, a set-returning call), under a core that is plain,
 * DISTINCT or grouped by both columns; its reader reading each of its two columns or not. And, a second way, the
 * columns print narrow keeps of it: each one its reader reads, each whose absence would change its rows or drop a
 * placeholder, and its first where it would keep none.
 */

import { boolean, element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import type {
	Expr,
	FromSource,
	OperandSelect,
	QualifiedFunctionRef,
	Select,
	SelectCore,
	Target
} from "#compiler/sql/ast.ts"
import {
	binary,
	call,
	col,
	core,
	cte,
	cteRefAs,
	derived,
	distinctCore,
	grouped,
	lit,
	operandSelect,
	operandUnionAll,
	param,
	provedCore,
	qualifiedCall,
	select,
	table,
	targetAs,
	types
} from "#compiler/sql/build.ts"

/** What a target of the listed relation computes (the module header). */
const targetKinds = [
	"column",
	"computed",
	"aggregate",
	"volatile",
	"placeholder",
	"setReturning"
] as const

type TargetKind = (typeof targetKinds)[number]

/** The core the listed relation's targets stand in. */
const coreKinds = ["plain", "distinct", "grouped"] as const

type CoreKind = (typeof coreKinds)[number]

/** Where the listed relation stands: a fenced derived table, a MATERIALIZED CTE, or a derived UNION ALL. */
const holders = ["derived", "cte", "unionAll"] as const

type Holder = (typeof holders)[number]

export interface NarrowShape {
	readonly holder: Holder
	readonly core: CoreKind
	readonly targets: readonly [TargetKind, TargetKind]
	readonly reads: readonly [boolean, boolean]
}

export const narrowGen: Gen<NarrowShape> = (source) => ({
	holder: source.draw(element(holders)),
	core: source.draw(element(coreKinds)),
	targets: [source.draw(element(targetKinds)), source.draw(element(targetKinds))],
	reads: [source.draw(boolean), source.draw(boolean)]
})

/** What a case reaches: a column dropped, and each reason a column no reference reads is kept. */
export const narrowFeatures = [
	"a column no reference reads dropped",
	"a column kept for a placeholder",
	"a column kept for a VOLATILE call",
	"a column kept for a set-returning call",
	"a column kept for DISTINCT",
	"a column kept for an aggregate of no GROUP BY",
	"a column kept as the relation's one column",
	"a UNION ALL's column dropped in both arms",
	"a CTE's column dropped"
] as const

export type NarrowFeature = (typeof narrowFeatures)[number]

/** A VOLATILE function of pg_catalog, as a reference to it declares it. */
const random: QualifiedFunctionRef = {
	kind: "qualified",
	schema: "pg_catalog",
	name: "random",
	volatility: "VOLATILE"
}

const t = "t"
const one = lit.int(1, types.integer)

/** A target of `kind` over t, named `c<k>`. */
const targetOf = (kind: TargetKind, k: number): Target => {
	const x = col(t, "x")
	const exprs: Readonly<Record<TargetKind, Expr>> = {
		column: x,
		computed: binary("+", x, one),
		aggregate: call("max", [col(t, "y")]),
		volatile: qualifiedCall(random, []),
		placeholder: param(1, types.integer),
		setReturning: call("generate_series", [one, x])
	}
	return targetAs(exprs[kind], `c${k}`)
}

/** The listed relation's core over s.T0 AS t, of the shape's two targets. */
const coreOf = (shape: NarrowShape): SelectCore => {
	const targets = [targetOf(shape.targets[0], 0), targetOf(shape.targets[1], 1)] as const
	const from = [table("s", "T0", t)]
	switch (shape.core) {
		case "plain":
			return core(targets, from, undefined)
		case "distinct":
			return distinctCore(targets, from, undefined)
		case "grouped":
			return grouped(core(targets, from, undefined), [col(t, "x"), col(t, "y")])
	}
}

/** The listed relation's query: its core, fenced (a barrier, OFFSET 0) where it is a derived table, two arms of it in a UNION ALL. */
const listedOf = (shape: NarrowShape): OperandSelect => {
	const body = coreOf(shape)
	switch (shape.holder) {
		case "derived":
			return { ...operandSelect(body), fence: "barrier" }
		case "cte":
			return operandSelect(body)
		case "unionAll":
			return operandSelect(operandUnionAll([body, coreOf(shape)]))
	}
}

/** The reader's targets: d.c0 and d.c1 where it reads each, a constant where it reads neither. */
const readerTargets = (shape: NarrowShape): ReadonlyArray<Target> => {
	const read = Arr.flatMap(shape.reads, (r, k) => (r ? [targetAs(col("d", `c${k}`), `o${k}`)] : []))
	return read.length > 0 ? read : [targetAs(one, "o")]
}

/** The statement of a shape: its reader over the listed relation, under the alias d. */
export const narrowStatementOf = (shape: NarrowShape): Select => {
	const source: FromSource =
		shape.holder === "cte" ? cteRefAs("q", "d") : derived(listedOf(shape), "d", false)
	const reader = select(provedCore("certified", readerTargets(shape), [source], undefined))
	return shape.holder === "cte"
		? {
				...reader,
				with: {
					kind: "ctes",
					recursive: false,
					ctes: [{ ...cte("q", listedOf(shape)), materialized: "MATERIALIZED" }]
				}
			}
		: reader
}

/** Why a target of `kind` in a core of `coreKind` beside `other` stays where no reference reads it, if it does. */
export const keptFor = (shape: NarrowShape, k: 0 | 1): NarrowFeature | undefined => {
	if (shape.core === "distinct") {
		return "a column kept for DISTINCT"
	}
	if (shape.core === "plain" && shape.targets.includes("aggregate")) {
		return "a column kept for an aggregate of no GROUP BY"
	}
	switch (shape.targets[k]) {
		case "placeholder":
			return "a column kept for a placeholder"
		case "volatile":
			return "a column kept for a VOLATILE call"
		case "setReturning":
			return "a column kept for a set-returning call"
		case "column":
		case "computed":
		case "aggregate":
			return undefined
	}
}

/**
 * The columns print narrow keeps of the shape's listed relation, by hand (the module header): each its reader reads or
 * one it keeps for a reason (`keptFor`), and c0 where that is none.
 */
export const keptByHand = (shape: NarrowShape): ReadonlyArray<string> => {
	const kept = Arr.flatMap([0, 1] as const, (k) =>
		shape.reads[k] || keptFor(shape, k) !== undefined ? [`c${k}`] : []
	)
	return kept.length > 0 ? kept : ["c0"]
}
