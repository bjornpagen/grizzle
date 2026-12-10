/**
 * A rule capture costs its own rows' text and writes no row of any table but the judge's marker's one, at its
 * transaction's arm (physical/ddl/rules.ts logged): each capture appends its statement's rows of each side it sets to
 * that side's transaction-local setting and its table's tag to the tags', and only the transaction's first capture
 * arms the judge, one row of the marker inserted and deleted again by its tuple id, whose INSERT queues the marker's
 * deferred trigger. So a transaction of s statements of n rows each writes the judge's bookkeeping one row in and out,
 * whatever s and n are, where a global log of a row per capture, chained by tuple id under a unique slot, cost each
 * capture its rows, a slot's B-tree descents and an ON CONFLICT, and the judge their deletion (N-PM-LOAD: 56% of a
 * beacon's function time).
 *
 * On PostgreSQL 19, over rule-delta-reads.fixtures.ts's installation: each case's transaction runs one, eight or 64
 * INSERTs of T, each of 1 to 16 rows of the judged kinds, then the judge, by SET CONSTRAINTS ALL IMMEDIATE.
 *
 * Oracle: the transaction's table statistics (pg_stat_xact_user_tables) and the judge's settings: before the judge,
 * T's rows and the marker's one row in and out, no row of any other table, and T's sides' settings holding each row the
 * statements wrote once; after it, nothing more written and every setting empty.
 *
 * And two SERIALIZABLE writers of documents of their own, interleaved, both commit, in either order: no statement of a
 * capture or of the judge takes a predicate lock that the other writer's arm conflicts with (rule-log.fixtures.ts
 * runTwoWriters).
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
 * A transaction's captures write no row of any table but the marker's one, in and out at its first capture's arm alone,
 * their sides' settings holding each written row once, and the judge writes none and leaves every setting empty.
 */
export const aTransactionsCapturesWriteNoTableButOneRowOfTheMarkerAtTheirArmAndTheirSettingsHoldEachRowOnce =
	property.exhaust(finite(loggingGen), {
		box: "each count of statements, writing 1 to 16 rows",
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
			name: "the transaction's table statistics (pg_stat_xact_user_tables) and the judge's settings: T's rows and the marker's one row in and out, no other table's row, each written row once in its side's setting; after the judge nothing more written but the stored relations its upkeeps keep, and every setting empty"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					'\t\t\t\tcondition: eq(\n\t\t\t\t\tcall("num_nonnulls", [variable(captureNames.armed)]),\n\t\t\t\t\tlit.int(0, types.integer)\n\t\t\t\t),\n',
				replacement:
					'\t\t\t\tcondition: eq(\n\t\t\t\t\tcall("num_nonnulls", [variable(captureNames.armed)]),\n\t\t\t\t\tcall("num_nonnulls", [variable(captureNames.armed)])\n\t\t\t\t),\n',
				why: "Every capture arms the judge again, one row of the marker in and out for each statement and a judge queued for each: past the first statement the marker holds a row per capture; the property fails."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: '\t\t\t\t\t\t\twhere: [eq(col("r1", "ctid"), variable(captureNames.at))],\n',
				replacement: "\t\t\t\t\t\t\twhere: [lit.bool(false)],\n",
				why: "The arm keeps its row of the marker, a table that grows a row each transaction, as a log of the judge's did: the transaction leaves a row of a table but its own; the property fails."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					"\t\t\t\t\t\t\t\tdeltaArrayType(schema, side.delta),\n\t\t\t\t\t\t\t\tvariable(side.delta.name)\n",
				replacement:
					'\t\t\t\t\t\t\t\tdeltaArrayType(schema, side.delta),\n\t\t\t\t\t\t\t\tbinary("||", variable(side.delta.name), variable(side.delta.name))\n',
				why: "Each capture appends its rows to themselves before it sets them: T's sides' settings hold each written row twice; the property fails."
			}
		]
	})

/**
 * Two SERIALIZABLE writers of documents of their own commit both, whichever commits first: no statement of a capture or
 * of the judge reads the marker under a predicate lock the other's arm conflicts with.
 */
export const twoSerializableWritersOfDocumentsOfTheirOwnBothCommitTheirArmsReadingTheMarkerUnderNoPredicateLock =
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
				original: '\t\t\t\t\t\t\twhere: [eq(col("r1", "ctid"), variable(captureNames.at))],\n',
				replacement:
					'\t\t\t\t\t\t\twhere: [eq(col("r1", judgeMarkerColumn), variable(captureNames.armed))],\n',
				why: "The arm deletes its row by its nonce, which no index holds, so PostgreSQL scans the marker under a predicate lock on the whole relation, which the other writer's arm writes into: one of the two fails 40001; the property fails."
			}
		]
	})

/**
 * A transaction of one capture enters the judge at its bound, the same at any history: it writes the marker twice, its
 * arm's row in and out, and reads of the marker's heap what a fresh marker's transaction reads, past it at most the free
 * space map's descent (rule-log.fixtures.ts runEntry), at one, ten and a hundred rows, on a fresh marker and after ten
 * thousand transactions.
 */
export const aTransactionOfOneCaptureEntersTheJudgeAtItsBoundAtAnyHistory = property.exhaust(
	finite(entryGen),
	{
		needs: { selection: Substrate.fresh(selectionTemplate) },
		situations: [
			"a fresh marker",
			"a marker of ten thousand transactions"
		] satisfies ReadonlyArray<EntryFeature>,
		check:
			({ selection }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { substrate, value } = yield* selection
					const session = yield* substrate.session({ ...ownerSession(), label: "entry" })
					yield* runEntry(value, session, drawn, c)
				}).pipe(Effect.scoped),
		oracle: {
			kind: "postgresql",
			name: "the transaction's table statistics of the judge's marker (pg_stat_get_xact_blocks_fetched, pg_stat_xact_user_tables): two writes, the heap within the fresh marker's pages and the free space map's descent"
		},
		box: "one transaction of one INSERT of 1, 10 or 100 rows of T, on a fresh marker and after ten thousand transactions of one row",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: '\t\t\t\t\t\t\twhere: [eq(col("r1", "ctid"), variable(captureNames.at))],\n',
				replacement:
					'\t\t\t\t\t\t\twhere: [eq(col("r1", judgeMarkerColumn), variable(captureNames.armed))],\n',
				why: "The arm deletes its row by its nonce, which no index holds, so its DELETE scans every page of the marker, its dead rows of ten thousand transactions among them: the aged transaction reads past the fresh one's pages and the free space map's descent; the property fails."
			}
		]
	}
)
