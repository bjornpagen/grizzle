/**
 * Single-generation B-tree index subsumption and reverse-scan tail compatibility on stock PostgreSQL 19:
 *
 * - `SubGrid`: `(WHERE a=$1 ORDER BY b ASC, c ASC)` + `(WHERE a=$1 AND b=$2)` + UNIQUE `(u1, u2)` prefix reads merge
 *   into one single non-unique B-tree index `(a ASC, b ASC, c ASC)` in one generation, with zero secondary index on
 *   `u1` or `(u1, u2)`;
 * - `RevGrid`: `(WHERE a=$1 ORDER BY b ASC, c DESC)` + `(WHERE a=$1 AND b=$2 ORDER BY c ASC)` +
 *   `(WHERE a=$1 AND b=$2 ORDER BY c DESC)` + `(WHERE a=$1 AND b=$2 ORDER BY c ASC, d DESC)` merge into one single
 *   non-unique B-tree index `(a ASC, b ASC, c DESC, d ASC)`, serving both `c ASC` and `c ASC, d DESC` via
 *   `Index Scan Backward` with zero `Sort` nodes;
 * - `DirPresGrid`: `(WHERE a=$1 ORDER BY b ASC, c DESC)` + `(WHERE a=$1 AND b=$2 AND c=$3 AND d=$4)` merge into one
 *   single non-unique B-tree index `(a ASC, b ASC, c DESC, d ASC)` without dropping `c DESC`;
 * - `TrapGrid`: `(WHERE a=$1 ORDER BY b ASC, c ASC, d ASC)` + `(WHERE a=$1 AND b=$2)` +
 *   `(WHERE a=$1 AND b=$2 AND e=$3)` emit two non-redundant indexes `(a, b, c, d)` and `(a, b, e)` with zero
 *   left-prefix redundancy;
 * - `ThreeRevGrid`: `(WHERE a=$1 ORDER BY b ASC, c DESC)` + `(WHERE a=$1 AND b=$2 ORDER BY c ASC, d ASC)` +
 *   `(WHERE a=$1 AND b=$2 AND c=$3)` merge into one single index `(a ASC, b ASC, c DESC, d DESC)`;
 * - `noSingleGenerationEmitsLeftPrefixRedundantBtreeIndex`: explores generated multi-query schemas through the real
 *   compiler binary and proves no single-generation compile ever emits a left-prefix redundant non-unique B-tree index.
 *
 * Oracle: PostgreSQL 19's `pg_catalog.pg_index` catalog, `EXPLAIN (COSTS OFF, GENERIC_PLAN, PLAN_ADVICE)`, and
 * JavaScript row evaluation over seeded tuples.
 */

import { requestLine } from "@bjornpagen/grizzle-engine/protocol"
import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert, defined } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { array, boolean, element, finite, type Gen, int } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import type * as Pg from "pg"
import {
	client,
	dropRoles,
	generatedReads,
	installed,
	projectOf,
	query
} from "#test/pg/cli/cli.fixtures.ts"
import { openResidentEngine } from "#test/support/engine.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind measured
 * @evidence the empty template of test/pg/plan/write-advice.test.ts, built under the same budget.
 * @scope one template build of an empty database on one member
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "index-subsumption",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "IxSub"
const exploreRoot = "IxProp"

const NO_GATHER = regex("NO_GATHER\\(([^)]+)\\)")
const CREATE_BTREE_INDEX = regex(
	'CREATE (UNIQUE )?INDEX "[^"]+" ON "IxProp"\\."Item" USING btree \\(([^)]+)\\)( WHERE )?',
	"g"
)
const PRIMARY_KEY_COLS = regex("PRIMARY KEY \\(([^)]+)\\)", "g")
const UNIQUE_CONSTRAINT_COLS = regex("UNIQUE \\(([^)]+)\\)", "g")
const QUOTED_COL = regex('^"([^"]+)"( DESC)?$')

interface IndexColSpec {
	readonly col: string
	readonly desc: boolean
}

interface CatalogBtreeIndex {
	readonly table: string
	readonly unique: boolean
	readonly partial: boolean
	readonly cols: ReadonlyArray<IndexColSpec>
}

interface GridRow {
	readonly a: number
	readonly b: number
	readonly c: number
	readonly d: number
	readonly e: number
	readonly u1: number
	readonly u2: number
}

const seedRows: ReadonlyArray<GridRow> = [
	{ a: 1, b: 10, c: 30, d: 200, e: 5, u1: 10, u2: 2 },
	{ a: 1, b: 10, c: 10, d: 100, e: 5, u1: 10, u2: 1 },
	{ a: 1, b: 10, c: 10, d: 300, e: 6, u1: 10, u2: 3 },
	{ a: 1, b: 20, c: 20, d: 150, e: 5, u1: 20, u2: 1 },
	{ a: 1, b: 20, c: 40, d: 50, e: 7, u1: 20, u2: 2 },
	{ a: 2, b: 10, c: 15, d: 400, e: 5, u1: 30, u2: 1 }
]

/** Flips every column direction in an index key list (matching backward B-tree scan order). */
const flipCols = (cols: ReadonlyArray<IndexColSpec>): ReadonlyArray<IndexColSpec> =>
	Arr.map(cols, (x) => ({ col: x.col, desc: !x.desc }))

/** Whether `sub` is a left-prefix of `full` (matching column names and directions). */
const isColPrefix = (
	sub: ReadonlyArray<IndexColSpec>,
	full: ReadonlyArray<IndexColSpec>
): boolean => {
	if (sub.length > full.length) {
		return false
	}
	for (let i = 0; i < sub.length; i += 1) {
		const a = sub[i]
		const b = full[i]
		if (a === undefined || b === undefined || a.col !== b.col || a.desc !== b.desc) {
			return false
		}
	}
	return true
}

