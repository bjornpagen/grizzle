/**
 * A law's occurrence no borrow of a write holds is judged by the net effect its writers' writes have on the law's view
 * (analysis/isolation/borrows.ts lawFaults' exposed, ownRows), each writer's writes as the served ChangeSets state them
 * (program/isolation/borrows.ts ServedWrites, core/certificate.ts WrittenBy): a deletion of a row the law needs absent
 * exposes nothing where the same write deletes, as wholly, the joined row it needs present, under that row's unit, and
 * writes no row of it; an insert of a row it needs present exposes nothing where the row owns a member row it needs
 * present, held only at its owner's row, which its own occurrence judges; a fresh owner's member rows are the call's
 * own; and a row whose writes hold its family owner's unit is held there.
 *
 * The box, den's seat level (den fan.fragment.ts FanLive): Hold(root, step, res, seat) under unit Seat(res), a member
 * of Claim(root, step) at its group (root, step); Claim and Ended(root, step) under unit Root(root), Claim or not; the
 * law Live's key (res, seat), Live = Hold ⋈ Claim where no Ended is; Seated's key (root, step, seat) over Hold; the
 * family's rule that no Hold is without its Claim, or not. Two members, `claim`, inserting a Claim with its Holds, and
 * `retire`, deleting Ended at root = :root and, as drawn, Claim nowhere, Claim at :root, Claim at :root while inserting
 * Claim again, or Claim at :other. Either member is judged: 2 × 4 × 2 × 2 = 32 cases.
 *
 * Oracle: the specification. `retire` is held exactly where it deletes Claim at :root, writes no Claim, and Claim is
 * under Root: every Live row it could expose loses its Claim in the same write, which no other call writes there while
 * it holds Root. `claim` is held exactly where, besides, the family's rule holds: its Holds are its own, borrowed under
 * Seat, so a second Live row at its seat is either another claim's, under the same Seat, or one `retire` exposes, none;
 * and a second Hold of its step at its seat is held at its Claim's Root, which every write of a Hold holds.
 */

import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	borrowInstallation,
	memberBorrows,
	type UnitPlace
} from "#compiler/analysis/isolation/borrows.ts"
import type {
	MemberFacts,
	ReadBinding,
	ReadFact,
	RelationFacts,
	StatementFacts,
	TriggerLaw,
	WriteFact
} from "#compiler/analysis/isolation/facts.ts"
import type { WitnessOccurrence } from "#compiler/analysis/theory/query.ts"
import { inputField } from "#compiler/core/certificate.ts"
import { ParamId } from "#compiler/core/ids.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"
import { type ChangeSetDesc, type MemberDesc, selectionQuery } from "#compiler/ir/desc.ts"
import { ServedWrites } from "#compiler/program/isolation/borrows.ts"
import { wild } from "#test/support/kernel/naming.ts"

/** What `retire` does to Claim besides deleting Ended at :root. */
type Alongside = "nothing" | "Claim at :root" | "Claim at :root, inserted again" | "Claim at :other"

interface Case {
	readonly judged: "claim" | "retire"
	readonly alongside: Alongside
	readonly familyRule: boolean
	readonly claimInUnit: boolean
}

type Feature =
	| Alongside
	| "claim judged"
	| "retire judged"
	| "no Hold without its Claim"
	| "Claim under Root"

const caseGen: Gen<Case> = (s) => ({
	judged: s.draw(element(["claim", "retire"] as const)),
	alongside: s.draw(
		element([
			"nothing",
			"Claim at :root",
			"Claim at :root, inserted again",
			"Claim at :other"
		] as const)
	),
	familyRule: s.draw(element([false, true] as const)),
	claimInUnit: s.draw(element([false, true] as const))
})

const occurrence = (
	relation: string,
	fields: ReadonlyArray<readonly [string, number]>
): WitnessOccurrence => ({
	relation,
	fields: new Map(fields),
	reads: new Set(Arr.map(fields, ([field]) => field))
})

