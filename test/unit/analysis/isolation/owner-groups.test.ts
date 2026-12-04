/**
 * A family's members are held at their group under their owner's unit (analysis/isolation/borrows.ts ownerPlaces):
 * every write of a member at a group writes its owner there, which borrows the owner's unit exclusively at the owner's
 * key, so a read of the members at the group borrows that unit shared there, and a write of a member holds the owner's
 * unit at its group: the foreign key check of a row held there and a law's row of that unit at that key are held.
 *
 * The box: Owner keyed (id) and Member keyed (mid), both in the unit Holder, Owner at id and Member at mid, Member the
 * member of a family of Owner at its group field owner, every privilege granted on both; one member: a counted read of
 * Member at owner = :o, or at no group, beside an update of Owner at id = :o, so the flight writes; or an insert of Member at mid = :m and owner = :o, whose foreign key into Owner
 * (owner → id), or into Member itself (owner → owner, a predecessor axis), PostgreSQL checks, beside a law whose
 * witness ties the written Member's owner to an Owner's id, or none: 8 cases.
 *
 * Oracle: the specification. The group read is held under Holder at :o, which the update borrows exclusively; the read
 * at no group binds no key of Holder and no owner's, a `key` fault. The insert borrows Holder exclusively at :m, its write's own unit, and holds Holder at
 * :o, its owner's: the check of Owner's row there, and of a member of the group, and the law's Owner at the written
 * row's owner, each need nothing more; no fault.
 *
 * Features: each member, each foreign key, the law and none.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { borrowInstallation, memberBorrows } from "#compiler/analysis/isolation/borrows.ts"
import {
	bindingText,
	type MemberFacts,
	type ReadFact,
	type RelationFacts
} from "#compiler/analysis/isolation/facts.ts"
import type { Borrow, BorrowFault } from "#compiler/core/certificate.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"
import { wild } from "#test/support/kernel/naming.ts"

type Member = "a group read" | "a read at no group" | "an insert"
type Reference = "into Owner" | "into Member's group"

interface Case {
	readonly member: Member
	readonly reference: Reference
	readonly law: boolean
}

type Feature = Member | Reference | "a law over Owner and Member"

const caseGen: Gen<Case> = (s) => ({
	member: s.draw(element(["a group read", "a read at no group", "an insert"] as const)),
	reference: s.draw(element(["into Owner", "into Member's group"] as const)),
	law: s.draw(element([false, true] as const))
})

const base = {
	exclusions: [],
	generated: [],
	countedGroups: [],
	inserts: { kind: "repeatable" },
	containments: [],
	upkept: []
} as const

const relations = (c: Case): ReadonlyMap<string, RelationFacts> =>
	new Map<string, RelationFacts>([
		[
			"Owner",
			{ ...base, triggerLaws: [], keys: [["id"]], primary: ["id"], families: [], references: [] }
		],
		[
			"Member",
			{
				...base,
				triggerLaws: c.law
					? [
							{
								law: wild.lawId("owned"),
								witnesses: [
									{
										rows: [
											{
												relation: "Member",
												fields: new Map([["owner", 0]]),
												reads: new Set(["owner"])
											},
											{ relation: "Owner", fields: new Map([["id", 0]]), reads: new Set(["id"]) }
										],
										present: [],
										absent: []
									}
								],
								held: { kind: "probed" }
							}
						]
					: [],
				keys: [["mid"]],
				primary: ["mid"],
				families: [{ owner: "Owner", group: [{ field: "owner", owner: "id" }], kept: [] }],
				references: [
					c.reference === "into Owner"
						? { relation: "Owner", fields: ["owner"], columns: ["id"], checked: "immediate" }
						: { relation: "Member", fields: ["owner"], columns: ["owner"], checked: "immediate" }
				]
			}
		]
	])

const all: ReadonlySet<TablePrivilege> = new Set<TablePrivilege>([
	"SELECT",
	"INSERT",
	"UPDATE",
	"DELETE"
])

const installationOf = (c: Case) =>
	borrowInstallation(
		relations(c),
		[
			new Map([
				["Owner", all],
				["Member", all]
			])
		],
		new Map([
			["Owner", { unit: "Holder", fields: [{ key: "id", field: "id" }] }],
			["Member", { unit: "Holder", fields: [{ key: "id", field: "mid" }] }]
		]),
		new Map(),
		new Set(),
		new Set(),
		new Map(),
		new Map()
	)

/** The read of Owner at id = :o its update is keyed by, beside a read of Member. */
const ownerRead: ReadFact = {
	relation: "Owner",
	mode: "positive",
	base: "positive",
	probes: [],
	own: false,
	columns: [],
	group: { bound: [{ field: "id", by: { kind: "param", name: "o" } }] }
}

