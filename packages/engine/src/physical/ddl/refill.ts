/**
 * A stored table's refill: the MERGE that makes a stored table its definition's rows everywhere, a data step's
 * re-check (`refillOf`, physical/ddl/recheck.ts), or the upsert that makes it them at the keys a load's apply touched
 * (`keyedRefillOf`, load/derive.ts), each stored relation's rows computed once.
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { TypeRef } from "#compiler/core/literal.ts"
import { lastNumbered, shifted } from "#compiler/physical/ddl/rules.ts"
import { tidDeleted } from "#compiler/physical/ddl/tid-delete.ts"
import {
	ctesBefore,
	type CreateStoredTable,
	type Cte,
	type Expr,
	type FromSource,
	type Insert,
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
	arrayInside,
	cast,
	col,
	composite,
	cteRefAs,
	derived,
	distinctCore,
	eq,
	imageDiffers,
	not,
	notExists,
	operandSelect,
	operandUnionAll,
	provedCore,
	provedSelect,
	select,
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
 * The stored rows a restricted refill removes (Restriction):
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
 *   apply wrote (load/derive.ts sideCtes), stated first in the staging's WITH; `admits`, the conditions a row of the
 *   table must hold, its CHECKs as predicates over its columns by name, so no native fires in an apply: a derived row
 *   that fails one is no row the upsert writes, its key's stored row left as it was, but a refused row (Refilled
 *   `refused`). The upsert returns each row it changed (`refillReturning`).
 */
export interface Restriction {
	/** S's deleter (physical/ddl/tid-delete.ts) and S's row type, which its dropped rows are handed it as. */
	readonly deleter: ObjectName
	readonly row: Extract<TypeRef, { readonly kind: "named" }>
	readonly derived: HeadedRows
	readonly dropped: Dropped
	readonly units: TouchedUnits
	readonly reads: ReadonlyArray<Cte>
	readonly admits: (column: (name: string) => Expr) => ReadonlyArray<Expr>
	readonly staged: ObjectName
}

/**
 * A refill at the keys a load touched (`keyedRefillOf`): its upsert; the staging of its derived rows (`staging`: the
 * WITH of the side CTEs, the derived rows and the touched units, and the query of each derived row's document and
 * columns, which the removal's statement writes into Restriction `staged`, the one place the rows are computed, the
 * upsert and the refused rows reading the staged table); the DELETE of the rows it drops before it (Restriction
 * `dropped`), `none` where it drops none, run first, so a row a dropped one's unique key held is free when the upsert
 * writes it (a Latest head moved to a new primary key, qti-pie's LiveEntry), as an upkeep removes before it inserts
 * (physical/ddl/rules.ts upkeepBlock); and the derived rows it refused (Restriction `admits`): `none` where it refuses
 * none (a table of no CHECK), else `rows`, a query of the staged table, of each refused row's least document then its
 * columns in S's order.
 */
export interface Refilled {
	readonly upsert: Insert
	readonly staging: { readonly with: With; readonly rows: Select }
	readonly dropped:
		| { readonly kind: "none" }
		| {
				readonly kind: "rows"
				readonly rows: OperandSelect
				readonly deleted: (gone: string) => OperandSelect
		  }
	readonly refused:
		| { readonly kind: "none" }
		| { readonly kind: "rows"; readonly query: OperandSelect }
}

/**
 * What a restricted refill's statements return of each row they changed, a refill delta's columns (load/types.ts
 * RefillDelta): the least document whose rows touched its unit (`document`), the staged row's at its key; the upsert's
 * RETURNING, the row's columns before it (`old.*`) then after it (`new.*`), each in S's column order: an insert has no
 * old row, which a column of S's key, never NULL in a row, being NULL tells (load/derive.ts splits them). A row the
 * upsert leaves as it was returns nothing.
 * `side`, the column of a refill delta (load/types.ts RefillDelta) telling each of its rows' state (`refillSides`).
 */
export const refillReturning = { document: "load_document", side: "load_side" } as const

