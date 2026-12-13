/**
 * A lookup whose fields one still under way binds is decided before it where that one can change none of its sites
 * (analysis/isolation/borrows.ts searchedSites, siteOfLookup Searched `final`): a field a lookup under way holds that
 * enters neither its key nor the place it is read at, whichever values that lookup comes to hold, waits on nothing.
 * Before, a lookup was decided only where its search met no lookup under way, so two lookups each binding a field to
 * the other's row, a flat inner join stating each equality both ways (`FROM current c, test_session s, node n WHERE
 * c.child = $1 AND s.child = $1 AND s.stage = c.stage AND n.package = s.package`, Current's stage bound to the session's
 * and the session's to Current's), were a cycle the search cut, each decided at what it found with the other cut: the
 * session held under Learner at the child alone, a set of the learner's sessions, and Package borrowed at every package
 * they hold rather than at the current stage's one (lane S-ISO, found where an inner-joined derived table states its
 * conditions both ways, program/isolation/extract.ts derivedStated).
 *
 * The box: Current(child, stage) keyed (child) and Session(child, stage, package) keyed (child, stage), both under unit
 * Learner(child); Node(package, path) under unit Package(package), keyed (package, path). One member reads Current at
 * child = :child, Session at child = :child and stage = Current.stage, and Node at package = Session.package and path =
 * :path, and deletes the Node it reads; Current's stage is bound back to Session's or not, and Session's package to
 * Node's or not: 2 × 2 = 4 cases.
 *
 * Oracle: the specification: Current is held under Learner at :child, its declared key, whatever its stage is bound
 * to, so Session is held under Learner at :child and the stage that Current row holds, and Node is keyed at the package
 * that Session row holds: the call borrows Learner shared at :child and Package exclusive at that one package, the same
 * in every case, with no fault.
 */

import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { borrowInstallation, memberBorrows } from "#compiler/analysis/isolation/borrows.ts"
import type {
	FieldBinding,
	MemberFacts,
	ReadBinding,
	ReadFact,
	RelationFacts
} from "#compiler/analysis/isolation/facts.ts"
import type {
	Borrow,
	BorrowFault,
	KeyField,
	KeySite,
	KeyTuples
} from "#compiler/core/certificate.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"

type Feature =
	| "neither bound back"
	| "Current's stage bound back"
	| "Session's package bound back"
	| "both bound back"

/** Whether Current's stage is bound back to Session's (`stage`), and Session's package to Node's (`pkg`). */
interface Back {
	readonly stage: boolean
	readonly pkg: boolean
}

const backGen: Gen<Back> = (s) =>
	s.draw(
		element([
			{ stage: false, pkg: false },
			{ stage: true, pkg: false },
			{ stage: false, pkg: true },
			{ stage: true, pkg: true }
		] as const)
	)

const featureOf = (back: Back): Feature =>
	back.stage
		? back.pkg
			? "both bound back"
			: "Current's stage bound back"
		: back.pkg
			? "Session's package bound back"
			: "neither bound back"

