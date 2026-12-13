/**
 * A load's stages, its added twins and its statements in the load's form (lane BULK-A, load/types.ts).
 *
 * Stages. Each input of the load program's compiled write (core/certificate.ts InputKey: a relation parameter, a member
 * slot, a stratum's filled rows) is staged as a call's is (write/program/stages.ts): a temporary table of the session,
 * ON COMMIT DELETE ROWS, unindexed, `o`, `load_document`, then `c1..ck` at their pg_catalog bases. A load's COPY
 * admits every row unchecked: the checks a call's COPY admits by (StageCopy `checks`) are the load's pre-insert guards
 * (load/types.ts StageGuard), which refuse a document where a call's COPY would refuse the call.
 *
 * Statements. A load sends the per-call program's own statements, compiled with every staged read in the input's
 * normal form (write/program/stages.ts StagedFlightRead `load`: the first document stating a fact is the one whose row is
 * read), then rewritten here (`loadStatement`):
 * - every call of the installation's refusal function (write/refusal.ts refusalRef) is `false`, so no guard of the
 *   per-call statement raises inside an apply: the load's checks judge what a guard would have refused;
 * - every INSERT into a relation the load inserts into is ON CONFLICT DO NOTHING (sql/ast.ts OnConflict `any`), its
 *   RETURNING holding the relation's primary key as inserted, which a CTE of the statement's own copies into the
 *   relation's twin (`Twin`), so a row that meets any unique or exclusion constraint is not inserted and the twin holds
 *   exactly the keys the apply inserted;
 * - each such insert's row lineage (load/types.ts RowLineage): each primary key column, and each other column it can, traced through the statement's
 *   renames, its CTEs and derived tables, to the one stage whose rows it is computed from, its value an expression over
 *   that stage's row. A key column computed from no stage row is the apply's own instant, one value an apply, and stands
 *   out of the lineage; any other untraced column, or a key reaching two stages, is an internal error.
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	appendNonEmpty,
	extendNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { InputKey } from "#compiler/core/certificate.ts"
import { sha256Octets } from "#compiler/core/digest.ts"
import { artifactFormat } from "#compiler/core/format-version.ts"
import { sha256Base32 } from "#compiler/core/sha256.ts"
import { wellFormed } from "#compiler/core/text.ts"
import { unnarrowed } from "#compiler/ir/narrowing.ts"
import { sessionTypeRef } from "#compiler/ir/physical.ts"
import { int8Exact } from "#compiler/ir/carriers.ts"
import { baseOf, type ScalarType } from "#compiler/ir/scalar.ts"
import type { ColumnRead, KeyRead } from "#compiler/load/ingest.ts"
import { canonicalKey, type KeyColumn } from "#compiler/physical/ddl/measure.ts"
import { inKeySet, type KeySet, type KeyValues, keyValues, valueAt } from "#compiler/load/visible.ts"
import type { RelationLaws } from "#compiler/laws/model/uniques.ts"
import {
	type RowLineage,
	type LoadInsert,
	type LoadStage,
	type LoadStatement,
	refusalColumns,
	type SetCheck,
	type StatementInserts,
	type Twin
} from "#compiler/load/types.ts"
import {
	carriesNothing,
	evaluatedAsItStands,
	LowerContext
} from "#compiler/lower/conservative/context.ts"
import { dispatchNode } from "#compiler/lower/conservative/dispatch.ts"
import type { InstallBuilder } from "#compiler/physical/ddl/context.ts"
import { typlens } from "#compiler/schema/representability.ts"
import {
	type AddedTable,
	type CarrierTable,
	type Cte,
	type CteBody,
	ctesOfWith,
	type Dml,
	type ArraysSource,
	type Expr,
	type FromItem,
	type JoinStep,
	type FromSource,
	type Insert,
	isVolatileCall,
	nameKey,
	type ObjectName,
	type OperandSelect,
	type Select,
	type SelectCore,
	type StageCopy,
	type StagedRead,
	type StageKind,
	stageTypeRef,
	type Target,
	selectNames,
	targetColumnName,
	type With,
	type WithClause
} from "#compiler/sql/ast.ts"
import {
	cast,
	col,
	and,
	asc,
	binary,
	call,
	core,
	cte,
	cteRefAs,
	cUtf8Collation,
	distinctCore,
	distinctOnCore,
	eq,
	exprText,
	grouped,
	join,
	lit,
	not,
	notExists,
	or,
	provedCore,
	provedSelect,
	select,
	target,
	targetAs,
	types,
	withOf
} from "#compiler/sql/build.ts"
import { carrierSetting, settingCarrier, settingRead } from "#compiler/sql/carriers.ts"
import type { CarrierName, NameMap } from "#compiler/sql/naming.ts"
import {
	printObjectName,
	printStatement,
	stageColumn,
	stageDocument,
	stageOrdinal
} from "#compiler/sql/print.ts"
import { identityHooks, Transform } from "#compiler/sql/transform.ts"
import { writtenSublink } from "#compiler/sql/written.ts"
import { withinRow } from "#compiler/write/probe.ts"
import {
	type PlacedStatement,
	rewritten,
	type StagedInput
} from "#compiler/write/program/artifact.ts"
import { refusalFunctionName, refusalRank } from "#compiler/write/refusal.ts"

/** The alias a key lineage's values read a stage's row under (load/types.ts RowLineage). */
export const lineageAlias = "s"

/** A primary key column of a relation the load inserts into, as its table stores it and its twin holds it. */
export interface LoadKeyColumn {
	readonly column: string
	/** Its kind in the twin: its pg_catalog base, as a stage holds a value (sql/ast.ts StageKind). */
	readonly kind: StageKind
	/** Whether it is the apply's instant, stamped by the database's clock, one value an apply. */
	readonly instant: boolean
}

/**
 * A relation the load inserts into, by its installed table: its name, its primary key's columns, and what a row of it
 * must hold to be inserted at all beside its per-call statement's own conditions (`admits`, load/checks.ts loadAdmits):
 * each a condition over the row's columns, by their installed names, which a native constraint would otherwise raise
 * inside the apply (an immediate reference's target, a sealed unit another transaction founded), a row that fails one
 * not inserted, so the load's checks refuse its document. Each call builds its conditions afresh, given the twin of
 * every relation the load inserts into, by its name (`twins`), so a condition tells the apply's own rows from another
 * transaction's, and the other inserts of its statement (`statement`, StatementInserts), whose rows a reference's
 * target is read among as the per-call statement's end sees them.
 */
export interface LoadRelation {
	readonly relation: string
	readonly table: ObjectName
	readonly key: NonEmptyReadonlyArray<LoadKeyColumn>
	/** Its primary key's columns as a map of a statement keys them (load/visible.ts canonicalKey), in key order. */
	readonly keyed: NonEmptyReadonlyArray<KeyColumn>
	readonly admits: (
		column: (name: string) => Expr,
		twins: ReadonlyMap<string, Twin>,
		statement: StatementInserts
	) => ReadonlyArray<LoadAdmission>
	/** The names of the fields it states, which a stage column of its input is one of, or else a law's drawn column. */
	readonly fields: ReadonlySet<string>
	/**
	 * The bytes of each of its columns' values whose declared type is of one width (`fixedValueBytes`), by the column's
	 * name: what a map counts a column its insert computes rather than reads off a stage at (`keyReadsOf`).
	 */
	readonly widths: ReadonlyMap<string, number>
	/**
	 * Whether the apply's cut separates any two documents stating one of its keys (`separated`: it is a member of a unit
	 * no seal holds, whose keys the cut reads) or not (`shared`): a refusal of its key credited to the least document
	 * stating it is that document's only where it is separated.
	 */
	readonly cut: "separated" | "shared"
	/**
	 * Each unique object of it beyond its primary key (laws/model/uniques.ts RelationLaws `beyond`) that does not
	 * compare every column of the key (one that does holds apart no two rows the key does not, so the key's
	 * least-document row decides it), by the installed names of the columns it compares: a load's insert admits, at each, only the least document's row and none the
	 * store holds already (`admitted`), so its insert meets none of them.
	 */
	readonly uniques: ReadonlyArray<LoadUnique>
}

/**
 * What a load's insert admits a row by (LoadRelation `admits`, load/checks.ts loadAdmits): a predicate over the row
 * (`holds`, `column` its value of an installed column), such as a reference whose target stands; or the keys a sealed
 * unit another transaction founded, which the row's unit key (`key`, the installed columns of the row that hold it, in
 * the unit's order) must not be one of (`unfounded`): `founded` reads them from `candidates`, a query whose columns
 * `u1` .. `un` are unit keys, as a set built once (load/visible.ts keySet), the unit's root joined at them and its twin
 * excepted, which a row's unit key is probed in (inKeySet), so no read of them runs per row.
 */
export type LoadAdmission =
	| { readonly kind: "holds"; readonly expr: Expr }
	| {
			readonly kind: "unfounded"
			readonly key: NonEmptyReadonlyArray<string>
			readonly founded: (candidates: OperandSelect) => KeySet
	  }

/** The column of a unit key's `i`th field a founded-keys query reads and answers (LoadAdmission `unfounded`). */
export const unitKeyColumn = (i: number): string => `u${String(i + 1)}`

/**
 * A unique object of a relation a load inserts into, beyond its key (LoadRelation `uniques`): the installed names of
 * the columns it compares (`columns`), and the guards a row meets to be held by it (`guard`, write/probe.ts withinRow,
 * the lowering its installed index's predicate has), each over a row's columns by their installed names; none for an
 * object over every row. Two rows conflict at it where they agree at its columns and both meet its guards.
 */
export interface LoadUnique {
	readonly columns: NonEmptyReadonlyArray<string>
	readonly guard: (column: (name: string) => Expr) => ReadonlyArray<Expr>
}

/** A relation's twin (load/types.ts Twin) as its session creates it (sql/ast.ts AddedTable). */
export const addedTableOf = (r: LoadRelation): AddedTable => ({
	name: `grizzle_a_${sha256Base32(wellFormed(`${artifactFormat}\n${printObjectName(r.table)}`))}`,
	document: stageDocument,
	columns: mapNonEmpty(r.key, (k) => ({ name: k.column, kind: k.kind }))
})

/** A relation's twin, its table in pg_temp and its key's columns. */
const twinOf = (r: LoadRelation): Twin => {
	const added = addedTableOf(r)
	return {
		table: { schema: "pg_temp", name: added.name },
		key: mapNonEmpty(r.key, (k) => ({
			name: k.column,
			type:
				k.kind.type.kind === "catalog"
					? k.kind.type.type
					: defect("a key column of a twin is a pg_catalog type")
		}))
	}
}

/**
 * A value traced to one stage (`stage`, its name in pg_temp): an expression over the stage's row, read under
 * `lineageAlias` (`value`), which holds of whichever statement reads the stage, so a credit reads the stage itself.
 */
interface Traced {
	readonly stage: string
	readonly value: Expr
}

/**
 * What a column traces to: a staged row's value, as each of its alternatives (`alts`, one an arm of a set operation the
 * column reads through, in the arms' order, one alone where it reads through none); no stage (a constant, the apply's
 * instant); or nothing a lineage states.
 */
type Trace =
	| { readonly kind: "stage"; readonly alts: NonEmptyReadonlyArray<Traced> }
	| { readonly kind: "constant"; readonly value: Expr }
	| { readonly kind: "untraced"; readonly why: string }

