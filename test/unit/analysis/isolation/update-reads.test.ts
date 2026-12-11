/**
 * An update makes a law's row present or absent only where it may set a field the law's occurrence of its relation
 * reads (analysis/isolation/borrows.ts updateMoves, WitnessOccurrence `reads`): the row it makes keeps the updated row's
 * every other field. The judged write's fields are its own (WriteFact `sets`, setBy), any where its facts name none; a
 * role's served updates may set every field outside the relation's primary key (exposed, put-keeps-key.test.ts). One
 * that sets only fields the law does not read, a successor pointer or a counted index a family keeps, breaks no witness
 * there and needs nothing held.
 *
 * The family writer's swarm (test/pg/write/swarm/families.test.ts, its kept case `:-:2`, pantry's importWrite): an
 * insert of R2's rows re-pointed R1's `__next_n_0_…` and counted R2's `n1`, each an UPDATE, and both were refused
 * (BorrowRefused, a law fault at __r_2_in_r_1, the containment of R2(o0, m0, w0) in R1(o0, id, v)), though the law reads
 * neither field.
 *
 * The box: Parent(o, id, v, next) keyed (o, id) and Child(o, m, w, n) keyed (o, m); the law Child ⊆ Parent at
 * (o, m = id, w = v); every relation put and deleted by the served ChangeSets; both under unit Owner(o), or neither under
 * a unit. One member's update is judged, of Parent or of Child, setting a field the law reads (v, w), a field it does
 * not read (next, n), or no field its facts name: 2 × 3 × 2 = 12 cases.
 *
 * Oracle: the specification. The judged update has a law fault exactly where it may set a field the law reads, so it
 * may make its row present or absent there, and the other relation's row is not held: no unit holds both at o.
 */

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
	FieldAssigned,
	MemberFacts,
	RelationFacts,
	TriggerLaw,
	WriteFact
} from "#compiler/analysis/isolation/facts.ts"
import type { WitnessOccurrence } from "#compiler/analysis/theory/query.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"
import type { ChangeSetDesc, MemberDesc } from "#compiler/ir/desc.ts"
import { ServedWrites } from "#compiler/program/isolation/borrows.ts"
import { wild } from "#test/support/kernel/naming.ts"

type Sets = "a field the law reads" | "a field the law does not read" | "no field named"

interface Case {
	readonly judged: "Parent" | "Child"
	readonly sets: Sets
	readonly owner: boolean
}

type Feature = Sets | "Parent's update" | "Child's update" | "both under Owner(o)"

const caseGen: Gen<Case> = (s) => ({
	judged: s.draw(element(["Parent", "Child"] as const)),
	sets: s.draw(
		element(["a field the law reads", "a field the law does not read", "no field named"] as const)
	),
	owner: s.draw(element([false, true] as const))
})

const occurrence = (
	relation: string,
	fields: ReadonlyArray<readonly [string, number]>
): WitnessOccurrence => ({
	relation,
	fields: new Map(fields),
	reads: new Set(Arr.map(fields, ([field]) => field))
})

/** The law: no Child without its Parent at (o, m = id, w = v). */
const childInParent: TriggerLaw = {
	law: wild.lawId("child_in_parent"),
	held: { kind: "probed" },
	readByReference: [],
	witnesses: [
		{
			rows: [
				occurrence("Child", [
					["o", 0],
					["m", 1],
					["w", 2]
				])
			],
			present: [],
			absent: [
				occurrence("Parent", [
					["o", 0],
					["id", 1],
					["v", 2]
				])
			]
		}
	]
}

