/**
 * A held lookup's unit key is read at the least held site of its field's class (analysis/isolation/borrows.ts
 * keyValues, leastHeldOf), whatever unit the site it finds is held under, the lookup's own among them: the call takes
 * every flight lock in one borrow statement, and its guard reads each held lookup again once they are taken, refusing
 * the call where the row it finds moved (write/borrow/plan.ts guardedSites, TransientReason `LookupMoved`). metis G2:
 * with a LATERAL's conditions keying the reads beside it, delivery's Assignment was a lookup held under Learner at a
 * child found by Valid, itself held under Learner, and metis's suite generate died of "a cycle of held borrows through
 * unit Learner" (lane GREEN5), a rule the one statement and its guard retired (lane G-RACES).
 *
 * The box: Account(clerk, person) under unit ClerkUser(clerk); Open, Valid and Assignment (child, number) under unit
 * Learner(child); TestContent(test) under unit Test(test). One member reads Account at clerk = :clerk, Open at its
 * child's class {Valid.child, Account.person}, Valid at {Open.child}, Assignment at {Open.child, Valid.child,
 * Account.person} or that class with Account.person first, each at number = :number, and deleting the TestContent it
 * reads at the test Assignment's row holds: 2 cases.
 *
 * Oracle: the specification: Account at its whole key is held under ClerkUser beneath no other held lookup, the least
 * held site of each class, so each class reaches it; no borrow's site reads a lookup held under the borrow's own unit,
 * and the delete borrows Test at the Assignment the person keys.
 */

import { assert } from "@bjornpagen/testing/assert"
import { boolean, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { borrowInstallation, memberBorrows } from "#compiler/analysis/isolation/borrows.ts"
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
	inserts: { kind: "repeatable" },
	containments: [],
	upkept: []
})

type UnitPlace =
	Parameters<typeof borrowInstallation>[2] extends ReadonlyMap<string, infer P> ? P : never

const learner: UnitPlace = { unit: "Learner", fields: [{ key: "child", field: "child" }] }

const WRITABLE: ReadonlySet<TablePrivilege> = new Set(["SELECT", "INSERT", "UPDATE", "DELETE"])

const installation = borrowInstallation(
	new Map([
		["Account", facts([["clerk"]])],
		["Open", facts([["child", "number"]])],
		["Valid", facts([["child", "number"]])],
		["Assignment", facts([["child", "number"]])],
		["TestContent", facts([["test"]])]
	]),
	[
		new Map<string, ReadonlySet<TablePrivilege>>([
			["Account", WRITABLE],
			["Open", WRITABLE],
			["Valid", WRITABLE],
			["Assignment", WRITABLE],
			["TestContent", WRITABLE]
		])
	],
	new Map<string, UnitPlace>([
		["Account", { unit: "ClerkUser", fields: [{ key: "clerk", field: "clerk" }] }],
		["Open", learner],
		["Valid", learner],
		["Assignment", learner],
		["TestContent", { unit: "Test", fields: [{ key: "test", field: "test" }] }]
	]),
	new Map(),
	new Set(),
	new Set(),
	new Map(),
	new Map()
)

const accountPerson: StoredField = { uses: [], read: 0, field: "person" }
const openChild: StoredField = { uses: [], read: 1, field: "child" }
const validChild: StoredField = { uses: [], read: 2, field: "child" }

const NUMBER = { field: "number", by: { kind: "param", name: "number" } } as const

const learnerRead = (relation: string, at: readonly [StoredField, ...StoredField[]]): ReadFact => ({
	relation,
	mode: "positive",
	base: "positive",
	probes: [],
	columns: [],
	bound: [{ field: "child", by: storedClass(at) }, NUMBER]
})

const memberOf = (personFirst: boolean): MemberFacts => ({
	name: "beacon",
	statements: [
		{
			writes: [
				{
					relation: "TestContent",
					op: "delete",
					keyedBy: "reads",
					sets: [],
					certain: false,
					joined: [[{ kind: "read", at: { cte: "statement", read: 4 } }]]
				}
			],
			reads: [
				{
					relation: "Account",
					mode: "positive",
					base: "positive",
					probes: [],
					columns: [],
					bound: [{ field: "clerk", by: { kind: "param", name: "clerk" } }]
				},
				learnerRead("Open", [validChild, accountPerson]),
				learnerRead("Valid", [openChild]),
				learnerRead(
					"Assignment",
					personFirst
						? [accountPerson, openChild, validChild]
						: [openChild, validChild, accountPerson]
				),
				{
					relation: "TestContent",
					mode: "positive",
					base: "positive",
					probes: [],
					columns: [],
					bound: [
						{ field: "test", by: { kind: "stored", at: { uses: [], read: 3, field: "test" } } }
					]
				}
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

export const aHeldLookupsKeyIsReadAtItsClasssLeastHeldSite = property.exhaust(finite(boolean), {
	box: "Account under ClerkUser, Open, Valid, Assignment under Learner, TestContent under Test; Assignment read at the class {Open.child, Valid.child, Account.person}, Account.person last or first",
	needs: {},
	situations: [],
	check: () => (personFirst: boolean) =>
		Effect.sync(() => {
			const proof = memberBorrows(memberOf(personFirst), installation)
			const order = personFirst ? "person first" : "person last"
			for (const b of proof.borrows) {
				const unit = b.lock.kind === "unit" ? b.lock.unit : undefined
				assert.deepEqual(
					Arr.filter(Arr.flatMap(b.keys, heldUnits), (u) => u === unit),
					[],
					`${order}: no site of ${unit}'s borrow reads a lookup held under ${unit}`
				)
			}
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
		name: "a held lookup keyed at its class's least held site, every class reaching the held Account"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/analysis/isolation/borrows.ts",
			original:
				'\t\t\t\t\t\t\tfound.push(\n\t\t\t\t\t\t\t\tmapNonEmpty(sought.sites, (site): FoundKey => ({\n\t\t\t\t\t\t\t\t\tkind: "found",\n\t\t\t\t\t\t\t\t\tsite,\n\t\t\t\t\t\t\t\t\tcolumn: field.field\n\t\t\t\t\t\t\t\t}))\n\t\t\t\t\t\t\t)\n',
			replacement:
				'\t\t\t\t\t\t\treturn {\n\t\t\t\t\t\t\t\tvalues: mapNonEmpty(sought.sites, (site): Chosen => ({ value: { kind: "found", site, column: field.field }, choice })),\n\t\t\t\t\t\t\t\twaits\n\t\t\t\t\t\t\t}\n',
			why: "A held lookup's key is the first site of its class, not its least held: person last, Assignment's child is read at its class's first column, Open's, a lookup held under Learner, so Learner's borrow reads a lookup held under Learner and the property fails."
		}
	]
})