/** A staged read's value over the stage's row (sql/ast.ts StagedRead), the row read under `lineageAlias`. */
const stagedValue = (read: StagedRead): Expr | undefined => {
	switch (read.kind) {
		case "column":
			return col(lineageAlias, read.column)
		case "cast":
			return cast(col(lineageAlias, read.column), read.type)
		case "row":
			return undefined
	}
}

/**
 * The lineage tracer of one statement: every CTE it states, anywhere, by its name (each name the statement's own name
 * supply minted once), and the traces of a column of a FROM source or of an expression of a core.
 */
class Lineage {
	readonly #ctes: ReadonlyMap<string, CteBody>
	/** Each program carrier's column a statement before this one fills, by its setting's name, traced there. */
	readonly #carriers: ReadonlyMap<string, Trace>
	/** The CTEs being traced through, so a recursive CTE's read of itself is untraced, never followed again. */
	readonly #through = new Set<string>()
	constructor(ctes: ReadonlyMap<string, CteBody>, carriers: ReadonlyMap<string, Trace>) {
		this.#ctes = ctes
		this.#carriers = carriers
	}

	/**
	 * Every stored table `query` reads, by its printed name (sql/print.ts printObjectName): its own sources', its
	 * sub-queries', and each statement CTE's it reads, through the CTEs those read.
	 */
	tablesRead(query: OperandSelect): ReadonlySet<string> {
		const read = new Set<string>()
		const through = new Set<string>()
		const ctes = this.#ctes
		const visit: Transform = new Transform({
			...identityHooks,
			fromSource: (source) => {
				if (source.kind === "table") {
					read.add(printObjectName(source.table))
				}
				const body = source.kind === "cte" ? ctes.get(source.name) : undefined
				if (source.kind === "cte" && body !== undefined && !through.has(source.name)) {
					through.add(source.name)
					visit.cteBody(body)
				}
				return source
			}
		})
		visit.select(query)
		return read
	}

	/** The output named `name` of `query`: its core's target of that name, traced in its core. */
	output(query: OperandSelect, name: string, outer: Outer): Trace {
		const at = selectNames(query).indexOf(name)
		return at < 0
			? { kind: "untraced", why: `no output ${name}` }
			: this.outputAt(query.body, at, outer)
	}

	/**
	 * The output at position `at` of a query's body: a core's target there, traced in its core; a parenthesized query's;
	 * or a set operation's, each arm's at `at`, where every arm traces to one value of one staged read.
	 */
	outputAt(body: OperandSelect["body"] | SelectCore, at: number, outer: Outer): Trace {
		switch (body.kind) {
			case "core": {
				const t = body.targets[at]
				return t === undefined
					? { kind: "untraced", why: `no output at ${at}` }
					: this.expr(t.expr, body, outer)
			}
			case "select":
				return this.outputAt(body.body, at, outer)
			case "setOp":
				return armsTrace(
					mapNonEmpty(body.arms, (arm) =>
						this.outputAt(arm.kind === "core" ? arm : arm.body, at, outer)
					),
					at
				)
		}
	}

	/**
	 * The column `column` an INSERT returns: its RETURNING target of that name, a column of the inserted row, traced as
	 * the value the insert's query gives that column.
	 */
	returned(insert: Insert, column: string): Trace {
		const t = insert.returning.find((r) => targetColumnName(r) === column)
		const inserted = t?.expr.kind === "column" ? insert.columns.indexOf(t.expr.column) : -1
		const updates =
			insert.onConflict.kind !== "none" && insert.onConflict.action.kind === "doUpdate"
		return insert.source.kind !== "query" || inserted < 0 || updates
			? { kind: "untraced", why: `column ${column} an insert returns` }
			: this.outputAt(insert.source.query.body, inserted, top)
	}

	/** The column `column` of a CTE whose body is `body`: a query's output, an insert's returned column. */
	cteColumn(body: CteBody, column: string): Trace {
		switch (body.kind) {
			case "select":
				return this.output(body, column, top)
			case "insert":
				return this.returned(body, column)
			case "update":
			case "delete":
			case "merge":
				return { kind: "untraced", why: `column ${column} of a ${body.kind} CTE` }
		}
	}

	/** The column `column` of the FROM source `source`. */
	source(source: FromSource, column: string, level: Outer): Trace {
		switch (source.kind) {
			case "cte": {
				const body = this.#ctes.get(source.name)
				if (body === undefined) {
					return { kind: "untraced", why: `CTE ${source.name} not stated` }
				}
				if (this.#through.has(source.name)) {
					return { kind: "untraced", why: `CTE ${source.name} read inside itself` }
				}
				this.#through.add(source.name)
				const traced = this.cteColumn(body, column)
				this.#through.delete(source.name)
				return traced
			}
			case "derived":
				return this.output(source.query, column, source.lateral === false ? top : level)
			case "arrays": {
				const arrays = source.source
				if (arrays.kind === "setting") {
					const carried = arrays.columns.find((c) => c.definition.name === column)
					const setting = carried === undefined ? undefined : settingRead(carried.array)
					return (
						(setting === undefined ? undefined : this.#carriers.get(setting)) ?? {
							kind: "untraced",
							why: `column ${column} of a carrier no statement before fills from a stage`
						}
					)
				}
				if (arrays.kind !== "input") {
					return { kind: "untraced", why: `column ${column} of ${arrays.kind} arrays` }
				}
				const traced = (value: Expr): Trace => ({
					kind: "stage",
					alts: [{ stage: arrays.stage, value }]
				})
				if (column === arrays.arrays.ordinal) {
					return traced(col(lineageAlias, stageOrdinal))
				}
				const staged = arrays.arrays.columns.find((c) => c.definition.name === column)
				const value = staged === undefined ? undefined : stagedValue(staged.read)
				return value === undefined
					? { kind: "untraced", why: `column ${column} of stage ${arrays.stage}` }
					: traced(value)
			}
			case "table":
			case "read":
			case "view":
			case "probe":
			case "transition":
			case "enclosing":
			case "function":
			case "values":
			case "context":
				return { kind: "untraced", why: `column ${column} of a ${source.kind} source` }
		}
	}

	/**
	 * `e`, an expression of `core`, as its value over one stage's row: each column it reads traced to its source
	 * (`source`), every one to one stage, or none where it reads no column (a constant), its value `e` over the traced
	 * values.
	 */
	expr(e: Expr, level: SelectCore, outer: Outer): Trace {
		if (level.groupBy.length > 0 || level.having.length > 0) {
			return { kind: "untraced", why: "a value of a grouped core" }
		}
		const opaque = opaqueIn(e)
		if (opaque !== undefined) {
			return { kind: "untraced", why: opaque }
		}
		const sources = new Map<string, FromSource>()
		/** The sources a LEFT JOIN may extend with NULLs, whose columns hold no staged row's value at every row. */
		const nullable = new Set<string>()
		/** The conditions every row of the level holds: its WHERE's conjuncts and its inner joins' ON. */
		const holds: Array<Expr> = [...level.where]
		for (const item of level.from) {
			if (item.kind !== "joins") {
				sources.set(sourceAlias(item), item)
				continue
			}
			sources.set(sourceAlias(item.first), item.first)
			for (const step of item.steps) {
				sources.set(sourceAlias(step.source), step.source)
				if (step.kind === "left") {
					nullable.add(sourceAlias(step.source))
				} else if (step.kind === "on") {
					holds.push(step.on)
				}
			}
		}
		const equals = equalColumns(holds)
		/** This level as the scope a lateral source of it reads it through (Outer). */
		const here: Outer = { trace: (table, column) => columnTrace(table, column, true) }
		/**
		 * The trace of column `column` of `table`: its source's, or, where that reaches no staged row (a stored table's
		 * read), the trace of a column every row equates it with (`equals`), one hop.
		 */
		const columnTrace = (table: string, column: string, hop: boolean): Trace => {
			const from = sources.get(table)
			if (from === undefined) {
				return outer.trace(table, column)
			}
			if (nullable.has(table)) {
				return { kind: "untraced", why: `column ${column} of a source a LEFT JOIN may extend` }
			}
			const own = this.source(from, column, here)
			if (own.kind !== "untraced" || !hop) {
				return own
			}
			for (const other of equals.get(`${table}.${column}`) ?? []) {
				const via = columnTrace(other.table, other.column, false)
				if (via.kind === "stage") {
					return via
				}
			}
			return own
		}
		/** Each column `e` reads, traced once, by `table.column`. */
		const traces = new Map<string, Trace>()
		new Transform({
			...identityHooks,
			expr: (x) => {
				if (x.kind === "column") {
					traces.getOrInsertComputed(`${x.table ?? ""}.${x.column}`, () =>
						x.table === undefined
							? { kind: "untraced", why: `column ${x.column} of no source in scope` }
							: columnTrace(x.table, x.column, true)
					)
				}
				return x
			}
		}).expr(e)
		const staged: Array<NonEmptyReadonlyArray<Traced>> = []
		for (const trace of traces.values()) {
			switch (trace.kind) {
				case "untraced":
					return trace
				case "constant":
					break
				case "stage":
					staged.push(trace.alts)
			}
		}
		/** `e` with each column it reads replaced by its value at alternative `alt`: `side` of it, a constant's own. */
		const at = (alt: number): Expr =>
			new Transform({
				...identityHooks,
				expr: (x) => {
					if (x.kind !== "column") {
						return x
					}
					const trace = defined(traces.get(`${x.table ?? ""}.${x.column}`), "a traced column")
					switch (trace.kind) {
						case "untraced":
							return x
						case "constant":
							return structuredClone(trace.value)
						case "stage":
							return defined(trace.alts[alt], "an alternative of an aligned column").value
					}
				}
			}).expr(e)
		const [first, ...rest] = staged
		if (first === undefined) {
			return { kind: "constant", value: at(0) }
		}
		const aligned = rest.every(
			(alts) =>
				alts.length === first.length &&
				alts.every((alt, k) => alt.stage === defined(first[k], "an alternative").stage)
		)
		return aligned
			? {
					kind: "stage",
					alts: mapNonEmpty(first, (alt, k) => ({ stage: alt.stage, value: at(k) }))
				}
			: { kind: "untraced", why: "columns of staged reads no one row of the level aligns" }
	}
}

/** The stage `stage` read whole under `alias`, as a credit reads it: its raw rows, every document's. */
const stageRead = (stage: string, alias: string): FromSource => ({
	kind: "table",
	table: { schema: "pg_temp", name: stage },
	alias
})

/** A lineage value (Traced `value`, over `lineageAlias`) read over the stage read under `alias`. */
const onStage = (value: Expr, alias: string): Expr =>
	new Transform({
		...identityHooks,
		expr: (x) => (x.kind === "column" && x.table === lineageAlias ? { ...x, table: alias } : x)
	}).expr(value)

/**
 * Each program carrier's column `statement` fills (write/carriers: a `set_config('<setting>', coalesce(array_agg(<e>),
 * …)::text, true)` of a core), traced as `e` is in that core, into `carriers` by its setting's name, so every statement
 * after it that reads the carrier traces its column there.
 */
