import { nominal } from "#compiler/core/brand.ts"
import type { WriteText } from "#compiler/runtime/write/parted.ts"
import { borrowedSettings } from "#compiler/runtime/write/steps.ts"

declare const explainTextBrand: unique symbol

/**
 * What an explain sends of its own: a statement's EXPLAIN, the statement's own text, printed or assembled by the engine
 * (runtime/write/parted.ts WriteText), behind a fixed prefix (explainOf, explainAnalyzeOf), or the statement that sets
 * what a guarded flight's borrow statement records to none taken (`noneBorrowed`); minted here alone, so the text an
 * explain sends is a served statement's or grizzle's own, and nothing a caller wrote.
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
 * The statement that sets each setting a guarded flight's borrow statement records the locks it took in
 * (runtime/write/steps.ts borrowedSettings) to what it records where it takes none, the empty array's text, local to the
 * transaction: what a guard is planned after wherever its borrow statement is planned and never run, as an explain
 * plans a write's statements (adapter/served/explain.ts) and the plan bounds plan each statement of a flight in a frame
 * of its own (test/pg/plan-bounds/observed.ts). PostgreSQL evaluates the settings as it plans the guard, which unnests
 * them in one function scan, to estimate the scan's rows: a setting the transaction never set it refuses (SQLSTATE
 * 42704), and the empty text an earlier transaction leaves it at on the session, which no array's text is, as malformed
 * (22P02).
 */
export const noneBorrowed: ExplainText = explained(
	`SELECT ${[borrowedSettings.ids, borrowedSettings.exclusive]
		.map((setting) => `pg_catalog.set_config('${setting}', '{}', true)`)
		.join(", ")}`
)
