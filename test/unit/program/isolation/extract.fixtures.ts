/** What the properties of extract.test.ts read: its spaces, models and helpers. */

import { equalityClosure } from "@bjornpagen/grizzle-text/base/equality"
import { nonEmpty } from "@bjornpagen/testing/assert"
import {
	array,
	boolean,
	element,
	type Gen,
	int,
	type Weighted,
	weighted
} from "@bjornpagen/testing/gen"
import { Array as Arr, Option, Order, String as Str } from "effect"
import {
	bindingText,
	type BodyFacts,
	type ReadBinding,
	type ReadFact,
	type SiteCore,
	type StatementFacts
} from "#compiler/analysis/isolation/facts.ts"
import { callGroup } from "#compiler/analysis/isolation/seals.ts"
import {
	type ExtractNames,
	type SlotFill,
	type TableColumn
} from "#compiler/program/isolation/extract.ts"
import type {
	Cte,
	Delete,
	Expr,
	FromItem,
	FromSource,
	Insert,
	JoinStep,
	Merge,
	MergeWhen,
	ObjectName,
	OperandCore,
	OperandSelect,
	Select,
	SelectBody,
	SqlStatement,
	Target,
	Update,
	With
} from "#compiler/sql/ast.ts"
import {
	and,
	arrayInside as arrayQuery,
	arrays,
	notExists,
	asc,
	baseCheck,
	call,
	cast,
	col,
	columnDefinition,
	core,
	countStar,
	cteRefAs,
	derived,
	eq,
	exists,
	firstNonNull,
	groupArray,
	lit,
	nestedConjuncts,
	not,
	objectName,
	operandSelect,
	param,
	positionalValue,
	proved,
	qualifiedCall,
	rowCount,
	select,
	setOp,
	setOperation,
	subquery,
	targetAs,
	types,
	windowOf
} from "#compiler/sql/build.ts"
import { assignments, ungenerated } from "#compiler/sql/generation.ts"
import { printExpr } from "#compiler/sql/print.ts"
import { writtenSublink } from "#compiler/sql/written.ts"
import { type FlatRowSource } from "#test/support/expanded.ts"

/** The relations the drawn statements name: three stored ones, and X, whose table no relation names. */
type Rel = "W" | "R" | "S" | "X"

const RELS: Arr.NonEmptyReadonlyArray<Rel> = ["W", "R", "S", "X"]

export const TABLES: Readonly<Record<Rel, ObjectName>> = {
	W: objectName("app", "w"),
	R: objectName("app", "r"),
	S: objectName("app", "s"),
	X: objectName("app", "x")
}

/** The relation a read or a write of `rel` names: its own, or `?schema.name` for X. */
const relationOf = (rel: Rel): string => (rel === "X" ? '?"app"."x"' : rel)

/** The columns of every table: three fields' and a law column's, which no field is. */
const COLUMNS = ["c_id", "c_a", "c_b", "c_hidden"] as const

type Column = (typeof COLUMNS)[number]

/** Every column of a table as a driven read delivers it (sql/ast.ts DrivenColumn), each under its own name. */
const DRIVEN = Object.freeze(Arr.map(COLUMNS, (column) => ({ read: column, as: column })))

/** An integer constant as a statement spells it (sql/build.ts lit.int). */
const integerOf = (value: bigint) =>
	({ kind: "literal", value: { kind: "int", value }, type: types.integer }) as const

/** The constant a plain core's target and a VALUES row state, 1, and the one a drawn equality states, 3. */
const ONE = integerOf(1n)
const LITERAL = integerOf(3n)

const FIELDS: ReadonlyMap<string, string> = new Map([
	["c_id", "id"],
	["c_a", "a"],
	["c_b", "b"]
])

/** What each column of a stored relation's table holds (ExtractNames `columnOf`): its field, and the law column
 * c_hidden. */
const NAMED: ReadonlyMap<string, TableColumn> = new Map<string, TableColumn>([
	...Arr.map([...FIELDS], ([column, field]): readonly [string, TableColumn] => [
		column,
		{ kind: "field", field }
	]),
	["c_hidden", { kind: "law", column: "c_hidden" }]
])

/** A function the names know reads no table, as a refusal function reads none; any other schema function may read
 * relations in its body, as one the names state nothing of (ExtractNames `callOf`, CallReads `opaque`) does. */
const NO_TABLE = "refuse"

const READS_TABLES = "filter_rows"

export const NAMES: ExtractNames = {
	relationOf: (table) =>
		Option.getOrUndefined(
			Arr.findFirst(
				["W", "R", "S"] as const,
				(rel) => TABLES[rel].schema === table.schema && TABLES[rel].name === table.name
			)
		),
	columnOf: (relation, column) =>
		relation === "W" || relation === "R" || relation === "S" ? NAMED.get(column) : undefined,
	callOf: (fn) =>
		fn.schema === "app" && fn.name === NO_TABLE ? { kind: "nothing" } : { kind: "opaque" },
	policyOf: () => undefined,
	definitionOf: () => undefined,
	generatedOf: () => [],
	generatedLawColumnsOf: () => []
}

/**
 * A source of a core that is the call's own: a relation input's arrays, VALUES, a CTE, a function, or the
 * session's context, whose one fact is one row of values the call holds once.
 */
type OwnKind = "arrays" | "values" | "cte" | "function" | "context"

const OWN_KINDS: Arr.NonEmptyReadonlyArray<OwnKind> = [
	"arrays",
	"values",
	"cte",
	"function",
	"context"
]

/**
 * What a table's column is equated with: a placeholder; an own source's column, one of the core's own or derived
 * sources, or one of an enclosing core's own sources, resolved where the core has one and else a placeholder of its
 * number; another table's column; a literal; or a placeholder cast.
 */
type Other =
	| { readonly kind: "param"; readonly slot: number }
	| { readonly kind: "own"; readonly at: number }
	| { readonly kind: "outer"; readonly at: number }
	| { readonly kind: "table"; readonly at: number }
	| { readonly kind: "literal" }
	| { readonly kind: "cast"; readonly slot: number }

/** One equality over a table's column: its other side, which side the column stands on, and whether it is an ON's. */
interface Equality {
	readonly column: Column
	readonly other: Other
	readonly flipped: boolean
	readonly inJoin: boolean
}

/**
 * How a core reads a table: directly; through a derived table that only renames its columns, its i-th column the
 * table's ROTATED[i] (`plain`), which the extractor keys by the reading core's conditions through the renaming;
 * through one that also takes a LIMIT (`limited`), which no outside condition keys; or through a derived table that
 * renames such a projection's columns again under a WHERE equating some with placeholders (`stacked`), keyed by its own
 * conditions and, carried into it, the reading core's.
 */
type TableForm = "direct" | "plain" | "limited" | "stacked"

/** The table's column each of a projection's columns, named as COLUMNS, is: a rotation, so every name moves. */
const ROTATED: Readonly<Record<Column, Column>> = {
	c_id: "c_a",
	c_a: "c_b",
	c_b: "c_hidden",
	c_hidden: "c_id"
}

type Source =
	| {
			readonly kind: "table"
			readonly rel: Rel
			readonly form: TableForm
			readonly equalities: ReadonlyArray<Equality>
			/** A stacked form's WHERE: each of its columns equated with a placeholder. */
			readonly inner: ReadonlyArray<{ readonly column: Column; readonly slot: number }>
	  }
	| { readonly kind: "own"; readonly own: OwnKind; readonly at: number }
	| { readonly kind: "derived"; readonly query: QuerySpec }
	| {
			/** A write's read of a stored table driven by the core's rows, at a key, a group or a group's last row. */
			readonly kind: "probe"
			readonly rel: Rel
			readonly by: "key" | "group" | "last"
			readonly equalities: Arr.NonEmptyReadonlyArray<{
				readonly column: Column
				readonly other: Other
			}>
	  }

/** A filter: EXISTS, NOT, or a call of a schema function, one the names know reads no table, or one that may read
 * tables. */
type Filter =
	| { readonly kind: "exists"; readonly not: boolean; readonly query: QuerySpec }
	| { readonly kind: "not"; readonly inner: Filter }
	| { readonly kind: "call"; readonly fn: "noTable" | "readsTables" }

/** The calls over many rows a core may hold: PostgreSQL's aggregates, the ordered-set ones among them, and its window
 * functions, which a core calls only OVER a window. */
const AGGREGATES = [
	"count",
	"sum",
	"avg",
	"min",
	"max",
	"bool_and",
	"bool_or",
	"range_agg",
	"array_agg",
	"jsonb_agg",
	"string_agg",
	"bit_or"
] as const

const ORDERED_SET = ["percentile_disc", "percentile_cont", "mode"] as const

const WINDOWS = ["row_number", "rank", "dense_rank", "lead", "lag"] as const

type Aggregate =
	| { readonly kind: "none" }
	| { readonly kind: "groupBy" }
	| { readonly kind: "having" }
	| { readonly kind: "countStar" }
	| { readonly kind: "nested" }
	| { readonly kind: "call"; readonly name: (typeof AGGREGATES)[number] }
	| { readonly kind: "orderedSet"; readonly name: (typeof ORDERED_SET)[number] }
	| { readonly kind: "window" }
	| { readonly kind: "windowCall"; readonly name: (typeof WINDOWS)[number] }

/** What a core projects beside its first target: nothing, or a scalar subquery, an ARRAY or an EXISTS. */
type Projection =
	| { readonly kind: "plain" }
	| { readonly kind: "subquery" | "array" | "exists"; readonly query: QuerySpec }

interface CoreSpec {
	readonly sources: Arr.NonEmptyReadonlyArray<Source>
	readonly filters: ReadonlyArray<Filter>
	readonly aggregate: Aggregate
	readonly projection: Projection
	/** Whether the WHERE nests its conjunctions, which the extractor flattens. */
	readonly nested: boolean
}

/** A query: one core, or a set operation of them all, left to right. */
interface QuerySpec {
	readonly cores: Arr.NonEmptyReadonlyArray<CoreSpec>
	readonly op: "UNION" | "EXCEPT" | "INTERSECT"
}

type TargetSpec = { readonly kind: "table"; readonly rel: Rel }

/** An INSERT's ON CONFLICT: none, an action over conflict columns, or DO NOTHING ON CONSTRAINT. */
type Conflict =
	| { readonly kind: "none" }
	| {
			readonly kind: "columns"
			readonly columns: Arr.NonEmptyReadonlyArray<Column>
			readonly action: "doNothing" | "doSelect" | "doUpdate"
	  }
	| { readonly kind: "constraint" }

/** A MERGE's WHEN clause: its match, its action, and whether its condition binds the target's c_a to `$7`. */
type WhenSpec =
	| {
			readonly match: "MATCHED" | "NOT MATCHED BY SOURCE"
			readonly action: "update" | "delete" | "doNothing"
			readonly condition: boolean
	  }
	| {
			readonly match: "NOT MATCHED"
			readonly action: "insert" | "insertDefault" | "doNothing"
			readonly condition: boolean
	  }

type Dml =
	| {
			readonly kind: "insert"
			readonly target: TargetSpec
			readonly source: QuerySpec | undefined
			/** Whether it proposes one of the statement's query CTEs alone, by its index among them, in place of `source`. */
			readonly proposes: number | undefined
			/** With no source query, whether its one VALUES row states every column by a placeholder, $1 to $3, or c_id by 1. */
			readonly params: boolean
			readonly conflict: Conflict
	  }
	| {
			readonly kind: "update"
			readonly rel: Rel
			readonly from: CoreSpec
			readonly keyed: Column | undefined
	  }
	| {
			readonly kind: "delete"
			readonly target: TargetSpec
			readonly using: CoreSpec
			readonly keyed: Column | undefined
	  }
	| {
			readonly kind: "merge"
			readonly rel: Rel
			readonly using: QuerySpec
			readonly whens: Arr.NonEmptyReadonlyArray<WhenSpec>
	  }

/** A statement's CTE: a query or a data-modifying statement. */
type CteSpec =
	| { readonly kind: "query"; readonly query: QuerySpec }
	| { readonly kind: "dml"; readonly dml: Dml }

type StatementSpec =
	| { readonly kind: "dml"; readonly dml: Dml; readonly ctes: ReadonlyArray<CteSpec> }
	| { readonly kind: "select"; readonly query: QuerySpec; readonly ctes: ReadonlyArray<CteSpec> }
	| { readonly kind: "schema" }

/** A member's statements. */
interface MemberCase {
	readonly statements: Arr.NonEmptyReadonlyArray<StatementSpec>
}

/** The other side of an equality over the `self`-th of a core's `tables` tables, beside its `owns` own sources. */
const otherGen = (owns: number, tables: number, self: number): Gen<Other> => {
	const own: ReadonlyArray<Weighted<Other>> =
		owns > 0 ? [[3, (s) => ({ kind: "own", at: s.draw(int(0, owns - 1)) })]] : []
	const table: ReadonlyArray<Weighted<Other>> =
		tables > 1
			? [
					[
						1,
						(s) => {
							const at = s.draw(int(0, tables - 2))
							return { kind: "table", at: at >= self ? at + 1 : at }
						}
					]
				]
			: []
	return weighted<Other>([
		[3, (s) => ({ kind: "param", slot: s.draw(int(1, 9)) })],
		...own,
		...table,
		[2, (s) => ({ kind: "outer", at: s.draw(int(0, 3)) })],
		[1, () => ({ kind: "literal" })],
		[1, (s) => ({ kind: "cast", slot: s.draw(int(1, 9)) })]
	])
}

type SourceKind = "table" | "own" | "derived" | "fact" | "probe"

const derivedArm: Weighted<SourceKind> = [1, () => "derived"]

/**
 * A derived table over the context's fact, as a write's statements read a claim (the RC and SERIALIZABLE forms rename
 * and cast it through derived tables): one core over the context alone, or over such a derived table, `depth` deep at
 * most, filtering, counting and projecting nothing beyond its column; or one over the context and VALUES, whose rows
 * are many.
 */
const factGen =
	(depth: number): Gen<QuerySpec> =>
	(s) => {
		const context: Source = { kind: "own", own: "context", at: 0 }
		const stacked: ReadonlyArray<Weighted<Arr.NonEmptyReadonlyArray<Source>>> =
			depth > 0 ? [[2, (t) => [{ kind: "derived", query: t.draw(factGen(depth - 1)) }]]] : []
		const sources = s.draw(
			weighted<Arr.NonEmptyReadonlyArray<Source>>([
				[3, () => [context]],
				...stacked,
				[1, () => [context, { kind: "own", own: "values", at: 0 }]]
			])
		)
		return {
			cores: [
				{
					sources,
					filters: [],
					aggregate: { kind: "none" },
					projection: { kind: "plain" },
					nested: false
				}
			],
			op: "UNION"
		}
	}

/** A core's sources first, then each table's equalities over distinct columns of it. */
const coreGen =
	(depth: number): Gen<CoreSpec> =>
	(s) => {
		const shapes = nonEmpty(
			s.draw(
				array(
					weighted<SourceKind>([
						[4, () => "table"],
						[2, () => "own"],
						[1, () => "probe"],
						[1, () => "fact"],
						...(depth > 0 ? [derivedArm] : [])
					]),
					{ min: 1, max: 3 }
				)
			),
			"a core's sources"
		)
		const owns = Arr.filter(shapes, (k) => k === "own" || k === "derived" || k === "fact").length
		const tables = Arr.filter(shapes, (k) => k === "table").length
		const sources = Arr.map(shapes, (kind, at): Source => {
			switch (kind) {
				case "table": {
					const self = Arr.filter(Arr.take(shapes, at), (k) => k === "table").length
					const columns = Arr.dedupe(s.draw(array(element(COLUMNS), { min: 0, max: 3 })))
					const form = s.draw(
						weighted<TableForm>([
							[4, () => "direct"],
							[2, () => "plain"],
							[1, () => "limited"],
							[2, () => "stacked"]
						])
					)
					const inner =
						form === "stacked"
							? Arr.map(
									Arr.dedupe(s.draw(array(element(COLUMNS), { min: 1, max: 2 }))),
									(column) => ({ column, slot: s.draw(int(1, 3)) })
								)
							: []
					return {
						kind: "table",
						rel: s.draw(element(RELS)),
						form,
						inner,
						equalities: Arr.map(columns, (column) => {
							const other = s.draw(otherGen(owns, tables, self))
							return {
								column,
								other:
									(form === "limited" || form === "stacked") && other.kind === "table"
										? { kind: "literal" }
										: other,
								flipped: s.draw(boolean),
								inJoin: s.draw(boolean)
							}
						})
					}
				}
				case "own":
					return { kind: "own", own: s.draw(element(OWN_KINDS)), at: s.draw(int(0, 2)) }
				case "derived":
					return { kind: "derived", query: s.draw(queryGen(depth - 1)) }
				case "fact":
					return { kind: "derived", query: s.draw(factGen(2)) }
				case "probe":
					return {
						kind: "probe",
						rel: s.draw(element(RELS)),
						by: s.draw(element(["key", "group", "last"] as const)),
						equalities: nonEmpty(
							Arr.map(
								Arr.dedupe(s.draw(array(element(COLUMNS), { min: 1, max: 2 }))),
								(column) => ({
									column,
									other: s.draw(otherGen(owns, tables + 1, tables))
								})
							),
							"a probe's columns"
						)
					}
			}
		})
		return {
			sources: nonEmpty(sources, "a core's sources"),
			filters: depth > 0 ? s.draw(array(filterGen(depth - 1), { min: 0, max: 2 })) : [],
			aggregate: s.draw(aggregateGen),
			projection:
				depth > 0
					? s.draw(
							weighted<Projection>([
								[6, () => ({ kind: "plain" })],
								[1, (t) => ({ kind: "subquery", query: t.draw(queryGen(depth - 1)) })],
								[1, (t) => ({ kind: "array", query: t.draw(queryGen(depth - 1)) })],
								[1, (t) => ({ kind: "exists", query: t.draw(queryGen(depth - 1)) })]
							])
						)
					: { kind: "plain" },
			nested: s.draw(boolean)
		}
	}

