/**
 * A family append's reads of the stored group it appends to, and of the group's owner, outside every unit, under a
 * closed owner, need no borrow (analysis/isolation/borrows.ts foundedGroups): the owner's count law refuses a call that
 * commits a member at a group whose owner it did not insert, or an owner restated with other members, so each group is
 * founded whole by one call and never changes after, and a read at the group of a member row or an owner the call
 * states, in the statement that inserts the members, sees exactly what a serial history gives the call where it
 * commits, in any mode, whatever else the statement writes, whichever statement inserts the owner.
 *
 * The box: Owner keyed (pkg, id), closed, and Member keyed (pkg, owner, account), the members of Owner's counted family
 * at (pkg, owner), both outside every unit, each only inserted and read, and Other keyed (id), inserted too; one
 * member: a statement inserting Owner, before the reading statement, after the members' statement, or none; and the
 * reading statement, inserting Member, Member and Other, or Other alone, Member inserted by the next statement, that
 * reads Member at (pkg, owner) or Owner at (pkg, id), counted, negated or positively, its pkg bound to the stated Member
 * rows' pkg or a parameter, and its owner (or id) bound to the stated rows' owner, a union of two such rows' (nested
 * and alone), a stated Owner's id, their account, a relation parameter's owner, a union of a stated row's and a
 * relation parameter's, or a parameter: 3 × 3 × 2 × 3 × 2 × 7 = 756 cases.
 *
 * Oracle: the specification. The read is held, and the member proves no fault, exactly where each group field is
 * bound to the stated rows' own field (a stated Owner's id among them) or a parameter, one at least to the stated
 * rows', and its statement inserts Member. Any other read is a fault: `absence` for a counted or a negated one, the
 * owner's whole key counted at parameters among them (analysis/isolation/borrows.ts immutableFact), `borrow` for a
 * positive one, which reads one group per row of the call's own, or, at parameters alone, an immutable fact, the gate's
 * to judge (`gate` faults): the family's counted group or the owner's whole key, read positively.
 *
 * Features: each placement of the owner's statement, each shape of the reading statement, each relation read, each
 * mode, each binding.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { borrowInstallation, memberBorrows } from "#compiler/analysis/isolation/borrows.ts"
import type {
	MemberFacts,
	ReadBinding,
	ReadFact,
	RelationFacts,
	StatementFacts,
	UnionRows,
	WriteFact
} from "#compiler/analysis/isolation/facts.ts"
import { type BorrowFault, inputField } from "#compiler/core/certificate.ts"
import { ParamId } from "#compiler/core/ids.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"

type Owner = "the owner first" | "the owner after" | "no owner"
type Shape = "inserting Member" | "inserting Member and Other" | "inserting Other, Member next"
type Reader = "a read of the members" | "a read of the owner"
type Mode = "counted" | "negated" | "positive"
type Pkg = "a stated row's pkg" | "a parameter's pkg"
type Binding =
	| "a stated row's owner"
	| "a union of stated rows' owner"
	| "a stated owner's id"
	| "a stated row's account"
	| "a relation parameter's owner"
	| "a union with a relation parameter's owner"
	| "a parameter's owner"

interface Case {
	readonly owner: Owner
	readonly shape: Shape
	readonly reader: Reader
	readonly mode: Mode
	readonly pkg: Pkg
	readonly binding: Binding
}

type Feature = Owner | Shape | Reader | Mode | Pkg | Binding

const caseGen: Gen<Case> = (s) => ({
	owner: s.draw(element(["the owner first", "the owner after", "no owner"] as const)),
	shape: s.draw(
		element([
			"inserting Member",
			"inserting Member and Other",
			"inserting Other, Member next"
		] as const)
	),
	reader: s.draw(element(["a read of the members", "a read of the owner"] as const)),
	mode: s.draw(element(["counted", "negated", "positive"] as const)),
	pkg: s.draw(element(["a stated row's pkg", "a parameter's pkg"] as const)),
	binding: s.draw(
		element([
			"a stated row's owner",
			"a union of stated rows' owner",
			"a stated owner's id",
			"a stated row's account",
			"a relation parameter's owner",
			"a union with a relation parameter's owner",
			"a parameter's owner"
		] as const)
	)
})

const base = {
	triggerLaws: [],
	exclusions: [],
	generated: [],
	containments: [],
	inserts: { kind: "repeatable" },
	upkept: [],
	references: []
} as const

const relations: ReadonlyMap<string, RelationFacts> = new Map<string, RelationFacts>([
	[
		"Owner",
		{ ...base, keys: [["pkg", "id"]], primary: ["pkg", "id"], countedGroups: [], families: [] }
	],
	[
		"Member",
		{
			...base,
			keys: [["pkg", "owner", "account"]],
			primary: ["pkg", "owner", "account"],
			countedGroups: [["pkg", "owner"]],
			families: [
				{
					owner: "Owner",
					group: [
						{ field: "pkg", owner: "pkg" },
						{ field: "owner", owner: "id" }
					],
					kept: []
				}
			]
		}
	],
	["Other", { ...base, keys: [["id"]], primary: ["id"], countedGroups: [], families: [] }]
])

const inserted: ReadonlySet<TablePrivilege> = new Set<TablePrivilege>(["SELECT", "INSERT"])

const installation = borrowInstallation(
	relations,
	[
		new Map([
			["Owner", inserted],
			["Member", inserted],
			["Other", inserted]
		])
	],
	new Map(),
	new Map(),
	new Set(),
	new Set(),
	new Map(),
	new Map()
)

/** A field of the rows the call states of `relation`, alone (a member slot) or nested under a fresh owner (filled rows). */
const stated = (relation: string, slot: string, field: string): ReadBinding =>
	inputField({ kind: "member", slot: ParamId(slot), relation: relation }, field)

