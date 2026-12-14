/**
 * What family-moves.test.ts reads: a put of a family's member over a schema whose owner and member are open, or a reader
 * of a sequence member's slot, compiled for READ COMMITTED as generate compiles it, and its member's proof under the
 * borrow rules over the installation of its login's writes (program/isolation/borrows.ts installedBorrows).
 */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import {
	lockOrder,
	type MemberBorrows,
	memberBorrows
} from "#compiler/analysis/isolation/borrows.ts"
import type { BorrowFault, KeyField, KeySite } from "#compiler/core/certificate.ts"
import {
	borrowFacts,
	installationWrites,
	installedBorrows
} from "#compiler/program/isolation/borrows.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { drawn, int8, natural } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import {
	counted,
	fin,
	login,
	mutable,
	on,
	ordered,
	relation,
	role,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { succeeded } from "#test/support/assert.ts"
import { changeLogin, compiledMembers } from "#test/support/change-login.ts"

/** The family whose member the put moves: a sequence's, its member at a drawn slot, or a counted family's. */
const FAMILIES = ["a sequence", "a counted family"] as const

/** Two counted families of one owner, the member at its own group of each, so the owner's unit sits at two places of
 * the member. */
const TWICE = "two counted families of one owner"

/**
 * Where the owner and the member sit: each in a unit of its own at its own key (`apart`), so a put at the member's key
 * moves it to another owner, its old owner the one its stored row names; or both in one unit over the one key field
 * they share by name (`one unit`), so the old owner's key is learned under the very unit it keys.
 */
const UNITS = ["apart", "one unit"] as const

/**
 * A case: the family, or the two (TWICE), and the units of a put of Member (`move`); or, apart, a sequence's reader of a
 * member's slot, an insert of a Note at the member's key copying the slot `at` the member's row holds there (`read the
 * slot`).
 */
export type Case =
	| {
			readonly program: "move"
			readonly family: (typeof FAMILIES)[number] | typeof TWICE
			readonly units: (typeof UNITS)[number]
	  }
	| { readonly program: "read the slot"; readonly family: "a sequence"; readonly units: "apart" }

/** Every case: each family's put under each units, and the reader of a sequence member's slot. */
const CASES: readonly [Case, ...Array<Case>] = [
	{ program: "read the slot", family: "a sequence", units: "apart" },
	...Arr.flatMap(FAMILIES, (family) =>
		Arr.map(UNITS, (units): Case => ({ program: "move", family, units }))
	)
]

export const caseGen: Gen<Case> = (s) => s.draw(element(CASES))

/** The put of a member of two counted families of one owner under each units. */
export const twiceGen: Gen<Case> = (s) =>
	s.draw(element(Arr.map(UNITS, (units): Case => ({ program: "move", family: TWICE, units }))))

/** The relations' names. */
export const OWNER = "Owner"
export const MEMBER = "Member"

/** The one unit both sit in under one unit. */
export const HOLDER = "Holder"

/** Owner apart, in unit Owner at `owner`, its count drawn. */
const OwnerApart = relation(OWNER, { owner: int8, count: drawn(natural) }, ["owner"])

/** A sequence's member apart, in unit Member at `member`, at its drawn slot `at` of its owner `of`. */
const SlotApart = relation(MEMBER, { member: int8, of: int8, at: drawn(natural), payload: int8 }, [
	"member"
])

/** A counted family's member apart, in unit Member at `member`, of its owner `of`. */
const TagApart = relation(MEMBER, { member: int8, of: int8, payload: int8 }, ["member"])

/** Owner apart with a count of each of two counted families, `count` and `second`. */
const OwnerTwiceApart = relation(
	OWNER,
	{ owner: int8, count: drawn(natural), second: drawn(natural) },
	["owner"]
)

/** A member of two counted families of one owner apart, of its owner `of` in the first and `by` in the second. */
const TwiceApart = relation(MEMBER, { member: int8, of: int8, by: int8, payload: int8 }, ["member"])

/** Owner under one unit, keyed by `id`. */
const OwnerHeld = relation(OWNER, { id: int8, count: drawn(natural) }, ["id"])

