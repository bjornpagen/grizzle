/**
 * A warm staged call replans nothing (constraint 2 of the stage lifetime decision, research/COPY-HARD/lifetime): a
 * session's stage is emptied by its commit (ON COMMIT DELETE ROWS, PreCommit_on_commit_actions truncating it in place)
 * or, after a flight that did not commit, by the session's zero-row COPY in autocommit, and neither invalidates a plan
 * of a statement that reads it. A stage that carried an index would: the commit-time truncate rebuilds the index
 * (heap.c RelationTruncateIndexes, index_build), and index_update_stats queues a relcache invalidation of the stage
 * whether or not anything changed (index.c index_update_stats), so PlanCacheRelCallback drops every generic plan
 * reading it at every staged commit.
 *
 * Each case, on an owner's session under force_generic_plan: a named prepared statement reads the stage through
 * `(SELECT ... OFFSET 0)`, as every staged read is printed, beside a call of `pg_temp.plan_probe`, an IMMUTABLE
 * function PostgreSQL folds at planning (eval_const_expressions), which counts each planning in a session setting.
 * The first staged flight plans the statement once; every staged flight after it, warm, and every one after a flight
 * that rolled back, plans it no more.
 *
 * Oracle: PostgreSQL itself, its plan cache, counted by the planning the probe observes.
 *
 * Features: warm staged calls; staged calls after one that rolled back.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Fiber } from "effect"
import pgDriver from "pg"
import { preparedStatement } from "#adapter/wire/batch.ts"
import { columnSend, copyRows, type CopyRows, measuredArray } from "#compiler/codec/binary.ts"
import { carrierSpecOf } from "#compiler/codec/scalar.ts"
import { prepared } from "#compiler/core/prepared.ts"
import { wildcardText } from "#compiler/ir/scalar.ts"
import { plainType } from "#compiler/scalar/native.ts"
import { parseValue } from "#compiler/scalar/values/identity.ts"
import { laggedCommits, replanCalls } from "#test/pg/adapter/copy-replan.dictionary.ts"
import {
	begin,
	commit,
	copied,
	flown,
	rowsOf,
	said,
	stageOf,
	stageOwnerSession,
	status
} from "#test/pg/adapter/copy-stage.fixtures.ts"
import { succeeded } from "#test/support/assert.ts"
import { until } from "#test/support/pg/adapter/support.ts"
import { kindRosterCodes } from "#test/support/pg/codec/scalar.fixtures.ts"
import { testSql } from "#test/support/sql.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

type Calls = (typeof replanCalls)[number]

/** A stage of an int4 column and a text one, so it has a TOAST table and that table its index, as a text input's has. */
const planned = stageOf("grizzle_s_planned", ["pg_catalog.int4", "pg_catalog.text"])

/** The function that counts each planning of a statement that calls it, in the session setting copyhard.plans. */
const probe = said(
	`CREATE FUNCTION pg_temp.plan_probe(pg_catalog.int4) RETURNS pg_catalog.int4 IMMUTABLE LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_catalog.set_config('copyhard.plans', (coalesce(nullif(pg_catalog.current_setting('copyhard.plans', true), ''), '0')::pg_catalog.int4 + 1)::pg_catalog.text, false); RETURN 0; END $$`
)

/** How many times the session has planned a statement that calls the probe. */
const plannings = said(
	`SELECT coalesce(nullif(pg_catalog.current_setting('copyhard.plans', true), ''), '0')`
)

/** The staged read, a named prepared statement over the stage as every staged read is printed. */
const read = preparedStatement(
	prepared({
		text: testSql(
			`SELECT pg_catalog.count(*)::pg_catalog.text FROM (SELECT "s"."c1", "s"."c2" FROM pg_temp."grizzle_s_planned" AS "s" WHERE "s"."o" > pg_temp.plan_probe(1) OFFSET 0) AS "r"`
		),
		types: []
	}),
	[]
)

/** `n` rows of the stage: each its ordinal, an int4 and a text, as a stage of planned's shape streams them. */
const rows = (n: number): CopyRows =>
	succeeded(
		copyRows("Case", [
			{
				document: 0,
				count: n,
				columns: [
					...measuredArray(
						columnSend(plainType("int4"), kindRosterCodes),
						"Case",
						Array.from({ length: n }, (_, i) =>
							succeeded(parseValue(carrierSpecOf(plainType("int4"), kindRosterCodes), i + 1))
						)
					).staged,
					...measuredArray(
						columnSend(wildcardText, kindRosterCodes),
						"Case",
						Array.from({ length: n }, (_, i) =>
							succeeded(parseValue(carrierSpecOf(wildcardText, kindRosterCodes), `row ${i + 1}`))
						)
					).staged
				]
			}
		])
	)

/** Calls after the first: how many, and whether one of them rolls back first. */
const later = 5

/**
 * A warm staged call replans nothing: after the first staged flight plans the read once, every staged flight, and
 * every one after a flight that rolled back and the session's empty step, reuses its generic plan.
 */
