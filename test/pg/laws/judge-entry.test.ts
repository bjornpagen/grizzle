/**
 * A COMMIT plans what the tables its transaction wrote reach of the rule judge, and nothing else, however many tables
 * the installation judges (physical/ddl/rules.ts addRules): the judge walks the tags its transaction's captures set, and
 * runs only the parts those tables reach, each claiming its own deltas, netted (rules.ts partBody), by a binary search
 * over the tags and the parts due (rules.ts dispatched), so no statement it plans names
 * a delta of a table the transaction never wrote. Before, the judge's one claim deleted the transaction's log rows
 * returning every side the installation judges and aggregated each into a variable of its own, one statement naming
 * every delta: on qti-pie's ledger composition 466 KB of 932 aggregates, planned in 2.2 to 6.1 s at every new session's
 * first COMMIT (edullm's LVC at grizzle 17031b2d), its plan superlinear in the deltas, 0.42 s at 466 and 3.9 to 5.4 s at
 * 932 on PostgreSQL 19, 18 to 24 s at 932 under its advice. And the judge is armed by the transaction's first capture
 * alone, one row of its marker in and out (rules.ts logged), so one arming runs it once: no later capture arms it
 * until the judge has run and set its arm back to the empty text.
 *
 * Each case: one write of a learner's Visit and Answer, under a rule over a query of them the judge holds (Visited), the
 * same at every size, on three installations of 1, 8 and 32 pairs of relations beside them, each pair one containment
 * the judge holds (judge-entry.fixtures.ts), each on a fresh clone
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
 * A fresh session's first COMMIT plans the same statements of the judge, byte for byte, at 1, 8 and 32 pairs of judged
 * tables beside the learner's, none naming a table the write never touched, and the judge runs once for each arming.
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
					'\t\t\t\tcondition: eq(\n\t\t\t\t\tcall("num_nonnulls", [variable(captureNames.armed)]),\n\t\t\t\t\tlit.int(0, types.integer)\n\t\t\t\t),\n',
				replacement:
					'\t\t\t\tcondition: eq(\n\t\t\t\t\tcall("num_nonnulls", [variable(captureNames.armed)]),\n\t\t\t\t\tcall("num_nonnulls", [variable(captureNames.armed)])\n\t\t\t\t),\n',
				why: "Every capture arms the judge again, so a deferred transaction of two captures queues it twice at its COMMIT, the second refused as its arm's nonce is no longer the transaction's; the property fails."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					"\tconst armedCleared = clearedSetting(settingName(settings, judgeSuffixes.armed))\n",
				replacement:
					"\tconst armedCleared = clearedSetting(settingName(settings, judgeSuffixes.tags))\n",
				why: "The judge leaves its arm set, so under IMMEDIATE the transaction's second capture arms nothing and the judge runs once for two captures, the second's rows never judged; the property fails."
			}
		]
	})
