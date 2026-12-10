/**
 * A rule's judge reads every row a transaction writes, after SET CONSTRAINTS ALL IMMEDIATE as at COMMIT
 * (physical/ddl/rules.ts logged): each capture appends its rows to its sides' transaction-local settings and its table's
 * tag to the tags', and the transaction's first capture arms the judge, one row of the installation's marker inserted
 * and deleted by its tuple id, whose INSERT queues the marker's deferred trigger, the judge, which reads every tag and
 * side the captures set since it last ran and leaves each setting empty, so a later statement's capture arms it again.
 * After SET CONSTRAINTS ALL IMMEDIATE that trigger fires at the end of the arm's INSERT, inside the capture, its rows
 * set: each statement's rows are judged at the statement, and at COMMIT deferred.
 *
 * Over each unit shape's whole judge of rule-whole.fixtures.ts, a document stored whole, then one statement in a
 * transaction of its own, deferred or after SET CONSTRAINTS ALL IMMEDIATE: a lawful document, one that breaks One type
 * (a key), or a delete that breaks Expressed (a containment). The breaking insert is refused by its rule's SQLSTATE, at
 * COMMIT deferred and at its statement immediate. The delete removes a closed relation's row, a data step's, inside the
 * bracket a migration's runner sends (data-step.ts dataStepOf): the judge reads none of a closed relation's removed
 * rows, so it passes its statement in either mode and the bracket's re-check refuses it under Expressed's law (23000).
 * The lawful one commits; after each transaction the judge's marker holds no row.
 */
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { immediateGen, runImmediate } from "#test/pg/laws/rule-immediate.fixtures.ts"
import { judgeTemplates } from "#test/pg/laws/rule-whole.fixtures.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/**
 * Every served write is judged in its transaction, at its statement after SET CONSTRAINTS ALL IMMEDIATE and at COMMIT
 * before it, a data step's breaking delete by its bracket's re-check in either mode, and no row of the judge's marker
 * outlives the transaction that wrote it.
 */
export const everyWriteIsJudgedInItsTransactionAtItsStatementAfterSetConstraintsAllImmediate =
	property.exhaust(finite(immediateGen), {
		box: "each shape, under each constraint mode, each write",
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
			name: "each transaction's refusal and its SQLSTATE, against the rule its write breaks, and the judge's marker after it: a breaking insert refused at its statement immediate and at COMMIT deferred, a breaking delete by its bracket's re-check under Expressed's law, a lawful one committed, and no row of the marker left"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					'\t\t\t\tcondition: eq(\n\t\t\t\t\tcall("num_nonnulls", [variable(captureNames.armed)]),\n\t\t\t\t\tlit.int(0, types.integer)\n\t\t\t\t),\n',
				replacement:
					'\t\t\t\tcondition: eq(\n\t\t\t\t\tcall("num_nonnulls", [variable(captureNames.armed)]),\n\t\t\t\t\tlit.int(1, types.integer)\n\t\t\t\t),\n',
				why: "A capture arms the judge only where the transaction's arm is already set, so the first capture arms nothing and no judge runs: a breaking insert commits, deferred and immediate alike."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: '\t\t\t\t\t\t\twhere: [eq(col("r1", "ctid"), variable(captureNames.at))],\n',
				replacement: "\t\t\t\t\t\t\twhere: [lit.bool(false)],\n",
				why: "The arm keeps its row of the marker: it stands past the COMMIT of the transaction that wrote it."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					'\t\t\t\t{\n\t\t\t\t\tkind: "createConstraintTrigger",\n\t\t\t\t\tname: identifierOf(identity.ruleJudge()),\n\t\t\t\t\ttable: marker,\n\t\t\t\t\tevents: [{ kind: "insert" }],\n\t\t\t\t\twhen: [],\n\t\t\t\t\tfunction: objectName(b.schema, b.name(identity.ruleJudge()))\n\t\t\t\t}\n',
				replacement: "",
				why: "The marker stands without its trigger: no judge fires, so a breaking insert commits, deferred and immediate alike."
			}
		]
	})