export const aWarmStagedCallReplansNothing = property.exhaust(finite(word(replanCalls)), {
	needs: { substrate: Substrate.fresh(baseSubstrate) },
	situations: replanCalls satisfies ReadonlyArray<Reached<Calls>>,
	check:
		({ substrate }, c: Case<Calls>) =>
		(calls) =>
			Effect.gen(function* () {
				c.note(calls)
				const session = yield* stageOwnerSession(pgDriver)
				const setup = yield* flown(session, [
					said("SET plan_cache_mode = force_generic_plan"),
					probe
				])
				assert.deepEqual(
					Arr.map(setup, status),
					["SET", "CREATE"],
					"the session counts its plannings"
				)
				const staged = (n: number) =>
					flown(session, [begin, copied(planned, rows(n)), read, commit])
				const first = yield* staged(3)
				assert.deepEqual(
					Arr.map(first, status),
					["BEGIN", "COPY", "SELECT", "COMMIT"],
					"the first staged flight runs whole"
				)
				assert.deepEqual(rowsOf(first[2]), [["3"]], "and reads its own rows")
				const once = rowsOf((yield* flown(session, [plannings]))[0])
				assert.deepEqual(once, [["1"]], "the first staged flight plans the read once")
				if (calls === "after a rolled-back flight") {
					const refused = yield* flown(session, [
						begin,
						copied(planned, rows(2)),
						read,
						said("SELECT 1 / 0"),
						commit
					])
					assert.deepEqual(
						Arr.map(refused, status),
						["BEGIN", "COPY", "SELECT", "refused 22012", "ROLLBACK"],
						"the flight that fails rolls back"
					)
				}
				for (const n of Arr.range(1, later)) {
					const answers = yield* staged(n)
					assert.deepEqual(
						rowsOf(answers[2]),
						[[`${n}`]],
						`staged call ${n} reads its own rows alone`
					)
				}
				const after = rowsOf((yield* flown(session, [plannings]))[0])
				assert.deepEqual(after, [["1"]], "no staged call after the first plans the read again")
			}).pipe(
				Effect.scoped,
				Effect.provideServiceEffect(
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				)
			),
	oracle: {
		kind: "postgresql",
		name: "its plan cache, each planning counted by an IMMUTABLE function folded at planning"
	},
	box: "a session's staged read planned once, then five warm staged calls, or a rolled-back staged flight and five after it",
	kept: [],
	kills: []
})

/**
 * A staged read whose planning fails, as a write statement's does where it unnests a setting no statement has set yet
 * (PostgreSQL evaluates the setting to estimate the scan): a session setting held empty, which no int4 array's text is.
 */
const refusedPlan = preparedStatement(
	prepared({
		text: testSql(
			`SELECT pg_catalog.count(*)::pg_catalog.text FROM (SELECT "s"."c1" FROM pg_temp."grizzle_s_planned" AS "s" OFFSET 0) AS "r" CROSS JOIN pg_catalog.unnest(pg_catalog.current_setting('copyhard.empty')::pg_catalog.int4[]) AS "u"`
		),
		types: []
	}),
	[]
)

/**
 * A flight's first refusal is what it answers, though a plan made before its first COPY refused it: the session plans
 * a statement after that COPY ahead of it (wire/session.ts `planned`), the plan answers no query of its own, and its
 * refusal aborts the transaction, so the COPY after it answers 25P02; the COPY answers the plan's refusal instead, so
 * no 25P02 stands in for the refusal that caused it.
 */
export const aPlanRefusedBeforeAFlightsFirstCopyIsTheFlightsFirstRefusal = property.exhaust(
	finite((source) => source.draw(element(["a plan refused before the first COPY"] as const))),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: ["a plan refused before the first COPY"],
		check:
			({ substrate }, c: Case<"a plan refused before the first COPY">) =>
			(situation) =>
				Effect.gen(function* () {
					c.note(situation)
					const session = yield* stageOwnerSession(pgDriver)
					const setup = yield* flown(session, [said("SET copyhard.empty = ''")])
					assert.deepEqual(Arr.map(setup, status), ["SET"], "the session holds the empty setting")
					const answers = yield* flown(session, [
						begin,
						copied(planned, rows(2)),
						refusedPlan,
						commit
					])
					assert.deepEqual(
						Arr.map(answers, status),
						["BEGIN", "refused 22P02", "refused 25P02", "ROLLBACK"],
						"the COPY answers the refusal of the plan made before it, not the 25P02 that refusal causes"
					)
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "the refusal PostgreSQL gives the plan, and the 25P02 every query after it in the aborted transaction gets"
		},
		box: "one staged flight whose read, planned ahead of its COPY, unnests a session setting held empty",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/wire/session.ts",
				original: '\t\t\t\t\t\t\t\tplanRefused.kind === "refused"\n',
				replacement: '\t\t\t\t\t\t\t\tplanRefused.kind === "never"\n',
				why: "A plan's refusal is dropped and the COPY answers the 25P02 it caused, the flight's real refusal lost."
			}
		]
	}
)

