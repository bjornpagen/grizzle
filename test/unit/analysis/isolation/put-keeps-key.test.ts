/**
 * A put keeps its key: it leaves a row at each value of its relation's primary key it writes, the row it finds there
 * kept or its fields outside the key set (program/isolation/borrows.ts ServedWrites), and no served update changes a
 * field of the key, so a law's occurrence that reads only fields of its relation's primary key is exposed by none of its
 * writers' puts, only by a deletion of the row (analysis/isolation/borrows.ts lawFaults' exposed, RelationFacts
 * `primary`); at a key holding a range, a put displaces each row its range overlaps, at another value of the key.
 *
 * The box, metis's legacy objects (L14): Object(source, key, version) and its field body outside the key, written by
 * puts, its key of scalars or holding a range, and deleted too or not; Recording(key, version), written by inserts; the
 * law Recording ⊆ select(Object, source = 'recordings') at (key, version), its target reading the key alone or body
 * too (WitnessOccurrence `reads`); neither under a unit. Either write is judged, a Recording's insert or an Object's put
 * (its UPDATE ... FROM): 2 × 2 × 2 × 2 = 16 cases.
 *
 * Oracle: the specification. The judged write is held, no law fault, exactly where no writer of Object can make its
 * row absent at the key the law reads: its key is of scalars, no call deletes it, and the target reads no field outside
 * the key.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { borrowInstallation, memberBorrows } from "#compiler/analysis/isolation/borrows.ts"
import type {
	MemberFacts,
	RelationFacts,
	TriggerLaw,
	WriteFact
} from "#compiler/analysis/isolation/facts.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"
import type { ChangeSetDesc, MemberDesc } from "#compiler/ir/desc.ts"
import { ServedWrites } from "#compiler/program/isolation/borrows.ts"
import { wild } from "#test/support/kernel/naming.ts"

interface Case {
	readonly judged: "Recording's insert" | "Object's put"
	readonly key: "scalars" | "a range"
	readonly deleted: boolean
	readonly reads: "the key" | "the key and body"
}

type Feature =
	| Case["judged"]
	| "a key of scalars"
	| "a key holding a range"
	| "Object deleted"
	| "a target reading body"

const caseGen: Gen<Case> = (s) => ({
	judged: s.draw(element(["Recording's insert", "Object's put"] as const)),
	key: s.draw(element(["scalars", "a range"] as const)),
	deleted: s.draw(element([false, true] as const)),
	reads: s.draw(element(["the key", "the key and body"] as const))
})

/** The law: no Recording without its Object at (key, version) among the recordings' objects. */
const lawOf = (c: Case): TriggerLaw => ({
	law: wild.lawId("recording_in_object"),
	held: { kind: "probed" },
	readByReference: [],
	witnesses: [
		{
			rows: [
				{
					relation: "Recording",
					fields: new Map([
						["key", 0],
						["version", 1]
					]),
					reads: new Set(["key", "version"])
				}
			],
			present: [],
			absent: [
				{
					relation: "Object",
					fields: new Map([
						["key", 0],
						["version", 1]
					]),
					reads: new Set([
						"source",
						"key",
						"version",
						...(c.reads === "the key and body" ? ["body"] : [])
					])
				}
			]
		}
	]
})

const facts = (law: TriggerLaw, primary: ReadonlyArray<string>): RelationFacts => ({
	triggerLaws: [law],
	keys: [primary],
	primary,
	exclusions: [],
	generated: [],
	countedGroups: [],
	families: [],
	references: [],
	containments: [],
	inserts: { kind: "repeatable" },
	upkept: []
})

const loc = SourceLoc("put-keeps-key", [])

const changeSet = (members: ReadonlyArray<MemberDesc>): ChangeSetDesc => ({
	strata: [{ members }],
	reads: [],
	bindings: [],
	boundRows: {}
})

const putObject: MemberDesc = {
	op: "put",
	relation: "Object",
	member: { kind: "array", slot: "object" },
	loc
}
const deleteObject: MemberDesc = {
	op: "delete",
	relation: "Object",
	member: { kind: "array", slot: "object" },
	loc
}
const insertRecording: MemberDesc = {
	op: "insert",
	relation: "Recording",
	member: { kind: "array", slot: "recording" },
	loc
}