/** Whether non-unique B-tree index `ix1` is left-prefix redundant against another non-partial B-tree index `ix2`. */
const isLeftPrefixRedundant = (ix1: CatalogBtreeIndex, ix2: CatalogBtreeIndex): boolean =>
	ix1.table === ix2.table &&
	!ix1.unique &&
	!ix1.partial &&
	!ix2.partial &&
	(isColPrefix(ix1.cols, ix2.cols) || isColPrefix(flipCols(ix1.cols), ix2.cols))

/** Formats a column spec list as `col:asc,col:desc` for readable assertions. */
const formatCols = (cols: ReadonlyArray<IndexColSpec>): string =>
	Arr.join(
		Arr.map(cols, (x) => `${x.col}:${x.desc ? "desc" : "asc"}`),
		","
	)

/** Parses a `col:asc,col:desc` string read from PostgreSQL's `pg_index` catalog. */
const parseCatalogCols = (text: string): ReadonlyArray<IndexColSpec> =>
	Arr.map(Str.split(text, ","), (part) => {
		const [col, dir] = Str.split(part, ":")
		return {
			col: defined(col, `column name in ${text}`),
			desc: dir === "desc"
		}
	})

/** Asserts that no non-unique B-tree index in `indexes` is left-prefix redundant against another index on the same table. */
const assertNoLeftPrefixRedundancy = (
	label: string,
	indexes: ReadonlyArray<CatalogBtreeIndex>
): void => {
	for (let i = 0; i < indexes.length; i += 1) {
		const ix1 = defined(indexes[i], "index i")
		if (ix1.unique || ix1.partial) {
			continue
		}
		for (let j = 0; j < indexes.length; j += 1) {
			if (i === j) {
				continue
			}
			const ix2 = defined(indexes[j], "index j")
			assert.ok(
				!isLeftPrefixRedundant(ix1, ix2),
				`${label}: non-unique index ${ix1.table}(${formatCols(ix1.cols)}) is left-prefix redundant with ${ix2.unique ? "unique " : ""}${ix2.table}(${formatCols(ix2.cols)})`
			)
		}
	}
}

