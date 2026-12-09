/**
 * A write of only columns families keep, of one family or several (analysis/isolation/borrows.ts keptWrites,
 * keptSites), borrows each family's owner exclusively at the groups whose kept columns it changes: where every set of
 * the family's columns is keyed (facts.ts AssignedValue `keyed`) at the member fields that hold the owner's key, at the
 * keys those bind; else at the keys the written rows hold. A family re-index updates the rows a UNION of its groups'
 * reads finds, two families' at once, each set `COALESCE((SELECT … WHERE row.g = group.g …), row.c)`
 * (program/isolation/extract.ts keyedSet): each row's other family's column changes only at that family's groups, so
 * the write borrows Assembly at the assemblies and Exam at the tests the call names, where the rows' keys, each a UNION
 * of the call's group and the other arm's found rows' field, took each owner at the keys a lookup held under the other
 * finds, a cycle no lock order meets (whole.test's step, lane UNION-X13).
 *
 * The box: Place(t, a) under unit Exam(t), a member of Asm(a) under Assembly(a), keeping nextA, and of Inst(t) under
 * Exam(t), keeping nextI. One member's statement reads Place at a = :a and at t = :t, and updates the Place rows it
 * reads at t = UNION(the first's t, :t) and a = UNION(:a, the second's a), setting nextA and nextI, each keyed at its
 * group's input or unbound: 4 cases.
 *
 * Oracle: the specification: a keyed family's owner is borrowed exclusively at its input alone; an unbound one's at the
 * rows' keys, among them a lookup held under the other owner's unit; no read borrows, the reads finding the kept rows;
 * no faults.
 */

import { assert } from "@bjornpagen/testing/assert"
import { boolean, finite, type Gen } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { borrowInstallation, memberBorrows } from "#compiler/analysis/isolation/borrows.ts"
import type {
	AssignedValue,
	FieldBinding,
	MemberFacts,
	ReadBinding,
	ReadFact,
	RelationFacts,
	UnionRows
} from "#compiler/analysis/isolation/facts.ts"
import type { Borrow } from "#compiler/core/certificate.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"

interface Case {
	readonly keyedA: boolean
	readonly keyedI: boolean
}

const caseGen: Gen<Case> = (s) => ({ keyedA: s.draw(boolean), keyedI: s.draw(boolean) })

const facts = (keys: ReadonlyArray<ReadonlyArray<string>>): RelationFacts => ({
	triggerLaws: [],
	keys,
	primary: keys[0] ?? [],
	containments: [],
	exclusions: [],
	generated: [],
	countedGroups: [],
	families: [],
	references: [],
	inserts: { kind: "repeatable" },
	upkept: []
})

const ALL: ReadonlySet<TablePrivilege> = new Set(["SELECT", "INSERT", "UPDATE", "DELETE"])

const installation = borrowInstallation(
	new Map([
		[
			"Place",
			{
				...facts([["t", "a"]]),
				families: [
					{ owner: "Asm", group: [{ field: "a", owner: "a" }], kept: ["nextA"] },
					{ owner: "Inst", group: [{ field: "t", owner: "t" }], kept: ["nextI"] }
				]
			}
		],
		["Asm", facts([["a"]])],
		["Inst", facts([["t"]])]
	]),
	[
		new Map([
			["Place", ALL],
			["Asm", ALL],
			["Inst", ALL]
		])
	],
	new Map([
		["Place", { unit: "Exam", fields: [{ key: "t", field: "t" }] }],
		["Asm", { unit: "Assembly", fields: [{ key: "a", field: "a" }] }],
		["Inst", { unit: "Exam", fields: [{ key: "t", field: "t" }] }]
	]),
	new Map(),
	new Set(),
	new Set(),
	new Map(),
	new Map()
)

const param = (name: string): ReadBinding => ({ kind: "param", name })

const stored = (read: number, field: string): ReadBinding => ({
	kind: "stored",
	at: [{ uses: [], read, field }]
})

/** The statement's one UNION's rows, each of one arm: the first's Place at :a and the second's at :t. */
const AT_UNION: UnionRows = { uses: [], union: 0 }

const placeRead = (bound: readonly [FieldBinding, ...Array<FieldBinding>]): ReadFact => ({
	relation: "Place",
	mode: "positive",
	base: "positive",
	probes: [],
	columns: [],
	group: { bound }
})

const setOf = (keyed: boolean, at: FieldBinding): AssignedValue =>
	keyed ? { kind: "keyed", at: [at] } : { kind: "unbound" }

