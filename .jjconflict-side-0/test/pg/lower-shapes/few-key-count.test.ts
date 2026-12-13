/**
 * A count of one kind's rows, the kind a closed roster's code leading the table's indexes: qti-pie's Timeback
 * liveCountOf, `SELECT count(*) FROM <LiveEntry> WHERE kind = $1`, and its window counts. A generic plan estimates the
 * kind's equality at one kind's share whatever the kind (selfuncs.c var_eq_non_const, 1/n_distinct), so once the table
 * is analysed, its visibility map unset, the count was a sequential scan of every kind's rows (a 5% kind of 6.3M rows,
 * with no advice in force). Read as a walk of the kind's index range under a LIMIT planning cannot read, it is that
 * range in every statistics state. So is its search, each of its two arms a read of the kind's rows in no order of its
 * own, which a union collects and a count or a page reads.
 *
 * On PostgreSQL 19, a table of entries of five kinds (few-key-count.fixtures.ts), in each pg_class state
 * (test/support/advice.ts PgClassState), each count run with no advice in force.
 *
 * Oracle: the read's scans of the table are index scans of the kind's range, none sequential, reading at most the rows
 * of the kind it reads, once for each arm of a search.
 *
 * Space: the entries, the counted kind's share of them, the kind, the read (a count of every entry or of a window, or a
 * search of two arms), each pg_class state.
 *
 * Features: a rare kind and a common one; each read; each pg_class state.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type CountFeature,
	countGen,
	fewKeyTemplate,
	runCount
} from "#test/pg/lower-shapes/few-key-count.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

const situations = [
	"a rare kind",
	"a common kind",
	"every entry",
	"a window",
	"a search",
	"its table never vacuumed",
	"its table counted empty",
	"its table analyzed",
	"its table skewed",
	"its table large"
] as const satisfies ReadonlyArray<Reached<CountFeature>>

/** A kind's count reads that kind's rows by its index's range, never every kind's, with no advice in force. */
export const aKindsCountReadsThatKindsRowsByItsIndexRangeNeverEveryKinds = property.explore(
	countGen,
	{
		needs: { stored: Substrate.rolledBack(fewKeyTemplate) },
		situations,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { connection, value } = yield* stored
					yield* runCount(value.installed, connection, drawn, c)
				}),
		oracle: {
			kind: "universal",
			name: "a kind's range: the read's scans of the table are no sequential scan and read at most its kind's rows for each arm, with no advice in force, in any pg_class state"
		},
		kept: [
			{
				token: ReplayToken(
					"test/pg/lower-shapes/few-key-count.test.ts#aKindsCountReadsThatKindsRowsByItsIndexRangeNeverEveryKinds:-:0.0.0.0.2"
				),
				reason:
					"2,000 entries, half of them the counted kind, the table analysed: the count was a sequential scan of every kind's rows, 2,000 rows read for 1,000 (qti-pie's liveCountOf, a seq scan of LiveEntry; red at main d7409210, lane NO-ADVICE-LAW-2)",
				since: "2026-12-12"
			}
		],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t\t: fewKeyWalkOrder(table, shaping, own, setRead)\n",
				replacement: "\t\t\t\t: undefined\n",
				why: "No read is walked: the count reads the kind's equality where it stands, which a generic plan prices at one kind's share, a sequential scan of every kind's rows once the table is analysed."
			}
		]
	}
)
