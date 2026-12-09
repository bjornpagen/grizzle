/**
 * Print once (sql/print-once.ts): a statement's text states a CTE only where PostgreSQL plans it as one. A CTE the
 * statement reads exactly once, that is not MATERIALIZED, not recursive's and calls no VOLATILE function, and one
 * marked NOT MATERIALIZED at every reference however many read it, PostgreSQL inlines by a walk of the whole statement
 * per CTE (subselect.c SS_process_ctes); the printer prints it in place, as the derived table that inlining makes, and
 * every other CTE stays one. A statement holding such a CTE is refused as an internal compiler error.
 *
 * Each case draws one to four CTEs, each plain, MATERIALIZED, NOT MATERIALIZED or calling a VOLATILE function, each
 * read by none, one or two references of the body, the CTE after it reading it once or not, under a WITH that is
 * recursive or not.
 *
 * Oracle: the statement built a second way, each CTE PostgreSQL would inline written in place by hand, printed; and
 * the invariant read off the shape.
 *
 * Features: a CTE printed in place, a chain of them, and each reason a CTE read once stays one or is read twice.
 *
 * Budget: a printed statement printed again under another identity, as the binding hands back the printed form it binds
 * (sql/bind.ts bindStatement, then sql/print.ts commandsOf), is left as it is by every step, which is itself the proof
 * of both invariants, so neither assertion walks it again and the pull-up reads its queries' clauses in one walk
 * (sql/pull-up.ts clausesBy): V8's call counts (test/support/kernel/calls.ts). On metis's suite generate at 7235ddbb printedOnce allocated
 * 17.4 GiB of its 193, its two assertions 5.4 of them, mostly over bound statements printed again.
 */

import { assert } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { assertPrintedOnce, printedOnce } from "#compiler/sql/print-once.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { assertScoped } from "#compiler/sql/scope.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import {
	featuresOf,
	inPlace,
	type PrintOnceFeature,
	printedByHand,
	printOnceFeatures,
	type StatementShape,
	statementGen,
	statementOf
} from "#test/support/unit/sql/print-once.fixtures.ts"

/** Exactly the CTEs PostgreSQL would inline are printed in place, and a statement holding one is refused. */
export const everyCteAStatementReadsOnceIsPrintedInPlaceExactlyWherePostgreSQLWouldInlineIt =
	property.explore(statementGen, {
		needs: {},
		situations: printOnceFeatures,
		check: (_, k: Case<PrintOnceFeature>) => (shape: StatementShape) =>
			Effect.sync(() => {
				for (const feature of featuresOf(shape)) {
					k.note(feature)
				}
				const statement = statementOf(shape)
				assert.equal(
					printStatement(statement),
					printStatement(printedByHand(shape)),
					`${Formatter.format(shape)}: each CTE PostgreSQL would inline printed in place, every other a CTE`
				)
				const inlined = Arr.some(shape.ctes, (_, i) => inPlace(shape, i))
				let refused = false
				try {
					assertPrintedOnce(statement)
				} catch {
					refused = true
				}
				assert.equal(
					refused,
					inlined,
					`${Formatter.format(shape)}: refused exactly where it holds a CTE PostgreSQL would inline`
				)
				assertPrintedOnce(printedOnce(statement))
				assertScoped(printedOnce(statement))
			}),
		oracle: {
			kind: "second-implementation",
			name: "the shape's statement built with each CTE PostgreSQL would inline written in place by hand, and the invariant read off the shape"
		},
		show: Formatter.format,
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/print-once.ts",
				original: '\t\t: references === 1 && cte.materialized === "planner") &&\n',
				replacement: '\t\t: references >= 1 && cte.materialized === "planner") &&\n',
				why: "A CTE read twice printed at each reference: the one derivation printed and planned twice."
			},
			{
				file: "packages/engine/src/sql/print-once.ts",
				original: '\t\t: references === 1 && cte.materialized === "planner") &&\n',
				replacement: "\t\t: references === 1) &&\n",
				why: "A MATERIALIZED CTE printed in place: a fence its lowering asked for, gone."
			},
			{
				file: "packages/engine/src/sql/print-once.ts",
				original:
					"\t\t\tconst query = printed.has(cte.name) ? structuredClone(cte.query) : cte.query\n",
				replacement: "\t\t\tconst query = cte.query\n",
				why: "A NOT MATERIALIZED CTE read twice printed at both references as one subtree: the statement prints one read twice, every alias in it written twice (Law 3), an internal compiler error of the scope check, where each reference is a copy of its own that the binding binds apart."
			},
			{
				file: "packages/engine/src/sql/print-once.ts",
				original: "\t\t? references >= 1\n",
				replacement: "\t\t? references === 1\n",
				why: "A NOT MATERIALIZED CTE read twice kept a CTE: PostgreSQL inlines it at both references, and the plan its binding carried names it a level PostgreSQL never plans (test/pg/lower-shapes/read-once's classifications)."
			},
			{
				file: "packages/engine/src/sql/print-once.ts",
				original: "\t!callsVolatile(cte.query)\n",
				replacement: "\ttrue\n",
				why: "A CTE calling a VOLATILE function printed in place: PostgreSQL never inlines one, and a refusal moved into a join may raise for a row the CTE never kept."
			},
			{
				file: "packages/engine/src/sql/print-once.ts",
				original: "\tif (w.recursive) {\n\t\treturn new Map()\n\t}\n",
				replacement: "",
				why: "A recursive WITH's CTE printed in place, where a CTE may read one after it."
			},
			{
				file: "packages/engine/src/sql/print-once.ts",
				original:
					"\t\tconst nested = transformStatement(narrowedStatement(current), {\n\t\t\t...identityHooks,\n\t\t\tselect: queryPrintedOnce\n\t\t})\n",
				replacement: "\t\tconst nested = narrowedStatement(current)\n",
				why: "No CTE printed in place: every single-use CTE left to PostgreSQL's walk of the whole statement, which the invariant refuses."
			}
		]
	})

