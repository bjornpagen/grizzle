/** What the properties of sql.test.ts read: its spaces, models and helpers. */

import { assert } from "@bjornpagen/testing/assert"
import {
	aimed,
	type Aimed,
	constant,
	type Gen,
	map,
	steeredAt,
	type Steered
} from "@bjornpagen/testing/gen"
import { regex } from "arkregex"
import { Array as Arr, Record } from "effect"
import type {
	Cte,
	Delete,
	Expr,
	FromItem,
	FromSource,
	Insert,
	Merge,
	Select,
	SetCore,
	SqlStatement,
	Target,
	Update
} from "#compiler/sql/ast.ts"
import {
	arrays,
	asc,
	binary,
	call,
	col,
	core,
	countStar,
	cteRefAs,
	derived,
	desc,
	distinctCore,
	distinctOnCore,
	eq,
	exists,
	grouped,
	join,
	lit,
	mapTargets,
	objectName,
	param,
	positionalValue,
	provedCore,
	rowCount,
	select,
	subquery,
	table,
	target,
	targetAs,
	types,
	windowOf
} from "#compiler/sql/build.ts"
import { assignments, ungenerated } from "#compiler/sql/generation.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { identityHooks, transformStatement } from "#compiler/sql/transform.ts"
import { writtenCorrelated } from "#compiler/sql/written.ts"
import { featureCount, type ShapeFeature, shapeOf } from "#test/support/kernel/shape.ts"
import {
	noHoles,
	oneHole,
	type SelectFeature,
	selectGen,
	selectUnder,
	type SqlCatalog,
	statementGen,
	type StatementKind,
	statementOfKind
} from "#test/support/kernel/sqlgen.ts"
import {
	auditStatementViolations,
	auditTextViolations,
	guardedTermsOf
} from "#test/support/oracle/verify/sql.ts"
import { derivedAs } from "#test/support/sql.ts"

const catalog: SqlCatalog = [
	{
		schema: "kernel",
		name: "task",
		columns: [
			{ name: "id", type: "bigint" },
			{ name: "title", type: "text" },
			{ name: "done", type: "boolean" }
		]
	},
	{
		schema: "kernel",
		name: "note",
		columns: [
			{ name: "id", type: "bigint" },
			{ name: "weight", type: "numeric" },
			{ name: "rank", type: "integer" }
		]
	}
]

/**
 * The catalog of the statement generator: a table's first column is its key. Its names are words SQL reserves and
 * spellings only quoting keeps names, so the text audit must tell them from SQL.
 */
const statementCatalog: SqlCatalog = [
	{
		schema: "kernel",
		name: "order",
		columns: [
			{ name: "id", type: "bigint" },
			{ name: "select", type: "text" },
			{ name: "is null", type: "boolean" },
			{ name: "amount", type: "numeric" }
		]
	},
	{
		schema: "kernel",
		name: "line item",
		columns: [
			{ name: "id", type: "bigint" },
			{ name: "order", type: "bigint" },
			{ name: "rank", type: "integer" },
			{ name: 'say "hi"', type: "text" }
		]
	},
	{ schema: "kernel", name: "tag", columns: [{ name: "label", type: "text" }] }
]

/** Both audits admit the statement: the statement audit over its AST, the text audit over its print. */
export const admitted = (statement: SqlStatement): void => {
	const found = Arr.map(
		auditStatementViolations(statement),
		(v) => `${v.rule} at ${v.where}: ${v.detail}`
	)
	const text = printStatement(statement)
	assert.deepEqual(found, [], text)
	assert.deepEqual(
		Arr.map(
			auditTextViolations(text, guardedTermsOf(statement)),
			(v) => `${v.rule} at ${v.where}: ${v.detail}`
		),
		[],
		text
	)
}

/** What a generated statement notes: its kind, and its shape's features. */
export type AuditedStatementFeature = ShapeFeature | `statement ${SqlStatement["kind"]}`