/**
 * The states of a refill delta's row (`refillReturning` `side`): `added`, a row the table holds once refilled (an
 * insert's or an update's new row); `removed`, a row it held before (a delete's or an update's old row); `refused`, a
 * derived row the table's CHECKs refuse, which the upsert never wrote, its key's stored row as it was.
 */
export const refillSides = { added: "added", removed: "removed", refused: "refused" } as const

/**
 * The MERGE that makes the stored table `create` its definition's rows everywhere, keyed by `key`, its primary key's
 * columns (a data step's re-check, physical/ddl/recheck.ts):
 *
 *   MERGE INTO <S> AS r<n+2> USING (<its definition>) AS r<n+1> (c1, …) ON <the key's columns equal>
 *     WHEN NOT MATCHED THEN INSERT (<columns>) VALUES (…)
 *     WHEN NOT MATCHED BY SOURCE THEN DELETE
 *     WHEN MATCHED AND record_image_ne(ROW(<S's other columns>), ROW(<the definition's>)) THEN UPDATE SET …
 *
 * The comparison past the key is the binary one, `*<>`'s, which the immutability guard decides a change by: a row is
 * written exactly where its stored bytes differ. A table its key ranges whole has no clause of MATCHED that updates.
 * Each of the source's columns is read as its stored column's declared type (sql/ast.ts StoredTableColumn), a cast
 * PostgreSQL makes nothing of where the source's output is of that type already, so the two rows compare as one type
 * and the row a MATCHED or NOT MATCHED writes is the column's, a domain's CHECK among it.
 */
export const refillOf = (create: CreateStoredTable, key: ReadonlyArray<string>): Merge => {
	const { columns, keyed, rest, typeOf } = refillColumns(create, key)
	/** The generated name the source gives the column `column` of S's, c<i+1> at its place i. */
	const generated = (column: string): string => `c${columns.indexOf(column) + 1}`
	const source = wholeSource(create, columns, generated)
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
	return {
		kind: "merge",
		with: source.with,
		table: create.name,
		alias: merged,
		using: source.using,
		on: and(mapNonEmpty(keyed, (c) => eq(col(merged, c), from(c)))),
		whens: [
			{
				match: "NOT MATCHED",
				condition: [],
				action: {
					kind: "insert",
					row: mapNonEmpty(columns, (c) => ({ column: c, value: from(c) }))
				}
			},
			{ match: "NOT MATCHED BY SOURCE", condition: [], action: { kind: "delete" } },
			...updating
		],
		returning: [],
		region: { kind: "rows", of: `the stored rows of ${create.name.name} it re-derives` }
	}
}

/** A stored table's columns in order, its key's among them and the rest, and each one's declared type. */
const refillColumns = (create: CreateStoredTable, key: ReadonlyArray<string>) => {
	const columns = mapNonEmpty(create.columns, (c) => c.name)
	const keyed = columns.filter((c) => key.includes(c))
	if (!isNonEmpty(keyed)) {
		return defect(`the key of the stored table ${create.name.name} among its columns`)
	}
	return {
		columns,
		keyed,
		rest: columns.filter((c) => !key.includes(c)),
		typeOf: new Map(create.columns.map((c) => [c.name, c.type] as const))
	}
}

/**
 * The refill of the stored table `create` at the keys a load touched (Restriction), keyed by `key`: first the DELETE of
 * the rows it drops (Refilled `dropped`), then the upsert of the staged derived rows a CHECK admits, each inserted where
 * S holds no row at its key and updated where it holds a different one, so a row a dropped one's unique key held is
 * free when it is written, as an upkeep removes before it inserts:
 *
 *   INSERT INTO <S> AS t (<columns>) SELECT s.<c>::<type>, … FROM <staged> AS s WHERE <admits>
 *     ON CONFLICT (<key>) DO UPDATE SET <c> = EXCLUDED.<c>, …
 *       WHERE record_image_ne(ROW(t.<rest>), ROW(EXCLUDED.<rest>))
 *     RETURNING old.*, new.*
 *
 * No join of S stands in it: each staged row meets S's row at its key by the arbiter's probe of S's primary key's
 * index, PostgreSQL's ON CONFLICT, so no plan reads S whole whatever it estimates of the staged rows (a MERGE joins
 * its target to its source, which a plan with no advice may hash S whole for). An unchanged row returns nothing, the
 * DO UPDATE's WHERE false at it, as a MERGE's MATCHED AND its image differing skipped it; a table its key ranges whole
 * does nothing at a conflict. Its RETURNING states no source column, so a reader credits each changed row to its
 * staged row's document by its key (load/derive.ts). Each staged row a key once: the staging holds one derived row a
 * key, and PostgreSQL refuses a second touch of one row (21000) as a MERGE does.
 */
