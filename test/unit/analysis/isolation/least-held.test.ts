/**
 * A key found at several columns of one class is read at the one whose site stands under the fewest held lookups
 * (analysis/isolation/borrows.ts leastHeldOf, keyValues, keyAt): each column holds the class's one value, and a site
 * found through another site of the value needs every borrow that one does and its own, so choosing it only adds locks.
 * metis's read-aloud stamp: once ReadAloud's arms read the sitting the stamp is for, the Assignment an arm reads beside
 * ReadAloudNeed was held under Learner at a child found at ReadAloudNeed's person, held under Person, while the call's
 * Person borrow was held under Learner, and the suite generate died of "a cycle of held borrows through unit Learner"
 * (lane READALOUD), while it ranked a held site's lock before the lock it keys, before the borrow statement took every
 * flight lock at once (write/borrow/plan.ts).
 *
 * The box: Account(clerk, person) under unit ClerkUser(clerk); Need(person) and Role(person) under unit Person(person);
 * Assignment (child, number) and Event (child, number, person) under unit Learner(child); TestContent(test) under unit
 * Test(test). One member reads Account at clerk = :clerk, Assignment at child's class {Need.person, Account.person} in
 * either order (ReadAloud's arm: Assignment beside ReadAloudNeed at its child, the sitting's child the session's
 * account's person), Need at person = Assignment.child, the arm's join, a cycle of the class the search cuts at
 * Account's site, or at the person Event's row holds, Need's site found under Event's, itself found under Account's,
 * Event at child = Account.person and Role at the person Event's row holds, a key Person is so borrowed at under
 * Learner, each Learner read at number = :number, and deletes the TestContent it reads at the test Assignment's row
 * holds: 4 cases.
 *
 * Oracle: the specification: the member's borrows have a lock order, and Test is borrowed at the Assignment held under
 * Learner at the child the Account held under ClerkUser finds, whichever column of its class comes first.
 */

import { assert } from "@bjornpagen/testing/assert"
import { boolean, element, finite, type Gen } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	borrowInstallation,
	lockOrder,
	memberBorrows
} from "#compiler/analysis/isolation/borrows.ts"
import type {
	MemberFacts,
	ReadFact,
	RelationFacts,
	StoredField
} from "#compiler/analysis/isolation/facts.ts"
import { type KeySite, siteTuples } from "#compiler/core/certificate.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"
import { storedClass } from "#test/support/stored-class.ts"

const facts = (keys: ReadonlyArray<ReadonlyArray<string>>): RelationFacts => ({
	triggerLaws: [],
	keys,
	primary: keys[0] ?? [],
	exclusions: [],
	generated: [],
	countedGroups: [],
	families: [],
	references: [],
	containments: [],
	inserts: { kind: "repeatable" },
	upkept: []
})

type UnitPlace =
	Parameters<typeof borrowInstallation>[2] extends ReadonlyMap<string, infer P> ? P : never

const learner: UnitPlace = { unit: "Learner", fields: [{ key: "child", field: "child" }] }
const person: UnitPlace = { unit: "Person", fields: [{ key: "person", field: "person" }] }

const WRITABLE: ReadonlySet<TablePrivilege> = new Set(["SELECT", "INSERT", "UPDATE", "DELETE"])

const RELATIONS = ["Account", "Need", "Assignment", "TestContent", "Event", "Role"] as const

const installation = borrowInstallation(
	new Map([
		["Account", facts([["clerk"]])],
		["Need", facts([["person"]])],
		["Assignment", facts([["child", "number"]])],
		["TestContent", facts([["test"]])],
		["Event", facts([["child", "number"]])],
		["Role", facts([["person"]])]
	]),
	[new Map<string, ReadonlySet<TablePrivilege>>(Arr.map(RELATIONS, (r) => [r, WRITABLE] as const))],
	new Map<string, UnitPlace>([
		["Account", { unit: "ClerkUser", fields: [{ key: "clerk", field: "clerk" }] }],
		["Need", person],
		["Assignment", learner],
		["TestContent", { unit: "Test", fields: [{ key: "test", field: "test" }] }],
		["Event", learner],
		["Role", person]
	]),
	new Map(),
	new Set(),
	new Set(),
	new Map(),
	new Map()
)

const stored = (read: number, field: string): StoredField => ({ uses: [], read, field })

const NUMBER = { field: "number", by: { kind: "param", name: "number" } } as const