const carrierFills = (statement: Dml, lineage: Lineage, carriers: Map<string, Trace>): void => {
	new Transform({
		...identityHooks,
		core: (level) => {
			for (const t of level.targets) {
				const fill = carrierFill(t.expr)
				if (fill?.kind === "column") {
					carriers.set(fill.setting, lineage.expr(fill.value, level, top))
				}
			}
			return level
		}
	}).dml(statement)
}

/**
 * What a target of a carrier's fill sets (write/carriers/carriers.ts carrierStash, emptyStash): a column's setting, to
 * the array of `value` over its core's rows (`column`); a carrier of no column's count, to its core's count of rows
 * (`count`); or a setting, to its text over no row (`empty`).
 */
type CarrierFill =
	| { readonly kind: "column"; readonly setting: string; readonly value: Expr }
	| { readonly kind: "count"; readonly setting: string }
	| { readonly kind: "empty"; readonly setting: string }

/** The carrier's fill a target's expression `e` is (CarrierFill), none for any other expression. */
const carrierFill = (e: Expr): CarrierFill | undefined => {
	if (e.kind !== "call" || e.fn.kind !== "builtin" || e.fn.name !== "set_config") {
		return undefined
	}
	const [name, set] = e.args
	if (name?.kind !== "literal" || name.value.kind !== "text" || set === undefined) {
		return undefined
	}
	const setting = name.value.value
	if (set.kind === "literal") {
		return { kind: "empty", setting }
	}
	const calls: Array<Extract<Expr, { readonly kind: "call" }>> = []
	new Transform({
		...identityHooks,
		expr: (x) => {
			if (x.kind === "call") {
				calls.push(x)
			}
			return x
		}
	}).expr(set)
	const value = calls.find((x) => x.fn.kind === "arrayAgg")?.args[0]
	if (value !== undefined) {
		return { kind: "column", setting, value }
	}
	return calls.some((x) => x.star)
		? { kind: "count", setting }
		: defect(`a carrier's fill of ${setting} sets neither an array of its rows nor their count`)
}

/**
 * `statement` with every carrier's fill (CarrierFill) turned into the insert of its rows into the carrier's table
 * (sql/ast.ts CarrierTable, by its carrier, `tables`): each core of fills, the one row a carrier's stash aggregates its
 * source into (write/carriers/carriers.ts carrierStash, its riding form ridingStash among them), becomes, for each
 * carrier it fills, a data-modifying CTE of the statement's own WITH, after every CTE it states, `INSERT INTO
 * pg_temp.<table> (<columns>) SELECT <each column's value, at the table's type> FROM <the core's source>`, of no column
 * for a carrier of none, a row per row of its source, as many as its count counted, and none for an emptied fill, whose
 * table its transaction finds empty already (ON COMMIT DELETE ROWS); and the core itself the same targets, each `true`,
 * over no row, so no select of the statement calls set_config and its stratum is its writes alone (`stratumOf`). A core
 * of fills and other targets, a fill of a carrier no table holds, or a fill missing a column of its carrier's, is an
 * internal compiler error.
 */
const carriersInserted = (statement: Dml, tables: ReadonlyMap<CarrierName, CarrierTable>): Dml => {
	const inserts: Array<Cte> = []
	const filled = new Transform({
		...identityHooks,
		core: (level) => {
			const fills = level.targets.map((t) => carrierFill(t.expr))
			if (fills.every((f) => f === undefined)) {
				return level
			}
			const each = fills.map((f) => f ?? defect("a core of a carrier's fill sets carriers alone"))
			const byCarrier = new Map<CarrierName, Array<CarrierFill>>()
			for (const fill of each) {
				const carrier = defined(
					settingCarrier(fill.setting),
					`the carrier of setting ${fill.setting}`
				)
				byCarrier.getOrInsertComputed(carrier, () => []).push(fill)
			}
			for (const [carrier, own] of byCarrier) {
				if (own.every((f) => f.kind === "empty")) {
					continue
				}
				const table = defined(
					tables.get(carrier),
					`the table of carrier ${carrier}, which a load fills`
				)
				const values = table.columns.map((c) => {
					const setting = carrierSetting(carrier, c.name)
					const fill = own.find((f) => f.setting === setting)
					const value =
						fill?.kind === "column"
							? fill.value
							: defect(`carrier ${carrier}'s fill sets its column ${c.name} to its rows`)
					const travelled = value.kind === "cast" ? value.expr : value
					return target(cast(travelled, stageTypeRef(c.kind.type)))
				})
				if (
					!isNonEmpty(table.columns) &&
					!own.some((f) => f.kind === "count" && f.setting === carrierSetting(carrier, undefined))
				) {
					defect(`carrier ${carrier} of no column is filled with its count of rows`)
				}
				inserts.push(
					cte(`load_carrier${String(inserts.length + 1)}`, {
						kind: "insert",
						with: { kind: "none" },
						table: { schema: "pg_temp", name: table.name },
						alias: { kind: "table" },
						onConflict: { kind: "none" },
						returning: [],
						columns: table.columns.map((c) => c.name),
						source: { kind: "query", query: provedSelect("keyed", values, level.from, level.where) }
					})
				)
			}
			return provedCore(
				"oneRow",
				level.targets.map((t) => ({ ...t, expr: lit.bool(true) })),
				[],
				[lit.bool(false)]
			)
		}
	}).dml(statement)
	const [first, ...rest] = [...ctesOfWith(filled.with), ...inserts]
	return first === undefined || !isNonEmpty(inserts)
		? filled
		: { ...filled, with: withOf([first, ...rest]) }
}

/** A query of one core, its rows as they come (OperandSelect). */
const operandQuery = (body: OperandSelect["body"]): OperandSelect => ({
	kind: "select",
	with: { kind: "none" },
	body,
	orderBy: [],
	limit: { kind: "all" },
	offset: { kind: "none" },
	fence: "none"
})

/**
 * Every row's document of the stages `stages` (a stage of no row none), one column, `load_document`, the stages read
 * in turn under aliases of `at`'s.
 */
const documentsOf = (stages: ReadonlyArray<string>, at: string): OperandSelect => {
	const arms = stages.map((stage, i): SelectCore =>
		core(
			[targetAs(col(`${at}_s${i}`, stageDocument), stageDocument)],
			[stageRead(stage, `${at}_s${i}`)],
			[]
		)
	)
	const [first, second, ...rest] = arms
	if (first === undefined) {
		return defect("a load reads a stage")
	}
	return operandQuery(
		second === undefined
			? first
			: { kind: "setOp", op: "UNION ALL", rows: "operand", arms: [first, second, ...rest] }
	)
}

/**
 * `insert`, into `r`, inserting only the rows its relation admits (LoadRelation `admits`), its query read under an
 * alias of its own (`${at}_load_admit`), each row kept where every condition holds of it, its columns by the installed
 * names the insert writes them under; and of those, at its key, only the least document's (`leastJoin`, by its row
 * lineage `lineage`), and at each other unique of the relation (LoadRelation `uniques`) only the row of the least
 * document, then ordinal, stating its value, where the store holds none: a relation parameter's insert as a member's or
 * a stratum's, so no insert meets a unique another document's row or the store holds.
 */
const admitted = (
	insert: Insert,
	r: LoadRelation,
	twins: ReadonlyMap<string, Twin>,
	statement: StatementInserts,
	lineage: RowLineage,
	at: string
): Insert => {
	if (insert.source.kind !== "query") {
		return defect(`the load's insert into ${r.relation} reads a query`)
	}
	const query = insert.source.query
	const outputs = selectNames(query).map((name) =>
		defined(name, `an output the insert into ${r.relation} names`)
	)
	if (new Set(outputs).size !== outputs.length) {
		return defect(`the insert into ${r.relation} reads two outputs of one name`)
	}
	const alias = `${at}_load_admit`
	const column = (name: string): Expr =>
		col(
			alias,
			defined(
				outputs[insert.columns.indexOf(name)],
				`column ${name} the insert into ${r.relation} writes`
			)
		)
	const admissions = r.admits(column, twins, statement)
	/** The insert's source rows, stated once (a CTE of the insert's query), read by its admission and its founded keys. */
	const source = `${at}_load_source`
	const least = leastOf(r, lineage, at)
	/** The key value a row of the insert holds in its relation's key column `name`, read under `of`. */
	const keyOf = (of: string) => (name: string): Expr =>
		col(
			of,
			defined(outputs[insert.columns.indexOf(name)], `key column ${name} the insert into ${r.relation} writes`)
		)
	const within = `${at}_load_within`
	/**
	 * The insert's source rows, each beside its key's least row (`leastOf`, the map's value at its key, under
	 * `leastColumn`), read under `alias`: one lookup a row of the map the statement builds once, a row whose key the map
	 * lacks none of the source's (every key a row writes is staged), kept under inKeySet so no value read is absent.
	 */
	const read: FromSource = {
		kind: "derived",
		alias,
		lateral: false,
		query: select(
			provedCore(
				"keyed",
				[
					...outputs.map((name) => target(col(within, name))),
					targetAs(valueAt(least, keyOf(within)), leastColumn)
				],
				[cteRefAs(source, within)],
				[inKeySet(least, keyOf(within))]
			)
		)
	}
	const rows = (q: Select): Insert => ({
		...insert,
		source: {
			kind: "query",
			query: {
				...q,
				with: withOf([cte(source, query)])
			}
		}
	})
	/**
	 * Each sealed unit's keys another transaction founded among the source's, a set the insert builds once
	 * (load/visible.ts keySet, an InitPlan), each row's unit key probed in it: none a row's own, and no read of the
	 * founded keys, nor of the root or its twin, runs per row of the insert. The set's text is no more than the source's
	 * candidate unit keys' (a founded key is one of them), each the leading columns of the key of a row the insert
	 * reads from its stage, whose credit entry over the whole key ingest counts in its document's mapBytes (load/ingest.ts),
	 * so the apply's cut bounds the set within creditMapMostBytes too.
	 */
	const admits: Array<Expr> = [
		...admissions.flatMap((a) => (a.kind === "holds" ? [a.expr] : [])),
		...admissions.flatMap((a) => {
			if (a.kind !== "unfounded") {
				return []
			}
			const byUnit = new Map(a.key.map((k, i) => [unitKeyColumn(i), k] as const))
			const set = a.founded(
				select(
					distinctCore(
						mapNonEmpty(a.key, (k, i) => targetAs(column(k), unitKeyColumn(i))),
						[cteRefAs(source, alias)],
						[]
					)
				)
			)
			return [not(inKeySet(set, (c) => column(defined(byUnit.get(c), "a unit key column of the founded set"))))]
		})
	]
	/** The least row's document and ordinal, and whether the row is that row, its every traced column equal. */
	const leastAt = (i: number): Expr => binary("->", col(alias, leastColumn), lit.int(i, types.integer))
	const joined = {
		from: read,
		document: cast(binary("->>", col(alias, leastColumn), lit.int(0, types.integer)), types.integer),
		ordinal: cast(binary("->>", col(alias, leastColumn), lit.int(1, types.integer)), types.integer)
	}
	admits.push(
		eq(
			leastAt(2),
			call(
				"jsonb_build_array",
				[...lineage.key, ...lineage.columns].map((l) => column(l.column))
			)
		)
	)
	const [firstUnique, ...otherUniques] = r.uniques
	if (firstUnique === undefined) {
		return rows(
			select(
				provedCore(
					"keyed",
					outputs.map((name) => target(col(alias, name))),
					[joined.from],
					admits
				)
			)
		)
	}
	/** The output the insert writes column `name` of its relation from, a unique's column the insert must write. */
	const outputOf = (name: string, unique: LoadUnique): string =>
		defined(
			outputs[insert.columns.indexOf(name)],
			`column ${name} of unique (${unique.columns.join(", ")}) of ${r.relation}, which the load's insert writes`
		)
	const ranked = `${at}_load_ranked`
	const rank = (i: number) => `${at}_load_rank${String(i)}`
	const held = (i: number) => `${at}_load_held${String(i)}`
	const uniques = [firstUnique, ...otherUniques] as const
	/** Whether a row, its columns read by `of`, is held by `unique`: every guard of it true, true of an unguarded one. */
	const heldBy = (unique: LoadUnique, of: (name: string) => Expr): Expr => {
		const [g, ...gs] = unique.guard(of)
		return g === undefined ? lit.bool(true) : and([g, ...gs])
	}
	const ranks: OperandSelect = select(
		provedCore(
			"keyed",
			[
				...outputs.map((name) => target(col(alias, name))),
				...uniques.map((unique, i) =>
					targetAs(
						{
							kind: "call",
							fn: { kind: "builtin", name: "row_number" },
							args: [],
							star: false,
							distinct: false,
							orderBy: [],
							withinGroup: [],
							over: {
								partitionBy: [
									...unique.columns.map((name) => column(name)),
									heldBy(unique, column)
								],
								orderBy: [asc(joined.document), asc(joined.ordinal)],
								frame: undefined
							}
						},
						rank(i)
					)
				),
				...uniques.map((unique, i) => targetAs(heldBy(unique, column), held(i)))
			],
			[joined.from],
			admits
		)
	)
	const stored = `${at}_load_stored`
	return rows(
		select(
			provedCore(
				"keyed",
				outputs.map((name) => target(col(ranked, name))),
				[{ kind: "derived", query: ranks, alias: ranked, lateral: false }],
				uniques.map((unique, i) =>
					or([
						not(col(ranked, held(i))),
						and([
							eq(col(ranked, rank(i)), lit.int(1, types.bigint)),
							notExists(writtenSublink, () =>
								select(
									provedCore(
										"keyed",
										[],
										[{ kind: "table", table: r.table, alias: stored }],
										[
											...unique.columns.map((name) =>
												eq(col(stored, name), col(ranked, outputOf(name, unique)))
											),
											...unique.guard((name) => col(stored, name))
										]
									)
								)
							)
						])
					])
				)
			)
		)
	)
}