const memberOf = (c: Case): MemberFacts => ({
	name: "step",
	statements: [
		{
			writes: [
				{
					relation: "Place",
					op: "update",
					keyedBy: "reads",
					sets: [
						{ field: "nextA", by: setOf(c.keyedA, { field: "a", by: param("a") }) },
						{ field: "nextI", by: setOf(c.keyedI, { field: "t", by: param("t") }) }
					],
					certain: false,
					joined: [
						[{ kind: "read", at: { cte: undefined, read: 2 } }],
						[{ kind: "read", at: { cte: undefined, read: 0 } }],
						[{ kind: "read", at: { cte: undefined, read: 1 } }]
					]
				}
			],
			reads: [
				placeRead([{ field: "a", by: param("a") }]),
				placeRead([{ field: "t", by: param("t") }]),
				placeRead([
					{ field: "a", by: { kind: "union", rows: AT_UNION, arms: [param("a"), stored(1, "a")] } },
					{ field: "t", by: { kind: "union", rows: AT_UNION, arms: [stored(0, "t"), param("t")] } }
				])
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

/** A unit's borrows, each site by its kind and, for a held one, the unit it is held under. */
const sitesOf = (borrows: ReadonlyArray<Borrow>, unit: string): ReadonlyArray<string> =>
	Arr.flatMap(borrows, (b) =>
		b.lock.kind === "unit" && b.lock.unit === unit
			? Arr.map(b.keys, (k) =>
					k.kind === "bound"
						? `${b.mode} bound ${Arr.join(
								Arr.map(k.keys, (key) =>
									Arr.join(
										Arr.map(key, (f) =>
											f.source.kind === "param" ? `:${f.source.name}` : f.source.kind
										),
										","
									)
								),
								" | "
							)}`
						: k.kind === "held"
							? `${b.mode} held under ${k.under.kind === "unit" ? k.under.unit : k.under.relation}`
							: `${b.mode} ${k.kind}`
				)
			: []
	)

export const aWriteOfKeptColumnsBorrowsEachFamilysOwnerAtTheGroupsItChanges = property.exhaust(
	finite(caseGen),
	{
		box: "Place(t, a) under Exam(t), a member of Asm(a) under Assembly(a) keeping nextA and of Inst(t) under Exam(t) keeping nextI; an update of the rows a UNION of Place at :a and at :t finds, setting nextA and nextI, each keyed at its group's input or unbound",
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const proof = memberBorrows(memberOf(c), installation)
				const how = `nextA ${c.keyedA ? "keyed" : "unbound"}, nextI ${c.keyedI ? "keyed" : "unbound"}`
				assert.deepEqual(proof.faults, [], `${how}: no faults`)
				const assembly = sitesOf(proof.borrows, "Assembly")
				const exam = sitesOf(proof.borrows, "Exam")
				if (c.keyedA) {
					assert.deepEqual(assembly, ["exclusive bound :a"], `${how}: Assembly at :a alone`)
				} else {
					assert.ok(
						assembly.includes("exclusive held under Exam"),
						`${how}: Assembly at the rows' keys, a lookup held under Exam among them`
					)
				}
				if (c.keyedI) {
					assert.deepEqual(exam, ["exclusive bound :t"], `${how}: Exam at :t alone`)
				} else {
					assert.ok(
						exam.includes("exclusive held under Assembly"),
						`${how}: Exam at the rows' keys, a lookup held under Assembly among them`
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "a keyed family's owner is borrowed exclusively at its input alone, an unbound one's at the rows' keys, a lookup held under the other owner among them; no faults"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\t\tif (keyed.every((sites) => sites !== undefined)) {\n\t\t\treturn keyed.flat()\n\t\t}\n",
				replacement:
					"\t\tif (keyed.every((sites) => sites !== undefined)) {\n\t\t\treturn []\n\t\t}\n",
				why: "A keyed family's owner is borrowed at no key: the write changes the family's kept columns at :a or :t holding nothing, a `key` fault; the property fails."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\tif (keyed.every((sites) => sites !== undefined)) {\n",
				replacement: "\t\tif (true) {\n",
				why: "A family whose sets are not all keyed is borrowed at the keyed ones' keys alone: an unbound set's family, its columns changed at every row the write finds, is borrowed at no key, a `key` fault; the property fails."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\treturn w.sets.every((set) => kept.some((k) => k.sets.includes(set))) ? kept : []\n",
				replacement: "\treturn kept.length === 1 ? kept : []\n",
				why: "A write of two families' kept columns is no kept write, as before UNION-X13: its target read and its writes are keyed at Place's own unit Exam, through lookups held under Assembly, beside Assembly at the rows' keys held under Exam, the cycle whole.test's step met; the property fails."
			}
		]
	}
)
