import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { nominal } from "#compiler/core/brand.ts"
import type { FlightSetting } from "#compiler/runtime/write/flight.ts"
import type { WriteText } from "#compiler/runtime/write/parted.ts"

declare const explainTextBrand: unique symbol

/**
 * What an explain sends of its own: a statement's EXPLAIN, the statement's own text, printed or assembled by the engine
 * (runtime/write/parted.ts WriteText), behind a fixed prefix (explainOf, explainAnalyzeOf), or the statement that sets
 * what a flight's statements record for later ones to its value over nothing (`nothingRecorded`); minted here alone, so
 * the text an explain sends is a served statement's or grizzle's own, and nothing a caller wrote.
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
