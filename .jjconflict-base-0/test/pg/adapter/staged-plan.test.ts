/**
 * A served statement that reads a stage is planned once in its session, generically, while every stage of the session
 * is empty: before the session's first flight that copies into a stage runs that COPY, the session Binds each served
 * statement after it that it has not planned, every parameter NULL, and runs none (wire/session.ts planQueryClass,
 * makeSession `planned`). PostgreSQL builds a generic plan at Bind and reuses it at every later Execute, so a plan
 * built after the first call's COPY sized its stage by that call's pages (tableam.c table_block_relation_estimate_size
 * scales a stage's rows by its current pages): a session whose first call staged one row planned for one row, and kept
 * that plan for 850,000. Planned while empty, a stage never counted is sized at ten pages of its rows' width whatever
 * the first call holds.
 *
 * Each case opens two owner's sessions of the cluster's, each with a temporary table of 200,000 keys analysed, and runs
 * in each a flight of BEGIN, a COPY of rows into a stage, a served statement that joins the stage to the table, and
 * COMMIT, then the statement's plan as the session holds it (EXPLAIN EXECUTE, which reads the session's cached plan):
 * one session's first flight stages `small` rows, the other's `large`.
 *
 * Oracle: PostgreSQL's planner: both sessions hold one plan, whatever their first calls staged.
 *
 * Features: a first call smaller than the other session's by a thousand times and more; an empty first call.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import pgDriver from "pg"
import type { PreparedStatement } from "#adapter/wire/batch.ts"
import type { WireQuery } from "#adapter/wire/session.ts"
import { prepared } from "#compiler/core/prepared.ts"
import {
	begin,
	commit,
	copied,
	counted,
	countedRows,
	flown,
	rowsOf,
	said,
	stageOwnerSession,
	status
} from "#test/pg/adapter/copy-stage.fixtures.ts"
import { testSql } from "#test/support/sql.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

/** The keys of each session's table. */
const probeKeys = 200_000

type PlanFeature = "a first call a thousand times smaller" | "an empty first call"

/** The served statement each session runs: the stage's rows joined to the table at its key, counted. */
const joined: PreparedStatement = {
	_tag: "prepared",
	text: prepared({
		text: testSql(
			`SELECT pg_catalog.count(*)::pg_catalog.text FROM pg_temp."grizzle_s_counted" AS s JOIN pg_temp.probe AS t ON t.k = s.c1`
		),
		types: []
	}),
	params: [],
	intake: { kind: "kept" },
	tables: []
}

/** The plan a session holds for `joined`: EXPLAIN EXECUTE of its name, which reads the session's cached plan. */
const heldPlan = (name: string): WireQuery => said(`EXPLAIN (COSTS OFF) EXECUTE ${name}`)

/** A session's table, its first flight staging `rows` rows, and the plan it then holds for the statement. */
const sessionPlan = (rows: number) =>
	Effect.gen(function* () {
		const session = yield* stageOwnerSession(pgDriver)
		const made = yield* flown(session, [
			said(
				`CREATE TEMPORARY TABLE probe AS SELECT g AS k FROM pg_catalog.generate_series(1, ${String(probeKeys)}) AS g`
			),
			said("ALTER TABLE pg_temp.probe ADD PRIMARY KEY (k)"),
			said("ANALYZE pg_temp.probe")
		])
		assert.deepEqual(Arr.map(made, status), ["SELECT", "ALTER", "ANALYZE"], "the table made")
		const ran = yield* flown(session, [begin, copied(counted, countedRows(rows)), joined, commit])
		assert.deepEqual(
			Arr.map(ran, status),
			["BEGIN", "COPY", "SELECT", "COMMIT"],
			"every query of the flight answers"
		)
		assert.deepEqual(
			rowsOf(ran[2]),
			[[String(Math.min(rows, probeKeys))]],
			"the statement counts the stage's rows the table holds"
		)
		const plan = yield* flown(session, [heldPlan(joined.text.name)])
		return Arr.map(rowsOf(plan[0]), (row) => Arr.join(row, " "))
	}).pipe(Effect.scoped)

/** Two sessions whose first calls stage `small` and `large` rows hold one plan of the statement. */
export const aStagedStatementsSessionPlanIsTheSameWhateverItsFirstCallStaged = property.explore(
	(s) => ({ small: s.draw(int(0, 100)), large: s.draw(int(100_000, 850_000)) }),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"a first call a thousand times smaller",
			"an empty first call"
		] satisfies ReadonlyArray<Reached<PlanFeature>>,
		check:
			({ substrate }, c: Case<PlanFeature>) =>
			(drawn) =>
				Effect.gen(function* () {
					const small = yield* sessionPlan(drawn.small)
					const large = yield* sessionPlan(drawn.large)
					assert.deepEqual(
						small,
						large,
						`the session that staged ${String(drawn.small)} rows first holds the plan of the one that staged ${String(drawn.large)}`
					)
					if (drawn.large >= 1000 * Math.max(1, drawn.small)) {
						c.note("a first call a thousand times smaller")
					}
					if (drawn.small === 0) {
						c.note("an empty first call")
					}
				}).pipe(
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "the planner: two sessions hold one generic plan of a staged statement whatever their first calls staged"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/wire/session.ts",
				original: "\t\t\t\t\tif (index === firstCopy) {\n",
				replacement: "\t\t\t\t\tif (index < 0) {\n",
				why: "No statement is planned before the COPY: each session plans the statement at its first Execute, after its first call's rows are staged, by their pages, one plan for one row and another for 850,000."
			}
		]
	}
)
