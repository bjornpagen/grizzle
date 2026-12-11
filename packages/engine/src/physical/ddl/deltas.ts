/**
 * The rule judge's deltas (physical/ddl/rules.ts addRules): for each side of each table a rule over a query or a stored
 * relation's upkeep reads, its row type, the rows a capture appends of it to the transaction's setting of it, how the
 * judge nets them, and how a judged statement reads them. physical/ddl/rules.ts holds the captures, the settings, the
 * marker, the judge, its parts and its blocks.
 *
 * A delta is a value, never a relation: the rows of one side, an array of its row type, which a capture builds from its
 * statement's transition table and appends to its transaction-local setting, which the judge's netting of its table
 * reads at COMMIT into a PL/pgSQL variable of its own, and which each block of it takes as an argument. A judged
 * statement reads it as
 * `unnest(<variable>)`: one function scan of the array PostgreSQL holds in memory, no relation's pages, no catalog row
 * and no WAL. A selection a statement reads it under, conjuncts over its own columns and constants, is its own array,
 * each part's pass over the delta's rows making it once for every statement that reads it (`DeltaSelections`,
 * `selectionsMade`), so each read reads the rows its selection admits, never the whole delta.
 */
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	headNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray,
	sortNonEmpty
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { ProbeSide } from "#compiler/analysis/theory/query.ts"
import { canonicalTextOf } from "#compiler/core/canonical.ts"
import { conversionOf, type Identity, identity } from "#compiler/core/identity.ts"
import type { BuiltinTypeName, TypeRef } from "#compiler/core/literal.ts"
import { compareStrings, mapInput } from "#compiler/core/order.ts"
import { weightOf } from "#compiler/core/zset.ts"
import type { LawField, TheoryTable } from "#compiler/ir/law.ts"
import { sessionTypeRef } from "#compiler/ir/physical.ts"
import type { DeltaRelation } from "#compiler/lower/conservative/types.ts"
import type { InstallBuilder } from "#compiler/physical/ddl/context.ts"
import { byLanguage } from "#compiler/physical/ddl/row-functions.ts"
import {
	type ColumnDefinition,
	type CreateRowType,
	type Expr,
	type FromSource,
	type FunctionSettings,
	type ObjectName,
	type OperandSelect,
	type PlDeclaration,
	type PlRecord,
	type PlStatement,
	type SelectCore,
	sourceQualifier,
	type TransitionTable
} from "#compiler/sql/ast.ts"
import { clauseFree, selectColumns, transitionTables } from "#compiler/sql/ast.ts"
import {
	asc,
	call,
	col,
	composite,
	cUtf8Collation,
	derived,
	desc,
	eq,
	exists,
	gt,
	isIn,
	lit,
	lt,
	namedType,
	notExists,
	provedCore,
	rowsArray,
	select,
	simpleSelect,
	targetAs,
	types,
	windowOf,
	groupArray
} from "#compiler/sql/build.ts"
import { printExpr } from "#compiler/sql/print.ts"
import { identityHooks, Transform } from "#compiler/sql/transform.ts"
import { installedTypes } from "#compiler/sql/type-schemas.ts"
import { writtenSublink } from "#compiler/sql/written.ts"

/**
 * The stem of the name of a delta of each side (identity.ruleDelta): the side of what a transaction adds is `news` and
 * of what it removes `olds`, as every capture and the judge name them.
 */
const deltaStem = { added: "news", removed: "olds" } as const satisfies Record<ProbeSide, string>

/**
 * A delta of one side of a table (`addRules`): its identity and name, which its row type and every variable that holds
 * its rows take; its relation's heading's columns in their names' order, each a field's
 * conversion (core/identity.ts conversionOf), which no alike spelling of a field moves as one moves the field across
 * another in the heading's canonical order (check/checker.ts byName), Note to note across id, so its identity, minted
 * over its attributes in order, is the same under any alike spelling of its relation's fields; each field by its base
 * type (ir/physical.ts sessionTypeRef), so no row type of the judge depends on a domain a migration alters or drops
 * (PostgreSQL refuses ALTER DOMAIN ... ADD CONSTRAINT over a domain an attribute of a composite some column holds is
 * typed by); and its row's attributes: those columns, then, on the side of news, the count of each image
 * (`countColumn`).
 */
export interface RuleDelta {
	readonly ident: Identity<"ruleDelta">
	readonly name: string
	/**
	 * Where the delta sorts among the judge's deltas: its relation's conversion (core/identity.ts conversionOf), its
	 * table's name, then its side's stem, the same under any installation's name, where its name's digest is the
	 * installation's, and under any alike spelling of the relation, so every list of deltas the judge prints, its
	 * claims, its nettings and its parts' arguments, stands in one order whatever schema it is installed in
	 * and however its relation is spelled.
	 */
	readonly order: string
	readonly columns: NonEmptyReadonlyArray<ColumnDefinition>
	readonly row: NonEmptyReadonlyArray<ColumnDefinition>
}

/**
 * The column a side of news counts each image it holds in (`addRules`): the image's weight in the transaction's change,
 * a Z-set (core/zset.ts weightOf), 1 for an image a statement put and -1 for one it removed. No heading column is so
 * named: a declared field's column never starts with `__`, and a law column's name carries its digest after its stem.
 */
export const countColumn = "__count"

/**
 * One side of a table the judge holds: its delta, and the columns a statement's UPDATE of a row must change for the
 * row to stand in it, the key and every column a rule reads on that side (analysis/theory/query.ts Touches), in its
 * relation's heading order (rules.ts columnsOf), none where no rule's facts on that side read a column the UPDATE can
 * change. A row's image is its value in those columns.
 */
export interface JudgedSide {
	readonly side: ProbeSide
	readonly delta: RuleDelta
	readonly read: ReadonlyArray<string>
}

/**
 * `relation`'s heading in its columns' order, each a field's conversion (core/identity.ts conversionOf): its delta's
 * columns (`deltaOf`), and its CTE's c1 to c<n> (`deltaRelation`).
 */
const deltaHeading = (relation: TheoryTable): NonEmptyReadonlyArray<LawField> =>
	sortNonEmpty(
		relation.heading,
		mapInput(compareStrings, (f: LawField) => f.column)
	)

/**
 * The delta of `relation`'s side `side` (`RuleDelta`): its columns, its relation's heading's in their names' order
 * (`deltaHeading`), each of its field's base type (ir/physical.ts sessionTypeRef: never an installation's domain, a set's
 * bits too; a text column collated C.UTF-8 as every stored text column is), its row's, and its name.
 */