/** Builds the canonical compile input for the five PostgreSQL 19 index subsumption tables. */
const subsumptionInput = (checkoutRoot: string): string => {
	const SubGrid = g.relation(
		"SubGrid",
		{ a: g.int8, b: g.int8, c: g.int8, d: g.int8, u1: g.int8, u2: g.int8 },
		(t) => [t.d, t.c]
	)
	const subUnique = g.key(
		"SubGridU",
		g.hidden,
		g.on(SubGrid, (t) => [t.u1, t.u2])
	)

	const RevGrid = g.relation("RevGrid", { a: g.int8, b: g.int8, c: g.int8, d: g.int8 }, (t) => [
		t.d,
		t.c
	])
	const DirPresGrid = g.relation(
		"DirPresGrid",
		{ k: g.int8, a: g.int8, b: g.int8, c: g.int8, d: g.int8 },
		(t) => [t.k]
	)
	const TrapGrid = g.relation(
		"TrapGrid",
		{ a: g.int8, b: g.int8, c: g.int8, d: g.int8, e: g.int8 },
		(t) => [t.d, t.c]
	)
	const ThreeRevGrid = g.relation(
		"ThreeRevGrid",
		{ a: g.int8, b: g.int8, c: g.int8, d: g.int8 },
		(t) => [t.d, t.c]
	)

	const IxSub = g.schema(root, [SubGrid, RevGrid, DirPresGrid, TrapGrid, ThreeRevGrid], [subUnique])

	const subOrderBc = g
		.query("subOrderBc", IxSub)
		.params({ a: g.int8 })
		.rule((r, p) => {
			const { row } = r.vars({ row: SubGrid })
			return r.atom(SubGrid, { a: p.a, b: row.b, c: row.c }).project({ b: row.b, c: row.c })
		})
		.orderBy((h) => [g.asc(h.b), g.asc(h.c)])

	const subCountAb = g
		.query("subCountAb", IxSub)
		.params({ a: g.int8, b: g.int8 })
		.rule((r, p) => {
			const { row } = r.vars({ row: SubGrid })
			return r.atom(SubGrid, { a: p.a, b: p.b, c: row.c }).project({ total: r.count() })
		})

	const subUniqueCount = g
		.query("subUniqueCount", IxSub)
		.params({ u1: g.int8 })
		.rule((r, p) => {
			const { row } = r.vars({ row: SubGrid })
			return r.atom(SubGrid, { u1: p.u1, u2: row.u2 }).project({ total: r.count() })
		})

	const subUniqueOrder = g
		.query("subUniqueOrder", IxSub)
		.params({ u1: g.int8 })
		.rule((r, p) => {
			const { row } = r.vars({ row: SubGrid })
			return r.atom(SubGrid, { u1: p.u1, u2: row.u2 }).project({ u2: row.u2 })
		})
		.orderBy((h) => [g.asc(h.u2)])

	const revOrderBcDesc = g
		.query("revOrderBcDesc", IxSub)
		.params({ a: g.int8 })
		.rule((r, p) => {
			const { row } = r.vars({ row: RevGrid })
			return r.atom(RevGrid, { a: p.a, b: row.b, c: row.c }).project({ b: row.b, c: row.c })
		})
		.orderBy((h) => [g.asc(h.b), g.desc(h.c)])

	const revEqAbOrderCAsc = g
		.query("revEqAbOrderCAsc", IxSub)
		.params({ a: g.int8, b: g.int8 })
		.rule((r, p) => {
			const { row } = r.vars({ row: RevGrid })
			return r.atom(RevGrid, { a: p.a, b: p.b, c: row.c }).project({ c: row.c })
		})
		.orderBy((h) => [g.asc(h.c)])

	const revEqAbOrderCDesc = g
		.query("revEqAbOrderCDesc", IxSub)
		.params({ a: g.int8, b: g.int8 })
		.rule((r, p) => {
			const { row } = r.vars({ row: RevGrid })
			return r.atom(RevGrid, { a: p.a, b: p.b, c: row.c }).project({ c: row.c })
		})
		.orderBy((h) => [g.desc(h.c)])

	const revEqAbOrderCdMixed = g
		.query("revEqAbOrderCdMixed", IxSub)
		.params({ a: g.int8, b: g.int8 })
		.rule((r, p) => {
			const { row } = r.vars({ row: RevGrid })
			return r.atom(RevGrid, { a: p.a, b: p.b, c: row.c, d: row.d }).project({ c: row.c, d: row.d })
		})
		.orderBy((h) => [g.asc(h.c), g.desc(h.d)])

	const dirPresOrder = g
		.query("dirPresOrder", IxSub)
		.params({ a: g.int8 })
		.rule((r, p) => {
			const { row } = r.vars({ row: DirPresGrid })
			return r.atom(DirPresGrid, { a: p.a, b: row.b, c: row.c }).project({ b: row.b, c: row.c })
		})
		.orderBy((h) => [g.asc(h.b), g.desc(h.c)])

	const dirPresEqAll = g
		.query("dirPresEqAll", IxSub)
		.params({ a: g.int8, b: g.int8, c: g.int8, d: g.int8 })
		.rule((r, p) =>
			r.atom(DirPresGrid, { a: p.a, b: p.b, c: p.c, d: p.d }).project({ total: r.count() })
		)

	const trapOrderBcd = g
		.query("trapOrderBcd", IxSub)
		.params({ a: g.int8 })
		.rule((r, p) => {
			const { row } = r.vars({ row: TrapGrid })
			return r
				.atom(TrapGrid, { a: p.a, b: row.b, c: row.c, d: row.d })
				.project({ b: row.b, c: row.c, d: row.d })
		})
		.orderBy((h) => [g.asc(h.b), g.asc(h.c), g.asc(h.d)])

	const trapEqAb = g
		.query("trapEqAb", IxSub)
		.params({ a: g.int8, b: g.int8 })
		.rule((r, p) => {
			const { row } = r.vars({ row: TrapGrid })
			return r.atom(TrapGrid, { a: p.a, b: p.b, d: row.d }).project({ total: r.count() })
		})

	const trapEqAbe = g
		.query("trapEqAbe", IxSub)
		.params({ a: g.int8, b: g.int8, e: g.int8 })
		.rule((r, p) => {
			const { row } = r.vars({ row: TrapGrid })
			return r.atom(TrapGrid, { a: p.a, b: p.b, d: row.d, e: p.e }).project({ total: r.count() })
		})

	const threeOrderBcDesc = g
		.query("threeOrderBcDesc", IxSub)
		.params({ a: g.int8 })
		.rule((r, p) => {
			const { row } = r.vars({ row: ThreeRevGrid })
			return r.atom(ThreeRevGrid, { a: p.a, b: row.b, c: row.c }).project({ b: row.b, c: row.c })
		})
		.orderBy((h) => [g.asc(h.b), g.desc(h.c)])

	const threeEqAbOrderCd = g
		.query("threeEqAbOrderCd", IxSub)
		.params({ a: g.int8, b: g.int8 })
		.rule((r, p) => {
			const { row } = r.vars({ row: ThreeRevGrid })
			return r
				.atom(ThreeRevGrid, { a: p.a, b: p.b, c: row.c, d: row.d })
				.project({ c: row.c, d: row.d })
		})
		.orderBy((h) => [g.asc(h.c), g.asc(h.d)])

	const threeEqAbc = g
		.query("threeEqAbc", IxSub)
		.params({ a: g.int8, b: g.int8, c: g.int8 })
		.rule((r, p) => {
			const { row } = r.vars({ row: ThreeRevGrid })
			return r
				.atom(ThreeRevGrid, { a: p.a, b: p.b, c: p.c, d: row.d })
				.project({ total: r.count() })
		})

	const reader = g.principal(
		"reader",
		IxSub,
		[],
		[
			subOrderBc,
			subCountAb,
			subUniqueCount,
			subUniqueOrder,
			revOrderBcDesc,
			revEqAbOrderCAsc,
			revEqAbOrderCDesc,
			revEqAbOrderCdMixed,
			dirPresOrder,
			dirPresEqAll,
			trapOrderBcd,
			trapEqAb,
			trapEqAbe,
			threeOrderBcDesc,
			threeEqAbOrderCd,
			threeEqAbc
		],
		[],
		[],
		[],
		[
			g.policy(SubGrid, g.allTuples),
			g.policy(RevGrid, g.allTuples),
			g.policy(DirPresGrid, g.allTuples),
			g.policy(TrapGrid, g.allTuples),
			g.policy(ThreeRevGrid, g.allTuples)
		],
		[],
		[]
	)
	const app = g.loginRole("app", IxSub, [reader], 4, 1_000)
	const module = `${root}.schema.ts`
	const described = descOf(checkoutRoot, [
		{ module, export: root, value: IxSub },
		{ module, export: "subUnique", value: subUnique },
		{ module, export: "subOrderBc", value: subOrderBc },
		{ module, export: "subCountAb", value: subCountAb },
		{ module, export: "subUniqueCount", value: subUniqueCount },
		{ module, export: "subUniqueOrder", value: subUniqueOrder },
		{ module, export: "revOrderBcDesc", value: revOrderBcDesc },
		{ module, export: "revEqAbOrderCAsc", value: revEqAbOrderCAsc },
		{ module, export: "revEqAbOrderCDesc", value: revEqAbOrderCDesc },
		{ module, export: "revEqAbOrderCdMixed", value: revEqAbOrderCdMixed },
		{ module, export: "dirPresOrder", value: dirPresOrder },
		{ module, export: "dirPresEqAll", value: dirPresEqAll },
		{ module, export: "trapOrderBcd", value: trapOrderBcd },
		{ module, export: "trapEqAb", value: trapEqAb },
		{ module, export: "trapEqAbe", value: trapEqAbe },
		{ module, export: "threeOrderBcDesc", value: threeOrderBcDesc },
		{ module, export: "threeEqAbOrderCd", value: threeEqAbOrderCd },
		{ module, export: "threeEqAbc", value: threeEqAbc },
		{ module, export: "reader", value: reader },
		{ module, export: "app", value: app }
	])
	assert.ok(described.kind === "described", "the index-subsumption schema is described")
	const [input] = described.inputs
	const written = encodeInput(defined(input, "one installation"))
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

/** First line index matching `predicate`, or `-1` when absent. */
const indexOfLine = (
	lines: ReadonlyArray<string>,
	predicate: (line: string) => boolean
): number => {
	for (let i = 0; i < lines.length; i += 1) {
		const line = lines[i]
		if (typeof line === "string" && predicate(line)) {
			return i
		}
	}
	return -1
}

/** Verifies every generated plan advice item matches, nothing is unadvised, and returns the EXPLAIN lines. */
const explainAdvised = (c: Pg.Client, label: string, text: string, advice: string) =>
	Effect.gen(function* () {
		yield* Effect.promise(() =>
			c.query({
				text: "SELECT pg_catalog.set_config('pg_plan_advice.advice', $1, false)",
				values: [advice]
			})
		)
		const explained = yield* Effect.promise(() =>
			c.query({
				text: `EXPLAIN (COSTS OFF, GENERIC_PLAN, PLAN_ADVICE) ${text}`,
				rowMode: "array"
			})
		)
		const lines = Arr.map(explained.rows, (r: ReadonlyArray<unknown>) => String(r[0]))
		const supplied = Arr.filter(lines, Str.includes("/*"))
		assert.ok(
			supplied.length > 0 || advice === "",
			`${label} is planned under its advice:\n${Arr.join(lines, "\n")}`
		)
		assert.ok(
			Arr.every(supplied, Str.includes("/* matched */")),
			`${label}: every advice item matched, none failed:\n${Arr.join(lines, "\n")}`
		)
		const generatedIdx = indexOfLine(lines, Str.includes("Generated Plan Advice"))
		assert.ok(generatedIdx >= 0, `${label}: PostgreSQL states the plan's advice`)
		const generatedText = Arr.join(Arr.map(Arr.drop(lines, generatedIdx + 1), Str.trim), " ")
		const planned = NO_GATHER.exec(generatedText)
		if (planned !== null && advice !== "") {
			const suppliedText = Arr.join(Arr.map(supplied, Str.trim), " ")
			const targets = Arr.filter(
				Str.split(" ")(defined(planned[1], "NO_GATHER targets")),
				(w) => w !== "" && w !== '"*RESULT*"'
			)
			assert.ok(
				Arr.every(targets, (w) => Str.includes(`NO_GATHER(${w})`)(suppliedText)),
				`${label}: nothing PostgreSQL planned is unadvised:\n${Arr.join(lines, "\n")}`
			)
		}
		return lines
	})

/** Executes a parameterized statement, returning each row's cells joined by `|`. */
const queryParams = (
	c: Pg.Client,
	sql: string,
	values: ReadonlyArray<string>
): Effect.Effect<ReadonlyArray<string>> =>
	Effect.map(
		Effect.promise(() => c.query({ text: sql, values: [...values], rowMode: "array" })),
		(r) => Arr.map(r.rows, (row: ReadonlyArray<unknown>) => Arr.join(Arr.map(row, String), "|"))
	)

/** Reads every B-tree index in schema `schemaName` from `pg_catalog.pg_index`. */
const catalogBtreeIndexes = (
	c: Pg.Client,
	schemaName: string
): Effect.Effect<ReadonlyArray<CatalogBtreeIndex>> =>
	Effect.map(
		Effect.promise(() =>
			c.query({
				text: `SELECT
					t.relname,
					ix.indisunique,
					ix.indpred IS NOT NULL,
					(
						SELECT string_agg(
							a.attname || ':' || CASE WHEN (ix.indoption[ord.n - 1] & 1) = 1 THEN 'desc' ELSE 'asc' END,
							',' ORDER BY ord.n
						)
						FROM unnest(ix.indkey::int2[]) WITH ORDINALITY AS ord(attnum, n)
						JOIN pg_catalog.pg_attribute AS a
							ON a.attrelid = t.oid AND a.attnum = ord.attnum
					)
				FROM pg_catalog.pg_index AS ix
				JOIN pg_catalog.pg_class AS t ON t.oid = ix.indrelid
				JOIN pg_catalog.pg_class AS i ON i.oid = ix.indexrelid
				JOIN pg_catalog.pg_namespace AS ns ON ns.oid = t.relnamespace
				JOIN pg_catalog.pg_am AS am ON am.oid = i.relam
				WHERE ns.nspname = $1 AND am.amname = 'btree'
				ORDER BY t.relname, ix.indisunique DESC, 4`,
				values: [schemaName],
				rowMode: "array"
			})
		),
		(res) =>
			Arr.map(res.rows, (row: ReadonlyArray<unknown>) => ({
				table: String(row[0]),
				unique: row[1] === "t",
				partial: row[2] === "t",
				cols: parseCatalogCols(String(row[3]))
			}))
	)

const runPostgresSubsumption = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const { dir, descs } = yield* projectOf(checkoutRoot, [[root, subsumptionInput(checkoutRoot)]])
		const config = `${dir}/grizzle.config.ts`
		const text = yield* fs.readFileString(config)
		yield* fs.writeFileString(config, Str.replace('planAdvice: "off"', 'planAdvice: "on"')(text))
		yield* installed(checkoutRoot, dir, descs, member, database)

		const admin = yield* client(member, database)
		yield* query(admin, "LOAD 'pg_plan_advice'")

		const allIndexes = yield* catalogBtreeIndexes(admin, root)
		assertNoLeftPrefixRedundancy("IxSub pg_catalog", allIndexes)

		const nonUniqueOf = (table: string): ReadonlyArray<string> =>
			Arr.map(
				Arr.filter(allIndexes, (ix) => ix.table === table && !ix.unique && !ix.partial),
				(ix) => formatCols(ix.cols)
			)

		assert.deepEqual(
			nonUniqueOf("SubGrid"),
			["a:asc,b:asc,c:asc"],
			"SubGrid merges (a ORDER BY b,c) + (a,b) into one index and adds none for UNIQUE(u1,u2) prefixes"
		)
		assert.deepEqual(
			nonUniqueOf("RevGrid"),
			["a:asc,b:asc,c:desc,d:asc"],
			"RevGrid merges forward and backward-scanned mixed-direction tails into one index"
		)
		assert.deepEqual(
			nonUniqueOf("DirPresGrid"),
			["a:asc,b:asc,c:desc,d:asc"],
			"DirPresGrid preserves c DESC when extended by equality on (a,b,c,d)"
		)
		assert.deepEqual(
			nonUniqueOf("TrapGrid"),
			["a:asc,b:asc,c:asc,d:asc", "a:asc,b:asc,e:asc"],
			"TrapGrid emits two minimal non-redundant indexes without a redundant (a,b) index"
		)
		assert.deepEqual(
			nonUniqueOf("ThreeRevGrid"),
			["a:asc,b:asc,c:desc,d:desc"],
			"ThreeRevGrid merges all three shapes into one single index"
		)

		yield* query(
			admin,
			`INSERT INTO "${root}"."SubGrid" (a, b, c, d, u1, u2) VALUES ${Arr.join(
				Arr.map(seedRows, (r) => `(${r.a}, ${r.b}, ${r.c}, ${r.d}, ${r.u1}, ${r.u2})`),
				", "
			)}`
		)
		yield* query(
			admin,
			`INSERT INTO "${root}"."RevGrid" (a, b, c, d) VALUES ${Arr.join(
				Arr.map(seedRows, (r) => `(${r.a}, ${r.b}, ${r.c}, ${r.d})`),
				", "
			)}`
		)
		yield* query(
			admin,
			`INSERT INTO "${root}"."DirPresGrid" (k, a, b, c, d) VALUES ${Arr.join(
				Arr.map(seedRows, (r, i) => `(${i + 1}, ${r.a}, ${r.b}, ${r.c}, ${r.d})`),
				", "
			)}`
		)
		yield* query(
			admin,
			`INSERT INTO "${root}"."TrapGrid" (a, b, c, d, e) VALUES ${Arr.join(
				Arr.map(seedRows, (r) => `(${r.a}, ${r.b}, ${r.c}, ${r.d}, ${r.e})`),
				", "
			)}`
		)
		yield* query(
			admin,
			`INSERT INTO "${root}"."ThreeRevGrid" (a, b, c, d) VALUES ${Arr.join(
				Arr.map(seedRows, (r) => `(${r.a}, ${r.b}, ${r.c}, ${r.d})`),
				", "
			)}`
		)

		const allReads: ReadonlyArray<string> = [
			"subOrderBc",
			"subCountAb",
			"subUniqueCount",
			"subUniqueOrder",
			"revOrderBcDesc",
			"revEqAbOrderCAsc",
			"revEqAbOrderCDesc",
			"revEqAbOrderCdMixed",
			"dirPresOrder",
			"dirPresEqAll",
			"trapOrderBcd",
			"trapEqAb",
			"trapEqAbe",
			"threeOrderBcDesc",
			"threeEqAbOrderCd",
			"threeEqAbc"
		]
		const read = yield* generatedReads(dir, `${root}.schema.g.js`, allReads, member, database)

		const noSortReads: ReadonlyArray<string> = [
			"subOrderBc",
			"subUniqueOrder",
			"revOrderBcDesc",
			"revEqAbOrderCAsc",
			"revEqAbOrderCDesc",
			"revEqAbOrderCdMixed",
			"dirPresOrder",
			"trapOrderBcd",
			"threeOrderBcDesc",
			"threeEqAbOrderCd"
		]
		const backwardReads: ReadonlyArray<string> = [
			"revEqAbOrderCAsc",
			"revEqAbOrderCdMixed",
			"threeEqAbOrderCd"
		]

		for (const name of allReads) {
			const stmt = read(name).statement
			const lines = yield* explainAdvised(admin, name, stmt.text, stmt.advice)
			const planOnly = Arr.takeWhile(lines, (l) => !Str.includes("Supplied Plan Advice")(l))
			if (Arr.contains(noSortReads, name)) {
				assert.ok(
					!Arr.some(planOnly, Str.includes("Sort")),
					`${name} delivers its order without a Sort node:\n${Arr.join(lines, "\n")}`
				)
			}
			if (Arr.contains(backwardReads, name)) {
				assert.ok(
					Arr.some(planOnly, Str.includes("Backward")),
					`${name} scans the shared descending-tail index backward:\n${Arr.join(lines, "\n")}`
				)
			}
		}

		const gotSubOrder = yield* queryParams(admin, read("subOrderBc").statement.text, ["1"])
		const expSubOrder = Arr.dedupe(
			Arr.map(
				Arr.filter(seedRows, (r) => r.a === 1).sort((x, y) =>
					x.b !== y.b ? x.b - y.b : x.c - y.c
				),
				(r) => `${r.b}|${r.c}`
			)
		)
		assert.deepEqual(gotSubOrder, expSubOrder, "subOrderBc returns distinct (b, c) in ASC order")

		const gotSubCount = yield* queryParams(admin, read("subCountAb").statement.text, ["1", "10"])
		const expSubCount = [String(Arr.filter(seedRows, (r) => r.a === 1 && r.b === 10).length)]
		assert.deepEqual(
			gotSubCount,
			expSubCount,
			"subCountAb counts rows via the merged (a,b,c) index"
		)

		const gotRevCAsc = yield* queryParams(admin, read("revEqAbOrderCAsc").statement.text, [
			"1",
			"10"
		])
		const expRevCAsc = Arr.dedupe(
			Arr.map(
				Arr.filter(seedRows, (r) => r.a === 1 && r.b === 10).sort((x, y) => x.c - y.c),
				(r) => String(r.c)
			)
		)
		assert.deepEqual(
			gotRevCAsc,
			expRevCAsc,
			"revEqAbOrderCAsc returns distinct c in ascending order via Index Scan Backward"
		)

		const gotRevCdMixed = yield* queryParams(admin, read("revEqAbOrderCdMixed").statement.text, [
			"1",
			"10"
		])
		const expRevCdMixed = Arr.map(
			Arr.filter(seedRows, (r) => r.a === 1 && r.b === 10).sort((x, y) =>
				x.c !== y.c ? x.c - y.c : y.d - x.d
			),
			(r) => `${r.c}|${r.d}`
		)
		assert.deepEqual(
			gotRevCdMixed,
			expRevCdMixed,
			"revEqAbOrderCdMixed returns exact rows in (c ASC, d DESC) order via Index Scan Backward"
		)

		const gotThreeCd = yield* queryParams(admin, read("threeEqAbOrderCd").statement.text, [
			"1",
			"10"
		])
		const expThreeCd = Arr.map(
			Arr.filter(seedRows, (r) => r.a === 1 && r.b === 10).sort((x, y) =>
				x.c !== y.c ? x.c - y.c : x.d - y.d
			),
			(r) => `${r.c}|${r.d}`
		)
		assert.deepEqual(
			gotThreeCd,
			expThreeCd,
			"threeEqAbOrderCd returns exact rows in (c ASC, d ASC) order via Index Scan Backward"
		)
	})

