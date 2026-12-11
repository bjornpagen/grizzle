/**
 * A call borrows a sealed unit shared at no key a committed row it finds proves the unit founded at (analysis/isolation/
 * borrows.ts take, foundedAt): its borrow statement reads that row at its first snapshot, before any of its writes, so
 * the row is another call's and the unit's founding there committed before the call began, every row of it at once,
 * none of which changes after. No founding there can race the call, for its reads or for any law's judge. metis's
 * start inserts a TestSession at the package of its sitting's SittingTest row, over AssignmentForm, and borrowed
 * Package shared there for the publisher's judge of its laws over TestSession and TestMember (memberBorrows' upkept
 * writes); once AssignmentForm is contained in DeliveredTest, that row proves the package founded.
 *
 * The box: Sitting(child, number, package) under Learner, keyed (child, number), contained in Member's package, crossed
 * (its child into Member's package) or not; Member(package) under Package, as DeliveredTest is a package's delivered
 * test, sealed or not, founded by a served publisher or by direct SQL, updated by a role or not; Session(child, package) under Learner, referencing
 * Member, so its own judge holds the Member it reads (borrows.ts witnessAt's implied), under the law that no Session is
 * where a Member at its package is. `start` inserts a Session at :child and the package of the Sitting it finds at
 * :child and :number (`sitting`), or at the package its input states (`input`), as the publisher borrows the package an
 * item it references sits in: 2 x 2 x 3 x 2 x 2 = 48 cases.
 *
 * Oracle: the specification restated as a model (`foundedModel`): start borrows no Package exactly where Package is
 * sealed, founded by a served publisher, no role updates Member, Sitting is contained in Member at its package, and the session's package is
 * the Sitting's; else it borrows Package shared, for the publisher's judge. It never faults.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { boolean, element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import {
	borrowInstallation,
	memberBorrows,
	type UnitPlace
} from "#compiler/analysis/isolation/borrows.ts"
import type {
	MemberFacts,
	ReadBinding,
	RelationFacts,
	TriggerLaw
} from "#compiler/analysis/isolation/facts.ts"
import type { WitnessOccurrence } from "#compiler/analysis/theory/query.ts"
import { inputField, type WrittenBy } from "#compiler/core/certificate.ts"
import { statedFieldName } from "#compiler/core/field-name.ts"
import { ParamId } from "#compiler/core/ids.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"
import { wild } from "#test/support/kernel/naming.ts"

interface Case {
	readonly sealed: boolean
	readonly founder: "served" | "direct"
	readonly containment: "none" | "Member" | "crossed"
	readonly source: "sitting" | "input"
	readonly updated: boolean
}

type Feature =
	| "sealed"
	| "unsealed"
	| `founded ${Case["founder"]}`
	| `contained ${Case["containment"]}`
	| `package from ${Case["source"]}`
	| "Member updated"
	| "no Package borrow"
	| "Package borrowed"

const caseGen: Gen<Case> = (s) => ({
	sealed: s.draw(boolean),
	founder: s.draw(element(["served", "direct"] as const)),
	containment: s.draw(element(["none", "Member", "crossed"] as const)),
	source: s.draw(element(["sitting", "input"] as const)),
	updated: s.draw(boolean)
})

const occurrence = (
	relation: string,
	fields: ReadonlyArray<readonly [string, number]>
): WitnessOccurrence => ({
	relation,
	fields: new Map(fields),
	reads: new Set(Arr.map(fields, ([field]) => field))
})

/** The law that no Session is where a Member at its package is: a Session and a Member at one package. */
const law: TriggerLaw = {
	law: wild.lawId("session_member"),
	held: { kind: "probed" },
	readByReference: [],
	witnesses: [
		{
			rows: [
				occurrence("Session", [
					["child", 0],
					["package", 1]
				])
			],
			present: [occurrence("Member", [["package", 1]])],
			absent: []
		}
	]
}

const facts = (
	keys: ReadonlyArray<ReadonlyArray<string>>,
	laws: ReadonlyArray<TriggerLaw>,
	containments: RelationFacts["containments"],
	references: RelationFacts["references"]
): RelationFacts => ({
	triggerLaws: laws,
	keys,
	primary: keys[0] ?? [],
	exclusions: [],
	generated: [],
	countedGroups: [],
	families: [],
	references,
	inserts: { kind: "repeatable" },
	containments,
	upkept: []
})

/** Sitting's containment in Member: at its package, crossed (its child into Member's package), or none. */
const containmentOf = (c: Case): RelationFacts["containments"] =>
	c.containment === "none"
		? []
		: [
				{
					from: "Sitting",
					to: "Member",
					pairs: [
						{
							from: statedFieldName(c.containment === "Member" ? "package" : "child"),
							to: statedFieldName("package")
						}
					]
				}
			]

const served: WrittenBy = {
	kind: "served",
	inserts: true,
	updates: false,
	deletes: [],
	grouped: []
}

const INSERTS: ReadonlySet<TablePrivilege> = new Set(["SELECT", "INSERT"])

const learner = (field: string): UnitPlace => ({
	unit: "Learner",
	fields: [{ key: "child", field }]
})