export const deltaOf = (b: InstallBuilder, relation: TheoryTable, side: ProbeSide): RuleDelta => {
	const columns = mapNonEmpty(deltaHeading(relation), (f): ColumnDefinition => {
		const type = sessionTypeRef(b.names, f.type)
		return {
			name: f.column,
			type,
			collation: type.kind === "builtin" && type.name === "text" ? cUtf8Collation : "default"
		}
	})
	const stored =
		side === "added"
			? [...columns, { name: countColumn, type: types.smallint, collation: "default" as const }]
			: columns
	const [first, ...rest] = stored
	const attributes: NonEmptyReadonlyArray<ColumnDefinition> = [
		defined(first, "a delta's first attribute"),
		...rest
	]
	const ident = identity.ruleDelta(
		headNonEmpty(b.names.levels),
		relation.name,
		deltaStem[side],
		canonicalTextOf(attributes)
	)
	return {
		ident,
		name: b.name(ident),
		order: `${conversionOf(relation.name)}\u0000${deltaStem[side]}`,
		columns,
		row: attributes
	}
}

/**
 * The builtin types whose text names one value whatever a session sets: the integers, numeric, boolean, text, uuid, the
 * network addresses, jsonb, whose numbers are numerics, the integer ranges, bit strings, a search document, a char, a
 * transaction id and a tuple id; and bytea, whose input reads both of bytea_output's forms. Every other type's text
 * reads a setting a writer may change: a float's extra_float_digits, a date's and a date range's DateStyle, an
 * interval's IntervalStyle, money's lc_monetary, and a named type's, a variant's arms or a vector's, whatever its parts
 * read.
 */
const settingFreeText: ReadonlySet<string> = new Set<BuiltinTypeName | "bit">([
	"smallint",
	"integer",
	"bigint",
	"numeric",
	"boolean",
	"text",
	"uuid",
	"inet",
	"cidr",
	"jsonb",
	"bytea",
	"int4range",
	"int8range",
	"int4multirange",
	"int8multirange",
	"bit",
	"bit varying",
	"tsvector",
	"char",
	"xid8",
	"tid"
])

/**
 * The settings a function that writes or reads the text of the rows of `deltas` runs under (sql/ast.ts
 * FunctionSettings): `deltaText` where a row of one of them holds a value whose text reads a setting
 * (`settingFreeText`), so the text a capture appends and the text the judge reads back name one value whatever the
 * writing session set; else `closedPath`, its search_path alone, which every function holds.
 */
export const deltaTextRunsUnder = (deltas: ReadonlyArray<RuleDelta>): FunctionSettings =>
	deltas.some((delta) =>
		delta.row.some((c) => c.type.kind !== "builtin" || !settingFreeText.has(c.type.name))
	)
		? "deltaText"
		: "closedPath"

/** `delta`'s row type, in the installation's schema `schema`, named by its delta. */
const deltaRowType = (schema: string, delta: RuleDelta): ObjectName => ({
	schema,
	name: delta.name
})

/** An array of `delta`'s rows (`deltaRowType`): a variable's and an argument's type, and its settings' text's. */
export const deltaArrayType = (schema: string, delta: RuleDelta): TypeRef => ({
	kind: "named",
	schema: installedTypes(schema),
	name: delta.name,
	typmod: [],
	array: true
})

/** `delta`'s row type's CREATE: its row's attributes. */
export const deltaRowTypeCreate = (schema: string, delta: RuleDelta): CreateRowType => ({
	kind: "createRowType",
	name: deltaRowType(schema, delta),
	attributes: delta.row
})

/**
 * `delta` of `relation` as a Delta node reads it (lower/conservative/types.ts DeltaRelation): a CTE of the delta's name,
 * which no statement holds, each field of its relation's heading in the column of its column's place among the delta's
 * (`deltaHeading`), c<n>: `headed` reads each read of it from the array of the selection the statement reads it under,
 * its columns those.
 */
export const deltaRelation = (relation: TheoryTable, delta: RuleDelta): DeltaRelation => ({
	kind: "cte",
	cte: delta.name,
	columns: deltaHeading(relation).map((f, at) => ({ field: f.name, column: `c${at + 1}` }))
})

/** The PL/pgSQL variable, or argument, that holds `delta`'s rows: its name. */
const deltaVariable = (delta: RuleDelta): Expr => ({ kind: "plVar", name: delta.name })

/** A row of `delta` as its row type: each of `values` an attribute's, in its row's order. */
const deltaRowOf = (schema: string, delta: RuleDelta, values: NonEmptyReadonlyArray<Expr>): Expr =>
	composite(values, namedType(installedTypes(schema), delta.name, []))

/**
 * The array of `delta`'s rows `rows` aggregates, of its row type, each row one element: the empty array where the query
 * aggregates no row, `coalesce(array_agg(<row>), '{}')`, so no array of the judge is NULL, and one holds a row exactly
 * where its cardinality is past 0 (`holdsRows`).
 */
const aggregated = (schema: string, delta: RuleDelta, rows: Expr): Expr =>
	rowsArray(rows, deltaArrayType(schema, delta), { kind: "unordered" })

/** That the array `array` holds a row: its cardinality is past 0, every array of the judge an array, never NULL. */
export const holdsRows = (array: Expr): Expr =>
	gt(call("cardinality", [array]), lit.int(0, types.integer))

/**
 * The rows of `delta`, read under `alias` with its attributes by their names, `unnest(<array>) AS <alias>`: its row
 * type's attributes, each by its name.
 */
const unnested = (array: Expr, alias: string): FromSource => ({
	kind: "function",
	call: call("unnest", [array]),
	alias,
	columns: { kind: "named", names: [], ordinality: false },
	lateral: false,
	rows: "operand"
})

/**
 * The statement that sets `target` to the array of `delta`'s rows, each built from `values`, its attributes' values over
 * each row `from` delivers, the empty array where it delivers none (`aggregated`), `before`'s rows first where it is
 * one: `SELECT [<before> ||] coalesce(array_agg(ROW(<value>, ...)::<row type>), '{}') FROM ... WHERE ... INTO <target>`.
 * A statement of its own, never a scalar subquery of an assignment, so the binding names each level of it (sql/bind.ts
 * plannedOf), a capture's anti-join of two transition tables among them.
 */
const rowsInto = (
	schema: string,
	delta: RuleDelta,
	target: string,
	values: NonEmptyReadonlyArray<Expr>,
	from: ReadonlyArray<FromSource>,
	where: ReadonlyArray<Expr>,
	before: readonly [] | readonly [Expr]
): PlStatement => {
	const rows = aggregated(schema, delta, deltaRowOf(schema, delta, values))
	return {
		kind: "into",
		statement: select(
			provedCore(
				"oneRow",
				[
					{
						expr: [...before, rows].reduce((left, right): Expr => ({
							kind: "binary",
							op: "||",
							left,
							right,
							schema: undefined
						})),
						name: { kind: "derived" }
					}
				],
				from,
				where
			)
		),
		into: [target]
	}
}

