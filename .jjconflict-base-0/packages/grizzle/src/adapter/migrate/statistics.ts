/**
 * The sizes PostgreSQL plans an installation's tables by, as `grizzle migrate` leaves them at its end and `grizzle
 * vacuum-analyze` measures them: a table or index counted empty while it holds pages is stated of unknown size
 * (sizesUnknown), and `vacuumAnalyze` vacuums and analyzes every table of the installation, an immutable relation's
 * frozen, each stated the same where its ANALYZE counted it 0 (vacuumAnalyzeTargets).
 */
import { Array as Arr, Effect, Record as Rec, Result, type Scope } from "effect"
import {
	VacuumAnalyzeFailed,
	type VacuumAnalyzeReason,
	type MigrateError,
	SizesUnstated,
	stopped
} from "#adapter/migrate/errors.ts"
import { type MigrationTarget, targetSchema } from "#adapter/migrate/input.ts"
import {
	apartRows,
	type MigrationConnection,
	type MigrationSession,
	openMigrationSession
} from "#adapter/migrate/session.ts"
import { oneShotStatement, sentAnswer } from "#adapter/wire/batch.ts"
import type { CatalogQuery } from "#adapter/wire/statement.ts"
import type { ObjectName } from "#compiler/plan/common.ts"
import { C, emitCatalog, levelSchemaOf, textArrayParam, textParam } from "#compiler/plan/migrate.ts"
import type { SnapshotLevel } from "#compiler/plan/serve.ts"

/**
 * Which tables a read of an installation's relations starts from: every table of the levels' schemas $1 (a text[]),
 * read by their namespaces (sql/catalog.ts namespaceMemberCte), or the one table of the oid $1.
 */
type TableScope = "levels" | "table"

/** Each scope's tables (relkind r: grizzle installs no partitioned table and no materialized view), as one CTE's
 * query, and the CTEs it reads. */
const scopeTables: {
	readonly [S in TableScope]: {
		readonly ctes: ReadonlyArray<C.CatalogCte>
		readonly query: C.CatalogSelect
	}
} = {
	levels: (() => {
		const c = C.namespaceMembers("pg_class", "c")
		return {
			ctes: [C.namespaceMemberCte(C.namespacesNamed(C.arrayParam(1, "text")))],
			query: C.query([c.col("oid")], [c.item], [C.eq(c.col("relkind"), C.letter("r"))])
		}
	})(),
	table: { ctes: [], query: C.query([C.param(1, "oid")], [], []) }
}

/**
 * The CTEs of the relations a scope's tables hold, the one reader migrate's tail, analyze's table list and analyze's
 * restatement read them by: `scope_table(oid)`, the scope's tables, and `scope_relation(oid)`, each of them and each
 * of their indexes, the indexes by pg_index's rows of their tables (pg_index_indrelid_index). An index records no
 * dependency on its namespace, only on its table (index.c index_create), so no namespace's members hold it: a read of
 * the namespace's members alone finds the tables and misses every index.
 */
const scopeRelations = (scope: TableScope): Arr.NonEmptyReadonlyArray<C.CatalogCte> => {
	const tables = scopeTables[scope]
	const t = C.fromCte("scope_table", "t")
	const i = C.from("pg_index", "i")
	return Arr.appendAll(tables.ctes, [
		C.cte("scope_table", ["oid"], tables.query),
		C.cte(
			"scope_relation",
			["oid"],
			C.union([
				C.catalogCore([t.col("oid")], [t.item], []),
				C.catalogCore(
					[i.col("indexrelid")],
					[C.join(t.item, i.item, C.eq(i.col("indrelid"), t.col("oid")))],
					[]
				)
			])
		)
	])
}

/**
 * How a restatement sets a relation's count: `countedEmpty`, -1 for those counted 0 and no call for the rest, as
 * migrate's tail runs it, where the drift check has found every relation the snapshot's and the migration identity's;
 * `every`, a call for every relation, -1 where counted 0 and NULL, no statistic set (stat_utils.c
 * stats_fill_fcinfo_from_arg_pairs), elsewhere, as analyze runs it, so each call checks MAINTAIN on its table
 * (stat_utils.c RangeVarCallbackForStats) and a role that may not analyze the table is refused (42501) where its
 * ANALYZE only warned and skipped it.
 */
type Restating = "countedEmpty" | "every"