const readAt = (relation: string, bound: ReadFact["bound"]): ReadFact => ({
	relation,
	mode: "positive",
	base: "positive",
	probes: [],
	columns: [],
	bound
})

/**
 * A case: which column of Assignment's class comes first, and where Need is read: at Assignment's child, or at the
 * person Event's row holds.
 */
interface Drawn {
	readonly needFirst: boolean
	readonly needAt: "assignment" | "event"
}

const drawnGen: Gen<Drawn> = (s) => ({
	needFirst: s.draw(boolean),
	needAt: s.draw(element(["assignment", "event"] as const))
})

const memberOf = ({ needFirst, needAt }: Drawn): MemberFacts => ({
	name: "stamp",
	statements: [
		{
			writes: [
				{
					relation: "TestContent",
					op: "delete",
					keyedBy: "reads",
					sets: [],
					certain: false,
					joined: [[{ kind: "read", at: { cte: "statement", read: 3 } }]]
				}
			],
			reads: [
				readAt("Account", [{ field: "clerk", by: { kind: "param", name: "clerk" } }]),
				readAt("Need", [
					{
						field: "person",
						by: {
							kind: "stored",
							at: needAt === "assignment" ? stored(2, "child") : stored(4, "person")
						}
					}
				]),
				readAt("Assignment", [
					{
						field: "child",
						by: storedClass(
							needFirst
								? [stored(1, "person"), stored(0, "person")]
								: [stored(0, "person"), stored(1, "person")]
						)
					},
					NUMBER
				]),
				readAt("TestContent", [{ field: "test", by: { kind: "stored", at: stored(2, "test") } }]),
				readAt("Event", [
					{ field: "child", by: { kind: "stored", at: stored(0, "person") } },
					NUMBER
				]),
				readAt("Role", [{ field: "person", by: { kind: "stored", at: stored(4, "person") } }])
			],
			probes: [],
			cores: [],
			uses: [],
			ctes: [],
			stashes: false,
			fills: []
		}
	]
})

/** The units of the held lookups a site reads, in turn through every found key. */
const heldUnits = (site: KeySite): ReadonlyArray<string> => {
	const key = Arr.flatten(siteTuples(site))
	return [
		...(site.kind === "held" && site.under.kind === "unit" ? [site.under.unit] : []),
		...Arr.flatMap(key, (k) => (k.source.kind === "found" ? heldUnits(k.source.site) : []))
	]
}

export const aKeyOfOneClassIsReadAtTheSiteUnderTheFewestHeldLookups = property.exhaust(
	finite(drawnGen),
	{
		box: "Account under ClerkUser, Need and Role under Person, Assignment and Event under Learner, TestContent under Test; Assignment read at the class {Need.person, Account.person}, Need.person first or last; Need at Assignment's child or Event's person; Role at Event's person",
		needs: {},
		situations: [],
		check: () => (drawn: Drawn) =>
			Effect.sync(() => {
				const proof = memberBorrows(memberOf(drawn), installation)
				const order = `${drawn.needFirst ? "Need.person first" : "Account.person first"}, Need at ${drawn.needAt === "assignment" ? "Assignment's child" : "Event's person"}`
				const at = {
					login: "login",
					role: "role",
					member: { kind: "workload", name: "stamp" }
				} as const
				assert.ok(
					lockOrder([{ at, borrows: proof.borrows }], []).ok,
					`${order}: the member's borrows have a lock order`
				)
				const test = Arr.findFirst(
					proof.borrows,
					(b) => b.lock.kind === "unit" && b.lock.unit === "Test"
				)
				const testKeys: ReadonlyArray<ReadonlyArray<string>> =
					test._tag === "Some" ? Arr.map(test.value.keys, (k) => [k.kind, ...heldUnits(k)]) : []
				assert.deepEqual(
					testKeys,
					[["held", "Learner", "ClerkUser"]],
					`${order}: Test is borrowed at the Assignment, held under Learner at the child the Account held under ClerkUser finds`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a class's key is read at its least-held site, so the member's borrows have a lock order"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\treturn best === undefined || held(each) < held(best) ? each : best\n",
				replacement: "\t\treturn best === undefined ? each : best\n",
				why: "A class's key is read at its first site: Need.person first, Need read at the person the Event held under Learner at Account's person holds, Test is borrowed at the Assignment held under Learner at the child Need, held under Person, finds, under three held lookups where Account's one keys it, so the call takes Learner and Person at keys it need not lock (as before READALOUD, when no lock order met them)."
			}
		]
	}
)