const aggregateGen: Gen<Aggregate> = weighted<Aggregate>([
	[8, () => ({ kind: "none" })],
	[1, () => ({ kind: "groupBy" })],
	[1, () => ({ kind: "having" })],
	[1, () => ({ kind: "countStar" })],
	[1, () => ({ kind: "nested" })],
	[1, (s) => ({ kind: "call", name: s.draw(element(AGGREGATES)) })],
	[1, (s) => ({ kind: "orderedSet", name: s.draw(element(ORDERED_SET)) })],
	[1, () => ({ kind: "window" })],
	[1, (s) => ({ kind: "windowCall", name: s.draw(element(WINDOWS)) })]
])

const filterGen = (depth: number): Gen<Filter> =>
	weighted<Filter>([
		[3, (s) => ({ kind: "exists", not: s.draw(boolean), query: s.draw(queryGen(depth)) })],
		[1, (s) => ({ kind: "not", inner: s.draw(filterGen(depth)) })],
		[
			1,
			(s) => ({
				kind: "call",
				fn: s.draw(element(["noTable", "readsTables"] as const))
			})
		]
	])

const queryGen =
	(depth: number): Gen<QuerySpec> =>
	(s) => ({
		cores: nonEmpty(
			s.draw(
				weighted<ReadonlyArray<CoreSpec>>([
					[4, (t) => [t.draw(coreGen(depth))]],
					[1, (t) => t.draw(array(coreGen(depth), { min: 2, max: 3 }))]
				])
			),
			"a query's cores"
		),
		op: s.draw(element(["UNION", "EXCEPT", "INTERSECT"] as const))
	})

/** A DML's target: a stored relation. */
const targetGen: Gen<TargetSpec> = (s) => ({ kind: "table", rel: s.draw(element(RELS)) })

const conflictGen: Gen<Conflict> = weighted<Conflict>([
	[2, () => ({ kind: "none" })],
	[
		3,
		(s) => ({
			kind: "columns",
			columns: nonEmpty(
				Arr.dedupe(s.draw(array(element(COLUMNS), { min: 1, max: 3 }))),
				"conflict columns"
			),
			action: s.draw(element(["doNothing", "doSelect", "doUpdate"] as const))
		})
	],
	[1, () => ({ kind: "constraint" })]
])

const whenGen: Gen<WhenSpec> = weighted<WhenSpec>([
	[
		2,
		(s) => ({
			match: s.draw(element(["MATCHED", "NOT MATCHED BY SOURCE"] as const)),
			action: s.draw(element(["update", "delete", "doNothing"] as const)),
			condition: s.draw(boolean)
		})
	],
	[
		2,
		(s) => ({
			match: "NOT MATCHED",
			action: s.draw(element(["insert", "insertDefault", "doNothing"] as const)),
			condition: s.draw(boolean)
		})
	]
])

/** An UPDATE's FROM or a DELETE's USING: a core's sources and filters, counting and projecting nothing. */
const flatCoreGen: Gen<CoreSpec> = (s) => ({
	...s.draw(coreGen(1)),
	aggregate: { kind: "none" },
	projection: { kind: "plain" }
})

const keyedGen: Gen<Column | undefined> = weighted<Column | undefined>([
	[1, () => undefined],
	[1, (s) => s.draw(element(COLUMNS))]
])

const dmlGen: Gen<Dml> = weighted<Dml>([
	[
		3,
		(s) => ({
			kind: "insert",
			target: s.draw(targetGen),
			source: s.draw(
				weighted<QuerySpec | undefined>([
					[5, (t) => t.draw(queryGen(2))],
					[2, () => undefined]
				])
			),
			params: s.draw(boolean),
			proposes: s.draw(
				weighted<number | undefined>([
					[3, () => undefined],
					[2, (t) => t.draw(int(0, 1))]
				])
			),
			conflict: s.draw(conflictGen)
		})
	],
	[
		1,
		(s) => ({
			kind: "update",
			rel: s.draw(element(RELS)),
			from: s.draw(flatCoreGen),
			keyed: s.draw(keyedGen)
		})
	],
	[
		1,
		(s) => ({
			kind: "delete",
			target: s.draw(targetGen),
			using: s.draw(flatCoreGen),
			keyed: s.draw(keyedGen)
		})
	],
	[
		1,
		(s) => ({
			kind: "merge",
			rel: s.draw(element(RELS)),
			using: s.draw(queryGen(1)),
			whens: nonEmpty(s.draw(array(whenGen, { min: 1, max: 3 })), "a MERGE's WHEN clauses")
		})
	]
])

const cteGen: Gen<CteSpec> = weighted<CteSpec>([
	[2, (s) => ({ kind: "query", query: s.draw(queryGen(1)) })],
	[1, (s) => ({ kind: "dml", dml: s.draw(dmlGen) })]
])

const statementGen: Gen<StatementSpec> = weighted<StatementSpec>([
	[
		6,
		(s) => ({ kind: "dml", dml: s.draw(dmlGen), ctes: s.draw(array(cteGen, { min: 0, max: 2 })) })
	],
	[
		2,
		(s) => ({
			kind: "select",
			query: s.draw(queryGen(2)),
			ctes: s.draw(array(cteGen, { min: 0, max: 2 }))
		})
	],
	[1, (): StatementSpec => ({ kind: "schema" })]
])

export const caseGen: Gen<MemberCase> = (s) => ({
	statements: nonEmpty(s.draw(array(statementGen, { min: 1, max: 3 })), "a member's statements")
})

/** The stored relations a steered member reads. */
const STORED = element(["W", "R", "S"] as const)

/** Two distinct stored relations, in order. */
const DISTINCT = element([
	["W", "R"],
	["R", "S"],
	["S", "W"],
	["R", "W"],
	["S", "R"],
	["W", "S"]
] as const)

/** A direct read of `rel`'s table under `equalities`. */
const direct = (rel: Rel, equalities: ReadonlyArray<Equality>): Source => ({
	kind: "table",
	rel,
	form: "direct",
	equalities,
	inner: []
})

/** A direct read of `rel`'s table at `column` = the placeholder `slot`. */
const directAt = (rel: Rel, column: Column, slot: number): Source =>
	direct(rel, [{ column, other: { kind: "param", slot }, flipped: false, inJoin: false }])

/** A core over `sources` under `filters`, counting by `aggregate` and projecting its column alone. */
const coreOf = (
	sources: Arr.NonEmptyReadonlyArray<Source>,
	filters: ReadonlyArray<Filter>,
	aggregate: Aggregate
): CoreSpec => ({ sources, filters, aggregate, projection: { kind: "plain" }, nested: false })

/** The query of one core (coreOf). */
const oneCore = (
	sources: Arr.NonEmptyReadonlyArray<Source>,
	filters: ReadonlyArray<Filter>,
	aggregate: Aggregate
): QuerySpec => ({ cores: [coreOf(sources, filters, aggregate)], op: "UNION" })

/** A member of one INSERT into `target` of the rows `source` proposes, no conflict arbitrated. */
const insertOf = (target: TargetSpec, source: QuerySpec): MemberCase => ({
	statements: [
		{
			kind: "dml",
			ctes: [],
			dml: {
				kind: "insert",
				target,
				source,
				proposes: undefined,
				params: false,
				conflict: { kind: "none" }
			}
		}
	]
})

/**
 * A member whose one SELECT reads a table at the row its query CTE's read finds: the CTE groups a drawn relation's rows
 * by c_a, so its column is that row's field, and the SELECT reads the CTE beside another relation whose c_b it equates
 * with the CTE's column, so the second read's group is bound by the first's stored row through the CTE (Binding
 * `stored` `uses`), a read no read of the SELECT's own body is. Each relation names a stored one.
 */
export const cteStoredGen: Gen<MemberCase> = (s) => {
	const [found, reading] = s.draw(DISTINCT)
	return {
		statements: [
			{
				kind: "select",
				ctes: [{ kind: "query", query: oneCore([direct(found, [])], [], { kind: "groupBy" }) }],
				query: oneCore(
					[
						{ kind: "own", own: "cte", at: 0 },
						direct(reading, [
							{ column: "c_b", other: { kind: "own", at: 0 }, flipped: false, inJoin: false }
						])
					],
					[],
					{ kind: "none" }
				)
			}
		]
	}
}

/**
 * A member whose one INSERT and the INSERT its writing CTE makes each propose its query CTE alone, one read of a stored
 * relation's table: the two sites feed different writes, so each reads an instance of its own of the one query, and
 * each write's rows are joined with the read.
 */
export const proposedTwiceGen: Gen<MemberCase> = (s) => {
	const proposing = (target: TargetSpec): Dml => ({
		kind: "insert",
		target,
		source: undefined,
		proposes: 0,
		params: false,
		conflict: { kind: "none" }
	})
	const query = oneCore([direct(s.draw(STORED), [])], [], { kind: "none" })
	const written = s.draw(targetGen)
	return {
		statements: [
			{
				kind: "dml",
				ctes: [
					{ kind: "query", query },
					{ kind: "dml", dml: proposing(written) }
				],
				dml: proposing(s.draw(targetGen))
			}
		]
	}
}

/**
 * A member whose one INSERT proposes a UNION of two cores, each a read of one drawn stored relation's table, the first
 * at c_a = $1 and the second at c_b = $2: each row it makes is one arm's, so what it is joined with is one clause, the
 * two reads its alternatives.
 */
export const unionArmsGen: Gen<MemberCase> = (s) => {
	const target = s.draw(targetGen)
	const rel = s.draw(STORED)
	const none: Aggregate = { kind: "none" }
	return insertOf(target, {
		cores: [
			coreOf([directAt(rel, "c_a", 1)], [], none),
			coreOf([directAt(rel, "c_b", 2)], [], none)
		],
		op: "UNION"
	})
}

/**
 * A member whose one INSERT proposes a drawn stored relation's rows where no row of a second's lacks a row of a
 * third's: the second's rows a universal's, of no condition but the third's read, so what each row it makes is joined
 * with is the first read and the third.
 */
export const universalGen: Gen<MemberCase> = (s) => {
	const target = s.draw(targetGen)
	const lacking = (query: QuerySpec): Filter => ({ kind: "exists", not: true, query })
	const third = oneCore([direct(s.draw(STORED), [])], [], { kind: "none" })
	const second = oneCore([direct(s.draw(STORED), [])], [lacking(third)], { kind: "none" })
	return insertOf(
		target,
		oneCore([direct(s.draw(STORED), [])], [lacking(second)], { kind: "none" })
	)
}

/**
 * A member whose one SELECT reads two query CTEs, each of one read of a stored relation's table, the two distinct, so
 * each CTE's instance walks its own query.
 */
export const twoCtesGen: Gen<MemberCase> = (s) => {
	const [first, second] = s.draw(DISTINCT)
	return {
		statements: [
			{
				kind: "select",
				ctes: [
					{ kind: "query", query: oneCore([direct(first, [])], [], { kind: "none" }) },
					{ kind: "query", query: oneCore([direct(second, [])], [], { kind: "none" }) }
				],
				query: oneCore(
					[
						{ kind: "own", own: "cte", at: 0 },
						{ kind: "own", own: "cte", at: 1 }
					],
					[],
					{ kind: "none" }
				)
			}
		]
	}
}

/** The column every own and derived source delivers, which an IN and an aggregate read. */
const OWN_COLUMN = "v"

/**
 * The CTEs a statement's sources may name, by name, beside its WITH: a query CTE, read where it is named, and a writing
 * CTE, whose RETURNING rows are the call's own. A CTE's body and a writing CTE's source name none, so no CTE reads
 * another and none is read before it is defined.
 */
type Env = ReadonlyArray<
	| {
			readonly kind: "query"
			readonly name: string
			readonly path: string
			readonly query: QuerySpec
	  }
	| { readonly kind: "returning"; readonly name: string; readonly rows: InsertedRows | undefined }
>

/**
 * The rows a plain INSERT's RETURNING yields, as a reader reads them (extract.ts insertedRows): its source query's,
 * walked as a query CTE's are, where its source names and the path it was built at; none for any other writing CTE
 * (ON CONFLICT, a VALUES source, an UPDATE, a DELETE, a MERGE), whose rows are the call's own.
 */
interface InsertedRows {
	readonly query: QuerySpec
	readonly path: string
	readonly env: Env
}

/** A source as its core places it: under its alias, an own CTE source resolved to the CTE it names, or VALUES where the
 * statement defines none. */
type PlacedSource =
	| {
			readonly kind: "table"
			readonly alias: string
			readonly rel: Rel
			readonly form: TableForm
			readonly equalities: ReadonlyArray<Equality>
			readonly inner: ReadonlyArray<{ readonly column: Column; readonly slot: number }>
	  }
	| {
			readonly kind: "cte"
			readonly alias: string
			readonly name: string
			readonly path: string
			readonly query: QuerySpec
	  }
	| {
			readonly kind: "plain"
			readonly alias: string
			readonly own: "arrays" | "values" | "function" | "context"
	  }
	| {
			readonly kind: "returning"
			readonly alias: string
			readonly name: string
			readonly rows: InsertedRows | undefined
	  }
	| { readonly kind: "derived"; readonly alias: string; readonly query: QuerySpec }
	| {
			readonly kind: "probe"
			readonly alias: string
			readonly rel: Rel
			readonly by: "key" | "group" | "last"
			readonly equalities: Arr.NonEmptyReadonlyArray<{
				readonly column: Column
				readonly other: Other
			}>
	  }

/**
 * Whether a derived table's query is one row of values the call holds once: one core over the context's fact or such
 * derived tables alone, filtering, counting and projecting nothing beyond the column it delivers, a column of its first
 * source (firstColumn).
 */
const oneRow = (q: QuerySpec): boolean => {
	const [only, ...more] = q.cores
	return (
		more.length === 0 &&
		only.filters.length === 0 &&
		only.aggregate.kind === "none" &&
		only.projection.kind === "plain" &&
		Arr.every(
			only.sources,
			(s) => (s.kind === "own" && s.own === "context") || (s.kind === "derived" && oneRow(s.query))
		)
	)
}

/** Whether a derived table's query reads the context's fact as factGen draws it, through any number of such. */
const factOver = (q: QuerySpec): boolean =>
	Arr.some(
		q.cores,
		(c) =>
			c.filters.length === 0 &&
			Arr.some(
				c.sources,
				(s) =>
					(s.kind === "own" && s.own === "context") || (s.kind === "derived" && factOver(s.query))
			)
	)

/** A core's sources under their aliases, each named by the core's path, so the statement and the oracle agree. */
const placed = (c: CoreSpec, path: string, env: Env): Arr.NonEmptyReadonlyArray<PlacedSource> =>
	Arr.map(c.sources, (s, i): PlacedSource => {
		const alias = `${path}s${i}`
		switch (s.kind) {
			case "table":
				return {
					kind: "table",
					alias,
					rel: s.rel,
					form: s.form,
					equalities: s.equalities,
					inner: s.inner
				}
			case "derived":
				return { kind: "derived", alias, query: s.query }
			case "probe":
				return { kind: "probe", alias, rel: s.rel, by: s.by, equalities: s.equalities }
			case "own":
				switch (s.own) {
					case "cte": {
						const named = env[s.at % Math.max(env.length, 1)]
						if (named === undefined) {
							return { kind: "plain", alias, own: "values" }
						}
						switch (named.kind) {
							case "returning":
								return { kind: "returning", alias, name: named.name, rows: named.rows }
							case "query":
								return {
									kind: "cte",
									alias,
									name: named.name,
									path: named.path,
									query: named.query
								}
						}
					}
					case "arrays":
					case "values":
					case "function":
					case "context":
						return { kind: "plain", alias, own: s.own }
				}
		}
	})

/** The own sources' aliases of a core, in source order: what an own equality's index names. */
const ownAliases = (sources: ReadonlyArray<PlacedSource>): ReadonlyArray<string> =>
	Arr.flatMap(sources, (s) => (s.kind === "table" || s.kind === "probe" ? [] : [s.alias]))

/** An equality's other side as its core reads it, an enclosing core's own source resolved in `scope`. */
type ResolvedOther =
	| { readonly kind: "param"; readonly slot: number }
	| { readonly kind: "own"; readonly alias: string }
	| { readonly kind: "table"; readonly alias: string }
	| { readonly kind: "limited"; readonly alias: string }
	| { readonly kind: "literal" }
	| { readonly kind: "cast"; readonly slot: number }

const resolveOther = (
	o: Other,
	owns: ReadonlyArray<string>,
	tables: ReadonlyArray<string>,
	scope: ReadonlyArray<string>
): ResolvedOther => {
	switch (o.kind) {
		case "param":
		case "literal":
		case "cast":
			return o
		case "own":
			return { kind: "own", alias: Arr.getUnsafe(owns, o.at) }
		case "table":
			return { kind: "table", alias: Arr.getUnsafe(tables, o.at) }
		case "outer": {
			const at = scope[o.at % Math.max(scope.length, 1)]
			return at === undefined ? { kind: "param", slot: o.at + 1 } : { kind: "own", alias: at }
		}
	}
}