/** The forms the statement generator must reach: every statement kind, and the constructs each audit rule watches. */
const requiredStatementFeatures = [
	"statement select",
	"statement insert",
	"statement update",
	"statement delete",
	"statement merge",
	"with",
	"with recursive",
	"cte materialized",
	"cte insert",
	"cte update",
	"cte delete",
	"cte merge",
	"from derived",
	"from values",
	"from arrays",
	"from cte",
	"lateral",
	"join",
	"cross join",
	"group by",
	"having",
	"distinct",
	"distinct on",
	"order by",
	"limit param",
	"limit literal",
	"union",
	"union all",
	"intersect",
	"except",
	"exists",
	"scalar subquery",
	"in list",
	"between",
	"case",
	"count(*)",
	"aggregate sum",
	"aggregate mode",
	"window row_number",
	"window lead",
	"derived of no column",
	"function of no column",
	"arrays of no column",
	"cte of no column",
	"core of no target",
	"insert of no column"
] as const satisfies Arr.NonEmptyReadonlyArray<AuditedStatementFeature>

/** A situation of the statement-audit property: a statement kind, or a construct an audit rule watches. */
type StatementSituation = (typeof requiredStatementFeatures)[number]

/** An alias r<n> or c<n> renamed r<n+100> or c<n+100>; any other name as it is. */
const bump = (name: string): string => {
	const [, letter, n] = regex("^([rc])(\\d+)$").exec(name) ?? []
	return letter === undefined || n === undefined ? name : `${letter}${Number(n) + 100}`
}

/** Every relation alias r<n> renamed r<n+100> and every column alias c<n> renamed c<n+100>: the same query. */
export const renamed = (statement: SqlStatement): SqlStatement =>
	transformStatement(statement, {
		...identityHooks,
		expr: (e) =>
			e.kind === "column" && e.table !== undefined ? { ...e, table: bump(e.table) } : e,
		fromSource: (item) => (item.kind === "table" ? { ...item, alias: bump(item.alias) } : item),
		core: (c) =>
			mapTargets(c, (t) =>
				t.name.kind === "derived" ? t : { ...t, name: { kind: "as", alias: bump(t.name.alias) } }
			)
	})

/**
 * The root hole's domain: its variants are the walk's first rewrites, of kind "statement" at site 0, each exactly
 * the variant, and no other site is of that kind.
 */
export const rootHoleFirst = (statement: SqlStatement): void => {
	const variant: SqlStatement = { kind: "commit" }
	const marker = lit.int(424243, types.integer)
	const rewrites = oneHole(statement, {
		...noHoles,
		statement: () => [variant],
		expr: (e) => (e.kind === "literal" ? [marker] : [])
	})
	const [first, ...rest] = rewrites
	assert.ok(first !== undefined, "the root hole gives a rewrite")
	assert.deepEqual([first.kind, first.site], ["statement", 0])
	assert.equal(first.statement, variant)
	assert.equal(Arr.filter(rest, (r) => r.kind === "statement").length, 0)
}

/** The values an object holds, and every object a value reaches. */
const childrenOf = (o: object): ReadonlyArray<unknown> => Record.values(o)
const reachable = (root: unknown): ReadonlySet<object> => {
	const seen = new Set<object>()
	const walk = (value: unknown): void => {
		if (typeof value !== "object" || value === null || seen.has(value)) {
			return
		}
		seen.add(value)
		for (const child of childrenOf(value)) {
			walk(child)
		}
	}
	walk(root)
	return seen
}

/**
 * The one-hole walker's locality over a query: one rewrite per literal, each holding the marker at exactly one site and
 * the query's relations, and rebuilding only the path from the root to its site, sharing every other node.
 */