const alone = "slot:1:insert:none:Member"

/** A field of a declared relation parameter's rows. */
const declared: ReadBinding = inputField({ kind: "parameter", param: ParamId("rows") }, "owner")

/** The reading statement's one UNION's rows. */
const AT_UNION: UnionRows = { uses: [], union: 0 }

const bindingOf = (b: Binding): ReadBinding => {
	switch (b) {
		case "a stated row's owner":
			return stated("Member", alone, "owner")
		case "a union of stated rows' owner":
			return {
				kind: "union",
				rows: AT_UNION,
				arms: [stated("Member", "rows:nested", "owner"), stated("Member", alone, "owner")]
			}
		case "a stated owner's id":
			return stated("Owner", "slot:0:insert:none:Owner", "id")
		case "a stated row's account":
			return stated("Member", alone, "account")
		case "a relation parameter's owner":
			return declared
		case "a union with a relation parameter's owner":
			return { kind: "union", rows: AT_UNION, arms: [declared, stated("Member", alone, "owner")] }
		case "a parameter's owner":
			return { kind: "param", name: "owner" }
	}
}

const insertFact = (relation: string): WriteFact => ({
	relation,
	op: "insert",
	keyedBy: "arbiter",
	sets: [],
	certain: true,
	joined: []
})

/** An insert of `relation`, arbitrated at its key bound to its own slot's fields. */
const insertOf = (relation: string, key: Arr.NonEmptyReadonlyArray<string>): StatementFacts => ({
	writes: [insertFact(relation)],
	reads: [
		{
			relation,
			mode: "arbiter",
			base: "arbiter",
			probes: [],
			columns: [],
			group: {
				bound: Arr.map(key, (field) => ({
					field,
					by: stated(relation, `slot:0:insert:none:${relation}`, field)
				}))
			}
		}
	],
	probes: [],
	cores: [],
	uses: [],
	ctes: [],
	fills: [],
	stashes: false
})

/** The reading statement's inserts, by its shape. */
const shapeWrites = (shape: Shape): ReadonlyArray<WriteFact> => {
	switch (shape) {
		case "inserting Member":
			return [insertFact("Member")]
		case "inserting Member and Other":
			return [insertFact("Member"), insertFact("Other")]
		case "inserting Other, Member next":
			return [insertFact("Other")]
	}
}

/** The reading statement: its inserts by its shape, reading Member or Owner at the group. */
const readingOf = (c: Case): StatementFacts => {
	const pkg: ReadBinding =
		c.pkg === "a stated row's pkg" ? stated("Member", alone, "pkg") : { kind: "param", name: "pkg" }
	const read: ReadFact = {
		relation: c.reader === "a read of the members" ? "Member" : "Owner",
		mode: c.mode,
		base: c.mode,
		probes: [],
		columns: [],
		group: {
			bound: [
				{ field: c.reader === "a read of the members" ? "owner" : "id", by: bindingOf(c.binding) },
				{ field: "pkg", by: pkg }
			]
		}
	}
	return {
		writes: shapeWrites(c.shape),
		reads: [read],
		probes: [],
		cores: [],
		uses: [],
		ctes: [],
		fills: [],
		stashes: false
	}
}

/** The statements of a case's member: the owner's where it stands, the reading one, and Member's next to it where the
 * reading one inserts no Member. */
const memberOf = (c: Case): MemberFacts => {
	const owner = insertOf("Owner", ["pkg", "id"])
	const reading = readingOf(c)
	const next =
		c.shape === "inserting Other, Member next"
			? [insertOf("Member", ["pkg", "owner", "account"])]
			: []
	switch (c.owner) {
		case "the owner first":
			return { name: "m", statements: [owner, reading, ...next] }
		case "the owner after":
			return { name: "m", statements: [reading, ...next, owner] }
		case "no owner":
			return { name: "m", statements: [reading, ...next] }
	}
}

/** Whether a binding of the owner field is a stated row's own owner, or a stated owner's id. */
const statedOwner = (b: Binding): boolean =>
	b === "a stated row's owner" ||
	b === "a union of stated rows' owner" ||
	b === "a stated owner's id"

/** Whether the specification holds the read: every group field a stated row's own or a parameter, one at least a
 * stated row's, in a statement inserting Member. */