/** The expression of a resolved other side. */
const otherExpr = (o: ResolvedOther): Expr => {
	switch (o.kind) {
		case "param":
			return param(o.slot, types.integer)
		case "own":
			return col(o.alias, OWN_COLUMN)
		case "table":
		case "limited":
			return col(o.alias, "c_b")
		case "literal":
			return LITERAL
		case "cast":
			return cast(param(o.slot, types.integer), types.bigint)
	}
}

/** The declared parameters the drawn placeholders carry: $1 and $3 one, $2 another, every other its own, p<n>. */
const PARAM_NAMES: ReadonlyMap<number, string> = new Map([
	[1, "a"],
	[2, "b"],
	[3, "a"]
])

/** What fills each drawn placeholder: a declared scalar parameter, by its name (PARAM_NAMES). */
export const slotFill = (n: number): SlotFill => ({
	kind: "param",
	name: PARAM_NAMES.get(n) ?? `p${n}`
})

const paramText = (slot: number): string => `:${PARAM_NAMES.get(slot) ?? `p${slot}`}`

/** The text the context's one claim binds by (facts.ts bindingText): the Session context's field sub. */
const CONTEXT_TEXT = bindingText({ kind: "context", context: "Session", field: "sub" })

/** The text a constant binds by (facts.ts bindingText), as the drawn statements spell it. */
const constantText = (literal: ReturnType<typeof integerOf>): string =>
	bindingText({
		kind: "constant",
		spelled: printExpr(literal),
		value: literal.value,
		type: literal.type
	})

/**
 * The text a plain own source's column carries in every row, none where it carries none: the context's claim, and a
 * VALUES list's one row's constant 1 (extract.ts rowBindings), as the derived `(SELECT 1)` carries it.
 */
const plainText = (own: "arrays" | "values" | "function" | "context"): string | undefined =>
	own === "context" ? CONTEXT_TEXT : own === "values" ? constantText(ONE) : undefined

/** The text a binding names a resolved other side by, none for one that binds nothing. */
const otherText = (o: ResolvedOther): string | undefined => {
	switch (o.kind) {
		case "param":
			return paramText(o.slot)
		case "own":
			return `${o.alias}.${OWN_COLUMN}`
		case "limited":
			return `${o.alias}.c_b`
		case "literal":
			return constantText(LITERAL)
		case "table":
		case "cast":
			return undefined
	}
}

/** The first column a core's first source delivers: a table's c_a, any other's v. */
const firstColumn = (sources: Arr.NonEmptyReadonlyArray<PlacedSource>): Expr => {
	const [first] = sources
	return col(first.alias, first.kind === "table" ? "c_a" : OWN_COLUMN)
}

/**
 * The value a stacked form's column holds for the call in every row: its WHERE's first equality of the middle
 * projection's column it reads (each output column c is the middle's ROTATED[c]) with a placeholder, none where none.
 */
const stackedFixed = (
	inner: ReadonlyArray<{ readonly column: Column; readonly slot: number }>,
	column: Column
): string | undefined =>
	Arr.findFirst(inner, (e) => e.column === ROTATED[column]).pipe(
		Option.map((at) => paramText(at.slot)),
		Option.getOrUndefined
	)

/** One side of a drawn equality as the closure reads it: a column, by its source's alias and name, with what it carries
 * in every row (carriedIn), none where it carries nothing; or a value the call holds by itself, a placeholder's or a
 * constant's, by its text. */
type Side =
	| { readonly kind: "column"; readonly name: string; readonly fixed: Fixed | undefined }
	| { readonly kind: "value"; readonly text: string }

/**
 * What a drawn query's OWN_COLUMN carries in every row it yields (the extractor's Statement.columnBindings restated over
 * the shape): a value the call holds once (`call`), by its text; a UNION's arms' values (`union`); or a column of a
 * table source its cores read (Stored), the field of the row that source's read finds, none where that column is no
 * field.
 */
type Fixed =
	| {
			readonly kind: "call"
			readonly text: string
			/** Whether it is a value the call holds by itself (KeySource), never an own source's column. */
			readonly source: boolean
	  }
	| {
			/** A UNION's arms' values, each a value the call holds by itself or a stored row's field, each once (valueOf)
			 * (facts.ts Binding `union`, extract.ts unionOf). */
			readonly kind: "union"
			readonly members: Arr.NonEmptyReadonlyArray<UnionMember>
	  }
	| Stored

/**
 * A field of the row a table source's read finds (Fixed `stored`): its text as the comparison spells it, `stored
 * <relation>.<field>`, and the read that finds the row (`read`), the source's alias, a query CTE's through the site
 * that reads it (sitedAt): two reads of one relation find rows whose fields one text spells, which the extractor tells
 * apart by the read (facts.ts ReadBinding `stored`).
 */
interface Stored {
	readonly kind: "stored"
	readonly text: string
	readonly read: string
}

/** A value's text as what it fixes, the call's by itself (KeySource). */
const held = (text: string | undefined): Fixed | undefined =>
	text === undefined ? undefined : { kind: "call", text, source: true }

/** One member of a UNION's value (Fixed `union`): a value the call holds by itself (`call`), by its text, or a stored
 * row's field (Stored). */
type UnionMember = { readonly kind: "call"; readonly text: string } | Stored

/** A union's text, as the comparison spells it (expectedOf): its members' texts, each once, sorted, which spells two
 * reads' fields of one relation once. */
const unionText = (members: ReadonlyArray<UnionMember>): string =>
	`union [${Arr.join(Arr.dedupe(Arr.map(members, (m) => m.text)), ", ")}]`

/**
 * A carried value as an agreement compares it (Expect agreesWithProposals): a value the call holds by its text, a
 * stored row's field by its text and the read that finds the row, so two reads' fields of one relation are two values,
 * and a UNION's by its members' each.
 */
const valueOf = (f: Fixed | UnionMember): string => {
	switch (f.kind) {
		case "call":
			return f.text
		case "stored":
			return `${f.text} of ${f.read}`
		case "union":
			return `union [${Arr.join(Arr.map(f.members, valueOf), ", ")}]`
	}
}

/** Whether a carried value is one the call or its own rows hold (extract.ts callOf): a call's value, or a UNION's of
 * such alone; a stored row's field, and a UNION's with one among its members, are none. */
const callish = (f: Fixed | undefined): boolean =>
	f?.kind === "call" || (f?.kind === "union" && Arr.every(f.members, (m) => m.kind === "call"))

/** The field of a table's row a column of the table source `alias` of relation `rel` in form `form` holds, as a stored
 * row's field that source's read finds; none where that column is no field or its relation none. */
const tableColumn = (
	rel: Rel,
	form: TableForm,
	alias: string,
	column: Column
): Stored | undefined => {
	const at =
		form === "direct" ? column : form === "stacked" ? ROTATED[ROTATED[column]] : ROTATED[column]
	const field = rel === "X" ? undefined : FIELDS.get(at)
	return field === undefined
		? undefined
		: { kind: "stored", text: `stored ${relationOf(rel)}.${field}`, read: alias }
}

/** What the site `alias` of a query CTE carries where its query carries `f`: each stored row's field of the read that
 * site's instance finds, since each site reads the CTE's rows apart (facts.ts StoredField `uses`). */
const sitedAt = (alias: string, f: Fixed | undefined): Fixed | undefined => {
	const sited = (stored: Stored): Stored => ({ ...stored, read: `${alias} ${stored.read}` })
	switch (f?.kind) {
		case undefined:
		case "call":
			return f
		case "stored":
			return sited(f)
		case "union":
			return {
				kind: "union",
				members: Arr.map(f.members, (m) => (m.kind === "stored" ? sited(m) : m))
			}
	}
}

/**
 * What an enclosing core's own source carries in its column, as a query reads it correlated (extract.ts
 * enclosingBinding): its value the call or its own rows hold, a source of one row's column itself where it carries
 * none; nothing for a stored row's column, or a column of many own rows that carries none, which names no row outside
 * the core it stands in.
 */
type Outer = (alias: string) => Fixed | undefined

/** A query no enclosing core's source reaches. */
const noOuter: Outer = () => undefined

/**
 * What a drawn query's OWN_COLUMN carries (Fixed): a core's target, a plain or HAVING core's constant 1, a GROUP BY
 * core's column, carrying a value the call holds once, a fixed or one-row own source's, or a table source's column, or
 * equated with one through any chain of its WHERE's and its inner joins' equalities, the WHERE's first in their order,
 * each placeholder or constant anchoring before a column does, a value the call holds before a table's column; an
 * EXCEPT what its first core carries, each row being one of its; an INTERSECT what any core carries, each row being one
 * of every core's, a value the call holds before a table's column; a UNION only where every core carries the same value
 * the call holds, or each a value the call holds by itself or a table source's column, since no two cores read one
 * table source.
 */
const fixedOfQuery = (
	q: QuerySpec,
	path: string,
	scope: ReadonlyArray<string>,
	env: Env,
	outer: Outer
): Fixed | undefined => {
	const fixed = Arr.map(q.cores, (c, k) => fixedOfCore(c, `${path}c${k}`, scope, env, outer))
	const [first, ...rest] = fixed
	if (rest.length === 0 || q.op === "EXCEPT") {
		return first
	}
	if (q.op === "INTERSECT") {
		return Arr.findFirst(fixed, (t) => t !== undefined && t.kind !== "stored").pipe(
			Option.orElse(() => Arr.findFirst(fixed, (t) => t !== undefined)),
			Option.getOrUndefined
		)
	}
	if (
		first?.kind === "call" &&
		Arr.every(rest, (t) => t?.kind === "call" && t.text === first.text)
	) {
		return first
	}
	/** Every arm a value the call holds by itself or a stored row's field: each row holds one of them (extract.ts
	 * unionOf). */
	const members = Arr.flatMap(fixed, (t): ReadonlyArray<UnionMember | undefined> =>
		t?.kind === "call" && t.source
			? [{ kind: "call", text: t.text }]
			: t?.kind === "stored"
				? [t]
				: t?.kind === "union"
					? t.members
					: [undefined]
	)
	if (Arr.some(members, (m) => m === undefined)) {
		return undefined
	}
	const sorted = Arr.sort(
		Arr.dedupeWith(
			Arr.filter(members, (m): m is UnionMember => m !== undefined),
			(a: UnionMember, b: UnionMember) => valueOf(a) === valueOf(b)
		),
		Order.combine(
			Order.mapInput(Order.String, (m: UnionMember) => m.text),
			Order.mapInput(Order.String, valueOf)
		)
	)
	const [only] = sorted
	return Arr.isReadonlyArrayNonEmpty(sorted)
		? sorted.length === 1 && only?.kind === "call"
			? held(only.text)
			: { kind: "union", members: sorted }
		: undefined
}

/** A GROUP BY core's column carries what its first source's first column carries in every row (columnFixed); a plain or
 * HAVING core's the constant 1; a counting core's nothing. */
const fixedOfCore = (
	c: CoreSpec,
	path: string,
	scope: ReadonlyArray<string>,
	env: Env,
	outer: Outer
): Fixed | undefined => {
	switch (c.aggregate.kind) {
		case "none":
		case "having":
			return held(constantText(ONE))
		case "groupBy": {
			const sources = placed(c, path, env)
			const [first] = sources
			return columnFixed(c, sources, path, scope, env, outer, {
				alias: first.alias,
				column: first.kind === "table" ? "c_a" : OWN_COLUMN
			})
		}
		case "countStar":
		case "nested":
		case "call":
		case "orderedSet":
		case "window":
		case "windowCall":
			return undefined
	}
}

/**
 * What a column of one of a core's sources `sources` carries in every row, where it carries one, and what a column of
 * an enclosing core's own source in `scope` carries there (`outer`): a table's column its stacked WHERE fixes or the
 * stored row's field it is; a derived table's what its query fixes, else, of one row, the column itself; a query CTE's
 * what its query fixes; a VALUES list's or the context's what plainText says.
 */
const carriedIn =
	(sources: ReadonlyArray<PlacedSource>, scope: ReadonlyArray<string>, env: Env, outer: Outer) =>
	(alias: string, column: string): Fixed | undefined => {
		const source = Arr.findFirst(sources, (t) => t.alias === alias).pipe(Option.getOrUndefined)
		if (source === undefined) {
			return column === OWN_COLUMN && scope.includes(alias) ? outer(alias) : undefined
		}
		switch (source.kind) {
			case "table": {
				const at = Arr.findFirst(COLUMNS, (cn) => cn === column).pipe(Option.getOrUndefined)
				if (at === undefined) {
					return undefined
				}
				return (
					(source.form === "stacked" ? held(stackedFixed(source.inner, at)) : undefined) ??
					tableColumn(source.rel, source.form, alias, at)
				)
			}
			case "derived":
				return column === OWN_COLUMN
					? (fixedOfQuery(source.query, `${alias}q`, scope, env, outer) ??
							(oneRow(source.query)
								? { kind: "call", text: `${alias}.${OWN_COLUMN}`, source: false }
								: undefined))
					: undefined
			case "cte":
				return column === OWN_COLUMN
					? sitedAt(alias, fixedOfQuery(source.query, source.path, [], [], noOuter))
					: undefined
			case "plain":
				return column !== OWN_COLUMN ? undefined : held(plainText(source.own))
			case "probe":
			case "returning":
				return undefined
		}
	}

/**
 * What a column `target` of one of a core's sources carries in every row the core yields (extract.ts columnBindings):
 * what it carries itself (carriedIn), or what a column equated with it carries through any chain of the equalities
 * every row of the core states (statedSides), a value the call holds once anchoring before any its own rows carry, and
 * those before a table's column.
 */
const columnFixed = (
	c: CoreSpec,
	sources: Arr.NonEmptyReadonlyArray<PlacedSource>,
	path: string,
	scope: ReadonlyArray<string>,
	env: Env,
	outer: Outer,
	target: { readonly alias: string; readonly column: string }
): Fixed | undefined => {
	const around = carriedIn([], scope, env, outer)
	const equalities = statedSides(c, path, scope, env, outer, (alias, column) => ({
		kind: "column",
		name: `${alias}|${column}`,
		fixed: around(alias, column)
	}))
	const fixedOf = (side: Side): Fixed | undefined => {
		switch (side.kind) {
			case "value":
				return held(side.text)
			case "column":
				return side.fixed
		}
	}
	const nameOf = (side: Side): string | undefined => {
		switch (side.kind) {
			case "column":
				return side.name
			case "value":
				return undefined
		}
	}
	const once = equalityClosure(equalities, nameOf, (side) => fixedOf(side)?.kind === "call")
	const carried = equalityClosure(equalities, nameOf, (side) => callish(fixedOf(side)))
	const learned = equalityClosure(equalities, nameOf, (side) => fixedOf(side) !== undefined)
	const name = `${target.alias}|${target.column}`
	const anchor = once(name) ?? carried(name) ?? learned(name)
	const direct = carriedIn(sources, scope, env, outer)(target.alias, target.column)
	const anchored = anchor === undefined ? undefined : fixedOf(anchor)
	return (
		(callish(direct) ? direct : undefined) ??
		(callish(anchored) ? anchored : undefined) ??
		direct ??
		anchored
	)
}

/**
 * The equalities every row of a core states of the values it reads (extract.ts coreStated), each side as a core reading
 * the core sees it, `seen` resolving every name the core's own sources do not have: its tables' equalities, its WHERE's
 * in their order, then what the row each of its EXISTS filters finds states, then its ONs', then what the row each of
 * its derived tables yields states (extract.ts foundStated), each a query of one core that yields a row of its sources
 * its conditions hold (findsRows), a filter's seeing the core's own sources besides `scope`, a derived table's `scope`
 * alone, being no LATERAL one. A column of the core's own source carries what it carries (carriedIn), a filter's query
 * reading the core's columns correlated, its own query's values alone (callish, extract.ts enclosingBinding). A limited
 * or stacked table, a derived table too, states nothing another condition names: a LIMIT's core has no condition, and a
 * stacked one's equates its middle projection's columns, which no condition outside it names.
 */
const statedSides = (
	c: CoreSpec,
	path: string,
	scope: ReadonlyArray<string>,
	env: Env,
	outer: Outer,
	seen: (alias: string, column: string) => Side
): ReadonlyArray<readonly [Side, Side]> => {
	const sources = placed(c, path, env)
	const heldAt = carriedIn(sources, scope, env, outer)
	const aliases = new Set(Arr.map(sources, (s) => s.alias))
	const side = (alias: string, column: string): Side =>
		aliases.has(alias)
			? { kind: "column", name: `${alias}|${column}`, fixed: heldAt(alias, column) }
			: seen(alias, column)
	const owns = ownAliases(sources)
	const tables = Arr.flatMap(sources, (t) => (t.kind === "table" ? [t.alias] : []))
	const sideOf = (o: ResolvedOther): Side => {
		switch (o.kind) {
			case "param":
			case "cast":
				return { kind: "value", text: paramText(o.slot) }
			case "own":
				return side(o.alias, OWN_COLUMN)
			case "table":
			case "limited":
				return side(o.alias, "c_b")
			case "literal":
				return { kind: "value", text: constantText(LITERAL) }
		}
	}
	const pairOf = ({ table, e }: EqualityPlace): readonly [Side, Side] => {
		const mine = side(table.alias, e.column)
		const other = sideOf(resolveOther(e.other, owns, tables, scope))
		return e.flipped ? [other, mine] : [mine, other]
	}
	const correlated: Outer = (alias) => {
		const f = heldAt(alias, OWN_COLUMN)
		return callish(f) ? f : undefined
	}
	const found = (
		q: QuerySpec,
		at: string,
		sees: ReadonlyArray<string>,
		by: Outer
	): ReadonlyArray<readonly [Side, Side]> => {
		const [only, ...more] = q.cores
		return Arr.isReadonlyArrayNonEmpty(more) || !findsRows(only.aggregate)
			? []
			: statedSides(only, `${at}c0`, sees, env, by, side)
	}
	const { where, ons } = conditionParts(sources)
	return [
		...Arr.map(where, pairOf),
		...Arr.flatMap(c.filters, (f, j) =>
			f.kind === "exists" && !f.not
				? found(f.query, `${path}f${j}q`, [...scope, ...owns], correlated)
				: []
		),
		...Arr.map(ons, pairOf),
		...Arr.flatMap(sources, (s) =>
			s.kind === "derived" ? found(s.query, `${s.alias}q`, scope, outer) : []
		)
	]
}

