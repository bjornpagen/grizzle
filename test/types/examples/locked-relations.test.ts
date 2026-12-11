/**
 * No member of a login locks more relations in one call's transaction than its bound (SLA H-6): each table and view
 * its call reaches, every index of each, and the TOAST table and index of each table it writes, as lockedRelationsOf
 * counts them (engine program/planned.ts lockedRelations), the judges, upkeeps, row checks and foreign keys' checks its
 * commit runs among them.
 *
 * PostgreSQL 19 keeps a backend's weak relation locks (AccessShare, RowShare, RowExclusive: every lock a served call
 * takes) in its fast-path slots: pg_nextpower2_32(max_locks_per_transaction) / 16 groups of 16 (postinit.c
 * InitializeFastPathLocks), 8 groups at the default 128, each relation hashed to one group by its OID (lock.c
 * FAST_PATH_REL_GROUP). A lock goes to the shared lock table, under a LockManager partition LWLock, the contention a
 * busy server queues on, where its group already holds 16 relations, a further mode of a relation already in a full
 * group among them, whatever the other groups hold. The target, `target`, is half the slots, 64: 8 relations a group
 * where the OIDs spread evenly, which leaves a full group unlikely but possible; it bounds the load, and no count
 * keeps a call clear of the shared table, since 17 relations of one group spill.
 *
 * The bound is a ratchet: each member holds exactly the count `counted` states for it, so a landing that raises one
 * fails here and one that lowers one states its new count in the same commit, and every stated count is at most the
 * target. The members `counted` states are exactly the members the README's logins serve, each once, which every case
 * checks of the whole table: a member no entry states fails, and so does an entry no member answers.
 *
 * Box: every member of every login the README's program exports (fixtures/readme.ts), each login compiled under the
 * snapshot generate writes for its base serving it.
 *
 * Oracle: the specification, the target and each member's count at the commit that stated it.
 */
import { assert } from "@bjornpagen/testing/assert"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { lockedMembers } from "#test/types/examples/locked-relations.dictionary.ts"
import {
	type LockedMember,
	lockedMembersItems
} from "#test/types/examples/locked-relations.fixtures.ts"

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
const countedEntries = [
	["auth gate signIn", 13],
	["billing cashier invoice", 8],
	["billing cashier pay", 10],
	["books bookkeeper record", 17],
	["drive drive_reader folderSizes", 15],
	["metering meter charge", 16],
	["rooms front_desk book", 11],
	["school registrar myCourses", 12],
	["shop clerk cancel", 11],
	["shop clerk liveOrders", 11],
	["shop clerk setQuantity", 9],
	["tracker teammate closeTask", 10],
	["tracker teammate openTasks", 9],
	["usage_api analyst callLog", 9],
	["usage_api analyst spendByModel", 9],
	["usage_api analyst topModels", 9],
	["web member feed", 9],
	["web member write", 10]
] as const

const counted: ReadonlyMap<string, number> = new Map(countedEntries)

export const noMemberLocksMoreRelationsThanItsBound = property.exhaust(lockedMembers, {
	box: "every member of every login the README's program exports, each compiled under its base's snapshot",
	needs: {},
	situations: [],
	check:
		() =>
		({ member, locked }: LockedMember) =>
			Effect.sync(() => {
				switch (locked.kind) {
					case "declared":
						return assert.fail(
							`${member} reaches the declared functions ${Arr.join(locked.functions, ", ")}, whose relations no count reads`
						)
					case "counted": {
						const relations = Arr.join(
							Arr.map(
								locked.relations,
								(r) => `${r.relation} (${String(r.indexes)} indexes, ${String(r.toast)} TOAST)`
							),
							", "
						)
						assert.equal(counted.size, countedEntries.length, "`counted` states each member once")
						assertThat(
							[...counted.keys()],
							setOf(Arr.map(lockedMembersItems, (m) => m.member)),
							"`counted` states exactly the members the README's logins serve"
						)
						assert.deepEqual(
							Arr.filter(countedEntries, ([, n]) => n > target),
							[],
							`members stated past the target of ${String(target)}`
						)
						const stated = counted.get(member)
						assert.ok(
							stated !== undefined,
							`${member} locks ${String(locked.total)} relations and \`counted\` states none: state its count: ${relations}`
						)
						return assert.equal(
							locked.total,
							stated,
							`${member} locks ${String(locked.total)} relations where \`counted\` states ${String(stated)}: a count only goes down, and its entry with it: ${relations}`
						)
					}
				}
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
			original: "\t\t\t\tindexes: planned.indexes,\n",
			replacement: "\t\t\t\tindexes: 0,\n",
			why: "The indexes of each relation a call reaches go uncounted, which the planner opens and keeps locked: every member counts fewer than it locks."
		},
		{
			file: "packages/engine/src/program/planned.ts",
			original: '\t\t\t\ttoast: access === "written" ? planned.toast : 0\n',
			replacement: "\t\t\t\ttoast: 0\n",
			why: "The TOAST table and index of each table a call writes go uncounted, which storing or deleting a value out of line keeps locked (toast_internals.c toast_save_datum, toast_delete_datum): a member that writes a table of an unbounded text counts two fewer than it may lock."
		},
		{
			file: "packages/engine/src/program/planned.ts",
			original:
				'\t\t\tfor (const locked of trigger.locks) {\n\t\t\t\tthis.met(locked, "read")\n\t\t\t}\n',
			replacement: "",
			why: "The other end of a foreign key a call's write fires goes uncounted, the referenced table and key index its check probes (ri_triggers.c ri_FastPathCheck): a member that inserts a referencing row of a table it reads nothing of counts fewer than it locks."
		}
	]
})
