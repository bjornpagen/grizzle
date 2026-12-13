/**
 * A submit, staged, answers within the hot path's budget: 50 ms warm, 250 ms cold (Bjorn, 2026-11-24), in user-mode
 * CPU, its backend's and the client's, never a clock; and a warm submit plans nothing and does the work it measures,
 * its statements, the pages they touch and the rows its COPYs copy, its inputs' exactly. The case is metis's submit's
 * shape, a sitting and its fourteen responses in one call, each response contained in its sitting, judged at COMMIT by
 * a rule over a query of the responses, served by the full world's login: its first submit on each of three brand-new
 * backends counted cold, then twenty on one warm backend counted warm. Every submit's inputs travel by COPY into its
 * stages, the only form a write takes.
 *
 * Oracle: the ruling's budgets over the backend's user-mode CPU (/proc/<pid>/stat utime) and the client's
 * (process.cpuUsage); pg_stat_statements read as the bootstrap superuser, track all and track_planning on, the plans,
 * calls and pages of the clone's statements around each warm submit, none planned, the rest held to the submit's
 * measured work; the session's protocol tap, the rows its COPYs' command tags count; and pg_class, the session's
 * stages, present after a submit.
 */
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	runSubmit,
	submitSituations,
	submitGen
} from "#test/pg/plan-bounds/submit-budget.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A staged submit answers within 50 ms warm and 250 ms cold of user-mode CPU, and does its measured work warm. */
export const aStagedSubmitAnswersWithinTheHotPathBudgetAndDoesItsMeasuredWork = property.exhaust(
	finite(submitGen),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: submitSituations,
		check:
			({ substrate }, c) =>
			(submit) =>
				runSubmit(submit, c).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					),
					bounded
				),
		oracle: {
			kind: "postgresql",
			name: "the hot path's budgets over the backend's and the client's user-mode CPU, pg_stat_statements' calls and pages around each warm submit, and pg_class's stages after a submit"
		},
		box: "a submit of one sitting and fourteen responses under a commit rule, cold on three brand-new backends and warm twenty times on one",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/print.ts",
				original: `(statement.copy)}) \${heapAccess} ON COMMIT DELETE ROWS\``,
				replacement: `(statement.copy)}) \${heapAccess} ON COMMIT DROP\``,
				why: "A stage dropped at every COMMIT: a session stands its stages up once, so the next submit on the session copies into a relation that no longer exists and is not accepted."
			},
			{
				file: "packages/grizzle/src/adapter/apply/run.ts",
				original:
					'\t\t\tsent.push({ statement, part: "staging" })\n\t\t\tstatements.push(copyStatement(step))\n',
				replacement:
					'\t\t\tsent.push({ statement, part: "staging" })\n\t\t\tstatements.push(copyStatement(step))\n\t\t\tsent.push({ statement, part: "staging" })\n\t\t\tstatements.push(copyStatement(step))\n',
				why: "Every stage copied twice: each submit's stages hold its inputs twice over, which the stage reads' DISTINCT absorbs, so every count of its statements and pages stands; the rows its COPYs copied, 30 against its inputs' 15, do not."
			}
		]
	}
)