/** Whether a core of aggregate `a` yields a row of its sources for each row they hold together: no GROUP BY, HAVING or
 * aggregate, a window call's among them, being none. */
const findsRows = (a: Aggregate): boolean => {
	switch (a.kind) {
		case "none":
		case "window":
		case "windowCall":
			return true
		case "groupBy":
		case "having":
		case "countStar":
		case "nested":
		case "call":
		case "orderedSet":
			return false
	}
}

/** A derived table's query over a table: every column of it, in the rotation's order, and a LIMIT where limited. */
const projectionOf = (
	rel: Rel,
	inner: string,
	form: Exclude<TableForm, "direct">
): OperandSelect => {
	const q = operandSelect(
		core(
			Arr.map(COLUMNS, (c) => targetAs(col(inner, ROTATED[c]), c)),
			[{ kind: "table", table: TABLES[rel], alias: inner }],
			[]
		)
	)
	return form === "plain" ? q : { ...q, limit: rowCount(lit.int(1, types.integer)) }
}

/** A stacked form's query: a projection of the table renamed again, under its WHERE's equalities. */
const stackedOf = (
	rel: Rel,
	alias: string,
	inner: ReadonlyArray<{ readonly column: Column; readonly slot: number }>
): OperandSelect => {
	const middle = `${alias}m`
	const [first, ...rest] = Arr.map(inner, (e) =>
		eq(col(middle, e.column), param(e.slot, types.integer))
	)
	return operandSelect(
		core(
			Arr.map(COLUMNS, (c) => targetAs(col(middle, ROTATED[c]), c)),
			[derived(projectionOf(rel, `${alias}t`, "plain"), middle, false)],
			first === undefined ? [] : [and([first, ...rest])]
		)
	)
}

/** The FROM source of a placed source. */
const fromSource = (
	p: PlacedSource,
	scope: ReadonlyArray<string>,
	env: Env,
	valueOf: (o: Other) => Expr
): FromSource => {
	switch (p.kind) {
		case "probe": {
			const columns = Arr.map(p.equalities, (e) => ({
				key: { kind: "column" as const, column: e.column },
				value: valueOf(e.other),
				schema: undefined
			}))
			return {
				kind: "probe",
				table: TABLES[p.rel],
				inner: `${p.alias}i`,
				by: p.by === "key" ? { kind: "key", columns } : { kind: p.by, columns, order: ["c_id"] },
				filter: [],
				columns: DRIVEN,
				alias: p.alias
			}
		}
		case "table":
			switch (p.form) {
				case "direct":
					return { kind: "table", table: TABLES[p.rel], alias: p.alias }
				case "plain":
				case "limited":
					return derived(projectionOf(p.rel, `${p.alias}t`, p.form), p.alias, false)
				case "stacked":
					return derived(stackedOf(p.rel, p.alias, p.inner), p.alias, false)
			}
		case "cte":
		case "returning":
			return cteRefAs(p.name, p.alias)
		case "derived":
			return derived(buildOperand(p.query, `${p.alias}q`, scope, env), p.alias, false)
		case "plain":
			switch (p.own) {
				case "arrays":
					return arrays(
						{
							kind: "columns",
							columns: [
								{
									definition: columnDefinition(OWN_COLUMN, types.integer),
									array: positionalValue(1),
									check: baseCheck
								}
							],
							ordinal: undefined
						},
						p.alias
					)
				case "values":
					return {
						kind: "values",
						rows: [[lit.int(1, types.integer)]],
						alias: p.alias,
						columns: [OWN_COLUMN]
					}
				case "function":
					return {
						kind: "function",
						call: call("generate_series", [lit.int(1, types.integer), lit.int(2, types.integer)]),
						alias: p.alias,
						columns: { kind: "named", names: [OWN_COLUMN], ordinality: false },
						lateral: false,
						rows: "operand"
					}
				case "context":
					return {
						kind: "context",
						context: "Session",
						columns: [
							{
								field: "sub",
								column: columnDefinition(OWN_COLUMN, types.integer),
								judged: types.integer
							}
						],
						refusal: { kind: "qualified", schema: "app", name: NO_TABLE, volatility: "VOLATILE" },
						claims: {
							kind: "verified",
							reader: { kind: "qualified", schema: "app", name: NO_TABLE, volatility: "VOLATILE" }
						},
						inner: `${p.alias}_row`,
						alias: p.alias
					}
			}
	}
}

/** A core's aggregate as its targets, GROUP BY and HAVING hold it. */
const aggregateParts = (
	a: Aggregate,
	column: Expr
): {
	readonly target: Expr
	readonly groupBy: ReadonlyArray<Expr>
	readonly having: ReadonlyArray<Expr>
} => {
	const plain = (
		target: Expr
	): {
		readonly target: Expr
		readonly groupBy: ReadonlyArray<Expr>
		readonly having: ReadonlyArray<Expr>
	} => ({
		target,
		groupBy: [],
		having: []
	})
	switch (a.kind) {
		case "none":
			return plain(ONE)
		case "groupBy":
			return { target: column, groupBy: [column], having: [] }
		case "having":
			return { target: ONE, groupBy: [], having: [eq(ONE, ONE)] }
		case "countStar":
			return plain(countStar())
		case "nested":
			return plain(firstNonNull([countStar(), lit.int(0, types.bigint)]))
		case "call":
			return plain(
				a.name === "array_agg"
					? groupArray(column, { kind: "unordered" })
					: a.name === "string_agg"
						? call(a.name, [column, lit.text(",", types.text)])
						: call(a.name, [column])
			)
		case "orderedSet":
			return plain({
				...call(a.name, a.name === "mode" ? [] : [lit.float(0.5, types.double)]),
				withinGroup: [asc(column)]
			})
		case "window":
			return plain({ ...countStar(), over: windowOf([], []) })
		case "windowCall":
			return plain({
				...call(a.name, a.name === "lead" || a.name === "lag" ? [column] : []),
				over: windowOf([], [])
			})
	}
}

/** A filter's expression. */
const filterExpr = (
	f: Filter,
	path: string,
	scope: ReadonlyArray<string>,
	env: Env,
	column: Expr
): Expr => {
	switch (f.kind) {
		case "exists":
			return (f.not ? notExists : exists)(writtenSublink, () =>
				buildOperand(f.query, `${path}q`, scope, env)
			)
		case "not":
			return not(filterExpr(f.inner, `${path}n`, scope, env, column))
		case "call":
			return qualifiedCall(
				{
					kind: "qualified",
					schema: "app",
					name: f.fn === "noTable" ? NO_TABLE : READS_TABLES,
					volatility: "VOLATILE"
				},
				[column]
			)
	}
}

/** A core's table source, as placed. */
type PlacedTable = Extract<PlacedSource, { readonly kind: "table" }>

/**
 * Where each of a core's tables' equalities stands, each with its table, in their order: in its WHERE (`on` none), or
 * in the ON of its join chain's source `on`, where it joins several sources and the equality is drawn there.
 */
interface EqualityPlace {
	readonly table: PlacedTable
	readonly e: Equality
	readonly on: number | undefined
}

const equalityPlaces = (
	sources: Arr.NonEmptyReadonlyArray<PlacedSource>
): ReadonlyArray<EqualityPlace> => {
	const tables = Arr.flatMap(sources, (s): ReadonlyArray<PlacedTable> =>
		s.kind === "table" ? [s] : []
	)
	return Arr.flatMap(tables, (table, k) =>
		Arr.map(table.equalities, (e): EqualityPlace => ({
			table,
			e,
			on: sources.length > 1 && e.inJoin ? 1 + (k % (sources.length - 1)) : undefined
		}))
	)
}

/** A core's tables' equalities in the order the extractor reads its conditions (Walk #core): its WHERE's (`where`),
 * then each ON's in its join chain's order (`ons`). */
const conditionParts = (
	sources: Arr.NonEmptyReadonlyArray<PlacedSource>
): { readonly where: ReadonlyArray<EqualityPlace>; readonly ons: ReadonlyArray<EqualityPlace> } => {
	const places = equalityPlaces(sources)
	return {
		where: Arr.filter(places, (p) => p.on === undefined),
		ons: Arr.flatMap(
			Array.from({ length: sources.length }, (_, i) => i),
			(i) => Arr.filter(places, (p) => p.on === i)
		)
	}
}

/** The conjuncts of a core's tables' equalities, each in its WHERE or in one of its join chain's ONs. */
const equalityConjuncts = (
	sources: Arr.NonEmptyReadonlyArray<PlacedSource>,
	scope: ReadonlyArray<string>
): { readonly where: ReadonlyArray<Expr>; readonly ons: ReadonlyArray<ReadonlyArray<Expr>> } => {
	const owns = ownAliases(sources)
	const tables = Arr.flatMap(sources, (s) => (s.kind === "table" ? [s.alias] : []))
	const where: Array<Expr> = []
	const ons: Array<Array<Expr>> = Arr.map(sources, () => [])
	for (const { table, e, on } of equalityPlaces(sources)) {
		const mine = col(table.alias, e.column)
		const other = otherExpr(resolveOther(e.other, owns, tables, scope))
		const conjunct = e.flipped ? eq(other, mine) : eq(mine, other)
		if (on === undefined) {
			where.push(conjunct)
		} else {
			Arr.getUnsafe(ons, on).push(conjunct)
		}
	}
	return { where, ons }
}

/** A core: its sources' FROM, a join chain where it reads several, its conditions, its aggregate and projection. */
const buildCore = (
	c: CoreSpec,
	path: string,
	scope: ReadonlyArray<string>,
	env: Env
): OperandCore => {
	const sources = placed(c, path, env)
	const within = [...scope, ...ownAliases(sources)]
	const owned = ownAliases(sources)
	const tabled = Arr.flatMap(sources, (t) => (t.kind === "table" ? [t.alias] : []))
	const from = Arr.map(sources, (p) =>
		fromSource(p, scope, env, (o) => otherExpr(resolveOther(o, owned, tabled, scope)))
	)
	const { where, ons } = equalityConjuncts(sources, scope)
	const filters = Arr.map(c.filters, (f, j) =>
		filterExpr(f, `${path}f${j}`, within, env, firstColumn(sources))
	)
	const [first, ...rest] = from
	const steps = Arr.map(rest, (source, i): JoinStep => {
		const on = Arr.getUnsafe(ons, i + 1)
		return Arr.isReadonlyArrayNonEmpty(on)
			? { kind: "on", source, on: and(on) }
			: { kind: "cross", source }
	})
	const items: ReadonlyArray<FromItem> = Arr.isReadonlyArrayNonEmpty(steps)
		? [{ kind: "joins", first, steps }]
		: [first]
	const parts = aggregateParts(c.aggregate, firstColumn(sources))
	const projected: ReadonlyArray<Target> = ((): ReadonlyArray<Target> => {
		const p = c.projection
		switch (p.kind) {
			case "plain":
				return []
			case "subquery":
				return [
					targetAs(
						subquery(writtenSublink, () => buildOperand(p.query, `${path}p`, within, env)),
						"q"
					)
				]
			case "array":
				return [
					targetAs(
						arrayQuery(writtenSublink, () => buildSelect(p.query, `${path}p`, within, env)),
						"q"
					)
				]
			case "exists":
				return [
					targetAs(
						exists(writtenSublink, () => buildOperand(p.query, `${path}p`, within, env)),
						"q"
					)
				]
		}
	})()
	const conjuncts = [...where, ...filters]
	const [w0, ...wRest] = conjuncts
	const whereExpr =
		w0 === undefined
			? undefined
			: c.nested && Arr.isReadonlyArrayNonEmpty(wRest)
				? and([w0, and(wRest)])
				: and([w0, ...wRest])
	return {
		...core(
			[targetAs(parts.target, OWN_COLUMN), ...projected],
			items,
			whereExpr === undefined ? [] : [whereExpr]
		),
		groupBy: parts.groupBy,
		having: parts.having
	}
}

const buildOperand = (
	q: QuerySpec,
	path: string,
	scope: ReadonlyArray<string>,
	env: Env
): OperandSelect =>
	operandSelect(
		setOp(
			q.op,
			Arr.map(q.cores, (c, k) => buildCore(c, `${path}c${k}`, scope, env))
		)
	)

const buildSelect = (
	q: QuerySpec,
	path: string,
	scope: ReadonlyArray<string>,
	env: Env
): Select => {
	const cores = Arr.map(q.cores, (c, k) =>
		proved("keyed", buildCore(c, `${path}c${k}`, scope, env))
	)
	const [first, second, ...rest] = cores
	const body: SelectBody =
		second === undefined ? first : setOperation(q.op, [first, second, ...rest])
	return select(body)
}

const tableOf = (t: TargetSpec): ObjectName => TABLES[t.rel]

/** A MERGE's WHEN clause, its condition `t.c_a = $7`. */
const mergeWhen = (w: WhenSpec): MergeWhen => {
	const condition = w.condition ? eq(col("t", "c_a"), param(7, types.integer)) : undefined
	switch (w.match) {
		case "MATCHED":
		case "NOT MATCHED BY SOURCE":
			return {
				match: w.match,
				condition: condition === undefined ? [] : [condition],
				action:
					w.action === "update"
						? {
								kind: "update",
								set: assignments(ungenerated, "t", [{ column: "c_b", value: ONE }])
							}
						: w.action === "delete"
							? { kind: "delete" }
							: { kind: "doNothing" }
			}
		case "NOT MATCHED":
			return {
				match: w.match,
				condition: condition === undefined ? [] : [condition],
				action:
					w.action === "insert"
						? { kind: "insert", row: [{ column: "c_id", value: ONE }] }
						: w.action === "insertDefault"
							? { kind: "insertDefault" }
							: { kind: "doNothing" }
			}
	}
}

/** A DML statement or CTE body, from its spec at `path`. */
const buildDml = (
	d: Dml,
	path: string,
	outer: With,
	env: Env,
	statement: Env
): Insert | Update | Delete | Merge => {
	switch (d.kind) {
		case "insert": {
			const conflict = d.conflict
			const proposal = proposalOf(d, statement)
			return {
				kind: "insert",
				with: outer,
				table: tableOf(d.target),
				alias: { kind: "table" },
				onConflict:
					conflict.kind === "none"
						? { kind: "none" }
						: conflict.kind === "constraint"
							? { kind: "constraint", constraint: "w_pk", action: { kind: "doNothing" } }
							: {
									kind: "columns",
									columns: conflict.columns,
									action:
										conflict.action === "doNothing"
											? { kind: "doNothing" }
											: conflict.action === "doSelect"
												? { kind: "doSelect", where: [] }
												: {
														kind: "doUpdate",
														set: assignments(ungenerated, "t", [{ column: "c_a", value: ONE }]),
														where: [],
														region: { kind: "rows", of: "a drawn upsert's rows" }
													}
								},
				returning: [],
				...(proposal !== undefined
					? {
							columns: ["c_id"],
							source: {
								kind: "query",
								query: buildSelect(proposal.query, `${path}i`, [], [proposal.cte])
							}
						}
					: d.source === undefined
						? d.params
							? {
									columns: COLUMNS,
									source: {
										kind: "values",
										rows: [
											[
												param(1, types.integer),
												param(2, types.integer),
												param(3, types.integer),
												ONE
											]
										]
									}
								}
							: { columns: ["c_id"], source: { kind: "values", rows: [[ONE]] } }
						: {
								columns: ["c_id"],
								source: { kind: "query", query: buildSelect(d.source, `${path}i`, [], env) }
							})
			}
		}
		case "update": {
			const c = buildCore(d.from, `${path}u`, [], env)
			return {
				kind: "update",
				with: outer,
				table: TABLES[d.rel],
				alias: "t",
				set: assignments(ungenerated, "t", [{ column: "c_a", value: ONE }]),
				from: c.from,
				where: keyedWhere(c.where, d.keyed),
				returning: [],
				region: { kind: "rows", of: "a drawn update's rows" }
			}
		}
		case "delete": {
			const c = buildCore(d.using, `${path}d`, [], env)
			return {
				kind: "delete",
				with: outer,
				table: tableOf(d.target),
				alias: "t",
				using: c.from,
				where: keyedWhere(c.where, d.keyed),
				returning: []
			}
		}
		case "merge":
			return {
				kind: "merge",
				with: outer,
				table: TABLES[d.rel],
				alias: "t",
				using: derived(buildOperand(d.using, `${path}m`, [], env), `${path}m`, false),
				on: eq(col("t", "c_id"), col(`${path}m`, OWN_COLUMN)),
				whens: Arr.map(d.whens, mergeWhen),
				returning: [],
				region: { kind: "rows", of: "a merge's matched rows" }
			}
	}
}