const scenarioNames: readonly [string] = [
	"order-subsumes-eq, reverse-scan tail, direction preservation, non-transitive trap, and three-shape reverse merge"
]

/** Single-generation index subsumption and backward-scanned mixed-direction tails on PostgreSQL 19. */
export const singleGenerationIndexSubsumptionOnPostgres = property.exhaust(
	finite((source) => source.draw(element(scenarioNames))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						yield* runPostgresSubsumption(checkoutRoot, clone.member, clone.name).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, root))
						)
					})
				),
		oracle: {
			kind: "second-implementation",
			name: "PostgreSQL 19 pg_catalog.pg_index, EXPLAIN (COSTS OFF, GENERIC_PLAN, PLAN_ADVICE), and JavaScript row evaluation"
		},
		box: "five tables exercising Round-1 order/equality subsumption, backward-scanned reverse tails, direction preservation, and non-transitive traps",
		kept: [],
		kills: []
	}
)

type ColKey = "a" | "b" | "c" | "d"

interface OrderTermSpec {
	readonly col: ColKey
	readonly desc: boolean
}

interface DrawnQuerySpec {
	readonly eqCols: ReadonlyArray<ColKey>
	readonly orderCols: ReadonlyArray<OrderTermSpec>
}

interface DrawnSchemaSpec {
	readonly hasUniqueBc: boolean
	readonly queries: ReadonlyArray<DrawnQuerySpec>
}