/**
 * The rows every capture of the transaction set of one side, read under `r1`: the captures numbered 1 to `count`, each
 * one's rows the array `rowsAt` reads at its number, each capture's text read once, beside `read`, the row the prefix
 * of each capture's name is read off (rules.ts JudgeSettings, judgeSuffixes `captured`):
 *
 *   <read> CROSS JOIN LATERAL generate_series(1, <count>) AS r4 (c1) CROSS JOIN LATERAL unnest(<the rows of capture
 *     r4.c1>) AS r1 WHERE <read's where>
 *
 * The one source of every statement that reads a side's captured rows (`capturedRows`, `netted`, `nettedRemoved`), so
 * each reads them in one pass of its own and no statement reads a side's rows a statement before it claimed: a netting
 * is the claim, never a pass after one.
 */
export interface CapturedRows {
	readonly from: NonEmptyReadonlyArray<FromSource>
	readonly where: Expr
}

/** A side's captured rows (`CapturedRows`), read beside `read`, the captures 1 to `count`, each one's rows `rowsAt`. */
export const capturedOf = (
	read: { readonly from: FromSource; readonly where: Expr },
	count: Expr,
	rowsAt: (k: Expr) => Expr
): CapturedRows => ({
	from: [
		read.from,
		{
			kind: "function",
			call: call("generate_series", [lit.int(1, types.integer), count]),
			alias: "r4",
			columns: { kind: "named", names: ["c1"], ordinality: false },
			lateral: true,
			rows: "operand"
		},
		{
			kind: "function",
			call: call("unnest", [rowsAt(col("r4", "c1"))]),
			alias: "r1",
			columns: { kind: "named", names: [], ordinality: false },
			lateral: true,
			rows: "operand"
		}
	],
	where: read.where
})

/**
 * The statement that sets `delta`'s variable to its side's captured rows `rows`, as the captures set them, the
 * empty array where none set a row: a side no netting nets (rules.ts claimedNetted).
 *
 *   SELECT coalesce(array_agg(ROW(r1.<attribute>, ...)::<row type>), '{}') FROM <rows> INTO <delta>
 */
export const capturedRows = (schema: string, delta: RuleDelta, rows: CapturedRows): PlStatement =>
	rowsInto(schema, delta, delta.name, attributesAt(delta, "r1"), rows.from, [rows.where], [])

/** Each of `delta`'s attributes read off its rows under `alias`, by name. */
const attributesAt = (delta: RuleDelta, alias: string): NonEmptyReadonlyArray<Expr> =>
	mapNonEmpty(delta.row, (c) => col(alias, c.name))

/**
 * A row's image on a side (`JudgedSide`): its primary key's columns, then every other column the side reads, in its
 * relation's heading order, so a capture's and a netting's image of one table is the same text however its rules are
 * named.
 */
const imageOf = (relation: TheoryTable, side: JudgedSide): NonEmptyReadonlyArray<string> => {
	const [first, ...rest] = mapNonEmpty(relation.primary.fields, (f): string => f.column)
	return [first, ...rest, ...side.read.filter((c) => c !== first && !rest.includes(c))]
}

/**
 * The transition tables a capture reads (`captured`): the one it reads its rows off, and, for an UPDATE, the other one,
 * whose images it holds none of.
 */
export type CapturedRead =
	| readonly [rows: TransitionTable]
	| readonly [rows: TransitionTable, other: TransitionTable]

/**
 * The rows of one side a statement wrote, as the array a capture appends to the transaction's log, the empty array
 * where it wrote none of them (`aggregated`): every row of the transition table `rows`, or, for an UPDATE, each row the other transition table holds
 * no row of with the same image (`imageOf`), so an UPDATE of columns no rule reads there captures nothing. Every row
 * stands once in a transition table, and its key with it, so the rows are a set. The side of olds takes the rows a
 * statement found as they are. The side of news counts each image by its weight (core/zset.ts weightOf): 1 for a row
 * the statement put (`news`), -1 for one it removed (`olds`), every removal counted, which the judge nets (`netted`):
 * the transaction's change is the Z-set of every image it put and removed, whatever order its statements ran in.
 */
export const captured = (
	schema: string,
	relation: TheoryTable,
	side: JudgedSide,
	read: CapturedRead,
	before: readonly [] | readonly [Expr]
): PlStatement => {
	const [rows, ...other] = read
	const unchanged = other.map((o) =>
		notExists(writtenSublink, () =>
			simpleSelect(
				[],
				[{ kind: "transition", table: o, alias: "r2" }],
				mapNonEmpty(imageOf(relation, side), (c) => eq(col("r2", c), col("r1", c)))
			)
		)
	)
	const values = mapNonEmpty(side.delta.columns, (c) => col("r1", c.name))
	const [first, ...rest] =
		side.side === "added"
			? [
					...values,
					lit.int(weightOf[rows === transitionTables.olds ? "removed" : "added"], types.smallint)
				]
			: values
	return rowsInto(
		schema,
		side.delta,
		side.delta.name,
		[defined(first, "a captured row's value"), ...rest],
		[{ kind: "transition", table: rows, alias: "r1" }],
		unchanged,
		before
	)
}

/**
 * The one row a row trigger's event wrote of `side`, the record `record` (NEW or OLD) of the row it fired for, as the
 * array of its delta's rows, into the delta's variable: a rule's row probe's region (physical/ddl/rules.ts
 * addRowProbes), the delta a statement that wrote that row alone would have logged. The side of news counts it 1, the
 * weight of a row a statement put (core/zset.ts weightOf).
 *
 *   SELECT coalesce(array_agg(ROW(NEW.<column>, ..., 1)::<row type>), '{}') INTO <delta>
 */
export const eventRow = (
	schema: string,
	delta: RuleDelta,
	side: ProbeSide,
	record: PlRecord
): PlStatement => {
	const values = mapNonEmpty(delta.columns, (c): Expr => ({ kind: "field", record, field: c.name }))
	const [first, ...rest] =
		side === "added" ? [...values, lit.int(weightOf.added, types.smallint)] : values
	return rowsInto(
		schema,
		delta,
		delta.name,
		[defined(first, "an event row's value"), ...rest],
		[],
		[],
		[]
	)
}