/** An UPDATE's or a DELETE's WHERE, its target's `keyed` column bound to `$8` before its FROM's conditions. */
const keyedWhere = (where: ReadonlyArray<Expr>, keyed: Column | undefined): ReadonlyArray<Expr> => [
	...(keyed === undefined ? [] : [eq(col("t", keyed), param(8, types.integer))]),
	...nestedConjuncts(where)
]

/**
 * The query CTE an INSERT proposes alone, by its index among the statement's query CTEs (Dml `proposes`), with the query
 * of one plain core over it alone that its source is, a CTE source the env holds at 0; none where it proposes none or
 * the statement defines no query CTE.
 */
const proposalOf = (
	d: Extract<Dml, { readonly kind: "insert" }>,
	statement: Env
): { readonly cte: Env[number]; readonly query: QuerySpec } | undefined => {
	const queries = Arr.filter(statement, (e) => e.kind === "query")
	const cte =
		d.proposes === undefined ? undefined : queries[d.proposes % Math.max(queries.length, 1)]
	return cte === undefined
		? undefined
		: {
				cte,
				query: {
					cores: [
						{
							sources: [{ kind: "own", own: "cte", at: 0 }],
							filters: [],
							aggregate: { kind: "none" },
							projection: { kind: "plain" },
							nested: false
						}
					],
					op: "UNION"
				}
			}
}

/** A statement's CTEs as its sources may name them: none where it defines none. */
const envOf = (ctes: ReadonlyArray<CteSpec>): Env => {
	const named = Arr.map(ctes, (c, i): Env[number] => {
		switch (c.kind) {
			case "query":
				return { kind: "query", name: `c${i}`, path: `c${i}q`, query: c.query }
			case "dml":
				return { kind: "returning", name: `c${i}`, rows: undefined }
		}
	})
	return Arr.map(named, (e, i): Env[number] => {
		const c = Arr.getUnsafe(ctes, i)
		return e.kind === "returning" && c.kind === "dml"
			? { ...e, rows: insertedRowsOf(c.dml, e.name, named) }
			: e
	})
}

/** A writing CTE's rows as its readers read them (InsertedRows), by the source buildDml gives it at `path`. */
const insertedRowsOf = (d: Dml, path: string, statement: Env): InsertedRows | undefined => {
	if (d.kind !== "insert" || d.conflict.kind !== "none") {
		return undefined
	}
	const proposal = proposalOf(d, statement)
	return proposal !== undefined
		? { query: proposal.query, path: `${path}i`, env: [proposal.cte] }
		: d.source === undefined
			? undefined
			: { query: d.source, path: `${path}i`, env: [] }
}

export const buildStatement = (s: StatementSpec): SqlStatement => {
	switch (s.kind) {
		case "schema":
			return { kind: "createSchema", name: "app" }
		case "select":
		case "dml": {
			const env = envOf(s.ctes)
			const ctes = Arr.flatMap(s.ctes, (c, i): ReadonlyArray<Cte> => {
				const name = `c${i}`
				switch (c.kind) {
					case "query":
						return [
							{
								name,
								materialized: "planner",
								use: "read",
								query: buildOperand(c.query, `${name}q`, [], [])
							}
						]
					case "dml":
						return [
							{
								name,
								materialized: "planner",
								use: "read",
								query: buildDml(c.dml, name, { kind: "none" }, [], env)
							}
						]
				}
			})
			const outer: With = Arr.isReadonlyArrayNonEmpty(ctes)
				? { kind: "ctes", recursive: false, ctes }
				: { kind: "none" }
			return s.kind === "select"
				? { ...buildSelect(s.query, "q", [], env), with: outer }
				: buildDml(s.dml, "", outer, env, env)
		}
	}
}

type Mode = "positive" | "negated" | "counted" | "probe" | "arbiter"

/** A probe's mode, by what opened it: an EXISTS's, a scan at the statement's snapshot; a MERGE's NOT MATCHED, an arbitration. */
type Probing = "probe" | "arbiter"

type Polarity = "positive" | "negated" | "both"

/** A read as the oracle expects it, ReadFact's fields, and the writes its rows feed. */
export interface Expected {
	readonly relation: string
	readonly mode: Mode
	readonly group: ReadonlyArray<string> | undefined
	readonly binding: string | undefined
	readonly rows: "one" | "many" | undefined
}

/**
 * A fact as the comparison reads it, in its body (`body`) of its statement: its group's fields, what they are bound to
 * in their order, a stored row's field by the relation of the read that finds it, in its body or a query CTE's its uses
 * reach (Binding `stored`), and how many groups the call's own bindings read (seals.ts callGroup), side by side.
 */
export const expectedOf = (
	r: ReadFact,
	body: Pick<BodyFacts<SiteCore>, "reads" | "uses">,
	statement: StatementFacts
): Expected => ({
	relation: r.relation,
	mode: r.mode,
	group: r.bound.length === 0 ? undefined : Arr.map(r.bound, (b) => b.field),
	binding:
		r.bound.length === 0
			? undefined
			: Arr.join(
					Arr.map(r.bound, ({ by }) => boundText(by, body, statement)),
					","
				),
	rows: callGroup(r)?.rows
})

/** A binding's text as the comparison reads it: a stored row's field by the relation of the read that finds it, a
 * UNION's arms each so, an arm's UNION's each, each once, sorted, a class by its anchor, the member the specification
 * anchors it at; any other as bindingText spells it. */
const boundText = (
	by: ReadBinding,
	body: Pick<BodyFacts<SiteCore>, "reads" | "uses">,
	statement: StatementFacts
): string => {
	/** The texts of a UNION's arms, an arm's UNION's arms' each. */
	const leaves = (arm: ReadBinding): ReadonlyArray<string> =>
		arm.kind === "union" ? Arr.flatMap(arm.arms, leaves) : [boundText(arm, body, statement)]
	switch (by.kind) {
		case "stored":
			return `stored ${Arr.getUnsafe(storedBody(body, by.at.uses, statement).reads, by.at.read).relation}.${by.at.field}`
		case "class":
			return boundText(by.members[0], body, statement)
		case "union":
			return `union [${Arr.join(Arr.sort(Arr.dedupe(leaves(by)), Order.String), ", ")}]`
		case "param":
		case "context":
		case "input":
		case "constant":
		case "own":
		case "proposed":
		case "computed":
		case "placed":
			return bindingText(by)
	}
}

/** The body a stored binding's uses reach from `body` (Binding `stored`). */
const storedBody = (
	body: Pick<BodyFacts<SiteCore>, "reads" | "uses">,
	uses: ReadonlyArray<number>,
	statement: StatementFacts
): Pick<BodyFacts<SiteCore>, "reads" | "uses"> =>
	Arr.reduce(uses, body, (at, use) =>
		Arr.getUnsafe(statement.ctes, Arr.getUnsafe(at.uses, use).cte)
	)

/** How many groups a read's bindings but stored rows' read (certify.ts CallGroup `rows`), none where it binds none. */
const callRows = (
	bound: ReadonlyArray<{ readonly rows: "one" | "many" | "stored" }>
): "one" | "many" | undefined => {
	const call = Arr.filter(bound, (b) => b.rows !== "stored")
	return Arr.isReadonlyArrayNonEmpty(call)
		? Arr.every(call, (b) => b.rows === "one")
			? "one"
			: "many"
		: undefined
}

/**
 * What the rows a write makes through a place are joined with, as the specification states it (extract.ts
 * statementFacts joinedOf): a read, by its place among the statement's (Expect `reads`); or a disjunction of places of
 * its own, its arms: a UNION's, each row one arm's (`any`), or the closure of a negated core's rows (`universal`), each
 * condition of them an arm, a row made where one of them fails for each, which holds where they are none.
 */
type Joins =
	| { readonly kind: "read"; readonly read: number }
	| { readonly kind: "any" | "universal"; readonly arms: Array<Array<Joins>> }

/** Where a read stands: its polarity, whether a count stands over it, the probe it is a source of (Probing), none
 * outside every probe, the writes its rows feed, the own sources' aliases it sees, the probes above it, the
 * innermost core it stands in, where it stands among what the rows of the writes it feeds are joined with (Joins), and
 * the closure of the negated core whose rows it stands among (Joins `universal`), whose conditions are its arms. */
interface Place {
	readonly polarity: Polarity
	readonly counted: boolean
	readonly probe: Probing | undefined
	readonly feeds: ReadonlyArray<number>
	readonly scope: ReadonlyArray<string>
	readonly probes: ReadonlyArray<number>
	readonly core: number | undefined
	readonly joins: Array<Joins>
	readonly closure: Array<Array<Joins>> | undefined
}

/** A statement's top, but for its own place among what rows are joined with (Expect `atTop`). */
const topPlace: Omit<Place, "joins"> = {
	polarity: "positive",
	counted: false,
	probe: undefined,
	feeds: [],
	scope: [],
	probes: [],
	core: undefined,
	closure: undefined
}

/** A place nothing standing at joins a row: an EXCEPT's later arms, an INTERSECT's under a negation. */
const nowhere = (): Array<Joins> => []

const flip = (p: Polarity): Polarity =>
	p === "positive" ? "negated" : p === "negated" ? "positive" : "both"

/** What the oracle saw of a case, the shapes a coverage requirement names. */
export type Shape =
	| "a positive read"
	| "a negated read"
	| "a counted read"
	| "a probe read"
	| "an arbiter read"
	| "a read either way"
	| "a read no relation names"
	| "a group bound by a placeholder"
	| "a group bound by an own column"
	| "a group bound by an enclosing core's column"
	| "a law column bound by a read that arbitrates nothing"
	| "a write's positive reads"
	| "a clause of a UNION's arms"
	| "a universal's read joined"
	| "a MERGE"
	| "a MERGE's NOT MATCHED arbiter"
	| "a CTE read where it is named"
	| "two query CTEs one statement reads"
	| "one query CTE read by sites feeding different writes"
	| "a CTE's write"
	| "an EXCEPT arm"
	| "NOT flipped back"
	| "an aggregate inside COALESCE"
	| "a HAVING"
	| "an ordered-set aggregate"
	| "a window call"
	| "a function that may read tables"
	| "an ON CONFLICT arbiter over its conflict columns"
	| "a DO UPDATE"
	| "a target bound by its WHERE"
	| "a statement no member sends"
	| "a projection keyed by the conditions of the core that reads it"
	| "a projection outside conditions do not key"
	| "an ON CONFLICT bound by the parameters its row carries"
	| "a group keyed through two derived tables"
	| "a grouped count judged by its own rows"
	| "an ungrouped count judged by the core its value lands in"
	| "an output's count of its own rows"
	| "a probed core reading a one-core derived table or CTE"
	| "a probed core reading a UNION"
	| "a probed core reading an INTERSECT or an EXCEPT"
	| "a probed core reading an aggregate with no GROUP BY"
	| "a probed core reading a probe"
	| "a probe at a key"
	| "a probe at a group"
	| "a writing CTE's RETURNING read as the call's own rows"
	| "an INSERT proposing a query CTE alone"
	| "a probe at a group's last row"
	| "a group bound by the context's fact"
	| "a group bound by a column its own source's query fixes"
	| "a group bound by the row another table's read finds"
	| "a group bound by the row a query CTE's read finds"
	| "an ON CONFLICT bound by the value its source query fixes"
	| "a group bound by a derived table of the context's fact, one value"
	| "a group bound by a derived table of the context's fact and VALUES, one per row"

/** A column of a table read with what its conditions equate it with. */
interface Bound {
	readonly column: Column
	readonly other: ModelOther
}

/**
 * The other side of an equality as the model reads it: a resolved other side, or a column of another table of the
 * core (`incoming`), the side an equality that other table states reads this one by: its column `column`.
 */
type ModelOther =
	| ResolvedOther
	| { readonly kind: "incoming"; readonly alias: string; readonly column: Column }

/**
 * One side of an equality over a table read's conditions as the model's closure reads it: a column of the read's own
 * table (`mine`), by the table's column; a side the model binds by what it is (`other`), a column named where it is one
 * (`name`), none for a value; or a column of another source the model binds as it computes (`fixed`).
 */
type Term =
	| { readonly kind: "mine"; readonly column: Column }
	| { readonly kind: "other"; readonly name: string | undefined; readonly other: ModelOther }
	| {
			readonly kind: "fixed"
			readonly name: string
			readonly binds: Binds | undefined
			/** The table and its column it stands for, whose read's row a stored binding names. */
			readonly from: { readonly alias: string; readonly column: Column }
	  }

/** A read's own column `column` equal to `other`, as its equality states it, the column first. */
const boundPair = (b: Bound): readonly [Term, Term] => [
	{ kind: "mine", column: b.column },
	{ kind: "other", name: otherName(b.other), other: b.other }
]

/** The name a closure joins an other side by: a column by its source's alias and name, none for a value. */
const otherName = (o: ModelOther): string | undefined => {
	switch (o.kind) {
		case "own":
			return `${o.alias}|${OWN_COLUMN}`
		case "table":
		case "limited":
			return `${o.alias}|c_b`
		case "incoming":
			return `${o.alias}|${o.column}`
		case "param":
		case "literal":
		case "cast":
			return undefined
	}
}

/**
 * What a side binds a column equal to it to: a value the call holds or its own rows carry (`call`), or a column of a
 * table's source, or one a derived table carries up from one (`stored`), ranked after every call binding: the field of
 * the row that source's read finds, by its text and its value (valueOf), or, where that column is no field, the derived
 * table's column itself, one per row (`rows` many).
 */
type Binds =
	| {
			readonly kind: "call"
			readonly text: string
			readonly rows: "one" | "many"
			/** Whether the call holds it by itself (facts.ts heldByCall): a placeholder's, the context's claim, a
			 * constant, or what an own source's query fixes; never an own source's column itself. */
			readonly held: boolean
			/** Whether it names the value (extract.ts bindingsOf `naming`): any but an own source's column that carries
			 * no binding, which a class binds only where it holds nothing else. */
			readonly names: boolean
	  }
	| {
			readonly kind: "stored"
			readonly text: string
			readonly value: string
			readonly rows: "stored"
	  }

/**
 * What a side carrying `f` in every row binds a column equal to it to (Binds), as an own source's column carrying it
 * does (Expect bound): a value the call holds once, by itself where it is one (Fixed `source`); a UNION's of such
 * values, one per row; a stored row's field, or a UNION's with one among its members, ranked after every call binding.
 */
const bindsOf = (f: Fixed): Binds => {
	switch (f.kind) {
		case "call":
			return { kind: "call", text: f.text, rows: "one", held: f.source, names: f.source }
		case "union":
			return callish(f)
				? { kind: "call", text: unionText(f.members), rows: "many", held: true, names: true }
				: { kind: "stored", text: unionText(f.members), value: valueOf(f), rows: "stored" }
		case "stored":
			return { kind: "stored", text: f.text, value: valueOf(f), rows: "stored" }
	}
}

/** What a side binds a column to, as an agreement compares it (valueOf): a call binding's text, a stored one's value. */
const bindsValue = (b: Binds): string => {
	switch (b.kind) {
		case "call":
			return b.text
		case "stored":
			return b.value
	}
}

/** A side the model binds by what it is (Term `other`). */
const otherTerm = (o: ModelOther): Term => ({ kind: "other", name: otherName(o), other: o })

/** An equality's two sides, the table's column `mine` and its other side `other`, in the order it states them. */
const oriented = (e: Equality, mine: Term, other: Term): readonly [Term, Term] =>
	e.flipped ? [other, mine] : [mine, other]

/** A column `column` of a core's table `table` as a side of a read's equality of another table: a direct or plain
 * table's by the row its read finds (ModelOther `incoming`); a limited or stacked one's as its derived table carries
 * it, a stacked one's fixed by its WHERE where it fixes it, else a field of its read's row, else the derived table's
 * column itself, one per row. */
const columnTerm = (table: PlacedTable, column: Column): Term => {
	const name = `${table.alias}|${column}`
	if (table.form === "direct" || table.form === "plain") {
		return { kind: "other", name, other: { kind: "incoming", alias: table.alias, column } }
	}
	if (column === "c_b") {
		return { kind: "other", name, other: { kind: "limited", alias: table.alias } }
	}
	const fixed = table.form === "stacked" ? stackedFixed(table.inner, column) : undefined
	const stored = tableColumn(table.rel, table.form, table.alias, column)
	return {
		kind: "fixed",
		name,
		from: { alias: table.alias, column },
		binds:
			fixed !== undefined
				? { kind: "call", text: fixed, rows: "one", held: true, names: true }
				: stored !== undefined
					? bindsOf(stored)
					: {
							kind: "call",
							text: `${table.alias}.${column}`,
							rows: "many",
							held: false,
							names: false
						}
	}
}

/**
 * A core as the walk prepares it (Expect prepared): its sources, its own sources' aliases (`owns`) and the names its
 * conditions see (`within`, its scope and those), an other side as it resolves one (`resolve`), the equalities that read
 * a table (`keyedBy`) and its equalities as a read of a table of it reads them (`pairsOf`), and what every row of it
 * states as a core it stands in reads it (`stated`, extract.ts coreStated): its WHERE's tables' equalities, what the
 * row each EXISTS filter finds states, its ONs', and what the row each derived table yields states, each side a column
 * of a source or a value.
 */
interface Prepared {
	readonly sources: Arr.NonEmptyReadonlyArray<PlacedSource>
	readonly owns: ReadonlyArray<string>
	readonly within: ReadonlyArray<string>
	readonly resolve: (o: Other) => ResolvedOther
	readonly keyedBy: (t: PlacedTable) => ReadonlyArray<Bound>
	readonly pairsOf: (
		t: PlacedTable,
		column: (c: Column) => Column,
		touching: boolean
	) => ReadonlyArray<readonly [Term, Term]>
	readonly stated: ReadonlyArray<readonly [Term, Term]>
}

