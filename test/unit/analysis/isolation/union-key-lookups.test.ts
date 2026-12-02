/**
 * A point lookup whose key field is bound to a UNION's column is a site at each choice of a member for it
 * (analysis/isolation/borrows.ts keyValues, keyChoices; lookupSite): each row the lookup finds lies at one member's
 * value, so a key a found row's column holds is held at every member's lookup, the lookups' sites together. Before, a
 * lookup's key field took one value (keyValue), none at a UNION, so a read keyed at the column of a row such a lookup
 * finds left its key: metis's submit (statements 3 and 8) reads Package at the package of the TestSession row found at
 * the child of a PartEnd row read at `child` bound to a UNION of the call's parameter and a placed row's child, and
 * faulted `key` at Package (FOUND.md, UNION-KEY), as whole.test's family re-index of Place did at Exam (lane UNION-X13).
 *
 * The box: Account(clerk, person) no role writes; Note(tag, person) written outside every unit; Item(package, slot) under
 * unit Package(package); Session(child, package) keyed by child, read only (a `learned` lookup) or under unit
 * Learner(child) and written (a `held` one). One member's statement 0 reads Account at clerk = :clerk and stashes it; its
 * statement 1 reads Session at child = a UNION of :child and another member, and deletes the Item rows it reads at the
 * package of the Session row it found, and reads Note at tag = :tag where the Note row's person is the UNION's other
 * member. The other member is :other, the person of statement 0's Account row (placed), or the Note row's person: 6
 * cases.
 *
 * Oracle: the specification: :other and the Account person each reach a site, so the delete borrows Package exclusively
 * at two lookup sites of Session, at :child and at the other member, each a learned lookup, or one held under Learner,
 * which the member borrows shared at the child each is held at, :child among them; Note's person, a row at no whole key of a relation
 * another call writes, reaches none, so the delete faults `key` at Package.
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

/** The installation, Session read only (`learned`) or written under Learner (`held`). */
const installationOf = (held: boolean) =>
	borrowInstallation(
		new Map([
			["Account", facts([["clerk"]])],
			["Item", facts([["package", "slot"]])],
			["Note", facts([["tag", "person"]])],
			["Session", facts([["child"]])]
		]),
		[
			new Map<string, ReadonlySet<TablePrivilege>>([
				["Account", READABLE],
				["Item", WRITABLE],
				["Note", WRITABLE],
				["Session", held ? WRITABLE : READABLE]
			])
		],
		new Map<string, UnitPlace>([
			["Item", { unit: "Package", fields: [{ key: "package", field: "package" }] }],
			...(held
				? [["Session", { unit: "Learner", fields: [{ key: "child", field: "child" }] }] as const]
				: [])
		]),
		new Set(),
		new Set(),
		new Set(),
		new Map()
	)

const installations = { learned: installationOf(false), held: installationOf(true) } as const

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

/** The UNION's member other than :child. */
type Other = "param" | "placed" | "unkeyed"

interface Case {
	readonly held: boolean
	readonly other: Other
}

const OTHER: ReadonlyArray<Other> & Readonly<{ 0: Other }> = ["param", "placed", "unkeyed"]

const cases = finite((source): Case => ({
	held: source.draw(boolean),
	other: source.draw(element(OTHER))
}))

const otherOf = (other: Other): ReadBinding => {
	switch (other) {
		case "param":
			return param("other")
		case "placed":
			return { kind: "placed", statement: 0, at: [{ uses: [], read: 0, field: "person" }] }
		case "unkeyed":
			return { kind: "stored", at: [{ uses: [], read: 2, field: "person" }] }
	}
}

