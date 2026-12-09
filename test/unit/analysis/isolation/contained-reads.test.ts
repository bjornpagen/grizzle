/**
 * A read outside every unit of an insert-only relation T is sealed where the row another read of its statement finds
 * fixes it (analysis/isolation/seals.ts ReadSeal `contained`, borrows.ts containedSeal): it binds each field of a whole
 * declared key of T to the field of that read's row a declared containment carries into that very field of T, and the
 * read finding the row is no arbitration and its relation no earlier statement of the member writes. Every committed
 * row's contained fields are one of T's rows', committed before it, so the snapshot holding the found row holds T's row
 * at the key it carries, which never changes: the read finds exactly it whatever another call writes. education's
 * teacher wrote an attendance mark through its book, reading each mark's Enrollment at the enrollment the mark carries,
 * and was refused (census B5), though Attendance's enrollment is contained in Enrollment's id.
 *
 * The box: Attendance(enrollment, day), keyed (enrollment, day), read by the call's input rows at both; Enrollment(id,
 * term), keyed (id) or (id, term), read at id = the found mark's enrollment and term = :term. Six axes: the found mark's
 * read's mode (positive, a probe, an arbitration); which statement of the member besides the reading one inserts
 * Attendance (none, an earlier, the reading one itself, a later); Attendance's containment (none, in Enrollment's id, in
 * Enrollment's code, in Section's id); whether a role updates Enrollment; Enrollment's key; and the read's mode
 * (positive, negated): 3 x 4 x 4 x 2 x 2 x 2 = 384 cases.
 *
 * Oracle: the specification restated as a model (`containedModel`): the read of Enrollment is sealed exactly where the
 * mark's read is no arbitration, no earlier statement inserts Attendance, the containment carries the mark's enrollment
 * into Enrollment's id, no role updates Enrollment and its key is (id); and the read faults exactly where it is not
 * sealed, as an outside read faults: a borrow of a relation a role updates, else the absence a negated read needs, else
 * the borrow its call group (term alone) leaves unsealed.
 */

import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { borrowInstallation, memberBorrows } from "#compiler/analysis/isolation/borrows.ts"
import type {
	MemberFacts,
	ReadFact,
	RelationFacts,
	StatementFacts
} from "#compiler/analysis/isolation/facts.ts"
import { type BorrowFault, inputField } from "#compiler/core/certificate.ts"
import { statedFieldName } from "#compiler/core/field-name.ts"
import { ParamId } from "#compiler/core/ids.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"

interface Case {
	readonly found: "positive" | "probe" | "arbiter"
	readonly writer: "none" | "earlier" | "same" | "later"
	readonly containment: "none" | "Enrollment id" | "Enrollment code" | "Section id"
	readonly updated: boolean
	readonly key: "id" | "id, term"
	readonly mode: "positive" | "negated"
}

type Feature =
	| `found ${Case["found"]}`
	| `Attendance inserted by ${Case["writer"]}`
	| `contained in ${Case["containment"]}`
	| "Enrollment updated"
	| `keyed (${Case["key"]})`
	| `read ${Case["mode"]}`
	| "contained"
	| "uncontained"

const caseGen: Gen<Case> = (s) => ({
	found: s.draw(element(["positive", "probe", "arbiter"] as const)),
	writer: s.draw(element(["none", "earlier", "same", "later"] as const)),
	containment: s.draw(element(["none", "Enrollment id", "Enrollment code", "Section id"] as const)),
	updated: s.draw(element([false, true] as const)),
	key: s.draw(element(["id", "id, term"] as const)),
	mode: s.draw(element(["positive", "negated"] as const))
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
	inserts: { kind: "repeatable" },
	containments,
	upkept: []
})

/** Attendance's containment, its enrollment paired with the target's field. */
const containmentOf = (c: Case): RelationFacts["containments"] => {
	switch (c.containment) {
		case "none":
			return []
		case "Enrollment id":
			return [
				{
					from: "Attendance",
					to: "Enrollment",
					pairs: [{ from: statedFieldName("enrollment"), to: statedFieldName("id") }],
					selection: []
				}
			]
		case "Enrollment code":
			return [
				{
					from: "Attendance",
					to: "Enrollment",
					pairs: [{ from: statedFieldName("enrollment"), to: statedFieldName("code") }],
					selection: []
				}
			]
		case "Section id":
			return [
				{
					from: "Attendance",
					to: "Section",
					pairs: [{ from: statedFieldName("enrollment"), to: statedFieldName("id") }],
					selection: []
				}
			]
	}
}