/** Whether an aggregate makes its core count: every kind but none, a window call's among them. */
const counts = (a: Aggregate): boolean => a.kind !== "none"

/**
 * A row source of a core as the oracle states it (StatementFacts.cores): a read by its key and the probes above it, a
 * core by its number, or a UNION's arms.
 */
type Rows =
	| { readonly kind: "read"; readonly key: string; readonly probes: ReadonlyArray<number> }
	| { readonly kind: "core"; readonly core: number }
	| { readonly kind: "union"; readonly arms: ReadonlyArray<ReadonlyArray<Rows>> }

/** One statement's expected facts, built by restating the domain over its spec. */
class Expect {
	readonly reads: Array<Expected & { readonly feeds: ReadonlyArray<number> }> = []
	/** What stands at the statement's top among what the rows of its writes are joined with (Joins). */
	readonly joins: Array<Joins> = []
	readonly tail: Array<Expected> = []
	/** What each INSERT proposes, by the relation it writes: each column it writes at the value its row carries there,
	 * where it carries one (extract.ts Arbitration `values`). */
	readonly proposed: Array<{
		readonly relation: string
		readonly fields: ReadonlyArray<{ readonly field: string; readonly value: string }>
	}> = []
	readonly writes: Array<{
		readonly relation: string
		readonly op: "insert" | "update" | "delete"
	}> = []
	readonly shapes = new Set<Shape>()
	/** Every query CTE a source reads, by its path. */
	readonly ctes = new Set<string>()
	/** The writes each site reading a query CTE feeds, by the CTE's path, the polarity it is read at and whether it is
	 * counted, which name its instance beside them. */
	readonly cteFeeds = new Map<string, Set<string>>()
	readonly written: ReadonlySet<string>
	/** Every own source placed so far that is one row of values the call holds once (oneRow), by its alias. */
	readonly oneRows = new Set<string>()
	/** Every own source placed so far whose query carries something in its column (fixedOfQuery), and every VALUES
	 * list, whose one row's constant its column carries (plainText), by its alias. */
	readonly fixedOwn = new Map<string, Fixed>()
	/** Every query CTE's source placed so far, by its alias. */
	readonly cteSources = new Set<string>()
	/** Every stacked table placed so far whose WHERE fixes the column an equality reads it by, c_b (stackedFixed), with
	 * that value's text, by its alias. */
	readonly fixedStacked = new Map<string, string>()

	/** Every context's fact placed so far, by its alias, whose one column binds by the context's claim (CONTEXT_TEXT). */
	readonly contexts = new Set<string>()

	/**
	 * What an enclosing core's own source `alias` carries in its column as a query it encloses reads it correlated
	 * (Outer): what its query fixes, but a stored row's column; the context's claim; else, of a source of one row, the
	 * column itself; nothing for a source of many rows.
	 */
	enclosing(alias: string): Fixed | undefined {
		const carried = this.fixedOwn.get(alias)
		if (carried !== undefined) {
			return callish(carried) ? carried : undefined
		}
		if (this.contexts.has(alias)) {
			return held(CONTEXT_TEXT)
		}
		return this.oneRows.has(alias)
			? { kind: "call", text: `${alias}.${OWN_COLUMN}`, source: false }
			: undefined
	}
	/** Every direct or renaming table placed so far, by its alias, with its relation and form. */
	readonly tablesAt = new Map<string, { readonly rel: Rel; readonly form: "direct" | "plain" }>()
	/** Each direct or plain table's read placed so far, by its alias: its equalities as it reads them and its table's
	 * column each of its columns is. */
	readonly readPairs = new Map<
		string,
		{ readonly pairs: ReadonlyArray<readonly [Term, Term]>; readonly column: (c: Column) => Column }
	>()

	/** Every stacked table placed so far, by its alias, with its relation: its c_b is its inner read's c_id, field id. */
	readonly stackedAt = new Map<string, Rel>()

	/** What a column of a direct or renaming table binds a column equal to it by: that field of the row its read finds
	 * (tableColumn), a renaming's column its table's ROTATED one; none where it is no field or its relation none. */
	storedAt(alias: string, column: Column): Stored | undefined {
		const at = this.tablesAt.get(alias)
		return at === undefined ? undefined : tableColumn(at.rel, at.form, alias, column)
	}

	/** What a side binds a column equal to it to (Binds), none for one that binds nothing (otherText): a fixed own
	 * column's or stacked column's value once (fixedOwn, fixedStacked), the context's claim, another table's column that
	 * is a field; a column of no field binds nothing, so a later equality of the column binds it, as the extractor's
	 * bindingsOf skips an equality that binds nothing. */
	bound(o: ModelOther): Binds | undefined {
		if (o.kind === "table" || o.kind === "incoming") {
			const stored = this.storedAt(o.alias, o.kind === "table" ? "c_b" : o.column)
			return stored === undefined ? undefined : bindsOf(stored)
		}
		if (o.kind === "limited") {
			const stacked = this.stackedAt.get(o.alias)
			if (stacked !== undefined && stacked !== "X" && !this.fixedStacked.has(o.alias)) {
				return bindsOf({ kind: "stored", text: `stored ${relationOf(stacked)}.id`, read: o.alias })
			}
		}
		const carried = o.kind === "own" ? this.fixedOwn.get(o.alias) : undefined
		if (carried !== undefined) {
			return bindsOf(carried)
		}
		const fixed =
			o.kind === "own"
				? this.contexts.has(o.alias)
					? CONTEXT_TEXT
					: undefined
				: o.kind === "limited"
					? this.fixedStacked.get(o.alias)
					: undefined
		if (fixed !== undefined) {
			return { kind: "call", text: fixed, rows: "one", held: true, names: true }
		}
		const text = otherText(o)
		if (text === undefined) {
			return undefined
		}
		return {
			kind: "call",
			text,
			rows:
				o.kind === "param" ||
				o.kind === "literal" ||
				(o.kind === "own" && this.oneRows.has(o.alias))
					? "one"
					: "many",
			held: o.kind === "param" || o.kind === "literal",
			names: o.kind === "param" || o.kind === "literal"
		}
	}
	/** Each read's key with its base mode and the count of probes above it, and each probe's gated writes. */
	readonly based: Array<string> = []
	readonly probes: Array<{
		readonly gates: ReadonlyArray<number>
		readonly core: number | undefined
		readonly chain: ReadonlyArray<number>
	}> = []
	/** Each core's row sources, by number, as the comparison renders them. */
	readonly cores: Array<ReadonlyArray<Rows>> = []

	/** The INSERTs' proposals a probe of a written relation is judged by (agreesWithProposals): a first walk's, since an
	 * INSERT's source is walked before its proposal is known. */
	readonly proposals: Expect["proposed"]

	constructor(written: ReadonlySet<string>, proposals: Expect["proposed"]) {
		this.written = written
		this.proposals = proposals
	}

	/** Whether a probe of `relation` binding `fields` binds no field to another value than an INSERT of it proposes
	 * there, every INSERT of it apart: then the unique check deciding each proposed row decides the probe's read. */
	agreesWithProposals(
		relation: string,
		fields: ReadonlyArray<{ readonly field: string; readonly value: string }>
	): boolean {
		const of = Arr.filter(this.proposals, (p) => p.relation === relation)
		return (
			of.length === 0 ||
			Arr.some(of, (p) =>
				Arr.every(fields, (b) => {
					const at = Arr.findFirst(p.fields, (x) => x.field === b.field).pipe(Option.getOrUndefined)
					return at === undefined || at.value === b.value
				})
			)
		)
	}

	/** The place `next`, entered from `place`: where it flips the polarity or starts a count, a probe of its own. */
	enter(place: Place, next: Place): Place {
		return this.opening(place, next, undefined)
	}

	/** `enter`, a grouped core's probe judged by that core's own rows (`own`), any other by the core it stands in. */
	opening(place: Place, next: Place, own: number | undefined): Place {
		if (next.polarity === place.polarity && (place.counted || !next.counted)) {
			return next
		}
		const id = this.probes.length
		this.probes.push(
			own === undefined
				? { gates: place.feeds, core: place.core, chain: place.probes }
				: { gates: place.feeds, core: own, chain: [...place.probes, id] }
		)
		return { ...next, probes: [...place.probes, id] }
	}

	mode(place: Place, relation: string, probeable: boolean): Mode {
		if (probeable && place.probe !== undefined && this.written.has(relation)) {
			return place.probe
		}
		if (place.polarity !== "positive") {
			return "negated"
		}
		return place.counted ? "counted" : "positive"
	}

	/** The statement's top, feeding `feeds`. */
	atTop(feeds: ReadonlyArray<number>): Place {
		return { ...topPlace, feeds, joins: this.joins }
	}

	/** A disjunction standing at `place`, of no arm yet, by its arms. */
	disjunction(place: Place, kind: "any" | "universal"): Array<Array<Joins>> {
		const arms: Array<Array<Joins>> = []
		place.joins.push({ kind, arms })
		return arms
	}

	/** A fresh arm of the disjunction of `arms`. */
	arm(arms: Array<Array<Joins>>): Array<Joins> {
		const arm: Array<Joins> = []
		arms.push(arm)
		return arm
	}

	/** Where a condition of the rows `place` reads stands: under a negation, an arm of their closure, a universal's of
	 * its own where they stand in none, since such rows are made where one condition fails for each; elsewhere where
	 * they stand. */
	conditioned(place: Place): Place {
		return place.polarity === "negated"
			? {
					...place,
					joins: this.arm(place.closure ?? this.disjunction(place, "universal")),
					closure: undefined
				}
			: { ...place, closure: undefined }
	}

	/**
	 * What every row write `write` makes through `joins` is joined with, as clauses one alternative of each of which
	 * finds a row for it: each positive read feeding it, a clause of its own; and each disjunction by what its arms are
	 * (disjoined), a universal's clause of no alternative, which holds where its rows are none, dropped.
	 */
	joinedAt(joins: ReadonlyArray<Joins>, write: number): Clauses {
		return conjunction(
			Arr.flatMap(joins, (j): Clauses => {
				if (j.kind === "read") {
					const r = Arr.getUnsafe(this.reads, j.read)
					return r.mode === "positive" && r.feeds.includes(write)
						? [[{ key: readKey(r), relation: r.relation }]]
						: []
				}
				const clauses = disjoined(Arr.map(j.arms, (arm) => this.joinedAt(arm, write)))
				const kept =
					j.kind === "universal" ? Arr.filter(clauses, Arr.isReadonlyArrayNonEmpty) : clauses
				if (j.kind === "any" && Arr.some(kept, (clause) => clause.length > 1)) {
					this.shapes.add("a clause of a UNION's arms")
				}
				if (j.kind === "universal" && Arr.isReadonlyArrayNonEmpty(kept)) {
					this.shapes.add("a universal's read joined")
				}
				return kept
			})
		)
	}

	/** What every row write `write` makes is joined with, from the statement's top (joinedAt). */
	joinedOf(write: number): Clauses {
		return this.joinedAt(this.joins, write)
	}

	read(fact: Expected, feeds: ReadonlyArray<number>, place: Place): Rows {
		place.joins.push({ kind: "read", read: this.reads.length })
		this.reads.push({ ...fact, feeds })
		const base: Mode = Arr.some(["?function:", "?statement:"], (prefix) =>
			Str.startsWith(prefix)(fact.relation)
		)
			? "negated"
			: fact.mode === "arbiter" || fact.mode === "probe"
				? fact.mode
				: "positive"
		this.based.push(`${readKey(fact)}|${base}|${place.probes.length}`)
		this.shapes.add(
			fact.mode === "positive"
				? "a positive read"
				: fact.mode === "negated"
					? "a negated read"
					: fact.mode === "counted"
						? "a counted read"
						: fact.mode === "probe"
							? "a probe read"
							: "an arbiter read"
		)
		if (place.polarity === "both") {
			this.shapes.add("a read either way")
		}
		return { kind: "read", key: readKey(fact), probes: place.probes }
	}

	/** What a term of an equality binds a column of its class to (Binds), none for the read's own column. */
	termBinds(t: Term): Binds | undefined {
		return t.kind === "mine" ? undefined : t.kind === "fixed" ? t.binds : this.bound(t.other)
	}

	/**
	 * What binds the read's own column `column` under its equalities `pairs` (table): its class's anchor, and what it
	 * binds; a column of another table's read the binding that read binds its field to, where the call holds it by
	 * itself (extract.ts foundField), the reads `resolving` apart, which closes a cycle of such reads.
	 */
	anchorOf(
		pairs: ReadonlyArray<readonly [Term, Term]>,
		column: Column,
		resolving: ReadonlySet<string>
	): { readonly other: ModelOther | undefined; readonly at: Binds } | undefined {
		const nameOf = (t: Term): string | undefined =>
			t.kind === "mine" ? `mine|${t.column}` : t.name
		const naming = (t: Term): boolean => {
			const b = this.termBinds(t)
			return b?.kind === "call" && b.names
		}
		const once = equalityClosure(
			pairs,
			nameOf,
			(t) => naming(t) && this.termBinds(t)?.rows === "one"
		)
		const carried = equalityClosure(pairs, nameOf, naming)
		const learned = equalityClosure(pairs, nameOf, (t) => this.termBinds(t)?.kind === "stored")
		const owned = equalityClosure(pairs, nameOf, (t) => this.termBinds(t)?.kind === "call")
		const name = `mine|${column}`
		const anchor = once(name) ?? carried(name) ?? learned(name) ?? owned(name)
		const at = anchor === undefined ? undefined : this.termBinds(anchor)
		if (anchor === undefined || at === undefined) {
			return undefined
		}
		const other = anchor.kind === "other" ? anchor.other : undefined
		const from =
			anchor.kind === "fixed"
				? anchor.from
				: other?.kind === "table" || other?.kind === "limited"
					? { alias: other.alias, column: "c_b" as const }
					: other?.kind === "incoming"
						? { alias: other.alias, column: other.column }
						: undefined
		const read = from === undefined ? undefined : this.readPairs.get(from.alias)
		if (
			at.kind !== "stored" ||
			from === undefined ||
			read === undefined ||
			resolving.has(from.alias)
		) {
			return { other, at }
		}
		const found = this.anchorOf(
			read.pairs,
			read.column(from.column),
			new Set([...resolving, from.alias])
		)
		return found?.at.kind === "call" && found.at.held ? { other, at: found.at } : { other, at }
	}

	/**
	 * What binds each of a read's own columns its equalities `pairs` name (anchorOf), each column once, in their order.
	 */
	boundOf(pairs: ReadonlyArray<readonly [Term, Term]>): ReadonlyArray<{
		readonly column: Column
		readonly other: ModelOther | undefined
		readonly at: Binds
	}> {
		return Arr.dedupeWith(
			Arr.flatMap(
				Arr.flatten(Arr.map(pairs, (pair) => [...pair])),
				(
					t
				): ReadonlyArray<{
					readonly column: Column
					readonly other: ModelOther | undefined
					readonly at: Binds
				}> => {
					if (t.kind !== "mine") {
						return []
					}
					const found = this.anchorOf(pairs, t.column, new Set())
					return found === undefined ? [] : [{ column: t.column, ...found }]
				}
			),
			(x: { readonly column: Column }, y: { readonly column: Column }) => x.column === y.column
		)
	}

	/**
	 * A table read under its conditions' bindings, its equalities `pairs` in the order the extractor reads its
	 * conditions, each side as it stands: each of its columns bound by the class every chain of those equalities joins
	 * it in (equalityClosure, as the extractor's bindingsOf): to a value the call holds once where the class holds one,
	 * else to one the call or its own rows carry, else to another table's column, the field of the row its read finds;
	 * each class anchored at its first value of the rank before its first column, sorted by field.
	 */
	table(rel: Rel, place: Place, pairs: ReadonlyArray<readonly [Term, Term]>): Rows {
		const relation = relationOf(rel)
		if (rel === "X") {
			this.shapes.add("a read no relation names")
		}
		const bound = this.boundOf(pairs)
		/** A read binds a law column, and every column of a table no relation names, by its identifier, as a native key
		 * over it names it. */
		const fields = Arr.map(bound, (b) => {
			const at = b.at
			const field = rel === "X" ? b.column : (FIELDS.get(b.column) ?? b.column)
			if (at.kind === "stored" && rel !== "X") {
				this.shapes.add(
					b.other?.kind === "own" && this.cteSources.has(b.other.alias)
						? "a group bound by the row a query CTE's read finds"
						: "a group bound by the row another table's read finds"
				)
			}
			if (at.kind === "call" && rel !== "X" && at.rows === "one") {
				if (
					(b.other?.kind === "own" && this.fixedOwn.get(b.other.alias)?.kind === "call") ||
					(b.other?.kind === "limited" && this.fixedStacked.has(b.other.alias))
				) {
					this.shapes.add("a group bound by a column its own source's query fixes")
				}
			}
			return { field, text: at.text, value: bindsValue(at), rows: at.rows }
		})
		const probed = this.mode(place, relation, true)
		const mode =
			(probed === "probe" || probed === "arbiter") && !this.agreesWithProposals(relation, fields)
				? this.mode(place, relation, false)
				: probed
		if (
			mode !== "probe" &&
			mode !== "arbiter" &&
			rel !== "X" &&
			Arr.some(fields, (f) => f.field === "c_hidden")
		) {
			this.shapes.add("a law column bound by a read that arbitrates nothing")
		}
		const sorted = Arr.sort(
			fields,
			Order.mapInput(Order.String, (b: { readonly field: string }) => b.field)
		)
		return this.read(
			{
				relation,
				mode,
				group: Arr.isReadonlyArrayNonEmpty(sorted) ? Arr.map(sorted, (b) => b.field) : undefined,
				binding: Arr.isReadonlyArrayNonEmpty(sorted)
					? Arr.join(
							Arr.map(sorted, (b) => b.text),
							","
						)
					: undefined,
				rows: callRows(sorted)
			},
			place.feeds,
			place
		)
	}