/**
 * The rows of `array`, an array of `delta`'s rows, that still stand in `table` with the image they were written with
 * (`image`: its primary key's columns and every column a probe reads), into the variable `target`: one seek of the
 * table's primary key for each row. A probe parked for COMMIT (physical/ddl/rules.ts addProbes) is judged over these
 * alone, so a parked row deleted or rewritten before COMMIT is no row its block reads, and a key it named is unmet only
 * where a row still standing names it, where its block's own standing check read the rows apart from its keys.
 *
 *   SELECT coalesce(array_agg(ROW(r2.<column>, ...)::<row type>), '{}') FROM unnest(<array>) AS r2
 *     WHERE EXISTS (SELECT FROM <table> AS r1 WHERE r1.<image column> = r2.<image column> AND ...) INTO <target>
 */
export const standingRows = (
	schema: string,
	delta: RuleDelta,
	target: string,
	array: Expr,
	table: ObjectName,
	image: NonEmptyReadonlyArray<string>
): PlStatement =>
	rowsInto(
		schema,
		delta,
		target,
		mapNonEmpty(delta.row, (c): Expr => col("r2", c.name)),
		[
			{
				kind: "function",
				call: call("unnest", [array]),
				alias: "r2",
				columns: { kind: "named", names: [], ordinality: false },
				lateral: false,
				rows: "operand"
			}
		],
		[
			exists(writtenSublink, () =>
				simpleSelect(
					[],
					[{ kind: "table", table, alias: "r1" }],
					mapNonEmpty(image, (c) => eq(col("r1", c), col("r2", c)))
				)
			)
		],
		[]
	)

/** The empty array of `delta`'s rows into its variable: the side a row trigger's event wrote no row of. */
export const noEventRow = (schema: string, delta: RuleDelta): PlStatement => ({
	kind: "assign",
	target: delta.name,
	value: lit.text("{}", deltaArrayType(schema, delta))
})

/**
 * The side of news a delta holds netted (`addRules`'s judge): of each image, the rows whose counts sum to 0 or less go,
 * and every row but one of each other image, which stands at COMMIT and stood nowhere before the transaction, so the
 * delta holds delta.added of its relation's images, each once: the relation's rows as the transaction leaves them minus
 * those it found (check/checker.ts Delta). That is the Z-set's one netting rule (core/zset.ts): an image's sum is its
 * weights, its puts less its removals, whatever order a statement's captures ran in, 1 where the transaction put it and
 * it stands, -1 where it removed one it found, 0 where it put and removed it, or removed one it found and put it back;
 * and it stands added where its sum is positive (sideOf). The empty array where no image stands added.
 *
 * It reads the side's captured rows `rows` itself, in one pass, the claim and the netting one statement:
 *
 *   SELECT coalesce(array_agg(ROW(r2.c1, ..., r2.__count)::<row type>), '{}') FROM (SELECT r1.<column> AS c1, ...,
 *     sum(r1.__count) OVER (PARTITION BY <image>) AS ..., row_number() OVER (PARTITION BY <image> ORDER BY
 *     r1.__count DESC) AS ... FROM <rows>) AS r2 WHERE <sum> > 0 AND <row number> = 1 INTO <delta>
 */
export const netted = (
	schema: string,
	relation: TheoryTable,
	side: JudgedSide,
	rows: CapturedRows
): PlStatement => nettedFrom(schema, relation, side, rows)

/**
 * The side of olds a delta holds netted, beside its side of news `news` before that is netted (`addRules`'s judge): of
 * each image of olds (`imageOf`), the rows of news whose weights sum below 0 at it, one each, the one the transaction
 * found, so the delta holds delta.removed of its relation's images, each once: the rows the transaction found minus
 * those it leaves. That is the Z-set's netting rule (core/zset.ts) read at the other sign, over news's weights, which
 * count every removal at -1 and every put at 1, so a row put and removed, or removed and put back, stands in neither,
 * where olds as its captures log it holds every row a statement found, the transaction's own puts among them. Exact
 * wherever news's image holds olds' (`nettable`), every change of olds' image a change of news's, which its capture
 * counts. It reads news's captured rows `news` itself, in one pass, and olds' captured rows not at all:
 *
 *   SELECT coalesce(array_agg(ROW(r2.c1, ...)::<olds row type>), '{}') FROM (SELECT r1.<column> AS c1, ...,
 *     sum(r1.__count) OVER (PARTITION BY <olds image>) AS ..., row_number() OVER (PARTITION BY <olds image> ORDER BY
 *     r1.__count) AS ... FROM <news>) AS r2 WHERE <sum> < 0 AND <row number> = 1 INTO <olds>
 */
export const nettedRemoved = (
	schema: string,
	relation: TheoryTable,
	olds: JudgedSide,
	news: CapturedRows
): PlStatement => nettedFrom(schema, relation, olds, news)

/**
 * The side `into` netted from news's weights, its captured rows `news` (`netted`, `nettedRemoved`), by `into`'s image:
 * of news's rows at each image, the one of the greatest weight where `into` is news, whose sum is above 0, or of the
 * least where it is olds, whose sum is below 0, each at `into`'s row.
 */
const nettedFrom = (
	schema: string,
	relation: TheoryTable,
	into: JudgedSide,
	news: CapturedRows
): PlStatement => {
	const delta = into.delta
	const added = into.side === "added"
	const image = mapNonEmpty(imageOf(relation, into), (c) => col("r1", c))
	const placed = delta.row.map((c, at) => targetAs(col("r1", c.name), `c${at + 1}`))
	const sum = `c${delta.row.length + 1}`
	const rank = `c${delta.row.length + 2}`
	const weight = col("r1", countColumn)
	const counts = simpleSelect(
		[
			...placed,
			targetAs({ ...call("sum", [weight]), over: windowOf(image, []) }, sum),
			targetAs(
				{ ...call("row_number", []), over: windowOf(image, [added ? desc(weight) : asc(weight)]) },
				rank
			)
		],
		news.from,
		[news.where]
	)
	return rowsInto(
		schema,
		delta,
		delta.name,
		mapNonEmpty(delta.row, (_, at) => col("r2", `c${at + 1}`)),
		[derived(counts, "r2", false)],
		[
			added
				? gt(col("r2", sum), lit.int(0, types.bigint))
				: lt(col("r2", sum), lit.int(0, types.bigint)),
			eq(col("r2", rank), lit.int(1, types.bigint))
		],
		[]
	)
}

/**
 * Whether olds of `relation` nets from news (`nettedRemoved`): news's image holds olds' image, so its capture counts
 * every change of olds' image, and a row put or removed at olds' image is a weight of news's.
 */
const nettable = (relation: TheoryTable, news: JudgedSide, olds: JudgedSide): boolean => {
	const held = new Set(imageOf(relation, news))
	return imageOf(relation, olds).every((c) => held.has(c))
}

/**
 * The side of `sides`, a judged table's, whose captured weights net `side` (`nettedFrom`): news wherever `side` nets
 * from it (`nettable`), news itself among them, as its image holds its own; none for any other side of olds, which its
 * netting reads as its captures set it (`capturedRows`).
 */
