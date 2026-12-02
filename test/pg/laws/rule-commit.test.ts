/**
 * A judged transaction writes no catalog row, takes no predicate lock on the judge's log and leaves no row of it past
 * its end, and the log is its owner's alone (physical/ddl/rules.ts addRules): the log is one UNLOGGED table the
 * installation creates, one row of each capture's, linked to the one before it, the transaction's first holding its
 * slot, whose INSERT arms the judge's deferred trigger, and from its second capture its head there, holding the tuple
 * id of the transaction's newest row; the judge claims the transaction's rows by tuple id and deletes them and the
 * slot. Where
 * each session stood up its deltas as temporary tables at its first write, each a pg_class, pg_type, pg_attribute and
 * pg_depend row, a database's connections churned the shared invalidation queue past its end, and every backend that
 * lagged reset its caches and planned every judge and trigger again (METIS-PERFBAR under churn: a start's reads from
 * about 2,000 pages to 12,659, an attempt's judge from 27 to 2,071).
 *
 * Over each unit shape's whole judge and its probed twin of rule-whole.fixtures.ts, a fresh session writes two
 * documents whole and drops one, one transaction each, then writes one again and rolls it back. The whole judge's drop
 * is a data step, its relations closed, whose removals its captures log, counted, and its bracket's judge nets away
 * before its re-check judges it (rule-whole.fixtures.ts bracketOf). Once the judge has run, at SET CONSTRAINTS ALL
 * IMMEDIATE, the log holds no row, the transaction holds no predicate lock on it, after its captures or its judge, and,
 * served, has written no catalog row, its session's first included; after each COMMIT and after the rollback the log
 * holds no row; before the rollback the transaction's one slot reaches each row it logged once, by tuple id; and no role but the judge's definer holds a privilege on it.
 */
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { commitsGen, runCommits } from "#test/pg/laws/rule-commit.fixtures.ts"
import { judgeTemplates } from "#test/pg/laws/rule-whole.fixtures.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A judged transaction writes no catalog row, takes no predicate lock on the judge's log and leaves no row of it, and the
 * log is its owner's alone.
 */
export const aJudgedTransactionWritesNoCatalogRowTakesNoPredicateLockOnTheLogAndLeavesNoRowOfIt =
	property.exhaust(finite(commitsGen), {
		box: "each judge, over each shape, each document dropped",
		needs: Substrate.oneOf(judgeTemplates, Substrate.fresh),
		situations: [
			"a whole judge's log",
			"a probed judge's log",
			"a whole judge's data step, its removals netted away"
		],
		check: (judges, c) => (k) =>
			Effect.gen(function* () {
				const judge = yield* judges[`${k.judge} ${k.shape}`]
				const session = yield* judge.substrate.session({ ...ownerSession(), label: "writer" })
				yield* runCommits(judge.value, session, k, c)
			}).pipe(Effect.scoped),
		oracle: {
			kind: "postgresql",
			name: "the log's rows, its chain by tuple id, the transaction's predicate locks and catalog writes (pg_locks, pg_stat_xact_sys_tables) and the log's grantees: each served write's arm row reaching each of its delta rows once, the log empty after its judge, after each COMMIT and after a rollback, no predicate lock on it, no catalog row written, no grantee but its owner, the judge's definer"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/print.ts",
				original: '\tout.line("BEGIN")\n\tconst statements = out.nested()',
				replacement:
					'\tout.line("BEGIN CREATE TEMPORARY TABLE IF NOT EXISTS __stood (c1 pg_catalog.int4) ON COMMIT PRESERVE ROWS;")\n\tconst statements = out.nested()',
				why: "One stand-up put back: every function of the installation stands a session table up at its session's first call, as each capture stood its deltas up before, so a fresh session's first served write writes catalog rows; the property fails."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					'\t\t\t\t\t\tbinary("||", variable(judgeNames.tids), variable(judgeNames.nettedTids)),\n\t\t\t\t\t\tvariable(judgeNames.slot)\n',
				replacement:
					'\t\t\t\t\t\tbinary("||", variable(judgeNames.tids), variable(judgeNames.nettedTids)),\n\t\t\t\t\t\tvariable(judgeNames.netted)\n',
				why: "The judge leaves the transaction's head, so the log holds it after the judge and after the COMMIT, and a later statement of the transaction logs beside it and arms no judge; the property fails."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					'\t\t\t\t\t\tbinary("||", variable(judgeNames.tids), variable(judgeNames.nettedTids)),\n',
				replacement: "\t\t\t\t\t\tvariable(judgeNames.tids),\n",
				why: "The judge leaves each netted row its nettings logged, so the log holds them after the judge and after the COMMIT; the property fails."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					'\t\t\t\t\t\t\t\t\tand([eq(col("r4", "ctid"), col("r3", "c3")), past(col("r3", "c3"))])\n',
				replacement:
					'\t\t\t\t\t\t\t\t\tand([eq(col("r4", judgeLogColumns.prev), col("r3", "c1")), past(col("r3", "c3"))])\n',
				why: "The claim follows each link the wrong way, from a row to the rows that link to it, so it claims the transaction's newest delta row alone and leaves the rest in the log past its judge and its COMMIT; the property fails."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: 'source: { kind: "values", rows: [[variable(captureNames.head), ...ownValues]] }',
				replacement:
					'source: { kind: "values", rows: [[variable(captureNames.row), ...ownValues]] }',
				why: "A capture's row beside the slot links to none, so the transaction's slot reaches its newest row alone and the claim leaves the rest; the property fails."
			}
		]
	})
