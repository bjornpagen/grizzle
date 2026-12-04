/**
 * A read keyed through a lookup whose field is bound to a UNION's column is keyed at each of the UNION's arms
 * (analysis/isolation/borrows.ts fieldAts, FieldAt `union`; keyAt), as a read whose own field is bound to one is
 * (keyOf): each row holds one arm's value, so the read binds its key where every arm does, at each arm's sites. Before,
 * a chain of stored bindings ended at the lookup, which keys no site at a UNION, and metis's submit (statements 3 and
 * 8), whose TestSession rows are found at the child of a PartEnd row read at `child` bound to a UNION of the call's
 * parameter and a placed row's child, faulted `key` at Learner (lane UNION-KEY).
 *
 * The box: Account(clerk, person) and End(child, part) no role writes; Note(tag, person) written outside every unit;
 * Session(child, stage) under unit Learner(child). One member's statement 0 reads Account at clerk = :clerk and stashes
 * it; its statement 1 reads Account at :clerk and End at part = :part, and deletes the Session it reads at
 * stage = :stage, and reads Note at tag = :tag where the Note row's person is the UNION's other arm. Session's child is
 * bound to a UNION of :child and another arm (`direct`), or to End's child, which End reads at that UNION (`chained`);
 * the other arm is :other, the Account row's person in the statement, the person of statement 0's Account row
 * (placed), or the Note row's person: 8 cases.
 *
 * Oracle: the specification: :other and both Account persons reach a site (a bound key, a learned lookup), so the
 * member borrows Learner exclusively at two key sites, :child's and the other arm's, a bound site where the other is
 * :other, else its learned lookup, chained as direct; Note's person, a row at no whole key of a relation another call
 * writes, reaches none, so the delete faults `key` at Learner, chained as direct.
 */

