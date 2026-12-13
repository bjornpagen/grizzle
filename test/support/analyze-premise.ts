/**
 * Whether PostgreSQL analysed a table of a case's database between two moments of the case: a premise a plan law rests
 * on. An ANALYZE, autovacuum's or anyone's, changes a table's statistics, and PostgreSQL then invalidates every cached
 * plan over it (relcache invalidation; plancache.c), so a law that a session plans each statement once holds only across
 * a span no ANALYZE fell in. A case reads the database's count of analyses (`analysedCount`: pg_stat_user_tables'
 * analyze_count and autoanalyze_count, summed) at the span's start and end, and judges its law only where the count
 * held (`analyzePremise`). So the law is never judged over a replan PostgreSQL owes an analyse, and never skipped
 * silently: a property counts its judged and unjudged cases (`judgedShare`), and fails where most of its cases go
 * unjudged, so the premise cannot make the law vacuous.
 *
 * @module
 */
import { assert } from "@bjornpagen/testing/assert"
import { Effect } from "effect"
import type { PgConnection, SqlError } from "#test/support/pg.ts"

/** The analyses PostgreSQL counts of the database `connection` is on, every table's, manual and autovacuum's. */
export const analysedCount = (connection: PgConnection): Effect.Effect<number, SqlError> =>
	Effect.map(
		connection.queryValues(
			"SELECT COALESCE(pg_catalog.sum(s.analyze_count + s.autoanalyze_count), 0)::text FROM pg_catalog.pg_stat_user_tables AS s",
			[]
		),
		(rows) => Number(rows[0]?.[0])
	)

/** Whether a span held its premise: no analyse fell in it (`held`), or `analyses` did. */
export type AnalyzePremise =
	| { readonly kind: "held" }
	| { readonly kind: "analysed"; readonly analyses: number }

/** The premise of the span between the counts `before` and `after` (analysedCount). */
export const analyzePremise = (before: number, after: number): AnalyzePremise =>
	after === before ? { kind: "held" } : { kind: "analysed", analyses: after - before }

/**
 * A property's count of its cases whose premise held, judged, and those whose premise an analyse broke, unjudged: each
 * unjudged case is held to most of the cases so far being judged (at most half of them, rounded up, unjudged), so the
 * premise never empties the law, and a premise every case breaks fails the property.
 */
export const judgedShare = () => {
	let judged = 0
	let unjudged = 0
	return {
		judged: (): void => {
			judged += 1
		},
		unjudged: (premise: Extract<AnalyzePremise, { readonly kind: "analysed" }>): void => {
			unjudged += 1
			assert.ok(
				unjudged <= Math.ceil((judged + unjudged) / 2),
				`${String(unjudged)} of ${String(judged + unjudged)} cases unjudged, an analyse in their span (the last ${String(premise.analyses)}): the premise empties the law`
			)
		}
	}
}
