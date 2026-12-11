/**
 * No member of a login locks more relations in one call's transaction than its bound (SLA H-6): each table and view
 * its call reaches, the indexes of each it keeps, and the TOAST table and index of each table it writes, as
 * lockedRelationsOf counts them (engine program/planned.ts lockedRelations), the judges, upkeeps, row checks and foreign
 * keys' checks its commit runs among them, apart for a transaction that plans each statement it runs (cold: every index
 * of a relation it scans or names an arbiter of) and one that runs each statement's cached plan (warm: the indexes its
 * plans' advice pins its scans to, every index of a scan no advice pins).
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
 * The bound is a ratchet: each member holds exactly the cold and warm counts `counted` states for it, so a landing that
 * raises one fails here and one that lowers one states its new count in the same commit, and every stated warm count, a
 * served session's steady state, is at most the target; a cold count, a session's first call or a call after an
 * invalidation, is held to its stated value alone. The members `counted` states are exactly the members the README's logins serve, each once, which every case
 * checks of the whole table: a member no entry states fails, and so does an entry no member answers.
 *
 * Box: every member of every login the README's program exports (fixtures/readme.ts), each login compiled under the
 * snapshot generate writes for its base serving it.
 *
 * Oracle: the specification, the target and each member's counts at the commit that stated them.
 */
import { assert } from "@bjornpagen/testing/assert"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { demandCount } from "#compiler/plan/migration.ts"
import { budgetMembers } from "#test/types/examples/budgets.dictionary.ts"
import { type BudgetMember, budgetMembersItems } from "#test/types/examples/budgets.fixtures.ts"

/**
 * Half of PostgreSQL 19's 128 fast-path slots at max_locks_per_transaction 128 (see the header).
 *
 * @limitKind product
 * @owner SLA H-6, relations locked per write transaction
 */
const target = 64

/**
 * Each member, `<login> <role> <member>`, at its cold and warm counts of locked relations at the commit that stated
 * them. A count only goes down: a landing that lowers one states its new count here, and none may raise one.
 */
const countedEntries = [
	["auth gate signIn", 13, 12],
	["billing cashier invoice", 7, 7],
	["billing cashier pay", 9, 9],
	["books bookkeeper record", 16, 16],
	["drive drive_reader folderSizes", 12, 10],
	["metering meter charge", 15, 15],
	["rooms front_desk book", 11, 11],
	["school registrar myCourses", 9, 9],
	["shop clerk cancel", 14, 14],
	["shop clerk liveOrders", 9, 8],
	["shop clerk setQuantity", 9, 8],
	["tracker teammate closeTask", 10, 8],
	["tracker teammate openTasks", 8, 7],
	["usage_api analyst callLog", 8, 8],
	["usage_api analyst spendByModel", 8, 7],
	["usage_api analyst topModels", 8, 7],
	["web member feed", 9, 9],
	["web member write", 10, 9]
] as const

const counted: ReadonlyMap<string, { readonly cold: number; readonly warm: number }> = new Map(
	Arr.map(countedEntries, ([member, cold, warm]) => [member, { cold, warm }] as const)
)

export const noMemberLocksMoreRelationsThanItsBound = property.exhaust(budgetMembers, {
	box: "every member of every login the README's program exports, each compiled under its base's snapshot",
	needs: {},
	situations: [],
	check:
		() =>
		({ member, locked }: BudgetMember) =>
			Effect.sync(() => {
				switch (locked.kind) {
					case "partial":
						return assert.fail(
							`${member} reaches the declared functions ${Arr.join(locked.functions, ", ")}, whose bodies no count reads: its count is partial`
						)
					case "counted": {
						const relations = Arr.join(
							Arr.map(
								locked.relations,
								(r) =>
									`${r.relation} (cold ${String(demandCount(r.cold, r.indexes))}, warm ${String(demandCount(r.warm, r.indexes))} of ${String(r.indexes)} indexes, ${String(r.toast)} TOAST)`
							),
							", "
						)
						assert.deepEqual(
							Arr.filter(countedEntries, ([, , warm]) => warm > target),
							[],
							`members stated past the target of ${String(target)} warm`
						)
						const stated = counted.get(member)
						const now = `cold ${String(locked.cold)}, warm ${String(locked.warm)}`
						assert.ok(
							stated !== undefined,
							`${member} locks ${now} and \`counted\` states none: state its counts: ${relations}`
						)
						assert.equal(counted.size, countedEntries.length, "`counted` states each member once")
						assertThat(
							[...counted.keys()],
							setOf(Arr.map(budgetMembersItems, (m) => m.member)),
							"`counted` states exactly the members the README's logins serve"
						)
						return assert.deepEqual(
							{ cold: locked.cold, warm: locked.warm },
							stated,
							`${member} locks ${now} where \`counted\` states cold ${String(stated.cold)}, warm ${String(stated.warm)}: a count only goes down, and its entry with it: ${relations}`
						)
					}
				}
			}),
	oracle: {
		kind: "specification",
		name: "the target of 64 relations locked per warm call, and each member at its stated cold and warm counts"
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
			why: "The indexes of each relation a call reaches go uncounted where it keeps all of them, which the planner opens and keeps locked: every member counts fewer than it locks."
		},
		{
			file: "packages/engine/src/program/planned.ts",
			original: "\t\t\t\ttoast: met.written ? planned.toast : 0\n",
			replacement: "\t\t\t\ttoast: 0\n",
			why: "The TOAST table and index of each table a call writes go uncounted, which storing or deleting a value out of line keeps locked (toast_internals.c toast_save_datum, toast_delete_datum): a member that writes a table of an unbounded text counts two fewer than it may lock."
		},
		{
			file: "packages/engine/src/program/planned.ts",
			original:
				"\t\t\tfor (const locked of trigger.locks) {\n\t\t\t\tthis.met(locked, false)\n\t\t\t}\n",
			replacement: "",
			why: "The other end of a foreign key a call's write fires goes uncounted, the referenced table and key index its check probes (ri_triggers.c ri_FastPathCheck): a member that inserts a referencing row of a table it reads nothing of counts fewer than it locks."
		},
		{
			file: "packages/engine/src/program/planned.ts",
			original: "): ScanPins => pinsOf(plannedPlan(joinPlans(plans), resolve), advice)\n",
			replacement: "): ScanPins => noPins\n",
			why: "A served member's own scans counted unpinned, every index of each warm, as though its advice fixed no scan: a member whose read is pinned to one of its table's indexes counts more warm than its stated count."
		},
		{
			file: "packages/engine/src/physical/planned/graph.ts",
			original: "\t\tmeet({ relation, cold: allIndexes, warm: noIndexes })\n",
			replacement: "\t\tmeet({ relation, cold: allIndexes, warm: allIndexes })\n",
			why: "An ON CONFLICT target counted with every index warm, which a cached plan's insert releases at its end: closeTask's upsert of its task counts more warm than its stated count."
		}
	]
})
