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

import { assert } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import pgDriver from "pg"
import { preparedStatement } from "#adapter/wire/batch.ts"
import { type CopyRows, columnSend, copyRows } from "#compiler/codec/binary.ts"
import { carrierSpecOf } from "#compiler/codec/scalar.ts"
import { prepared } from "#compiler/core/prepared.ts"
import { wildcardText } from "#compiler/ir/scalar.ts"
import { plainType } from "#compiler/scalar/native.ts"
import { parseValue } from "#compiler/scalar/values/identity.ts"
import { replanCalls } from "#test/pg/adapter/copy-replan.dictionary.ts"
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
		copyRows("Case", n, [
			{
				send: columnSend(plainType("int4"), kindRosterCodes),
				values: Array.from({ length: n }, (_, i) =>
					succeeded(parseValue(carrierSpecOf(plainType("int4"), kindRosterCodes), i + 1))
				)
			},
			{
				send: columnSend(wildcardText, kindRosterCodes),
				values: Array.from({ length: n }, (_, i) =>
					succeeded(parseValue(carrierSpecOf(wildcardText, kindRosterCodes), `row ${i + 1}`))
				)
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
