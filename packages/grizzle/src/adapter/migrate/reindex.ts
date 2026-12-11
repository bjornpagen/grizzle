/**
 * `grizzle reindex`: every index of an installation's tables rebuilt, so a bulk load ends with its B-trees packed
 * (reindexTargets).
 */
import { Array as Arr, Effect, type Scope } from "effect"
import {
	type MigrateError,
	ReindexFailed,
	type ReindexReason,
	stopped
} from "#adapter/migrate/errors.ts"
import { type MigrationTarget, targetSchema } from "#adapter/migrate/input.ts"
import {
	apartRows,
	type MigrationConnection,
	type MigrationSession,
	openMigrationSession
} from "#adapter/migrate/session.ts"
import { tablesOf } from "#adapter/migrate/statistics.ts"
import { oneShotStatement, sentAnswer } from "#adapter/wire/batch.ts"
import type { ObjectName } from "#compiler/plan/common.ts"
import { emitCatalog, textArrayParam } from "#compiler/plan/migrate.ts"

/** What `grizzle reindex` did to one installation: its PostgreSQL schema and every table whose indexes it rebuilt. */
export interface ReindexReport {
	readonly schema: string
	/** Every table of its levels, grizzle's own ledger's among them. */
	readonly reindexed: ReadonlyArray<ObjectName>
}

/**
 * Every index of `target`'s tables (statistics.ts tablesOf) rebuilt, one table's REINDEX TABLE at a time (sql/catalog.ts
 * Reindex), each alone, so it commits and ends its locks before the next. A failed step is ReindexFailed, every table
 * before it rebuilt.
 */
const reindexTarget = Effect.fn("reindexTarget")(function* (
	session: MigrationSession,
	target: MigrationTarget
): Effect.fn.Return<ReindexReport, MigrateError<ReindexReason>> {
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
				stopped(new ReindexFailed({ schema, step: { kind: "tables", failure } }))
			)
		)
	for (const { table } of tables) {
		yield* session.apart([oneShotStatement(emitCatalog({ kind: "reindex", table }), [])]).pipe(
			Effect.flatMap((answers) => Effect.fromResult(sentAnswer(answers, 0))),
			Effect.mapError((failure) =>
				stopped(new ReindexFailed({ schema, step: { kind: "table", table, failure } }))
			)
		)
	}
	return { schema, reindexed: Arr.map(tables, (t) => t.table) }
})

/**
 * `grizzle reindex`: connects as the migration identity, which owns every table (MAINTAIN, which REINDEX checks,
 * indexcmds.c RangeVarCallbackMaintainsTable, refusing 42501), and rebuilds every index of each target's installation
 * (reindexTarget), in order.
 *
 * Precondition: no writer and no reader is connected to the installation. It runs once a bulk load's last phase has
 * committed and before vacuumAnalyze and traffic: each table's REINDEX holds SHARE on it, refusing every write, and
 * ACCESS EXCLUSIVE on each index it rebuilt until the table's statement commits, so a read that plans over the table
 * waits for it. Concurrent loaders on disjoint key ranges split non-rightmost leaves 50/50 (nbtsplitloc.c), leaving a
 * B-tree's leaves about half full; a rebuild sorts the rows and fills each leaf to its fillfactor (nbtsort.c), whatever
 * order they were loaded in. Every index keeps its name, its oid and its definition, a unique, primary key or
 * exclusion constraint's and each TOAST table's among them, so the drift check passes after and plan advice naming an
 * index still names it. The rebuilt indexes are WAL-logged whole, about their own size, which a replica replays.
 * Where autovacuum is on for the table, REINDEX restates its and each index's counted rows from the build, and it never
 * states 0 where a count was unknown (index.c index_update_stats); the vacuumAnalyze after it measures every count again.
 * It takes no apply lock and writes no row.
 */
export const reindexTargets = Effect.fn("reindexTargets")(function* (input: {
	readonly connection: MigrationConnection
	readonly targets: ReadonlyArray<MigrationTarget>
}): Effect.fn.Return<ReadonlyArray<ReindexReport>, MigrateError<ReindexReason>, Scope.Scope> {
	const session = yield* openMigrationSession(input.connection)
	return yield* Effect.forEach(input.targets, (target) => reindexTarget(session, target))
}, Effect.scoped)