	opaque(relation: string, place: Place): void {
		this.read(
			{
				relation,
				mode: "negated",
				group: undefined,
				binding: undefined,
				rows: undefined
			},
			[],
			place
		)
	}

	write(relation: string | undefined, op: "insert" | "update" | "delete"): ReadonlyArray<number> {
		if (relation === undefined) {
			return []
		}
		this.writes.push({ relation, op })
		return [this.writes.length - 1]
	}

	/** A core of `sources` the walk allocates, as a row source: a derived table's that only reads a table. */
	wrapped(sources: ReadonlyArray<Rows>): Rows {
		this.cores.push(sources)
		return { kind: "core", core: this.cores.length - 1 }
	}

	/**
	 * A query in its place, with the sources every row of it comes through: its one core, or a UNION's arms, each one
	 * core; none for an INTERSECT or an EXCEPT. Each arm of a set operation stands where `armsAt` places it.
	 */
	query(q: QuerySpec, path: string, place: Place, env: Env): ReadonlyArray<Rows> {
		const placed = q.cores.length > 1 ? this.armsAt(q.op, place) : () => place
		const arms = Arr.map(q.cores, (c, k): ReadonlyArray<Rows> => {
			const arm = q.op === "EXCEPT" && k > 0 ? this.enter(place, placed(k)) : placed(k)
			if (q.op === "EXCEPT" && k > 0) {
				this.shapes.add("an EXCEPT arm")
			}
			return [{ kind: "core", core: this.core(c, `${path}c${k}`, arm, env, () => []) }]
		})
		const [only, ...more] = arms
		if (!Arr.isReadonlyArrayNonEmpty(more)) {
			return only
		}
		return q.op === "UNION" ? [{ kind: "union", arms }] : []
	}

	/**
	 * Where each arm of a set operation `op` at `place` stands, by its place among the arms, an EXCEPT's later arms in
	 * the flipped polarity: where its rows are positive, a UNION's each in an arm of a disjunction of its own, each row
	 * one arm's, an INTERSECT's where it stands, and an EXCEPT's first arm too, its later arms joining nothing; under a
	 * negation, a UNION's where it stands, an INTERSECT's joining nothing, and an EXCEPT's first arm's rows a
	 * universal's (Joins `universal`), each later arm, positive again, an arm of it; and either way where it stands.
	 */
	armsAt(op: QuerySpec["op"], place: Place): (arm: number) => Place {
		const later: Place = { ...place, polarity: flip(place.polarity) }
		switch (place.polarity) {
			case "positive": {
				if (op === "UNION") {
					const arms = this.disjunction(place, "any")
					return () => ({ ...place, joins: this.arm(arms), closure: undefined })
				}
				return (arm) =>
					op === "EXCEPT" && arm > 0 ? { ...later, joins: nowhere(), closure: undefined } : place
			}
			case "negated": {
				if (op === "UNION") {
					return () => place
				}
				if (op === "INTERSECT") {
					return () => ({ ...place, joins: nowhere(), closure: undefined })
				}
				const closure = place.closure ?? this.disjunction(place, "universal")
				return (arm) =>
					arm > 0
						? { ...later, joins: this.arm(closure), closure: undefined }
						: { ...place, closure }
			}
			case "both":
				return (arm) => (op === "EXCEPT" && arm > 0 ? later : place)
		}
	}

	/** Each core prepared so far (prepared), by its path. */
	readonly preparedAt = new Map<string, Prepared>()

	/**
	 * A core seeing `scope` (Prepared), its sources registered before any read of it or of a core it stands in is walked:
	 * each own source by what it carries (fixedOwn, the context's, one row's), each table by its relation and form, a
	 * stacked one's c_b by what its WHERE fixes it to (fixedStacked), and each table's read by its equalities
	 * (readPairs), so that a read of an enclosing core, which sees what every row of this one states, binds a column of
	 * it as this core's reads do. Once for each path: a query CTE's core, read at each site, is one core.
	 */
	prepared(c: CoreSpec, path: string, scope: ReadonlyArray<string>, env: Env): Prepared {
		const known = this.preparedAt.get(path)
		if (known !== undefined) {
			return known
		}
		const sources = placed(c, path, env)
		for (const s of sources) {
			if (
				(s.kind === "plain" && s.own === "context") ||
				(s.kind === "derived" && oneRow(s.query))
			) {
				this.oneRows.add(s.alias)
			}
			if (s.kind === "plain" && s.own === "context") {
				this.contexts.add(s.alias)
			}
			if (s.kind === "table" && (s.form === "direct" || s.form === "plain")) {
				this.tablesAt.set(s.alias, { rel: s.rel, form: s.form })
			}
			if (s.kind === "table" && s.form === "stacked") {
				this.stackedAt.set(s.alias, s.rel)
			}
			const fixed =
				s.kind === "derived"
					? fixedOfQuery(s.query, `${s.alias}q`, scope, env, (a) => this.enclosing(a))
					: s.kind === "cte"
						? sitedAt(s.alias, fixedOfQuery(s.query, s.path, [], [], noOuter))
						: s.kind === "plain" && s.own === "values"
							? held(plainText(s.own))
							: undefined
			if (fixed !== undefined) {
				this.fixedOwn.set(s.alias, fixed)
			}
			if (s.kind === "cte") {
				this.cteSources.add(s.alias)
			}
			const stacked =
				s.kind === "table" && s.form === "stacked" ? stackedFixed(s.inner, "c_b") : undefined
			if (stacked !== undefined) {
				this.fixedStacked.set(s.alias, stacked)
			}
		}
		const owns = ownAliases(sources)
		const tables = Arr.flatMap(sources, (s) => (s.kind === "table" ? [s.alias] : []))
		const within = [...scope, ...owns]
		const limited = new Set(
			Arr.flatMap(sources, (s) =>
				s.kind === "table" && (s.form === "limited" || s.form === "stacked") ? [s.alias] : []
			)
		)
		const resolve = (o: Other): ResolvedOther => {
			const r = resolveOther(o, owns, tables, scope)
			return r.kind === "table" && limited.has(r.alias) ? { kind: "limited", alias: r.alias } : r
		}
		const { where, ons } = conditionParts(sources)
		const ordered = [...where, ...ons]
		/**
		 * The equalities of the core's conditions that read table `t`, in their order: each of its own, by its column, and
		 * each another table states with it, by its c_b, the other side that table's column (ModelOther `incoming`).
		 */
		const keyedBy = (t: PlacedTable): ReadonlyArray<Bound> =>
			Arr.flatMap(ordered, ({ table, e }): ReadonlyArray<Bound> => {
				if (table.alias === t.alias) {
					return [{ column: e.column, other: resolve(e.other) }]
				}
				const r = resolve(e.other)
				return (r.kind === "table" || r.kind === "limited") && r.alias === t.alias
					? [{ column: "c_b", other: { kind: "incoming", alias: table.alias, column: e.column } }]
					: []
			})
		/** What every row of a query of one core that yields a row of its sources its conditions hold (findsRows) states,
		 * that core seeing `sees` (Prepared `stated`); nothing for any other query (extract.ts foundStated). */
		const found = (
			q: QuerySpec,
			at: string,
			sees: ReadonlyArray<string>
		): ReadonlyArray<readonly [Term, Term]> => {
			const [only, ...more] = q.cores
			return Arr.isReadonlyArrayNonEmpty(more) || !findsRows(only.aggregate)
				? []
				: this.prepared(only, `${at}c0`, sees, env).stated
		}
		/** What the row each EXISTS filter finds states, its query seeing the core's own sources besides its scope, and
		 * what the row each derived table yields does, seeing the scope alone, being no LATERAL one. */
		const filtered = Arr.flatMap(c.filters, (f, j) =>
			f.kind === "exists" && !f.not ? found(f.query, `${path}f${j}q`, within) : []
		)
		const derived = Arr.flatMap(sources, (s) =>
			s.kind === "derived" ? found(s.query, `${s.alias}q`, scope) : []
		)
		/**
		 * The core's equalities as the read of its table `t` reads them, in their order, each side as it stands, `t`'s
		 * columns its table's (`column`): its WHERE's tables', what its EXISTS filters' rows state, its ONs', what its
		 * derived tables' rows state (extract.ts coreStated); or, `touching`, the equalities that state a column of `t`
		 * alone, which the extractor carries into a stacked table's query, and which no filter's or derived table's is.
		 */
		const pairsOf = (
			t: PlacedTable,
			column: (c: Column) => Column,
			touching: boolean
		): ReadonlyArray<readonly [Term, Term]> => {
			const stated = (places: ReadonlyArray<EqualityPlace>) =>
				Arr.flatMap(places, ({ table, e }): ReadonlyArray<readonly [Term, Term]> => {
					const r = resolve(e.other)
					const toward = (r.kind === "table" || r.kind === "limited") && r.alias === t.alias
					if (touching && table.alias !== t.alias && !toward) {
						return []
					}
					return [
						oriented(
							e,
							table.alias === t.alias
								? { kind: "mine", column: column(e.column) }
								: columnTerm(table, e.column),
							toward ? { kind: "mine", column: column("c_b") } : otherTerm(r)
						)
					]
				})
			return touching
				? [...stated(where), ...stated(ons)]
				: [...stated(where), ...filtered, ...stated(ons), ...derived]
		}
		for (const s of sources) {
			if (s.kind === "table" && (s.form === "direct" || s.form === "plain")) {
				const column = (c: Column): Column => (s.form === "plain" ? ROTATED[c] : c)
				this.readPairs.set(s.alias, { pairs: pairsOf(s, column, false), column })
			}
			if (s.kind === "table" && s.form === "stacked") {
				const column = (c: Column): Column => ROTATED[ROTATED[c]]
				this.readPairs.set(s.alias, {
					pairs: [
						...Arr.map(s.inner, (e) =>
							boundPair({ column: ROTATED[e.column], other: { kind: "param", slot: e.slot } })
						),
						...pairsOf(s, column, true)
					],
					column
				})
			}
		}
		const statedBy = (places: ReadonlyArray<EqualityPlace>) =>
			Arr.map(places, ({ table, e }) =>
				oriented(e, columnTerm(table, e.column), otherTerm(resolve(e.other)))
			)
		const prepared: Prepared = {
			sources,
			owns,
			within,
			resolve,
			keyedBy,
			pairsOf,
			stated: [...statedBy(where), ...filtered, ...statedBy(ons), ...derived]
		}
		this.preparedAt.set(path, prepared)
		return prepared
	}

	/**
	 * A core in its place, by its number: every row of it comes through each of its sources, its target's first, unless
	 * it counts with no GROUP BY, which yields a row over no input.
	 */
	core(
		c: CoreSpec,
		path: string,
		place: Place,
		env: Env,
		target: (here: Place) => ReadonlyArray<Rows>
	): number {
		const id = this.cores.length
		this.cores.push([])
		/** Whether it counts: its aggregate does, but where it is the statement's own output (at its top, positive, its
		 * rows feeding no write) and counts its own rows, count(*), the number of the rows the host reads, a function of
		 * those rows alone, which counts nothing. */
		const output =
			place.core === undefined &&
			place.polarity === "positive" &&
			!place.counted &&
			!Arr.isReadonlyArrayNonEmpty(place.feeds)
		const counting = counts(c.aggregate) && !(output && c.aggregate.kind === "countStar")
		if (output && c.aggregate.kind === "countStar") {
			this.shapes.add("an output's count of its own rows")
		}
		const entered: Place = this.opening(
			place,
			{
				...place,
				counted: place.counted || counting,
				core: id
			},
			c.aggregate.kind === "groupBy" ? id : undefined
		)
		/** Where its rows stand: a negated core's are a universal's (Joins `universal`), of the closure it stands in or of
		 * one of its own, each of its conditions an arm of it (conditioned). */
		const here: Place = {
			...entered,
			closure:
				entered.polarity === "negated"
					? (place.closure ?? this.disjunction(place, "universal"))
					: undefined
		}
		if (!place.counted && counting) {
			this.shapes.add(
				c.aggregate.kind === "groupBy"
					? "a grouped count judged by its own rows"
					: "an ungrouped count judged by the core its value lands in"
			)
		}
		const rows: Array<Rows> = [...target(here)]
		const { sources, owns, within, resolve, keyedBy, pairsOf } = this.prepared(
			c,
			path,
			place.scope,
			env
		)
		const beneath: Place = { ...here, probe: undefined }
		this.aggregateShapes(c.aggregate)
		for (const s of sources) {
			switch (s.kind) {
				case "table":
					if (s.form === "stacked") {
						const outer = Arr.map(keyedBy(s), (b) => ({
							column: ROTATED[ROTATED[b.column]],
							other: b.other
						}))
						if (
							Arr.some(
								outer,
								(b) => FIELDS.has(b.column) && s.rel !== "X" && this.bound(b.other) !== undefined
							)
						) {
							this.shapes.add("a group keyed through two derived tables")
						}
						rows.push(
							this.wrapped([
								this.table(s.rel, { ...here, scope: place.scope }, [
									...Arr.map(s.inner, (e) =>
										boundPair({ column: ROTATED[e.column], other: { kind: "param", slot: e.slot } })
									),
									...pairsOf(s, (c) => ROTATED[ROTATED[c]], true)
								])
							])
						)
						break
					}
					if (s.form === "limited") {
						if (s.equalities.length > 0) {
							this.shapes.add("a projection outside conditions do not key")
						}
						rows.push(this.wrapped([this.table(s.rel, { ...here, scope: place.scope }, [])]))
						break
					}
					rows.push(
						this.table(
							s.rel,
							here,
							pairsOf(s, (c) => (s.form === "plain" ? ROTATED[c] : c), false)
						)
					)
					for (const e of s.equalities) {
						const o = resolve(e.other)
						if (
							s.form === "plain" &&
							FIELDS.has(ROTATED[e.column]) &&
							s.rel !== "X" &&
							otherText(o) !== undefined
						) {
							this.shapes.add("a projection keyed by the conditions of the core that reads it")
						}
						if (o.kind === "param" && FIELDS.has(e.column) && s.rel !== "X") {
							this.shapes.add("a group bound by a placeholder")
						}
						if (o.kind === "own" && FIELDS.has(e.column) && s.rel !== "X") {
							this.shapes.add(
								owns.includes(o.alias)
									? "a group bound by an own column"
									: "a group bound by an enclosing core's column"
							)
							const source = Arr.findFirst(sources, (p) => p.alias === o.alias).pipe(
								Option.getOrUndefined
							)
							if (source?.kind === "plain" && source.own === "context") {
								this.shapes.add("a group bound by the context's fact")
							}
							if (source?.kind === "derived" && factOver(source.query)) {
								this.shapes.add(
									oneRow(source.query)
										? "a group bound by a derived table of the context's fact, one value"
										: "a group bound by a derived table of the context's fact and VALUES, one per row"
								)
							}
						}
					}
					break
				case "cte":
					this.shapes.add("a CTE read where it is named")
					this.ctes.add(s.path)
					if (this.ctes.size > 1) {
						this.shapes.add("two query CTEs one statement reads")
					}
					if (Arr.isReadonlyArrayNonEmpty(here.feeds)) {
						const fed = this.cteFeeds.getOrInsertComputed(
							`${s.path}|${here.polarity}|${here.counted}`,
							() => new Set()
						)
						fed.add(
							Arr.join(
								Arr.map(Arr.sort(here.feeds, Order.Number), (at) => `${at}`),
								","
							)
						)
						if (fed.size > 1) {
							this.shapes.add("one query CTE read by sites feeding different writes")
						}
					}
					for (const r of this.query(s.query, s.path, { ...beneath, scope: [] }, [])) {
						rows.push(r)
					}
					break
				case "derived":
					for (const r of this.query(
						s.query,
						`${s.alias}q`,
						{ ...here, scope: place.scope },
						env
					)) {
						rows.push(r)
					}
					break
				case "probe":
					this.shapes.add(
						s.by === "key"
							? "a probe at a key"
							: s.by === "group"
								? "a probe at a group"
								: "a probe at a group's last row"
					)
					rows.push(
						this.table(
							s.rel,
							here,
							Arr.map(s.equalities, (e) => boundPair({ column: e.column, other: resolve(e.other) }))
						)
					)
					break
				case "returning":
					this.shapes.add("a writing CTE's RETURNING read as the call's own rows")
					if (s.rows !== undefined) {
						this.ctes.add(s.rows.path)
						for (const r of this.query(
							s.rows.query,
							s.rows.path,
							{ ...beneath, scope: [] },
							s.rows.env
						)) {
							rows.push(r)
						}
					}
					break
				case "plain":
					break
			}
		}
		/** Each condition of the core that reads nothing, an equality of a table's or of a probe's, one of a stacked
		 * table's own WHERE, and its HAVING: an arm of its rows' closure under a negation, joining nothing
		 * (conditioned). */
		const bare = [
			...Arr.flatMap(sources, (s): ReadonlyArray<unknown> =>
				s.kind === "table"
					? [...s.equalities, ...(s.form === "stacked" ? s.inner : [])]
					: s.kind === "probe"
						? s.equalities
						: []
			),
			...(c.aggregate.kind === "having" ? [c.aggregate] : [])
		]
		Arr.forEach(bare, () => {
			this.conditioned(here)
		})
		const condition: Place = { ...beneath, scope: within }
		Arr.forEach(c.filters, (f, j) => {
			this.filter(f, `${path}f${j}`, this.conditioned(condition), env)
		})
		/** Where its own expressions stand, out of every closure: a value is no condition of its rows. */
		const value: Place = { ...beneath, scope: within, closure: undefined }
		const p = c.projection
		switch (p.kind) {
			case "plain":
				break
			case "subquery":
			case "array":
				this.query(p.query, `${path}p`, this.enter(value, { ...value, counted: true }), env)
				break
			case "exists":
				this.query(
					p.query,
					`${path}p`,
					this.enter(value, { ...value, probe: "probe", polarity: "both" }),
					env
				)
				break
		}
		this.cores[id] = c.aggregate.kind === "groupBy" || !counting ? rows : []
		if (Arr.some(this.probes, (probe) => probe.core === id)) {
			if (Arr.some(sources, (s) => s.kind === "probe")) {
				this.shapes.add("a probed core reading a probe")
			}
			for (const s of sources) {
				const q = s.kind === "cte" || s.kind === "derived" ? s.query : undefined
				const [only, ...more] = q?.cores ?? []
				if (q !== undefined && Arr.isReadonlyArrayNonEmpty(more)) {
					this.shapes.add(
						q.op === "UNION"
							? "a probed core reading a UNION"
							: "a probed core reading an INTERSECT or an EXCEPT"
					)
				} else if (
					only !== undefined &&
					only.aggregate.kind !== "groupBy" &&
					counts(only.aggregate)
				) {
					this.shapes.add("a probed core reading an aggregate with no GROUP BY")
				} else if (only !== undefined) {
					this.shapes.add("a probed core reading a one-core derived table or CTE")
				}
			}
		}
		return id
	}