const facts = (primary: ReadonlyArray<string>): RelationFacts => ({
	triggerLaws: [childInParent],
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

const loc = SourceLoc("update-reads", [])

const changeSet = (members: ReadonlyArray<MemberDesc>): ChangeSetDesc => ({
	strata: [{ members }],
	reads: [],
	bindings: [],
	boundRows: {}
})

const written = (op: "put" | "delete", relation: string): MemberDesc => ({
	op,
	relation,
	member: { kind: "array", slot: relation },
	loc
})

const ownerAt: UnitPlace = { unit: "Owner", fields: [{ key: "o", field: "o" }] }

/** The installation: each relation put and deleted, both under Owner(o) or neither under a unit; every privilege. */
const installationOf = (c: Case) => {
	const served = new ServedWrites([], new Set())
	/** Each relation written as itself. */
	const itself = (relation: string) => ({ relation, deletion: "whole" as const })
	served.member(changeSet([written("put", "Parent"), written("put", "Child")]), itself)
	served.member(changeSet([written("delete", "Parent"), written("delete", "Child")]), itself)
	const all = new Set<TablePrivilege>(["SELECT", "INSERT", "UPDATE", "DELETE"])
	const relations = ["Child", "Parent"]
	return borrowInstallation(
		new Map([
			["Parent", facts(["o", "id"])],
			["Child", facts(["o", "m"])]
		]),
		[new Map(Arr.map(relations, (r) => [r, all] as const))],
		new Map(c.owner ? Arr.map(relations, (r) => [r, ownerAt] as const) : []),
		new Map(),
		new Set(),
		new Set(),
		new Map(Arr.map(relations, (r) => [r, served.of(r)] as const)),
		new Map()
	)
}

/** The fields the judged update sets, as its facts name them. */
const setsOf = (c: Case): ReadonlyArray<FieldAssigned> => {
	if (c.sets === "no field named") {
		return []
	}
	const read = c.judged === "Parent" ? "v" : "w"
	const kept = c.judged === "Parent" ? "next" : "n"
	return [{ field: c.sets === "a field the law reads" ? read : kept, by: { kind: "unbound" } }]
}

/** The judged member's one update. */
const memberOf = (c: Case): MemberFacts => {
	const write: WriteFact = {
		relation: c.judged,
		op: "update",
		keyedBy: "reads",
		sets: setsOf(c),
		certain: false,
		joined: []
	}
	return {
		name: `update${c.judged}`,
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

/** Whether a case's judged update is held: it sets no field the law reads, or Owner holds both rows at o. */
const heldIn = (c: Case): boolean => c.owner || c.sets === "a field the law does not read"

const caseText = (c: Case): string =>
	`${c.judged}'s update setting ${c.sets}, ${c.owner ? "both under Owner(o)" : "neither under a unit"}`

/** An update makes a law's row present or absent only where it may set a field the law reads of its relation. */
export const anUpdateMovesALawsRowOnlyWhereItMaySetAFieldTheLawReads = property.exhaust(
	finite(caseGen),
	{
		box: "the family writer's swarm: Child(o, m, w, n) ⊆ Parent(o, id, v, next) at (o, m = id, w = v), each put and deleted by the served ChangeSets, both under Owner(o) or neither under a unit; an update of Parent or Child judged, setting a field the law reads, one it does not read, or none its facts name",
		needs: {},
		situations: [
			"a field the law reads",
			"a field the law does not read",
			"no field named",
			"Parent's update",
			"Child's update",
			"both under Owner(o)"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: PropertyCase<Feature>) => (c: Case) =>
			Effect.sync(() => {
				k.note(c.sets)
				k.note(c.judged === "Parent" ? "Parent's update" : "Child's update")
				if (c.owner) {
					k.note("both under Owner(o)")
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
			name: "an update breaks a law's witness at its relation only where it may set a field the law reads there"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: '\t\t\t\t\t\t\t\t(w.op === "update" && !updateMoves(o.occurrence, setBy(w)))\n',
				replacement: "\t\t\t\t\t\t\t\tfalse\n",
				why: "Every update read as making its row present and absent: the family writer's insert, re-pointing R1's next and counting R2's n1, refused at __r_2_in_r_1 (families' `:-:2`), Parent's update setting next and Child's setting n faulted though the law reads neither."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t[...q.reads].some(sets)\n",
				replacement: "\tq.reads.size > 0\n",
				why: "An update's fields ignored: one setting only a field the law does not read moves the law's row, and faults where no unit holds the other."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t[...q.reads].some(sets)\n",
				replacement: "\tfalse\n",
				why: "No update moves a law's row: Child's update setting w moves its row out of Parent's view, and Parent's setting v takes the Parent a Child needs, unjudged."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t[...q.reads].some(sets)\n",
				replacement: "\t[...q.reads].every(sets)\n",
				why: "An update moves a row only where it sets every field the law reads: Child's update setting w alone, the law reading o and m too, unjudged."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t!isNonEmpty(w.sets) || w.sets.some((s) => s.field === field)\n",
				replacement: "\t\tw.sets.some((s) => s.field === field)\n",
				why: "An update whose facts name no field read as setting none: one that may set any, as a put's UPDATE ... FROM whose facts name none, unjudged."
			}
		]
	}
)