const colKeys: readonly [ColKey, ColKey, ColKey, ColKey] = ["a", "b", "c", "d"]

/** Draws one valid keyed or top-N ordered query shape over `(a, b, c, d)`. */
const querySpecGen: Gen<DrawnQuerySpec> = (source) => {
	const eqCols: Array<ColKey> = []
	for (const k of colKeys) {
		if (source.draw(boolean)) {
			eqCols.push(k)
		}
	}
	const remaining = Arr.filter(colKeys, (k) => !Arr.contains(eqCols, k))
	const minOrder = eqCols.length === 0 ? 1 : 0
	const maxOrder = Math.min(3, remaining.length)
	const orderCount = maxOrder >= minOrder ? source.draw(int(minOrder, maxOrder)) : 0
	const pool: Array<ColKey> = [...remaining]
	const orderCols: Array<OrderTermSpec> = []
	for (let i = 0; i < orderCount; i += 1) {
		const idx = source.draw(int(0, pool.length - 1))
		const picked = defined(pool[idx], "picked order column")
		pool.splice(idx, 1)
		orderCols.push({ col: picked, desc: source.draw(boolean) })
	}
	return { eqCols, orderCols }
}

/** Draws a multi-query single-generation schema over `Item(id, a, b, c, d)` with optional `UNIQUE(b, c)`. */
const schemaSpecGen: Gen<DrawnSchemaSpec> = (source) => ({
	hasUniqueBc: source.draw(boolean),
	queries: source.draw(array(querySpecGen, { min: 2, max: 5 }))
})

