/**
 * A rule capture costs its own rows, and the judge's log is insert-only until the judge claims it (physical/ddl/rules.ts
 * logged, claimed): each capture inserts one row of the log, its statement's rows of each side it logs, the first into
 * the transaction's slot, each later one linked to the transaction's newest, the head the second makes in the slot
 * moved to it; no statement rewrites a capture's row but the second's one move of the first's out of the slot, so each
 * stands at its tuple id, which the head and the row after it link, until the judge's claim, the one statement that
 * deletes it, deletes it. So a transaction of s statements of n rows each costs the log s rows and s times
 * n elements, where an append of each capture's rows to one row of the transaction's rewrote that row at each: s times s
 * times n elements, edullm's publish of thousands of statements quadratic in its log.
 *
 * On PostgreSQL 19, over rule-delta-reads.fixtures.ts's installation: each case's transaction runs one, eight or 64
 * INSERTs of T, each of 1 to 16 rows of the judged kinds, then the judge, by SET CONSTRAINTS ALL IMMEDIATE.
 *
 * Oracle: the transaction's table statistics of the log (pg_stat_xact_user_tables) and its elements: before the judge,
 * one row inserted per statement and, past the first, the head, none deleted, one row updated per statement past the
 * first (the first's move, then the head's), each row the statements wrote once among their elements; after it, each
 * row deleted once.
 *
 * And two SERIALIZABLE writers of documents of their own, interleaved, both commit, in either order: no read of the log
 * takes a predicate lock (rule-log.fixtures.ts runTwoWriters), where a claim by an index range of the transaction's id
 * failed one of two such writers 40001 at each of 30 interleavings.
 */
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { selectionTemplate } from "#test/pg/laws/rule-delta-reads.fixtures.ts"
import {
	type EntryFeature,
	entryGen,
	type LoggingFeature,
	loggingGen,
	runEntry,
	runLogging,
	runTwoWriters,
	type TwoWritersFeature,
	twoWritersGen
} from "#test/pg/laws/rule-log.fixtures.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A transaction's captures cost the log one row per statement and each row written once, none rewritten, and the judge's
 * claim deletes each once.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aCaptureCostsTheLogItsOwnRowsAndTheLogIsInsertOnlyUntilTheJudgeClaimsIt =
	property.explore(loggingGen, {
		needs: { selection: Substrate.fresh(selectionTemplate) },
		situations: [
			"one statement",
			"a few statements",
			"many statements"
		] satisfies ReadonlyArray<LoggingFeature>,
		check:
			({ selection }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { substrate, value } = yield* selection
					const session = yield* substrate.session({ ...ownerSession(), label: "logging" })
					yield* runLogging(value, session, drawn, c)
				}).pipe(Effect.scoped),
		oracle: {
			kind: "postgresql",
			name: "the transaction's table statistics of the judge's log and its elements: one row per statement and, past the first, the head, one update per statement past the first, each written row once; after the judge, each row deleted once"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: "\t\t...logging.map((side) => variable(side.delta.name))\n",
				replacement:
					'\t\t...logging.map((side) => ({ kind: "binary" as const, op: "||" as const, left: variable(side.delta.name), right: variable(side.delta.name), schema: undefined }))\n',
				why: "Each capture appends its rows to themselves before it logs them, an append's rewrite of rows already held: the log holds each written row twice; the property fails."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					"\t\t\t\t\t\t\t\t\t{ column: judgeLogColumns.last, value: variable(captureNames.row) }\n",
				replacement:
					"\t\t\t\t\t\t\t\t\t{ column: judgeLogColumns.last, value: variable(captureNames.head) }\n",
				why: "A capture leaves the transaction's head where it read it, so past the second capture the judge's walk reaches none of the rows logged since and its claim deletes none of them; the property fails."
			}
		]
	})

/**
 * Two SERIALIZABLE writers of documents of their own commit both, whichever commits first: no read of the judge's log
 * takes a predicate lock.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const twoSerializableWritersOfDocumentsOfTheirOwnBothCommitTheirJudgesReadingTheLogUnderNoPredicateLock =
	property.explore(twoWritersGen, {
		needs: { selection: Substrate.fresh(selectionTemplate) },
		situations: [
			"the first writer commits first",
			"the second writer commits first"
		] satisfies ReadonlyArray<TwoWritersFeature>,
		check:
			({ selection }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { substrate, value } = yield* selection
					const first = yield* substrate.session({ ...ownerSession(), label: "first writer" })
					const second = yield* substrate.session({ ...ownerSession(), label: "second writer" })
					yield* runTwoWriters(value, [first, second], drawn, c)
				}).pipe(Effect.scoped),
		oracle: {
			kind: "postgresql",
			name: "both writers' COMMITs at SERIALIZABLE, interleaved: each commits, no 40001"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					'\t\t\t\t\t\t\t\t\tand([eq(col("r4", "ctid"), col("r3", "c3")), past(col("r3", "c3"))])\n',
				replacement:
					'\t\t\t\t\t\t\t\t\tand([eq(col("r4", judgeLogColumns.prev), col("r3", "c1")), past(col("r3", "c3"))])\n',
				why: "The claim reads the log by each row's link column, which no index holds, so PostgreSQL scans the delta log under a predicate lock on the whole relation, which the other writer's capture writes into: one of the two fails 40001; the property fails."
			}
		]
	})

/**
 * A transaction of one capture enters the judge at its bound, the same at any history: it writes the log twice, its one
 * row into its slot and the judge's claim of it; reads its slot's index three descents of its height and a metapage;
 * and reads of the log's heap what a fresh log's transaction reads, past it at most the free space map's descent
 * (rule-log.fixtures.ts runEntry), at one, ten and a hundred rows, on a fresh log and after ten thousand transactions.
 * The arm row each transaction inserted, moved and deleted beside its delta row cost it five writes and 25 pages of the
 * log, 30 after ten thousand transactions (lane JUDGEENTRY, main d7d621ac).
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aTransactionOfOneCaptureEntersTheJudgeAtItsBoundAtAnyHistory = property.exhaust(
	finite(entryGen),
	{
		needs: { selection: Substrate.fresh(selectionTemplate) },
		situations: [
			"a fresh log",
			"a log of ten thousand transactions"
		] satisfies ReadonlyArray<EntryFeature>,
		check:
			({ selection }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { substrate, value } = yield* selection
					const session = yield* substrate.session({ ...ownerSession(), label: "entry" })
					yield* runEntry(value, substrate, session, drawn, c)
				}).pipe(Effect.scoped),
		oracle: {
			kind: "postgresql",
			name: "the transaction's table and index statistics of the judge's log (pg_stat_get_xact_blocks_fetched, pg_stat_xact_user_tables) and its slot index's height (pageinspect bt_metap): two writes, the slot's index within three descents and a metapage, the heap within the fresh log's pages and the free space map's descent"
		},
		box: "one transaction of one INSERT of 1, 10 or 100 rows of T, on a fresh log and after ten thousand transactions of one row",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					'\t\t\tpasses.strata.some((pass) => writesJudged(pass.stratum)) ? "first, freed" : "first",\n',
				replacement: '\t\t\t"first, freed",\n',
				why: "Every judge moves its transaction's first capture's row out of the slot and makes a head there, as the arm row it inserted, moved and deleted beside the delta row: a transaction of one capture writes the log five times; the property fails."
			}
		]
	}
)
