/** What the properties of entry-occupants.test.ts read: its spaces, models and helpers. */
import {
	boolean,
	constant,
	element,
	type Gen,
	int,
	map,
	oneOf,
	option,
	type Steered
} from "@bjornpagen/testing/gen"
import { Array as Arr, Option } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { bool, int4, range } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	context,
	key,
	login,
	mutable,
	on,
	relation,
	role,
	schema,
	select,
	unit
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import { migratedOnceTemplate } from "#test/support/installed.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"

/**
 * A query entry's write meets every stored fact at every unique object of its target as that object's law.
 *
 * README, "Writing through a role" and "Errors and outcomes": a put or insert that collides with a fact outside the
 * entry, at a key, is `refused` on that key's law alone, and a key broken by a stored fact inside the entry
 * or outside it shows the key you submitted, in the fields you wrote it in.
 *
 * Seat(id, code, grp, lead, team, holder) has four unique objects, each a key (fin.md §6, "at most one"): its primary
 * key; the candidate key code; at most one lead per group, `key(on(select(Seat, lead), "grp"))`, a UNIQUE over the
 * selected side's generated law column; and at most one seat per team, `key(on(Seat, "team"))`. The role `holder`
 * writes MySeat, the seats of the session's subject, so a seat of another holder is a fact outside its world. A case
 * stores carl's seat (outside ann's world), ann's own seat (inside it), both or neither, lawfully, and ann inserts one
 * seat through MySeat. Every stored seat that conflicts with hers at an object is a refusal by that object's law,
 * whichever world holds it; with none she inserts it, and an exact repeat of her own changes nothing. No outcome is a
 * TransientFailure: nothing runs concurrently, so a write that meets a stored fact the role cannot see and fails
 * transiently fails again on every retry (the livelock FR2 fixed at the at-most-one objects, which the precheck did not
 * probe). The oracle is the specification turned into a checker: each object's conflict, stated over the drawn values.
 *
 * Features: an occupant outside the entry at each unique object, one inside it at the selected and the team keys, an
 * exact repeat, and an insert accepted.
 *
 * Kept: a lead-free seat inserted into an empty table (TEST_SEED=432815973's floor case 2, shrunk), whose precheck met
 * the at most one lead object at the UNIQUE's own law column and was "permission denied for table seat": ann's role
 * holds column SELECT on Seat's fields alone, so a write through her entry meets that object at its fields and its
 * selection (write/insert/unique.ts entryUniques).
 */
const Subject = str.regex("^u_[a-z]{1,8}$")

export const Seat = relation(
	"Seat",
	{
		id: int4,
		code: int4,
		grp: int4,
		lead: bool,
		team: int4,
		holder: Subject
	},
	["id"]
)

export const codeKey = key(on(Seat, "code"))

export const oneLead = key(
	on(
		select(Seat, (x) => x.lead),
		"grp"
	)
)

export const oneSeat = key(on(Seat, "team"))

export const seatsAt = (name: string) => {
	const base = schema(name, [Seat], [codeKey, oneLead, oneSeat])
	const Session = context.claims("Session", { sub: Subject })
	const mine = query(base).rule((r) => {
		const { id, code, grp, lead, team, holder } = v(Seat, "seat")
		return r
			.match(Seat, { id, code, grp, lead, team, holder })
			.match(Session, { sub: holder })
			.find({ id, code, grp, lead, team })
	})
	const holder = role(
		base,
		"holder",
		{ MySeat: mine },
		{ writes: { MySeat: "insert" }, contexts: [Session], scope: {} }
	)
	return {
		base,
		holder,
		desk: login(base, "desk", [holder], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [
				workload(holder, {
					insertSeat: ChangeSet.empty(holder).insert(holder.relations.MySeat, [])
				})
			]
		})
	}
}

/** A seat as MySeat holds it. */
interface Values {
	readonly id: number
	readonly code: number
	readonly grp: number
	readonly lead: boolean
	readonly team: number
}

/** A seat over small domains, so every object meets, its lead drawn by `lead`. */
const valuesOf =
	(lead: Gen<boolean>): Gen<Values> =>
	(source) => ({
		id: source.draw(int(1, 3)),
		code: source.draw(int(1, 3)),
		grp: source.draw(int(1, 2)),
		lead: source.draw(lead),
		team: source.draw(int(1, 3))
	})

const valuesGen = valuesOf(boolean)

export type ObjectName = "primary key" | "candidate key" | "at most one lead" | "at most one seat"

/** A unique object of Seat: the head fields its refusal's witness names, and when two seats conflict there. */
interface UniqueObject {
	readonly name: ObjectName
	readonly witness: ReadonlyArray<keyof Values>
	readonly conflict: (a: Values, b: Values) => boolean
}

const objects: ReadonlyArray<UniqueObject> = [
	{ name: "primary key", witness: ["id"], conflict: (a, b) => a.id === b.id },
	{ name: "candidate key", witness: ["code"], conflict: (a, b) => a.code === b.code },
	{
		name: "at most one lead",
		witness: ["grp"],
		conflict: (a, b) => a.lead && b.lead && a.grp === b.grp
	},
	{ name: "at most one seat", witness: ["team"], conflict: (a, b) => a.team === b.team }
]