/** `from` with the join step `step` after its last. */
export const withStep = (from: FromItem, step: JoinStep): FromItem =>
	from.kind === "joins"
		? { ...from, steps: appendNonEmpty(from.steps, step) }
		: { kind: "joins", first: from, steps: [step] }

/** The column of a source row the least row of its key stands in, a jsonb array (`leastOf`). */
const leastColumn = "load_least"

/**
 * The least rows of the stage `lineage` reads, one a key, the least document's (DISTINCT ON the key's values, by
 * load_document then ordinal), as a map the insert into `r` builds once (load/visible.ts keyValues, an InitPlan): each
 * key's text to `[document, ordinal, [traced…]]`, its every column the lineage traces as the row states it. A member
 * slot's or a stratum's filled rows at one key, two documents' of a sealed unit no cut separates, are so inserted as the
 * serial path founds them, the least document's, a row kept only where its traced columns equal its key's least row's
 * (`admitted`), and the others never land, which the stands check (load/checks.ts) refuses each its own document for;
 * ON CONFLICT DO NOTHING alone would keep whichever row the plan meets first. One lookup a row of a map built once, so
 * no read of the stage stands beside the insert's rows, which a nested loop would reread once a row.
 *
 * Its bytes: an entry is its key's text and `[d, o, [traced…]]`, which ingest counts for each row the stage holds
 * (load/ingest.ts mapBytesOf over load/stage.ts keyReadsOf, each read's key and image), so the apply's cut bounds it
 * within creditMapMostBytes as it does the credit maps.
 */
const leastOf = (r: LoadRelation, lineage: RowLineage, at: string): KeyValues => {
	const stage = `${at}_load_staged`
	const keyed = mapNonEmpty(lineage.key, (k) => onStage(k.value, stage))
	const traced = [...lineage.key, ...lineage.columns]
	return keyValues(
		r.relation,
		mapNonEmpty(lineage.key, (k) =>
			defined(
				r.keyed.find((c) => c.column === k.column),
				`the key column ${k.column} of ${r.relation}`
			)
		),
		() => ({
			...select(
				distinctOnCore(
					keyed,
					appendNonEmpty(
						mapNonEmpty(keyed, (k, i) => targetAs(k, `k${String(i)}`)),
						targetAs(
							call("jsonb_build_array", [
								col(stage, stageDocument),
								col(stage, stageOrdinal),
								call(
									"jsonb_build_array",
									traced.map((l) => onStage(l.value, stage))
								)
							]),
							"v"
						)
					),
					[stageRead(lineage.stage.name, stage)],
					[]
				)
			),
			orderBy: [...keyed.map(asc), asc(col(stage, stageDocument)), asc(col(stage, stageOrdinal))]
		}),
		types.jsonb
	)
}

/**
 * What makes `e` no value of one row, where something does: a sub-query (EXISTS, a scalar or an array sub-query), which
 * reads rows of its own, or a window function, which reads its partition's; none where it is a function of its row.
 */
const opaqueIn = (e: Expr): string | undefined => {
	let opaque: string | undefined
	new Transform({
		...identityHooks,
		expr: (x) => {
			if (x.kind === "exists" || x.kind === "subquery" || x.kind === "array") {
				opaque = `a ${x.kind} sub-query`
			} else if (x.kind === "call" && x.over !== undefined) {
				opaque = "a window function"
			}
			return x
		}
	}).expr(e)
	return opaque
}

/**
 * The columns each column equals at every row `holds` keeps, by `table.column`: each conjunct `a = b` of two qualified
 * columns (an AND's conjuncts among them), both ways.
 */
const equalColumns = (
	holds: ReadonlyArray<Expr>
): ReadonlyMap<string, ReadonlyArray<{ readonly table: string; readonly column: string }>> => {
	const equals = new Map<string, Array<{ readonly table: string; readonly column: string }>>()
	const visit = (e: Expr): void => {
		if (e.kind === "and") {
			for (const arg of e.args) {
				visit(arg)
			}
			return
		}
		if (
			e.kind === "binary" &&
			e.op === "=" &&
			e.left.kind === "column" &&
			e.right.kind === "column" &&
			e.left.table !== undefined &&
			e.right.table !== undefined
		) {
			const left = { table: e.left.table, column: e.left.column }
			const right = { table: e.right.table, column: e.right.column }
			equals.getOrInsertComputed(`${left.table}.${left.column}`, () => []).push(right)
			equals.getOrInsertComputed(`${right.table}.${right.column}`, () => []).push(left)
		}
	}
	for (const e of holds) {
		visit(e)
	}
	return equals
}

/**
 * The scope a query's columns are read in beside its own FROM: the level a lateral source of it correlates with, which
 * traces a column of that level's sources (Lineage.expr); the statement's top, where no column is in scope.
 */
interface Outer {
	readonly trace: (table: string, column: string) => Trace
}

/** The statement's top scope (Outer): no source beside a level's own. */
const top: Outer = {
	trace: (_table, column) => ({ kind: "untraced", why: `column ${column} of no source in scope` })
}

/**
 * The trace of output `at` of a set operation, its arms' `traces` in order: one constant where every arm gives it; else
 * every arm's alternatives in the arms' order (Trace `stage`), where every arm reads a staged row; else untraced.
 */
const armsTrace = (traces: NonEmptyReadonlyArray<Trace>, at: number): Trace => {
	const [first, ...rest] = traces
	if (
		first.kind === "constant" &&
		rest.every((t) => t.kind === "constant" && exprText(t.value) === exprText(first.value))
	) {
		return first
	}
	const alts: Array<Traced> = []
	for (const trace of traces) {
		if (trace.kind !== "stage") {
			return {
				kind: "untraced",
				why: `output ${at} of a set operation whose arm reads no staged row`
			}
		}
		for (const alt of trace.alts) {
			alts.push(alt)
		}
	}
	return { kind: "stage", alts: isNonEmpty(alts) ? alts : defect("a set operation's arms trace") }
}

/** The name a FROM source's columns are read under: its alias, a CTE read under its own name its name. */
const sourceAlias = (source: FromSource): string => {
	if (source.kind !== "cte") {
		return source.alias
	}
	switch (source.alias.kind) {
		case "as":
			return source.alias.alias
		case "own":
			return source.name
	}
}

/** Every CTE `statement` states, at any depth, by its name. */
const statedCtes = (statement: Dml): ReadonlyMap<string, CteBody> => {
	const ctes = new Map<string, CteBody>()
	const visit = (w: WithClause): WithClause => {
		for (const c of w.ctes) {
			ctes.set(c.name, c.query)
		}
		return w
	}
	const walk = new Transform({ ...identityHooks, with: visit })
	walk.dml(statement)
	return ctes
}

/**
 * The read of a load's input arrays `source` (sql/ast.ts ArraysSource `input`), aliased `alias`: the input's normal
 * form, the stage `copy` fills in read as a table, one row per fact, every stage column compared (the first document's,
 * the least `load_document` then `o`, where the read delivers the ordinal; any, alike, where it does not), as the host's normalization compares whole facts, fenced apart (OFFSET 0) as
 * a call's staged read is (sql/print.ts printStaged), each array delivered as that read delivers it (StagedRead), under
 * its name. A session's stage is a table of pg_temp the load reads as any table, so the AST holds no load's form of an
 * input: a statement installed is one of the AST a call's is.
 */
const normalRead = (
	source: Extract<ArraysSource, { readonly kind: "input" }>,
	copy: StageCopy,
	alias: string
): FromSource => {
	const scan = source.scan
	const fact = mapNonEmpty(copy.columns, (_, i) => col(scan, stageColumn(i)))
	const delivered = (read: StagedRead): Expr => {
		switch (read.kind) {
			case "column":
				return col(scan, read.column)
			case "cast":
				return cast(col(scan, read.column), read.type)
			case "row":
				return {
					kind: "composite",
					items: mapNonEmpty(read.columns, (c) => col(scan, c)),
					type: read.type
				}
		}
	}
	const [first, ...rest] = source.arrays.columns
	const targets = [
		targetAs(delivered(first.read), first.definition.name),
		...rest.map(({ definition, read }) => targetAs(delivered(read), definition.name)),
		...(source.arrays.ordinal === undefined
			? []
			: [targetAs(col(scan, stageOrdinal), source.arrays.ordinal)])
	] as const
	/**
	 * Where the read delivers no ordinal, the first document's row of a fact prints as any other's, so the fact's rows
	 * are its distinct stage columns, order-free (a hash or a sort, the planner's choice), each delivered from them;
	 * where it delivers the ordinal, the first document's (DISTINCT ON the fact, by document then ordinal).
	 */
	const facts: FromSource =
		source.arrays.ordinal === undefined
			? {
					kind: "derived",
					alias: scan,
					lateral: false,
					query: select(
						distinctCore(
							mapNonEmpty(copy.columns, (_, i) => targetAs(col(scan, stageColumn(i)), stageColumn(i))),
							[stageRead(source.stage, scan)],
							[]
						)
					)
				}
			: stageRead(source.stage, scan)
	return {
		kind: "derived",
		alias,
		lateral: false,
		query:
			source.arrays.ordinal === undefined
				? { ...select(provedCore("keyed", targets, [facts], [])), fence: "apart" }
				: {
						...select(distinctOnCore(fact, targets, [facts], [])),
						orderBy: [...fact.map(asc), asc(col(scan, stageDocument)), asc(col(scan, stageOrdinal))],
						fence: "apart"
					}
	}
}

