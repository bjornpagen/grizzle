/**
 * A read of a unit's rows whose bindings bind no key of the unit is keyed where the fields it binds determine it
 * (analysis/isolation/borrows.ts determinedSite): a whole declared key of an insert-only relation, its own or one a
 * chain of its declared containments reaches (a foreign key's or a law's alike), carried from the fields it binds to
 * values the call holds, at a relation that holds the unit's key at a field the chain carries it to. Every committed
 * row's contained fields are one of the target's rows', so each row it reads lies at the one row of that relation
 * there, which no call changes: the read is held under the unit at that row's fields, a learned point lookup's. metis's
 * sitting facts, each contained in Assignment(child, number), read at `number` alone, faulted `key` at Learner though
 * Assignment's key(number) holds the child of every one of their rows (lane MAT-NODE).
 *
 * The box: Assignment(child, number, test), keyed (child, number) and (number), under the unit Learner at its field
 * child; Event(child, number, step) under Learner, keyed (child, number, step), contained in Assignment at (child,
 * number) or at number alone; Mark(child, number, step) under Learner, contained in Event at (child, number, step). One
 * member reads one of them at `number = :number` alone, and its statement stashes, so it decides. Three axes: the
 * relation read (Assignment, Event, Mark); whether a role updates Assignment; and whether Event's containment carries
 * child: 12 cases.
 *
 * Oracle: the specification. Where Assignment is insert-only and the chain carries child to it, the read is held under
 * Learner shared at Assignment's row at :number, its child; else it faults `key` at Learner, its child missing where it
 * binds number.
 */

import { assert } from "@bjornpagen/testing/assert"
import { boolean, element, finite, type Gen } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { borrowInstallation, memberBorrows } from "#compiler/analysis/isolation/borrows.ts"
import type { MemberFacts, RelationFacts } from "#compiler/analysis/isolation/facts.ts"
import type { Borrow, BorrowFault } from "#compiler/core/certificate.ts"
import { statedFieldName } from "#compiler/core/field-name.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"

type Read = "Assignment" | "Event" | "Mark"

interface Case {
	readonly read: Read
	readonly updated: boolean
	readonly carriesChild: boolean
}

const caseGen: Gen<Case> = (s) => ({
	read: s.draw(element(["Assignment", "Event", "Mark"] as const)),
	updated: s.draw(boolean),
	carriesChild: s.draw(boolean)
})

const relationFacts = (
	keys: ReadonlyArray<ReadonlyArray<string>>,
	containments: RelationFacts["containments"]
): RelationFacts => ({
	triggerLaws: [],
	keys,
	primary: keys[0] ?? [],
	exclusions: [],
	generated: [],
	countedGroups: [],
	families: [],
	references: [],
	containments,
	inserts: { kind: "repeatable" },
	upkept: []
})

/** A containment of `from`'s `fields` in `to`'s of the same names, over every row of `from`. */
const onto = (
	from: string,
	to: string,
	fields: Arr.NonEmptyReadonlyArray<string>
): RelationFacts["containments"][number] => ({
	from,
	to,
	pairs: Arr.map(fields, (f) => ({ from: statedFieldName(f), to: statedFieldName(f) })),
	selection: []
})

const learner = { unit: "Learner", fields: [{ key: "child", field: "child" }] } as const

const installationOf = (c: Case) =>
	borrowInstallation(
		new Map([
			["Assignment", relationFacts([["child", "number"], ["number"]], [])],
			[
				"Event",
				relationFacts(
					[["child", "number", "step"]],
					[onto("Event", "Assignment", c.carriesChild ? ["child", "number"] : ["number"])]
				)
			],
			[
				"Mark",
				relationFacts(
					[["child", "number", "step"]],
					[onto("Mark", "Event", ["child", "number", "step"])]
				)
			]
		]),
		[
			new Map<string, ReadonlySet<TablePrivilege>>([
				["Assignment", new Set(c.updated ? ["SELECT", "INSERT", "UPDATE"] : ["SELECT", "INSERT"])],
				["Event", new Set(["SELECT", "INSERT"])],
				["Mark", new Set(["SELECT", "INSERT"])]
			])
		],
		new Map([
			["Assignment", learner],
			["Event", learner],
			["Mark", learner]
		]),
		new Map(),
		new Set(),
		new Set(),
		new Map(),
		new Map()
	)

/** The member: one statement reading `read` at `number = :number` alone, stashing what it read. */
const memberOf = (read: Read): MemberFacts => ({
	name: "sitting",
	statements: [
		{
			writes: [],
			reads: [
				{
					relation: read,
					mode: "positive",
					base: "positive",
					probes: [],
					columns: [],
					group: { bound: [{ field: "number", by: { kind: "param", name: "number" } }] }
				}
			],
			probes: [],
			cores: [],
			uses: [],
			ctes: [],
			fills: [],
			stashes: true
		}
	]
})

/** Learner borrowed shared at the child of Assignment's row at :number. */
const atAssignment: ReadonlyArray<Borrow> = [
	{
		lock: { kind: "unit", unit: "Learner" },
		mode: "shared",
		at: "flight",
		keys: [
			{
				kind: "learned",
				relation: "Assignment",
				keys: [[{ field: "number", source: { kind: "param", name: "number" } }]],
				columns: ["child"]
			}
		]
	}
]

const unkeyed = (read: Read): ReadonlyArray<BorrowFault> => [
	{
		kind: "key",
		statement: 0,
		relation: read,
		unit: "Learner",
		missing: ["child"],
		binds: ["number"]
	}
]

export const aReadIsKeyedWhereItsBoundFieldsDetermineTheUnitKey = property.exhaust(
	finite(caseGen),
	{
		box: "Assignment keyed (child, number) and (number), Event contained in it at (child, number) or number alone, Mark contained in Event; each under Learner; one read at :number alone; Assignment updated or not",
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const proof = memberBorrows(memberOf(c.read), installationOf(c))
				const determined = !c.updated && (c.read === "Assignment" || c.carriesChild)
				const label = `${c.read}, Assignment ${c.updated ? "updated" : "insert-only"}, Event contained ${c.carriesChild ? "at (child, number)" : "at number"}`
				assert.deepEqual(proof.borrows, determined ? atAssignment : [], `${label}: the borrows`)
				assert.deepEqual(proof.faults, determined ? [] : unkeyed(c.read), `${label}: the faults`)
			}),
		oracle: {
			kind: "specification",
			name: "held at Assignment's row at :number where Assignment is insert-only and the chain carries child to it; else a key fault at child, binding number"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/seals.ts",
				original: "\treturn facts === undefined || !view.writers.insertOnly(relation)\n",
				replacement: "\treturn facts === undefined\n",
				why: "A relation a role updates fixes the key too (seals.ts fixedKey): its row at :number may move to another child while the call reads, and the updated cases are held where they must fault; the property fails."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\t\t\t\tif (place.fields.every((f) => carried.has(f.field))) {\n\t\t\t\t\tnext.push({ relation: c.to, carried })\n\t\t\t\t}\n",
				replacement: "",
				why: "No containment is followed, only the read's own keys: Event and Mark fault `key` as before MAT-NODE, and the property fails."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\tconst determined = determinedSite(at, site.read.relation, values, place, from)\n",
				replacement: "\tconst determined = undefined as LookupSite | undefined\n",
				why: "No read is keyed by what its bound fields determine, as before MAT-NODE: every case faults, and the property fails."
			}
		]
	}
)
