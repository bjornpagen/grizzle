/**
 * A rule's judge reads every row a transaction writes, at COMMIT or at a checkpoint, never part of a statement's
 * (physical/ddl/rules.ts logged, judgeRun): each capture appends its rows to its sides' transaction-local settings and
 * its table's tag to the tags', and the transaction's first capture arms the judge, one row of the installation's marker
 * inserted and deleted by its tuple id, whose INSERT queues the marker's deferred trigger, the judge, which reads every
 * tag and side the captures set since it last ran and leaves each setting empty, so a later statement's capture arms it
 * again. Under a standing SET CONSTRAINTS ALL IMMEDIATE that trigger fires at the end of the arm's own INSERT, inside
 * the statement's first capture, before its other captures ran: there the judge judges nothing, defers its own
 * constraint and queues its event again, so it runs at COMMIT over every capture. A SET CONSTRAINTS ALL IMMEDIATE
 * between statements, a checkpoint, fires it at once over every capture so far.
 *
 * Over each unit shape's sealed judge of rule-whole.fixtures.ts, a document stored whole, then one statement in a
 * transaction of its own, deferred, under a standing SET CONSTRAINTS ALL IMMEDIATE, or followed by a checkpoint: a
 * lawful document, one that breaks One type (a key), or a delete that breaks Expressed (a containment), the document's
 * two tables written by one statement in either order, so either one's capture runs first. The breaking insert is
 * refused by its rule's SQLSTATE at its checkpoint, else at COMMIT. The delete removes a closed relation's row, a data
 * step's, inside the bracket a migration's runner sends (data-step.ts dataStepOf): the judge reads none of a closed
 * relation's removed rows, so it passes in every mode and the bracket's re-check refuses it under Expressed's law
 * (23000). The lawful one commits in every mode and order; after each transaction the judge's marker holds no row.
 */
import { finite } from "@bjornpagen/testing/gen"
import { property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type ImmediateFeature,
	immediateGen,
	runImmediate
} from "#test/pg/laws/rule-immediate.fixtures.ts"
import { judgeTemplates } from "#test/pg/laws/rule-whole.fixtures.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/**
 * Every write is judged in its transaction over every capture of its statement, at its checkpoint or at COMMIT, a lawful
 * statement of two tables committed in either order under a standing SET CONSTRAINTS ALL IMMEDIATE, a data step's
 * breaking delete refused by its bracket's re-check in every mode, and no row of the judge's marker outlives the
 * transaction that wrote it.
 */
export const everyWriteIsJudgedInItsTransactionAtItsStatementAfterSetConstraintsAllImmediate =
	property.exhaust(finite(immediateGen), {
		box: "each shape, under each constraint mode, each write, its two tables in either order",
		needs: Substrate.oneOf(judgeTemplates, Substrate.fresh),
		situations: [
			"a lawful write committed",
			"a lawful two-table statement committed under a standing SET CONSTRAINTS ALL IMMEDIATE, either order",
			"a breaking insert refused at COMMIT",
			"a breaking insert refused at COMMIT under a standing SET CONSTRAINTS ALL IMMEDIATE",
			"a breaking insert refused at its checkpoint",
			"a breaking delete refused by its bracket's re-check"
		] satisfies ReadonlyArray<ImmediateFeature>,
		check: (judges, c) => (k) =>
			Effect.gen(function* () {
				const judge = yield* judges[`sealed ${k.shape}`]
				const session = yield* judge.substrate.session({ ...ownerSession(), label: "writer" })
				yield* runImmediate(judge.value, session, k, c)
			}).pipe(Effect.scoped),
		oracle: {
			kind: "postgresql",
			name: "each transaction's refusal and its SQLSTATE, against the rule its write breaks, and the judge's marker after it: a breaking insert refused at its checkpoint, else at COMMIT, a breaking delete by its bracket's re-check under Expressed's law, a lawful one committed in every mode and order, and no row of the marker left"
		},
		kept: [
			{
				token: ReplayToken(
					"test/pg/laws/rule-immediate.test.ts#everyWriteIsJudgedInItsTransactionAtItsStatementAfterSetConstraintsAllImmediate:-:0.1.1.0"
				),
				reason:
					"one key, a breaking insert of a document's two tables in one statement under a standing SET CONSTRAINTS ALL IMMEDIATE: the judge fired at the end of the statement's first capture, before Expr's ran, and refused at the statement over Node's rows alone, where it is judged at COMMIT over both",
				since: "2026-12-11"
			}
		],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					'\t\t\t\tcondition: eq(\n\t\t\t\t\tcall("num_nonnulls", [variable(captureNames.armed)]),\n\t\t\t\t\tlit.int(0, types.integer)\n\t\t\t\t),\n',
				replacement:
					'\t\t\t\tcondition: eq(\n\t\t\t\t\tcall("num_nonnulls", [variable(captureNames.armed)]),\n\t\t\t\t\tlit.int(1, types.integer)\n\t\t\t\t),\n',
				why: "A capture arms the judge only where the transaction's arm is already set, so the first capture arms nothing and no judge runs: a breaking insert commits in every mode."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: '\t\t\twhere: [eq(col("r1", "ctid"), variable(captureNames.at))],\n',
				replacement: "\t\t\t\t\t\t\twhere: [lit.bool(false)],\n",
				why: "The arm keeps its row of the marker: it stands past the COMMIT of the transaction that wrote it."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					'\t\t\t\t{\n\t\t\t\t\tkind: "createConstraintTrigger",\n\t\t\t\t\tname: judgeTrigger,\n\t\t\t\t\ttable: marker,\n\t\t\t\t\tevents: [{ kind: "insert" }],\n\t\t\t\t\twhen: [],\n\t\t\t\t\tfunction: objectName(b.schema, b.name(identity.ruleJudge()))\n\t\t\t\t}\n',
				replacement: "",
				why: "The marker stands without its trigger: no judge fires, so a breaking insert commits in every mode."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					'\t\t\t\tcondition: gt(call("pg_trigger_depth", []), lit.int(1, types.integer)),\n',
				replacement: "\t\t\t\tcondition: lit.bool(false),\n",
				why: "The judge judges where it fires nested inside a capture: under a standing SET CONSTRAINTS ALL IMMEDIATE it runs at the end of the statement's first capture, over that table alone, and refuses a lawful document whose Node is captured before its Expr."
			}
		]
	})