export const oneSiteEach = (query: SqlStatement, marker: Expr): number => {
	let literals = 0
	transformStatement(query, {
		...identityHooks,
		expr: (e) => {
			if (e.kind === "literal") {
				literals++
			}
			return e
		}
	})
	const rewrites = oneHole(query, {
		...noHoles,
		expr: (e) => (e.kind === "literal" ? [marker] : [])
	})
	assert.equal(rewrites.length, literals)
	for (const rewrite of rewrites) {
		let markers = 0
		transformStatement(rewrite.statement, {
			...identityHooks,
			expr: (e) => {
				if (e === marker) {
					markers++
				}
				return e
			}
		})
		assert.equal(markers, 1, `rewrite of site ${rewrite.site}`)
		assert.equal(
			featureCount(shapeOf(rewrite.statement), "from table"),
			featureCount(shapeOf(query), "from table")
		)
		/**
		 * The objects the rewrite holds that neither the query nor the marker held form one chain: the path
		 * from the root to the site, each holding at most one other new object.
		 */
		const held = new Set([...reachable(query), ...reachable(marker)])
		const fresh = new Set(Arr.filter([...reachable(rewrite.statement)], (o) => !held.has(o)))
		for (const o of fresh) {
			assert.ok(
				Arr.filter(
					childrenOf(o),
					(child) => typeof child === "object" && child !== null && fresh.has(child)
				).length <= 1,
				`rewrite of site ${rewrite.site} rebuilds beside its path`
			)
		}
	}
	return rewrites.length
}

/** The literal the one-hole walker's locality property writes at each site. */
export const marker: Expr = lit.int(424242, types.integer)

/** The clauses the query property requires of the query generator. */
const clauseSituations = [
	"from table",
	"join",
	"union all",
	"distinct",
	"order by",
	"limit param",
	"count(*)"
] as const satisfies ReadonlyArray<ShapeFeature>

type Clause = (typeof clauseSituations)[number]

/**
 * A query over the catalog under the swarm that turns `feature` alone on, at full weight: a feature on appears wherever
 * it could.
 */
const queryWith = (feature: SelectFeature): Gen<Select> => selectUnder(catalog, onlySwarms[feature])

/** The swarm of each query feature that turns it alone on. */
const onlySwarms: { readonly [F in SelectFeature]: { readonly [G in F]: 3 } } = {
	where: { where: 3 },
	param: { param: 3 },
	literal: { literal: 3 },
	join: { join: 3 },
	"order by": { "order by": 3 },
	limit: { limit: 3 },
	distinct: { distinct: 3 },
	count: { count: 3 },
	"union all": { "union all": 3 }
}

/**
 * A query ordered by its first target, wherever its ORDER BY drew no item: the query generator orders by targets only,
 * so the order is one it could draw.
 */
const ordered = (query: Select): Select => {
	const [first] = query.body.kind === "core" ? query.body.targets : []
	return query.orderBy.length > 0 || first === undefined
		? query
		: { ...query, orderBy: [asc(first.expr)] }
}

/**
 * A query reaching `clause` on every draw: every query reads a table, a join's swarm joins its arm to a second, a union
 * all's swarm makes its body two arms, distinct's makes a core of targets distinct, a limit's bounds it by a parameter
 * and a count's targets count(*); an ORDER BY's swarm orders the query, by its first target where it drew no item.
 */
const clauseAim = (clause: Clause): Gen<Select> => {
	switch (clause) {
		case "from table":
			return selectUnder(catalog, {})
		case "join":
			return queryWith("join")
		case "union all":
			return queryWith("union all")
		case "distinct":
			return queryWith("distinct")
		case "order by":
			return map(queryWith("order by"), ordered)
		case "limit param":
			return queryWith("limit")
		case "count(*)":
			return queryWith("count")
	}
}

/**
 * The query property's space: generated queries, and a steered case whose turn aims at a pending situation drawn at it
 * (clauseAim), so the steered phase reaches every situation in at most as many cases as there are.
 */
export const clauseSpace: Aimed<Select, Clause> = aimed(selectGen(catalog), {
	"from table": clauseAim("from table"),
	join: clauseAim("join"),
	"union all": clauseAim("union all"),
	distinct: clauseAim("distinct"),
	"order by": clauseAim("order by"),
	"limit param": clauseAim("limit param"),
	"count(*)": clauseAim("count(*)")
})

/**
 * The renaming property's space: generated queries, and aimed at its one situation a query of no swarm, which reads a
 * table under an alias.
 */
export const renamingSpace: Aimed<Select, "a relation alias renamed"> = aimed(selectGen(catalog), {
	"a relation alias renamed": selectUnder(catalog, {})
})

/**
 * The one-hole property's space: generated queries, and aimed at its one situation a joined query, whose join holds the
 * literal true as its condition.
 */
export const literalSpace: Aimed<Select, "a literal rewritten"> = aimed(selectGen(catalog), {
	"a literal rewritten": queryWith("join")
})