/** A sequence's member under one unit, keyed by `id`. */
const SlotHeld = relation(MEMBER, { id: int8, of: int8, at: drawn(natural), payload: int8 }, ["id"])

/** A counted family's member under one unit, keyed by `id`. */
const TagHeld = relation(MEMBER, { id: int8, of: int8, payload: int8 }, ["id"])

/** Owner under one unit with a count of each of two counted families. */
const OwnerTwiceHeld = relation(
	OWNER,
	{ id: int8, count: drawn(natural), second: drawn(natural) },
	["id"]
)

/** A member of two counted families of one owner under one unit, keyed by `id`. */
const TwiceHeld = relation(MEMBER, { id: int8, of: int8, by: int8, payload: int8 }, ["id"])

/** The relation a reader of the slot inserts, keyed by the member it copies the slot of, in the member's unit. */
const Note = relation("Note", { member: int8, slot: natural }, ["member"])

const apartUnits = [
	unit("Owner", { owner: int8 }, "keyed"),
	unit("Member", { member: int8 }, "keyed")
] as const
const heldUnits = [unit(HOLDER, { id: int8 }, "keyed")] as const

/**
 * The case's login: Owner and Member, both open, a role writing them whose member is a put of Member; or, reading the
 * slot, a role inserting Note beside them whose member copies the slot of the member at :member into a Note there.
 */
