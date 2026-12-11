/** What the properties of rows.test.ts read: its spaces, models and helpers. */

import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr } from "effect"
import type {
	Call,
	Cte,
	Expr,
	FromSource,
	OperandCore,
	OperandSelect,
	ProbeBy,
	ProbeColumn,
	SetCore,
	SqlStatement
} from "#compiler/sql/ast.ts"
import {
	arrayOf,
	call,
	col,
	core,
	countStar,
	cte,
	cteRefAs,
	definedCte,
	definedRefAs,
	derived,
	distinctCore,
	exists,
	grouped,
	lit,
	objectName,
	operandSelect,
	provedCore,
	select,
	table,
	target,
	targetAs,
	types,
	rowCount,
	withOf
} from "#compiler/sql/build.ts"
import { writtenSublink } from "#compiler/sql/written.ts"

/** A table's column c1 under `alias`. */
export const read = (alias: string): Expr => col(alias, "c1")

/** A table's column c1 under `alias`, a set of rows only by a DISTINCT, and a plain read of it, whose rows may repeat. */
export const distinctRead = (alias: string): SetCore =>
	distinctCore([targetAs(read(alias), "c1")], [table("w", "t", alias)], [])

/** A plain read of a table's column c1 under `alias`, whose rows may repeat. */
export const plainRead = (alias: string): OperandCore =>
	core([targetAs(read(alias), "c1")], [table("w", "t", alias)], [])

/** The sources a reader reads: a table, a derived table or a CTE of a set or of an operand that may repeat rows. */
export const sources = [
	"table",
	"set derived",
	"operand derived",
	"set cte",
	"operand cte"
] as const

/** A source a reader reads. */
type Source = (typeof sources)[number]

/** Each source read under the alias r2, and the CTE it reads, if any. */
export const sourceOf = (
	s: Source
): { readonly from: FromSource; readonly cte: Cte | undefined } => {
	switch (s) {
		case "table":
			return { from: table("w", "t", "r2"), cte: undefined }
		case "set derived":
			return {
				from: derived(select(distinctRead("r3")), "r2", false),
				cte: undefined
			}
		case "operand derived":
			return {
				from: derived(operandSelect(plainRead("r3")), "r2", false),
				cte: undefined
			}
		case "set cte":
			return {
				from: cteRefAs("r4", "r2"),
				cte: cte("r4", select(distinctRead("r3")))
			}
		case "operand cte":
			return {
				from: cteRefAs("r4", "r2"),
				cte: cte("r4", operandSelect(plainRead("r3")))
			}
	}
}

/** The readers of a source: each way the statement's core reads it. */
export const readers = [
	"keyed",
	"certified",
	"input",
	"distinct",
	"count per group",
	"min per group",
	"under EXISTS"
] as const

/** A reader of a source. */
type Reader = (typeof readers)[number]

/** The statement's one core, reading `from`. */
export const readerOf = (r: Reader, from: FromSource): SetCore => {
	const c1 = [targetAs(read("r2"), "c1")] as const
	switch (r) {
		case "keyed":
		case "certified":
		case "input":
			return provedCore(r, c1, [from], [])
		case "distinct":
			return distinctCore(c1, [from], [])
		case "count per group":
			return grouped(core([...c1, targetAs(countStar(), "c2")], [from], []), [read("r2")])
		case "min per group":
			return grouped(core([...c1, targetAs(call("min", [read("r2")]), "c2")], [from], []), [
				read("r2")
			])
		case "under EXISTS":
			return provedCore(
				"oneRow",
				[
					targetAs(
						exists(writtenSublink, () =>
							operandSelect(core([target(lit.int(1, types.integer))], [from], []))
						),
						"c1"
					)
				],
				[],
				[]
			)
	}
}

/** The statement of a core, with the CTE it reads, if any. */
export const statementOf = (body: SetCore, read: Cte | undefined): SqlStatement => ({
	...select(body),
	with: read === undefined ? { kind: "none" } : withOf([read])
})