export const weightsOf = (
	relation: TheoryTable,
	sides: NonEmptyReadonlyArray<JudgedSide>,
	side: JudgedSide
): JudgedSide | undefined => {
	const news = sides.find((s) => s.side === "added")
	return news !== undefined && nettable(relation, news, side) ? news : undefined
}

/**
 * The sides of `sides`, a judged table's, whose rows its captures set, each read by its netting: every side but olds
 * that nets from news's weights (`weightsOf`), whose netting reads news's captured rows and none of its own. news, where
 * the table judges it, is first, so the sides it leaves are never none.
 */
export const capturedSides = (
	relation: TheoryTable,
	sides: NonEmptyReadonlyArray<JudgedSide>
): NonEmptyReadonlyArray<JudgedSide> => {
	const [s0, ...ss] = sides.filter((side) => {
		const weights = weightsOf(relation, sides, side)
		return weights === undefined || weights === side
	})
	return [defined(s0, "a judged table's side its captures set, news where it nets olds"), ...ss]
}

/** A judged table's side as the judge's statements read it (`DeltaSelections`): its relation, the side and its delta. */
export interface ReadDelta {
	readonly relation: TheoryTable
	readonly side: ProbeSide
	readonly delta: RuleDelta
}

/**
 * A selection of a delta a judged statement reads (`headed`): the side it reads; its conjuncts, each of the statement's
 * own over the read's columns and constants alone, each over the delta's rows `r1` (`overDelta`), in the order of their
 * texts, none where the statement reads every row; and the variable, or argument, that holds the rows it admits: the
 * delta's own where it admits every row (`deltaVariable`), else its own (identity.ruleDeltaSelection), named by the
 * delta and the conjuncts' texts, which the part that runs the statement's block makes (`selectionsMade`).
 */
export interface DeltaSelection extends ReadDelta {
	readonly conditions: ReadonlyArray<Expr>
	readonly variable: string
	/**
	 * Its identity, the delta's own where it admits every row: what names a block that takes it (identity.ruleJudgeBlock,
	 * identity.storedUpkeep), an identity, never its variable's text, so a block's name reads as one identity under any
	 * installation's name.
	 */
	readonly ident: Identity<"ruleDeltaSelection" | "ruleDelta">
	/** Where it sorts among the selections: its delta's order (RuleDelta `order`), then its conjuncts' texts. */
	readonly order: string
}

/**
 * What a selection reads of its installation (InstallBuilder): the language of the pattern whose installed spelling's
 * ARE is `are`, none for a text no installed spelling's ARE is, and the name of a selection's identity.
 */
export interface SelectionNaming {
	readonly languageOf: (are: string) => string | undefined
	readonly name: (of: Identity<"ruleDeltaSelection" | "ruleDelta">) => string
}

/**
 * The selections of the deltas an installation's judged statements read (`headed`), each once by its delta and its
 * conjuncts however many statements read it: each one array a part makes once for every block of it that reads it.
 */
export class DeltaSelections {
	readonly #naming: SelectionNaming
	readonly #deltas: ReadonlyMap<string, ReadDelta>
	readonly #selections = new Map<string, Map<string, DeltaSelection>>()

	constructor(naming: SelectionNaming, deltas: ReadonlyArray<ReadDelta>) {
		this.#naming = naming
		this.#deltas = new Map(deltas.map((d) => [d.delta.name, d] as const))
	}

	/** The side whose delta is named `name`, none where no delta is. */
	delta(name: string): ReadDelta | undefined {
		return this.#deltas.get(name)
	}

