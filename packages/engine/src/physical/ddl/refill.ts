/**
 * A stored table's refill (`refillOf`): the one MERGE that makes a stored table its definition's rows, everywhere, a
 * data step's re-check (physical/ddl/recheck.ts), or at the keys a load's apply touched (load/derive.ts), each stored
 * relation's rows computed once.
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	appendNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { lastNumbered, shifted } from "#compiler/physical/ddl/rules.ts"
import {
	ctesBefore,
	type CreateStoredTable,
	type Cte,
	type Delete,
	type Expr,
	type FromSource,
	type Merge,
	type MergeWhen,
	type ObjectName,
	type Select,
	type With,
	type OperandSelect,
	type SetOperand,
	type StoredColumnKey,
	type Target
} from "#compiler/sql/ast.ts"
import {
	and,
	cast,
	col,
	core,
	cteRefAs,
	distinctCore,
	derived,
	eq,
	imageDiffers,
	not,
	notExists,
	operandSelect,
	operandUnionAll,
	provedSelect,
	simpleSelect,
	target
} from "#compiler/sql/build.ts"
import { assignments, ungenerated } from "#compiler/sql/generation.ts"
import { namedQuery } from "#compiler/sql/naming.ts"
import { writtenSublink } from "#compiler/sql/written.ts"

/**
 * A stored table's refill (DataStepRecheck `refills`): its MERGE from its definition (`refillOf`), the manifest object
 * of its table (`object`, its identity's text), and the stored columns of the holders its definition reads (`reads`),
 * which a draft's own steps re-check it by (deploy/diff/diff.ts recheck).
 */
export interface Refill {
	readonly statement: Merge
	readonly object: string
	readonly reads: ReadonlySet<StoredColumnKey>
}

/**
 * A query of rows of a stored table's columns, as a lowered query delivers them: `query`, and `heading`, the stored
 * column each of its outputs holds, position for position, each of the table's columns once where it is a row of the
 * table, its key's alone where it is a unit's.
 */
export interface HeadedRows {
	readonly query: OperandSelect
	readonly heading: NonEmptyReadonlyArray<string>
}

/**
 * The units a load's apply touched (load/derive.ts): `rows`, each touched value of the stored table's unit key, its
 * columns `columns` (ir/unit.ts StoredUnit `fields`), with the least document of the apply whose rows touched it, the
 * query's last output, after the key's columns, one row per unit.
 */
export interface TouchedUnits {
	readonly rows: OperandSelect
	readonly columns: NonEmptyReadonlyArray<string>
}

/**
 * The stored rows a restricted refill removes (Restriction `keys`):
 * - `none`: none, a load's write withdrawing no fact of the table (a delta form over closed holders);
 * - `facts`: the facts `rows` names, each a whole row of the table, which its definition no longer derives (a checked
 *   delta form's lost facts, analysis/theory/upkeep.ts CheckedLoss);
 * - `stale`: every stored row at a unit `region` delivers (its unit key's columns, the table's `units` columns, in
 *   order) whose key no derived row holds: a unit form re-derives its units whole (analysis/theory/unit.ts UnitForm).
 */
export type Dropped =
	| { readonly kind: "none" }
	| { readonly kind: "facts"; readonly rows: HeadedRows }
	| { readonly kind: "stale"; readonly region: HeadedRows }

/**
 * Where a refill makes the table its definition's rows:
 * - `whole`: everywhere, its definition read whole, every other stored row removed (a data step's re-check);
 * - `keys`: at the keys a load's apply touched (load/derive.ts), `derived` the rows the table holds there once it is
 *   done, a row inserted or updated by its key, `dropped` those it removes (Dropped), each row credited to the least
 *   document of its unit among `units`; `reads`, the CTEs its queries read by name, each a side of a holder's rows the
 *   apply wrote (load/derive.ts sideCtes), stated first in the MERGE's WITH; `admits`, the conditions a row of the
 *   table must hold, its CHECKs as predicates over its columns by name, so no native fires in an apply: a derived row
 *   that fails one is no row the MERGE writes, its key's stored row left as it was, but a refused row (Refilled
 *   `refused`). The MERGE returns each key it changed (`refillReturning`).
 */
export type Restriction =
	| { readonly kind: "whole" }
	| {
			readonly kind: "keys"
			readonly derived: HeadedRows
			readonly dropped: Dropped
			readonly units: TouchedUnits
			readonly reads: ReadonlyArray<Cte>
			readonly admits: (column: (name: string) => Expr) => ReadonlyArray<Expr>
			readonly staged: ObjectName
	  }