const installationOf = (c: Case) =>
	borrowInstallation(
		new Map([
			["Sitting", facts([["child", "number"]], [], containmentOf(c), [])],
			[
				"Session",
				facts(
					[["child", "package"]],
					[law],
					[],
					[
						{
							relation: "Member",
							pairs: [{ from: "package", to: "package" }],
							checked: "deferrable"
						}
					]
				)
			],
			["Member", facts([["package"]], [law], [], [])]
		]),
		[
			new Map<string, ReadonlySet<TablePrivilege>>([
				["Sitting", INSERTS],
				["Session", INSERTS],
				["Member", c.updated ? new Set<TablePrivilege>(["SELECT", "INSERT", "UPDATE"]) : INSERTS]
			])
		],
		new Map<string, UnitPlace>([
			["Sitting", learner("child")],
			["Session", learner("child")],
			["Member", { unit: "Package", fields: [{ key: "package", field: "package" }] }]
		]),
		new Map(),
		new Set(c.sealed ? ["Package"] : []),
		new Set(),
		new Map<string, WrittenBy>([
			["Sitting", served],
			["Session", served],
			...(c.founder === "served" ? [["Member", served] as const] : [])
		]),
		new Map()
	)

const param = (name: string): ReadBinding => ({ kind: "param", name })

/** start: the Sitting at :child and :number (its read 0), and an insert of a Session at :child and the package the
 * case's source gives, arbitrated at its key. */
const startOf = (c: Case): MemberFacts => ({
	name: "start",
	statements: [
		{
			writes: [
				{
					relation: "Session",
					op: "insert",
					keyedBy: "arbiter",
					sets: [],
					certain: true,
					joined: []
				}
			],
			reads: [
				{
					relation: "Sitting",
					mode: "positive",
					base: "positive",
					probes: [],
					columns: [],
					bound: [
						{ field: "child", by: param("child") },
						{ field: "number", by: param("number") }
					]
				},
				{
					relation: "Session",
					mode: "arbiter",
					base: "arbiter",
					probes: [],
					columns: [],
					bound: [
						{ field: "child", by: param("child") },
						{
							field: "package",
							by:
								c.source === "sitting"
									? { kind: "stored", at: { uses: [], read: 0, field: "package" } }
									: inputField({ kind: "parameter", param: ParamId("Session") }, "package")
						}
					]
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

/** Whether the model proves the session's package founded by the Sitting row start finds. */
const foundedModel = (c: Case): boolean =>
	c.sealed &&
	c.founder === "served" &&
	!c.updated &&
	c.containment === "Member" &&
	c.source === "sitting"

/** A sealed unit is borrowed at no key a committed row the call finds proves it founded at, and only there. */
export const aSealedUnitIsBorrowedAtNoKeyACommittedRowTheCallFindsProvesFounded = property.exhaust(
	finite(caseGen),
	{
		box: "metis's start over qti-pie's Package: Sitting(child, number, package) under Learner, contained in Member's package, crossed or not; Member(package) under Package, sealed or not, founded served or by direct SQL, updated or not; Session(child, package) under Learner referencing Member, under the law that no Session is where a Member at its package is; start inserts a Session at the package of the Sitting it finds, or at the package its input states",
		needs: {},
		situations: [
			"sealed",
			"unsealed",
			"founded served",
			"founded direct",
			"contained none",
			"contained Member",
			"contained crossed",
			"package from sitting",
			"package from input",
			"Member updated",
			"no Package borrow",
			"Package borrowed"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: PropertyCase<Feature>) => (c: Case) =>
			Effect.sync(() => {
				k.note(c.sealed ? "sealed" : "unsealed")
				k.note(`founded ${c.founder}`)
				k.note(`contained ${c.containment}`)
				k.note(`package from ${c.source}`)
				if (c.updated) {
					k.note("Member updated")
				}
				const founded = foundedModel(c)
				k.note(founded ? "no Package borrow" : "Package borrowed")
				const proof = memberBorrows(startOf(c), installationOf(c))
				assert.deepEqual(proof.faults, [], `${Formatter.format(c)}: start's faults`)
				assert.deepEqual(
					Arr.flatMap(proof.borrows, (b) =>
						b.lock.kind === "unit" && b.lock.unit === "Package" ? [b.mode] : []
					),
					founded ? [] : ["shared"],
					`${Formatter.format(c)}: start's borrows of Package`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the rule restated as a model (foundedModel): no Package borrow exactly where Package is sealed, founded served, Member updated by no role, Sitting contained in Member at its package and the session's package the Sitting's; else Package borrowed shared"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\t\t\t([relation, place]) => place.unit === lock.unit && at.changed.has(relation)\n",
				replacement: "\t\t\t() => false\n",
				why: "A unit a role updates read as fixed at its founding: Member's row at the package may change under its writer's exclusive borrow while start runs, and the updated cases take no borrow."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: '\t\t).filter((one) => mode === "exclusive" || !foundedAt(at, lock, one))\n',
				replacement: "\t\t).filter(() => true)\n",
				why: "Every shared borrow taken at every key, as before: start borrows Package at its Sitting's package though that row proves the package founded before the call began; every founded case borrows it."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t!at.sealed.has(lock.unit) ||\n",
				replacement: "",
				why: "An unsealed unit read as founded once: another call may add a Member at the package while start runs, and the unsealed cases take no borrow."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\tat.foundedDirectly.has(lock.unit) ||\n",
				replacement: "",
				why: "A unit founded by direct SQL read as founded once: no borrow serializes its foundings, and the direct cases take no borrow."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\tfields.every((f, i) => columns.get(f.key) === site.columns[i])\n",
				replacement: "\t\t\tfields.every(() => true)\n",
				why: "A row read as proving its unit founded at whatever column its containment carries: the crossed containment carries the Sitting's child, not its package, and the crossed cases take no borrow."
			}
		]
	}
)