	/**
	 * The selection of `of`'s delta under `conjuncts`, each over its rows `r1`: each conjunct once, in the order of its
	 * text as an identity reads it, each pattern by its language (row-functions.ts byLanguage), so every statement that
	 * reads the delta under the same conditions reads one array, and two spellings of one language one.
	 */
	select(of: ReadDelta, conjuncts: ReadonlyArray<Expr>): DeltaSelection {
		const named = new Transform({
			...identityHooks,
			expr: (e) => byLanguage((are) => this.#naming.languageOf(are), e)
		})
		const distinct = [
			...new Map(conjuncts.map((e) => [printExpr(named.expr(e)), e] as const)).entries()
		].toSorted(([x], [y]) => compareStrings(x, y))
		const texts = distinct.map(([text]) => text)
		const ident: Identity<"ruleDeltaSelection" | "ruleDelta"> = isNonEmpty(texts)
			? identity.ruleDeltaSelection(of.relation.name, deltaStem[of.side], of.delta.ident, texts)
			: of.delta.ident
		const variable = isNonEmpty(texts) ? this.#naming.name(ident) : of.delta.name
		const held = this.#selections.getOrInsertComputed(of.delta.name, () => new Map())
		const found = held.get(variable)
		if (found !== undefined) {
			return found
		}
		const selection: DeltaSelection = {
			...of,
			conditions: distinct.map(([, e]) => e),
			variable,
			ident,
			order: [of.delta.order, ...texts].join("\u0000")
		}
		held.set(variable, selection)
		return selection
	}

	/**
	 * The selections `body`, a block's or the judge's statements, reads, each once, in their order (DeltaSelection `order`): the
	 * arguments a block takes and the arrays its part makes for it (`selectionsMade`).
	 */
	readBy(body: ReadonlyArray<PlStatement>): ReadonlyArray<DeltaSelection> {
		return this.#readIn((t) => t.plStatements(body))
	}

	/** The selections `query`, a statement of a block's, reads, each once, in their order (`readBy`). */
	readIn(query: OperandSelect): ReadonlyArray<DeltaSelection> {
		return this.#readIn((t) => t.select(query))
	}

	/** The selections a walk of `walk`'s reads, each once, in their order (`readBy`). */
	#readIn(walk: (t: Transform) => unknown): ReadonlyArray<DeltaSelection> {
		const read = new Set<string>()
		walk(
			new Transform({
				...identityHooks,
				fromSource: (source) => {
					const [array] = source.kind === "function" ? source.call.args : []
					if (array?.kind === "plVar") {
						read.add(array.name)
					}
					return source
				}
			})
		)
		return [...this.#selections.values()]
			.flatMap((held) => [...held.values()])
			.filter((s) => read.has(s.variable))
			.toSorted((x, y) => compareStrings(x.order, y.order))
	}
}

/**
 * A selection's equality with a constant over one of its delta's columns, which a pass grouping the delta's rows by that
 * column serves (`selectionsMade`): the column, the constant, and the selection's other conjuncts.
 */
interface Keyed {
	readonly selection: DeltaSelection
	readonly column: string
	readonly value: Expr
	readonly rest: ReadonlyArray<Expr>
}

/** A constant a conjunct compares a column with: a literal, cast or collated as the comparison reads it. */
const isConstant = (e: Expr): boolean =>
	e.kind === "literal" || ((e.kind === "cast" || e.kind === "collate") && isConstant(e.expr))

/**
 * `conjunct`'s equality of a column of the delta's rows `r1` with a constant, by builtin `=` (`overDelta`): the column
 * and the constant, none for any other conjunct.
 */
const equalityOf = (
	conjunct: Expr
): { readonly column: string; readonly value: Expr } | undefined => {
	if (conjunct.kind !== "binary" || conjunct.op !== "=" || conjunct.schema !== undefined) {
		return undefined
	}
	const { left, right } = conjunct
	return left.kind === "column" && left.table === "r1" && isConstant(right)
		? { column: left.column, value: right }
		: right.kind === "column" && right.table === "r1" && isConstant(left)
			? { column: right.column, value: left }
			: undefined
}

/**
 * Each of `selections`' equality with a constant over the column of its delta the most of them fix so, the fewest
 * passes over the delta's rows serving them all (`selectionsMade`), its ties by the column's name; none for a selection
 * that fixes no column.
 */
const keyedBy = (selections: ReadonlyArray<DeltaSelection>): ReadonlyArray<Keyed> => {
	const equalities = selections.map((selection) => ({
		selection,
		fixes: selection.conditions.flatMap((c, at) => {
			const equality = equalityOf(c)
			return equality === undefined
				? []
				: [{ ...equality, at, family: `${selection.delta.order}\u0000${equality.column}` }]
		})
	}))
	const fixing = new Map<string, number>()
	for (const { fixes } of equalities) {
		for (const family of new Set(fixes.map((f) => f.family))) {
			fixing.set(family, (fixing.get(family) ?? 0) + 1)
		}
	}
	return equalities.flatMap(({ selection, fixes }) => {
		const [best] = fixes.toSorted(
			(x, y) =>
				(fixing.get(y.family) ?? 0) - (fixing.get(x.family) ?? 0) ||
				compareStrings(x.family, y.family)
		)
		return best === undefined
			? []
			: [
					{
						selection,
						column: best.column,
						value: best.value,
						rest: selection.conditions.filter((_, at) => at !== best.at)
					}
				]
	})
}

/**
 * The stem of the variables of a grouped pass (`selectionsMade`), its group's key and its rows, none a delta's, a
 * selection's or the claim's.
 */
const groupStem = "__group_"

/**
 * The declarations and the statements that make each of `selections` that admits less than its whole delta, from its
 * delta's variable, in their order (DeltaSelection `order`): the array of the rows of the delta its conjuncts admit, the empty
 * array where it admits none (`rowsInto`). The selections of a delta that fix one column of it to two values or more,
 * each by an equality with a constant (`keyedBy`), are one pass over its rows, grouped by that column, each group's rows
 * the array of each selection that fixes its value, or of the rows of it the selection's other conjuncts admit; every
 * other selection is a pass of its own. So a COMMIT's judge passes over a delta's rows once for each column its
 * selections fix, however many selections fix it, where a pass for each selection read the delta's rows once for each
 * of them, a giant pattern package's Node delta 92 times:
 *
 *   <selection> := (SELECT coalesce(array_agg(ROW(r1.<attribute>, ...)::<row type>), '{}') FROM unnest(<delta>) AS r1
 *     WHERE <conjuncts>);
 *
 *   SELECT '{}', ... INTO <selection>, ...;
 *   FOR __group_key_<n>, __group_rows_<n> IN SELECT r1.<column> AS c1, array_agg(ROW(r1.<attribute>, ...)::<row type>)
 *       AS c2 FROM unnest(<delta>) AS r1 WHERE r1.<column> IN (<value>, ...) GROUP BY r1.<column> LOOP
 *     CASE __group_key_<n> WHEN <value> THEN <selection> := __group_rows_<n>; <selection> := (SELECT ... FROM
 *       unnest(__group_rows_<n>) AS r1 WHERE <other conjuncts>); ... END CASE;
 *   END LOOP;
 *
 * Every selection of a grouped pass starts empty by that one statement, which PL/pgSQL plans once for the pass: an
 * assignment for each selection was an expression of its own, each planned at a session's first run of its part, 464
 * plans at qti-pie's publish's first COMMIT in a session.
 *
 * Each group's key is one the IN lists, so the CASE, which has no ELSE, finds a WHEN for each; its key variable is of
 * its column's type, its rows variable of the delta's array type, each declared, so every query PL/pgSQL plans reads
 * each by its type (sql/bind.ts plannedOf).
 */
export const selectionsMade = (
	schema: string,
	selections: ReadonlyArray<DeltaSelection>
): {
	readonly declare: ReadonlyArray<PlDeclaration>
	readonly body: ReadonlyArray<PlStatement>
} => {
	const own = selections.flatMap((s) => {
		const { conditions } = s
		return isNonEmpty(conditions) ? [{ ...s, conditions }] : []
	})
	const families = new Map<string, Array<Keyed>>()
	for (const k of keyedBy(own)) {
		families.getOrInsertComputed(`${k.selection.delta.order}\u0000${k.column}`, () => []).push(k)
	}
	const valuesOf = (members: ReadonlyArray<Keyed>): ReadonlyMap<string, ReadonlyArray<Keyed>> =>
		Map.groupBy(members, (k) => printExpr(k.value))
	const grouped = [...families.values()].filter((members) => valuesOf(members).size >= 2)
	const inGroup = new Set(grouped.flatMap((members) => members.map((k) => k.selection.variable)))
	const pass = (s: (typeof own)[number]): PlStatement =>
		rowsInto(
			schema,
			s.delta,
			s.variable,
			attributesAt(s.delta, "r1"),
			[unnested(deltaVariable(s.delta), "r1")],
			s.conditions,
			[]
		)
	/** The variables of the `at`-th grouped pass: its group's key, by its column's type, and its rows. */
	const groupOf = (at: number) => ({
		key: `${groupStem}key_${at + 1}`,
		rows: `${groupStem}rows_${at + 1}`
	})
	const groupPass = (members: ReadonlyArray<Keyed>, at: number): ReadonlyArray<PlStatement> => {
		const first = defined(members[0], "a grouped pass's first selection")
		const { delta } = first.selection
		const { column } = first
		const group = groupOf(at)
		const rows: Expr = { kind: "plVar", name: group.rows }
		const [w0, ...ws] = [...valuesOf(members).values()].map((fixing) => ({
			values: [defined(fixing[0], "a group's selection").value] as const,
			body: fixing.map((k): PlStatement =>
				isNonEmpty(k.rest)
					? rowsInto(
							schema,
							delta,
							k.selection.variable,
							attributesAt(delta, "r1"),
							[unnested(rows, "r1")],
							k.rest,
							[]
						)
					: { kind: "assign", target: k.selection.variable, value: rows }
			)
		}))
		const first0 = defined(w0, "a grouped pass's first value")
		const emptied = mapNonEmpty([first, ...members.slice(1)], (k) => k.selection.variable)
		return [
			{
				kind: "into",
				statement: select(
					provedCore(
						"oneRow",
						emptied.map((_, k) => ({
							expr: lit.text("{}", deltaArrayType(schema, delta)),
							name: { kind: "as", alias: `c${k + 1}` }
						})),
						[],
						[]
					)
				),
				into: emptied
			},
			{
				kind: "forQuery",
				variables: [group.key, group.rows],
				query: select({
					...provedCore(
						"grouped",
						[
							{ expr: col("r1", column), name: { kind: "as", alias: "c1" } },
							{
								expr: groupArray(deltaRowOf(schema, delta, attributesAt(delta, "r1")), {
									kind: "unordered"
								}),
								name: { kind: "as", alias: "c2" }
							}
						],
						[unnested(deltaVariable(delta), "r1")],
						[isIn(col("r1", column), [first0.values[0], ...ws.map((w) => w.values[0])])]
					),
					groupBy: [col("r1", column)]
				}),
				body: [
					{
						kind: "case",
						operand: { kind: "plVar", name: group.key },
						whens: [first0, ...ws]
					}
				]
			}
		]
	}
	return {
		declare: grouped.flatMap((members, at): ReadonlyArray<PlDeclaration> => {
			const first = defined(members[0], "a grouped pass's first selection")
			const group = groupOf(at)
			return [
				{
					name: group.key,
					type: defined(
						first.selection.delta.row.find((c) => c.name === first.column),
						"a grouped pass's column"
					).type
				},
				{ name: group.rows, type: deltaArrayType(schema, first.selection.delta) }
			]
		}),
		body: [...own.filter((s) => !inGroup.has(s.variable)).map(pass), ...grouped.flatMap(groupPass)]
	}
}

/** `over` of each of `xs`, or none where one is none. */
const everyOf = (
	xs: NonEmptyReadonlyArray<Expr>,
	over: (x: Expr) => Expr | undefined
): NonEmptyReadonlyArray<Expr> | undefined => {
	const [first, ...rest] = mapNonEmpty(xs, over)
	const kept: Array<Expr> = []
	for (const x of rest) {
		if (x === undefined) {
			return undefined
		}
		kept.push(x)
	}
	return first === undefined ? undefined : [first, ...kept]
}

/**
 * `e`, a conjunct a core holds over the columns of its FROM items, over the delta's rows `r1`, where every column it
 * reads is a column of one read of a delta, which `column` names the delta's attribute of, and it reads at least one:
 * its columns, constants, and the operators, casts and connectives that read nothing else, each over a builtin type
 * (Expr `binary` and `equalsAny` with no schema); none for any other, a subquery, a function call or a column of
 * another source among them, which a part's pass over the delta's rows alone cannot read.
 */
const overDelta = (
	e: Expr,
	column: (read: Extract<Expr, { readonly kind: "column" }>) => string | undefined
): Expr | undefined => {
	let reads = 0
	const over = (x: Expr): Expr | undefined => {
		switch (x.kind) {
			case "column": {
				const c = column(x)
				if (c === undefined) {
					return undefined
				}
				reads += 1
				return col("r1", c)
			}
			case "literal":
				return x
			case "cast":
			case "access":
			case "collate":
			case "negate":
			case "not":
			case "isNotNull":
			case "isTrue": {
				const inner = over(x.expr)
				return inner === undefined ? undefined : { ...x, expr: inner }
			}
			case "binary": {
				const left = x.schema === undefined ? over(x.left) : undefined
				const right = left === undefined ? undefined : over(x.right)
				return left === undefined || right === undefined ? undefined : { ...x, left, right }
			}
			case "and":
			case "or":
			case "coalesce":
			case "greatest":
			case "least": {
				const args = everyOf(x.args, over)
				return args === undefined ? undefined : { ...x, args }
			}
			case "between": {
				const expr = over(x.expr)
				const low = over(x.low)
				const high = over(x.high)
				return expr === undefined || low === undefined || high === undefined
					? undefined
					: { ...x, expr, low, high }
			}
			case "inList": {
				const [a, b, ...more] = x.list
				const expr = over(x.expr)
				const second = over(b)
				const kept = everyOf([a, ...more], over)
				return expr === undefined || second === undefined || kept === undefined
					? undefined
					: { ...x, expr, list: [kept[0], second, ...kept.slice(1)] }
			}
			case "equalsAny": {
				const expr = x.schema === undefined ? over(x.expr) : undefined
				const array = expr === undefined ? undefined : over(x.array)
				return expr === undefined || array === undefined ? undefined : { ...x, expr, array }
			}
			case "nullif": {
				const expr = over(x.expr)
				const absent = over(x.absent)
				return expr === undefined || absent === undefined ? undefined : { ...x, expr, absent }
			}
			case "excluded":
			case "returning":
			case "param":
			case "clock":
			case "among":
			case "exists":
			case "subquery":
			case "array":
			case "rowCompare":
			case "composite":
			case "imageDiffers":
			case "rowJson":
			case "case":
			case "simpleCase":
			case "exhaustiveCase":
			case "call":
			case "domainValue":
			case "user":
			case "plVar":
			case "plSpecial":
			case "field":
			case "regclass":
			case "complement":
			case "lowerAscii":
			case "subscript":
			case "attribute":
				return undefined
		}
	}
	const moved = over(e)
	return moved === undefined || reads === 0 ? undefined : moved
}

/** `e`'s conjuncts: the arguments of each AND it is, at any depth, and itself where it is no AND. */
const conjunctsOf = (e: Expr): ReadonlyArray<Expr> =>
	e.kind === "and" ? e.args.flatMap(conjunctsOf) : [e]

/** The place in a delta's columns of its CTE's column `c<n>` (`deltaRelation`), none for any other name. */
const columnPlace = (column: string): number | undefined => {
	const digits = column.startsWith("c") ? column.slice(1) : ""
	const n = Number(digits)
	return digits !== "" && Number.isSafeInteger(n) && String(n) === digits && n >= 1
		? n - 1
		: undefined
}

/** The column of the delta each column `c<n>` of its CTE holds (`deltaRelation`), none for any other name. */
const deltaColumnAt = (of: ReadDelta, column: string): string | undefined => {
	const at = columnPlace(column)
	return at === undefined ? undefined : of.delta.columns[at]?.name
}

/**
 * A pass-through projection a statement reads a delta through (`headed`): a derived table of one core that projects
 * columns of one source alone, a read of a delta, `read` saying which CTE names one, or another such projection, under
 * no condition, grouping, order or limit; its alias, its columns, and each target's column read of the source.
 */
interface PassThrough {
	readonly source: Extract<FromSource, { readonly kind: "derived" }>
	readonly core: SelectCore
	readonly inner: FromSource
	readonly reads: ReadonlyArray<Extract<Expr, { readonly kind: "column" }>>
}

/** `source` as a pass-through projection over a read of a delta (`PassThrough`), none where it is none. */
const passThrough = (
	source: FromSource,
	read: (name: string) => boolean
): PassThrough | undefined => {
	if (source.kind !== "derived") {
		return undefined
	}
	const query = source.query
	const core = query.body
	if (
		!clauseFree(query) ||
		core.kind !== "core" ||
		core.where.length > 0 ||
		core.among.length > 0 ||
		core.groupBy.length > 0 ||
		core.having.length > 0 ||
		(core.distinct !== false && core.distinct !== true)
	) {
		return undefined
	}
	const [inner, ...others] = core.from
	if (inner === undefined || inner.kind === "joins" || others.length > 0) {
		return undefined
	}
	const below = inner.kind === "cte" ? read(inner.name) : passThrough(inner, read) !== undefined
	const reads = core.targets.flatMap((t) => (t.expr.kind === "column" ? [t.expr] : []))
	return below && reads.length === core.targets.length ? { source, core, inner, reads } : undefined
}

/**
 * A read of a delta a core's FROM holds (`headed`): the side it reads; the delta's column each column the core reads of
 * it holds, by its alias and name; and the source with the delta's CTE read from `array` in its place. A read is the
 * delta's CTE itself (lower/conservative/delta), or a pass-through projection of one (`passThrough`: a filter's input
 * over a delta, and each projection pruning leaves around it), whose i-th target names the column the derived table's
 * i-th name holds.
 */
interface HeldRead {
	readonly of: ReadDelta
	readonly column: (read: Extract<Expr, { readonly kind: "column" }>) => string | undefined
	readonly from: (variable: string) => FromSource
}

/** The rows of the array `variable` holds read where the delta's CTE `source` stood, under its alias, by its columns. */
const fromArray = (
	source: Extract<FromSource, { readonly kind: "cte" }>,
	of: ReadDelta,
	variable: string
): FromSource => ({
	kind: "function",
	call: call("unnest", [{ kind: "plVar", name: variable }]),
	alias: sourceQualifier(source),
	columns: {
		kind: "named",
		names: of.delta.columns.map((_, at) => `c${at + 1}`),
		ordinality: false
	},
	lateral: false,
	rows: "operand"
})

/** `source` as a read of a delta `selections` holds (`HeldRead`), none where it reads none. */
const heldRead = (source: FromSource, selections: DeltaSelections): HeldRead | undefined => {
	if (source.kind === "cte") {
		const of = selections.delta(source.name)
		const alias = sourceQualifier(source)
		return of === undefined
			? undefined
			: {
					of,
					column: (read) => (read.table === alias ? deltaColumnAt(of, read.column) : undefined),
					from: (variable) => fromArray(source, of, variable)
				}
	}
	const p = passThrough(source, (name) => selections.delta(name) !== undefined)
	const below = p === undefined ? undefined : heldRead(p.inner, selections)
	if (p === undefined || below === undefined) {
		return undefined
	}
	const projected = p.reads.map((read) => below.column(read))
	if (projected.some((c) => c === undefined)) {
		return undefined
	}
	return {
		of: below.of,
		column: (read) =>
			read.table === p.source.alias
				? projected[selectColumns(p.source.query).indexOf(read.column)]
				: undefined,
		from: (variable) => ({
			...p.source,
			query: { ...p.source.query, body: { ...p.core, from: [below.from(variable)] } }
		})
	}
}

/**
 * `statement` with every read of a delta read from the array of the rows its selection admits (`DeltaSelections`),
 * `unnest(<selection's variable>) AS <alias>(c1, ..., cn)`: a core's conjuncts over the columns of one read in its FROM
 * and constants alone (`overDelta`), each moved from its WHERE into the read's selection, which its part makes once for
 * every statement that reads it (`selectionsMade`), so the read reads the rows the selection admits and no other; a read
 * the core holds no such conjunct of reads every row, from the delta's own variable. Only a read where the WHERE meets
 * every row it delivers takes one, so never a LEFT join's source, whose rows the join completes. A judge's read of a
 * delta of 253,458 nodes whose rule constrains the nodes of one kind read every node, and kept that kind's: 92 statements
 * of a giant pattern package's COMMIT read 23.3 million rows, 23.3 s, where each read of
 * its kind reads that kind's rows.
 */
export const headed = (statement: OperandSelect, selections: DeltaSelections): OperandSelect => {
	const moved = new Transform({
		...identityHooks,
		core: (core) => {
			const sources = core.from.flatMap((item): ReadonlyArray<FromSource> =>
				item.kind === "joins"
					? [item.first, ...item.steps.flatMap((s) => (s.kind === "left" ? [] : [s.source]))]
					: [item]
			)
			const held = new Map(
				sources.flatMap((source) => {
					const read = heldRead(source, selections)
					return read === undefined ? [] : [[source, read] as const]
				})
			)
			if (held.size === 0) {
				return core
			}
			const conjuncts = core.where.flatMap(conjunctsOf)
			const into = new Map<FromSource, Array<Expr>>()
			const kept = conjuncts.filter((conjunct) => {
				for (const [source, read] of held) {
					const over = overDelta(conjunct, read.column)
					if (over === undefined) {
						continue
					}
					into.getOrInsertComputed(source, () => []).push(over)
					return false
				}
				return true
			})
			if (into.size === 0) {
				return core
			}
			const replaced = (source: FromSource): FromSource => {
				const read = held.get(source)
				const conditions = into.get(source)
				return read === undefined || conditions === undefined
					? source
					: read.from(selections.select(read.of, conditions).variable)
			}
			return {
				...core,
				from: core.from.map((item) =>
					item.kind === "joins"
						? {
								...item,
								first: replaced(item.first),
								steps: mapNonEmpty(item.steps, (s) => ({ ...s, source: replaced(s.source) }))
							}
						: replaced(item)
				),
				where: kept
			}
		}
	}).select(statement)
	return new Transform({
		...identityHooks,
		fromSource: (source) => {
			if (source.kind !== "cte") {
				return source
			}
			const of = selections.delta(source.name)
			return of === undefined ? source : fromArray(source, of, selections.select(of, []).variable)
		}
	}).select(moved)
}
