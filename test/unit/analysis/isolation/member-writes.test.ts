/**
 * A family member outside every unit is written under its owner's unit at its group (analysis/isolation/borrows.ts
 * memberBorrows' write place, ownerPlaces): every write of a member at a group writes its owner there, borrowing the
 * owner's unit exclusively at the owner's key, so the member's rows at the group change under that unit alone, an
 * append inserting at the group and a successor's update keyed there both held by it, and the append's probe of its
 * key alone (ownerArbitrated) meets at another group only a row that differs at the group. A read of the member at a whole
 * key bound to the same fields of the row another read of the member finds reads that row (sameRowBinding), so the
 * update of a predecessor found at the group is keyed at the group too. Before, an append to a counted family whose
 * members sat in no unit faulted `insert`, `update` and `borrow` (test/schedules/fin/contention.test.ts, census B12).
 *
 * The box: Owner keyed (id) in the unit Holder at id, and Member keyed (mid) in no unit, the member of a family of
 * Owner at its group field owner, every privilege granted on both, each written by served calls alone (core/certificate.ts
 * WrittenBy `served`); one member, its statement updating Owner at id = :o beside: an insert of Member at mid = :m and
 * owner = :o, its probe arbitrating mid = :m alone too; an update of Member at mid bound to the mid of a group read of
 * Member at owner = :o; or an update of Member at mid = :m alone: 3 cases. Each is proved as the installation proves it
 * (program/isolation/borrows.ts regroupedChanges): once with no group read, then again with Member's served writes
 * borrowing each group of Member the first proof read (`grouped`).
 *
 * Oracle: the specification. The insert and the predecessor's update borrow Holder exclusively at :o, the owner's
 * update's key and theirs, and fault nothing; the update at :m alone binds no key of Holder: a `key` fault of the write,
 * and nothing else, its read of Member at its whole primary key, a relation a role changes outside every declared unit,
 * a group of Member's derived unit at mid (core/certificate.ts GroupedReference, Member referencing itself), which
 * every served write of Member borrows exclusively there, its own update among them: the member locks that row
 * exclusively at :m.
 *
 * Features: each member.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	type BorrowInstallation,
	borrowInstallation,
	memberBorrows,
	keyValueText
} from "#compiler/analysis/isolation/borrows.ts"
import {
	type MemberFacts,
	type ReadFact,
	type RelationFacts,
	type WriteFact
} from "#compiler/analysis/isolation/facts.ts"
import type {
	Borrow,
	BorrowFault,
	GroupedReference,
	WrittenBy
} from "#compiler/core/certificate.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"

type Member = "an append" | "a predecessor's update" | "an update at its own key alone"

const base = {
	triggerLaws: [],
	exclusions: [],
	generated: [],
	countedGroups: [],
	containments: [],
	inserts: { kind: "repeatable" },
	references: [],
	upkept: []
} as const

const relations: ReadonlyMap<string, RelationFacts> = new Map<string, RelationFacts>([
	["Owner", { ...base, keys: [["id"]], primary: ["id"], families: [] }],
	[
		"Member",
		{
			...base,
			keys: [["mid"]],
			primary: ["mid"],
			families: [{ owner: "Owner", group: [{ field: "owner", owner: "id" }], kept: [] }]
		}
	]
])

const all: ReadonlySet<TablePrivilege> = new Set<TablePrivilege>([
	"SELECT",
	"INSERT",
	"UPDATE",
	"DELETE"
])

/** The installation, the member's writes served as `by` states them. */
const installationOf = (by: ReadonlyMap<string, WrittenBy>): BorrowInstallation =>
	borrowInstallation(
		relations,
		[
			new Map([
				["Owner", all],
				["Member", all]
			])
		],
		new Map([["Owner", { unit: "Holder", fields: [{ key: "id", field: "id" }] }]]),
		new Map(),
		new Set(),
		new Set(),
		by,
		new Map()
	)

const read = (relation: string, mode: ReadFact["mode"], bound: ReadFact["group"]): ReadFact => ({
	relation,
	mode,
	base: mode === "arbiter" ? "arbiter" : "positive",
	probes: [],
	columns: [],
	group: bound
})

/** The read of Owner at id = :o its update is keyed by. */
const ownerRead = read("Owner", "positive", {
	bound: [{ field: "id", by: { kind: "param", name: "o" } }]
})

const write = (relation: string, op: WriteFact["op"], read: number): WriteFact => ({
	relation,
	op,
	keyedBy: op === "insert" ? "arbiter" : "reads",
	joined: [[{ kind: "read", at: { cte: undefined, read } }]],
	sets: [],
	certain: false
})

