/**
 * A stored relation is made absent, and so a law's need of a row of it absent is another call's to meet unseen, only
 * where some role writes a side of a holder that can withdraw one of its rows (analysis/isolation/borrows.ts
 * borrowInstallation, analysis/theory/unit.ts StoredUpkeep `withdrawing`), a stored holder's as its own holders'
 * writers make it, to a fixpoint, and never under a sealed unit: the judge's upkeep deletes only the stored rows its
 * definition no longer derives (physical/ddl/rules.ts), so every other row it commits stays.
 *
 * The box, metis's award key (xp-flow award-requests.ts XpXpAwardKey ⊆ AwardDemanded, over the stored SittingEnd): a
 * served insert of Key(child, number), no unit's, under the law that each key's sitting ended, its witness a Key where
 * no End(child, stage) is, joined at no field (the sitting's number read through a cast). End is stored in the
 * learner's unit, sealed or not, and withdrawn by: no side; Part's removed rows; Bar's added rows; or the removed rows
 * of Ends, a stored relation in turn withdrawn by Part's removed rows. Part is written by insert or by insert and
 * delete, Bar inserted or written by no role: 2 × 4 × 2 × 2 = 32 cases.
 *
 * Oracle: the specification restated as a model (`absentModel`). End is made absent exactly where its unit is not
 * sealed and some side it withdraws by is made: Part's removed rows where some role deletes Part, Bar's added rows
 * where some role inserts Bar, Ends's removed rows where Ends is made absent by the same rule; and the insert of a key
 * faults on the law at End exactly there.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import {
	borrowInstallation,
	memberBorrows,
	type UnitPlace
} from "#compiler/analysis/isolation/borrows.ts"
import type { MemberFacts, RelationFacts, TriggerLaw } from "#compiler/analysis/isolation/facts.ts"
import type { WitnessOccurrence } from "#compiler/analysis/theory/query.ts"
import type { HolderSide } from "#compiler/analysis/theory/unit.ts"
import { inputField } from "#compiler/core/certificate.ts"
import { ParamId } from "#compiler/core/ids.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"
import { wild } from "#test/support/kernel/naming.ts"

interface Case {
	readonly withdrawnBy: "nothing" | "Part removed" | "Bar added" | "Ends removed"
	readonly part: "inserted" | "deleted"
	readonly bar: "inserted" | "unwritten"
	readonly unit: "sealed" | "unsealed"
}

type Feature =
	| `withdrawn by ${Case["withdrawnBy"]}`
	| "Part deleted"
	| "Bar inserted"
	| "sealed"
	| "unsealed"
	| "made absent"
	| "never absent"

const caseGen: Gen<Case> = (s) => ({
	withdrawnBy: s.draw(element(["nothing", "Part removed", "Bar added", "Ends removed"] as const)),
	part: s.draw(element(["inserted", "deleted"] as const)),
	bar: s.draw(element(["inserted", "unwritten"] as const)),
	unit: s.draw(element(["sealed", "unsealed"] as const))
})

const occurrence = (
	relation: string,
	fields: ReadonlyArray<readonly [string, number]>
): WitnessOccurrence => ({
	relation,
	fields: new Map(fields),
	reads: new Set(Arr.map(fields, ([field]) => field))
})

/** The law each key's sitting ended: a Key where no End is, joined at no field. */
const endedLaw: TriggerLaw = {
	law: wild.lawId("key_in_ended"),
	held: { kind: "probed" },
	witnesses: [
		{
			rows: [
				occurrence("Key", [
					["child", 0],
					["number", 1]
				])
			],
			present: [],
			absent: [
				occurrence("End", [
					["child", 2],
					["stage", 3]
				])
			]
		}
	]
}

