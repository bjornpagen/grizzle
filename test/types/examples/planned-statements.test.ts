/**
 * No member of a login makes more pg_stat_statements entries in a warm call than its count (the hot-path statement
 * budget): its own statements and every statement of each function its commit's judges and upkeeps run, as
 * plannedQueriesOf bounds them (engine program/planned.ts). Each statement a call makes is a round of the executor at
 * least, and each function a judge or an upkeep calls is its plan's statements again at every write, so the count is
 * the write's cost in statements before any one of them is measured. Beside them, each member holds the foreign keys
 * whose check probes each row it writes (PlannedQueries `probes`): a descent of the referenced key's index and a FOR
 * KEY SHARE lock of the row it finds, once a written row (REL_19_0 ri_triggers.c ri_FastPathCheck), which plans no
 * statement, so a count of statements alone reads it as free.
 *
 * The bound is a ratchet: each member holds exactly the count `counted` states for it, so a landing that raises one
 * fails here and one that lowers one states its new count in the same commit. A member no entry states is stated with
 * its count by the landing that adds it.
 *
 * Box: every member of every login the README's program exports (fixtures/readme.ts), each login compiled under the
 * snapshot generate writes for its base serving it.
 *
 * Oracle: the specification, each member's count at the commit that stated it.
 */
import { assert } from "@bjornpagen/testing/assert"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { plannedMembers } from "#test/types/examples/planned-statements.dictionary.ts"
import type { PlannedMember } from "#test/types/examples/planned-statements.fixtures.ts"

/**
 * Each member, `<login> <role> <member>`, at its count of warm statements and of the foreign keys whose check probes
 * each row it writes (PlannedQueries `probes`), at the commit that stated it. A count only goes down: a landing that
 * lowers one states its new count here, and none may raise one; one that moves a check from its probes into its
 * statements states both.
 */
const counted: ReadonlyMap<
	string,
	{ readonly statements: number; readonly probes: number } | "declared"
> = new Map([
	["auth gate signIn", { statements: 8, probes: 0 }],
	["billing cashier invoice", { statements: 6, probes: 0 }],
	["billing cashier pay", { statements: 8, probes: 0 }],
	["books bookkeeper record", { statements: 9, probes: 3 }],
	["drive drive_reader folderSizes", { statements: 6, probes: 0 }],
	["metering meter charge", { statements: 18, probes: 2 }],
	["rooms front_desk book", { statements: 7, probes: 0 }],
	["school registrar myCourses", { statements: 6, probes: 0 }],
	["shop clerk liveOrders", { statements: 6, probes: 0 }],
	["shop clerk cancel", { statements: 16, probes: 0 }],
	["shop clerk setQuantity", { statements: 7, probes: 0 }],
	["tracker teammate openTasks", { statements: 6, probes: 0 }],
	["tracker teammate closeTask", { statements: 10, probes: 0 }],
	["usage_api analyst callLog", { statements: 6, probes: 0 }],
	["usage_api analyst topModels", { statements: 6, probes: 0 }],
	["usage_api analyst spendByModel", { statements: 6, probes: 0 }],
	["web member feed", { statements: 7, probes: 0 }],
	["web member write", { statements: 11, probes: 0 }]
])

export const noMemberMakesMoreStatementsThanItsCount = property.exhaust(plannedMembers, {
	box: "every member of every login the README's program exports, each compiled under its base's snapshot",
	needs: {},
	situations: [],
	check:
		() =>
		({ member, work }: PlannedMember) =>
			Effect.sync(() => {
				const made =
					work === "declared" ? work : `${String(work.statements)}+${String(work.probes)}`
				const stated = counted.get(member)
				const states =
					stated === undefined || stated === "declared"
						? stated
						: `${String(stated.statements)}+${String(stated.probes)}`
				assert.ok(
					stated !== undefined,
					`${member} makes ${made} statements+probes warm and \`counted\` states none: state its count`
				)
				assert.deepEqual(
					work,
					stated,
					`${member} makes ${made} statements+probes warm where \`counted\` states ${String(states)}: a count only goes down, and its entry with it`
				)
			}),
	oracle: {
		kind: "specification",
		name: "each member at its stated count of warm statements"
	},
	show: ({ member }) => member,
	kept: [],
	kills: [
		{
			file: "packages/engine/src/program/planned.ts",
			original:
				"\treturn { queries: plannedUsers.reduce((sum, u) => sum + by[u].top + by[u].nested, 0), by }\n",
			replacement:
				"\treturn { queries: plannedUsers.reduce((sum, u) => sum + by[u].top, 0), by }\n",
			why: "The statements of the functions a call's commit runs go uncounted, the judges' and upkeeps' bodies among them: every member that reaches one counts fewer than it makes."
		},
		{
			file: "packages/engine/src/program/planned.ts",
			original: '\t\t\ttop: frame.role + texts + reached("role", "top"),\n',
			replacement: '\t\t\ttop: frame.role + texts + 1 + reached("role", "top"),\n',
			why: "One more statement on every call's flight: each member makes one more than its stated count."
		},
		{
			file: "packages/engine/src/program/planned.ts",
			original: "\t\tprobes: warm.walk.probes.size\n",
			replacement: "\t\tprobes: 0\n",
			why: "A foreign key's check of each written row counted as free, as pg_stat_statements counts it: the members whose writes fire one probe the referenced index once a row and count none."
		}
	]
})
