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
						case "counted": {
							assert.ok(
								call.first.outcome === "refused" || call.first.planned.plans <= cold.plans,
								`${call.program}, a session's first call, planned ${String(call.first.planned.plans)} times past its first plans ${String(cold.plans)}: ${Arr.join(call.first.planned.texts, "; ")}`
							)
							const ran = call.first.realizedCold
							assert.ok(ran.kind === "counted", `${call.program}'s first call is counted as it ran`)
							assert.equal(
								call.first.planned.plans,
								ran.plans,
								`${call.program}, a session's first call that ${call.first.outcome === "succeeds" ? "succeeds" : "is refused"}, planned ${String(call.first.planned.plans)} times where its first plans as it ran are ${String(ran.plans)}: ${Arr.join(call.first.planned.texts, "; ")}`
							)
						}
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
			file: "packages/engine/src/physical/planned/graph.ts",
			original: "\t\t\t\t\t\tplans(bound)\n",
			replacement: "",
			why: "An integer FOR's bounds go uncounted, each of which PL/pgSQL plans as it enters the loop: a write that borrows plans past its first plans."
		},
		{
			file: "packages/engine/src/physical/planned/graph.ts",
			original: '\t\t\tsteps.push({ kind: "run", identities, sites: run.sites, reach: run.reach })\n',
			replacement: '\t\t\tsteps.push({ kind: "run", identities, sites: [], reach: run.reach })\n',
			why: "A PL/pgSQL body's statements plan no expression, each of which its first run plans: a write whose rule judge runs plans past its first plans as it ran."
		},
		{
			file: "packages/engine/src/program/planned.ts",
			original: '\t\t\t\tthis.keyed(trigger.reach, "owner", trigger.fires === "deferred", guards, unit)\n',
			replacement: "",
			why: "A trigger the call fires is neither compiled nor planned: a write of a captured table plans past its first plans as it ran."
		},
		{
			file: "packages/engine/src/program/planned.ts",
			original: "\t\t\t\tthis.stopped = true\n\t\t\t\treturn\n",
			replacement: "\t\t\t\treturn\n",
			why: "A write a constraint of its relation refuses stops no walk: the refused insert's judge is walked on past its upkeep's refused INSERT, its later statements and the clearing of its tags counted, which PostgreSQL never planned (the kept case's refused insertAll)."
		},
		{
			file: "packages/engine/src/program/planned.ts",
			original: '\tconst stop: Stop = counted.kind === "bound" ? { kind: "none" } : counted.stop\n',
			replacement: '\tconst stop: Stop = { kind: "none" }\n',
			why: "A refused call's walk stops at no refusal: its RAISE's arm is never entered, so its options' plans go uncounted, and every statement past it is counted as though the call succeeded."
		}
	]
})