const facts = (
	keys: ReadonlyArray<ReadonlyArray<string>>,
	laws: ReadonlyArray<TriggerLaw>
): RelationFacts => ({
	triggerLaws: laws,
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

const learner = (field: string): UnitPlace => ({
	unit: "Learner",
	fields: [{ key: "child", field }]
})

/** The sides End is withdrawn by, and the stored relations in the order the installation lists them: End before Ends,
 * so only the fixpoint reads Ends made absent by Part's deletes. */
const storedOf = (c: Case): ReadonlyMap<string, ReadonlyArray<HolderSide>> => {
	const end = (
		{
			nothing: [],
			"Part removed": [{ relation: "Part", side: "removed" }],
			"Bar added": [{ relation: "Bar", side: "added" }],
			"Ends removed": [{ relation: "Ends", side: "removed" }]
		} satisfies Record<Case["withdrawnBy"], ReadonlyArray<HolderSide>>
	)[c.withdrawnBy]
	return new Map<string, ReadonlyArray<HolderSide>>([
		["End", end],
		["Ends", [{ relation: "Part", side: "removed" }]]
	])
}

const installationOf = (c: Case) =>
	borrowInstallation(
		new Map([
			["Key", facts([["child", "number"]], [endedLaw])],
			["End", facts([["child", "stage"]], [])],
			["Ends", facts([["child", "stage"]], [])],
			["Part", facts([["child", "stage"]], [])],
			["Bar", facts([["child", "stage"]], [])]
		]),
		[
			new Map<string, ReadonlySet<TablePrivilege>>([
				["Key", new Set<TablePrivilege>(["SELECT", "INSERT"])],
				[
					"Part",
					new Set<TablePrivilege>(
						c.part === "deleted" ? ["SELECT", "INSERT", "DELETE"] : ["SELECT", "INSERT"]
					)
				],
				...(c.bar === "inserted"
					? [["Bar", new Set<TablePrivilege>(["SELECT", "INSERT"])] as const]
					: [])
			])
		],
		new Map([
			["End", learner("child")],
			["Ends", learner("child")],
			["Part", learner("child")],
			["Bar", learner("child")]
		]),
		storedOf(c),
		c.unit === "sealed" ? new Set(["Learner"]) : new Set(),
		new Set(),
		new Map([
			["Key", { kind: "served", inserts: true, updates: false, deletes: [], grouped: [] }] as const
		]),
		new Map()
	)

/** A field of the key, bound by the call's input. */
const keyBound = (field: string) => ({
	field,
	by: inputField(ParamId("Key"), { kind: "relation", relation: "Key" }, field)
})

/** The insert of a key, arbitrated at its key by its input. */
const requestKey: MemberFacts = {
	name: "requestKey",
	statements: [
		{
			writes: [
				{
					relation: "Key",
					op: "insert",
					keyedBy: "arbiter",
					sets: [],
					certain: true,
					from: [],
					carriers: []
				}
			],
			reads: [
				{
					relation: "Key",
					mode: "arbiter",
					base: "arbiter",
					probes: [],
					own: false,
					columns: [],
					group: {
						bound: [keyBound("child"), keyBound("number")]
					}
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
}

/** Whether the model makes a stored relation absent: unsealed, and some side it is withdrawn by made. */
const absentModel = (c: Case): boolean => {
	if (c.unit === "sealed") {
		return false
	}
	const partRemoved = c.part === "deleted"
	switch (c.withdrawnBy) {
		case "nothing":
			return false
		case "Part removed":
		case "Ends removed":
			return partRemoved
		case "Bar added":
			return c.bar === "inserted"
	}
}

/** A stored relation is made absent only where a side it is withdrawn by is made, and only there faults a law's need. */
export const aStoredRelationIsMadeAbsentOnlyWhereSomeRoleWritesASideThatWithdrawsItsRows =
	property.exhaust(finite(caseGen), {
		box: "metis's award key: Key(child, number) inserted under the law that no Key is where no stored End(child, stage) is, joined at no field; End in the learner's unit, sealed or not, withdrawn by nothing, Part's removed rows, Bar's added rows or a stored Ends's removed rows, Part inserted or deleted, Bar inserted or unwritten",
		needs: {},
		situations: [
			"withdrawn by nothing",
			"withdrawn by Part removed",
			"withdrawn by Bar added",
			"withdrawn by Ends removed",
			"Part deleted",
			"Bar inserted",
			"sealed",
			"unsealed",
			"made absent",
			"never absent"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: PropertyCase<Feature>) => (c: Case) =>
			Effect.sync(() => {
				k.note(`withdrawn by ${c.withdrawnBy}`)
				if (c.part === "deleted") {
					k.note("Part deleted")
				}
				if (c.bar === "inserted") {
					k.note("Bar inserted")
				}
				k.note(c.unit)
				const absent = absentModel(c)
				k.note(absent ? "made absent" : "never absent")
				const at = installationOf(c)
				assert.deepEqual(
					at.made.get("End")?.has("absent") ?? false,
					absent,
					`${Formatter.format(c)}: End made absent`
				)
				assert.deepEqual(at.changed.has("End"), absent, `${Formatter.format(c)}: End changed`)
				const laws = Arr.flatMap(memberBorrows(requestKey, at).faults, (f) =>
					f.kind === "law" ? [[f.relation, f.occurrence] as const] : []
				)
				assert.deepEqual(
					laws,
					absent ? [["Key", "End"] as const] : [],
					`${Formatter.format(c)}: the key's law faults`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the rule restated as a model (absentModel): a stored relation is made absent exactly where its unit is unsealed and some role makes a side it is withdrawn by, a stored holder's by the same rule; a law's need of it absent faults exactly there"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\t\twithdrawing.some(withdrawn)\n",
				replacement: "\t\t\t\ttrue\n",
				why: "Every stored relation read as made absent by its upkeep, as before: metis's award and gap-analysis keys over SittingEnd, which no served write withdraws a row of, refused in submit and the request suite."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					'\t\tmade.get(side.relation)?.has(side.side === "removed" ? "absent" : "present") ?? false\n',
				replacement:
					'\t\tmade.get(side.relation)?.has(side.side === "removed" ? "present" : "absent") ?? false\n',
				why: "A holder's removed rows read as made by its inserts: a stored relation over insert-only rows read as losing them, and one negating a relation some role inserts read as never losing a row, its law's need unheld and unfaulted."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\t\tgrew = true\n",
				replacement: "\t\t\t\tgrew = false\n",
				why: "No fixpoint: a stored relation withdrawn by a stored holder listed after it is read as never absent, though the holder's own holder is deleted, so a law's need of it absent goes unfaulted."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\t\t(unit === undefined || !sealed.has(unit)) &&\n",
				replacement: "\t\t\t\ttrue &&\n",
				why: "A stored relation under a sealed unit read as made absent, though its founding's upkeep alone writes it, once, by inserts."
			}
		]
	})