/**
 * The relations of a scope (scopeRelations) restated (pg_restore_relation_stats, `reltuples` -1, relpages and the rest
 * kept) as `restating` says, one row each, `true`, the function's answer where it stated it (its `false`, a warning's,
 * is no row this read takes).
 *
 * A count of 0 is a measurement PostgreSQL keeps. A VACUUM that meets a load still open counts none of its rows
 * (pruneheap.c counts an insert in progress as no live tuple), and every later VACUUM that scans a part of the table
 * spreads that density of 0 over the pages it skips (vacuum.c vac_estimate_reltuples): the table is counted near empty
 * however it grows, until an ANALYZE. Counted empty, every path of a read estimates a row, every index path of a keyed
 * read costs alike, and PostgreSQL keeps the one it met first, the index created last (plancat.c, pathnode.c add_path),
 * a filter over every row the index's prefix holds where the key probes one. Unknown (-1), the planner sizes the table
 * by its pages as they stand and its rows' width (tableam.c table_block_relation_estimate_size), as it does a table
 * never vacuumed, so it tracks the table's growth, a VACUUM extrapolates from its own sample rather than a density of 0,
 * and the key probes its row. A partial index is sized by its own count (plancat.c get_relation_info), so its count is
 * stated too. A size an ANALYZE or a VACUUM measured, anything but 0, is kept. Each call takes its table's SHARE UPDATE
 * EXCLUSIVE lock, as ANALYZE does, which no write conflicts with, and changes pg_class transactionally, so every plan
 * cached over the relation is planned again. The relations are read before their locks: an ANALYZE that commits
 * between the read and a relation's lock has its count stated unknown again, which sizes the table by its pages, never
 * the tie of a count of 0.
 */
const restated = (scope: TableScope, restating: Restating): CatalogQuery<string> => {
	const r = C.fromCte("scope_relation", "r")
	const c = C.from("pg_class", "c")
	const n = C.from("pg_namespace", "n")
	const zero = C.eq(c.col("reltuples"), C.literal("0", "real"))
	const unknown = C.literal("-1", "real")
	const value: { readonly [R in Restating]: C.CatalogExpr } = {
		countedEmpty: unknown,
		every: C.caseWhenOrNull([{ when: zero, result: unknown }])
	}
	const which: { readonly [R in Restating]: ReadonlyArray<C.CatalogExpr> } = {
		countedEmpty: [zero],
		every: []
	}
	return {
		sql: emitCatalog(
			C.withCtes(
				scopeRelations(scope),
				C.query(
					[
						C.asText(
							C.catalogCall("pg_restore_relation_stats", [
								C.text("schemaname"),
								C.asText(n.col("nspname")),
								C.text("relname"),
								C.asText(c.col("relname")),
								C.text("reltuples"),
								value[restating]
							])
						)
					],
					[
						C.inNamespace(
							C.join(r.item, c.item, C.eq(c.col("oid"), r.col("oid"))),
							n,
							c.col("relnamespace")
						)
					],
					which[restating]
				)
			)
		),
		what: "a relation's size stated",
		row: ([stated]) => (stated === "true" ? stated : undefined)
	}
}

/** Migrate's tail: the installation's relations counted 0 stated unknown (restated). */
const countedEmpty = restated("levels", "countedEmpty")

/**
 * The tables of `levels` counted empty stated of unknown size (countedEmpty), in one statement apart, `schema` the
 * installation's: the last statement of every migrate, after every schema's drift check, whatever it applied, so a
 * migrate that applies nothing heals what a VACUUM counted during a load since the last. A failure is SizesUnstated.
 */
export const sizesUnknown = (
	session: MigrationSession,
	schema: string,
	levels: ReadonlyArray<SnapshotLevel>
): Effect.Effect<void, MigrateError<SizesUnstated>> =>
	session
		.apart([oneShotStatement(countedEmpty.sql, [textArrayParam(Arr.map(levels, (l) => l.schema))])])
		.pipe(
			Effect.flatMap((answers) =>
				Effect.fromResult(apartRows(countedEmpty, sentAnswer(answers, 0)))
			),
			Effect.asVoid,
			Effect.mapError((failure) => stopped(new SizesUnstated({ schema, failure })))
		)

/** A table a vacuum-analyze or a reindex runs over, as the catalog states it: its oid, as text, and its name. */
interface CatalogTable {
	readonly oid: string
	readonly table: ObjectName
}

/** The tables of the levels' schemas $1 (scopeRelations), each by its oid and its name: the tables a vacuum-analyze
 * vacuums and a reindex rebuilds the indexes of (reindex.ts). */
export const tablesOf: CatalogQuery<CatalogTable> = (() => {
	const t = C.fromCte("scope_table", "t")
	const c = C.from("pg_class", "c")
	const n = C.from("pg_namespace", "n")
	return {
		sql: emitCatalog(
			C.withCtes(
				scopeRelations("levels"),
				C.query(
					[C.asText(c.col("oid")), C.asText(n.col("nspname")), C.asText(c.col("relname"))],
					[
						C.inNamespace(
							C.join(t.item, c.item, C.eq(c.col("oid"), t.col("oid"))),
							n,
							c.col("relnamespace")
						)
					],
					[]
				)
			)
		),
		what: "a table",
		row: ([oid, schema, name]) =>
			oid === undefined || schema === undefined || name === undefined
				? undefined
				: { oid, table: { schema, name } }
	}
})()

/** Vacuum-analyze's restatement of one table, the oid $1, and its indexes: every one restated (restated `every`), run
 * right after the table's VACUUM, which counted it. */
const restatedOf = restated("table", "every")

/** What `grizzle vacuum-analyze` did to one installation: its PostgreSQL schema and every table it vacuumed. */
export interface VacuumAnalyzeReport {
	readonly schema: string
	/** Every table of its levels, grizzle's own ledger's among them. */
	readonly vacuumed: ReadonlyArray<ObjectName>
}