/**
 * The oracle, written apart from the audit: a reader whose rows a repeat changes (a key claim, a certificate, an input
 * read, a count) needs a set; DISTINCT, a repeat-blind aggregate and EXISTS make what they read a set.
 */
export const needsSet = (r: Reader): boolean =>
	r === "keyed" || r === "certified" || r === "input" || r === "count per group"

/** Whether a source's rows may repeat: an operand's, derived or a CTE. */
export const repeats = (s: Source): boolean => s === "operand derived" || s === "operand cte"

/** A body's kinds: a set of rows, or an operand whose rows may repeat. */
export const bodies = ["set", "operand"] as const

/** The bounds a query may take: none, a LIMIT of one or two, an OFFSET past 0, or OFFSET 0, a barrier fence (sql/ast.ts Fence). */
export const bounds = ["none", "LIMIT 1", "LIMIT 2", "OFFSET 1", "OFFSET 0"] as const

/** A bound a query takes. */
type Bound = (typeof bounds)[number]

/** A query under a bound. */
export const bounded = (q: OperandSelect, b: Bound): OperandSelect => {
	const one = rowCount(lit.int(1, types.integer))
	switch (b) {
		case "none":
			return q
		case "LIMIT 1":
			return { ...q, limit: one }
		case "LIMIT 2":
			return { ...q, limit: rowCount(lit.int(2, types.integer)) }
		case "OFFSET 1":
			return { ...q, offset: one }
		case "OFFSET 0":
			return { ...q, fence: "barrier" }
	}
}

/** The cores of one row: no FROM, an ungrouped aggregate, and a column of a one-row source. */
export const oneRowCores = ["no FROM", "an aggregate", "a column"] as const

/** The two columns a grouped core may read and group by. */
export const groupColumns = ["c1", "c2"] as const

/** A column a grouped core may read and group by. */
type GroupColumn = (typeof groupColumns)[number]

/** A column of the table under r1. */
export const groupColumn = (column: GroupColumn): Expr => col("r1", column)

/** A target a grouped core may select: one of the two columns, or a count of the group's rows. */
type GroupTarget =
	| { readonly kind: "column"; readonly column: GroupColumn }
	| { readonly kind: "count" }

/** The targets a grouped core may hold: each column, and count(*). */
export const groupTargets: ReadonlyArray<GroupTarget> = [
	...Arr.map(groupColumns, (column): GroupTarget => ({ kind: "column", column })),
	{ kind: "count" }
]

/** The expression a group target is. */
export const targetExpr = (t: GroupTarget): Expr =>
	t.kind === "column" ? groupColumn(t.column) : countStar()

/** The members of `items` a bit mask selects, bit i for the i-th. */
export const chosen = <A>(items: ReadonlyArray<A>, mask: number): ReadonlyArray<A> =>
	Arr.filter(items, (_, i) => (mask & (1 << i)) !== 0)

/** What a grouped core's GROUP BY was: every expression a target, or one that is none. */
export type GroupsFeature = "every GROUP BY expression a target" | "a GROUP BY expression no target"

/**
 * The sources a keyed read reads (keyedSourceOf): a table; a derived table of a set and of an operand; a CTE of each,
 * read by its name alone or as its definition states it; a function's rows, a series and an array's elements; a
 * VALUES list of one row and of two equal rows; and a probe at a key, at a group's last row, at its bound columns'
 * rows and at a group.
 */
export const keyedSources = [
	"table",
	"set derived",
	"operand derived",
	"set cte by name",
	"operand cte by name",
	"defined set cte",
	"defined operand cte",
	"series",
	"array's elements",
	"one-row values",
	"two-row values",
	"key probe",
	"last-row probe",
	"rows probe",
	"group probe"
] as const

/** A source a keyed read reads. */
type KeyedSource = (typeof keyedSources)[number]

/** The table's column c1 at 1, what a probe binds. */
const probedAt: readonly [ProbeColumn] = [
	{ key: { kind: "column", column: "c1" }, value: lit.int(1, types.integer), schema: undefined }
]