const facts = (keys: ReadonlyArray<ReadonlyArray<string>>): RelationFacts => ({
	triggerLaws: [],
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

type UnitPlace =
	Parameters<typeof borrowInstallation>[2] extends ReadonlyMap<string, infer P> ? P : never

const READABLE: ReadonlySet<TablePrivilege> = new Set(["SELECT"])
const WRITABLE: ReadonlySet<TablePrivilege> = new Set(["SELECT", "INSERT", "UPDATE", "DELETE"])

const installation = borrowInstallation(
	new Map([
		["Current", facts([["child"]])],
		["Session", facts([["child", "stage"]])],
		["Node", facts([["package", "path"]])]
	]),
	[
		new Map<string, ReadonlySet<TablePrivilege>>([
			["Current", READABLE],
			["Session", READABLE],
			["Node", WRITABLE]
		])
	],
	new Map<string, UnitPlace>([
		["Current", { unit: "Learner", fields: [{ key: "child", field: "child" }] }],
		["Session", { unit: "Learner", fields: [{ key: "child", field: "child" }] }],
		["Node", { unit: "Package", fields: [{ key: "package", field: "package" }] }]
	]),
	new Map(),
	new Set(),
	new Set(),
	new Map(),
	new Map()
)

const read = (relation: string, bound: NonEmptyReadonlyArray<FieldBinding>): ReadFact => ({
	relation,
	mode: "positive",
	base: "positive",
	probes: [],
	columns: [],
	bound
})

const stored = (at: number, field: string): ReadBinding => ({
	kind: "stored",
	at: { uses: [], read: at, field }
})

const param = (name: string): ReadBinding => ({ kind: "param", name })

/** The member: Current (read 0), Session (1) and Node (2), each field of a group once, sorted by field. */
const memberOf = (back: Back): MemberFacts => ({
	name: "answer",
	statements: [
		{
			writes: [
				{
					relation: "Node",
					op: "delete",
					keyedBy: "reads",
					sets: [],
					certain: false,
					joined: [[{ kind: "read", at: { cte: "statement", read: 2 } }]]
				}
			],
			reads: [
				read(
					"Current",
					back.stage
						? [
								{ field: "child", by: param("child") },
								{ field: "stage", by: stored(1, "stage") }
							]
						: [{ field: "child", by: param("child") }]
				),
				read(
					"Session",
					back.pkg
						? [
								{ field: "child", by: param("child") },
								{ field: "package", by: stored(2, "package") },
								{ field: "stage", by: stored(0, "stage") }
							]
						: [
								{ field: "child", by: param("child") },
								{ field: "stage", by: stored(0, "stage") }
							]
				),
				read("Node", [
					{ field: "package", by: stored(1, "package") },
					{ field: "path", by: param("path") }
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

const fieldText = (f: KeyField): string =>
	`${f.field}=${
		f.source.kind === "found"
			? `${siteText(f.source.site)}.${f.source.column}`
			: f.source.kind === "param"
				? `:${f.source.name}`
				: f.source.kind
	}`

const keysText = (keys: KeyTuples): string =>
	Arr.join(
		Arr.map(keys, (key) => Arr.join(Arr.map(key, fieldText), ",")),
		" | "
	)

const siteText = (k: KeySite): string => {
	switch (k.kind) {
		case "bound":
			return `bound ${keysText(k.keys)}`
		case "unfounded":
			return `unfounded ${k.relation}(${keysText(k.keys)}).${Arr.join(k.columns, ",")}`
		case "delta":
			return k.kind
		case "held":
			return `held ${k.relation}(${keysText(k.keys)}).${Arr.join(k.columns, ",")} under ${k.under.kind === "unit" ? k.under.unit : k.under.kind}`
		case "learned":
			return `learned ${k.relation}(${keysText(k.keys)}).${Arr.join(k.columns, ",")}`
	}
}

const borrowText = (b: Borrow): string =>
	`${b.lock.kind === "unit" ? b.lock.unit : b.lock.relation} ${b.mode} ${Arr.join(Arr.map(b.keys, siteText), "; ")}`

const faultText = (f: BorrowFault): string => `${f.kind} ${f.relation}`

/** The current stage's session, held under Learner at :child and the stage the Current row held at :child holds. */
const SESSION =
	"held Session(child=:child,stage=held Current(child=:child).stage under Learner.stage).package under Learner"

export const aLookupAnotherUnderWayCannotChangeIsDecidedBeforeIt = property.exhaust(
	finite(backGen),
	{
		box: "Current(child, stage) keyed (child) and Session(child, stage, package) keyed (child, stage) under Learner(child), Node(package, path) under Package(package); Node deleted at the package of the Session at :child and Current's stage; Current's stage bound back to Session's or not, Session's package to Node's or not",
		needs: {},
		situations: [
			"neither bound back",
			"Current's stage bound back",
			"Session's package bound back",
			"both bound back"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: PropertyCase<Feature>) => (back: Back) =>
			Effect.sync(() => {
				const text = featureOf(back)
				k.note(text)
				const proof = memberBorrows(memberOf(back), installation)
				assert.deepEqual(Arr.map(proof.faults, faultText), [], `${text}: the faults`)
				assert.deepEqual(
					Arr.map(proof.borrows, borrowText),
					["Learner shared bound child=:child", `Package exclusive ${SESSION}`],
					`${text}: the borrows`
				)
			}),
		oracle: {
			kind: "specification",
			name: "Current is held at :child, its declared key, whatever its stage is bound to, so the session is held at :child and that Current row's stage and Package is borrowed at the one package it holds, the same in every case"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\tfinal: (open?.fields ?? []).every((field) => !waiting.has(field))\n",
				replacement: "\t\tfinal: fields.every((f) => f.keyed.waits === 0)\n",
				why: "A lookup decided only where its search met none under way, as before: with Current's stage bound back, Current and Session each meet the other under way, both are decided at what they find with the other cut, Session at :child alone, and Package is borrowed at the package of every session of the learner; the property fails."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\t\tfields.filter((f) => isNonEmpty(f.keyed.values) || waiting.has(f.field)).map((f) => f.field)\n",
				replacement: "\t\tbound.map((b) => b.field)\n",
				why: "A lookup final by the fields it binds now alone: Session, its stage under way, takes its child alone, a key that field settles, and is decided there before Current's row can bind its stage; Package is borrowed at every session of the learner in every case; the property fails."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\t\t\t\twaits += 1\n",
				replacement: "",
				why: "A field that met a lookup under way waits on none all the same: Session is final at :child alone in the first round, Current not yet decided, so Package is borrowed at every session of the learner in every case; the property fails."
			}
		]
	}
)