/** Parses a comma-separated SQL column list from migration DDL into structured `(col, desc)` specs. */
const parseDdlCols = (colsText: string): ReadonlyArray<IndexColSpec> =>
	Arr.map(Str.split(colsText, ","), (raw) => {
		const trimmed = Str.trim(raw)
		const parsed = QUOTED_COL.exec(trimmed)
		assert.ok(parsed !== null, `DDL column entry parses: ${trimmed}`)
		return {
			col: defined(parsed[1], `column name in ${trimmed}`),
			desc: parsed[2] !== undefined
		}
	})

/** Extracts all non-partial B-tree indexes (PK, UNIQUE, and CREATE INDEX) for `"IxProp"."Item"` from single-generation DDL. */
const parseMigrationBtreeIndexes = (ddl: string): ReadonlyArray<CatalogBtreeIndex> => {
	const out: Array<CatalogBtreeIndex> = []
	const itemTableStmt = Arr.findFirst(Str.split(ddl, "\n"), (line) =>
		Str.includes('CREATE TABLE "IxProp"."Item"')(line)
	)
	if (itemTableStmt._tag === "Some") {
		for (const m of Str.matchAll(PRIMARY_KEY_COLS)(itemTableStmt.value)) {
			out.push({
				table: "Item",
				unique: true,
				partial: false,
				cols: parseDdlCols(defined(m[1], "PK cols"))
			})
		}
		for (const m of Str.matchAll(UNIQUE_CONSTRAINT_COLS)(itemTableStmt.value)) {
			out.push({
				table: "Item",
				unique: true,
				partial: false,
				cols: parseDdlCols(defined(m[1], "UNIQUE cols"))
			})
		}
	}
	for (const m of Str.matchAll(CREATE_BTREE_INDEX)(ddl)) {
		out.push({
			table: "Item",
			unique: m[1] !== undefined,
			partial: m[3] !== undefined,
			cols: parseDdlCols(defined(m[2], "index cols"))
		})
	}
	return out
}