/** Live's key: two Live rows at one (res, seat), each a Hold joined to its Claim where no Ended is. */
const liveKey: TriggerLaw = {
	law: wild.lawId("live_key"),
	held: { kind: "probed" },
	readByReference: [],
	witnesses: [
		{
			rows: [
				occurrence("Hold", [
					["root", 0],
					["step", 1],
					["res", 2],
					["seat", 3]
				]),
				occurrence("Claim", [
					["root", 0],
					["step", 1]
				]),
				occurrence("Hold", [
					["root", 4],
					["step", 5],
					["res", 2],
					["seat", 3]
				]),
				occurrence("Claim", [
					["root", 4],
					["step", 5]
				])
			],
			present: [],
			absent: [
				occurrence("Ended", [
					["root", 0],
					["step", 1]
				]),
				occurrence("Ended", [
					["root", 4],
					["step", 5]
				])
			]
		}
	]
}

/** Seated's key (root, step, seat): two Holds of one step at one seat, which only its Claim's Root holds, since every
 * write of a Hold holds its family owner's unit there. */
const seatedKey: TriggerLaw = {
	law: wild.lawId("seated_key"),
	held: { kind: "probed" },
	readByReference: [],
	witnesses: [
		{
			rows: [
				occurrence("Hold", [
					["root", 0],
					["step", 1],
					["res", 2],
					["seat", 3]
				]),
				occurrence("Hold", [
					["root", 0],
					["step", 1],
					["res", 4],
					["seat", 3]
				])
			],
			present: [],
			absent: []
		}
	]
}

/** The family's rule: no Hold without its Claim at its group. */
const holdsClaim: TriggerLaw = {
	law: wild.lawId("hold_claim"),
	held: { kind: "probed" },
	readByReference: [],
	witnesses: [
		{
			rows: [
				occurrence("Hold", [
					["root", 0],
					["step", 1]
				])
			],
			present: [],
			absent: [
				occurrence("Claim", [
					["root", 0],
					["step", 1]
				])
			]
		}
	]
}

