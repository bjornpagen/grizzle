/**
 * Every member of a login has first plans grizzle counts (SLA H-5, the first call on a fresh connection): its frame's
 * queries, its own statements and every expression of each PL/pgSQL body and statement of each other body behind them,
 * each planned once, and the PL/pgSQL bodies it compiles, as coldPlansOf counts them (engine program/planned.ts
 * coldPlans), no member reaching a declared function, whose body no count reads.
 *
 * The bound from first principles: a fresh backend plans each statement a call sends once and keeps its generic plan
 * (plan_cache_mode force_generic_plan), and compiles each PL/pgSQL body it runs once (pl_comp.c plpgsql_compile), a
 * trigger function once per trigger; nothing of a first call is planned twice, and a later call plans nothing. So a
 * first call costs its plans and compiles once, each a parse and a plan of one expression or statement: at tens of
 * microseconds each, H-5's caps (beacon 10 ms, save 15, show 20, start and answer 25, submit 25 + C-6(N), of backend
 * CPU with the connection's own 3 to 4 ms) hold a flight to a few hundred plans; qti-pie's flights made 490 to 1,309
 * (N-PM-LOAD section 9), most of them its judges', upkeeps' and captures' expressions.
 *
 * A count is derived, never held: coldPlans walks the planned graph as a first call that writes every row its
 * statements may, the walk realizedColdPlans makes of a call as it ran, which test/pg/plan-bounds/first-plans.test.ts
 * holds equal to every first call's plans as pg_stat_statements records them, and
 * test/pg/plan-bounds/warm-memory.test.ts holds the compiles of a session's calls equal to its PL/pgSQL function
 * contexts. So this test holds what no database states: that every README member is counted.
 *
 * Box: every member of every login the README's program exports (fixtures/readme.ts), each login compiled under the
 * snapshot generate writes for its base serving it.
 *
 * Oracle: the specification, each member's first plans counted by the planned graph, none reaching a declared function.
 */
import { assert } from "@bjornpagen/testing/assert"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { budgetMembers } from "#test/types/examples/budgets.dictionary.ts"
import type { BudgetMember } from "#test/types/examples/budgets.fixtures.ts"

export const everyMemberHasCountedFirstPlans = property.exhaust(budgetMembers, {
	box: "every member of every login the README's program exports, each compiled under its base's snapshot",
	needs: {},
	situations: [],
	check:
		() =>
		({ member, cold }: BudgetMember) =>
			Effect.sync(() => {
				switch (cold.kind) {
					case "declared":
						return assert.fail(
							`${member} reaches the declared functions ${Arr.join(cold.functions, ", ")}, whose bodies no count reads`
						)
					case "counted":
						return assert.ok(
							cold.plans > 0,
							`${member} plans ${String(cold.plans)} and compiles ${String(cold.compiles)} on its first call`
						)
				}
			}),
	oracle: {
		kind: "specification",
		name: "each member's first plans counted by the planned graph, none reaching a declared function"
	},
	show: ({ member }) => member,
	kept: [],
	kills: [
		{
			file: "packages/engine/src/program/planned.ts",
			original: "\t\tif (fn === undefined) {\n\t\t\treturn\n\t\t}\n",
			replacement: "\t\tif (fn === undefined) {\n\t\t\tthis.declared.add(name)\n\t\t\treturn\n\t\t}\n",
			why: "A call of a builtin is taken for a declared function's, whose body no count reads: every member reaching one has no first plans counted."
		}
	]
})
