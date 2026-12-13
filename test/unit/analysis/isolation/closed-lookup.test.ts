/**
 * A positive point lookup of a closed relation at any whole declared key is `learned`, whether or not the relation sits
 * in a unit (analysis/isolation/borrows.ts siteOfLookup): no role updates or deletes the relation, so its row there,
 * once committed, never changes, and its fields key the units of the rows it finds. metis L4: Assignment sits in unit
 * Learner(child) and is closed, and its declared key `number` alone keys reads of start, startAsStudent,
 * submitAsStudent and submit; a lookup of a unit's relation found a site only where a unit key held it, so each read
 * the Assignment at :number keys (Test, TestReadAloud, ReadAloudNeed, ExpiryHeld, SittingEvent) was a `key` fault: 28
 * faults over metis's suite generate (lane CLOSED-LOOKUP).
 *
 * The box: Assignment(child, number, test) under unit Learner(child), its declared keys (child, number) and (number),
 * closed (SELECT and INSERT) or open (UPDATE and DELETE too); TestContent(test) under unit Test(test). One member reads
 * Assignment at number = :number and TestContent at the test that row holds, and deletes that TestContent: 2 cases.
 *
 * Oracle: the specification. Closed, the delete borrows Test exclusively at the test the learned Assignment holds, and
 * the read of Assignment holds Learner at the child its key determines. Open, no lookup at number holds the row, so the
 * read of Assignment is a `key` fault, and the read and the delete of TestContent, at no key of Test, are one: the same
 * record whichever of its statement's reads and writes finds it, which a member states once
 * (analysis/isolation/borrows.ts memberBorrows).
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { borrowInstallation, memberBorrows } from "#compiler/analysis/isolation/borrows.ts"
import type { MemberFacts, RelationFacts } from "#compiler/analysis/isolation/facts.ts"
import type {
	Borrow,
	BorrowFault,
	KeyField,
	KeySite,
	KeyTuples
} from "#compiler/core/certificate.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"

type Feature = "Assignment closed" | "Assignment open"

const closedGen: Gen<boolean> = (s) => s.draw(element([false, true] as const))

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

const WRITABLE: ReadonlySet<TablePrivilege> = new Set(["SELECT", "INSERT", "UPDATE", "DELETE"])
const CLOSED: ReadonlySet<TablePrivilege> = new Set(["SELECT", "INSERT"])

const installationOf = (closed: boolean) =>
	borrowInstallation(
		new Map([
			["Assignment", facts([["child", "number"], ["number"]])],
			["TestContent", facts([["test"]])]
		]),
		[
			new Map<string, ReadonlySet<TablePrivilege>>([
				["Assignment", closed ? CLOSED : WRITABLE],
				["TestContent", WRITABLE]
			])
		],
		new Map<string, UnitPlace>([
			["Assignment", { unit: "Learner", fields: [{ key: "child", field: "child" }] }],
			["TestContent", { unit: "Test", fields: [{ key: "test", field: "test" }] }]
		]),
		new Map(),
		new Set(),
		new Set(),
		new Map(),
		new Map()
	)

const member: MemberFacts = {
	name: "start",
	statements: [
		{
			writes: [
				{
					relation: "TestContent",
					op: "delete",
					keyedBy: "reads",
					sets: [],
					certain: false,
					joined: [[{ kind: "read", at: { cte: "statement", read: 1 } }]]
				}
			],
			reads: [
				{
					relation: "Assignment",
					mode: "positive",
					base: "positive",
					probes: [],
					columns: [],
					bound: [{ field: "number", by: { kind: "param", name: "number" } }]
				},
				{
					relation: "TestContent",
					mode: "positive",
					base: "positive",
					probes: [],
					columns: [],
					bound: [
						{ field: "test", by: { kind: "stored", at: { uses: [], read: 0, field: "test" } } }
					]
				}
			],
			fills: [],
			probes: [],
			cores: [],
			uses: [],
			ctes: [],
			stashes: false
		}
	]
}

const fieldText = (f: KeyField): string =>
	`${f.field}=${f.source.kind === "found" ? `${siteText(f.source.site)}.${f.source.column}` : f.source.kind}`

const keysText = (keys: KeyTuples): string =>
	Arr.join(
		Arr.map(keys, (key) => Arr.join(Arr.map(key, fieldText), ",")),
		" | "
	)

const siteText = (k: KeySite): string =>
	k.kind === "bound"
		? `bound ${keysText(k.keys)}`
		: k.kind === "delta"
			? k.kind
			: k.kind === "unfounded"
				? `unfounded ${k.unit}(${keysText(k.keys)})`
				: `${k.kind} ${k.relation}(${keysText(k.keys)}).${Arr.join(k.columns, ",")}`

const borrowText = (b: Borrow): string =>
	`${b.lock.kind === "unit" ? b.lock.unit : b.lock.relation} ${b.mode} ${Arr.join(Arr.map(b.keys, siteText), ";")}`

const faultText = (f: BorrowFault): string => `${f.kind} ${f.relation}`

const expected = (
	closed: boolean
): { readonly faults: ReadonlyArray<string>; readonly borrows: ReadonlyArray<string> } =>
	closed
		? {
				faults: [],
				borrows: [
					"Learner shared learned Assignment(number=param).child",
					"Test exclusive learned Assignment(number=param).test"
				]
			}
		: { faults: ["key TestContent", "key Assignment"], borrows: [] }

export const aClosedRelationsLookupAtAnyWholeDeclaredKeyIsLearned = property.exhaust(
	finite(closedGen),
	{
		box: "Assignment(child, number, test) under Learner(child), keyed (child, number) and (number), closed or open; TestContent(test) under Test(test), read and deleted at the test of the Assignment at number = :number",
		needs: {},
		situations: ["Assignment closed", "Assignment open"] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: PropertyCase<Feature>) => (closed: boolean) =>
			Effect.sync(() => {
				const text = closed ? "Assignment closed" : "Assignment open"
				k.note(text)
				const proof = memberBorrows(member, installationOf(closed))
				const want = expected(closed)
				assert.deepEqual(Arr.map(proof.faults, faultText), [...want.faults], `${text}: the faults`)
				assert.deepEqual(
					Arr.map(proof.borrows, borrowText),
					[...want.borrows],
					`${text}: the borrows`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a closed relation's row at a whole declared key never changes once committed, so a lookup there is learned whatever unit the relation sits in"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\treturn declared === undefined ||\n",
				replacement: "\treturn places.length > 0 ||\n\t\tdeclared === undefined ||\n",
				why: "A unit's relation is looked up only where a unit key holds it, as before CLOSED-LOOKUP: closed Assignment at number finds no site, and the TestContent its row keys is read and deleted at no key of Test, `key` faults (metis start#2 Test, L4)."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\tfaults.getOrInsert(canonicalTextOf(f), f)\n",
				replacement: "\t\tfaults.getOrInsert(JSON.stringify(f), f)\n",
				why: "A member's faults are kept once by their JSON text, as distinctFaults kept them before: open, the key fault of TestContent's delete and the same of its read, whose record states its keys in another order, are both kept, and the open case's faults name TestContent twice."
			}
		]
	}
)
