/** What the property of range-key-pairs.test.ts reads: its schema, its box, a case's model, and its run. */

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
import { int4, range } from "#compiler/public/fields.ts"
import { query } from "#compiler/public/query.ts"
import { mutable, relation, schema, unit } from "#compiler/public/schema.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { refusedLaws } from "#test/support/refused.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A stay of a room over a stretch of nights, keyed by the room and the stretch, `ref` beside them: the range key no two
 * stays of one room overlap at, an exclusion constraint.
 */
const Stay = relation("Stay", { room: int4, during: range(int4), ref: int4 }, ["room", "during"])

/** Stay, mutable, in the unit of its room. */
const build = (name: string) => schema(name, [Stay], [unit("Room", { room: int4 }), mutable(Stay)])

type Schema = ReturnType<typeof build>

/** A stay by its ends, [start, end). */
interface Asked {
	readonly room: number
	readonly start: number
	readonly end: number
	readonly ref: number
}

/** The stay every case stores before its write: room 1 over [0, 4). */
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
 * How the write states the stays it asks for, a described query of two rules, each one stay its parameters state: an
 * insert of them; a put of them, which displaces every stored stay one of them overlaps; or a replace, a deletion of the
 * stored stay and an insert of them in one stratum.
 */
export type Form = "insert" | "put" | "replace"

/** A case: the form of the write, and the stays it asks for. */
export interface PairsCase {
	readonly form: Form
	readonly ask: Ask
}

export const pairsGen: Gen<PairsCase> = (s) => ({
	form: s.draw(element(["insert", "put", "replace"] as const)),
	ask: s.draw(
		element([
			"the stored stay again",
			"one overlapping the stored stay",
			"two adjacent in one room",
			"two overlapping in one room",
			"two overlapping in two rooms"
		] as const)
	)
})

/** What a write's outcome is, by the model: refused by the key's law, accepted, or no change. */
export type Verdict =
	| "refused for a pair within it"
	| "refused at the stored stay"
	| "accepted"
	| "no change"

export type PairsFeature = `${Form}: ${Verdict}`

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
	c: PairsCase
): { readonly verdict: Verdict; readonly after: ReadonlyArray<Asked> } => {
	const asked: ReadonlyArray<Asked> = asks[c.ask]
	const paired = Arr.some(asked, (a, i) =>
		Arr.some(asked, (b, j) => i < j && overlaps(a, b) && !same(a, b))
	)
	if (paired) {
		return { verdict: "refused for a pair within it", after: [stored] }
	}
	if (c.form === "insert" && Arr.some(asked, (a) => overlaps(a, stored) && !same(a, stored))) {
		return { verdict: "refused at the stored stay", after: [stored] }
	}
	const kept =
		c.form === "insert" || (c.form === "put" && !Arr.some(asked, (a) => overlaps(a, stored)))
			? [stored]
			: []
	const after = settled([...kept, ...asked])
	const unchanged = after.length === 1 && Arr.every(after, (a) => same(a, stored))
	return { verdict: unchanged ? "no change" : "accepted", after }
}

/** The described query of the stays a write asks for: two rules, the i-th the stay of parameters room_i through ref_i. */
const askedOf = (S: Schema) =>
	query(S)
		.rule((r) =>
			r.find({
				room: r.param("room1", int4),
				during: r.range(r.param("start1", int4), r.param("end1", int4)),
				ref: r.param("ref1", int4)
			})
		)
		.rule((r) =>
			r.find({
				room: r.param("room2", int4),
				during: r.range(r.param("start2", int4), r.param("end2", int4)),
				ref: r.param("ref2", int4)
			})
		)

/** The parameters of a case's asked stays; one stay is both rules'. */
const paramsOf = (asked: Arr.NonEmptyReadonlyArray<Asked>) => {
	const [first] = asked
	const second = asked[1] ?? first
	return {
		room1: first.room,
		start1: first.start,
		end1: first.end,
		ref1: first.ref,
		room2: second.room,
		start2: second.start,
		end2: second.end,
		ref2: second.ref
	}
}

/** A stay as Stay's facts state it. */
const factOf = (a: Asked) => ({ room: a.room, during: { start: a.start, end: a.end }, ref: a.ref })

/** The ChangeSet of a case's form over S. */
const changeOf = (S: Schema, form: Form) => {
	const asked = askedOf(S)
	switch (form) {
		case "insert":
			return ChangeSet.empty(S).insert(Stay, asked)
		case "put":
			return ChangeSet.empty(S).put(Stay, asked)
		case "replace":
			return ChangeSet.empty(S)
				.delete(Stay, [factOf(stored)])
				.insert(Stay, asked)
	}
}

/** The stays Stay, installed as `table`, holds, in key order, each as its row reads. */
const stays = (table: string) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		return yield* substrate.admin.queryValues(
			`SELECT room::text, lower(during)::text, upper(during)::text, ref::text FROM ${table} ORDER BY room, lower(during)`,
			[]
		)
	})

const rowOf = (a: Asked): ReadonlyArray<string> => [
	String(a.room),
	String(a.start),
	String(a.end),
	String(a.ref)
]

/**
 * One case on a fresh installation: the stored stay inserted; then the case's write applied once, its outcome the
 * model's, a refusal naming the key's law alone, and Stay holding exactly the stays the model leaves.
 */
export const runPairs = (c: PairsCase, noteReached: (f: PairsFeature) => void) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fx = yield* installWrites(build("RangeKeyPairs"), "rangekeypairs", {
				programs: {},
				writes: { write: ["Stay"] },
				logins: () => []
			})
			const S: Schema = build(fx.installed.declared)
			const db = yield* openFull(fx, S)
			const load = yield* observedChange(
				db,
				ChangeSet.empty(S).insert(Stay, [factOf(stored)]),
				attemptLabel,
				{ kind: "none" }
			)
			const loaded = yield* load.apply({})
			assert.equal(loaded.value.kind, "accepted", "the stored stay is accepted")
			const model = modelOf(c)
			const write = yield* observedChange(db, changeOf(S, c.form), attemptLabel, { kind: "none" })
			const outcome = yield* write.apply(paramsOf(asks[c.ask]))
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
			noteReached(`${c.form}: ${model.verdict}`)
		})
	)
