/**
 * No member of a login locks more relations in one call's transaction than its bound (SLA H-6): each table and view
 * its call reaches, and every index of each, as lockedRelationsOf counts them (engine program/planned.ts
 * lockedRelations), the judges, upkeeps and row checks its commit runs among them. PostgreSQL 19 keeps a backend's weak
 * relation locks in its fast-path slots, 16 a group, one group for each 16 of max_locks_per_transaction (lock.c
 * FastPathLockGroupsPerBackend): 128 slots at 128, a relation hashed to one group, so a full group spills to the shared
 * lock table even with others free, and each lock past the slots takes a LockManager partition LWLock, the contention
 * a busy server queues on. The target is half the slots, `target`, 64.
 *
 * The bound is a ratchet: each member holds exactly the count `counted` states for it, so a landing that raises one
 * fails here and one that lowers one states its new count in the same commit, and every member holds at most the
 * target. A member no entry states is stated with its count, at most the target, by the landing that adds it.
 *
 * Box: every member of every login the README's program exports (fixtures/readme.ts), each login compiled under the
 * snapshot generate writes for its base serving it.
 *
 * Oracle: the specification, the target and each member's count at the commit that stated it.
 */
import { assert } from "@bjornpagen/testing/assert"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { lockedMembers } from "#test/types/examples/locked-relations.dictionary.ts"
import type { LockedMember } from "#test/types/examples/locked-relations.fixtures.ts"

/**
 * Half of PostgreSQL 19's 128 fast-path slots at max_locks_per_transaction 128 (see the header).
 *
 * @limitKind product
 * @owner SLA H-6, relations locked per write transaction
 */
const target = 64

/**
 * Each member, `<login> <role> <member>`, at its count of locked relations at the commit that stated it. A count only
 * goes down: a landing that lowers one states its new count here, and none may raise one.
 */
const counted: ReadonlyMap<string, number> = new Map([
	["auth gate signIn", 9],
	["billing cashier invoice", 8],
	["billing cashier pay", 8],
	["books bookkeeper record", 13],
	["drive drive_reader folderSizes", 15],
	["metering meter charge", 12],
	["rooms front_desk book", 7],
	["school registrar myCourses", 12],
	["shop clerk cancel", 7],
	["shop clerk liveOrders", 11],
	["shop clerk setQuantity", 7],
	["tracker teammate closeTask", 8],
	["tracker teammate openTasks", 9],
	["usage_api analyst callLog", 9],
	["usage_api analyst spendByModel", 9],
	["usage_api analyst topModels", 9],
	["web member feed", 9],
	["web member write", 8]
])

export const noMemberLocksMoreRelationsThanItsBound = property.exhaust(lockedMembers, {
	box: "every member of every login the README's program exports, each compiled under its base's snapshot",
	needs: {},
	situations: [],
	check:
		() =>
		({ member, locked }: LockedMember) =>
			Effect.sync(() => {
				assert.ok(locked.kind === "counted", `${member} reaches no declared function`)
				const relations = Arr.join(
					Arr.map(locked.relations, (r) => `${r.relation} (${String(r.indexes)} indexes)`),
					", "
				)
				assert.ok(
					locked.total <= target,
					`${member} locks ${String(locked.total)} relations, past the target of ${String(target)}: ${relations}`
				)
				const stated = counted.get(member)
				assert.ok(
					stated !== undefined,
					`${member} locks ${String(locked.total)} relations and \`counted\` states none: state its count: ${relations}`
				)
				assert.equal(
					locked.total,
					stated,
					`${member} locks ${String(locked.total)} relations where \`counted\` states ${String(stated)}: a count only goes down, and its entry with it: ${relations}`
				)
			}),
	oracle: {
		kind: "specification",
		name: "the target of 64 relations locked per call, and each member at its stated count"
	},
	show: ({ member }) => member,
	kept: [],
	kills: [
		{
			file: "packages/engine/src/deploy/ledger/ledger.ts",
			original: "\ttables: [ledgerName(schema)],\n",
			replacement: "\ttables: [ledgerName(schema), filesName(schema)],\n",
			why: "A relation added to every call's flight, the fence locking the ledger's files beside the ledger: each member locks one more relation than its stated count."
		},
		{
			file: "packages/engine/src/program/planned.ts",
			original: "\t\t\t\t.indexes\n",
			replacement: "\t\t\t\t.indexes * 0\n",
			why: "The indexes of each relation a call reaches go uncounted, which the planner opens and keeps locked: a member with an indexed table counts fewer than it locks."
		}
	]
})