/**
 * A refill (`refillOf`): its MERGE; at the keys a load touched, the staging of its derived rows (`staging`: the WITH of
 * the side CTEs, the derived rows and the touched units, and the query of each derived row's document and columns, which
 * the removal's statement writes into Restriction `keys` `staged`, the one place the rows are computed, the MERGE and
 * the refused rows reading the staged table), `none` for a whole refill; the DELETE of the rows it drops before it (Restriction `keys` `dropped`), `none`
 * where it drops none or refills whole, run first, so a row a dropped one's unique key held is free when the MERGE
 * writes it (a Latest head moved to a new primary key, qti-pie's LiveEntry), as an upkeep removes before it inserts
 * (physical/ddl/rules.ts upkeepBlock); and the derived rows it refused (Restriction `keys` `admits`): `none` where it
 * refuses none (a whole refill, or a table of no CHECK), else `rows`, a query over the MERGE's own CTEs, which a
 * statement holding the MERGE's WITH reads, of each refused row's least document then its columns in S's order.
 */
export interface Refilled {
	readonly merge: Merge
	readonly staging:
		| { readonly kind: "none" }
		| { readonly kind: "keys"; readonly with: With; readonly rows: Select }
	readonly dropped:
		| { readonly kind: "none" }
		| { readonly kind: "rows"; readonly statement: Delete }
	readonly refused:
		| { readonly kind: "none" }
		| { readonly kind: "rows"; readonly query: OperandSelect }
}

/**
 * What a restricted refill returns of each row it changed: the least document whose rows touched its unit
 * (`document`), then the row's columns before the MERGE (`old.*`, PostgreSQL 19's MERGE RETURNING), then after it
 * (`new.*`), each in S's column order: an insert has no old row and a delete no new one, which a column of S's key, never
 * NULL in a row, being NULL tells (load/derive.ts splits them). A row its MERGE leaves as it was returns nothing.
 * `side`, the column of a refill delta (load/types.ts RefillDelta) telling each of its rows' state (`refillSides`).
 */
export const refillReturning = { document: "load_document", side: "load_side" } as const

/**
 * The states of a refill delta's row (`refillReturning` `side`): `added`, a row the table holds once refilled (an
 * insert's or an update's new row); `removed`, a row it held before (a delete's or an update's old row); `refused`, a
 * derived row the table's CHECKs refuse, which the MERGE never wrote, its key's stored row as it was.
 */
export const refillSides = { added: "added", removed: "removed", refused: "refused" } as const

/**
 * The MERGE that makes the stored table `create` makes its definition's rows (`Restriction`), keyed by `key`, its
 * primary key's columns. Whole:
 *
 *   MERGE INTO <S> AS r<n+2> USING (<its definition>) AS r<n+1> (c1, …) ON <the key's columns equal>
 *     WHEN NOT MATCHED THEN INSERT (<columns>) VALUES (…)
 *     WHEN NOT MATCHED BY SOURCE THEN DELETE
 *     WHEN MATCHED AND record_image_ne(ROW(<S's other columns>), ROW(<the definition's>)) THEN UPDATE SET …
 *
 * At the keys a load touched (`keyedSource`): first the DELETE of the rows it drops (Refilled `dropped`), then the
 * MERGE of the derived rows, each inserted where S holds no row at its key and updated where it holds a different one,
 * so no clause of NOT MATCHED BY SOURCE reads the target whole and a row a dropped one's unique key held is free when
 * the MERGE writes it, as an upkeep removes before it inserts:
 *
 *   WITH <derived>, <units> MERGE INTO <S> AS t USING (<held>) AS s (c1, …, cn, document)
 *     ON <the key's columns equal>
 *     WHEN MATCHED AND record_image_ne(…) THEN UPDATE SET …
 *     WHEN NOT MATCHED THEN INSERT (<columns>) VALUES (…)
 *     RETURNING s.document, old.*, new.*
 *
 * The comparison past the key is the binary one, `*<>`'s, which the immutability guard decides a change by: a row is
 * written exactly where its stored bytes differ. A table its key ranges whole has no clause of MATCHED that updates.
 * Each of the source's columns is read as its stored column's declared type (sql/ast.ts StoredTableColumn), a cast
 * PostgreSQL makes nothing of where the source's output is of that type already, so the two rows compare as one type
 * and the row a MATCHED or NOT MATCHED writes is the column's, a domain's CHECK among it.
 */