/** A seat held by `holder` as a VALUES row of Seat's columns. */
export const row = (s: Values, holder: string): string =>
	`(${s.id}, ${s.code}, ${s.grp}, ${s.lead}, ${s.team}, '${holder}')`

export const same = (a: Values, b: Values): boolean =>
	a.id === b.id && a.code === b.code && a.grp === b.grp && a.lead === b.lead && a.team === b.team

/** Carl's seat and ann's own, each stored or not, never conflicting; and the seat ann inserts. */
interface OccupantCase {
	readonly hidden: Option.Option<Values>
	readonly inside: Option.Option<Values>
	readonly submitted: Values
}

/** `s` with its `field` taken from `from`. */
const withField = (s: Values, field: keyof Values, from: Values): Values => {
	switch (field) {
		case "id":
			return { ...s, id: from.id }
		case "code":
			return { ...s, code: from.code }
		case "grp":
			return { ...s, grp: from.grp }
		case "lead":
			return { ...s, lead: from.lead }
		case "team":
			return { ...s, team: from.team }
	}
}

/** A whole number of `lo..hi` other than `taken`, which lies in that range: drawn among the rest, never retried. */
const apartFrom = (taken: number, lo: number, hi: number): Gen<number> =>
	map(int(lo, hi - 1), (n) => (n >= taken ? n + 1 : n))

/** A seat that meets `other` at no unique object: another id, code and team, and, where both lead, another group. */
const besideGen =
	(other: Values): Gen<Values> =>
	(source) => {
		const lead = source.draw(boolean)
		return {
			id: source.draw(apartFrom(other.id, 1, 3)),
			code: source.draw(apartFrom(other.code, 1, 3)),
			grp: source.draw(lead && other.lead ? apartFrom(other.grp, 1, 2) : int(1, 2)),
			lead,
			team: source.draw(apartFrom(other.team, 1, 3))
		}
	}

/**
 * The stored seats, lawful together by construction: carl's seat or none, then ann's own or none, drawn apart from
 * carl's at every unique object where he holds one.
 */
const storedGen: Gen<Pick<OccupantCase, "hidden" | "inside">> = (source) => {
	const hidden = source.draw(option(valuesGen))
	const inside = source.draw(
		hidden.pipe(
			Option.match({
				onNone: () => valuesGen,
				onSome: besideGen
			}),
			option
		)
	)
	return { hidden, inside }
}

/**
 * Ann's seat, drawn fresh, or a stored seat itself (her exact repeat, or carl's seat at every object), or a stored seat
 * with one field drawn again, so it meets the objects that field leaves alone.
 */
const caseGen: Gen<OccupantCase> = (source) => {
	const { hidden, inside } = source.draw(storedGen)
	const near = Arr.map(Arr.getSomes([hidden, inside]), (s) =>
		oneOf([
			constant(s),
			(drawing) =>
				withField(
					s,
					drawing.draw(element(["id", "code", "grp", "lead", "team"] as const)),
					drawing.draw(valuesGen)
				)
		])
	)
	return { hidden, inside, submitted: source.draw(oneOf([valuesGen, ...near])) }
}

/**
 * Ann's own seat a lead, stored alone, and her insert of another seat leading its group, at another id, code and team:
 * a seat her own occupant meets at the at most one lead and at no other object.
 */
const insideLeadGen: Gen<OccupantCase> = (source) => {
	const inside = source.draw(valuesOf(constant(true)))
	return {
		hidden: Option.none(),
		inside: Option.some(inside),
		submitted: {
			id: source.draw(apartFrom(inside.id, 1, 3)),
			code: source.draw(apartFrom(inside.code, 1, 3)),
			grp: inside.grp,
			lead: true,
			team: source.draw(apartFrom(inside.team, 1, 3))
		}
	}
}

export type OccupantFeature =
	| `${"hidden" | "inside"} occupant at the ${ObjectName}`
	| "an exact repeat"
	| "accepted"

/**
 * The case a witness checks, drawn under its steering: while an occupant inside the entry at the at most one lead is
 * pending, in half its cases one built to meet it (insideLeadGen), which a drawn case meets too rarely for the floor and
 * the steered phase; otherwise a drawn one, as a rotating case always is. The generator draws it, so it is the case the
 * search runs, prints and keeps.
 */
export const occupantCases: Steered<OccupantCase, OccupantFeature>["under"] = (steering) =>
	Option.exists(steering, (pending) => pending.names("inside occupant at the at most one lead"))
		? oneOf([caseGen, insideLeadGen])
		: caseGen

/** The objects where the stored seat of `world` conflicts with the submitted one: ann's own, unless it is the same
 * seat, an exact repeat; carl's, whatever its values, since a seat of his is never hers. */