const memberOf = (c: Case): MemberFacts => {
	const union: ReadBinding = { kind: "union", members: [param("child"), otherOf(c.other)] }
	const reads: ReadonlyArray<ReadFact> = [
		read("Session", [{ field: "child", by: union }]),
		read("Item", [
			{ field: "package", by: { kind: "stored", at: [{ uses: [], read: 0, field: "package" }] } }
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
						relation: "Item",
						op: "delete",
						keyedBy: "reads",
						from: [{ cte: undefined, read: 1 }],
						carriers: [],
						sets: []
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

export const aLookupAtAUnionKeyIsASiteAtEveryMember = property.exhaust(cases, {
	box: "Item under Package deleted at the package of the Session row found at child = a UNION of :child and another member, Session read only or written under Learner; the other member :other, placed from statement 0's Account, or a Note person at no key",
	needs: {},
	situations: [],
	check: () => (c: Case) =>
		Effect.sync(() => {
			const proof = memberBorrows(memberOf(c), installations[c.held ? "held" : "learned"])
			const how = `${c.held ? "held" : "learned"}, ${c.other}`
			const unit = (name: string) =>
				Arr.filter(proof.borrows, (b) => b.lock.kind === "unit" && b.lock.unit === name)
			const pkg = unit("Package")
			if (c.other === "unkeyed") {
				assert.deepEqual(pkg, [], `${how}: Package is not borrowed`)
				assert.ok(
					Arr.some(
						proof.faults,
						(f) => f.kind === "key" && f.statement === 1 && f.unit === "Package"
					),
					`${how}: the delete faults key at Package, Note's person reaching no site`
				)
				return
			}
			assert.deepEqual(proof.faults, [], `${how}: no read or write faults`)
			assert.equal(pkg.length, 1, `${how}: one borrow of Package`)
			const [borrow] = pkg
			assert.equal(borrow?.mode, "exclusive", `${how}: the delete borrows Package exclusively`)
			const kind = c.held ? "held" : "learned"
			const sites = borrow?.keys ?? []
			assert.equal(sites.length, 2, `${how}: at a lookup of Session at each member`)
			assert.ok(
				Arr.every(
					sites,
					(k) =>
						k.kind === kind &&
						k.relation === "Session" &&
						k.columns.length === 1 &&
						k.columns[0] === "package" &&
						k.key.length === 1 &&
						k.key[0].field === "child"
				),
				`${how}: each site a ${kind} lookup of Session at child, finding its package`
			)
			assert.ok(
				Arr.some(
					sites,
					(k) =>
						k.kind !== "bound" &&
						k.kind !== "delta" &&
						k.key[0].source.kind === "param" &&
						k.key[0].source.name === "child"
				),
				`${how}: one lookup is at :child`
			)
			const learner = unit("Learner")
			if (c.held) {
				assert.equal(learner.length, 1, `${how}: Learner borrowed for the held lookups`)
				assert.equal(learner[0]?.mode, "shared", `${how}: shared`)
				assert.ok(
					Arr.some(
						learner[0]?.keys ?? [],
						(k) =>
							k.kind === "bound" &&
							k.fields[0].source.kind === "param" &&
							k.fields[0].source.name === "child"
					),
					`${how}: at :child, the child the lookup at :child is held at`
				)
			} else {
				assert.deepEqual(learner, [], `${how}: no Learner, the lookups learned`)
			}
		}),
	oracle: {
		kind: "specification",
		name: "a lookup at a UNION-bound key is a site at every member, a key its found row holds held at all of them; a member at no site leaves the key"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/analysis/isolation/borrows.ts",
			original:
				"\tconst least = leastHeldOf(found, (f) => f.site)\n\tconst [union] = unions\n\tif (least !== undefined || union === undefined) {\n",
			replacement:
				"\tconst least = leastHeldOf(found, (f) => f.site)\n\tconst union = undefined\n\tif (least !== undefined || union === undefined) {\n",
			why: "A lookup's key field bound to a UNION takes no value, as before UNION-X13: no lookup of Session is a site, so the delete faults key at Package for every case; the property fails."
		},
		{
			file: "packages/engine/src/analysis/isolation/borrows.ts",
			original:
				"\t\tmapNonEmpty(first.sources, (source) => [{ field: first.field, source }] as const)\n",
			replacement: "\t\t[[{ field: first.field, source: first.sources[0] }]] as const\n",
			why: "A lookup at a UNION-bound key is a site at its first member alone: Package is borrowed at the lookup at :child and not at the other member's, whose rows' packages go unlocked; the property fails."
		},
		{
			file: "packages/engine/src/analysis/isolation/borrows.ts",
			original:
				"\t\tconst each = keyValues(at, reach, member.reads, member.by, seen, under, member.seen)\n\t\tif (each === undefined) {\n\t\t\treturn undefined\n\t\t}\n",
			replacement:
				"\t\tconst each = keyValues(at, reach, member.reads, member.by, seen, under, member.seen)\n\t\tif (each === undefined) {\n\t\t\tcontinue\n\t\t}\n",
			why: "A UNION key's value is taken where any member has one, not every: Note's person reaches no site, yet the delete borrows Package at the lookup at :child alone, leaving the Note person's Session rows' packages unlocked; the property fails."
		}
	]
})