type Lagged = (typeof laggedCommits)[number]

/**
 * The most stages one login's session holds, qti-pie's result_suite's at grizzle 1f9d47e1 (every other login fewer:
 * timeback_loader 76, timeback_writer 74, publisher 61, uploader 50).
 */
const mostStages = 103

/** The staged commits each case makes while the other backend runs its one statement. */
const commitsOf = (lagged: Lagged): number => (lagged === "one staged commit" ? 1 : 3)

/**
 * Whether backend `pid` is inside its pg_sleep, so it reads no invalidation message until the statement ends.
 */
const sleeping = (pid: number) =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const rows = yield* s.admin.queryValues(
			"SELECT (wait_event = 'PgSleep')::text FROM pg_catalog.pg_stat_activity WHERE pid = $1::int4",
			[pid]
		)
		return rows[0]?.[0] === "true"
	})

/**
 * A staged commit's invalidations stay well inside PostgreSQL's shared invalidation queue (sinvaladt.c,
 * MAXNUMMESSAGES 4096): a commit that touched pg_temp truncates every ON COMMIT DELETE ROWS stage the session holds,
 * and each stage's TOAST table and its index queue invalidation messages as they are truncated and rebuilt, so a
 * backend that reads none of them while one statement runs falls behind by the session's stages times those messages.
 * Past the queue it is reset (SICleanupQueue), and its next statement drops every cached plan (InvalidateSystemCaches).
 * Measured on PostgreSQL 19.0 with sessions of 103 TOASTed stages: a backend inside one statement was reset at seven
 * to eight staged commits and not at six, about 5 to 6 messages a stage, a commit about 600 of the 4,096; forty
 * sessions committing one each reset it too, while a backend idle between statements catches up and is never reset.
 * So one call's commit, at a login's most stages, leaves such a backend's plans whole, and three do, the margin this
 * property holds.
 */
export const aStagedCommitAtALoginsMostStagesResetsNoLaggingBackend = property.exhaust(
	finite(word(laggedCommits)),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: laggedCommits satisfies ReadonlyArray<Reached<Lagged>>,
		check:
			({ substrate }, c: Case<Lagged>) =>
			(lagged) =>
				Effect.gen(function* () {
					c.note(lagged)
					const holder = yield* stageOwnerSession(pgDriver)
					const stages = Array.from({ length: mostStages }, (_, i) =>
						stageOf(`grizzle_s_held_${i}`, ["pg_catalog.int4", "pg_catalog.text"])
					)
					const made = yield* flown(
						holder,
						Arr.map(stages, (stage) => said(stage.create))
					)
					assert.ok(
						Arr.every(made, (answer) => status(answer) === "CREATE"),
						`the session holds ${mostStages} TOASTed stages`
					)
					const lagging = yield* stageOwnerSession(pgDriver)
					yield* flown(lagging, [said("SET plan_cache_mode = force_generic_plan"), probe])
					const pid = Number(
						rowsOf(
							(yield* flown(lagging, [said("SELECT pg_catalog.pg_backend_pid()::text")]))[0]
						)[0]?.[0]
					)
					const counted = preparedStatement(
						prepared({
							text: testSql(
								"SELECT pg_catalog.count(*)::pg_catalog.text FROM pg_catalog.pg_am WHERE oid::pg_catalog.int4 > pg_temp.plan_probe(1)"
							),
							types: []
						}),
						[]
					)
					yield* flown(lagging, [counted, counted])
					const before = rowsOf((yield* flown(lagging, [plannings]))[0])
					const statement = yield* Effect.forkChild(
						flown(lagging, [said("SELECT pg_catalog.pg_sleep(30)")])
					)
					yield* until(sleeping(pid))
					for (const _ of Array.from({ length: commitsOf(lagged) })) {
						const answers = yield* flown(holder, [
							begin,
							copied(defined(stages[0], "a held stage"), rows(1)),
							commit
						])
						assert.deepEqual(
							Arr.map(answers, status),
							["BEGIN", "COPY", "COMMIT"],
							"the staged call commits"
						)
					}
					const s = yield* Substrate
					yield* s.admin.queryValues("SELECT pg_catalog.pg_cancel_backend($1::int4)::text", [pid])
					yield* Fiber.join(statement)
					yield* flown(lagging, [counted])
					const after = rowsOf((yield* flown(lagging, [plannings]))[0])
					assert.deepEqual(
						after,
						before,
						"the lagging backend keeps its cached plan: it was never reset"
					)
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "its shared invalidation queue, a reset seen as the lagging backend's replanning"
		},
		box: "a session of 103 TOASTed stages committing one or three staged calls while another backend sleeps in one statement",
		kept: [],
		kills: []
	}
)