/** What a case's member proves: its faults' kinds and its borrows of Holder (borrowText). */
const expectedOf = (
	member: Member
): {
	readonly faults: ReadonlyArray<BorrowFault["kind"]>
	readonly borrows: ReadonlyArray<string>
} => {
	switch (member) {
		case "a group read":
			return { faults: [], borrows: ["exclusive id=:o"] }
		case "a read at no group":
			return { faults: ["key"], borrows: ["exclusive id=:o"] }
		case "an insert":
			return { faults: [], borrows: ["exclusive id=:m"] }
	}
}

const memberOf = (c: Case): MemberFacts => ({
	name: "m",
	statements: [
		{
			writes: [
				c.member === "an insert"
					? {
							relation: "Member",
							op: "insert",
							keyedBy: "arbiter",
							sets: [],
							certain: true,
							carriers: [],
							from: []
						}
					: {
							relation: "Owner",
							op: "update",
							keyedBy: "reads",
							sets: [],
							certain: false,
							carriers: [],
							from: []
						}
			],
			reads: [
				...(c.member === "an insert" ? [] : [ownerRead]),
				c.member === "an insert"
					? {
							relation: "Member",
							mode: "arbiter",
							base: "arbiter",
							probes: [],
							own: false,
							columns: [],
							group: {
								bound: [
									{ field: "mid", by: { kind: "param", name: "m" } },
									{ field: "owner", by: { kind: "param", name: "o" } }
								]
							}
						}
					: {
							relation: "Member",
							mode: "counted",
							base: "positive",
							probes: [],
							own: false,
							columns: [],
							group:
								c.member === "a group read"
									? { bound: [{ field: "owner", by: { kind: "param", name: "o" } }] }
									: undefined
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

/** A borrow as the comparison reads it: its mode and each bound site's keys' fields with what binds them. */
const borrowText = (b: Borrow): string =>
	`${b.mode} ${Arr.join(
		Arr.map(b.keys, (k) =>
			k.kind === "bound"
				? Arr.join(
						Arr.map(k.keys, (key) =>
							Arr.join(
								Arr.map(key, (f) =>
									f.source.kind === "found"
										? `${f.field}=found`
										: `${f.field}=${bindingText(f.source)}`
								),
								","
							)
						),
						" | "
					)
				: k.kind
		),
		";"
	)}`

/** A case's text. */
const caseText = (c: Case): string => `${c.member}, ${c.reference}${c.law ? ", the law" : ""}`

/** A family's members are held at their group under their owner's unit, read or written. */
export const aFamilysMembersAreHeldAtTheirGroupUnderTheirOwnersUnitWhenReadThereOrWritten =
	property.exhaust(finite(caseGen), {
		box: "Owner(id) and Member(mid) in Holder, Member a family member of Owner at owner; a group read of Member, a read at no group, or an insert of Member under its foreign key into Owner or into its own group, beside a law tying Member's owner to Owner's id or none",
		needs: {},
		situations: [
			"a group read",
			"a read at no group",
			"an insert",
			"into Owner",
			"into Member's group",
			"a law over Owner and Member"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: PropertyCase<Feature>) => (c: Case) =>
			Effect.sync(() => {
				k.note(c.member)
				k.note(c.reference)
				if (c.law) {
					k.note("a law over Owner and Member")
				}
				const proof = memberBorrows(memberOf(c), installationOf(c))
				const expected = expectedOf(c.member)
				assert.deepEqual(
					Arr.map(proof.faults, (f) => f.kind),
					[...expected.faults],
					`${caseText(c)}: the member's faults`
				)
				assert.deepEqual(
					Arr.map(proof.borrows, borrowText),
					[...expected.borrows],
					`${caseText(c)}: the member's borrows of Holder`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a family's members read at their group borrow the owner's unit there; a member's write holds the owner's unit at its group, its checks and law rows there held"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					'\t\t\treturn key.kind === "site" ? [{ lock: owner.lock, sites: key.sites }] : []\n',
				replacement: "\t\t\treturn []\n",
				why: "A read of a family's members at their group binds no key of their own unit, a `key` fault, though every writer of a member there holds the owner's unit (test/pg/closed/absent.fixtures.ts: Member's ordered family's counted reads at owner)."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\t\t\t\t\t\twrittenPlaces(at, r.relation).some((to) => heldCheck(from, r, to))\n",
				replacement: "\t\t\t\t\t\theldCheck(from, r, place)\n",
				why: "A check of a row held only under its owner's unit at the group, a family's predecessor in its own group, faulted as at no borrowed key (absent.fixtures.ts: Member's predecessor axis into Member)."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\tconst homes = writtenPlaces(at, written.relation)\n",
				replacement: "\tconst homes = writtenPlaces(at, written.relation).slice(0, 1)\n",
				why: "A law's row of the owner's unit at the written member's group faulted as another call's to make true unseen, though the write holds that unit there (absent.fixtures.ts: the ordered family's law reading Owner from a write of Member)."
			}
		]
	})