import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { assert } from "@bjornpagen/testing/assert"
import { boolean, element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { borrowInstallation, memberBorrows } from "#compiler/analysis/isolation/borrows.ts"
import type {
	FieldBinding,
	MemberFacts,
	ReadBinding,
	ReadFact,
	RelationFacts
} from "#compiler/analysis/isolation/facts.ts"
import type { KeySite } from "#compiler/core/certificate.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"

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

type UnitPlace =
	Parameters<typeof borrowInstallation>[2] extends ReadonlyMap<string, infer P> ? P : never

const WRITABLE: ReadonlySet<TablePrivilege> = new Set(["SELECT", "INSERT", "UPDATE", "DELETE"])
const READABLE: ReadonlySet<TablePrivilege> = new Set(["SELECT"])

const installation = borrowInstallation(
	new Map([
		["Account", facts([["clerk"]])],
		["End", facts([["child", "part"]])],
		["Note", facts([["tag", "person"]])],
		["Session", facts([["child", "stage"]])]
	]),
	[
		new Map<string, ReadonlySet<TablePrivilege>>([
			["Account", READABLE],
			["End", READABLE],
			["Note", WRITABLE],
			["Session", WRITABLE]
		])
	],
	new Map<string, UnitPlace>([
		["Session", { unit: "Learner", fields: [{ key: "child", field: "child" }] }]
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
	own: false,
	columns: [],
	group: { bound }
})

const param = (name: string): ReadBinding => ({ kind: "param", name })

/** The UNION's arm other than :child. */
type Other = "param" | "stored" | "placed" | "unkeyed"

interface Case {
	readonly chained: boolean
	readonly other: Other
}

const OTHER: ReadonlyArray<Other> & Readonly<{ 0: Other }> = [
	"param",
	"stored",
	"placed",
	"unkeyed"
]

const cases = finite((source): Case => ({
	chained: source.draw(boolean),
	other: source.draw(element(OTHER))
}))

const otherOf = (other: Other): ReadBinding => {
	switch (other) {
		case "param":
			return param("other")
		case "stored":
			return { kind: "stored", at: [{ uses: [], read: 0, field: "person" }] }
		case "placed":
			return { kind: "placed", statement: 0, at: [{ uses: [], read: 0, field: "person" }] }
		case "unkeyed":
			return { kind: "stored", at: [{ uses: [], read: 3, field: "person" }] }
	}
}

const memberOf = (c: Case): MemberFacts => {
	const union: ReadBinding = {
		kind: "union",
		rows: { uses: [], union: 0 },
		arms: [param("child"), otherOf(c.other)]
	}
	const reads: ReadonlyArray<ReadFact> = [
		read("Account", [{ field: "clerk", by: param("clerk") }]),
		read("End", [
			{ field: "child", by: union },
			{ field: "part", by: param("part") }
		]),
		read("Session", [
			{
				field: "child",
				by: c.chained ? { kind: "stored", at: [{ uses: [], read: 1, field: "child" }] } : union
			},
			{ field: "stage", by: param("stage") }
		]),
		...(c.other === "unkeyed" ? [read("Note", [{ field: "tag", by: param("tag") }])] : [])
	]
	return {
		name: "submit",
		statements: [
			{
				writes: [],
				reads: [read("Account", [{ field: "clerk", by: param("clerk") }])],
				probes: [],
				cores: [],
				uses: [],
				ctes: [],
				stashes: true,
				fills: []
			},
			{
				writes: [
					{
						relation: "Session",
						op: "delete",
						keyedBy: "reads",
						sets: [],
						certain: false,
						from: [{ cte: undefined, read: 2 }],
						carriers: []
					}
				],
				reads,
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

/** A key site as the comparison reads it: a bound one by its keys' fields, the keys apart, any other by its kind. */
const siteText = (k: KeySite): string =>
	k.kind === "bound"
		? `bound ${Arr.join(
				Arr.map(k.keys, (key) =>
					Arr.join(
						Arr.map(
							key,
							(f) => `${f.field}=${f.source.kind === "param" ? `:${f.source.name}` : f.source.kind}`
						),
						","
					)
				),
				" | "
			)}`
		: k.kind

export const aLookupAtAUnionKeysAtEveryArm = property.exhaust(cases, {
	box: "Session under Learner keyed at a UNION of :child and another arm, directly or through End's child, End read at that UNION; the other arm :other, an Account person in the statement or placed from statement 0, or a Note person at no key",
	needs: {},
	situations: [],
	check: () => (c: Case) =>
		Effect.sync(() => {
			const proof = memberBorrows(memberOf(c), installation)
			const learner = Arr.filter(
				proof.borrows,
				(b) => b.lock.kind === "unit" && b.lock.unit === "Learner"
			)
			const how = `${c.chained ? "chained" : "direct"}, ${c.other}`
			if (c.other === "unkeyed") {
				assert.deepEqual(learner, [], `${how}: Learner is not borrowed`)
				assert.ok(
					Arr.some(proof.faults, (f) => f.kind === "key" && f.statement === 1),
					`${how}: the delete faults key at Learner, Note's person reaching no site`
				)
				return
			}
			assert.deepEqual(proof.faults, [], `${how}: no read or write faults`)
			assert.equal(learner.length, 1, `${how}: one borrow of Learner`)
			const [borrow] = learner
			assert.equal(borrow?.mode, "exclusive", `${how}: the delete borrows Learner exclusively`)
			assert.deepEqual(
				Arr.map(borrow?.keys ?? [], siteText),
				c.other === "param"
					? ["bound child=:child", "bound child=:other"]
					: ["bound child=:child", "learned"],
				`${how}: at :child's key and the other arm's`
			)
		}),
	oracle: {
		kind: "specification",
		name: "a read keyed through a lookup's UNION-bound field is keyed at every arm's site, as one keyed at the UNION itself; an arm at no site leaves the key"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/analysis/isolation/borrows.ts",
			original: "\treturn [...sources, ...lookups, ...unions]\n",
			replacement: "\treturn [...sources, ...lookups]\n",
			why: "A chain of stored bindings ends at a UNION, as before UNION-KEY for a chain through a lookup: Session keyed at End's child faults key at Learner, and so does Session keyed at the UNION itself; the property fails."
		},
		{
			file: "packages/engine/src/analysis/isolation/borrows.ts",
			original:
				'\t\t\t\t\tall.kind === "missing"\n\t\t\t\t\t\t? all\n\t\t\t\t\t\t: next.kind === "missing"\n\t\t\t\t\t\t\t? next\n',
			replacement:
				'\t\t\t\t\tall.kind === "missing"\n\t\t\t\t\t\t? next\n\t\t\t\t\t\t: next.kind === "missing"\n\t\t\t\t\t\t\t? all\n',
			why: "A UNION is keyed where any arm is, not every one: Note's person reaches no site, yet the delete borrows Learner at :child's key alone and leaves the Note person's rows unlocked; the property fails."
		},
		{
			file: "packages/engine/src/analysis/isolation/borrows.ts",
			original:
				"\t\tunion === undefined\n\t\t\t? undefined\n\t\t\t: mapArms(union.arms, (_, arm) =>\n",
			replacement:
				'\t\tunion === undefined || union.arms.some((arm) => arm.by.kind === "stored")\n\t\t\t? undefined\n\t\t\t: mapArms(union.arms, (_, arm) =>\n',
			why: "A UNION with a stored arm is not split by arm (metis save, ResponseSnapshot at Learner): chained, End read at the UNION of :child and the Account row's person, the delete borrows Learner at that person's learned lookup alone and leaves :child's rows unlocked; the property fails."
		}
	]
})