const loginOf = (c: Case): unknown => {
	switch (c.program) {
		case "read the slot": {
			const S = schema(
				"FamilyMoves",
				[OwnerApart, SlotApart, Note],
				[
					ordered(on(SlotApart, "of", "at"), fin(OwnerApart, "count")),
					mutable(OwnerApart),
					mutable(SlotApart),
					...apartUnits
				]
			)
			const writer = role(
				S,
				"writer",
				{ Owner: OwnerApart, Member: SlotApart },
				{ writes: { [OWNER]: "write", [MEMBER]: "write" }, contexts: [], scope: {} }
			)
			const app = role(
				S,
				"app",
				{ Member: SlotApart, Note },
				{ writes: { Note: "insert" }, contexts: [], scope: {} }
			)
			const move = ChangeSet.empty(writer).put(writer.relations.Member, [])
			const copy = ChangeSet.empty(app).insert(
				app.relations.Note,
				query(app).rule((r) => {
					const member = param("member", int8)
					const { at } = v(app.relations.Member, "m")
					return r.match(app.relations.Member, { member, at }).find({ member, slot: at })
				})
			)
			return login(S, "moves_app", [writer, app], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: [workload(writer, { move }), workload(app, { copy })]
			})
		}
		case "move":
			switch (`${c.family} ${c.units}` as const) {
				case "a sequence apart": {
					const S = schema(
						"FamilyMoves",
						[OwnerApart, SlotApart],
						[
							ordered(on(SlotApart, "of", "at"), fin(OwnerApart, "count")),
							mutable(OwnerApart),
							mutable(SlotApart),
							...apartUnits
						]
					)
					const app = role(
						S,
						"app",
						{ Owner: OwnerApart, Member: SlotApart },
						{ writes: { [OWNER]: "write", [MEMBER]: "write" }, contexts: [], scope: {} }
					)
					const move = ChangeSet.empty(app).put(app.relations.Member, [])
					return login(S, "moves_app", [app], {
						connections: 1000,
						sla: { millis: 600_000 },
						workload: [workload(app, { move })]
					})
				}
				case "a counted family apart": {
					const S = schema(
						"FamilyMoves",
						[OwnerApart, TagApart],
						[
							counted(on(TagApart, "of"), fin(OwnerApart, "count")),
							mutable(OwnerApart),
							mutable(TagApart),
							...apartUnits
						]
					)
					const app = role(
						S,
						"app",
						{ Owner: OwnerApart, Member: TagApart },
						{ writes: { [OWNER]: "write", [MEMBER]: "write" }, contexts: [], scope: {} }
					)
					const move = ChangeSet.empty(app).put(app.relations.Member, [])
					return login(S, "moves_app", [app], {
						connections: 1000,
						sla: { millis: 600_000 },
						workload: [workload(app, { move })]
					})
				}
				case "a sequence one unit": {
					const S = schema(
						"FamilyMoves",
						[OwnerHeld, SlotHeld],
						[
							ordered(on(SlotHeld, "of", "at"), fin(OwnerHeld, "count")),
							mutable(OwnerHeld),
							mutable(SlotHeld),
							...heldUnits
						]
					)
					const app = role(
						S,
						"app",
						{ Owner: OwnerHeld, Member: SlotHeld },
						{ writes: { [OWNER]: "write", [MEMBER]: "write" }, contexts: [], scope: {} }
					)
					const move = ChangeSet.empty(app).put(app.relations.Member, [])
					return login(S, "moves_app", [app], {
						connections: 1000,
						sla: { millis: 600_000 },
						workload: [workload(app, { move })]
					})
				}
				case "a counted family one unit": {
					const S = schema(
						"FamilyMoves",
						[OwnerHeld, TagHeld],
						[
							counted(on(TagHeld, "of"), fin(OwnerHeld, "count")),
							mutable(OwnerHeld),
							mutable(TagHeld),
							...heldUnits
						]
					)
					const app = role(
						S,
						"app",
						{ Owner: OwnerHeld, Member: TagHeld },
						{ writes: { [OWNER]: "write", [MEMBER]: "write" }, contexts: [], scope: {} }
					)
					const move = ChangeSet.empty(app).put(app.relations.Member, [])
					return login(S, "moves_app", [app], {
						connections: 1000,
						sla: { millis: 600_000 },
						workload: [workload(app, { move })]
					})
				}
				case "two counted families of one owner apart": {
					const S = schema(
						"FamilyMoves",
						[OwnerTwiceApart, TwiceApart],
						[
							counted(on(TwiceApart, "of"), fin(OwnerTwiceApart, "count")),
							counted(on(TwiceApart, "by"), fin(OwnerTwiceApart, "second")),
							mutable(OwnerTwiceApart),
							mutable(TwiceApart),
							...apartUnits
						]
					)
					const app = role(
						S,
						"app",
						{ Owner: OwnerTwiceApart, Member: TwiceApart },
						{ writes: { [OWNER]: "write", [MEMBER]: "write" }, contexts: [], scope: {} }
					)
					const move = ChangeSet.empty(app).put(app.relations.Member, [])
					return login(S, "moves_app", [app], {
						connections: 1000,
						sla: { millis: 600_000 },
						workload: [workload(app, { move })]
					})
				}
				case "two counted families of one owner one unit": {
					const S = schema(
						"FamilyMoves",
						[OwnerTwiceHeld, TwiceHeld],
						[
							counted(on(TwiceHeld, "of"), fin(OwnerTwiceHeld, "count")),
							counted(on(TwiceHeld, "by"), fin(OwnerTwiceHeld, "second")),
							mutable(OwnerTwiceHeld),
							mutable(TwiceHeld),
							...heldUnits
						]
					)
					const app = role(
						S,
						"app",
						{ Owner: OwnerTwiceHeld, Member: TwiceHeld },
						{ writes: { [OWNER]: "write", [MEMBER]: "write" }, contexts: [], scope: {} }
					)
					const move = ChangeSet.empty(app).put(app.relations.Member, [])
					return login(S, "moves_app", [app], {
						connections: 1000,
						sla: { millis: 600_000 },
						workload: [workload(app, { move })]
					})
				}
			}
	}
}

/** The put's proof under the borrow rules, one for each variant its flight sends. */
export const proofsOf = (c: Case): ReadonlyArray<MemberBorrows> => {
	const compiled = changeLogin(loginOf(c))
	const installation = installedBorrows(
		borrowFacts(compiled.artifacts),
		succeeded(installationWrites(compiled.artifacts, [compiled]), "the login's writes")
	)
	const proved = c.program === "move" ? "move" : "copy"
	return Arr.flatMap(compiledMembers(compiled), (m) =>
		m.member === proved ? Arr.map(m.facts, (facts) => memberBorrows(facts, installation)) : []
	)
}

/** A fault by its kind, relation, and the unit and key fields it leaves, as the test names a fault it finds. */
export const faultText = (f: BorrowFault): string =>
	`${f.kind} ${f.relation}${f.kind === "key" ? ` ${f.unit} ${Arr.join(f.missing, ",")}` : ""}`