/** The statement kinds the root-hole property requires. */
const statementKinds = [
	"select",
	"insert",
	"update",
	"delete",
	"merge"
] as const satisfies ReadonlyArray<StatementKind>

export const kindSituations = Arr.map(statementKinds, (kind) => `statement ${kind}` as const)

/**
 * The root-hole property's space: generated statements, and a steered case whose turn aims at a pending statement kind
 * drawn as a statement of it (sqlgen.ts statementOfKind), so the steered phase reaches every situation in at most as
 * many cases as there are.
 */
export const kindSpace: Steered<SqlStatement, AuditedStatementFeature> = steeredAt(
	statementGen(statementCatalog),
	{
		"statement select": statementOfKind(statementCatalog, "select"),
		"statement insert": statementOfKind(statementCatalog, "insert"),
		"statement update": statementOfKind(statementCatalog, "update"),
		"statement delete": statementOfKind(statementCatalog, "delete"),
		"statement merge": statementOfKind(statementCatalog, "merge")
	}
)

/** A column of the statement catalog read under its alias. */
const at = (alias: string, column: string): Expr => col(alias, column)

/** `kernel."<name>" AS <alias>`, a table of the statement catalog. */
const kernelTable = (name: "order" | "line item" | "tag", alias: string): FromSource =>
	table("kernel", name, alias)

/** A literal of bigint, as LIMIT and OFFSET take. */
const bigintOf = (n: number): Expr => lit.int(n, types.bigint)

/** The unit query, `SELECT` of no target and no FROM: one row of no column. */
const unitQuery: Select = select(provedCore("oneRow", [], [], []))

/** `SELECT r1.label AS c1 FROM kernel.tag AS r1`, each label once: tag's one column is its key. */
const tagLabels = (alias: string): SetCore =>
	provedCore("keyed", [targetAs(at(alias, "label"), "c1")], [kernelTable("tag", alias)], [])

/** A query of tag's labels with the clauses `more` states. */
const labelsWith = (more: Partial<Select>): Select => ({ ...select(tagLabels("r1")), ...more })

/** A DELETE from tag of every row `where` holds, reading `using` too. */
const deleteTag = (where: Expr | undefined, using: ReadonlyArray<FromItem>): Delete => ({
	kind: "delete",
	with: { kind: "none" },
	table: objectName("kernel", "tag"),
	alias: "r1",
	using,
	where: where === undefined ? [] : [where],
	returning: []
})

/** The unit query's INSERT into tag: INSERT ... SELECT of no column, every column its default. */
const insertDefaults = (alias: string, returning: ReadonlyArray<Target>): Insert => ({
	kind: "insert",
	with: { kind: "none" },
	table: objectName("kernel", "tag"),
	alias: { kind: "as", name: alias },
	onConflict: { kind: "none" },
	returning,
	columns: [],
	source: { kind: "query", query: unitQuery }
})

/** `UPDATE kernel."line item" AS <alias> SET "order" = <alias>."order"`, a row's key unchanged. */
const updateLineItems = (alias: string, returning: ReadonlyArray<Target>): Update => ({
	kind: "update",
	with: { kind: "none" },
	table: objectName("kernel", "line item"),
	alias,
	set: assignments(ungenerated, alias, [{ column: "order", value: at(alias, "order") }]),
	from: [],
	where: [],
	returning,
	region: { kind: "rows", of: "every line item" }
})

/** A MERGE of tag into itself on its label, deleting each matched row. */
const mergeTag = (returning: ReadonlyArray<Target>): Merge => ({
	kind: "merge",
	with: { kind: "none" },
	table: objectName("kernel", "tag"),
	alias: "r1",
	using: kernelTable("tag", "r2"),
	on: eq(at("r1", "label"), at("r2", "label")),
	whens: [{ match: "MATCHED", condition: [], action: { kind: "delete" } }],
	returning,
	region: { kind: "rows", of: "every tag" }
})