/** What printing a printed statement again calls: each assertion, and the pull-up's walk of its queries' clauses. */
const reprintSites = {
	assertPrintedOnce: { file: "packages/engine/src/sql/print-once.ts", name: "assertPrintedOnce" },
	assertPulledUp: { file: "packages/engine/src/sql/pull-up.ts", name: "assertPulledUp" },
	clausesBy: { file: "packages/engine/src/sql/pull-up.ts", name: "clausesBy" }
} as const

/** A printed statement printed again, as another value of the same text, is its own printed form, walked once. */
export const aPrintedStatementPrintedAgainIsHeldToNeitherInvariantASecondTime = property.explore(
	statementGen,
	{
		needs: { calls: callCounting },
		situations: printOnceFeatures,
		check: (_, k: Case<PrintOnceFeature>) => (shape: StatementShape) =>
			Effect.gen(function* () {
				for (const feature of featuresOf(shape)) {
					k.note(feature)
				}
				const printed = printedOnce(statementOf(shape))
				const again = structuredClone(printed)
				const [reprinted, counts] = yield* callCounts(
					Effect.sync(() => printedOnce(again)),
					reprintSites
				)
				assert.equal(
					reprinted,
					again,
					`${Formatter.format(shape)}: a printed statement printed again is itself`
				)
				assert.deepEqual(
					counts,
					{ assertPrintedOnce: 0, assertPulledUp: 0, clausesBy: 1 },
					`${Formatter.format(shape)}: printed again, held to neither invariant again, its clauses walked once`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the printer's fixed point: a statement every step leaves as it is is the proof of both invariants"
		},
		show: Formatter.format,
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/print-once.ts",
				original: "\tif (printed !== statement) {\n\t\tassertPrintedOnce(printed)\n",
				replacement: "\tif (printed === printed) {\n\t\tassertPrintedOnce(printed)\n",
				why: "Every bound statement held to both invariants again by four more walks of it, though every step left it as it is: 5.4 GiB of metis's suite generate."
			},
			{
				file: "packages/engine/src/sql/pull-up.ts",
				original: "\treturn new Transform(pullUpHooks(clausesBy(walk))).statement(statement)\n",
				replacement:
					"\tclausesBy(walk)\n\treturn new Transform(pullUpHooks(clausesBy(walk))).statement(statement)\n",
				why: "A statement's queries' clauses read by two walks where one finds them."
			}
		]
	}
)
