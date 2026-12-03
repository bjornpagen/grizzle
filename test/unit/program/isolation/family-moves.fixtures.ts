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
import type { BorrowFault, KeySite } from "#compiler/core/certificate.ts"
import { installationWrites, installedBorrows } from "#compiler/program/isolation/borrows.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { drawn, int8, natural } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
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

const apartUnits = [unit("Owner", { owner: int8 }), unit("Member", { member: int8 })] as const
const heldUnits = [unit("Holder", { id: int8 })] as const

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
				{ write: [OWNER, MEMBER] }
			)
			const app = role(S, "app", { Member: SlotApart, Note }, { insert: ["Note"] })
			const move = ChangeSet.empty(writer).put(writer.relations.Member, [])
			const copy = ChangeSet.empty(app).insert(
				app.relations.Note,
				query(app).rule((r) => {
					const member = r.param("member", int8)
					const { at } = v(app.relations.Member, "m")
					return r.match(app.relations.Member, { member, at }).find({ member, slot: at })
				})
			)
			return login(S, "moves_app", [writer, app], {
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
						{ write: [OWNER, MEMBER] }
					)
					const move = ChangeSet.empty(app).put(app.relations.Member, [])
					return login(S, "moves_app", [app], { workload: [workload(app, { move })] })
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
						{ write: [OWNER, MEMBER] }
					)
					const move = ChangeSet.empty(app).put(app.relations.Member, [])
					return login(S, "moves_app", [app], { workload: [workload(app, { move })] })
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
						{ write: [OWNER, MEMBER] }
					)
					const move = ChangeSet.empty(app).put(app.relations.Member, [])
					return login(S, "moves_app", [app], { workload: [workload(app, { move })] })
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
						{ write: [OWNER, MEMBER] }
					)
					const move = ChangeSet.empty(app).put(app.relations.Member, [])
					return login(S, "moves_app", [app], { workload: [workload(app, { move })] })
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
						{ write: [OWNER, MEMBER] }
					)
					const move = ChangeSet.empty(app).put(app.relations.Member, [])
					return login(S, "moves_app", [app], { workload: [workload(app, { move })] })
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
						{ write: [OWNER, MEMBER] }
					)
					const move = ChangeSet.empty(app).put(app.relations.Member, [])
					return login(S, "moves_app", [app], { workload: [workload(app, { move })] })
				}
			}
	}
}

/** The put's proof under the borrow rules, one for each variant its flight sends. */
export const proofsOf = (c: Case): ReadonlyArray<MemberBorrows> => {
	const compiled = changeLogin(loginOf(c))
	const installation = installedBorrows(
		compiled.artifacts,
		succeeded(installationWrites(compiled.artifacts, [compiled]), "the login's writes")
	)
	const proved = c.program === "move" ? "move" : "copy"
	return Arr.flatMap(compiledMembers(compiled), (m) =>
		m.member === proved ? Arr.map(m.facts, (facts) => memberBorrows(facts, installation)) : []
	)
}

/** A fault as faultsOf names it. */
export const faultText = (f: BorrowFault): string =>
	`${f.kind} ${f.relation}${f.kind === "key" ? ` ${f.unit} ${Arr.join(f.missing, ",")}` : ""}`

/**
 * The member's faults, each a read or a write of a relation its family write leaves unkeyed (BorrowFault `key`): none
 * apart; under one unit, where each key the old owner and the members after the moved one are read and written at is
 * learned under that unit at another, an order no call keeps (lockOrder's cycle of one), the old owner's update and
 * reads and the members' reads and writes again: one fault of each of the two relations, the same record whichever of
 * its statement's reads and writes finds it, and a member states each fault once (analysis/isolation/borrows.ts
 * memberBorrows).
 */
export const faultsOf = (c: Case): ReadonlyArray<string> => {
	if (c.units === "apart") {
		return []
	}
	const owner = `key ${OWNER} Holder id`
	const member = `key ${MEMBER} Holder id`
	return [member, owner]
}

/** Whether a key site holds its key by the call's own input or parameters alone. */
export const byInput = (site: KeySite): boolean =>
	site.kind === "bound" &&
	Arr.every(site.fields, (f) => f.source.kind === "input" || f.source.kind === "param")

/** Whether a key site is the group of the row a read of the member at its parameter finds, held under the member's unit:
 * the owner a reader of the member's slot borrows. */
export const isSlotsOwner = (site: KeySite): boolean =>
	site.kind === "held" &&
	site.relation === MEMBER &&
	site.under.kind === "unit" &&
	site.under.unit === MEMBER &&
	Arr.every(site.key, (k) => k.source.kind === "param")

/**
 * Whether a key site is the moved member's old owner: a field of the row the member's own lookup at its input key
 * finds, held under the member's unit (KeySite `held`, FoundKey).
 */
export const isOldOwner = (site: KeySite): boolean =>
	site.kind === "bound" &&
	Arr.every(
		site.fields,
		(f) =>
			f.source.kind === "found" &&
			f.source.site.kind === "held" &&
			f.source.site.relation === MEMBER &&
			f.source.site.under.kind === "unit" &&
			f.source.site.under.unit === MEMBER &&
			Arr.every(f.source.site.key, (k) => k.source.kind === "input")
	)

/** Whether the proof's borrows take their locks in an order with no cycle (lockOrder). */
export const acyclic = (proof: MemberBorrows): boolean =>
	lockOrder([{ at: { login: "", role: "", member: "" }, borrows: proof.borrows }], []).ok