/**
 * A load's refusals (see the header): the temporary table, emptied at COMMIT, each refusal a site of the load's
 * statements recorded where its per-call statement raises: the least document stating its witness, by one read of the
 * site (an arm of it, through one staged read: `document`), and the three texts its per-call statement raises it with
 * (write/refusal.ts refusalGuard): its SQLSTATE, its constraint and its DETAIL, which the snapshot reads its law from as
 * it reads a call's refusal. Two reads of one refusal by two sites or arms both record it, and its check reads each once
 * (DISTINCT); the apply's least document is the least of every row. It holds no key (sql/ast.ts AddedTable).
 */
/** The column of the load's refusals naming the flight statement whose refusal site recorded a row (LoadFlight). */
const refusalStatement = "statement"

export const loadRefusals: AddedTable = {
	name: `grizzle_r_${sha256Base32(wellFormed(`${artifactFormat}\nrefusals`))}`,
	document: refusalColumns.law[0],
	columns: [
		{
			name: refusalStatement,
			kind: {
				type: { kind: "catalog", type: { ...types.integer, array: false } },
				collation: "default"
			}
		},
		{
			name: refusalColumns.law[1],
			kind: {
				type: { kind: "catalog", type: { ...types.text, array: false } },
				collation: cUtf8Collation
			}
		},
		{
			name: refusalColumns.law[2],
			kind: {
				type: { kind: "catalog", type: { ...types.text, array: false } },
				collation: cUtf8Collation
			}
		},
		{
			name: refusalColumns.law[3],
			kind: {
				type: { kind: "catalog", type: { ...types.text, array: false } },
				collation: cUtf8Collation
			}
		}
	]
}

/**
 * How a refusal row's document is read (creditedRows): the stage it reads and each output equal to a value of the
 * stage's row (`on`); or, where it reads no staged row, the apply's least document (`least`).
 */
type Credit =
	| {
			readonly kind: "stage"
			readonly stage: string
			readonly on: NonEmptyReadonlyArray<{ readonly output: number; readonly value: Expr }>
	  }
	| { readonly kind: "least" }

/** A core's targets with the witness targets after them. */
const withWitnesses = (
	targets: ReadonlyArray<Target>,
	witnesses: NonEmptyReadonlyArray<Target>
): NonEmptyReadonlyArray<Target> => {
	const all = [...targets, ...witnesses]
	return isNonEmpty(all) ? all : witnesses
}

/**
 * Whether the refusal site's arm `arm` refuses a key (write/refusal.ts refusalRank): two rows of a write at one key
 * (`sameKey`), or a row at a key the store holds otherwise (`conflict`), by the rank literal every arm leads with.
 */
const keyArm = (arm: OperandSelect): boolean => {
	const rank = armRank(arm)
	return rank === refusalRank.sameKey || rank === refusalRank.conflict
}

/**
 * The rank the refusal site's arm `arm` leads with (write/refusal.ts refusalRank), none where it states none. An arm of
 * rank `unique`, a row meeting another unique of its relation than the key, is never recorded: a load's insert admits,
 * at each such unique, only the least document's row and none the store holds (`admitted`), and the stands check
 * refuses each row that did not land for its own document, where the arm, crediting the least document whose staged
 * row states its witness, would name another.
 */
const armRank = (arm: OperandSelect): number | "none" => {
	const rank = arm.body.kind === "core" ? arm.body.targets[0].expr : undefined
	return rank?.kind === "literal" && rank.value.kind === "int" ? Number(rank.value.value) : "none"
}

/** The prefix of the outputs creditedRows adds to a site's arm, the columns its rows are read from. */
const witnessOutput = "__load_witness_"

/**
 * How the rows of one arm of a refusal site (`rows`) are credited to their documents: by the staged row each refused row
 * reads, where the arm is a core whose conditions and outputs read columns of staged rows (each such column added to
 * its outputs, `witnessOutput`, and compared with its value over the stage, aligned alternatives one way each), so a
 * refusal whose DETAIL names no row (an entry's precheck) is credited still; else by its DETAIL (`detail`, an output
 * position) where that traces to staged rows; else, a witness that reads no staged row at all (a constant, the store's
 * or the claims' alone), which refuses every document of the apply alike as each call would be refused, to the apply's
 * least document; a witness computed from staged values no lineage reaches is an internal error.
 */
const creditedRows = (
	lineage: Lineage,
	rows: OperandSelect,
	detail: number,
	site: string
): { readonly rows: OperandSelect; readonly credits: NonEmptyReadonlyArray<Credit> } => {
	const body = rows.body
	if (body.kind === "core") {
		const read = new Map<string, { readonly table: string; readonly column: string }>()
		const visit = new Transform({
			...identityHooks,
			expr: (x) => {
				if (x.kind === "column" && x.table !== undefined) {
					read.set(`${x.table}.${x.column}`, { table: x.table, column: x.column })
				}
				return x
			}
		})
		for (const e of [...body.where, ...body.targets.map((t) => t.expr)]) {
			visit.expr(e)
		}
		const witnesses: Array<{
			readonly table: string
			readonly column: string
			readonly alts: NonEmptyReadonlyArray<Traced>
		}> = []
		/** The aliases of the core's sources a witness may be read off: none of a stored table's, whose columns are its
		 * fields' alone, not every column a statement of its own reads. */
		const readable = new Set<string>()
		for (const item of body.from) {
			for (const source of item.kind === "joins"
				? [item.first, ...item.steps.map((step) => step.source)]
				: [item]) {
				if (source.kind === "cte" || source.kind === "derived" || source.kind === "arrays") {
					readable.add(sourceAlias(source))
				}
			}
		}
		for (const r of read.values()) {
			if (!readable.has(r.table)) {
				continue
			}
			const trace = lineage.expr(col(r.table, r.column), body, top)
			const [first] = witnesses
			if (
				trace.kind === "stage" &&
				(first === undefined ||
					(first.alts.length === trace.alts.length &&
						trace.alts.every(
							(alt, a) => alt.stage === defined(first.alts[a], "an alternative").stage
						)))
			) {
				witnesses.push({ table: r.table, column: r.column, alts: trace.alts })
			}
		}
		const keyed = keyWitnesses(witnesses)
		if (isNonEmpty(keyed)) {
			const [first] = keyed
			const outputs = body.targets.length
			const targets = mapNonEmpty(keyed, (w, i) =>
				targetAs(col(w.table, w.column), `${witnessOutput}${i}`)
			)
			return {
				rows: { ...rows, body: { ...body, targets: withWitnesses(body.targets, targets) } },
				credits: mapNonEmpty(first.alts, (alt, a) => ({
					kind: "stage" as const,
					stage: alt.stage,
					on: mapNonEmpty(keyed, (w, i) => ({
						output: outputs + i,
						value: defined(w.alts[a], "an aligned alternative").value
					}))
				}))
			}
		}
	}
	const traced = lineage.outputAt(body, detail, top)
	switch (traced.kind) {
		case "stage":
			return {
				rows,
				credits: mapNonEmpty(traced.alts, (alt) => ({
					kind: "stage" as const,
					stage: alt.stage,
					on: [{ output: detail, value: alt.value }] as const
				}))
			}
		case "constant":
			return { rows, credits: [{ kind: "least" }] }
		case "untraced":
			return readsStage(rows)
				? defect(
						`refusal site ${site} states a witness the load credits to no document: ${traced.why}`
					)
				: { rows, credits: [{ kind: "least" }] }
	}
}

/**
 * The witnesses of a refusal site's arm a load credits its rows by (creditedRows), each with its value over the stage
 * in each aligned alternative: every one whose value is a stage column, through casts; and every one computed from the
 * stage's columns (an entry function's call, a generation) but where, in every alternative, each stage column it reads
 * is the value of one of those, so the row it matches is the one they match already, and the stage is never joined
 * at a computed value, which the join would evaluate again at every staged row though the arm's source computed it
 * once. A computed witness that reads a stage column no plain witness holds stays, the one witness of that column.
 */
const keyWitnesses = <W extends { readonly alts: NonEmptyReadonlyArray<Traced> }>(
	witnesses: ReadonlyArray<W>
): ReadonlyArray<W> => {
	const peeled = (e: Expr): Expr => (e.kind === "cast" || e.kind === "collate" ? peeled(e.expr) : e)
	const stagedColumn = (e: Expr): string | undefined => {
		const value = peeled(e)
		return value.kind === "column" && value.table === lineageAlias ? value.column : undefined
	}
	const plain = (w: W): boolean => w.alts.every((alt) => stagedColumn(alt.value) !== undefined)
	const held = (at: number): ReadonlySet<string> =>
		new Set(
			witnesses.flatMap((w) => {
				const column = plain(w) ? stagedColumn(defined(w.alts[at], "an aligned alternative").value) : undefined
				return column === undefined ? [] : [column]
			})
		)
	const read = (e: Expr): ReadonlyArray<string> => {
		const columns: Array<string> = []
		new Transform({
			...identityHooks,
			expr: (x) => {
				if (x.kind === "column" && x.table === lineageAlias) {
					columns.push(x.column)
				}
				return x
			}
		}).expr(e)
		return columns
	}
	return witnesses.filter(
		(w) =>
			plain(w) ||
			!w.alts.every((alt, at) => {
				const columns = held(at)
				return read(alt.value).every((c) => columns.has(c))
			})
	)
}

/** Whether `rows` read a staged input anywhere, a value no lineage reaching it is then a computed one it lost. */
const readsStage = (rows: OperandSelect): boolean => {
	let staged = false
	new Transform({
		...identityHooks,
		fromSource: (source) => {
			if (
				source.kind === "arrays" &&
				(source.source.kind === "input" || source.source.kind === "setting")
			) {
				staged = true
			}
			return source
		}
	}).selectChildren(rows)
	return staged
}

/**
 * The load's read of the refusals the statement at position `at` of its flight recorded (load/types.ts SetCheck, the law
 * layout): each row of `loadRefusals` of that statement, a document one of its refusal sites refused, with the texts
 * the site raises: which documents it refuses, the law a refused one reports being its own per-call call's (load/apply.ts
 * attribution). A load reads one a statement that records any (LoadFlight `refusals`).
 */
export const loadRefusalsCheck = (at: number): SetCheck => {
	const alias = "refused"
	return {
		answers: "law",
		query: select(
			distinctCore(
				mapNonEmpty(refusalColumns.law, (name) => target(col(alias, name))),
				[{ kind: "table", table: { schema: "pg_temp", name: loadRefusals.name }, alias }],
				[eq(col(alias, refusalStatement), lit.int(at, types.integer))]
			)
		)
	}
}