export const keyedRefillOf = (
	create: CreateStoredTable,
	key: ReadonlyArray<string>,
	restriction: Restriction
): Refilled => {
	const { columns, keyed, rest, typeOf } = refillColumns(create, key)
	const source = keyedSource(create, columns, keyed, restriction)
	const upserted = source.target
	const excluded = (column: string): Expr => ({ kind: "excluded", column })
	const typed = (column: string): TypeRef => defined(typeOf.get(column), "a stored column's type")
	const s = source.alias
	const upsert: Insert = {
		kind: "insert",
		with: { kind: "none" },
		table: create.name,
		alias: { kind: "as", name: upserted },
		columns,
		source: {
			kind: "query",
			query: provedSelect(
				"keyed",
				columns.map((c) => target(cast(col(s, c), typed(c)))),
				[{ kind: "table", table: restriction.staged, alias: s }],
				restriction.admits((c) => col(s, c))
			)
		},
		onConflict: {
			kind: "columns",
			columns: keyed,
			action: isNonEmpty(rest)
				? {
						kind: "doUpdate",
						set: assignments(
							ungenerated,
							upserted,
							mapNonEmpty(rest, (c) => ({ column: c, value: excluded(c) }))
						),
						where: [
							imageDiffers(mapNonEmpty(rest, (c) => [col(upserted, c), excluded(c)] as const))
						],
						region: {
							kind: "rows",
							of: `the stored rows of ${create.name.name} at the keys a load touched`
						}
					}
				: { kind: "doNothing" }
		},
		returning: [
			...columns.map((c) => target_({ kind: "returning", side: "old", column: c })),
			...columns.map((c) => target_({ kind: "returning", side: "new", column: c }))
		]
	}
	return { upsert, staging: source.staging, dropped: source.dropped, refused: source.refused }
}

/** A target of `expr`, its name derived. */
const target_ = (expr: Expr): Target => target(expr)

/** The whole refill's source (`refillOf`): the definition itself, its columns c1, … in S's order, read under r<n+1>,
 * and the target's alias. */
const wholeSource = (
	create: CreateStoredTable,
	columns: NonEmptyReadonlyArray<string>,
	generated: (column: string) => string
): {
	readonly with: With
	readonly using: FromSource
	readonly alias: string
	readonly target: string
} => {
	const definition = namedQuery(create.query, columns.map(generated))
	const alias = `r${lastNumbered(definition) + 1}`
	return {
		with: { kind: "none" },
		using: derived(definition, alias, false),
		alias,
		target: `r${lastNumbered(definition) + 2}`
	}
}

/** A keyed refill's source (`keyedRefillOf`): the alias its upsert reads the staged rows under, the target's alias, and
 * the staging, the dropped rows' DELETE and the refused rows (Refilled). */
interface KeyedSource {
	readonly alias: string
	readonly target: string
	readonly staging: Refilled["staging"]
	readonly dropped: Refilled["dropped"]
	readonly refused: Refilled["refused"]
}