/** The installation: the puts of Object, the inserts of Recording, Object's deletion as drawn; every privilege. */
const installationOf = (c: Case) => {
	const served = new ServedWrites([], new Set(c.key === "a range" ? ["Object"] : []))
	/** Each relation written as itself. */
	const itself = (relation: string) => ({ relation, deletion: "whole" as const })
	served.member(changeSet([putObject]), itself)
	served.member(changeSet([insertRecording]), itself)
	if (c.deleted) {
		served.member(changeSet([deleteObject]), itself)
	}
	const law = lawOf(c)
	const all = new Set<TablePrivilege>(["SELECT", "INSERT", "UPDATE", "DELETE"])
	const relations = ["Object", "Recording"]
	return borrowInstallation(
		new Map([
			["Object", facts(law, ["source", "key", "version"])],
			["Recording", facts(law, ["key", "version"])]
		]),
		[new Map(Arr.map(relations, (r) => [r, all] as const))],
		new Map(),
		new Map(),
		new Set(),
		new Set(),
		new Map(Arr.map(relations, (r) => [r, served.of(r)] as const)),
		new Map()
	)
}

/** The judged member's one write. */
const memberOf = (c: Case): MemberFacts => {
	const write: WriteFact =
		c.judged === "Recording's insert"
			? {
					relation: "Recording",
					op: "insert",
					keyedBy: "arbiter",
					sets: [],
					certain: true,
					joined: []
				}
			: {
					relation: "Object",
					op: "update",
					keyedBy: "reads",
					sets: [],
					certain: false,
					joined: []
				}
	return {
		name: c.judged === "Recording's insert" ? "record" : "putObject",
		statements: [
			{
				writes: [write],
				reads: [],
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

/** Whether a case's judged write is held: no writer can make Object's row absent at the key the law reads. */
const heldIn = (c: Case): boolean => c.key === "scalars" && !c.deleted && c.reads === "the key"

const caseText = (c: Case): string =>
	`${c.judged} judged, Object keyed by ${c.key}, ${c.deleted ? "deleted" : "never deleted"}, the target reading ${c.reads}`

/** A put keeps its key: an occurrence reading only its relation's primary key is exposed by no put of it. */
export const aPutKeepsItsKeySoOnlyADeletionExposesAnOccurrenceReadingTheKeyAlone = property.exhaust(
	finite(caseGen),
	{
		box: "metis's legacy objects: Recording(key, version) ⊆ select(Object, source = 'recordings'), Object(source, key, version) written by puts, its key of scalars or holding a range, deleted or not, the target reading the key alone or body too; a Recording's insert or an Object's put judged",
		needs: {},
		situations: [
			"Recording's insert",
			"Object's put",
			"a key of scalars",
			"a key holding a range",
			"Object deleted",
			"a target reading body"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: PropertyCase<Feature>) => (c: Case) =>
			Effect.sync(() => {
				k.note(c.judged)
				k.note(c.key === "scalars" ? "a key of scalars" : "a key holding a range")
				if (c.deleted) {
					k.note("Object deleted")
				}
				if (c.reads === "the key and body") {
					k.note("a target reading body")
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
			name: "an occurrence reading only its relation's primary key is exposed only where some writer deletes a row of it, or a put displaces one at a range key"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\tif (by.updates && updateMoves(n.occurrence, (f) => !primary.includes(f))) {\n",
				replacement: "\tif (by.updates) {\n",
				why: "Every update read as moving a row: metis's carry, copiedObjects and statedWorld, which put LegacyObject and insert LegacyRecording, faulted on the containment into LegacyObject's key, which no put changes (census L14, 8 faults)."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\tif (by.updates && updateMoves(n.occurrence, (f) => !primary.includes(f))) {\n",
				replacement: "\tif (by.updates && updateMoves(n.occurrence, () => false)) {\n",
				why: "An update read as moving no row even where the law reads a field it sets: a put that changes body takes a Recording's Object out of the target the law selects, unjudged."
			},
			{
				file: "packages/engine/src/program/isolation/borrows.ts",
				original: "\t\t\t\t\tif (this.#rangeKeyed.has(relation)) {\n",
				replacement: "\t\t\t\t\tif (this.#rangeKeyed.size >= 0) {\n",
				why: "A put at a key of scalars read as deleting rows of its relation: the row at its key, which it keeps, read as made absent, and the containment into the key faulted as before."
			},
			{
				file: "packages/engine/src/program/isolation/borrows.ts",
				original: "\t\t\t\t\tif (this.#rangeKeyed.has(relation)) {\n",
				replacement: "\t\t\t\t\tif (this.#rangeKeyed.size < 0) {\n",
				why: "A put at a key holding a range read as deleting nothing: the rows of its scalars whose range overlaps its own, which it displaces at other values of the key, read as kept."
			}
		]
	}
)