/** A probe of the table under r2 reaching its rows `by` c1 at 1, delivering c1. */
const probeOf = (by: ProbeBy): FromSource => ({
	kind: "probe",
	table: objectName("w", "t"),
	inner: "r3",
	by,
	filter: [],
	columns: [{ read: "c1", as: "c1" }],
	alias: "r2"
})

/** A function's rows under r2, its one column c1, as `rows` states them. */
const functionOf = (of: Call, rows: "set" | "operand"): FromSource => ({
	kind: "function",
	call: of,
	alias: "r2",
	columns: { kind: "named", names: ["c1"], ordinality: false },
	lateral: false,
	rows
})

/** A VALUES list under r2 of `rows` rows of 1 in its one column c1. */
const valuesOf = (rows: 1 | 2): FromSource => {
	const row = [lit.int(1, types.integer)]
	return { kind: "values", rows: rows === 1 ? [row] : [row, row], alias: "r2", columns: ["c1"] }
}

/** Each source a keyed read reads under the alias r2, and the CTE it reads, if any. */
export const keyedSourceOf = (
	s: KeyedSource
): { readonly from: FromSource; readonly cte: Cte | undefined } => {
	const setQuery = select(distinctRead("r3"))
	const operandQuery = operandSelect(plainRead("r3"))
	switch (s) {
		case "table":
			return { from: table("w", "t", "r2"), cte: undefined }
		case "set derived":
			return { from: derived(setQuery, "r2", false), cte: undefined }
		case "operand derived":
			return { from: derived(operandQuery, "r2", false), cte: undefined }
		case "set cte by name":
			return { from: cteRefAs("r4", "r2"), cte: cte("r4", setQuery) }
		case "operand cte by name":
			return { from: cteRefAs("r4", "r2"), cte: cte("r4", operandQuery) }
		case "defined set cte":
			return {
				from: definedRefAs(definedCte("r4", ["c1"], setQuery), "r2"),
				cte: cte("r4", setQuery)
			}
		case "defined operand cte":
			return {
				from: definedRefAs(definedCte("r4", ["c1"], operandQuery), "r2"),
				cte: cte("r4", operandQuery)
			}
		case "series":
			return {
				from: functionOf(
					call("generate_series", [lit.int(1, types.integer), lit.int(2, types.integer)]),
					"set"
				),
				cte: undefined
			}
		case "array's elements":
			return {
				from: functionOf(
					call("unnest", [
						lit.text("{1,1}", defined(arrayOf(types.integer), "integer's array type"))
					]),
					"operand"
				),
				cte: undefined
			}
		case "one-row values":
			return { from: valuesOf(1), cte: undefined }
		case "two-row values":
			return { from: valuesOf(2), cte: undefined }
		case "key probe":
			return { from: probeOf({ kind: "key", columns: probedAt }), cte: undefined }
		case "last-row probe":
			return {
				from: probeOf({ kind: "last", columns: probedAt, order: ["c2"] }),
				cte: undefined
			}
		case "rows probe":
			return { from: probeOf({ kind: "rows", columns: probedAt }), cte: undefined }
		case "group probe":
			return {
				from: probeOf({ kind: "group", columns: probedAt, order: ["c2"] }),
				cte: undefined
			}
	}
}

/**
 * The oracle, written apart from the builder: a source's rows are a set where it shows them one, a stored table's, a
 * set query's, a CTE's whose read states its definition a set, a series', one VALUES row's, and a probe's of at most
 * one row; a CTE read by its name alone states nothing of them, and an array's elements, two VALUES rows and a probe's
 * rows at its bound columns or at a group may repeat in the columns they deliver.
 */
export const statesSet = (s: KeyedSource): boolean =>
	s === "table" ||
	s === "set derived" ||
	s === "defined set cte" ||
	s === "series" ||
	s === "one-row values" ||
	s === "key probe" ||
	s === "last-row probe"
