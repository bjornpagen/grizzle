/** What the property of member-range-pairs.test.ts reads: its schema, its box, a case's model, and its run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Order } from "effect"
import {
	attemptLabel,
	installWrites,
	observedChange,
	openFull
} from "#bench/write/support/writes.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { drawn, int4, natural, range } from "#compiler/public/fields.ts"
import { counted, fin, mutable, on, relation, schema, unit } from "#compiler/public/schema.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { refusedLaws } from "#test/support/refused.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A room, the owner of its stays, `n` the count of them grizzle draws. */
const Room = relation("Room", { room: int4, n: drawn(natural) }, ["room"])

/**
 * A stay of a room over a stretch of nights, keyed by the room and the stretch, `ref` beside them: the range key no two
 * stays of one room overlap at, an exclusion constraint; each stay a member of its room's counted family.
 */
const Stay = relation("Stay", { room: int4, during: range(int4), ref: int4 }, ["room", "during"])

/** Stay a counted family of its Room, both mutable in the unit of their room. */
const build = (name: string) =>
	schema(
		name,
		[Room, Stay],
		[
			counted(on(Stay, "room"), fin(Room, "n")),
			unit("Hall", { room: int4 }),
			mutable(Room),
			mutable(Stay)
		]
	)

type Schema = ReturnType<typeof build>

/** A stay by its ends, [start, end). */
interface Asked {
	readonly room: number
	readonly start: number
	readonly end: number
	readonly ref: number
}

/** The stay every case stores before its write, beside rooms 1 and 2: room 1 over [0, 4). */
const stored: Asked = { room: 1, start: 0, end: 4, ref: 0 }

/**
 * The stays a write asks for, by name, each one or two: the stored stay again; one overlapping it; two of room 1 that
 * meet at night 6 and overlap nowhere; two of room 1 overlapping at night 6, a pair of the key within the write; and the
 * same two ranges in two rooms, no pair.
 */
const asks = {
	"the stored stay again": [{ room: 1, start: 0, end: 4, ref: 0 }],
	"one overlapping the stored stay": [{ room: 1, start: 2, end: 6, ref: 1 }],
	"two adjacent in one room": [
		{ room: 1, start: 4, end: 6, ref: 1 },
		{ room: 1, start: 6, end: 8, ref: 2 }
	],
	"two overlapping in one room": [
		{ room: 1, start: 4, end: 7, ref: 1 },
		{ room: 1, start: 6, end: 9, ref: 2 }
	],
	"two overlapping in two rooms": [
		{ room: 1, start: 4, end: 7, ref: 1 },
		{ room: 2, start: 6, end: 9, ref: 2 }
	]
} as const satisfies Readonly<Record<string, Arr.NonEmptyReadonlyArray<Asked>>>

type Ask = keyof typeof asks

/**
 * How the write states the stays it asks for, from arrays, as a family member's facts are written (a member's write by a
 * query is refused at compile, write/frontend/compile.ts): an insert of them, each a member its room's family appends;
 * an insert of each by a member of its own; a put of them, which displaces every stored stay one of them overlaps; or a
 * replace, a deletion of the stored stay and an insert of them in one stratum.
 */
export type Form = "insert" | "inserts" | "put" | "replace"

/** A case: the form of the write, and the stays it asks for. */
export interface MemberPairsCase {
	readonly form: Form
	readonly ask: Ask
}

/**
 * The box: every form with every ask, but a put of one stay overlapping the stored one and not it, which a family
 * member's put holds at its key alone, as its removals read a put's stored row (write/family/removals.ts readEdit), where
 * a plain relation's put displaces every occupant it overlaps (write/delete/exact.ts collidingAtKey); FOUND.md.
 */
export const memberPairsGen: Gen<MemberPairsCase> = (s) => {
	const form = s.draw(element(["insert", "inserts", "put", "replace"] as const))
	return {
		form,
		ask: s.draw(
			element([
				"the stored stay again",
				...(form === "put" ? [] : (["one overlapping the stored stay"] as const)),
				"two adjacent in one room",
				"two overlapping in one room",
				"two overlapping in two rooms"
			])
		)
	}
}

/** What a write's outcome is, by the model: refused by the key's law, accepted, or no change. */
export type Verdict =
	| "refused for a pair within it"
	| "refused at the stored stay"
	| "accepted"
	| "no change"

export type MemberPairsFeature = `${Form}: ${Verdict}`

/** Whether two stays meet at the key: one room, their ranges overlapping. */
const overlaps = (a: Asked, b: Asked): boolean =>
	a.room === b.room && a.start < b.end && b.start < a.end

const same = (a: Asked, b: Asked): boolean =>
	a.room === b.room && a.start === b.start && a.end === b.end && a.ref === b.ref

const byKey: Order.Order<Asked> = Order.combine(
	Order.mapInput(Order.Number, (a: Asked) => a.room),
	Order.mapInput(Order.Number, (a: Asked) => a.start)
)

/** The stays, each once, in key order. */
const settled = (stays: ReadonlyArray<Asked>): ReadonlyArray<Asked> =>
	Arr.sort(Arr.dedupeWith(stays, same), byKey)

/**
 * A case's outcome by the model, and Stay after it: a write asking for two stays that overlap at the key is refused,
 * whatever its form, Stay unchanged; an insert asking for a stay that overlaps the stored one and is not it is refused
 * too, and otherwise adds what it asks for to the stored stay; a put keeps the stored stay only where nothing it asks
 * for overlaps it; a replace leaves exactly what it asks for. A write that leaves Stay as it stored is no change.
 */