	aggregateShapes(a: Aggregate): void {
		switch (a.kind) {
			case "having":
				this.shapes.add("a HAVING")
				return
			case "nested":
				this.shapes.add("an aggregate inside COALESCE")
				return
			case "orderedSet":
				this.shapes.add("an ordered-set aggregate")
				return
			case "window":
			case "windowCall":
				this.shapes.add("a window call")
				return
			case "none":
			case "groupBy":
			case "countStar":
			case "call":
				return
		}
	}

	/** A filter in a condition: EXISTS probes and keeps its polarity, NOT EXISTS flips it, NOT flips it, and a schema
	 * function the names do not clear is a read either way. */
	filter(f: Filter, path: string, place: Place, env: Env): void {
		switch (f.kind) {
			case "exists":
				this.query(
					f.query,
					`${path}q`,
					this.enter(place, {
						...place,
						probe: "probe",
						polarity: f.not ? flip(place.polarity) : place.polarity
					}),
					env
				)
				return
			case "not":
				if (place.polarity === "negated") {
					this.shapes.add("NOT flipped back")
				}
				this.filter(
					f.inner,
					`${path}n`,
					this.enter(place, { ...place, polarity: flip(place.polarity) }),
					env
				)
				return
			case "call":
				switch (f.fn) {
					case "noTable":
						return
					case "readsTables":
						this.shapes.add("a function that may read tables")
						this.opaque(`?function:"app"."${READS_TABLES}"`, place)
						return
				}
		}
	}

	dml(d: Dml, path: string, env: Env, statement: Env): void {
		switch (d.kind) {
			case "insert": {
				const target = relationOf(d.target.rel)
				const conflict = d.conflict
				const at = [
					...this.write(target, "insert"),
					...(conflict.kind === "columns" && conflict.action === "doUpdate"
						? this.write(target, "update")
						: [])
				]
				if (conflict.kind === "columns" && conflict.action === "doUpdate") {
					this.shapes.add("a DO UPDATE")
				}
				const proposal = proposalOf(d, statement)
				if (proposal !== undefined) {
					this.shapes.add("an INSERT proposing a query CTE alone")
					this.query(proposal.query, `${path}i`, this.atTop(at), [proposal.cte])
				} else if (d.source !== undefined) {
					this.query(d.source, `${path}i`, this.atTop(at), env)
				}
				{
					const rel = d.target.rel
					const stated = proposal === undefined && d.source === undefined && d.params
					/** The value the source query fixes its one column, c_id, to, where it fixes one (fixedOfQuery), or the
					 * constant its VALUES row states c_id by where it states no placeholder. */
					const carried =
						proposal !== undefined
							? fixedOfQuery(proposal.query, `${path}i`, [], [proposal.cte], noOuter)
							: d.source !== undefined
								? fixedOfQuery(d.source, `${path}i`, [], env, noOuter)
								: d.params
									? undefined
									: held(constantText(ONE))
					/** An ON CONFLICT's conflict columns, none for a constraint's; an INSERT of no ON CONFLICT every column it
					 * writes, each row judged by every unique index of its table. */
					const arbitrated: ReadonlyArray<ReadonlyArray<Column>> =
						conflict.kind === "columns"
							? [conflict.columns]
							: conflict.kind === "none"
								? [stated ? COLUMNS : ["c_id"]]
								: [[]]
					const onConflict = conflict.kind !== "none"
					/** The value each column the INSERT writes carries, a probe of the written relation's agreement: a
					 * stated row's placeholder or constant, else the value the source carries c_id at, one the call holds,
					 * a stored row's field, which binds the proposed row's c_id to that row's (extract.ts insertValues),
					 * or a UNION's of such, its arms' each, one per proposed row where the call holds every arm's and none
					 * of the call's where an arm is a stored row's (bindsOf, facts.ts bindingRows). */
					const proposedAt = (column: Column): Fixed | undefined => {
						const slot = Arr.findFirstIndex(COLUMNS, (c) => c === column)
						return stated && Option.isSome(slot)
							? held(slot.value < 3 ? paramText(slot.value + 1) : constantText(ONE))
							: column === "c_id"
								? carried
								: undefined
					}
					this.proposed.push({
						relation: target,
						fields: Arr.flatMap(stated ? COLUMNS : ["c_id" as const], (column) => {
							const value = proposedAt(column)
							return value === undefined
								? []
								: [
										{
											field: rel === "X" ? column : (FIELDS.get(column) ?? column),
											value: valueOf(value)
										}
									]
						})
					})
					for (const columns of arbitrated) {
						/** An arbitration binds a law column, and every column of a table no relation names, by its identifier,
						 * as a native key over it names it, a column its row carries no value at by its proposed value. */
						const fields = Arr.map(columns, (column) => {
							const field = rel === "X" ? column : (FIELDS.get(column) ?? column)
							const value = proposedAt(column)
							if (onConflict && carried !== undefined && column === "c_id") {
								this.shapes.add("an ON CONFLICT bound by the value its source query fixes")
							}
							if (value === undefined) {
								return { field, text: `excluded.${column}`, rows: "many" as const }
							}
							const by = bindsOf(value)
							return { field, text: by.text, rows: by.rows }
						})
						if (onConflict && stated && Arr.isReadonlyArrayNonEmpty(fields)) {
							this.shapes.add("an ON CONFLICT bound by the parameters its row carries")
						}
						if (onConflict && Arr.isReadonlyArrayNonEmpty(fields)) {
							this.shapes.add("an ON CONFLICT arbiter over its conflict columns")
						}
						const sorted = Arr.sort(
							fields,
							Order.mapInput(Order.String, (b: { readonly field: string }) => b.field)
						)
						this.tail.push({
							relation: target,
							mode: "arbiter",
							group: Arr.isReadonlyArrayNonEmpty(sorted)
								? Arr.map(sorted, (b) => b.field)
								: undefined,
							binding: Arr.isReadonlyArrayNonEmpty(sorted)
								? Arr.join(
										Arr.map(sorted, (b) => b.text),
										","
									)
								: undefined,
							rows: callRows(sorted)
						})
					}
				}
				return
			}
			case "update":
			case "delete": {
				const target: TargetSpec = d.kind === "update" ? { kind: "table", rel: d.rel } : d.target
				const at = this.write(relationOf(target.rel), d.kind)
				const place = this.atTop(at)
				this.core(
					d.kind === "update" ? d.from : d.using,
					`${path}${d.kind === "update" ? "u" : "d"}`,
					place,
					env,
					(here) => {
						if (d.keyed !== undefined && FIELDS.has(d.keyed) && target.rel !== "X") {
							this.shapes.add("a target bound by its WHERE")
						}
						return [
							this.table(
								target.rel,
								here,
								d.keyed === undefined
									? []
									: [boundPair({ column: d.keyed, other: { kind: "param", slot: 8 } })]
							)
						]
					}
				)
				return
			}
			case "merge": {
				this.shapes.add("a MERGE")
				const relation = relationOf(d.rel)
				const at = Arr.flatMap(d.whens, (w) =>
					w.action === "doNothing"
						? []
						: this.write(relation, w.action === "insertDefault" ? "insert" : w.action)
				)
				const bySource = Arr.some(d.whens, (w) => w.match === "NOT MATCHED BY SOURCE")
				const place = this.atTop(at)
				this.query(
					d.using,
					`${path}m`,
					bySource ? this.enter(place, { ...place, polarity: "both" }) : place,
					env
				)
				/** The MERGE's source, one row of values the call holds once where its query is (oneRow). */
				const source = `${path}m`
				if (oneRow(d.using)) {
					this.oneRows.add(source)
				}
				const fixed = fixedOfQuery(d.using, source, [], env, noOuter)
				if (fixed !== undefined) {
					this.fixedOwn.set(source, fixed)
				}
				const on: Bound = { column: "c_id", other: { kind: "own", alias: source } }
				const conditioned: Bound = { column: "c_a", other: { kind: "param", slot: 7 } }
				for (const w of d.whens) {
					const condition = w.condition ? [conditioned] : []
					if (w.match === "NOT MATCHED") {
						if (this.written.has(relation)) {
							this.shapes.add("a MERGE's NOT MATCHED arbiter")
						}
						this.table(
							d.rel,
							this.enter(place, { ...place, polarity: "negated", probe: "arbiter" }),
							[boundPair(on)]
						)
					} else {
						this.table(
							d.rel,
							place,
							Arr.map(w.match === "MATCHED" ? [on, ...condition] : condition, boundPair)
						)
					}
				}
				return
			}
		}
	}
}

/** The relation a DML writes, none for a carrier's or a MERGE whose every clause does nothing. */
const writtenBy = (d: Dml): string | undefined => {
	switch (d.kind) {
		case "insert":
		case "delete":
			return relationOf(d.target.rel)
		case "update":
			return relationOf(d.rel)
		case "merge":
			return Arr.some(d.whens, (w) => w.action !== "doNothing") ? relationOf(d.rel) : undefined
	}
}

/** The relations a statement writes, at its top and in its CTEs: what makes a probe of one an arbiter read. */
const writtenIn = (s: StatementSpec): ReadonlySet<string> => {
	if (s.kind !== "dml" && s.kind !== "select") {
		return new Set()
	}
	const dmls = [
		...(s.kind === "dml" ? [s.dml] : []),
		...Arr.flatMap(s.ctes, (c) => (c.kind === "dml" ? [c.dml] : []))
	]
	return new Set(
		Arr.flatMap(dmls, (d) => {
			const relation = writtenBy(d)
			return relation === undefined ? [] : [relation]
		})
	)
}

/** A statement's expected facts: its writing CTEs run once at their definition, its query CTEs read where named. */
export const expected = (s: StatementSpec): Expect => walked(s, walked(s, []).proposed)

/** A statement's expected facts, its probes of a written relation judged by `proposals` (Expect `proposals`). */
const walked = (s: StatementSpec, proposals: Expect["proposed"]): Expect => {
	const x = new Expect(writtenIn(s), proposals)
	switch (s.kind) {
		case "schema":
			x.shapes.add("a statement no member sends")
			x.opaque("?statement:createSchema", x.atTop([]))
			return x
		case "select":
		case "dml": {
			const env = envOf(s.ctes)
			Arr.forEach(s.ctes, (c, i) => {
				if (c.kind === "dml") {
					x.shapes.add("a CTE's write")
					x.dml(c.dml, `c${i}`, [], env)
				}
			})
			if (s.kind === "select") {
				x.query(s.query, "q", x.atTop([]), env)
			} else {
				x.dml(s.dml, "", env, env)
			}
			return x
		}
	}
}

/** A read as the comparison keys it: every field, a group's in order. */
export const readKey = (r: Expected): string =>
	Arr.join(
		[
			r.relation,
			r.mode,
			r.group === undefined ? "-" : Arr.join(r.group, ","),
			r.binding ?? "-",
			r.rows ?? "-"
		],
		"|"
	)

export const sortedKeys = (reads: ReadonlyArray<Expected>): ReadonlyArray<string> =>
	Arr.sort(Arr.map(reads, readKey), Order.String)

/** One alternative of a clause of what a write's rows are joined with (facts.ts JoinedWith): a read by its key
 * (readKey), or a carrier's rows, `carrier <name>`, with what it reads, the read's relation or the carrier. */
export interface Alternative {
	readonly key: string
	readonly relation: string
}

/** Clauses each of which holds of every row a write makes, one of its alternatives finding a row for it (Joined). */
type Clauses = ReadonlyArray<ReadonlyArray<Alternative>>

/** `clauses` as one conjunction states them: each clause's alternatives once each, each clause once, and none a
 * shorter clause implies, every alternative of that one an alternative of it. */
const conjunction = (clauses: Clauses): Clauses => {
	const distinct = new Map<string, ReadonlyArray<Alternative>>()
	for (const clause of clauses) {
		const once = Arr.dedupeWith(clause, (a, b) => a.key === b.key)
		distinct.getOrInsert(
			Arr.join(
				Arr.sort(
					Arr.map(once, (a) => a.key),
					Order.String
				),
				"\n"
			),
			once
		)
	}
	const kept = [...distinct.values()]
	return Arr.filter(kept, (clause) => {
		const keys = new Set(Arr.map(clause, (a) => a.key))
		return !Arr.some(
			kept,
			(other) => other.length < clause.length && Arr.every(other, (a) => keys.has(a.key))
		)
	})
}

/** What the rows of a disjunction are joined with, by what each arm's are (`arms`): for each choice of one clause of
 * each arm, a clause of their alternatives, kept where they all read one relation, as a clause of two joins no group;
 * nothing where an arm is joined with nothing. */
const disjoined = (arms: ReadonlyArray<Clauses>): Clauses => {
	const none: Clauses = [[]]
	return Arr.some(arms, (arm) => arm.length === 0)
		? []
		: Arr.reduce(arms, none, (product, arm) =>
				conjunction(
					Arr.flatMap(product, (clause) =>
						Arr.flatMap(arm, (other) => {
							const merged = [...clause, ...other]
							return Arr.every(merged, (a) => a.relation === merged[0]?.relation) ? [merged] : []
						})
					)
				)
			)
}

/** A write as the comparison keys it: its relation, its operation and what the rows it makes are joined with, as one
 * conjunction states it (conjunction), each clause's alternatives by their keys and its clauses each in order. */
export const writeKey = (relation: string, op: string, joined: Clauses): string =>
	`${relation}|${op}|${Arr.join(
		Arr.sort(
			Arr.map(conjunction(joined), (clause) =>
				Arr.join(
					Arr.sort(
						Arr.map(clause, (a) => a.key),
						Order.String
					),
					" or "
				)
			),
			Order.String
		),
		"; "
	)}`

/** The extractor's row sources as the oracle states them, each read by its key (`expectedAt`, by its flat place) and
 * the probes above it. */
export const gotRows = (
	reads: ReadonlyArray<ReadFact>,
	expectedAt: (at: number) => Expected,
	sources: ReadonlyArray<FlatRowSource>
): ReadonlyArray<Rows> =>
	Arr.map(sources, (r): Rows => {
		switch (r.kind) {
			case "read": {
				const read = Arr.getUnsafe(reads, r.read)
				return { kind: "read", key: readKey(expectedAt(r.read)), probes: read.probes }
			}
			case "core":
				return r
			case "union":
				return {
					kind: "union",
					arms: Arr.map(r.arms, (arm) => gotRows(reads, expectedAt, arm))
				}
		}
	})

/**
 * Row sources as the comparison reads them, every core inlined: each read by its key, marked `~` where it stands
 * beneath other probes than `chain`, the probes of the core a probe judges.
 */
const renderedRows = (
	cores: ReadonlyArray<ReadonlyArray<Rows>>,
	sources: ReadonlyArray<Rows>,
	chain: ReadonlyArray<number>
): string =>
	`[${Arr.join(
		Arr.map(sources, (r) => {
			switch (r.kind) {
				case "read":
					return Arr.join(Arr.map(r.probes, String), ",") === Arr.join(Arr.map(chain, String), ",")
						? r.key
						: `~${r.key}`
				case "core":
					return `core${renderedRows(cores, Arr.getUnsafe(cores, r.core), chain)}`
				case "union":
					return `union(${Arr.join(
						Arr.map(r.arms, (arm) => renderedRows(cores, arm, chain)),
						" | "
					)})`
			}
		}),
		", "
	)}]`

/** A probe's core's row sources as the comparison reads them, or that it stands in no core. */
export const probeRows = (
	cores: ReadonlyArray<ReadonlyArray<Rows>>,
	core: number | undefined,
	chain: ReadonlyArray<number>
): string =>
	core === undefined ? "no core" : renderedRows(cores, Arr.getUnsafe(cores, core), chain)