/** A refusal site of a statement: the CTE of its refusal rows, by its name, and the columns its call raises. */
interface RefusalSite {
	readonly state: string
	readonly constraint: string
	readonly detail: string
}

/**
 * Every refusal site of `statement` (write/refusal.ts sourcedRefusalGuard): each core whose one condition calls the
 * refusal function over one CTE's row, by that CTE's name, with the columns of it the call reads; a call anywhere else,
 * which the load's form would fold unrecorded, is an internal error.
 */
const refusalSites = (statement: Dml): ReadonlyMap<string, RefusalSite> => {
	const sites = new Map<string, RefusalSite>()
	let calls = 0
	new Transform({
		...identityHooks,
		expr: (e) => {
			if (refuses(e)) {
				calls += 1
			}
			return e
		},
		core: (level) => {
			const refusal = level.where.find(refuses)
			if (refusal?.kind !== "call") {
				return level
			}
			if (level.where.length !== 1 || refusal.args.length !== 3) {
				return defect("a refusal site's one condition is its call of the refusal function")
			}
			const [from] = level.from
			const [state, constraint, detail] = refusal.args
			if (
				level.from.length !== 1 ||
				from?.kind !== "cte" ||
				state?.kind !== "column" ||
				constraint?.kind !== "column" ||
				detail?.kind !== "column"
			) {
				return defect("a refusal site calls the refusal function over one CTE's columns")
			}
			if (sites.has(from.name)) {
				return defect(`two refusal sites read CTE ${from.name}`)
			}
			sites.set(from.name, {
				state: state.column,
				constraint: constraint.column,
				detail: detail.column
			})
			return level
		}
	}).dml(statement)
	return calls === sites.size
		? sites
		: defect(
				`a statement calls the refusal function ${calls} times, at ${sites.size} refusal sites`
			)
}

/**
 * The CTE `e` gates on, where it is a statement-wide gate: NOT EXISTS over every row of one CTE, no condition and no outer column (the
 * per-call write's refusals, write/insert/protocol.ts `refusals`, among them its unique probe's), which holds back every
 * row of a per-call statement where its call refuses any. A load's statement is many calls: it decides each document
 * apart (its key's and each unique's least-document rows, `admitted`; the refusals it records, `recorded`) and refuses
 * a document for its own rows, so the gate holds there, where it would hold back every document's rows for one's.
 */
const gateOf = (e: Expr): string | undefined => {
	if (e.kind !== "exists" || !e.not || e.query.body.kind !== "core") {
		return undefined
	}
	const [source, ...others] = e.query.body.from
	return others.length === 0 && source?.kind === "cte" && e.query.body.where.length === 0
		? source.name
		: undefined
}

/**
 * The CTEs whose rows the refusals of `statement` read (every CTE a sub-link that calls the refusal function reads,
 * through the CTEs those read): a gate over one of them (`gateOf`) folds, its rows judged per document by the load (a
 * site's arm recorded, or decided by its least-document rows and the stands check); a gate over any other is an
 * internal error, since folding it would write every document's rows past a condition nothing refuses a document for.
 */
const judgedCtes = (statement: Dml, ctes: ReadonlyMap<string, CteBody>): ReadonlySet<string> => {
	const judged = new Set<string>()
	const reach = (name: string): void => {
		const body = ctes.get(name)
		if (judged.has(name) || body === undefined) {
			return
		}
		judged.add(name)
		readsOf(body)
	}
	const readsOf = (body: CteBody | OperandSelect): void => {
		const visit = new Transform({
			...identityHooks,
			fromSource: (source) => {
				if (source.kind === "cte") {
					reach(source.name)
				}
				return source
			}
		})
		if (body.kind === "select") {
			visit.select(body)
		} else {
			visit.cteBody(body)
		}
	}
	new Transform({
		...identityHooks,
		expr: (e) => {
			if ((e.kind === "exists" || e.kind === "subquery") && callsRefusal(e)) {
				readsOf(e.query)
			}
			return e
		}
	}).dml(statement)
	return judged
}

/** Whether `e` calls the installation's refusal function anywhere in it (`refuses`). */
const callsRefusal = (e: Expr): boolean => {
	let found = false
	new Transform({
		...identityHooks,
		expr: (x) => {
			found = found || refuses(x)
			return x
		}
	}).expr(e)
	return found
}

/** Whether `e` calls the installation's refusal function (write/refusal.ts refusalRef). */
const refuses = (e: Expr): boolean =>
	e.kind === "call" && e.fn.kind === "qualified" && e.fn.name === refusalFunctionName

/**
 * The row lineage of `insert`, into `r`, read in `statement` (see the header): each key column its value over the one
 * stage every traced key column reaches, the apply's instant out of it, any other key column untraced an internal
 * error; then each other column the insert writes, where it traces to that stage's one row or to a constant.
 */
const lineageOf = (lineage: Lineage, insert: Insert, r: LoadRelation): RowLineage => {
	if (insert.source.kind !== "query") {
		return defect(`the load's insert into ${r.relation} reads a query`)
	}
	const query = insert.source.query
	let found: Traced | undefined
	const key: Array<{ readonly column: string; readonly value: Expr }> = []
	for (const k of r.key) {
		const at = insert.columns.indexOf(k.column)
		const traced: Trace =
			at < 0
				? { kind: "untraced", why: `column ${k.column} not inserted by name` }
				: lineage.outputAt(query.body, at, top)
		switch (traced.kind) {
			case "untraced":
				if (!k.instant) {
					return defect(
						`the load's insert into ${r.relation} computes its key column ${k.column} from no one stage: ${traced.why}`
					)
				}
				break
			case "constant":
				key.push({ column: k.column, value: traced.value })
				break
			case "stage": {
				const [alt, ...others] = traced.alts
				if (others.length > 0 || (found !== undefined && found.stage !== alt.stage)) {
					return defect(
						`the load's insert into ${r.relation} reads its key column ${k.column} from more than one staged read`
					)
				}
				found = alt
				key.push({ column: k.column, value: alt.value })
			}
		}
	}
	const traced = found ?? defect(`the load's insert into ${r.relation} reads its key from no stage`)
	const keyColumns = new Set(r.key.map((k) => k.column))
	const columns = insert.columns.flatMap((column, at) => {
		if (keyColumns.has(column)) {
			return []
		}
		const t = lineage.outputAt(query.body, at, top)
		switch (t.kind) {
			case "constant":
				return [{ column, value: t.value }]
			case "stage": {
				const [alt, ...others] = t.alts
				return others.length === 0 && alt.stage === traced.stage
					? [{ column, value: alt.value }]
					: []
			}
			case "untraced":
				return []
		}
	})
	return {
		relation: r.relation,
		stage: { schema: "pg_temp", name: traced.stage },
		key: isNonEmpty(key)
			? key
			: defect(`the load's insert into ${r.relation} traces no key column`),
		columns
	}
}

/**
 * `statement`, a per-call statement whose staged reads are already the load's (write/program/stages.ts `load`), in the
 * load's form (see the header): its refusals folded, each insert into a relation of `relations` (by its table's printed
 * name) ON CONFLICT DO NOTHING with its key returned into its twin, and each such insert's lineage.
 */