export const refillOf = (
	create: CreateStoredTable,
	key: ReadonlyArray<string>,
	restriction: Restriction
): Refilled => {
	const columns = mapNonEmpty(create.columns, (c) => c.name)
	/** The generated name the source gives the column `column` of S's, c<i+1> at its place i. */
	const generated = (column: string): string => `c${columns.indexOf(column) + 1}`
	const typeOf = new Map(create.columns.map((c) => [c.name, c.type] as const))
	const keyed = columns.filter((c) => key.includes(c))
	const rest = columns.filter((c) => !key.includes(c))
	if (!isNonEmpty(keyed)) {
		defect(`the key of the stored table ${create.name.name} among its columns`)
	}
	const source =
		restriction.kind === "whole"
			? wholeSource(create, columns, generated)
			: keyedSource(create, columns, keyed, generated, restriction)
	const from = (column: string) =>
		cast(
			col(source.alias, generated(column)),
			defined(typeOf.get(column), "a stored column's type")
		)
	const merged = source.target
	const updating: ReadonlyArray<MergeWhen> = isNonEmpty(rest)
		? [
				{
					match: "MATCHED",
					condition: [imageDiffers(mapNonEmpty(rest, (c) => [col(merged, c), from(c)] as const))],
					action: {
						kind: "update",
						set: assignments(
							ungenerated,
							merged,
							mapNonEmpty(rest, (c) => ({ column: c, value: from(c) }))
						)
					}
				}
			]
		: []
	const inserting: MergeWhen = {
		match: "NOT MATCHED",
		condition: [],
		action: {
			kind: "insert",
			row: mapNonEmpty(columns, (c) => ({ column: c, value: from(c) }))
		}
	}
	const whens: NonEmptyReadonlyArray<MergeWhen> =
		restriction.kind === "whole"
			? [
					inserting,
					{ match: "NOT MATCHED BY SOURCE", condition: [], action: { kind: "delete" } },
					...updating
				]
			: appendNonEmpty(updating, inserting)
	const merge: Merge = {
		kind: "merge",
		with: source.with,
		table: create.name,
		alias: merged,
		using: source.using,
		on: and(mapNonEmpty(keyed, (c) => eq(col(merged, c), from(c)))),
		whens,
		returning:
			restriction.kind === "whole"
				? []
				: [
						target_(col(source.alias, generatedDocument(columns))),
						...columns.map((c) => target_({ kind: "returning", side: "old", column: c })),
						...columns.map((c) => target_({ kind: "returning", side: "new", column: c }))
					],
		region: {
			kind: "rows",
			of:
				restriction.kind === "whole"
					? `the stored rows of ${create.name.name} it re-derives`
					: `the stored rows of ${create.name.name} at the keys a load touched`
		}
	}
	return { merge, staging: source.staging, dropped: source.dropped, refused: source.refused }
}

/** A target of `expr`, its name derived. */
const target_ = (expr: Expr): Target => target(expr)

/** The source's column of a row's least document (Restriction `keys`): past S's columns, c<n+1>. */
const generatedDocument = (columns: ReadonlyArray<string>): string => `c${columns.length + 1}`

/** A MERGE's source (`refillOf`): its WITH, its USING, the alias it reads the source under, and the target's alias. */
interface Source {
	readonly with: Merge["with"]
	readonly using: FromSource
	readonly alias: string
	readonly target: string
	readonly staging: Refilled["staging"]
	readonly dropped: Refilled["dropped"]
	readonly refused: Refilled["refused"]
}

/** The whole refill's source: the definition itself, its columns c1, … in S's order, read under r<n+1>. */
const wholeSource = (
	create: CreateStoredTable,
	columns: NonEmptyReadonlyArray<string>,
	generated: (column: string) => string
): Source => {
	const definition = namedQuery(create.query, columns.map(generated))
	const alias = `r${lastNumbered(definition) + 1}`
	return {
		with: { kind: "none" },
		using: derived(definition, alias, false),
		alias,
		target: `r${lastNumbered(definition) + 2}`,
		staging: { kind: "none" },
		dropped: { kind: "none" },
		refused: { kind: "none" }
	}
}

