/**
 * A point lookup whose key field is bound to a UNION's column is a site at each arm's value of it
 * (analysis/isolation/borrows.ts keyValues, keyChoices; lookupSite): each row the lookup finds lies at one arm's value,
 * so a key a found row's column holds is held at the one lookup at every arm's key (core/certificate.ts KeySite `keys`).
 * Before, a lookup's key field took one value (keyValue), none at a UNION, so a read keyed at the column of a row such a
 * lookup finds left its key: metis's submit (statements 3 and 8) reads Package at the package of the TestSession row
 * found at the child of a PartEnd row read at `child` bound to a UNION of the call's parameter and a placed row's child,
 * and faulted `key` at Package (FOUND.md, UNION-KEY), as whole.test's family re-index of Place did at Exam (lane
 * UNION-X13).
 *
 * The box: Account(clerk, person) no role writes; Note(tag, person) written outside every unit; Item(package, slot) under
 * unit Package(package); Session(child, package) keyed by child, read only (a `learned` lookup) or under unit
 * Learner(child) and written (a `held` one). One member's statement 0 reads Account at clerk = :clerk and stashes it; its
 * statement 1 reads Session at child = a UNION of :child and another arm, and deletes the Item rows it reads at the
 * package of the Session row it found, and reads Note at tag = :tag where the Note row's person is the UNION's other
 * arm. The other arm is :other, the person of statement 0's Account row (placed), or the Note row's person: 6 cases.
 *
 * Oracle: the specification: :other and the Account person each reach a site, so the delete borrows Package exclusively
 * at one lookup site of Session at two keys, :child and the other arm's (:other, or the Account row's person, found),
 * a learned lookup, or one held under Learner, which the member borrows shared at the children it is held at, :child
 * among them; Note's person, a row at no whole key of a relation another call writes, reaches none, so the delete
 * faults `key` at Package.
 */

import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { assert, defined } from "@bjornpagen/testing/assert"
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
import { type KeyField, siteTuples } from "#compiler/core/certificate.ts"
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
		new Map(),
		new Set(),
		new Set(),
		new Map(),
		new Map()
	)

const installations = { learned: installationOf(false), held: installationOf(true) } as const

const read = (relation: string, bound: NonEmptyReadonlyArray<FieldBinding>): ReadFact => ({
	relation,
	mode: "positive",
	base: "positive",
	probes: [],
	columns: [],
	group: { bound }
})

const param = (name: string): ReadBinding => ({ kind: "param", name })

/** The UNION's arm other than :child. */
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
	const union: ReadBinding = {
		kind: "union",
		rows: { uses: [], union: 0 },
		arms: [param("child"), otherOf(c.other)]
	}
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
						joined: [[{ kind: "read", at: { cte: undefined, read: 1 } }]],
						sets: [],
						certain: false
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

/** A key of a site as the comparison reads it: its fields, each a parameter by its name or another source by its kind. */
const keyText = (key: NonEmptyReadonlyArray<KeyField>): string =>
	Arr.join(
		Arr.map(
			key,
			(f) => `${f.field}=${f.source.kind === "param" ? `:${f.source.name}` : f.source.kind}`
		),
		","
	)

export const aLookupAtAUnionKeyIsASiteAtEveryArm = property.exhaust(cases, {
	box: "Item under Package deleted at the package of the Session row found at child = a UNION of :child and another arm, Session read only or written under Learner; the other arm :other, placed from statement 0's Account, or a Note person at no key",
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
			assert.equal(sites.length, 1, `${how}: at one lookup of Session, at each arm's key`)
			const site = defined(sites[0], `${how}: the lookup site of Session`)
			assert.ok(
				site.kind === kind &&
					site.relation === "Session" &&
					site.columns.length === 1 &&
					site.columns[0] === "package",
				`${how}: the site a ${kind} lookup of Session, finding its package`
			)
			assert.deepEqual(
				Arr.map(siteTuples(site), keyText),
				["child=:child", c.other === "param" ? "child=:other" : "child=found"],
				`${how}: the lookup at :child and at the other arm's child, in text order`
			)
			const learner = unit("Learner")
			if (c.held) {
				assert.equal(learner.length, 1, `${how}: Learner borrowed for the held lookup`)
				assert.equal(learner[0]?.mode, "shared", `${how}: shared`)
				assert.ok(
					Arr.some(learner[0]?.keys ?? [], (k) =>
						Arr.some(siteTuples(k), (key) => k.kind === "bound" && keyText(key) === "child=:child")
					),
					`${how}: at :child, a child the lookup is held at`
				)
			} else {
				assert.deepEqual(learner, [], `${how}: no Learner, the lookup learned`)
			}
		}),
	oracle: {
		kind: "specification",
		name: "a lookup at a UNION-bound key is one site at every arm's key, a key its found row holds held at all of them; an arm at no site leaves the key"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/analysis/isolation/borrows.ts",
			original: "\tconst [union] = unions\n\tif (union === undefined) {\n",
			replacement: "\tconst union = undefined\n\tif (union === undefined) {\n",
			why: "A lookup's key field bound to a UNION takes no value, as before UNION-X13: no lookup of Session is a site, so the delete faults key at Package for every case; the property fails."
		},
		{
			file: "packages/engine/src/analysis/isolation/borrows.ts",
			original: "\tconst each = union.arms.map((arm, i) =>\n",
			replacement: "\tconst each = union.arms.slice(0, 1).map((arm, i) =>\n",
			why: "A lookup at a UNION-bound key is a site at its first arm's key alone: Package is borrowed at the lookup at :child and not at the other arm's, whose rows' packages go unlocked, and where the other arm reaches no site the delete is keyed regardless; the property fails."
		},
		{
			file: "packages/engine/src/analysis/isolation/borrows.ts",
			original:
				"\t\tvalues: each.every((e) => e.values !== undefined) && isNonEmpty(values) ? values : undefined,\n",
			replacement: "\t\tvalues: isNonEmpty(values) ? values : undefined,\n",
			why: "A UNION key's value is taken where any arm has one, not every: Note's person reaches no site, yet the delete borrows Package at the lookup at :child alone, leaving the Note person's Session rows' packages unlocked; the property fails."
		}
	]
})