/** The member's reads of Member, after Owner's (read 0), and its write of Member. */
const memberWrite = (
	m: Member
): { readonly reads: ReadonlyArray<ReadFact>; readonly write: WriteFact } => {
	switch (m) {
		case "an append":
			return {
				reads: [
					read("Member", "arbiter", {
						bound: [
							{ field: "mid", by: { kind: "param", name: "m" } },
							{ field: "owner", by: { kind: "param", name: "o" } }
						]
					}),
					read("Member", "arbiter", { bound: [{ field: "mid", by: { kind: "param", name: "m" } }] })
				],
				write: write("Member", "insert", 1)
			}
		case "a predecessor's update":
			return {
				reads: [
					read("Member", "positive", {
						bound: [{ field: "owner", by: { kind: "param", name: "o" } }]
					}),
					read("Member", "positive", {
						bound: [
							{ field: "mid", by: { kind: "stored", at: [{ uses: [], read: 1, field: "mid" }] } }
						]
					})
				],
				write: write("Member", "update", 2)
			}
		case "an update at its own key alone":
			return {
				reads: [
					read("Member", "positive", {
						bound: [{ field: "mid", by: { kind: "param", name: "m" } }]
					})
				],
				write: write("Member", "update", 1)
			}
	}
}

const memberOf = (m: Member): MemberFacts => {
	const { reads, write: written } = memberWrite(m)
	return {
		name: "m",
		statements: [
			{
				writes: [write("Owner", "update", 0), written],
				reads: [ownerRead, ...reads],
				probes: [],
				cores: [],
				uses: [],
				ctes: [],
				stashes: false,
				fills: []
			}
		]
	}
}

const expectedOf = (
	m: Member
): {
	readonly faults: ReadonlyArray<BorrowFault["kind"]>
	readonly borrows: ReadonlyArray<string>
} =>
	m === "an update at its own key alone"
		? { faults: ["key"], borrows: ["exclusive mid=:m", "exclusive id=:o"] }
		: { faults: [], borrows: ["exclusive id=:o"] }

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
										: `${f.field}=${keyValueText(f.source)}`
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

/** A family member outside every unit is written under its owner's unit at its group. */
export const aFamilyMemberOutsideEveryUnitIsWrittenUnderItsOwnersUnitAtItsGroup = property.exhaust(
	finite((s) =>
		s.draw(
			element(["an append", "a predecessor's update", "an update at its own key alone"] as const)
		)
	),
	{
		box: "Owner(id) in Holder, Member(mid) in no unit, a family member of Owner at owner; beside Owner's update at :o, an insert of Member at :m and :o, an update of Member at the mid of a group read at :o, or an update of Member at :m alone",
		needs: {},
		situations: [
			"an append",
			"a predecessor's update",
			"an update at its own key alone"
		] satisfies ReadonlyArray<Reached<Member>>,
		check: (_, k: PropertyCase<Member>) => (m: Member) =>
			Effect.sync(() => {
				k.note(m)
				const member = memberOf(m)
				/** As the pipeline compiles it (program/isolation/borrows.ts regroupedChanges): once with no group
				 * read, then again with Member's writes borrowing each group the first compile read (groupedWrites). */
				const servedBy = (
					grouped: ReadonlyArray<GroupedReference>
				): ReadonlyMap<string, WrittenBy> =>
					new Map<string, WrittenBy>([
						["Owner", { kind: "served", inserts: false, updates: true, deletes: [], grouped: [] }],
						[
							"Member",
							{
								kind: "served",
								inserts: m === "an append",
								updates: m !== "an append",
								deletes: [],
								grouped
							}
						]
					])
				const first = memberBorrows(member, installationOf(servedBy([])))
				const proof = memberBorrows(
					member,
					installationOf(
						servedBy(
							Arr.flatMap(first.groups, (g): ReadonlyArray<GroupedReference> =>
								g.child === "Member"
									? [{ relation: g.relation, fields: g.fields, columns: g.columns }]
									: []
							)
						)
					)
				)
				const expected = expectedOf(m)
				assert.deepEqual(
					Arr.map(proof.faults, (f) => f.kind),
					[...expected.faults],
					`${m}: the member's faults`
				)
				assert.deepEqual(
					Arr.map(proof.borrows, borrowText),
					[...expected.borrows],
					`${m}: the member's borrows`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a member's write outside every unit is held under its owner's unit at the group its reads bind, a predecessor found at the group keyed there too; a write at no group binds no key"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: '\t\tif (p.seal.kind === "held" || ownerArbitrated(p)) {\n',
				replacement: '\t\tif (p.seal.kind === "held") {\n',
				why: "The probe of an append's key alone, of a member a role changes, faults `borrow` though the append is held at its group (contention.test.ts's family insert's arbiter probes at member): the append fails."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\t\t\tconst place = at.units.get(w.relation) ?? ownerPlaces(at, w.relation)[0]\n",
				replacement: "\t\t\tconst place = at.units.get(w.relation)\n",
				why: "A member's write outside every unit faults `insert` and `update` though its owner's unit holds its group, as before (census B12, contention.test.ts's append to Owner's counted family); the append and the predecessor's update fail."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\t\t\tconst by = fieldBinding(at, site.read, f.field) ?? sameRowBinding(at, reach, site, f.field)\n",
				replacement: "\t\t\tconst by = fieldBinding(at, site.read, f.field)\n",
				why: "A read at a whole key bound to the row another read finds binds none of that row's other fields: the predecessor's update, found at the group, faults `borrow` (the family successor's update of contention.test.ts)."
			}
		]
	}
)