/** Whether a key site holds its keys by the call's own input or parameters alone. */
export const byInput = (site: KeySite): boolean =>
	site.kind === "bound" &&
	Arr.every(site.keys, (key) =>
		Arr.every(key, (f) => f.source.kind === "input" || f.source.kind === "param")
	)

/** The held sites a site reads its key under: itself where it is held, and every held site its found keys read, in turn. */
const heldWithin = (site: KeySite): ReadonlyArray<Extract<KeySite, { readonly kind: "held" }>> => {
	const found = (fields: ReadonlyArray<KeyField>) =>
		Arr.flatMap(fields, (f) => (f.source.kind === "found" ? heldWithin(f.source.site) : []))
	switch (site.kind) {
		case "bound":
		case "unfounded":
		case "learned":
			return Arr.flatMap(site.keys, found)
		case "held":
			return [site, ...Arr.flatMap(site.keys, found)]
		case "delta":
			return []
	}
}

/** The units a case's member and owner sit in: each its own apart, both Holder under one unit. */
export const unitsOf = (c: Case): { readonly member: string; readonly owner: string } =>
	c.units === "apart" ? { member: MEMBER, owner: OWNER } : { member: HOLDER, owner: HOLDER }

/**
 * Whether a key site is a shifted member's: a key the read of the members at the old owner's group finds, a lookup of
 * Member at a found group held under the owner's unit `owner`, at which the put writes them again.
 */
export const isShifted =
	(owner: string) =>
	(site: KeySite): boolean =>
		Arr.some(
			heldWithin(site),
			(h) =>
				h.relation === MEMBER &&
				h.under.kind === "unit" &&
				h.under.unit === owner &&
				Arr.some(h.keys, (key) => Arr.some(key, (k) => k.source.kind === "found"))
		)

/** Whether a case puts a member of two counted families of one owner. */
export const isTwice = (c: Case): boolean => c.family === TWICE

/**
 * Whether a key site is a shifted row's group of the other family: a lookup of Member at a found group of one family
 * (`at`, the old owner's), held under the owner's unit `owner`, reading the row's group of the other (`reads`), the
 * owner whose slots the merged write of the shifted rows sets again.
 */
export const isOtherGroup =
	(owner: string, at: string, reads: string) =>
	(site: KeySite): boolean =>
		site.kind === "held" &&
		site.relation === MEMBER &&
		site.under.kind === "unit" &&
		site.under.unit === owner &&
		Arr.every(site.keys, (key) =>
			Arr.every(key, (k) => k.field === at && k.source.kind === "found")
		) &&
		Arr.every(site.columns, (c) => c === reads)

/** Whether a key site is the group of the row a read of the member at its parameter finds, held under the member's unit:
 * the owner a reader of the member's slot borrows. */
export const isSlotsOwner = (site: KeySite): boolean =>
	site.kind === "held" &&
	site.relation === MEMBER &&
	site.under.kind === "unit" &&
	site.under.unit === MEMBER &&
	Arr.every(site.keys, (key) => Arr.every(key, (k) => k.source.kind === "param"))

/**
 * Whether a key site is the moved member's old owner: a field of the row the member's own lookup at its input key
 * finds, held under the member's unit `member` (KeySite `held`, FoundKey).
 */
export const isOldOwner =
	(member: string) =>
	(site: KeySite): boolean =>
		site.kind === "bound" &&
		Arr.every(site.keys, (key) =>
			Arr.every(
				key,
				(f) =>
					f.source.kind === "found" &&
					f.source.site.kind === "held" &&
					f.source.site.relation === MEMBER &&
					f.source.site.under.kind === "unit" &&
					f.source.site.under.unit === member &&
					Arr.every(f.source.site.keys, (found) =>
						Arr.every(found, (k) => k.source.kind === "input")
					)
			)
		)

/** Whether the proof's borrows take their locks in an order with no cycle (lockOrder). */
export const acyclic = (proof: MemberBorrows): boolean =>
	lockOrder(
		[
			{
				at: { login: "", role: "", member: { kind: "workload", name: "" } },
				borrows: proof.borrows
			}
		],
		[]
	).ok