/** A table's key among its schema's: its schema and its name, joined by the one character no identifier grizzle
 * installs holds. */
const tableKey = (table: ObjectName): string => `${table.schema}\u0000${table.name}`

/**
 * The tables of `snapshot` whose rows are immutable (sql/catalog.ts TableRows): each immutable relation's table, in
 * its level's schema (levelSchemaOf), as the snapshot that installed it declares it. Every other table, a mutable
 * relation's, a derived relation's, a head's, a judge's or the ledger's, is mutable.
 */
const immutableTables = (snapshot: MigrationTarget["snapshot"]): ReadonlySet<string> =>
	new Set(
		Arr.flatMap(Rec.values(snapshot.theory.relations), (r) =>
			r.kind === "relation" && !r.mutable
				? [tableKey({ schema: levelSchemaOf(snapshot, r), name: r.ident })]
				: []
		)
	)

/**
 * The tables of `target`'s levels (tablesOf) each vacuumed and analyzed, then restated (restatedOf), and the database's
 * frozen horizon stated once after them (DatabaseStats).
 *
 * Each table's VACUUM (sql/catalog.ts Vacuum) runs alone outside a transaction block, as VACUUM must, FREEZE where its
 * rows are immutable: a load's rows of an immutable relation are frozen once, as the load ends, so the anti-wraparound
 * vacuums the writes after it bring read the table's visibility map and nothing else; a mutable relation's rows, which
 * a later write may replace, are left to freeze as autovacuum finds them. Its ANALYZE counts the committed rows and
 * heals the count a VACUUM during a load left (docs/operations.md). Its restatement, sent in the same flight right after
 * it, states the table and its indexes of unknown size where the ANALYZE counted them 0, a table of no row or of none
 * committed, and checks MAINTAIN on the table (stat_utils.c RangeVarCallbackForStats), so a role that may not vacuum it
 * is refused (42501) where its VACUUM only warned and skipped it, having changed nothing. Each statement commits and
 * ends its SHARE UPDATE EXCLUSIVE lock before the next, which no write conflicts with. A failed step is
 * VacuumAnalyzeFailed, every table before it vacuumed.
 */
const vacuumAnalyzeTarget = Effect.fn("vacuumAnalyzeTarget")(function* (
	session: MigrationSession,
	target: MigrationTarget
): Effect.fn.Return<VacuumAnalyzeReport, MigrateError<VacuumAnalyzeReason>> {
	const schema = targetSchema(target)
	const tables = yield* session
		.apart([
			oneShotStatement(tablesOf.sql, [
				textArrayParam(Arr.map(target.snapshot.levels, (l) => l.schema))
			])
		])
		.pipe(
			Effect.flatMap((answers) => Effect.fromResult(apartRows(tablesOf, sentAnswer(answers, 0)))),
			Effect.mapError((failure) =>
				stopped(new VacuumAnalyzeFailed({ schema, step: { kind: "tables", failure } }))
			)
		)
	const immutable = immutableTables(target.snapshot)
	for (const { oid, table } of tables) {
		const rows: C.TableRows = immutable.has(tableKey(table)) ? "immutable" : "mutable"
		yield* session
			.apart([
				oneShotStatement(emitCatalog({ kind: "vacuum", table, rows }), []),
				oneShotStatement(restatedOf.sql, [textParam(oid)])
			])
			.pipe(
				Effect.flatMap((answers) =>
					Effect.fromResult(
						sentAnswer(answers, 0).pipe(
							Result.flatMap(() => apartRows(restatedOf, sentAnswer(answers, 1)))
						)
					)
				),
				Effect.mapError((failure) =>
					stopped(new VacuumAnalyzeFailed({ schema, step: { kind: "table", table, failure } }))
				)
			)
	}
	yield* session.apart([oneShotStatement(emitCatalog({ kind: "databaseStats" }), [])]).pipe(
		Effect.flatMap((answers) => Effect.fromResult(sentAnswer(answers, 0))),
		Effect.mapError((failure) =>
			stopped(new VacuumAnalyzeFailed({ schema, step: { kind: "database", failure } }))
		)
	)
	return { schema, vacuumed: Arr.map(tables, (t) => t.table) }
})

/**
 * `grizzle vacuum-analyze`: connects as the migration identity, which owns every table (MAINTAIN), and vacuums and
 * analyzes each target's installation (vacuumAnalyzeTarget), in order. It takes no apply lock and writes no row: each
 * VACUUM's lock is its own, one table's at a time.
 */
export const vacuumAnalyzeTargets = Effect.fn("vacuumAnalyzeTargets")(function* (input: {
	readonly connection: MigrationConnection
	readonly targets: ReadonlyArray<MigrationTarget>
}): Effect.fn.Return<
	ReadonlyArray<VacuumAnalyzeReport>,
	MigrateError<VacuumAnalyzeReason>,
	Scope.Scope
> {
	const session = yield* openMigrationSession(input.connection)
	return yield* Effect.forEach(input.targets, (target) => vacuumAnalyzeTarget(session, target))
}, Effect.scoped)
