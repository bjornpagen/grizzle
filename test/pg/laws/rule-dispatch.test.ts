/**
 * The rule judge runs a rule's statements only where the transaction wrote a relation they read (physical/ddl/rules.ts
 * addRules): it reads once a run whether each delta holds a row, the transaction's write, and runs each rule's block
 * where a delta its statements read does, a side of olds among them, and a statement over several deltas runs where
 * any of them holds a row. A learner's
 * write so runs the rules over the learner's relations alone, never every content rule's violation query over empty
 * deltas, each planned in the session and run, as edullm's qti.__judge did on every learner COMMIT, ~190 ms steady and
 * 2 to 2.9 s the first in a session (lanes ISOLATION and JUDGESIZE at 29e98c43d). On PostgreSQL 19, over Dispatch
 * (rule-dispatch.fixtures.ts): a package's documents and parts and a learner's visits and answers, each a unit under a
 * rule over a query, a negation of the containing relation (Filed, Sheeted, Visited), each unit open, so each rule is
 * judged by its probes (analysis/theory/unit.ts wholeRule), and a learner's mutable notes under a probed containment into
 * the documents that have a part, Documented, read live. Every statement of the judge is a probe over one delta, so it
 * runs exactly where a selection it reads holds a row, and each rule's block is called exactly where an argument of it
 * holds one: no statement reads a delta its transaction wrote no row of, and no block is entered for nothing.
 *
 * Each case runs one to three transactions in one fresh session, each of one to four writes of one row each, an insert
 * or a delete of a relation, then the judge, by SET CONSTRAINTS ALL IMMEDIATE.
 *
 * Oracle: specification, read from the rows the transaction's captures logged alone, never from the conditions the
 * judge tests: a statement of the judge runs exactly where a selection it reads holds a row, and a rule's block is
 * called exactly where an argument of it holds one, since over selections that hold none a statement reads nothing
 * (README, Rules over queries). A statement holds ACCESS SHARE on every stored table it reads, from its planning until
 * its transaction ends, and nothing else of the transaction reads a stored table, so the tables the transaction holds it
 * on are exactly those of the statements over the selections that hold a row; and the blocks it calls, counted by
 * PostgreSQL (pg_stat_xact_user_functions, track_functions = 'pl'), exactly those an argument of which holds one.
 *
 * Features: a statement run by a side of olds alone, a delta an earlier transaction wrote that holds no row in a later
 * one (a session's steady state), and a transaction whose writes run no statement.
 */
import { property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { quoteIdent } from "#compiler/core/text.ts"
import {
	type DispatchFeature,
	dispatchTemplate,
	runWrites,
	writesGen
} from "#test/pg/laws/rule-dispatch.fixtures.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/**
 * The judge runs exactly the statements of the rules and the upkeeps over the deltas a transaction's writes hold rows
 * of.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const theRuleJudgeRunsExactlyTheRulesOverTheRelationsATransactionWrote = property.explore(
	writesGen,
	{
		needs: { dispatch: Substrate.fresh(dispatchTemplate) },
		situations: [
			"a statement run by a side of olds alone",
			"a delta an earlier transaction wrote, holding no row in a later one",
			"a transaction whose writes run no statement"
		] satisfies ReadonlyArray<DispatchFeature>,
		check:
			({ dispatch }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { substrate, value } = yield* dispatch
					// The owner role is the cluster's, every case on it shares it, so the grant stands, never revoked: one
					// case's revoke would refuse the SET of another running beside it.
					yield* substrate.superuser(
						`GRANT SET ON PARAMETER track_functions TO ${quoteIdent(substrate.owner.role)}`
					)
					const session = yield* substrate.session({ ...ownerSession(), label: "dispatch" })
					yield* runWrites(value, substrate.admin, session, drawn, c)
				}).pipe(Effect.scoped),
		oracle: {
			kind: "specification",
			name: "a statement of the judge runs exactly where a selection it reads holds a row, and a rule's block is called exactly where an argument of it holds one, read from the rows the captures logged: the stored tables the transaction holds ACCESS SHARE on are those of the statements that run, and the blocks PostgreSQL counts it calling those"
		},
		kept: [
			{
				token: ReplayToken(
					"test/pg/laws/rule-dispatch.test.ts#theRuleJudgeRunsExactlyTheRulesOverTheRelationsATransactionWrote:7.0:1.1.0"
				),
				reason:
					"a document inserted alone: Documented's upkeep, a monotone delta form, ran its removal's DELETE and INSERT at the units of Doc's and Part's empty sides of olds beside its gain, in one call, the DELETE's seek holding ACCESS SHARE on Documented's table to COMMIT (the merged tree's red at b69e328a6)",
				since: "2026-11-26"
			}
		],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: "\tconst any = anyHolds(mapNonEmpty(judged.params, (p) => p.variable))\n",
				replacement: "\tconst any = lit.bool(true)\n",
				why: "Every block of a part is called whatever the transaction wrote of its deltas, as before the dispatch: a write of a package's parts enters Visited's block over the learner's empty deltas; the property fails by the blocks the transaction calls."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					"\t\t\t\t\t\tcondition: anyHolds(\n\t\t\t\t\t\t\tmapNonEmpty(\n\t\t\t\t\t\t\t\t[\n\t\t\t\t\t\t\t\t\tdefined(taken,",
				replacement:
					"\t\t\t\t\t\tcondition: lit.bool(true) ?? anyHolds(\n\t\t\t\t\t\t\tmapNonEmpty(\n\t\t\t\t\t\t\t\t[\n\t\t\t\t\t\t\t\t\tdefined(taken,",
				why: "A probed rule's block runs every arm once called, whatever side the transaction wrote: an inserted sheet runs Sheeted's probe of Doc's losses over its empty side, planned and its sheets' table locked; the property fails."
			}
		]
	}
)