const held = (c: Case): boolean =>
	(statedOwner(c.binding) ||
		(c.binding === "a parameter's owner" && c.pkg === "a stated row's pkg")) &&
	c.shape !== "inserting Other, Member next"

/**
 * The fault a case's member is refused by, none where it is held. A positive read at parameters alone reads an
 * immutable fact, which the gate judges (`gate`): the family's counted group or the owner's whole key. Any other is an
 * absence fault, negated or counted, the owner's whole key counted at parameters among them, or a borrow fault,
 * positive.
 */
const expectedOf = (c: Case): ReadonlyArray<BorrowFault["kind"]> => {
	if (held(c)) {
		return []
	}
	const once = c.binding === "a parameter's owner" && c.pkg === "a parameter's pkg"
	if (once && c.mode === "positive") {
		return ["gate"]
	}
	return [c.mode === "positive" ? "borrow" : "absence"]
}

const caseText = (c: Case): string =>
	`${c.owner}, ${c.shape}, ${c.reader}, ${c.mode}, at ${c.pkg} and ${c.binding}`

/** A family append's reads of its own rows' groups and their owners under a closed owner need no borrow, in any mode. */
export const aReadOfAClosedOwnersFamilyOrOwnerAtTheGroupsOfTheRowsTheStatementAppendsNeedsNoBorrow =
	property.exhaust(finite(caseGen), {
		box: "Owner(pkg, id) closed, Member(pkg, owner, account) its counted family at (pkg, owner), Other(id), all outside every unit and only inserted; Owner inserted before the reading statement, after the members', or not; the reading statement inserting Member, Member and Other, or Other with Member next, reading Member at (pkg, owner) or Owner at (pkg, id), counted, negated or positively, pkg bound to the stated rows' pkg or a parameter, owner to the stated rows' owner, a union of them, a stated owner's id, their account, a relation parameter's owner, a union with one, or a parameter",
		needs: {},
		situations: [
			"the owner first",
			"the owner after",
			"no owner",
			"inserting Member",
			"inserting Member and Other",
			"inserting Other, Member next",
			"a read of the members",
			"a read of the owner",
			"counted",
			"negated",
			"positive",
			"a stated row's pkg",
			"a parameter's pkg",
			"a stated row's owner",
			"a union of stated rows' owner",
			"a stated owner's id",
			"a stated row's account",
			"a relation parameter's owner",
			"a union with a relation parameter's owner",
			"a parameter's owner"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: PropertyCase<Feature>) => (c: Case) =>
			Effect.sync(() => {
				k.note(c.owner)
				k.note(c.shape)
				k.note(c.reader)
				k.note(c.mode)
				k.note(c.pkg)
				k.note(c.binding)
				const proof = memberBorrows(memberOf(c), installation)
				assert.deepEqual(
					Arr.dedupe(Arr.map(proof.faults, (f) => f.kind)),
					[...expectedOf(c)],
					`${caseText(c)}: the member's faults`
				)
				assert.deepEqual(proof.borrows, [], `${caseText(c)}: the member borrows nothing`)
			}),
		oracle: {
			kind: "specification",
			name: "a read of a closed owner's family, or of its owner, at the group of each member row or owner the call states, in the statement inserting the members, needs no borrow; any other read of the group is a fault"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t} else if (!foundedGroups(member, p, at)) {\n",
				replacement: "\t\t} else if (p.statement >= 0) {\n",
				why: "A family append's read of its own rows' stored group under a closed owner is an absence fault, refusing every append (README Books record: Posting counted and negated at entry)."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\t\t\t\t\treturn at.some((a) => a.relation === input.relation && a.field === field)\n",
				replacement: "\t\t\t\t\treturn true\n",
				why: "A read at a stated row's other field, a group no row of the call is appended to, held as founded."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\t\t\t\t\t\t{ relation: family.owner, field: g.owner }\n",
				replacement: '\t\t\t\t\t\t\t\t{ relation: w.relation, field: "" }\n',
				why: "A read at the key of an owner the call inserts, a fresh owner's group, faulted (owner-copies' and insert-all-computed's Attr read at the stated Doc's key)."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\treturn (member.statements[p.statement]?.writes ?? []).some((w) => {\n",
				replacement: "\treturn member.statements.flatMap((s) => s.writes).some((w) => {\n",
				why: "A read in a statement before the one inserting the members held, whose snapshot the members' insert does not share."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: '\t\t\treturn !fields.includes("unbound") && fields.includes("stated")\n',
				replacement: '\t\t\treturn !fields.includes("unbound")\n',
				why: "A read at parameters alone, a group no stated row need be appended to, held as founded."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\t\t\t: p.read.relation === family.owner\n",
				replacement: "\t\t\t\t\t: p.read.relation === undefined\n",
				why: "A family append's read of the owner at the appended rows' group, a point read per own row, faulted (insert-all-computed's Doc and owner-copies' Node, read at each appended Attr's owner)."
			}
		]
	})
