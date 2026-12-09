import { assert } from "@bjornpagen/testing/assert"
/**
 * Planned queries per action bounded by the compile: one call of a program makes at most as many pg_stat_statements
 * entries as plannedQueriesOf states for its member (adapter/public/compile.ts, engine plan/planned.ts), at each user it
 * runs as and each level, its stand-ups among it, included: a session's first call by the first form, its reap window's
 * read and its seal among it, and a later call on the same session by the warm form, the hot path's budget. A test that measures a call by
 * pg_stat_statements, resetting it before the call, sizes pg_stat_statements.max by the bound and loses no entry: qti-pie's
 * work budget bounded it by lexing its migrations' PL/pgSQL, 411,162 entries over its result composition, about 200 MB
 * of shared memory, nearly all an over-count.
 *
 * The bound is the call's statements, each as the user that runs it, and every query PostgreSQL plans behind them, read
 * off the installation's own statements (physical/planned/graph.ts): each function body the call reaches, a trigger's
 * for its event, each referential action, each queries' identity the jumble's. It is loose by what a call may plan and
 * this one did not: the RAISE options of the one refusal a call may meet, a judge's TRUNCATE of a delta past the pages
 * its emptying keeps, a branch over rows a call did not write, the forms a single statement's batched executions may
 * send, a ROLLBACK and a refusal's diagnosis; and by queries PostgreSQL jumbles alike that the graph names apart.
 *
 * Each case: a drawn schema and workload (planned-queries.fixtures.ts), installed as generate drafts and serves it, each
 * call on a brand-new backend, then again on the same session, each after pg_stat_statements_reset of the case's
 * database: reads, a lawful insert of every
 * member, an insert a rule over a query refuses where one holds, and a put and a delete of each mutable member.
 *
 * Oracle: PostgreSQL's pg_stat_statements, track all and track_planning on, every entry of the case's database a call
 * made, by its user and its level.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import {
	measured,
	type PlannedFeature,
	planGen
} from "#test/pg/plan-bounds/planned-queries.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** One call makes no more pg_stat_statements entries, at any user and level, than its member's planned bound: a
 * session's first call its first form's, a later call on the same session its warm form's, the hot path's budget. */
export const aCallMakesNoMoreStatementEntriesThanItsPlannedBound = property.exhaust(
	finite(planGen),
	{
		box: "one to three members, each mutable or not and every one past the first a child or not, with no join or a join checked or not",
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"a rule over a query judged",
			"a refused write",
			"a mutable fact put",
			"a referenced row deleted",
			"a stored join kept",
			"a read"
		] satisfies ReadonlyArray<Reached<PlannedFeature>>,
		check:
			({ substrate }, c: Case<PlannedFeature>) =>
			(s) =>
				Effect.provideServiceEffect(
					Effect.scoped(
						Effect.gen(function* () {
							const calls = yield* measured(s, c.note)
							for (const call of calls) {
								const bound = call.bound
								assert.ok(
									bound.kind === "bounded",
									`${call.program} is bounded: ${Formatter.format(bound)}`
								)
								for (const [made, entries, form] of [
									[call.first, bound.first, "a session's first call"],
									[call.warm, bound.warm, "a warm call"]
								] as const) {
									const total = Arr.reduce([...made.entries.values()], 0, (sum, n) => sum + n)
									assert.ok(
										total <= entries.queries,
										`${call.program}, ${form}, made ${String(total)} entries past its bound ${String(entries.queries)}: ${Arr.join(made.texts, "; ")}`
									)
									for (const user of ["login", "role", "owner"] as const) {
										for (const level of ["top", "nested"] as const) {
											const at = made.entries.get(`${user} ${level}`) ?? 0
											assert.ok(
												at <= entries.by[user][level],
												`${call.program}, ${form}, made ${String(at)} entries as the ${user} at the ${level} level, past its bound ${String(entries.by[user][level])}: ${Arr.join(made.texts, "; ")}`
											)
										}
									}
								}
							}
						})
					),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "postgresql",
			name: "pg_stat_statements, track all and track_planning on, every entry of the case's database one call on a brand-new backend made after its reset, by user and level"
		},
		show: Formatter.format,
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/planned/graph.ts",
				original: "\t\t\t\twalked: walkOutline(outline, event, shape.table)\n",
				replacement:
					'\t\t\t\twalked:\n\t\t\t\t\tshape.kind === "capture"\n\t\t\t\t\t\t? { ...walkOutline(outline, event, shape.table), identities: [], raises: [] }\n\t\t\t\t\t\t: walkOutline(outline, event, shape.table)\n',
				why: "The rule judge's captures plan nothing: every capture's query of the rows its statement wrote, its log of them and its move of the arm, leaves the count, and a write of a captured table makes more entries as the installation's owner than its bound."
			},
			{
				file: "packages/engine/src/program/planned.ts",
				original: `const sessionFrame = ["the reap window's read", "the seal"] as const`,
				replacement: `const sessionFrame = ["the reap window's read"] as const`,
				why: "A session's first call's frame counts no seal: its first call sends it as the login beside its reap window's read, one top-level entry past its bound, which a read's, sending no ROLLBACK, holds exactly."
			},
			{
				file: "packages/engine/src/program/planned.ts",
				original: '\t\twalk.reach(sealReach, "login", false, sealReach)\n',
				replacement: "",
				why: "The seal's body plans nothing: its read of the backend's start, its INSERT of the session's row and its test of the secret are three entries as the installation's owner, past a session's first call's bound."
			},
			{
				file: "packages/engine/src/program/planned.ts",
				original: '\twalk.reach(prologueReach, "role", false, prologueReach)\n',
				replacement:
					'\tif (of === "first") {\n\t\twalk.reach(prologueReach, "role", false, prologueReach)\n\t}\n',
				why: "A warm call's prologue plans nothing: the claims entry's check of the session's secret and its setting of the claims, which every transaction runs, are two entries as the installation's owner past the warm bound, the hot path's budget."
			}
		]
	}
)