/** Compiles one drawn `DrawnSchemaSpec` into its canonical compile input text. */
const drawnSchemaInput = (checkoutRoot: string, spec: DrawnSchemaSpec): string => {
	const Item = g.relation(
		"Item",
		{ id: g.int8, a: g.int8, b: g.int8, c: g.int8, d: g.int8 },
		(t) => [t.id]
	)
	const uniqueBc = g.key(
		"ItemBc",
		g.hidden,
		g.on(Item, (t) => [t.b, t.c])
	)
	const IxProp = g.schema(exploreRoot, [Item], spec.hasUniqueBc ? [uniqueBc] : [])

	const buildOne = (qSpec: DrawnQuerySpec, idx: number) => {
		const name = `q${String(idx)}`
		const base = (() => {
			const [e0, e1, e2, e3] = qSpec.eqCols
			if (e0 === undefined) {
				return g.query(name, IxProp).rule((r) => {
					const { row } = r.vars({ row: Item })
					return r
						.atom(Item, { id: row.id, a: row.a, b: row.b, c: row.c, d: row.d })
						.project({ id: row.id, a: row.a, b: row.b, c: row.c, d: row.d })
				})
			}
			if (e1 === undefined) {
				return g
					.query(name, IxProp)
					.params({ p0: g.int8 })
					.rule((r, p) => {
						const { row } = r.vars({ row: Item })
						const col = (k: ColKey) =>
							k === "a" ? row.a : k === "b" ? row.b : k === "c" ? row.c : row.d
						return r
							.atom(Item, { id: row.id, a: row.a, b: row.b, c: row.c, d: row.d })
							.select(g.eq(col(e0), p.p0))
							.project({ id: row.id, a: row.a, b: row.b, c: row.c, d: row.d })
					})
			}
			if (e2 === undefined) {
				return g
					.query(name, IxProp)
					.params({ p0: g.int8, p1: g.int8 })
					.rule((r, p) => {
						const { row } = r.vars({ row: Item })
						const col = (k: ColKey) =>
							k === "a" ? row.a : k === "b" ? row.b : k === "c" ? row.c : row.d
						return r
							.atom(Item, { id: row.id, a: row.a, b: row.b, c: row.c, d: row.d })
							.select(g.eq(col(e0), p.p0))
							.select(g.eq(col(e1), p.p1))
							.project({ id: row.id, a: row.a, b: row.b, c: row.c, d: row.d })
					})
			}
			if (e3 === undefined) {
				return g
					.query(name, IxProp)
					.params({ p0: g.int8, p1: g.int8, p2: g.int8 })
					.rule((r, p) => {
						const { row } = r.vars({ row: Item })
						const col = (k: ColKey) =>
							k === "a" ? row.a : k === "b" ? row.b : k === "c" ? row.c : row.d
						return r
							.atom(Item, { id: row.id, a: row.a, b: row.b, c: row.c, d: row.d })
							.select(g.eq(col(e0), p.p0))
							.select(g.eq(col(e1), p.p1))
							.select(g.eq(col(e2), p.p2))
							.project({ id: row.id, a: row.a, b: row.b, c: row.c, d: row.d })
					})
			}
			return g
				.query(name, IxProp)
				.params({ p0: g.int8, p1: g.int8, p2: g.int8, p3: g.int8 })
				.rule((r, p) => {
					const { row } = r.vars({ row: Item })
					const col = (k: ColKey) =>
						k === "a" ? row.a : k === "b" ? row.b : k === "c" ? row.c : row.d
					return r
						.atom(Item, { id: row.id, a: row.a, b: row.b, c: row.c, d: row.d })
						.select(g.eq(col(e0), p.p0))
						.select(g.eq(col(e1), p.p1))
						.select(g.eq(col(e2), p.p2))
						.select(g.eq(col(e3), p.p3))
						.project({ id: row.id, a: row.a, b: row.b, c: row.c, d: row.d })
				})
		})()
		const [firstOrd, ...restOrd] = qSpec.orderCols
		if (firstOrd === undefined) {
			return base
		}
		const ordered = base.orderBy((h) => {
			const toTerm = (ord: OrderTermSpec) => {
				const col = ord.col === "a" ? h.a : ord.col === "b" ? h.b : ord.col === "c" ? h.c : h.d
				return ord.desc ? g.desc(col) : g.asc(col)
			}
			return [toTerm(firstOrd), ...Arr.map(restOrd, toTerm)]
		})
		return qSpec.eqCols.length === 0 ? ordered.take(5) : ordered
	}

	const queries = Arr.map(spec.queries, buildOne)

	const reader = g.principal(
		"reader",
		IxProp,
		[],
		queries,
		[],
		[],
		[],
		[g.policy(Item, g.allTuples)],
		[],
		[]
	)
	const app = g.loginRole("app", IxProp, [reader], 4, 1_000)
	const module = `${exploreRoot}.schema.ts`
	const described = descOf(checkoutRoot, [
		{ module, export: exploreRoot, value: IxProp },
		...(spec.hasUniqueBc ? [{ module, export: "uniqueBc", value: uniqueBc }] : []),
		...Arr.map(queries, (q, idx) => ({ module, export: `q${String(idx)}`, value: q })),
		{ module, export: "reader", value: reader },
		{ module, export: "app", value: app }
	])
	assert.ok(described.kind === "described", "drawn schema is described")
	const [input] = described.inputs
	const written = encodeInput(defined(input, "one installation"))
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

type ExploreSituation =
	| "mixed order directions"
	| "composite unique key"
	| "multiple non-unique indexes"
	| "merged into one index"

/**
 * Search window size for `noSingleGenerationEmitsLeftPrefixRedundantBtreeIndex`: constant across widths so one seed
 * draws the same cases at any worker count, split across `exploreBatches` concurrent batch-scoped resident engines.
 *
 * @limitKind derived
 * @owner single-generation B-tree index subsumption search (test/pg/plan/index-subsumption.test.ts)
 * @unit cases per search window
 * @scope `property.batched` window for `noSingleGenerationEmitsLeftPrefixRedundantBtreeIndex`
 * @derivation 4 batches x 16 cases = 64 amortizes one ~180 ms Chez Scheme boot to ~11 ms/case while keeping each
 *   batch's clean exit-0 check inside its own verdict
 */
const exploreBatchWindow = 64

/**
 * Parallel batch count per search window for `noSingleGenerationEmitsLeftPrefixRedundantBtreeIndex`.
 *
 * @limitKind derived
 * @owner single-generation B-tree index subsumption search (test/pg/plan/index-subsumption.test.ts)
 * @unit evaluations per window
 * @scope `property.batched` batching for `noSingleGenerationEmitsLeftPrefixRedundantBtreeIndex`
 * @derivation `64 / 4 = 16` cases per batch runs 4 resident `grizzle-compile` instances concurrently per window
 */
const exploreBatches = 4

/** No single-generation compile over generated multi-query schemas emits a left-prefix redundant B-tree index. */
export const noSingleGenerationEmitsLeftPrefixRedundantBtreeIndex = property.batched(
	schemaSpecGen,
	{
		needs: { checkout: Checkout.dir },
		situations: [
			"mixed order directions",
			"composite unique key",
			"multiple non-unique indexes",
			"merged into one index"
		] satisfies ReadonlyArray<Reached<ExploreSituation>>,
		window: exploreBatchWindow,
		batches: exploreBatches,
		checkAll:
			({ checkout }) =>
			(cases) =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const resident = yield* openResidentEngine(
							`${checkoutRoot}/compiler/build/exec/grizzle-compile`,
							[]
						)
						const verdicts: Array<Effect.Effect<void>> = []
						for (const [spec, c] of cases) {
							const input = drawnSchemaInput(checkoutRoot, spec)
							const request = requestLine({
								kind: "migrateNew",
								installations: [
									{
										installed: {
											input,
											history: { kind: "fresh" },
											planAdvice: "off",
											installer: "bootstrapSuperuser"
										},
										folder: "1_init",
										retirePredecessor: { kind: "none" },
										steps: []
									}
								],
								authorization: { contract: false, renames: [], drops: [], fills: [], reshapes: [] }
							})
							const answer = yield* resident.exchange(request)
							verdicts.push(
								Effect.sync(() => {
									if (spec.hasUniqueBc) {
										c.note("composite unique key")
									}
									if (
										Arr.some(
											spec.queries,
											(q) =>
												Arr.some(q.orderCols, (o) => o.desc) &&
												Arr.some(q.orderCols, (o) => !o.desc)
										)
									) {
										c.note("mixed order directions")
									}
									assert.equal(
										answer.kind,
										"migrations",
										"drawn schema compiles cleanly in one generation"
									)
									if (answer.kind !== "migrations") {
										return
									}
									const [draft] = answer.migrations
									const change = defined(draft, "one installation draft").change
									assert.equal(change.kind, "folder", "fresh installation emits a migration folder")
									if (change.kind !== "folder") {
										return
									}
									const ddl = Arr.join(
										Arr.map(change.files, (f) => f.text),
										"\n"
									)
									const indexes = parseMigrationBtreeIndexes(ddl)
									const nonUnique = Arr.filter(indexes, (ix) => !ix.unique && !ix.partial)
									if (nonUnique.length === 1) {
										c.note("merged into one index")
									}
									if (nonUnique.length >= 2) {
										c.note("multiple non-unique indexes")
									}
									assertNoLeftPrefixRedundancy("drawn single-generation schema", indexes)
								})
							)
						}
						return verdicts
					})
				),
		oracle: {
			kind: "specification",
			name: "no non-unique B-tree index in single-generation DDL is a forward or reversed left-prefix of another B-tree index on the same table"
		},
		kept: [],
		kills: []
	}
)