export const modelOf = (
	c: MemberPairsCase
): { readonly verdict: Verdict; readonly after: ReadonlyArray<Asked> } => {
	const asked: ReadonlyArray<Asked> = asks[c.ask]
	const paired = Arr.some(asked, (a, i) =>
		Arr.some(asked, (b, j) => i < j && overlaps(a, b) && !same(a, b))
	)
	if (paired) {
		return { verdict: "refused for a pair within it", after: [stored] }
	}
	if (
		(c.form === "insert" || c.form === "inserts") &&
		Arr.some(asked, (a) => overlaps(a, stored) && !same(a, stored))
	) {
		return { verdict: "refused at the stored stay", after: [stored] }
	}
	const kept =
		c.form === "insert" ||
		c.form === "inserts" ||
		(c.form === "put" && !Arr.some(asked, (a) => overlaps(a, stored)))
			? [stored]
			: []
	const after = settled([...kept, ...asked])
	const unchanged = after.length === 1 && Arr.every(after, (a) => same(a, stored))
	return { verdict: unchanged ? "no change" : "accepted", after }
}

/** A stay as Stay's facts state it. */
const factOf = (a: Asked) => ({ room: a.room, during: { start: a.start, end: a.end }, ref: a.ref })

/** The ChangeSet of a case's form over S, asking for `asked`. */
const changeOf = (S: Schema, form: Form, asked: Arr.NonEmptyReadonlyArray<Asked>) => {
	const facts = Arr.map(asked, factOf)
	switch (form) {
		case "insert":
			return ChangeSet.empty(S).insert(Stay, facts)
		case "inserts":
			return Arr.reduce(
				Arr.tailNonEmpty(asked),
				ChangeSet.empty(S).insert(Stay, [factOf(Arr.headNonEmpty(asked))]),
				(change, a) => change.insert(Stay, [factOf(a)])
			)
		case "put":
			return ChangeSet.empty(S).put(Stay, facts)
		case "replace":
			return ChangeSet.empty(S)
				.delete(Stay, [factOf(stored)])
				.insert(Stay, facts)
	}
}

/** The load over S of rooms 1 and 2 and the stored stay. */
const loadOf = (S: Schema) =>
	ChangeSet.empty(S)
		.insert(Room, [{ room: 1 }, { room: 2 }])
		.insert(Stay, [factOf(stored)])

/** The stays Stay, installed as `table`, holds, in key order, each as its row reads. */
const stays = (table: string) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		return yield* substrate.admin.queryValues(
			`SELECT room::text, lower(during)::text, upper(during)::text, ref::text FROM ${table} ORDER BY room, lower(during)`,
			[]
		)
	})

/** Each room's count, Room installed as `table`, in key order. */
const counts = (table: string) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		return yield* substrate.admin.queryValues(
			`SELECT room::text, n::text FROM ${table} ORDER BY room`,
			[]
		)
	})

const rowOf = (a: Asked): ReadonlyArray<string> => [
	String(a.room),
	String(a.start),
	String(a.end),
	String(a.ref)
]

/** Rooms 1 and 2, each counting the stays of it among `after`. */
const countsOf = (after: ReadonlyArray<Asked>): ReadonlyArray<ReadonlyArray<string>> =>
	Arr.map([1, 2], (room) => [
		String(room),
		String(Arr.filter(after, (a) => a.room === room).length)
	])

/**
 * One case on a fresh installation, its load and its write the served workload it plans its indexes for: rooms 1 and
 * 2 and the stored stay inserted; then the case's write applied once, its
 * outcome the model's, a refusal naming the key's law alone, Stay holding exactly the stays the model leaves, and each
 * room counting its own.
 */
export const runMemberPairs = (c: MemberPairsCase, noteReached: (f: MemberPairsFeature) => void) =>
	Effect.scoped(
		Effect.gen(function* () {
			const base = build("MemberRangePairs")
			const fx = yield* installWrites(base, "memberrangepairs", {
				programs: { load: loadOf(base), write: changeOf(base, c.form, asks[c.ask]) },
				writes: { write: ["Room", "Stay"] },
				logins: () => []
			})
			const S: Schema = build(fx.installed.declared)
			const db = yield* openFull(fx, S)
			const load = yield* observedChange(db, loadOf(S), attemptLabel, { kind: "none" })
			const loaded = yield* load.apply({})
			assert.equal(loaded.value.kind, "accepted", "the rooms and the stored stay are accepted")
			const model = modelOf(c)
			const write = yield* observedChange(db, changeOf(S, c.form, asks[c.ask]), attemptLabel, {
				kind: "none"
			})
			const outcome = yield* write.apply({})
			const what = `${c.form} of ${c.ask}`
			if (
				model.verdict === "refused for a pair within it" ||
				model.verdict === "refused at the stored stay"
			) {
				if (outcome.value.kind !== "invariant-rejected") {
					return assert.fail(`the ${what} is refused by the key's law, not ${outcome.value.kind}`)
				}
				const names = namesOf(fx.installed)
				assert.deepEqual(
					refusedLaws(outcome.value.refused),
					[names.described(names.primaryKeyLaw(Stay))],
					`the ${what} is refused by the key's law alone`
				)
			} else {
				assert.equal(
					outcome.value.kind,
					model.verdict === "accepted" ? "accepted" : "no-change",
					`the ${what}'s outcome`
				)
			}
			const stayed = yield* stays(fx.table("Stay"))
			assert.deepEqual(stayed, Arr.map(model.after, rowOf), `Stay after the ${what}`)
			const roomCounts = yield* counts(fx.table("Room"))
			assert.deepEqual(roomCounts, countsOf(model.after), `Room's counts after the ${what}`)
			noteReached(`${c.form}: ${model.verdict}`)
		})
	)