export const loadStatement = (
	statement: Dml,
	stages: ReadonlyMap<string, StageCopy>,
	relations: ReadonlyMap<string, LoadRelation>,
	carriers: ReadonlyMap<string, Trace>,
	writtenBefore: ReadonlySet<string>,
	inputs: ReadonlyMap<string, InputKey["kind"]>,
	flightAt: number
): LoadStatement => {
	const lineage = new Lineage(statedCtes(statement), carriers)
	const twins = new Map([...relations.values()].map((r) => [r.relation, twinOf(r)] as const))
	/** The apply's least document, its one row under `alias`: the least load_document of every stage of the flight. */
	const least = (alias: string): FromSource => ({
		kind: "derived",
		alias,
		lateral: false,
		query: select(
			provedCore(
				"oneRow",
				[targetAs(call("min", [col(`${alias}_d`, stageDocument)]), stageDocument)],
				[
					{
						kind: "derived",
						alias: `${alias}_d`,
						lateral: false,
						query: documentsOf([...stages.keys()], alias)
					}
				],
				[]
			)
		)
	})
	const sites = refusalSites(statement)
	const judged = judgedCtes(statement, statedCtes(statement))
	const inserts: Array<LoadInsert> = []
	let records = 0
	/** The relations this statement inserts into from the stage `stage`, by their inserts' row lineage. */
	const stagedInto = (stage: string): ReadonlyArray<LoadRelation> =>
		[...statedCtes(statement).values()].flatMap((body) => {
			const r = body.kind === "insert" ? relations.get(printObjectName(body.table)) : undefined
			return body.kind === "insert" &&
				r !== undefined &&
				lineageOf(lineage, body, r).stage.name === stage
				? [r]
				: []
		})
	/**
	 * Whether a key arm of the refusal site `site` (`keyArm`) is recorded, by its credits' stages: not where every one is
	 * a member slot's or a stratum's filled rows, which several documents of an apply may state at one key of a sealed
	 * unit, the cut never separating them, so the least of them is not the one refused: the row the insert's ON CONFLICT
	 * DO NOTHING drops is its own document's, which the stands check (load/checks.ts) refuses; recorded where every one
	 * is a relation parameter's, whose rows no stage states one to one, each relation it inserts into separated by the
	 * cut (LoadRelation `cut`), so one document at most states each key; any other an internal error naming it.
	 */
	const keyRecorded = (site: string, credits: NonEmptyReadonlyArray<Credit>): boolean => {
		const staged = credits.map((credit) =>
			credit.kind === "stage"
				? credit.stage
				: defect(`refusal site ${site}'s key arm reads no stage`)
		)
		const kinds = staged.map((stage) => defined(inputs.get(stage), `the input of stage ${stage}`))
		if (kinds.every((kind) => kind !== "parameter")) {
			return false
		}
		if (kinds.some((kind) => kind !== "parameter")) {
			return defect(
				`refusal site ${site}'s key arm reads a relation parameter's stage beside a member's`
			)
		}
		for (const r of staged.flatMap(stagedInto)) {
			if (r.cut !== "separated") {
				return defect(
					`refusal site ${site} refuses a key of ${r.relation}, inserted from a relation parameter, which no unit the apply's cut reads holds: two documents of one apply may state it, so the least of them is not the one it refuses`
				)
			}
		}
		return true
	}
	/**
	 * The record of the refusal site whose refusal rows the CTE `c` holds: every row its arms give, no first one taken,
	 * each credited to the least document whose staged row states its witness, into the load's refusals.
	 */
	const recorded = (c: Cte, site: RefusalSite): ReadonlyArray<Cte> => {
		const body = c.query
		if (body.kind !== "select") {
			return defect(`refusal site ${c.name} is a query`)
		}
		const whole: OperandSelect = { ...body, orderBy: [], limit: { kind: "all" } }
		const names = selectNames(whole)
		const at = (name: string): number => {
			const k = names.indexOf(name)
			return k < 0 ? defect(`refusal site ${c.name} delivers ${name}`) : k
		}
		const [state, constraint, detail] = [at(site.state), at(site.constraint), at(site.detail)]
		/** Each arm of the site's rows as a query of its own: a set operation's arms apart, any other body whole. */
		const arms: ReadonlyArray<OperandSelect> =
			whole.body.kind === "setOp"
				? whole.body.arms.map((arm): OperandSelect =>
						arm.kind === "core"
							? { ...whole, with: { kind: "none" }, body: arm }
							: { ...arm, orderBy: [], limit: { kind: "all" } }
					)
				: [whole]
		return arms.flatMap((armRows, k) => {
			const prefixed = [...lineage.tablesRead(armRows)].flatMap((table) => {
				const r = relations.get(table)
				return r !== undefined && writtenBefore.has(r.relation) ? [r.relation] : []
			})
			if (prefixed.length > 0) {
				return defect(
					`refusal site ${c.name} reads ${prefixed.join(", ")}, which a statement of the apply before it writes: its verdict on a document depends on the documents before it, which no credit by one document's own rows reads (judge it after the writes)`
				)
			}
			const credited = creditedRows(lineage, armRows, detail, c.name)
			if (armRank(armRows) === refusalRank.unique) {
				return []
			}
			if (keyArm(armRows) && !keyRecorded(c.name, credited.credits)) {
				return []
			}
			const rows = credited.rows
			const own = selectNames(rows)
			const name = (position: number): string =>
				defined(own[position], `refusal site ${c.name}'s output ${position}`)
			return credited.credits.map((credit, a) => {
				const refused = `${c.name}_load_refused${k}_${a}`
				const read = `${c.name}_load_read${k}_${a}`
				const texts = (): ReadonlyArray<Expr> =>
					[state, constraint, detail].map((position) => col(refused, name(position)))
				const rowsRead: FromSource = {
					kind: "derived",
					query: structuredClone(rows),
					alias: refused,
					lateral: false
				}
				const from: FromItem =
					credit.kind === "stage"
						? join(
								stageRead(credit.stage, read),
								rowsRead,
								and(
									mapNonEmpty(credit.on, (pair) =>
										eq(col(refused, name(pair.output)), onStage(pair.value, read))
									)
								)
							)
						: { kind: "joins", first: rowsRead, steps: [{ kind: "cross", source: least(read) }] }
				const record: Insert = {
					kind: "insert",
					with: { kind: "none" },
					table: { schema: "pg_temp", name: loadRefusals.name },
					alias: { kind: "table" },
					onConflict: { kind: "none" },
					returning: [],
					columns: [loadRefusals.document, ...loadRefusals.columns.map((key) => key.name)],
					source: {
						kind: "query",
						query: select(
							grouped(
								core(
									[
										target(call("min", [col(read, stageDocument)])),
										target(lit.int(flightAt, types.integer)),
										...texts().map(target)
									],
									[from],
									[]
								),
								texts()
							)
						)
					}
				}
				records += 1
				return cte(`${c.name}_load_record${k}_${a}`, record)
			})
		})
	}
	/** Each table the statement inserts into, by nameKey, with how many of its CTEs insert into it. */
	const insertedTables = new Map<string, number>()
	for (const body of statedCtes(statement).values()) {
		if (body.kind === "insert") {
			const key = nameKey(body.table)
			insertedTables.set(key, (insertedTables.get(key) ?? 0) + 1)
		}
	}
	/** The name the load's insert returns an installed column of its row under: its key's, or another's it writes. */
	const returnedKey = (column: string): string => `__load_key_${column}`
	const returnedColumn = (column: string): string => `__load_col_${column}`
	/**
	 * The other inserts of the statement the CTE at `at` of `ctes` (a WITH's) reads (StatementInserts): each insert CTE
	 * of a relation the load inserts into stated before it there, through its RETURNING (`returnedKey`,
	 * `returnedColumn`); every other table the statement inserts into, its own and one stated after it or at another
	 * WITH among them, unread.
	 */
	const statementAt = (ctes: ReadonlyArray<Cte>, at: number): StatementInserts => {
		const before = new Map<
			string,
			{ readonly cte: string; readonly returns: ReadonlyMap<string, string> }
		>()
		const seen = new Map<string, number>()
		for (const c of ctes.slice(0, at)) {
			const body = c.query
			const r = body.kind === "insert" ? relations.get(printObjectName(body.table)) : undefined
			if (body.kind !== "insert" || r === undefined) {
				continue
			}
			const key = nameKey(body.table)
			seen.set(key, (seen.get(key) ?? 0) + 1)
			before.set(key, {
				cte: c.name,
				returns: new Map([
					...body.columns.map((column) => [column, returnedColumn(column)] as const),
					...r.key.map((k) => [k.column, returnedKey(k.column)] as const)
				])
			})
		}
		return new Map(
			[...insertedTables].map(([key, count]) => {
				const read = before.get(key)
				return [
					key,
					read !== undefined && seen.get(key) === count
						? { kind: "before" as const, ...read }
						: { kind: "unread" as const }
				] as const
			})
		)
	}
	/** The twin fill of each insert CTE, appended to the WITH that states it. */
	const fills = (c: Cte, others: StatementInserts): ReadonlyArray<Cte> => {
		const body = c.query
		const site = sites.get(c.name)
		if (site !== undefined) {
			return [c, ...recorded(c, site)]
		}
		if (body.kind !== "insert") {
			return [c]
		}
		const r = relations.get(printObjectName(body.table))
		if (r === undefined) {
			return [c]
		}
		const twin = defined(twins.get(r.relation), `the twin of ${r.relation}`)
		const keyLineage = lineageOf(lineage, body, r)
		inserts.push({ relation: r.relation, added: twin, lineage: keyLineage })
		const tableAlias = body.alias.kind === "table" ? body.table.name : body.alias.name
		const keyNames = mapNonEmpty(r.key, (k) => returnedKey(k.column))
		const inserted: Insert = {
			...admitted(body, r, twins, others, keyLineage, c.name),
			onConflict: {
				kind: "columns",
				columns: mapNonEmpty(r.key, (k) => k.column),
				action: { kind: "doNothing" }
			},
			returning: [
				...body.returning,
				...r.key.map((k, i) =>
					targetAs(col(tableAlias, k.column), defined(keyNames[i], "a key's name"))
				),
				...body.columns
					.filter((column) => !r.key.some((k) => k.column === column))
					.map((column) => targetAs(col(tableAlias, column), returnedColumn(column)))
			]
		}
		/** The keys the insert returned, joined to the stage its key traces to, each key's least document. */
		const keys = `${c.name}_load_keys`
		const read = `${c.name}_load_read`
		const keyOf = (column: string): string =>
			defined(keyNames[r.key.findIndex((k) => k.column === column)], `key column ${column}`)
		const fill: Insert = {
			kind: "insert",
			with: { kind: "none" },
			table: twin.table,
			alias: { kind: "table" },
			onConflict: { kind: "none" },
			returning: [],
			columns: [stageDocument, ...r.key.map((k) => k.column)],
			source: {
				kind: "query",
				query: select(
					grouped(
						core(
							[
								target(call("min", [col(read, stageDocument)])),
								...keyNames.map((n) => target(col(keys, n)))
							],
							[
								join(
									stageRead(keyLineage.stage.name, read),
									cteRefAs(c.name, keys),
									and(
										mapNonEmpty(keyLineage.key, (k) =>
											eq(onStage(k.value, read), col(keys, keyOf(k.column)))
										)
									)
								)
							],
							[]
						),
						keyNames.map((n) => col(keys, n))
					)
				)
			}
		}
		return [{ ...c, query: inserted }, cte(`${c.name}_added`, fill)]
	}
	const transformed = new Transform({
		...identityHooks,
		expr: (e) => {
			if (refuses(e)) {
				return lit.bool(false)
			}
			const gate = gateOf(e)
			if (gate === undefined) {
				return e
			}
			return judged.has(gate)
				? lit.bool(true)
				: defect(
						`a statement-wide gate over ${gate}, whose rows no refusal of the statement reads: a load would write every document's rows past it, none of them refused for it`
					)
		},
		fromSource: (source) =>
			source.kind === "arrays" && source.source.kind === "input"
				? normalRead(
						source.source,
						defined(stages.get(source.source.stage), `stage ${source.source.stage}`),
						source.alias
					)
				: source,
		with: (w) => {
			const ctes = w.ctes.flatMap((c, at) => fills(c, statementAt(w.ctes, at)))
			return isNonEmpty(ctes) ? { ...w, ctes } : w
		}
	}).dml(statement)
	return { statement: transformed, inserts, refusals: records > 0 ? "recorded" : "none" }
}

/**
 * The load's stage of the input `staged` (LoadStage): its COPY admitting every row, its checks the guards', each column
 * a field of its input (StageField `field`: a relation parameter's or a member slot's own, the slot of a relation or of
 * an entry), or, of a stratum's filled rows, a column a law of their relation draws where `fieldsOf` that relation
 * states no field of its name (`lawColumn`, a counted family's index among them).
 */
export const loadStageOf = (
	staged: StagedInput,
	fieldsOf: (relation: string) => ReadonlySet<string>
): LoadStage => {
	const of = staged.of
	const fields = of.kind === "filled" ? fieldsOf(of.relation) : undefined
	return {
		input: staged.input,
		table: { schema: "pg_temp", name: staged.copy.stage },
		columns: mapNonEmpty(staged.copy.columns, (kind, i) => ({
			name: stageColumn(i),
			type: stageTypeRef(kind.type)
		})),
		of,
		fields: mapNonEmpty(staged.fields, ({ field, read }) => ({
			of:
				fields === undefined || fields.has(field)
					? { kind: "field" as const, field }
					: { kind: "lawColumn" as const, column: field },
			read
		})),
		checks: staged.copy.checks,
		copy: { ...staged.copy, checks: [] }
	}
}

/**
 * A stratum of a load as its flight sends it, whose rows a load never reads (its refusals are recorded and read by its
 * checks, LoadStatement `refusals`): the CTEs its writes run in, every data-modifying one, a carrier's fill among them
 * (`carriersInserted`), and each CTE one of them reads, and nothing else, so no outcome or read-back rider stands in it,
 * run as its last write (`write`, the write no CTE reads, its RETURNING none) with every CTE before it (`with`), so the
 * stratum is a statement that writes at its top level, which a PL/pgSQL block runs as itself (load/body.ts), where a
 * SELECT would have no destination for its rows; a statement whose writes are its own top level is its one CTE, `load_w`.
 */
export interface StratumWrites {
	readonly with: With
	readonly write: StratumWrite
	readonly names: NameMap
}

/** A data-modifying statement of a stratum (StratumWrites `write`). */
export type StratumWrite = Exclude<CteBody, OperandSelect>

/** The statement a load runs for `stratum`: its last write, every other CTE of it its WITH. */
export const stratumStatement = (stratum: StratumWrites): StratumWrite => ({ ...stratum.write, with: stratum.with })

/**
 * The stratum of the load-form statement `ast` (StratumWrites): its writes as CTEs, a top-level write the last of them,
 * and the CTEs they read, through the CTEs those read. Every other part of it, an outcome's select and its arms and
 * the CTEs only they read, is dropped, none of them calling a VOLATILE function, the refusal function among them, whose
 * effect a load never drops (an internal compiler error names one that would): every carrier's fill is a write of its
 * table already (`carriersInserted`).
 */