const facts = (
	laws: ReadonlyArray<TriggerLaw>,
	keys: ReadonlyArray<ReadonlyArray<string>>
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

const relationsOf = (c: Case): ReadonlyMap<string, RelationFacts> =>
	new Map([
		[
			"Hold",
			{
				...facts(c.familyRule ? [liveKey, seatedKey, holdsClaim] : [liveKey, seatedKey], [
					["root", "step", "res"]
				]),
				families: [
					{
						owner: "Claim",
						group: [
							{ field: "root", owner: "root" },
							{ field: "step", owner: "step" }
						],
						kept: []
					}
				]
			}
		],
		["Claim", facts(c.familyRule ? [liveKey, holdsClaim] : [liveKey], [["root", "step"]])],
		["Ended", facts([liveKey], [["root", "step"]])]
	])

const root = (field: string): UnitPlace => ({ unit: "Root", fields: [{ key: "root", field }] })

const unitsOf = (c: Case): ReadonlyMap<string, UnitPlace> =>
	new Map([
		["Hold", { unit: "Seat", fields: [{ key: "res", field: "res" }] }],
		["Ended", root("root")],
		...(c.claimInUnit ? [["Claim", root("root")] as const] : [])
	])

const loc = SourceLoc("law-exposure", [])

const changeSet = (members: ReadonlyArray<MemberDesc>): ChangeSetDesc => ({
	strata: [{ members }],
	reads: [],
	bindings: [],
	boundRows: {}
})

/** A delete of `relation`'s facts whose root equals the parameter `param`, a selection of the root alone
 * (ir/desc.ts deleteSelectionOf). */
const deleteAt = (relation: string, param: string): MemberDesc => ({
	op: "delete",
	relation,
	member: {
		kind: "query",
		query: selectionQuery(
			relation,
			["root", "step"],
			new Map([["root", { kind: "param", name: param, type: { kind: "sha256" } }]]),
			loc
		)
	},
	loc
})

const insertRows = (relation: string): MemberDesc => ({
	op: "insert",
	relation,
	member: { kind: "array", slot: relation },
	loc
})

/** `retire`'s ChangeSet: Ended at :root deleted, and Claim as drawn. */
const retireDesc = (c: Case): ChangeSetDesc =>
	changeSet([
		deleteAt("Ended", "root"),
		...(c.alongside === "Claim at :root" || c.alongside === "Claim at :root, inserted again"
			? [deleteAt("Claim", "root")]
			: c.alongside === "Claim at :other"
				? [deleteAt("Claim", "other")]
				: []),
		...(c.alongside === "Claim at :root, inserted again" ? [insertRows("Claim")] : [])
	])

/** The installation: both members' writes, every relation INSERT, UPDATE and DELETE by their role. */
const installationOf = (c: Case) => {
	const served = new ServedWrites(
		[{ member: { name: "Hold" }, owner: { name: "Claim" }, shape: { kind: "counted" } }],
		new Set()
	)
	/** Each relation written as itself. */
	const itself = (relation: string) => ({ relation, deletion: "whole" as const })
	served.member(changeSet([insertRows("Claim")]), itself)
	served.member(retireDesc(c), itself)
	const all = new Set<TablePrivilege>(["SELECT", "INSERT", "UPDATE", "DELETE"])
	const relations = ["Claim", "Ended", "Hold"]
	return borrowInstallation(
		relationsOf(c),
		[new Map(Arr.map(relations, (r) => [r, all] as const))],
		unitsOf(c),
		new Map(),
		new Set(),
		new Set(),
		new Map(Arr.map(relations, (r) => [r, served.of(r)] as const)),
		new Map()
	)
}

const param = (name: string): ReadBinding => ({ kind: "param", name })
const input = (slot: string, field: string): ReadBinding =>
	inputField({ kind: "parameter", param: ParamId(slot) }, field)

const read = (
	relation: string,
	mode: ReadFact["mode"],
	bound: NonEmptyReadonlyArray<readonly [string, ReadBinding]>
): ReadFact => ({
	relation,
	mode,
	base: mode,
	probes: [],
	columns: [],
	bound: mapNonEmpty(bound, ([field, by]) => ({ field, by }))
})

const statement = (
	writes: ReadonlyArray<WriteFact>,
	reads: ReadonlyArray<ReadFact>
): StatementFacts => ({
	writes,
	reads,
	probes: [],
	cores: [],
	uses: [],
	ctes: [],
	stashes: false,
	fills: []
})

/** The judged member's statements: `claim`'s insert of Claim and its Holds, or `retire`'s deletions. */
const memberOf = (c: Case): MemberFacts => {
	if (c.judged === "claim") {
		return {
			name: "claim",
			statements: [
				statement(
					[
						{
							relation: "Claim",
							op: "insert",
							keyedBy: "arbiter",
							sets: [],
							certain: true,
							joined: []
						},
						{
							relation: "Hold",
							op: "insert",
							keyedBy: "arbiter",
							sets: [],
							certain: true,
							joined: []
						}
					],
					[
						read("Claim", "arbiter", [
							["root", input("claim", "root")],
							["step", input("claim", "step")]
						]),
						read("Hold", "arbiter", [
							["res", input("hold", "res")],
							["root", input("hold", "root")],
							["seat", input("hold", "seat")],
							["step", input("hold", "step")]
						])
					]
				)
			]
		}
	}
	const claimAt = c.alongside === "Claim at :other" ? "other" : "root"
	const deletesClaim = c.alongside !== "nothing"
	return {
		name: "retire",
		statements: [
			statement(
				[
					{
						relation: "Ended",
						op: "delete",
						keyedBy: "reads",
						sets: [],
						certain: false,
						joined: [[{ kind: "read", at: { cte: "statement", read: 0 } }]]
					},
					...(deletesClaim
						? [
								{
									relation: "Claim",
									op: "delete",
									keyedBy: "reads",
									sets: [],
									certain: false,
									joined: [[{ kind: "read", at: { cte: "statement", read: 1 } }]]
								} as const
							]
						: [])
				],
				[
					read("Ended", "positive", [["root", param("root")]]),
					...(deletesClaim ? [read("Claim", "positive", [["root", param(claimAt)]])] : [])
				]
			)
		]
	}
}

/** Whether a case's judged member is held: no law fault. */
const heldIn = (c: Case): boolean =>
	c.alongside === "Claim at :root" && c.claimInUnit && (c.judged === "retire" || c.familyRule)

const caseText = (c: Case): string =>
	`${c.judged} judged, retire deleting ${c.alongside}, ${c.familyRule ? "" : "no "}family rule, Claim ${c.claimInUnit ? "under Root" : "outside every unit"}`

/** A law no borrow holds is held by its writers' net effect on its view: a deletion that takes the joined row with it. */
export const aLawsUnheldOccurrenceIsJudgedByItsWritersNetEffectOnTheLawsView = property.exhaust(
	finite(caseGen),
	{
		box: "den's seat level: Live = Hold ⋈ Claim where no Ended is, keyed (res, seat), and Seated over Hold keyed (root, step, seat); claim inserting a Claim with its Holds under Seat(res), retire deleting Ended at :root and Claim nowhere, at :root, at :root inserted again, or at :other; the family's rule or not; Claim under Root or not; either judged",
		needs: {},
		situations: [
			"nothing",
			"Claim at :root",
			"Claim at :root, inserted again",
			"Claim at :other",
			"claim judged",
			"retire judged",
			"no Hold without its Claim",
			"Claim under Root"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: PropertyCase<Feature>) => (c: Case) =>
			Effect.sync(() => {
				k.note(c.alongside)
				k.note(c.judged === "claim" ? "claim judged" : "retire judged")
				if (c.familyRule) {
					k.note("no Hold without its Claim")
				}
				if (c.claimInUnit) {
					k.note("Claim under Root")
				}
				const proof = memberBorrows(memberOf(c), installationOf(c))
				const laws = Arr.flatMap(proof.faults, (f) =>
					f.kind === "law"
						? [`statement ${f.statement} ${f.relation}: ${f.law} reads ${f.occurrence}`]
						: []
				)
				assert.deepEqual(
					laws.length === 0,
					heldIn(c),
					`${caseText(c)}: held (law faults ${Arr.join(laws, "; ")})`
				)
			}),
		oracle: {
			kind: "specification",
			name: "an occurrence no borrow holds is exposed only where some writer's whole write can make the law's view gain a row"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/borrows.ts",
				original: "with: whole.filter((o) => o !== d && !written(o.relation))",
				replacement: "with: whole.filter((o) => o !== d)",
				why: "The positive row survives its own write: a retire that deletes Claim at :root and inserts a Claim again counts its deletion as taking Live's row with it, though the same write puts one back."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "const equal = d.fields.find((f) => f.value === e.value)",
				replacement: "const equal = d.fields.find(() => true)",
				why: "A co-deletion at another value covers: retire deleting Ended at :root and Claim at :other leaves the Claim at :root that Live's exposed row needs."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\t\t\tplace !== undefined &&\n\t\t\tplace.fields.every((f) => other.fields.some((e) => e.field === f.field)) &&\n",
				replacement: "",
				why: "A co-deletion outside every unit covers: with Claim in no unit another call inserts a Claim at :root the deletion never saw, and Live gains the row."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\t\t\tinserts.every((w) => writtenRows(w).every(({ row }) => borrowedAt(w, row, q, o)))\n",
				replacement: "\t\t\tinserts.length < 0\n",
				why: "A fresh Claim's own Holds anchor no borrow: the second Live row's Hold, under the Seat the call borrows at its own Hold's res, reads as unheld."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\twrittenPlaces(at, o.relation).some((place) =>\n",
				replacement:
					"\t\t[at.units.get(o.relation)].flatMap((p) => (p === undefined ? [] : [p])).some((place) =>\n",
				why: "A row held at its family owner's unit reads as unheld: claim's Hold leaves a second Hold of its step at its seat unheld under Seated's key, though every writer of it holds Root at its root."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\t\t\tw.absent.length === 1 &&\n",
				replacement: "\t\t\t\t\tw.absent.length === 2 &&\n",
				why: "No rule holds a Hold only at its Claim: a fresh Claim's Holds are no rows of its own, and claim's second Live row's Hold is unheld."
			}
		]
	}
)