/**
 * The restricted refill's source (`refillOf`): every query it reads shifted past the ones before it (rules.ts
 * `shifted`), so no name is defined twice in the MERGE; the derived rows `d` and the touched units `u` each a CTE,
 * the derived rows computed once though the stale arm reads them again; then
 *
 *   (SELECT d.<S's columns>, u.document, true FROM d, u WHERE d.<unit> = u.<unit>)
 *   UNION ALL (SELECT DISTINCT f.<S's columns>, u.document, false FROM (<facts>) f, u WHERE f.<unit> = u.<unit>
 *     AND NOT EXISTS (SELECT FROM d WHERE d.<key> = f.<key>))
 *   UNION ALL (SELECT DISTINCT e.<S's columns>, u.document, false FROM (<region>) g, <S> e, u
 *     WHERE e.<unit> = g.<unit> AND e.<unit> = u.<unit> AND NOT EXISTS (SELECT FROM d WHERE d.<key> = e.<key>))
 *
 * its dropped arm the facts' or the region's, as Dropped states, none for `none`. The stale arm reads S at each unit
 * the region delivers by S's unit key, which leads S's primary key, and the derived rows at each stale candidate's key,
 * so its reads are the touched units' and no other.
 */
const keyedSource = (
	create: CreateStoredTable,
	columns: NonEmptyReadonlyArray<string>,
	keyed: NonEmptyReadonlyArray<string>,
	generated: (column: string) => string,
	r: Extract<Restriction, { readonly kind: "keys" }>
): Source => {
	/** `rows` shifted past every name defined before it, and the next free number past its own. */
	let next = 0
	const placed = (rows: HeadedRows): HeadedRows => {
		const query = shifted(rows.query, next)
		next = Math.max(next, lastNumbered(query))
		return { query, heading: rows.heading }
	}
	const d = placed(r.derived)
	const dropped: Dropped =
		r.dropped.kind === "none"
			? r.dropped
			: r.dropped.kind === "facts"
				? { kind: "facts", rows: placed(r.dropped.rows) }
				: { kind: "stale", region: placed(r.dropped.region) }
	const unitsQuery = shifted(r.units.rows, next)
	next = Math.max(next, lastNumbered(unitsQuery))
	const fresh = (): string => {
		next += 1
		return `r${next}`
	}
	/** The output column of `rows` holding the stored column `column`, c<i+1>. */
	const at = (rows: HeadedRows, column: string): string => {
		const i = rows.heading.indexOf(column)
		if (i < 0) {
			defect(`the column ${column} of ${create.name.name} among a refill's rows`)
		}
		return `c${i + 1}`
	}
	const positional = (n: number): ReadonlyArray<string> =>
		Array.from({ length: n }, (_, i) => `c${i + 1}`)
	const dName = fresh()
	const uName = fresh()
	const derivedCte: Cte = {
		name: dName,
		materialized: dropped.kind === "none" ? "planner" : "MATERIALIZED",
		query: namedQuery(d.query, positional(d.heading.length))
	}
	const unitsCte: Cte = {
		name: uName,
		materialized: "MATERIALIZED",
		query: namedQuery(unitsQuery, positional(r.units.columns.length + 1))
	}
	const unitDocument = `c${r.units.columns.length + 1}`
	/** The touched unit `u` at the row `alias` reads, whose column of each unit field `columnOf` names. */
	const atUnit = (u: string, columnOf: (column: string) => Expr): ReadonlyArray<Expr> =>
		r.units.columns.map((c, j) => eq(columnOf(c), col(u, `c${j + 1}`)))
	/** An arm: the rows `from` reads, `columnOf` each of S's columns, credited to its unit's least document, held or not. */
	const arm = (
		from: ReadonlyArray<FromSource>,
		where: ReadonlyArray<Expr>,
		columnOf: (column: string) => Expr,
		held: boolean
	): SetOperand => {
		const u = fresh()
		const targets: NonEmptyReadonlyArray<Target> = [
			...mapNonEmpty(columns, (c) => target(columnOf(c))),
			target(col(u, unitDocument))
		]
		const reads = [...from, cteRefAs(uName, u)]
		const conditions = [...where, ...atUnit(u, columnOf)]
		return held ? core(targets, reads, conditions) : distinctCore(targets, reads, conditions)
	}
	/**
	 * That no derived row holds the key of the row whose column of each of S's key columns `columnOf` names: a dropped
	 * row the derived rows hold a row at is that row's update, never a delete beside it, so each target row meets one
	 * source row (21000), a lost fact at a key a gained one takes among them.
	 */
	const unheld = (columnOf: (column: string) => Expr): Expr => {
		const probe = fresh()
		return notExists(writtenSublink, () =>
			simpleSelect(
				[],
				[cteRefAs(dName, probe)],
				[and(mapNonEmpty(keyed, (c) => eq(col(probe, at(d, c)), columnOf(c))))]
			)
		)
	}
	/** The derived rows credited to their units' least documents, which the removal's statement stages
	 * (Restriction `keys` `staged`): each one's document, then its columns, by S's names. */
	const stagedRows = ((): Select => {
		const dAlias = fresh()
		const u = fresh()
		return provedSelect(
			"keyed",
			[
				{ expr: col(u, unitDocument), name: { kind: "as", alias: refillReturning.document } },
				...columns.map((c) => ({
					expr: col(dAlias, at(d, c)),
					name: { kind: "as" as const, alias: c }
				}))
			],
			[cteRefAs(dName, dAlias), cteRefAs(uName, u)],
			atUnit(u, (c) => col(dAlias, at(d, c)))
		)
	})()
	/** The staged rows (Restriction `keys` `staged`) at alias `t`: the MERGE's and the refused rows' one read of them. */
	const staged = (t: string): FromSource => ({ kind: "table", table: r.staged, alias: t })
	const heldArm = ((): SetOperand => {
		const t = fresh()
		return core(
			[...mapNonEmpty(columns, (c) => target(col(t, c))), target(col(t, refillReturning.document))],
			[staged(t)],
			r.admits((c) => col(t, c))
		)
	})()
	/** The staged rows a CHECK refuses: each one's document, then its columns in S's order. */
	const refused = ((): Refilled["refused"] => {
		const t = fresh()
		const conditions = r.admits((c) => col(t, c))
		if (!isNonEmpty(conditions)) {
			return { kind: "none" }
		}
		return {
			kind: "rows",
			query: simpleSelect(
				[target(col(t, refillReturning.document)), ...columns.map((c) => target(col(t, c)))],
				[staged(t)],
				[not(and(conditions))]
			)
		}
	})()
	const droppedArms = ((): ReadonlyArray<SetOperand> => {
		switch (dropped.kind) {
			case "none":
				return []
			case "facts": {
				const f = fresh()
				const rows = dropped.rows
				return [
					arm(
						[derived(namedQuery(rows.query, positional(rows.heading.length)), f, false)],
						[unheld((c) => col(f, at(rows, c)))],
						(c) => col(f, at(rows, c)),
						false
					)
				]
			}
			case "stale": {
				const g = fresh()
				const e = fresh()
				const region = dropped.region
				return [
					arm(
						[
							derived(namedQuery(region.query, positional(region.heading.length)), g, false),
							{ kind: "table", table: create.name, alias: e }
						],
						[
							...r.units.columns.map((c) => eq(col(e, c), col(g, at(region, c)))),
							unheld((c) => col(e, c))
						],
						(c) => col(e, c),
						false
					)
				]
			}
		}
	})()
	const alias = fresh()
	const using = derived(
		namedQuery(operandSelect(operandUnionAll([heldArm])), [
			...columns.map(generated),
			generatedDocument(columns)
		]),
		alias,
		false
	)
	/**
	 * The DELETE of the dropped rows, each once by S's key:
	 *
	 *   DELETE FROM <S> AS t USING (<dropped>) AS s (c1, …, cn, document) WHERE t.<key> = s.<key>
	 *     RETURNING s.document, t.*
	 */
	const droppedStatement = ((): Refilled["dropped"] => {
		const [first, ...rest] = droppedArms
		if (first === undefined) {
			return { kind: "none" }
		}
		const s = fresh()
		const t = fresh()
		const typeOf = new Map(create.columns.map((c) => [c.name, c.type] as const))
		return {
			kind: "rows",
			statement: {
				kind: "delete",
				with: { kind: "none" },
				table: create.name,
				alias: t,
				using: [
					derived(
						namedQuery(operandSelect(operandUnionAll([first, ...rest])), [
							...columns.map(generated),
							generatedDocument(columns)
						]),
						s,
						false
					)
				],
				where: keyed.map((c) =>
					eq(
						col(t, c),
						cast(col(s, generated(c)), defined(typeOf.get(c), "a stored column's type"))
					)
				),
				returning: [
					target(col(s, generatedDocument(columns))),
					...columns.map((c) => target(col(t, c)))
				]
			}
		}
	})()
	return {
		with: { kind: "none" },
		using,
		alias,
		target: fresh(),
		staging: {
			kind: "keys",
			with: ctesBefore(r.reads, {
				kind: "ctes",
				recursive: false,
				ctes: [derivedCte, unitsCte]
			}),
			rows: stagedRows
		},
		dropped: droppedStatement,
		refused
	}
}