const stratumOf = (ast: Dml, names: NameMap): StratumWrites => {
	const volatileIn = (visit: (t: Transform) => void): ReadonlyArray<Expr> => {
		const found: Array<Expr> = []
		visit(
			new Transform({
				...identityHooks,
				expr: (e) => {
					if (isVolatileCall(e) || refuses(e)) {
						found.push(e)
					}
					return e
				}
			})
		)
		return found
	}
	const written: ReadonlyArray<Cte> =
		ast.kind === "select"
			? []
			: [{ name: "load_w", materialized: "planner", query: { ...ast, with: { kind: "none" } } }]
	const ctes = [...ctesOfWith(ast.with), ...written]
	const bodies = new Map(ctes.map((c) => [c.name, c.query] as const))
	const kept = new Set<string>()
	const keep = (name: string): void => {
		const body = bodies.get(name)
		if (kept.has(name) || body === undefined) {
			return
		}
		kept.add(name)
		const visit = new Transform({
			...identityHooks,
			fromSource: (source) => {
				if (source.kind === "cte") {
					keep(source.name)
				}
				return source
			}
		})
		if (body.kind === "select") {
			visit.select(body)
		} else {
			visit.cteBody(body)
		}
	}
	for (const c of ctes) {
		if (c.query.kind !== "select") {
			keep(c.name)
		}
	}
	const [lost] = [
		...(ast.kind === "select" ? volatileIn((t) => t.dml({ ...ast, with: { kind: "none" } })) : []),
		...ctes.flatMap((c) =>
			!kept.has(c.name) && c.query.kind === "select"
				? volatileIn((t) => {
						if (c.query.kind === "select") {
							t.select(c.query)
						}
					})
				: []
		)
	]
	if (lost !== undefined) {
		return defect(
			`a load's stratum drops a select no write reads that calls a VOLATILE function, whose effect it would lose: ${exprText(lost)}`
		)
	}
	const writes = ctes.filter((c) => kept.has(c.name))
	const last = writes.at(-1)
	if (last === undefined) {
		return defect(`a load's stratum writes nothing: ${printStatement(ast)}`)
	}
	/** The last CTE kept is a write: a select is kept only where a later write reads it. */
	const write = last.query.kind === "select" ? defect("a load's stratum's last CTE is a write") : last.query
	const [first, ...rest] = writes.slice(0, -1)
	return {
		with:
			first === undefined
				? { kind: "none" }
				: { kind: "ctes", recursive: ast.with.kind === "ctes" && ast.with.recursive, ctes: [first, ...rest] },
		write: { ...write, returning: [] },
		names
	}
}

/**
 * How each insert whose key reads the stage `stage` reads it (load/ingest.ts KeyRead), the inserts of the load
 * (`inserts`, each with its RowLineage) over the relations it inserts into (`relations`, by their tables): each column of
 * the insert's key and image, the stage column its value is, through casts, or, a value no stage column is, the width
 * its declared type fixes (LoadRelation `widths`): a SHA-256 digest's 32 bytes, a fixed-width builtin's typlen. A column
 * of neither is an internal compiler error naming it, since no map's bound could count it.
 */
export const keyReadsOf = (
	stage: LoadStage,
	inserts: ReadonlyArray<LoadInsert>,
	relations: ReadonlyMap<string, LoadRelation>
): ReadonlyArray<KeyRead> => {
	const columns = new Map(stage.columns.map((c, i) => [c.name, i] as const))
	const byName = new Map([...relations.values()].map((r) => [r.relation, r] as const))
	const peeled = (e: Expr): Expr => (e.kind === "cast" || e.kind === "collate" ? peeled(e.expr) : e)
	return inserts.flatMap((insert) => {
		if (insert.lineage.stage.name !== stage.table.name) {
			return []
		}
		const relation = defined(byName.get(insert.relation), `the relation ${insert.relation} a load inserts into`)
		/** How a map reads the traced column `name`, its value `expr`: its stage column, or its declared width. */
		const readOf = (name: string, expr: Expr): ColumnRead => {
			const value = peeled(expr)
			const column = value.kind === "column" && value.table === lineageAlias ? columns.get(value.column) : undefined
			if (column !== undefined) {
				return { kind: "column", column }
			}
			const bytes = relation.widths.get(name)
			return bytes !== undefined
				? { kind: "fixed", bytes }
				: defect(
						`the column ${name} of ${insert.relation}, which a load inserts from stage ${stage.table.name}, is neither a stage column nor of a type of one width, so no map's bound counts it`
					)
		}
		return [
			{
				key: mapNonEmpty(insert.lineage.key, (k) => readOf(k.column, k.value)),
				image: extendNonEmpty(
					mapNonEmpty(insert.lineage.key, (k) => readOf(k.column, k.value)),
					insert.lineage.columns.map((c) => readOf(c.column, c.value))
				)
			}
		]
	})
}

/**
 * The bytes every value of `t` takes, by its base carrier, where all take one count: a fixed-width builtin's typlen
 * (schema/representability.ts typlens), a closed id's code a smallint's, an exact integer within bigint a bigint's, and
 * a SHA-256 digest its sha256Octets, the one length its domain admits; none for a type whose values vary in length.
 */
const fixedValueBytes = (t: ScalarType): number | undefined => {
	const b = baseOf(t)
	switch (b.carrier) {
		case "int2":
		case "code":
			return typlens.int2
		case "int4":
			return typlens.int4
		case "int8":
			return typlens.int8
		case "float4":
			return typlens.float4
		case "float8":
			return typlens.float8
		case "money":
			return typlens.money
		case "bool":
			return typlens.bool
		case "uuid":
			return typlens.uuid
		case "date":
			return typlens.date
		case "sha256":
			return sha256Octets
		case "exactInteger":
			return int8Exact(b.digits) ? typlens.int8 : undefined
		case "vector":
		case "numeric":
		case "exactMoney":
		case "inet":
		case "cidr":
		case "text":
		case "bytes":
		case "bits":
		case "range4":
		case "range8":
		case "rangeDate":
		case "tsvector":
		case "variant":
			return undefined
	}
}

/** A load's flight: its per-call statements in the load's form, each with the inserts it holds, and its stages. */
export interface LoadFlight {
	readonly statements: ReadonlyArray<{
		readonly stratum: StratumWrites
		readonly inserts: ReadonlyArray<LoadInsert>
		readonly refusals: LoadStatement["refusals"]
	}>
	readonly stages: ReadonlyArray<LoadStage>
}

/**
 * The load's flight of a per-call flight `flight` and its stages `staged` (write/program/stages.ts stagedFlight): each
 * statement of its own in the load's form (`loadStatement`), each carrier's fill the insert of its rows into its table
 * of `carrierTables` (`carriersInserted`), as the stratum it sends (`stratumOf`), a read-back dropped (a load answers no
 * read), and each input's load stage.
 */
export const loadFlight = (
	flight: ReadonlyArray<PlacedStatement>,
	staged: ReadonlyArray<StagedInput>,
	relations: ReadonlyMap<string, LoadRelation>,
	carrierTables: ReadonlyMap<CarrierName, CarrierTable>
): LoadFlight => {
	const copies = new Map(staged.map((s) => [s.copy.stage, s.copy] as const))
	const inputs = new Map(staged.map((s) => [s.copy.stage, s.of.kind] as const))
	/** Each program carrier's column the statements so far fill, traced in the statement that fills it. */
	const carriers = new Map<string, Trace>()
	/** The relations the statements so far insert into, by name, which a later statement's refusal site may not read. */
	const writtenBefore = new Set<string>()
	/** The position the next statement takes in the load's flight (LoadFlight `statements`), a read-back taking none. */
	let position = 0
	const statements = flight.flatMap((p) => {
		if (p.kind === "readBack") {
			return []
		}
		const at = position
		position += 1
		const inserts: Array<LoadInsert> = []
		let refusals: LoadStatement["refusals"] = "none"
		const loaded = (ast: Dml): Dml => {
			const load = loadStatement(ast, copies, relations, carriers, writtenBefore, inputs, at)
			if (load.refusals === "recorded") {
				refusals = "recorded"
			}
			for (const insert of load.inserts) {
				inserts.push(insert)
			}
			for (const insert of load.inserts) {
				writtenBefore.add(insert.relation)
			}
			carrierFills(ast, new Lineage(statedCtes(ast), carriers), carriers)
			return load.statement
		}
		const placed = rewritten(p, {
			dml: loaded,
			select: (ast) => {
				const statement = loaded(ast)
				return statement.kind === "select" ? statement : defect("a select stays a select")
			}
		})
		return [
			{
				stratum: stratumOf(carriersInserted(placed.ast, carrierTables), placed.names),
				inserts,
				refusals
			}
		]
	})
	const byName = new Map([...relations.values()].map((r) => [r.relation, r.fields] as const))
	return {
		statements,
		stages: staged.map((input) =>
			loadStageOf(input, (relation) =>
				defined(byName.get(relation), `the relation ${relation} a load's input stages`)
			)
		)
	}
}

/**
 * The relation `relation` as the load inserts into it (LoadRelation), under `names`: its table, and its primary key's
 * columns, each at its pg_catalog base (ir/physical.ts sessionTypeRef), a text's at the stored C collation, and whether
 * it is an instant the database's clock stamps.
 */
export const loadRelationOf = (
	laws: RelationLaws,
	b: InstallBuilder,
	admits: LoadRelation["admits"],
	cut: LoadRelation["cut"]
): LoadRelation => {
	const names = b.names
	/** The context a unique object's guards lower in: the law model's DAG, which holds them, and the installation's
	 * names, as an entry's probe lowers them (write/entry/render.ts renderProbes). A guard reads its row alone. */
	const guardCx = new LowerContext(
		b.model.theory.dag,
		unnarrowed,
		{ names, params: [], subject: { kind: "query" } },
		dispatchNode,
		evaluatedAsItStands,
		carriesNothing
	)
	const relation = laws.relation
	const table = names.relation(relation.name)
	return {
		relation: relation.name,
		table: { schema: table.schema, name: table.name },
		admits,
		cut,
		uniques: laws.beyond.flatMap((u): ReadonlyArray<LoadUnique> =>
			relation.primary.fields.every((k) => u.equal.some((f) => f.column === k.column))
				? []
				: u.kind === "range"
					? defect(
							`unique ${String(u.law)} of ${relation.name}, a load writes, is a range's (WITHOUT OVERLAPS): a load admits each document's row only at a unique compared by equality`
						)
					: [
							{
								columns: mapNonEmpty(u.equal, (f) => f.column),
								guard: (column) => withinRow(guardCx, u, (f) => column(f.column))
							}
						]
		),
		fields: new Set(relation.fields.map((f) => f.name)),
		widths: new Map(
			relation.fields.flatMap((field) => {
				const bytes = fixedValueBytes(field.type)
				return bytes === undefined ? [] : [[field.column, bytes] as const]
			})
		),
		keyed: mapNonEmpty(relation.primary.fields, (field) =>
			canonicalKey(field.column, field.type, names.codes)
		),
		key: mapNonEmpty(relation.primary.fields, (field): LoadKeyColumn => {
			const held = sessionTypeRef(names, field.type)
			if (held.kind !== "builtin" || held.array) {
				return defect(`key column ${field.name} of ${relation.name} is held as a pg_catalog type`)
			}
			return {
				column: field.column,
				kind: {
					type: { kind: "catalog", type: { ...held, array: false } },
					collation: held.name === "text" ? cUtf8Collation : "default"
				},
				instant: field.writing.kind === "instant"
			}
		})
	}
}