/** A query of tag's labels under a WITH of the one CTE `r9` (`recursive` as stated), the CTE read as r8. */
const readingCte = (body: Cte["query"], materialized: Cte["materialized"]): Select => ({
	...select(provedCore("certified", [targetAs(at("r8", "c1"), "c1")], [cteRefAs("r9", "r8")], [])),
	with: { kind: "ctes", recursive: false, ctes: [{ name: "r9", materialized, query: body }] }
})

/** A two-armed set operation of tag's labels and order's texts, each arm a set. */
const setOf = (op: "UNION" | "INTERSECT" | "EXCEPT"): Select =>
	select({
		kind: "setOp",
		op,
		arms: [
			tagLabels("r1"),
			provedCore("certified", [target(at("r2", "select"))], [kernelTable("order", "r2")], [])
		]
	})

/** tag's labels, each with the value `expr` computes over its row. */
const labelsBeside = (expr: Expr): Select =>
	select(
		provedCore(
			"certified",
			[targetAs(at("r1", "label"), "c1"), targetAs(expr, "c2")],
			[kernelTable("tag", "r1")],
			[]
		)
	)

/** A text literal of tag's label type. */
const text = (value: string): Expr => lit.text(value, types.text)

/** The recursive CTE counting 1, 2, 3: its seed and its step, the step bounded by a comparison. */
const countingCte: Select = {
	...select(provedCore("certified", [targetAs(at("r3", "c1"), "c1")], [cteRefAs("r1", "r3")], [])),
	with: {
		kind: "ctes",
		recursive: true,
		ctes: [
			{
				name: "r1",
				materialized: "planner",
				query: select({
					kind: "setOp",
					op: "UNION",
					arms: [
						provedCore("oneRow", [targetAs(bigintOf(1), "c1")], [], []),
						provedCore(
							"certified",
							[targetAs(binary("+", at("r2", "c1"), bigintOf(1)), "c1")],
							[cteRefAs("r1", "r2")],
							[binary("<", at("r2", "c1"), bigintOf(3))]
						)
					]
				})
			}
		]
	}
}

/** A query of a value under a WITH of one CTE of no column, the unit query, read as r2. */
const cteOfNoColumn: Select = {
	...select(distinctCore([targetAs(lit.bool(true), "c1")], [cteRefAs("r1", "r2")], [])),
	with: {
		kind: "ctes",
		recursive: false,
		ctes: [{ name: "r1", materialized: "planner", query: unitQuery }]
	}
}

/**
 * One statement for each situation of the statement-audit property, built from sql/build.ts's constructors to hold the
 * construct its situation names: a record over the situations, so a situation with no statement does not compile, and
 * each reaches its situation on every draw, as the shape (test/support/kernel/shape.ts) reads it.
 */