const installationOf = (c: Case) =>
	borrowInstallation(
		new Map([
			["Attendance", relationFacts([["enrollment", "day"]], containmentOf(c))],
			["Enrollment", relationFacts([c.key === "id" ? ["id"] : ["id", "term"], ["code"]], [])],
			["Section", relationFacts([["id"]], [])]
		]),
		[
			new Map<string, ReadonlySet<TablePrivilege>>([
				["Attendance", new Set<TablePrivilege>(["SELECT", "INSERT"])],
				[
					"Enrollment",
					new Set<TablePrivilege>(c.updated ? ["SELECT", "INSERT", "UPDATE"] : ["SELECT", "INSERT"])
				],
				["Section", new Set<TablePrivilege>(["SELECT", "INSERT"])]
			])
		],
		new Map(),
		new Map(),
		new Set(),
		new Set(),
		new Map(),
		new Map()
	)

/** A field of a mark, bound by the call's input rows. */
const markBound = (field: string) => ({
	field,
	by: inputField({ kind: "member", slot: ParamId("Attendance"), relation: "Attendance" }, field)
})

/** A read of Attendance by `mode` at the call's input rows' `fields`. */
const markRead = (mode: ReadFact["mode"], fields: NonEmptyReadonlyArray<string>): ReadFact => ({
	relation: "Attendance",
	mode,
	base: mode === "probe" || mode === "arbiter" ? mode : "positive",
	probes: [],
	columns: [],
	group: { bound: mapNonEmpty(fields, markBound) }
})

/** The insert of the call's marks, arbitrated at their key. */
const insertMarks = {
	relation: "Attendance",
	op: "insert",
	keyedBy: "arbiter",
	sets: [],
	certain: true,
	joined: []
} as const

const statementOf = (
	writes: StatementFacts["writes"],
	reads: StatementFacts["reads"],
	stashes: boolean
): StatementFacts => ({
	writes,
	reads,
	probes: [],
	cores: [],
	uses: [],
	ctes: [],
	stashes,
	fills: []
})

/** A statement inserting the call's marks, beside the reading one. */
const marksStatement = statementOf(
	[insertMarks],
	[markRead("arbiter", ["day", "enrollment"])],
	false
)

/** The reading statement: the read of the marks of the input's days (its read 0), many marks a day, so no point lookup
 * learns a mark's enrollment once for the call; and Enrollment's at id = a found mark's enrollment and term = :term; it
 * inserts the marks too where the case says so, else it stashes what it read. */
const readingStatement = (c: Case): StatementFacts =>
	statementOf(
		c.writer === "same" ? [insertMarks] : [],
		[
			markRead(c.found, ["day"]),
			{
				relation: "Enrollment",
				mode: c.mode,
				base: c.mode,
				probes: [],
				columns: [],
				group: {
					bound: [
						{
							field: "id",
							by: { kind: "stored", at: [{ uses: [], read: 0, field: "enrollment" }] }
						},
						{ field: "term", by: { kind: "param", name: "term" } }
					]
				}
			}
		],
		c.writer !== "same"
	)

const memberOf = (c: Case): MemberFacts => ({
	name: "teacher",
	statements: Arr.appendAll(
		Arr.prependAll(Arr.of(readingStatement(c)), c.writer === "earlier" ? [marksStatement] : []),
		c.writer === "later" ? [marksStatement] : []
	)
})

/** Whether the model seals the read of Enrollment by the found mark's containment. */
const containedModel = (c: Case): boolean =>
	c.found !== "arbiter" &&
	c.writer !== "earlier" &&
	c.containment === "Enrollment id" &&
	!c.updated &&
	c.key === "id"

/** The faults of the read of Enrollment at statement `statement`, where it is not sealed. */
const uncontainedFaults = (c: Case, statement: number): ReadonlyArray<BorrowFault> => {
	const site = { statement, relation: "Enrollment" }
	if (c.updated) {
		return [{ ...site, kind: "borrow", detail: "a role updates or deletes it outside every unit" }]
	}
	if (c.mode === "negated") {
		return [{ ...site, kind: "absence", mode: "negated" }]
	}
	return [
		{
			...site,
			kind: "borrow",
			detail: "its group by term is neither a family's counted members nor a whole declared key"
		}
	]
}