export const metIn = (c: OccupantCase, world: "hidden" | "inside"): ReadonlyArray<UniqueObject> =>
	Option.match(c[world], {
		onNone: () => [],
		onSome: (stored) =>
			world === "inside" && same(stored, c.submitted)
				? []
				: Arr.filter(objects, (o) => o.conflict(stored, c.submitted))
	})

/**
 * The seats installed once per member through their generated migration, as migrated drafts and applies them
 * (support/installed.ts migratedOnceTemplate), where each case installed them: a case rebuilds the version under the
 * installed name (seatsAt).
 */
export const seatsTemplate = migratedOnceTemplate({
	declaredIn: import.meta,
	name: "entry occupants",
	stored: [],
	live: [],
	options: {
		label: "seats",
		first: (name) => {
			const seats = seatsAt(name)
			return { schema: seats.base, logins: [seats.desk] }
		},
		later: [],
		apply: { kind: "noPlaceholders" },
		declared: () => noDeclarations
	}
})

/**
 * A query entry's insert meets a stored fact at a range primary key, inside the entry or outside it, as the key's law,
 * witnessed by the key it submitted (README, "Errors and outcomes"; docs/errors-and-concurrency.md).
 *
 * Stay(room, during, holder), keyed by its room and a range of nights, an exclusion constraint no two stays of one room
 * overlap at, mutable in the unit of its room. The role `guest` writes MyStay, the stays of the session's subject. A
 * case stores one stay of room 1 over [0, 4), carl's (outside ann's world) or ann's own (inside it), and ann inserts
 * one stay of room 1 through MyStay: that stay again, one overlapping its end, one within it, or one beside it. A stay
 * overlapping the stored one is refused by the key's law whichever world holds the stored one, witnessed by the room
 * and the range ann submitted, never the stored stay's: outside the entry its precheck refuses it (insert/unique.ts
 * RelationUniques.probes), inside it the INSERT's verdict at the key (write/insert/protocol.ts buildInsert), whose
 * stored row's range is another than hers. Ann's own stay again changes nothing, and a stay beside the stored one is
 * inserted.
 */
export const Stay = relation("Stay", { room: int4, during: range(int4), holder: Subject }, [
	"room",
	"during"
])

export const staysAt = (name: string) => {
	const base = schema(name, [Stay], [unit("Room", { room: int4 }), mutable(Stay)])
	const Session = context.claims("Session", { sub: Subject })
	const mine = query(base).rule((r) => {
		const { room, during, holder } = v(Stay, "stay")
		return r
			.match(Stay, { room, during, holder })
			.match(Session, { sub: holder })
			.find({ room, during })
	})
	const guest = role(
		base,
		"guest",
		{ MyStay: mine },
		{ writes: { MyStay: "insert" }, contexts: [Session], scope: {} }
	)
	return {
		base,
		guest,
		desk: login(base, "desk", [guest], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [
				workload(guest, {
					insertStay: ChangeSet.empty(guest).insert(guest.relations.MyStay, [])
				})
			]
		})
	}
}

/** A stay's nights, [start, end). */
interface Nights {
	readonly start: number
	readonly end: number
}

/** The nights of the stored stay, of room 1. */
export const storedNights: Nights = { start: 0, end: 4 }

/** Whose stay of room 1 over [0, 4) is stored, and the nights of room 1 ann inserts. */
interface StayCase {
	readonly stored: "outside" | "inside"
	readonly submitted: Nights
}

export const stayCases: Gen<StayCase> = (source) => ({
	stored: source.draw(element(["outside", "inside"] as const)),
	submitted: source.draw(
		element([storedNights, { start: 2, end: 6 }, { start: 1, end: 3 }, { start: 4, end: 6 }])
	)
})

/** What ann's insert answers, by the model: refused by the key's law at another range or at the stored one, no change,
 * or accepted. */
type StayVerdict =
	| "refused at another range"
	| "refused at its own range"
	| "no change"
	| "accepted"

export type StayFeature = `${StayCase["stored"]}: ${StayVerdict}`

/** The model of a case: a stay overlapping the stored one is refused, unless it is ann's own stay again. */
export const stayVerdictOf = (c: StayCase): StayVerdict => {
	const same = c.submitted.start === storedNights.start && c.submitted.end === storedNights.end
	if (c.submitted.start >= storedNights.end || storedNights.start >= c.submitted.end) {
		return "accepted"
	}
	if (same) {
		return c.stored === "inside" ? "no change" : "refused at its own range"
	}
	return "refused at another range"
}

/** The stays installed once per member through their generated migration, as `seatsTemplate` installs the seats. */
export const staysTemplate = migratedOnceTemplate({
	declaredIn: import.meta,
	name: "entry occupants at a range key",
	stored: [],
	live: [],
	options: {
		label: "stays",
		first: (name) => {
			const stays = staysAt(name)
			return { schema: stays.base, logins: [stays.desk] }
		},
		later: [],
		apply: { kind: "noPlaceholders" },
		declared: () => noDeclarations
	}
})
