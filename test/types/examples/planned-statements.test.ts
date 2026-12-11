/**
 * No member of a login makes more pg_stat_statements entries in a warm call than its count (the hot-path statement
 * budget): its own statements and every statement of each function its commit's judges and upkeeps run, as
 * plannedQueriesOf bounds them (engine program/planned.ts). Each statement a call makes is a round of the executor at
 * least, and each function a judge or an upkeep calls is its plan's statements again at every write, so the count is
 * the write's cost in statements before any one of them is measured.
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
 * Each member, `<login> <role> <member>`, at its count of warm statements at the commit that stated it. A count only
 * goes down: a landing that lowers one states its new count here, and none may raise one.
 */
const counted: ReadonlyMap<string, number | "declared"> = new Map([
	["auth gate signIn", 11],
	["billing cashier invoice", 6],
	["billing cashier pay", 8],
	["books bookkeeper record", 9],
	["drive drive_reader folderSizes", 6],
	["metering meter charge", 18],
	["rooms front_desk book", 7],
	["school registrar myCourses", 6],
	["shop clerk liveOrders", 6],
	["shop clerk cancel", 7],
	["shop clerk setQuantity", 7],
	["tracker teammate openTasks", 6],
	["tracker teammate closeTask", 10],
	["usage_api analyst callLog", 6],
	["usage_api analyst topModels", 6],
	["usage_api analyst spendByModel", 6],
	["web member feed", 7],
	["web member write", 11]
])

export const noMemberMakesMoreStatementsThanItsCount = property.exhaust(plannedMembers, {
	box: "every member of every login the README's program exports, each compiled under its base's snapshot",
	needs: {},
	situations: [],
	check:
		() =>
		({ member, statements }: PlannedMember) =>
			Effect.sync(() => {
				const stated = counted.get(member)
				assert.ok(
					stated !== undefined,
					`${member} makes ${String(statements)} statements warm and \`counted\` states none: state its count`
				)
				assert.equal(
					statements,
					stated,
					`${member} makes ${String(statements)} statements warm where \`counted\` states ${String(stated)}: a count only goes down, and its entry with it`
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
		}
	]
})