const builtStatements: { readonly [S in StatementSituation]: SqlStatement } = {
	"statement select": labelsWith({}),
	"statement insert": insertDefaults("r1", []),
	"statement update": updateLineItems("r1", []),
	"statement delete": deleteTag(undefined, []),
	"statement merge": mergeTag([]),
	with: readingCte(select(tagLabels("r1")), "planner"),
	"with recursive": countingCte,
	"cte materialized": readingCte(select(tagLabels("r1")), "MATERIALIZED"),
	"cte insert": readingCte(insertDefaults("r1", [targetAs(at("r1", "label"), "c1")]), "planner"),
	"cte update": readingCte(updateLineItems("r1", [targetAs(at("r1", "id"), "c1")]), "planner"),
	"cte delete": readingCte(
		{ ...deleteTag(undefined, []), returning: [targetAs(at("r1", "label"), "c1")] },
		"planner"
	),
	"cte merge": readingCte(mergeTag([targetAs(at("r2", "label"), "c1")]), "planner"),
	"from derived": select(
		provedCore(
			"certified",
			[targetAs(at("r2", "c1"), "c1")],
			[derived(select(tagLabels("r1")), "r2")],
			[]
		)
	),
	"from values": deleteTag(undefined, [
		{ kind: "values", rows: [[lit.int(0, types.integer)]], alias: "r2", columns: ["c1"] }
	]),
	"from arrays": deleteTag(undefined, [arrays({ kind: "count", count: positionalValue(1) }, "r2")]),
	"from cte": readingCte(select(tagLabels("r1")), "planner"),
	lateral: select(
		provedCore(
			"certified",
			[targetAs(at("r1", "label"), "c1")],
			[
				kernelTable("tag", "r1"),
				derivedAs(
					select(
						provedCore(
							"certified",
							[targetAs(at("r1", "label"), "c1")],
							[kernelTable("order", "r2")],
							[]
						)
					),
					"r3",
					true
				)
			],
			[]
		)
	),
	join: select(
		distinctCore(
			[targetAs(at("r1", "id"), "c1")],
			[
				join(
					kernelTable("order", "r1"),
					kernelTable("tag", "r2"),
					eq(at("r1", "select"), at("r2", "label"))
				)
			],
			[]
		)
	),
	"cross join": select(
		distinctCore(
			[targetAs(at("r2", "label"), "c1")],
			[
				{
					kind: "joins",
					first: kernelTable("tag", "r1"),
					steps: [{ kind: "cross", source: kernelTable("tag", "r2") }]
				}
			],
			[]
		)
	),
	"group by": select(
		grouped(core([targetAs(at("r1", "label"), "c1")], [kernelTable("tag", "r1")], []), [
			at("r1", "label")
		])
	),
	having: select({
		...grouped(core([targetAs(at("r1", "label"), "c1")], [kernelTable("tag", "r1")], []), [
			at("r1", "label")
		]),
		having: [binary("<=", countStar(), bigintOf(7))]
	}),
	distinct: select(
		distinctCore([targetAs(at("r1", "label"), "c1")], [kernelTable("tag", "r1")], [])
	),
	"distinct on": {
		...select(
			distinctOnCore(
				[at("r1", "id")],
				[targetAs(at("r1", "id"), "c1")],
				[kernelTable("line item", "r1")],
				[]
			)
		),
		orderBy: [asc(at("r1", "id"))]
	},
	"order by": labelsWith({ orderBy: [desc(at("r1", "label"))] }),
	"limit param": labelsWith({ limit: rowCount(param(1, types.bigint)) }),
	"limit literal": labelsWith({ limit: rowCount(bigintOf(2)) }),
	union: setOf("UNION"),
	"union all": select({
		kind: "setOp",
		op: "UNION ALL",
		rows: "certified",
		arms: [
			tagLabels("r1"),
			distinctCore([target(at("r2", "select"))], [kernelTable("order", "r2")], [])
		]
	}),
	intersect: setOf("INTERSECT"),
	except: setOf("EXCEPT"),
	exists: deleteTag(
		exists(writtenCorrelated, () =>
			select(
				provedCore(
					"certified",
					[targetAs(at("r2", 'say "hi"'), "c1")],
					[kernelTable("line item", "r2")],
					[]
				)
			)
		),
		[]
	),
	"scalar subquery": labelsBeside(
		subquery(writtenCorrelated, () =>
			select(
				provedCore("oneRow", [targetAs(countStar(), "c1")], [kernelTable("line item", "r2")], [])
			)
		)
	),
	"in list": deleteTag(
		{
			kind: "inList",
			expr: at("r1", "label"),
			list: [text("a"), text("b")],
			not: false
		},
		[]
	),
	between: deleteTag(
		{
			kind: "between",
			expr: at("r1", "label"),
			low: text("a"),
			high: text("b"),
			not: false
		},
		[]
	),
	case: deleteTag(
		{
			kind: "isTrue",
			expr: {
				kind: "case",
				whens: [{ when: eq(at("r1", "label"), text("a")), result: lit.bool(true) }],
				else: lit.bool(false)
			}
		},
		[]
	),
	"count(*)": select(
		provedCore("oneRow", [targetAs(countStar(), "c1")], [kernelTable("order", "r1")], [])
	),
	"aggregate sum": select(
		grouped(
			core(
				[targetAs(at("r1", "amount"), "c1"), targetAs(call("sum", [at("r1", "amount")]), "c2")],
				[kernelTable("order", "r1")],
				[]
			),
			[at("r1", "amount")]
		)
	),
	"aggregate mode": select(
		grouped(
			core(
				[
					targetAs(at("r1", "id"), "c1"),
					targetAs({ ...call("mode", []), withinGroup: [asc(at("r1", 'say "hi"'))] }, "c2")
				],
				[kernelTable("line item", "r1")],
				[]
			),
			[at("r1", "id")]
		)
	),
	"window row_number": labelsBeside({
		...call("row_number", []),
		over: windowOf([at("r1", "label")], [])
	}),
	"window lead": labelsBeside({
		...call("lead", [at("r1", "label"), lit.int(1, types.integer), at("r1", "label")]),
		over: windowOf([], [])
	}),
	"derived of no column": deleteTag(undefined, [derived(unitQuery, "r2")]),
	"function of no column": deleteTag(undefined, [
		{
			kind: "function",
			call: call("range_minus_multi", [
				call("int4range", [lit.int(2, types.integer), lit.int(3, types.integer)]),
				call("int4range", [lit.int(3, types.integer), lit.int(6, types.integer)])
			]),
			alias: "r2",
			columns: { kind: "named", names: [], ordinality: false },
			lateral: false,
			rows: "operand"
		}
	]),
	"arrays of no column": deleteTag(undefined, [
		arrays({ kind: "count", count: positionalValue(1) }, "r2")
	]),
	"cte of no column": cteOfNoColumn,
	"core of no target": insertDefaults("r1", []),
	"insert of no column": insertDefaults("r1", [])
}

