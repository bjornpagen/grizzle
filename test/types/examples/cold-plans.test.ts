/**
 * No member of a login makes PostgreSQL plan or compile more on a session's first call than its bound (SLA H-5, the
 * first call on a fresh connection): its frame's queries, its own statements and every expression of each PL/pgSQL body
 * and statement of each other body behind them, each planned once, and the PL/pgSQL bodies it compiles, as
 * coldPlansOf counts them (engine program/planned.ts coldPlans).
 *
 * The bound from first principles: a fresh backend plans each statement a call sends once and keeps its generic plan
 * (plan_cache_mode force_generic_plan), and compiles each PL/pgSQL body it runs once (pl_comp.c plpgsql_compile), a
 * trigger function once per trigger; nothing of a first call is planned twice, and a later call plans nothing. So a
 * first call costs its plans and compiles once, each a parse and a plan of one expression or statement: at tens of
 * microseconds each, H-5's caps (beacon 10 ms, save 15, show 20, start and answer 25, submit 25 + C-6(N), of backend
 * CPU with the connection's own 3 to 4 ms) hold a flight to a few hundred plans; qti-pie's flights made 490 to 1,309
 * (N-PM-LOAD section 9), most of them its judges', upkeeps' and captures' expressions.
 *
 * The bound is a ratchet: each member holds exactly the counts `counted` states for it, so a landing that raises one
 * fails here and one that lowers one states its new counts in the same commit. A count stands for what PostgreSQL
 * plans, never below it: where the planned graph is found to have missed a plan PostgreSQL makes (first-plans' oracle
 * red), the graph is fixed and the counts it moves are restated with it, the plan named, as an under-count is no bound. The members `counted` states are exactly
 * the members the README's logins serve, each once, which every case checks of the whole table.
 *
 * Box: every member of every login the README's program exports (fixtures/readme.ts), each login compiled under the
 * snapshot generate writes for its base serving it.
 *
 * Oracle: the specification, each member's counts at the commit that stated them; test/pg/plan-bounds/first-plans.test.ts
 * holds every first call's plans as pg_stat_statements records them under its member's count.
 */
import { assert } from "@bjornpagen/testing/assert"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { budgetMembers } from "#test/types/examples/budgets.dictionary.ts"
import { type BudgetMember, budgetMembersItems } from "#test/types/examples/budgets.fixtures.ts"

/**
 * Each member, `<login> <role> <member>`, at its first call's plans and compiles at the commit that stated them. A count
 * only goes down: a landing that lowers one states its new count here, and none may raise what its program plans.
 */
const countedEntries: ReadonlyArray<
	readonly [string, { readonly plans: number; readonly compiles: number }]
> = [
	["auth gate signIn", { plans: 18, compiles: 6 }],
	["billing cashier invoice", { plans: 10, compiles: 2 }],
	["billing cashier pay", { plans: 16, compiles: 4 }],
	["books bookkeeper record", { plans: 16, compiles: 5 }],
	["drive drive_reader folderSizes", { plans: 10, compiles: 2 }],
	["metering meter charge", { plans: 41, compiles: 9 }],
	["rooms front_desk book", { plans: 11, compiles: 3 }],
	["school registrar myCourses", { plans: 10, compiles: 2 }],
	["shop clerk cancel", { plans: 21, compiles: 8 }],
	["shop clerk liveOrders", { plans: 10, compiles: 2 }],
	["shop clerk setQuantity", { plans: 14, compiles: 3 }],
	["tracker teammate closeTask", { plans: 17, compiles: 5 }],
	["tracker teammate openTasks", { plans: 10, compiles: 3 }],
	["usage_api analyst callLog", { plans: 10, compiles: 2 }],
	["usage_api analyst spendByModel", { plans: 10, compiles: 2 }],
	["usage_api analyst topModels", { plans: 10, compiles: 2 }],
	["web member feed", { plans: 12, compiles: 4 }],
	["web member write", { plans: 17, compiles: 6 }]
]

const counted: ReadonlyMap<string, { readonly plans: number; readonly compiles: number }> = new Map(
	countedEntries
)

export const noMemberPlansMoreOnItsFirstCallThanItsBound = property.exhaust(budgetMembers, {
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
					case "counted": {
						const stated = counted.get(member)
						assert.ok(
							stated !== undefined,
							`${member} plans ${String(cold.plans)} and compiles ${String(cold.compiles)} on its first call and \`counted\` states none: state its counts`
						)
						assert.equal(counted.size, countedEntries.length, "`counted` states each member once")
						assertThat(
							[...counted.keys()],
							setOf(Arr.map(budgetMembersItems, (m) => m.member)),
							"`counted` states exactly the members the README's logins serve"
						)
						return assert.deepEqual(
							{ plans: cold.plans, compiles: cold.compiles },
							{ plans: stated.plans, compiles: stated.compiles },
							`${member}'s first call where \`counted\` states ${String(stated.plans)} plans and ${String(stated.compiles)} compiles: a count only goes down, and its entry with it`
						)
					}
				}
			}),
	oracle: {
		kind: "specification",
		name: "each member's first plans and compiles at the commit that stated them"
	},
	show: ({ member }) => member,
	kept: [],
	kills: [
		{
			file: "packages/engine/src/physical/planned/graph.ts",
			original: '\t\t\t\tbody: { kind: "plpgsql", expressions: walked.sites.length }\n',
			replacement: '\t\t\t\tbody: { kind: "plpgsql", expressions: 0 }\n',
			why: "A PL/pgSQL function's expressions go uncounted, each of which its first run plans: a member whose call reaches a law function counts fewer plans than its first call makes."
		},
		{
			file: "packages/engine/src/program/planned.ts",
			original: `\t\t\tthis.bodies.set(\`trigger \${trigger.unit}\`, trigger.body)\n`,
			replacement: "",
			why: "A trigger the call fires is neither compiled nor planned: a write whose table's triggers run counts fewer compiles and plans than its first call makes."
		},
		{
			file: "packages/engine/src/program/planned.ts",
			original:
				'const roleFrame = [queryStatement("the prologue\'s run"), utilityStatement("COMMIT")] as const\n',
			replacement:
				'const roleFrame = [utilityStatement("the prologue\'s run"), utilityStatement("COMMIT")] as const\n',
			why: "The prologue's statement, which enters the role, is counted as a utility statement PostgreSQL never plans: every member counts one plan fewer than its first call makes."
		},
		{
			file: "packages/engine/src/program/planned.ts",
			original:
				'const roleFrame = [queryStatement("the prologue\'s run"), utilityStatement("COMMIT")] as const\n',
			replacement:
				'const roleFrame = [queryStatement("the prologue\'s run"), queryStatement("COMMIT")] as const\n',
			why: "COMMIT, a utility statement, is counted as a query PostgreSQL plans: every member counts one plan more than its stated count."
		},
		{
			file: "packages/engine/src/program/planned.ts",
			original: '\t\tcompiles: bodies.filter((body) => body.kind === "plpgsql").length\n',
			replacement: "\t\tcompiles: bodies.length\n",
			why: "A body PostgreSQL plans without compiling, an SQL function's or a foreign key's, is counted as a compile: a member reaching one counts more compiles than its first call makes."
		}
	]
})
