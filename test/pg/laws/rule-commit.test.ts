/**
 * A judged transaction writes no catalog row, takes no predicate lock on the judge's marker, leaves no row of it and no
 * value in the judge's settings past the judge, and the marker and the settings' names are their owner's alone
 * (physical/ddl/rules.ts addRules): each capture appends its rows to its sides' transaction-local settings, named under
 * the installation's prefix, which only the judge's definer may compute from its secret, and the transaction's first capture arms the
 * judge, one row of the marker inserted and deleted by its tuple id, whose INSERT queues the marker's deferred trigger;
 * the judge reads the settings and sets each back to the empty text. Where each session stood up its deltas as
 * temporary tables at its first write, each a pg_class, pg_type, pg_attribute and pg_depend row, a database's
 * connections churned the shared invalidation queue past its end, and every backend that lagged reset its caches and
 * planned every judge and trigger again (METIS-PERFBAR under churn: a start's reads from about 2,000 pages to 12,659, an
 * attempt's judge from 27 to 2,071).
 *
 * Over each unit shape's whole judge and its probed twin of rule-whole.fixtures.ts, a fresh session writes two
 * documents whole and drops one, one transaction each, then writes one again and rolls it back. The whole judge's drop
 * is a data step, its relations closed, whose removals its captures set, counted, and its bracket's judge nets away
 * before its re-check judges it (rule-whole.fixtures.ts bracketOf). Once the judge has run, at SET CONSTRAINTS ALL
 * IMMEDIATE, the marker holds no row and the judge's settings no value, the transaction holds no predicate lock on the
 * marker, after its captures or its judge, and, served, has written no catalog row, its session's first included;
 * after each COMMIT and after the rollback the same; before the rollback the transaction's arm left the marker no row
 * and its settings hold its nonce and its tags; and no role but the judge's definer holds a privilege on the marker or
 * may read the secret.
 *
 * And a transaction that resets the judge's settings before its COMMIT, by RESET ALL after a write or between two, is
 * refused at its COMMIT, SQLSTATE 55000, never judged over less than it wrote: the marker's trigger finds its row's
 * nonce no longer the transaction's armed setting.
 */
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	commitsGen,
	type ResetFeature,
	resettingGen,
	runCommits,
	runResetting
} from "#test/pg/laws/rule-commit.fixtures.ts"
import { judgeTemplates } from "#test/pg/laws/rule-whole.fixtures.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A judged transaction writes no catalog row, takes no predicate lock on the judge's marker and leaves no row of it nor
 * any value of the judge's settings, and the marker and the secret are their owner's alone.
 */
export const aJudgedTransactionWritesNoCatalogRowTakesNoPredicateLockOnTheMarkerAndLeavesNoRowOfItNorSetting =
	property.exhaust(finite(commitsGen), {
		box: "each judge, over each shape, each document dropped",
		needs: Substrate.oneOf(judgeTemplates, Substrate.fresh),
		situations: [
			"a whole judge's marker",
			"a probed judge's marker",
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
			name: "the marker's rows, the judge's settings, the transaction's predicate locks and catalog writes (pg_locks, pg_stat_xact_sys_tables), the marker's grantees and the secret's: each served write's arm leaving the marker no row and its nonce and tags set, the marker empty and every setting empty after its judge, after each COMMIT and after a rollback, no predicate lock on it, no catalog row written, no grantee but their owner, the judge's definer"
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
					"\tconst armedCleared = clearedSetting(settingName(settings, judgeSuffixes.armed))\n",
				replacement:
					"\tconst armedCleared = clearedSetting(settingName(settings, judgeSuffixes.tags))\n",
				why: "The judge leaves its arm set: the armed setting holds its nonce past the judge, and a later statement of the transaction arms no judge; the property fails."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					'\t\t\t\t\t\t[tableStems.count, ""],\n\t\t\t\t\t\t[tableStems.netted, sideMarks.added],\n\t\t\t\t\t\t[tableStems.netted, sideMarks.removed]\n',
				replacement: '\t\t\t\t\t\t[tableStems.count, ""]\n',
				why: "The judge leaves each netted setting its nettings set, so they hold their rows past the judge; the property fails."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: '\t\t\twhere: [eq(col("r1", "ctid"), variable(captureNames.at))],\n',
				replacement: "\t\t\t\t\t\t\twhere: [lit.bool(false)],\n",
				why: "The arm keeps its row of the marker: the marker holds it past the judge and the COMMIT; the property fails."
			}
		]
	})

/**
 * A transaction that resets the judge's settings before its COMMIT, after a write or between two, is refused at its
 * COMMIT, 55000, never judged over less than it wrote.
 */
export const aTransactionThatResetsTheJudgesSettingsBeforeItsCommitIsRefused = property.exhaust(
	finite(resettingGen),
	{
		box: "each judge, over each shape, a RESET ALL between two writes or after the last",
		needs: Substrate.oneOf(judgeTemplates, Substrate.fresh),
		situations: [
			"between two writes",
			"after the last write"
		] satisfies ReadonlyArray<ResetFeature>,
		check: (judges, c) => (k) =>
			Effect.gen(function* () {
				const judge = yield* judges[`${k.judge} ${k.shape}`]
				const session = yield* judge.substrate.session({ ...ownerSession(), label: "resetting" })
				yield* runResetting(judge.value, session, k, c)
			}).pipe(Effect.scoped),
		oracle: {
			kind: "postgresql",
			name: "the COMMIT's refusal and its SQLSTATE: 55000 wherever a RESET ALL stands between a write and its COMMIT, and no row of the marker left"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: "\t\tarmedHeld(settings),\n",
				replacement: "",
				why: "The judge reads no nonce: after a reset it judges the transaction over the settings the reset emptied, or the second arm's alone, and commits a write it never read; the property fails."
			}
		]
	}
)
