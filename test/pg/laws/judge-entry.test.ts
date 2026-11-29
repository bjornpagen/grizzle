/**
 * A COMMIT plans what the tables its transaction wrote reach of the rule judge, and nothing else, however many tables
 * the installation judges (physical/ddl/rules.ts addRules): the judge walks the rows its transaction logged, each with
 * its table's tag, and runs only the parts those tables reach, each claiming its own deltas from the log (rules.ts
 * partBody), by a binary search over the tags and the parts due (rules.ts dispatched), so no statement it plans names
 * a delta of a table the transaction never wrote. Before, the judge's one claim deleted the transaction's log rows
 * returning every side the installation judges and aggregated each into a variable of its own, one statement naming
 * every delta: on qti-pie's ledger composition 466 KB of 932 aggregates, planned in 2.2 to 6.1 s at every new session's
 * first COMMIT (edullm's LVC at grizzle 17031b2d), its plan superlinear in the deltas, 0.42 s at 466 and 3.9 to 5.4 s at
 * 932 on PostgreSQL 19, 18 to 24 s at 932 under its advice. And the judge is armed once its arming capture has logged
 * its row (rules.ts firstMove), so one arming runs it once: an arm that fired on its INSERT ran the IMMEDIATE judge
 * inside each capture's read of the arm, before its row was logged, which claimed nothing, and again after (REDS7's
 * trace of the delta-bound case 33).
 *
 * Each case: one write of a learner's Visit and Answer, the same at every size, on three installations of 1, 8 and 32
 * pairs of relations beside them, each pair one rule over a query (judge-entry.fixtures.ts), each on a fresh clone
 * whose sessions count their plans and their functions' calls, measured on a fresh session: its first COMMIT's plans,
 * then the judge's runs under SET CONSTRAINTS ALL IMMEDIATE and deferred.
 *
 * Oracle: PostgreSQL's pg_stat_statements, track all, the statements planned below the client's own at the session's
 * first COMMIT, by query id and normalized text, each size's the same in number and bytes and none naming a relation of
 * a pair; and pg_stat_xact_user_functions, the judge's calls in each transaction, one for each capture under IMMEDIATE
 * and one for the transaction deferred.
 *
 * Features: a write of two tables in three statements, two of them captures, of one table's insert, and of one table's
 * delete.
 */
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	entryTemplates,
	runEntry,
	type Write,
	writeGen,
	writes
} from "#test/pg/laws/judge-entry.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A fresh session's first COMMIT plans the same statements of the judge, byte for byte, at 4, 18 and 66 judged tables,
 * none naming a table the write never touched, and the judge runs once for each arming.
 */
export const aCommitPlansWhatItsWrittenTablesReachOfTheJudgeHoweverManyTablesItJudges =
	property.exhaust(finite(writeGen), {
		needs: {
			small: Substrate.fresh(entryTemplates.small),
			medium: Substrate.fresh(entryTemplates.medium),
			large: Substrate.fresh(entryTemplates.large)
		},
		situations: [...writes] satisfies ReadonlyArray<Write>,
		check:
			({ small, medium, large }, c) =>
			(write) =>
				Effect.gen(function* () {
					const [s, m, l] = yield* Effect.all([small, medium, large])
					yield* runEntry(
						[
							{ size: 1, substrate: s.substrate, installed: s.value },
							{ size: 8, substrate: m.substrate, installed: m.value },
							{ size: 32, substrate: l.substrate, installed: l.value }
						],
						write,
						c
					)
				}).pipe(Effect.scoped),
		oracle: {
			kind: "postgresql",
			name: "pg_stat_statements' statements planned below the client's own at a fresh session's first COMMIT, the same in number and bytes at every size and none naming a relation of a pair; pg_stat_xact_user_functions' calls of the judge, one per capture under IMMEDIATE and one per transaction deferred"
		},
		box: "a learner's write of Visit and Answer, an insert of a visit and two answers, an insert of an answer, a delete of an answer, on installations of 1, 8 and 32 pairs of relations beside them, each pair a rule over a query",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: "\t\tconst due = partsByTag.get(tag) ?? []\n",
				replacement: "\t\tconst due = [...parts.keys()]\n",
				why: "Every walked tag marks every part due, as the judge's one claim of every side ran every part's statements over each COMMIT: a write of Visit plans the pairs' parts and claims, each naming a pair's delta, and more of them at every size; the property fails."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					'\t\t\t\t\t\tevents: [{ kind: "update", columns: [judgeLogColumns.last] }],\n\t\t\t\t\t\twhen: firstMove,\n',
				replacement: '\t\t\t\t\t\tevents: [{ kind: "insert" }],\n\t\t\t\t\t\twhen: undefined,\n',
				why: "The arm fires the judge on its INSERT, as before: under SET CONSTRAINTS ALL IMMEDIATE the capture's read of the arm runs the judge before its row is logged, and its move of the head makes the arm again and runs it a second time, two runs for each capture; the property fails."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: "\t\t\t\t\t\twhen: firstMove,\n",
				replacement: "\t\t\t\t\t\twhen: undefined,\n",
				why: "Every move of the arm's head queues the judge, so a deferred transaction of two captures runs it twice at its COMMIT, the second over nothing; the property fails."
			}
		]
	})
