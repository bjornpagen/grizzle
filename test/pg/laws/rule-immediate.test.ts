/**
 * A rule's judge reads every row a transaction writes, after SET CONSTRAINTS ALL IMMEDIATE as at COMMIT
 * (physical/ddl/rules.ts logged, claimed): a capture inserts one row of the installation's delta log, linked to its
 * transaction's newest, and moves the transaction's arm row to it, inserting the arm where none stands, whose INSERT
 * fires the judge; the judge claims the rows the arm leads back to, deleting them, and deletes the arm, so a later
 * statement's capture inserts it again. After SET CONSTRAINTS ALL IMMEDIATE that trigger fires at the end of the arm's
 * INSERT, inside the capture, and the capture's last INSERT of the arm, its delta row standing, fires the judge that
 * claims it: each statement's rows are judged at the statement, and at COMMIT deferred.
 *
 * Over each unit shape's whole judge of rule-whole.fixtures.ts, a document stored whole, then one statement in a
 * transaction of its own, deferred or after SET CONSTRAINTS ALL IMMEDIATE: a lawful document, one that breaks One type
 * (a key), or a delete that breaks Expressed (a containment). The breaking insert is refused by its rule's SQLSTATE, at
 * COMMIT deferred and at its statement immediate. The delete removes a closed relation's row, a data step's, inside the
 * bracket a migration's runner sends (data-step.ts dataStepOf): the judge reads none of a closed relation's removed
 * rows, so it passes its statement in either mode and the bracket's re-check refuses it under Expressed's law (23000).
 * The lawful one commits; after each transaction the judge's log holds no row, its arm's or its delta log's.
 */
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { immediateGen, runImmediate } from "#test/pg/laws/rule-immediate.fixtures.ts"
import { judgeTemplates } from "#test/pg/laws/rule-whole.fixtures.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/**
 * Every served write is judged in its transaction, at its statement after SET CONSTRAINTS ALL IMMEDIATE and at COMMIT
 * before it, a data step's breaking delete by its bracket's re-check in either mode, and no row of the judge's log
 * outlives the transaction that wrote it.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const everyWriteIsJudgedInItsTransactionAtItsStatementAfterSetConstraintsAllImmediate =
	property.explore(immediateGen, {
		needs: Substrate.oneOf(judgeTemplates, Substrate.fresh),
		situations: [
			"a lawful write committed",
			"a breaking insert refused at COMMIT",
			"a breaking insert refused at its statement",
			"a breaking delete refused by its bracket's re-check, deferred",
			"a breaking delete refused by its bracket's re-check, immediate"
		],
		check: (judges, c) => (k) =>
			Effect.gen(function* () {
				const judge = yield* judges[`whole ${k.shape}`]
				const session = yield* judge.substrate.session({ ...ownerSession(), label: "writer" })
				yield* runImmediate(judge.value, session, k, c)
			}).pipe(Effect.scoped),
		oracle: {
			kind: "postgresql",
			name: "each transaction's refusal and its SQLSTATE, against the rule its write breaks, and the judge's log after it: a breaking insert refused at its statement immediate and at COMMIT deferred, a breaking delete by its bracket's re-check under Expressed's law, a lawful one committed, and no row of the arm or the delta log left"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					'source: { kind: "values", rows: [[thisTransaction, variable(captureNames.row)]] }',
				replacement:
					'source: { kind: "values", rows: [[thisTransaction, variable(captureNames.head)]] }',
				why: "A capture leaves the arm's head where it read it, so the judge its arm row fires claims none of the statement's rows: a breaking insert runs past its statement and commits."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: "\t\tarmDeleted(log),\n",
				replacement: "",
				why: "The judge leaves the transaction's arm row: it stands in the judge's log past the COMMIT of the transaction that wrote it, where the next statement of that transaction would find it standing and fire no judge."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					'\t\t\t\t\t{\n\t\t\t\t\t\tkind: "createConstraintTrigger",\n\t\t\t\t\t\tname: identifierOf(identity.ruleJudge()),\n\t\t\t\t\t\ttable: log.arm,\n\t\t\t\t\t\tevents: [{ kind: "update", columns: [judgeLogColumns.last] }],\n\t\t\t\t\t\twhen: firstMove,\n\t\t\t\t\t\tfunction: objectName(b.schema, b.name(identity.ruleJudge()))\n\t\t\t\t\t}\n',
				replacement: "",
				why: "The arm stands without its trigger: no judge fires, so a breaking insert commits, deferred and immediate alike."
			}
		]
	})
