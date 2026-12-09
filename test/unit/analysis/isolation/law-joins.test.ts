/**
 * A law fault names the fields its witness joins the written row to the unheld occurrence at (analysis/isolation/
 * borrows.ts lawFaults, core/certificate.ts JoinedField), and its refusal names the unit that would order their writes
 * (core/errors.ts): no tuple lock can, since the group is no single row both reference, and a concurrent insert of
 * the other row has no tuple to wait on.
 *
 * The box, metis's pin law (proctoring flow-laws.ts PinOwed ⊆ PinRequest, census L16): Room(number, room) keyed by
 * number, Ready(recording, room) keyed by recording, both insert-only and outside every unit, and Pinned(number,
 * recording); the law's witness a Room and a Ready where no Pinned is, the two joined at `room` or, as drawn, at no
 * field (an unclassed Ready, a rule reading the relation whole). Two members, `admitRoom` inserting a Room and
 * `admitReady` inserting a Ready, either judged: 2 × 2 = 4 cases.
 *
 * Oracle: the specification. The judged member's insert faults on the law at the other relation; the fault's joined
 * fields are exactly (room, room) where the witness joins them there, none where it joins at no field; and the
 * refusal's text names `declare a unit holding Room at (room) and Ready at (room)` (or Ready's first) exactly where
 * it names joined fields.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { borrowInstallation, memberBorrows } from "#compiler/analysis/isolation/borrows.ts"
import type { MemberFacts, RelationFacts, TriggerLaw } from "#compiler/analysis/isolation/facts.ts"
import type { WitnessOccurrence } from "#compiler/analysis/theory/query.ts"
import { inputField, type JoinedField } from "#compiler/core/certificate.ts"
import { CompileError } from "#compiler/core/errors.ts"
import { ParamId } from "#compiler/core/ids.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"
import { wild } from "#test/support/kernel/naming.ts"

interface Case {
	readonly judged: "Room" | "Ready"
	readonly join: "at room" | "at no field"
}

type Feature = "Room judged" | "Ready judged" | "joined at room" | "joined at no field"

const caseGen: Gen<Case> = (s) => ({
	judged: s.draw(element(["Room", "Ready"] as const)),
	join: s.draw(element(["at room", "at no field"] as const))
})

const occurrence = (
	relation: string,
	fields: ReadonlyArray<readonly [string, number]>
): WitnessOccurrence => ({
	relation,
	fields: new Map(fields),
	reads: new Set(Arr.map(fields, ([field]) => field))
})

/** The pin law: a Room and a Ready, joined as drawn, where no Pinned is. */
const pinLaw = (c: Case): TriggerLaw => ({
	law: wild.lawId("pin_owed"),
	held: { kind: "probed" },
	witnesses: [
		{
			rows: [
				occurrence("Room", [
					["number", 0],
					["room", 1]
				]),
				occurrence(
					"Ready",
					c.join === "at room"
						? [
								["recording", 2],
								["room", 1]
							]
						: []
				)
			],
			present: [],
			absent: [
				occurrence("Pinned", [
					["number", 0],
					["recording", 2]
				])
			]
		}
	]
})

