/**
 * A lookup that meets one still under way, a cycle among them, is decided at what it finds with that one cut only once
 * no lookup its search meets is decided otherwise, and at none only where none of them finds a site, a none kept for
 * every later search only then (analysis/isolation/borrows.ts searchedSites, lookupSites): a site found with the cycle
 * cut is a chain of lookups at keys the call holds, which holds on every path to the lookup. metis's bookmark:
 * TestSession was first searched as a lookup inside the search of the Valid row its child is learned from, the chain
 * back to Valid cut there, and kept as no site; TestMember, keyed by the package of that TestSession row, then read the
 * kept nothing and was refused at Package, though TestSession's child is found through Valid at the account the call's
 * clerk holds (lane GREEN7).
 *
 * The box: Account(clerk, person) and Valid(child, number, test) no role writes; Session(child, stage, package) under
 * unit Learner(child), keyed (child, stage); Content(test) under unit Test(test); Member(package, item) under unit
 * Package(package), keyed (package, item). One member reads Account at clerk = :clerk, Valid at its child's class
 * {Session.child, Account.person}, Session at child = Valid.child and package = Member.package, Content at Valid.test and
 * Member at package = Session.package, and deletes the Member it reads; Content is read before Member or after it: 2
 * cases.
 *
 * Oracle: the specification: Account at :clerk is a learned row, so Valid is learned at its child, Session is held under
 * Learner at (Valid.child, :stage), and Member is keyed at the package that Session row holds; no read has a fault,
 * whichever order the reads stand in.
 */

import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { assert } from "@bjornpagen/testing/assert"
import { boolean, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { borrowInstallation, memberBorrows } from "#compiler/analysis/isolation/borrows.ts"
import type {
	FieldBinding,
	MemberFacts,
	ReadBinding,
	ReadFact,
	RelationFacts,
	StoredField
} from "#compiler/analysis/isolation/facts.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"
import { storedClass } from "#test/support/stored-class.ts"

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

const WRITABLE: ReadonlySet<TablePrivilege> = new Set(["SELECT", "INSERT", "UPDATE", "DELETE"])
const READABLE: ReadonlySet<TablePrivilege> = new Set(["SELECT"])

const installation = borrowInstallation(
	new Map([
		["Account", facts([["clerk"]])],
		["Valid", facts([["child", "number"]])],
		["Session", facts([["child", "stage"]])],
		["Content", facts([["test"]])],
		["Member", facts([["package", "item"]])]
	]),
	[
		new Map<string, ReadonlySet<TablePrivilege>>([
			["Account", READABLE],
			["Valid", READABLE],
			["Session", WRITABLE],
			["Content", WRITABLE],
			["Member", WRITABLE]
		])
	],
	new Map<string, UnitPlace>([
		["Session", { unit: "Learner", fields: [{ key: "child", field: "child" }] }],
		["Content", { unit: "Test", fields: [{ key: "test", field: "test" }] }],
		["Member", { unit: "Package", fields: [{ key: "package", field: "package" }] }]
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

const stored = (at: number, field: string): ReadBinding => {
	const one: StoredField = { uses: [], read: at, field }
	return { kind: "stored", at: one }
}

const param = (name: string): ReadBinding => ({ kind: "param", name })

/** The member, Content read before Member (`contentFirst`) or after it. */
const memberOf = (contentFirst: boolean): MemberFacts => {
	const [content, member] = contentFirst ? [3, 4] : [4, 3]
	const reads: Array<ReadFact> = []
	reads[0] = read("Account", [{ field: "clerk", by: param("clerk") }])
	reads[1] = read("Valid", [
		{
			field: "child",
			by: storedClass([
				{ uses: [], read: 2, field: "child" },
				{ uses: [], read: 0, field: "person" }
			])
		},
		{ field: "number", by: param("number") }
	])
	reads[2] = read("Session", [
		{ field: "child", by: stored(1, "child") },
		{ field: "stage", by: param("stage") },
		{ field: "package", by: stored(member, "package") }
	])
	reads[content] = read("Content", [{ field: "test", by: stored(1, "test") }])
	reads[member] = read("Member", [
		{ field: "package", by: stored(2, "package") },
		{ field: "item", by: param("item") }
	])
	return {
		name: "bookmark",
		statements: [
			{
				writes: [
					{
						relation: "Member",
						op: "delete",
						keyedBy: "reads",
						sets: [],
						certain: false,
						joined: [[{ kind: "read", at: { cte: "statement", read: member } }]]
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

export const aLookupFoundOnOnePathIsFoundOnEvery = property.exhaust(finite(boolean), {
	box: "Account, Valid unwritten; Session under Learner, Content under Test, Member under Package; Session keyed by Valid's child and holding Member's package; Content read before Member or after",
	needs: {},
	situations: [],
	check: () => (contentFirst: boolean) =>
		Effect.sync(() => {
			const proof = memberBorrows(memberOf(contentFirst), installation)
			assert.deepEqual(
				proof.faults,
				[],
				`${contentFirst ? "Content first" : "Member first"}: every read is keyed, Member at the package of the Session row Valid's child finds`
			)
		}),
	oracle: {
		kind: "specification",
		name: "Session is held at Valid's child and :stage whatever path searched it first, so Member is keyed at its package"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/analysis/isolation/borrows.ts",
			original:
				"\t\t\t\tif (!decided.has(read) && (cut.size === 0 || cut.has(read))) {\n\t\t\t\t\tdecided.set(read, { site: cut.get(read) ?? [] })\n",
			replacement: "\t\t\t\tif (!decided.has(read)) {\n\t\t\t\t\tdecided.set(read, { site: [] })\n",
			why: "A cycle of lookups under way decided at none, as a search cut short at its own path was kept as no site before GREEN7: Valid and Session each meet the other under way and find a site with it cut, both are decided none, and Member is refused at Package; the property fails."
		}
	]
})