/**
 * The restricted refill's source (`keyedRefillOf`): every query it reads shifted past the ones before it (rules.ts
 * `shifted`), so no name is defined twice in a statement; the derived rows `d` and the touched units `u` each a CTE,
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
	r: Restriction
): KeyedSource => {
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
	 * (Restriction `staged`): each one's document, then its columns, by S's names. */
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
	/** The staged rows (Restriction `staged`) at alias `t`: the refused rows' read of them. */
	const staged = (t: string): FromSource => ({ kind: "table", table: r.staged, alias: t })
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
	/**
	 * S's rows a dropped arm reads, by a keyed probe of S at each of its reader's rows: a LATERAL read fenced by OFFSET 0
	 * (sql/ast.ts Fence `barrier`), so PostgreSQL pulls none of it up and plans it only as a scan parameterized by its
	 * reader's row (allpaths.c set_subquery_pathlist, its lateral references), each S's index at the columns `bind` binds;
	 * each row's columns.
	 */
	const probed = (alias: string, bind: (column: string) => Expr | undefined): FromSource => {
		const e = fresh()
		return derived(
			{
				...namedQuery(
					simpleSelect(
						columns.map((c) => target(col(e, c))),
						[{ kind: "table", table: create.name, alias: e }],
						columns.flatMap((c) => {
							const value = bind(c)
							return value === undefined ? [] : [eq(col(e, c), value)]
						})
					),
					columns
				),
				fence: "barrier"
			},
			alias,
			true
		)
	}
	/** The dropped rows (Dropped): S's rows each arm's probe reads, credited to its unit's least document; none for
	 * `none`. */
	const droppedArms = ((): ReadonlyArray<SetOperand> => {
		const credited = (
			from: ReadonlyArray<FromSource>,
			where: ReadonlyArray<Expr>,
			e: string
		): SetOperand => {
			const u = fresh()
			return distinctCore(
				[
					...mapNonEmpty(columns, (c) => target(col(e, c))),
					target(col(u, unitDocument))
				],
				[...from, cteRefAs(uName, u)],
				[...where, ...atUnit(u, (c) => col(e, c))]
			)
		}
		switch (dropped.kind) {
			case "none":
				return []
			case "facts": {
				const f = fresh()
				const e = fresh()
				const rows = dropped.rows
				return [
					credited(
						[
							derived(namedQuery(rows.query, positional(rows.heading.length)), f, false),
							probed(e, (c) => (keyed.includes(c) ? col(f, at(rows, c)) : undefined))
						],
						[unheld((c) => col(e, c))],
						e
					)
				]
			}
			case "stale": {
				const g = fresh()
				const e = fresh()
				const region = dropped.region
				return [
					credited(
						[
							derived(namedQuery(region.query, positional(region.heading.length)), g, false),
							probed(e, (c) => (r.units.columns.includes(c) ? col(g, at(region, c)) : undefined))
						],
						[unheld((c) => col(e, c))],
						e
					)
				]
			}
		}
	})()
	/**
	 * The dropped rows and their deletion (Refilled `dropped`): `rows`, each dropped row's columns and its document, found
	 * by a keyed probe of S (`probed`), which a statement names as a CTE; `deleted`, given that CTE's name, the call of
	 * S's deleter over them (physical/ddl/tid-delete.ts), the one deletion of S's rows a served upkeep makes too, each
	 * row deleted where a cursor over its keyed read stands:
	 *
	 *   SELECT <deleter>(ARRAY(SELECT ROW(g.<c>, …)::<S> FROM <gone> AS g)) AS c1
	 */
	const droppedStatement = ((): Refilled["dropped"] => {
		const [first, ...rest] = droppedArms
		if (first === undefined) {
			return { kind: "none" }
		}
		const g = fresh()
		return {
			kind: "rows",
			rows: namedQuery(operandSelect(operandUnionAll([first, ...rest])), [
				...columns,
				refillReturning.document
			]),
			deleted: (gone) =>
				namedQuery(
					simpleSelect(
						[
							target(
								tidDeleted(
									r.deleter,
									arrayInside(writtenSublink, () =>
										select(
											provedCore(
												"keyed",
												[target(composite(mapNonEmpty(columns, (c) => col(g, c)), r.row))],
												[cteRefAs(gone, g)],
												[]
											)
										)
									)
								)
							)
						],
						[],
						[]
					),
					["c1"]
				)
		}
	})()
	return {
		alias: fresh(),
		target: fresh(),
		staging: {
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
