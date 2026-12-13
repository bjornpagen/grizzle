/**
 * A session's first call plans no more than its member's first plans (coldPlansOf, adapter/public/compile.ts; engine
 * program/planned.ts coldPlans): every plan pg_stat_statements records of one call on a brand-new backend, its
 * top-level statements' and every query and simple expression a PL/pgSQL body or a foreign key's check plans behind
 * them, each once under generic plans, is counted by its member's `plans`. A refused call's RAISE plans its options
 * past it, which the count leaves to the refused path.
 *
 * Each case: a drawn schema and workload (planned-queries.fixtures.ts), installed as generate drafts and serves it, each
 * call on a brand-new backend after pg_stat_statements_reset of the case's database: reads, a lawful insert of every
 * member, an insert a rule over a query refuses where one holds, and a put and a delete of each mutable member.
 *
 * Oracle: PostgreSQL's pg_stat_statements, track all and track_planning on, the sum of every entry's plans the call
 * made.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import {
	measured,
	type PlannedFeature,
	planGen
} from "#test/pg/plan-bounds/planned-queries.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A session's first call that succeeds plans no more than its member's first plans state. */
export const aFirstCallPlansNoMoreThanItsMembersFirstPlans = property.exhaust(finite(planGen), {
	box: "one to three members, each mutable or not and every one past the first a child or not, with no join or a join checked or not",
	needs: { substrate: Substrate.fresh(baseSubstrate) },
	situations: [
		"a rule over a query judged",
		"a refused write",
		"a mutable fact put",
		"a referenced row deleted",
		"a stored join kept",
		"a read",
		"a paged read"
	] satisfies ReadonlyArray<Reached<PlannedFeature>>,
	check:
		({ substrate }, c: Case<PlannedFeature>) =>
		(s) =>
			Effect.gen(function* () {
				const calls = yield* measured(s, c.note)
				for (const call of calls) {
					const cold = call.cold
					switch (cold.kind) {
						case "declared":
							return assert.fail(
								`${call.program} reaches the declared functions ${Arr.join(cold.functions, ", ")}`
							)
						case "counted":
							assert.ok(
								call.first.outcome === "refused" || call.first.planned.plans <= cold.plans,
								`${call.program}, a session's first call, planned ${String(call.first.planned.plans)} times past its first plans ${String(cold.plans)}: ${Arr.join(call.first.planned.texts, "; ")}`
							)
					}
				}
			}).pipe(
				Effect.scoped,
				Effect.provideServiceEffect(
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				)
			),
	oracle: {
		kind: "postgresql",
		name: "pg_stat_statements, track all and track_planning on, the plans of every entry of the case's database one call on a brand-new backend made after its reset"
	},
	show: Formatter.format,
	kept: [
		{
			token: ReplayToken(
				"test/pg/plan-bounds/first-plans.test.ts#aFirstCallPlansNoMoreThanItsMembersFirstPlans:-:0.0.0"
			),
			reason:
				"insertAll planned 14 where its member's first plans counted 12: the plain borrow's integer FOR evaluates its two bounds as expressions PL/pgSQL plans (pl_exec.c exec_stmt_fori), which the planned graph's outline did not count (355c6540)",
			since: "2026-12-11"
		}
	],
	kills: [
		{
			file: "packages/engine/src/program/planned.ts",
			original: "\t\t(call.frame.kind === \"write\" ? queriesOf(committingFrame) : 0)\n",
			replacement: "\t\t0\n",
			why: "A write's xid read before its COMMIT goes uncounted, which its session's first call plans: a write plans past its first plans."
		},
		{
			file: "packages/engine/src/physical/planned/graph.ts",
			original: '\t\t\t\tbody: { kind: "plpgsql", expressions: walked.sites.length }\n',
			replacement: '\t\t\t\tbody: { kind: "plpgsql", expressions: 0 }\n',
			why: "A PL/pgSQL function's expressions go uncounted, each of which its first run plans: a write whose rule judge runs plans past its first plans."
		},
		{
			file: "packages/engine/src/program/planned.ts",
			original: `\t\t\tthis.bodies.set(\`trigger \${trigger.unit}\`, trigger.body)\n`,
			replacement: "",
			why: "A trigger the call fires is neither compiled nor planned: a write of a captured table plans past its first plans."
		}
	]
})
