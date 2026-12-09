import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { nominal } from "#compiler/core/brand.ts"
import type { FlightSetting } from "#compiler/runtime/write/flight.ts"
import type { WriteText } from "#compiler/runtime/write/parted.ts"

declare const explainTextBrand: unique symbol

/**
 * What an explain or a measure sends of its own: a statement's EXPLAIN, the statement's own text, printed or assembled by
 * the engine (runtime/write/parted.ts WriteText), behind a fixed prefix (explainOf, explainAnalyzeOf), the statement
 * that sets what a flight's statements record for later ones to its value over nothing (`nothingRecorded`), or a
 * measure's two (`measuredCounters`, `deferredFired`); minted here alone, so the text an explain or a measure sends is a
 * served statement's or grizzle's own, and nothing a caller wrote.
 */
export type ExplainText = string & { readonly [explainTextBrand]: true }

const explained = nominal<string, ExplainText>()

/**
 * The estimate-only plan request of an emitted statement: EXPLAIN (FORMAT JSON, VERBOSE) before its text. VERBOSE has
 * PostgreSQL name the schema of every relation a node scans or writes, which the relation's own name alone leaves
 * ambiguous across an installation's levels.
 */
export const explainOf = (statement: WriteText): ExplainText =>
	explained(`EXPLAIN (FORMAT JSON, VERBOSE) ${statement}`)

/**
 * The executed plan request of an emitted statement: EXPLAIN (ANALYZE, FORMAT JSON, VERBOSE) before its text, which runs
 * the statement and reports each node's actual times, rows, loops and buffers beside its estimates (explainOf).
 */
export const explainAnalyzeOf = (statement: WriteText): ExplainText =>
	explained(`EXPLAIN (ANALYZE, FORMAT JSON, VERBOSE) ${statement}`)

/**
 * The statement that sets each of `settings`, the settings a write's flight sets for a later statement of it to read
 * (runtime/write/flight.ts ServedWrite `settings`), to its text where the statement that sets it records nothing
 * (FlightSetting `none`), local to the transaction: what a flight's statements are planned after wherever they are
 * planned apart and none of them runs, as an explain plans a write's statements, running its carriers' fills alone,
 * which set theirs again over it (adapter/served/explain.ts), and the plan bounds plan each statement of a flight in a
 * frame of its own (test/pg/plan-bounds/observed.ts). PostgreSQL evaluates a setting a statement reads as it plans it, to
 * estimate the function scan that unnests it: a guard reads what its borrow statement records, a read-back a delta side
 * a planned write statement carries out of itself, a stratum a carrier an earlier one fills. One the transaction never
 * set it refuses (SQLSTATE 42704), and the empty text an earlier transaction leaves it at on the session, which no
 * array's text is, as malformed (22P02).
 */
export const nothingRecorded = (settings: NonEmptyReadonlyArray<FlightSetting>): ExplainText =>
	explained(
		`SELECT ${settings
			.map((setting) => `pg_catalog.set_config('${setting.name}', '${setting.none}', true)`)
			.join(", ")}`
	)

/**
 * A measure's read of what its transaction has done so far (adapter/served/measure.ts): one row of one json cell, an
 * array holding, for each table, materialized view and index of the database outside PostgreSQL's own schemas that the
 * session's statements have touched, its schema, its own name, its table's name (an index's table, a table's own), and
 * its counters as PostgreSQL's cumulative statistics hold them for the session's current transaction and the ones it
 * has not flushed yet (REL_19_0 src/backend/utils/adt/pgstatfuncs.c, the pg_stat_get_xact_ functions, read from the
 * backend's pending entries, src/backend/utils/activity/pgstat_relation.c find_tabstat_entry): the scans begun
 * (`numscans`: a table's sequential scans, an index's searches, one per descent of the B-tree from its root,
 * src/backend/access/nbtree/nbtsearch.c _bt_first, which an array of keys on one leaf page makes once), the rows they returned and fetched, the rows inserted, updated and deleted, and the
 * blocks it asked for and found in shared buffers. A relation of none touched is left out; a TOAST relation is in
 * PostgreSQL's pg_toast schema, so it is left out too. Its own reads are of catalogs alone, which it leaves out.
 * The pending entries hold what earlier transactions of the session have not flushed (the backend flushes them when
 * idle, at most once a second, pgstat.c PGSTAT_MIN_INTERVAL), so a measure reads it before the call's statements and
 * after, and keeps the difference.
 */
export const measuredCounters: ExplainText = explained(
	[
		"SELECT COALESCE(pg_catalog.json_agg(pg_catalog.json_build_array(n.nspname, c.relname, t.relname,",
		"s.scans, s.returned, s.fetched, s.inserted, s.updated, s.deleted, s.blocks, s.hit)), '[]')",
		"FROM pg_catalog.pg_class AS c",
		"JOIN pg_catalog.pg_namespace AS n ON n.oid OPERATOR(pg_catalog.=) c.relnamespace",
		"LEFT JOIN pg_catalog.pg_index AS i ON i.indexrelid OPERATOR(pg_catalog.=) c.oid",
		"JOIN pg_catalog.pg_class AS t ON t.oid OPERATOR(pg_catalog.=) COALESCE(i.indrelid, c.oid)",
		"CROSS JOIN LATERAL (SELECT pg_catalog.pg_stat_get_xact_numscans(c.oid) AS scans,",
		"pg_catalog.pg_stat_get_xact_tuples_returned(c.oid) AS returned,",
		"pg_catalog.pg_stat_get_xact_tuples_fetched(c.oid) AS fetched,",
		"pg_catalog.pg_stat_get_xact_tuples_inserted(c.oid) AS inserted,",
		"pg_catalog.pg_stat_get_xact_tuples_updated(c.oid) AS updated,",
		"pg_catalog.pg_stat_get_xact_tuples_deleted(c.oid) AS deleted,",
		"pg_catalog.pg_stat_get_xact_blocks_fetched(c.oid) AS blocks,",
		"pg_catalog.pg_stat_get_xact_blocks_hit(c.oid) AS hit) AS s",
		"WHERE c.relkind OPERATOR(pg_catalog.=) ANY ('{r,m,i}'::pg_catalog.\"char\"[])",
		"AND n.nspname OPERATOR(pg_catalog.<>) ALL ('{pg_catalog,information_schema,pg_toast}'::pg_catalog.name[])",
		"AND (s.scans OPERATOR(pg_catalog.>) 0 OR s.blocks OPERATOR(pg_catalog.>) 0",
		"OR s.inserted OPERATOR(pg_catalog.>) 0 OR s.updated OPERATOR(pg_catalog.>) 0",
		"OR s.deleted OPERATOR(pg_catalog.>) 0)"
	].join(" ")
)

/**
 * A measure's firing of every deferred trigger its transaction has queued, the rule judge's and its captures', the
 * deferred foreign keys' and every other constraint trigger's, in the order COMMIT fires them (REL_19_0
 * src/backend/commands/trigger.c AfterTriggerSetState, which fires the events of every constraint made immediate),
 * so the work COMMIT does runs, and is counted, before the measure's transaction rolls back.
 */
export const deferredFired: ExplainText = explained("SET CONSTRAINTS ALL IMMEDIATE")