const facts = (c: Case, keys: ReadonlyArray<ReadonlyArray<string>>): RelationFacts => ({
	triggerLaws: [pinLaw(c)],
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

const relations = ["Pinned", "Ready", "Room"] as const

/** The installation: Room and Ready inserted by served writes alone, Pinned too, no unit. */
const installationOf = (c: Case) =>
	borrowInstallation(
		new Map([
			["Room", facts(c, [["number"]])],
			["Ready", facts(c, [["recording"]])],
			["Pinned", facts(c, [["number", "recording"]])]
		]),
		[
			new Map(
				Arr.map(relations, (r) => [r, new Set<TablePrivilege>(["SELECT", "INSERT"])] as const)
			)
		],
		new Map(),
		new Map(),
		new Set(),
		new Set(),
		new Map(
			Arr.map(
				relations,
				(r) =>
					[r, { kind: "served", inserts: true, updates: false, deletes: [], grouped: [] }] as const
			)
		),
		new Map()
	)

/** The judged member: one insert of its relation, arbitrated at its key by its input. */
const memberOf = (c: Case): MemberFacts => {
	const key = c.judged === "Room" ? "number" : "recording"
	return {
		name: `admit${c.judged}`,
		statements: [
			{
				writes: [
					{
						relation: c.judged,
						op: "insert",
						keyedBy: "arbiter",
						sets: [],
						certain: true,
						joined: []
					}
				],
				reads: [
					{
						relation: c.judged,
						mode: "arbiter",
						base: "arbiter",
						probes: [],
						columns: [],
						group: {
							bound: [
								{
									field: key,
									by: inputField(
										{ kind: "member", slot: ParamId(c.judged), relation: c.judged },
										key
									)
								}
							]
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
}

const other = (c: Case): string => (c.judged === "Room" ? "Ready" : "Room")

/** The joined fields the oracle expects of the judged member's law fault. */
const expectedJoined = (c: Case): ReadonlyArray<JoinedField> =>
	c.join === "at room" ? [{ field: "room", occurrence: "room" }] : []

/** A law fault names the fields its witness joins the written row at, and its refusal the unit to declare there. */
export const aLawFaultNamesTheFieldsItsWitnessJoinsTheWrittenRowAtAndTheUnitThatWouldOrderThem =
	property.exhaust(finite(caseGen), {
		box: "metis's pin law: Room(number, room) and Ready(recording, room), insert-only outside every unit, owed a pin where no Pinned(number, recording) is, joined at room or at no field; admitRoom or admitReady judged",
		needs: {},
		situations: [
			"Room judged",
			"Ready judged",
			"joined at room",
			"joined at no field"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: PropertyCase<Feature>) => (c: Case) =>
			Effect.sync(() => {
				k.note(c.judged === "Room" ? "Room judged" : "Ready judged")
				k.note(c.join === "at room" ? "joined at room" : "joined at no field")
				const proof = memberBorrows(memberOf(c), installationOf(c))
				const laws = Arr.flatMap(proof.faults, (f) => (f.kind === "law" ? [f] : []))
				assert.deepEqual(
					Arr.map(laws, (f) => [f.relation, f.occurrence, f.joined]),
					[[c.judged, other(c), expectedJoined(c)]],
					`${c.judged} judged, joined ${c.join}: the law faults`
				)
				const [fault] = proof.faults
				const text =
					fault === undefined
						? ""
						: CompileError.make({
								_tag: "BorrowRefused",
								at: SourceLoc("law-joins", []),
								refused: [
									{
										member: {
											login: "proctoring",
											role: "writer",
											member: { kind: "workload", name: `admit${c.judged}` }
										},
										faults: [fault]
									}
								]
							}).message
				assert.deepEqual(
					Str.includes(`declare a unit holding ${c.judged} at (room) and ${other(c)} at (room)`)(
						text
					),
					c.join === "at room",
					`${c.judged} judged, joined ${c.join}: the refusal names the unit to declare (${text})`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a law fault's joined fields are each written field of one class with a field of the unheld occurrence, and its refusal names a unit holding both there exactly where it names some"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\t\t[...o.fields].flatMap(([occurrence, d]) => (c === d ? [{ field, occurrence }] : []))\n",
				replacement:
					"\t\t[...o.fields].flatMap(([occurrence, d]) => (c !== d ? [{ field, occurrence }] : []))\n",
				why: "A law fault that names the fields its witness does not join at sends the schema's author to a unit over the wrong fields: Room's number beside Ready's room."
			},
			{
				file: "packages/engine/src/core/errors.ts",
				original: "\t\t\treturn isNonEmpty(fault.joined)\n",
				replacement: "\t\t\treturn !isNonEmpty(fault.joined)\n",
				why: "A refusal that names a unit over no field, and none where the witness joins at room, leaves the author no fix for the pin law's write skew."
			}
		]
	})