/** A read of an insert-only relation at the key a found row's containment carries is sealed, and only there. */
export const aReadIsSealedWhereTheRowAnotherReadFindsCarriesItsKeyByAContainment = property.exhaust(
	finite(caseGen),
	{
		box: "education's attendance book: Attendance(enrollment, day) read by the call's input at its key, positively, as a probe or an arbitration, inserted by no other statement, an earlier one, the reading one or a later one, contained in Enrollment's id, Enrollment's code, Section's id or nothing; Enrollment(id, term) keyed (id) or (id, term), updated or not, read positively or negated at id = the found mark's enrollment and term = :term",
		needs: {},
		situations: [
			"found positive",
			"found probe",
			"found arbiter",
			"Attendance inserted by none",
			"Attendance inserted by earlier",
			"Attendance inserted by same",
			"Attendance inserted by later",
			"contained in none",
			"contained in Enrollment id",
			"contained in Enrollment code",
			"contained in Section id",
			"Enrollment updated",
			"keyed (id)",
			"keyed (id, term)",
			"read positive",
			"read negated",
			"contained",
			"uncontained"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: PropertyCase<Feature>) => (c: Case) =>
			Effect.sync(() => {
				k.note(`found ${c.found}`)
				k.note(`Attendance inserted by ${c.writer}`)
				k.note(`contained in ${c.containment}`)
				if (c.updated) {
					k.note("Enrollment updated")
				}
				k.note(`keyed (${c.key})`)
				k.note(`read ${c.mode}`)
				const contained = containedModel(c)
				k.note(contained ? "contained" : "uncontained")
				const statement = c.writer === "earlier" ? 1 : 0
				const faults = Arr.filter(
					memberBorrows(memberOf(c), installationOf(c)).faults,
					(f) => f.relation === "Enrollment"
				)
				assert.deepEqual<ReadonlyArray<BorrowFault>>(
					faults,
					contained ? [] : uncontainedFaults(c, statement),
					`${Formatter.format(c)}: Enrollment's faults`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the rule restated as a model (containedModel): sealed exactly where the found mark's read is no arbitration, no earlier statement inserts Attendance, its containment carries enrollment into Enrollment's id, Enrollment is insert-only and keyed (id); else the fault an outside read takes"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: '\t\t\trow.read.mode === "arbiter" ||\n',
				replacement: "\t\t\tfalse ||\n",
				why: "An arbitration's row read as committed: an ON CONFLICT meets an in-progress row, whose contained key's row its writer may yet insert, and the read of it is sealed though another call's rows may appear there."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\t\t\tbefore.some((s) => s.writes.some((w) => w.relation === row.read.relation))\n",
				replacement: "\t\t\tfalse\n",
				why: "A row the call's own earlier statement inserted read as committed: its containment is checked at commit, deferred, so the key it carries may hold no row yet, and another call may insert it there."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\t\t\treturn body === undefined ? undefined : member.statements.slice(0, body.place)\n",
				replacement: "\t\t\treturn body === undefined ? undefined : member.statements\n",
				why: "Every statement of the member read as before the reading one: a mark the reading statement or a later one inserts refuses the read's seal, though the reading statement's snapshot holds no row either writes."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\tif (c.to !== read.relation) {\n",
				replacement: "\t\t\tif (false) {\n",
				why: "A containment in another relation read as one in the read's: a mark's enrollment contained in Section's id fixes no row of Enrollment."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\t\t\t\t\tc.pairs.some((p) => p.from === column && p.to === field) ? [field] : []\n",
				replacement: "\t\t\t\t\tc.pairs.some((p) => p.from === column) ? [field] : []\n",
				why: "A carried field read as contained in whichever field of T the containment pairs it with: a mark's enrollment contained in Enrollment's code fixes no row at Enrollment's id."
			},
			{
				file: "packages/engine/src/analysis/isolation/seals.ts",
				original: "\treturn facts === undefined || !view.writers.insertOnly(relation)\n",
				replacement: "\treturn facts === undefined\n",
				why: "A relation a role updates read as fixed at a contained key: the row there may change while the call reads."
			},
			{
				file: "packages/engine/src/analysis/isolation/seals.ts",
				original:
					"): ReadonlyArray<string> | undefined => facts.keys.find((k) => k.every((c) => columns.includes(c)))\n",
				replacement:
					"): ReadonlyArray<string> | undefined => facts.keys.find((k) => k.some((c) => columns.includes(c)))\n",
				why: "A key the containment carries in part read as fixed: Enrollment keyed (id, term) holds many rows at the carried id, and another call may insert one at :term."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t? (containedSeal(at, reach, view, read, reads) ?? seal)\n",
				replacement: "\t\t? seal\n",
				why: "No read sealed by a containment, as before census B5: education's teacher's read of a mark's Enrollment faults, and every contained case here does too."
			}
		]
	}
)