/**
 * The statement-audit property's space: generated statements, and a steered case whose turn aims at a pending situation
 * drawn as the statement built for it (builtStatements), so the steered phase reaches every situation in at most as many
 * cases as there are.
 */
export const statementSpace: Aimed<SqlStatement, AuditedStatementFeature> = aimed(
	statementGen(statementCatalog),
	{
		"statement select": constant(builtStatements["statement select"]),
		"statement insert": constant(builtStatements["statement insert"]),
		"statement update": constant(builtStatements["statement update"]),
		"statement delete": constant(builtStatements["statement delete"]),
		"statement merge": constant(builtStatements["statement merge"]),
		with: constant(builtStatements.with),
		"with recursive": constant(builtStatements["with recursive"]),
		"cte materialized": constant(builtStatements["cte materialized"]),
		"cte insert": constant(builtStatements["cte insert"]),
		"cte update": constant(builtStatements["cte update"]),
		"cte delete": constant(builtStatements["cte delete"]),
		"cte merge": constant(builtStatements["cte merge"]),
		"from derived": constant(builtStatements["from derived"]),
		"from values": constant(builtStatements["from values"]),
		"from arrays": constant(builtStatements["from arrays"]),
		"from cte": constant(builtStatements["from cte"]),
		lateral: constant(builtStatements.lateral),
		join: constant(builtStatements.join),
		"cross join": constant(builtStatements["cross join"]),
		"group by": constant(builtStatements["group by"]),
		having: constant(builtStatements.having),
		distinct: constant(builtStatements.distinct),
		"distinct on": constant(builtStatements["distinct on"]),
		"order by": constant(builtStatements["order by"]),
		"limit param": constant(builtStatements["limit param"]),
		"limit literal": constant(builtStatements["limit literal"]),
		union: constant(builtStatements.union),
		"union all": constant(builtStatements["union all"]),
		intersect: constant(builtStatements.intersect),
		except: constant(builtStatements.except),
		exists: constant(builtStatements.exists),
		"scalar subquery": constant(builtStatements["scalar subquery"]),
		"in list": constant(builtStatements["in list"]),
		between: constant(builtStatements.between),
		case: constant(builtStatements.case),
		"count(*)": constant(builtStatements["count(*)"]),
		"aggregate sum": constant(builtStatements["aggregate sum"]),
		"aggregate mode": constant(builtStatements["aggregate mode"]),
		"window row_number": constant(builtStatements["window row_number"]),
		"window lead": constant(builtStatements["window lead"]),
		"derived of no column": constant(builtStatements["derived of no column"]),
		"function of no column": constant(builtStatements["function of no column"]),
		"arrays of no column": constant(builtStatements["arrays of no column"]),
		"cte of no column": constant(builtStatements["cte of no column"]),
		"core of no target": constant(builtStatements["core of no target"]),
		"insert of no column": constant(builtStatements["insert of no column"])
	}
)
