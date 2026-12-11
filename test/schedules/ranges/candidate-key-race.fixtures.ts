/** What the properties of candidate-key-race.test.ts read: its spaces, models and helpers. */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { boolean, element, type Gen, int, constant } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec, type Scope } from "effect"
import { openServed } from "#adapter/db/served.ts"
import type { OpenError, LayerError } from "#adapter/errors/execution.ts"
import type { CompileError, TransientTag } from "#compiler/core/errors.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import type { WriteOutcome } from "#compiler/live/index.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { range, int4 } from "#compiler/public/fields.ts"
import { key, login, mutable, on, relation, role, schema, unit } from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { writeAnswerOf, type WriteAnswer } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import type { SqlError } from "#test/support/pg.ts"
import { openActors, textOfValue } from "#test/support/schedules/actors.ts"
import { every, everyRelation } from "#test/support/schedules/interleave.ts"
import { openRig } from "#test/support/schedules/rig.ts"
import {
	type Explained,
	type RaceTxn,
	runSerialRace,
	type SerialRaceFailed
} from "#test/support/schedules/serial.ts"
import { beginReadCommittedAction } from "#test/support/schedules/types.ts"
import { threeKeys, twoKeys } from "#test/support/schedules/write/support.ts"
import type { PsqlProcessError, TransactionRolledBack } from "#test/support/substrate/errors.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

const Booking = relation("Booking", { id: int4, room: int4, during: range(int4), ref: int4 }, [
	"id"
])

const bookingRange = key(on(Booking, "room", "during"))

const bookingRef = key(on(Booking, "ref"))

/** A seat of a row, keyed (row, col), with the candidate key col: a key over a field of the primary key, which no put's
 * payload sets, so a put of Seat's facts updates in place, ON CONFLICT DO UPDATE (write/put/choose.ts). */
const Seat = relation("Seat", { row: int4, col: int4, label: int4 }, ["row", "col"])

const seatCol = key(on(Seat, "col"))
const relations = Object.freeze({ Booking, Seat })
/** Booking is open, a put displacing its rows, mutable in the unit of its id; its candidate keys keep the put a pair.
 * Seat is mutable in the unit of its row, its put an upsert. */
const statements = Object.freeze([
	bookingRange,
	bookingRef,
	unit("Booking", { id: int4 }, "keyed"),
	mutable(Booking),
	seatCol,
	unit("Seats", { row: int4 }, "keyed"),
	mutable(Seat)
])

/**
 * The schema under its installed name with its worlds: the full role `app` the grizzle writer opens, in the login
 * `server`, whose workload holds the empty ChangeSet a writer's first call applies, and the insert and the put of a
 * booking, each of the facts its call gives; and the full role `direct` the direct actors take on, which the rig
 * installs in a login of its own (schedules/rig.ts DirectWorlds).
 */
const renamed = (name: string) => {
	const base = schema(name, Rec.values(relations), statements)
	const app = role(base, "app", relations, {
		writes: { Booking: "write", Seat: "write" },
		contexts: [],
		scope: {}
	})
	const direct = role(base, "direct", relations, {
		writes: { Booking: "write", Seat: "write" },
		contexts: [],
		scope: {}
	})
	return {
		schema: base,
		app,
		direct,
		server: login(base, "server", [app], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [
				workload(app, {
					noop: ChangeSet.empty(base),
					insertBooking: ChangeSet.empty(base).insert(Booking, []),
					putBooking: ChangeSet.empty(base).put(Booking, []),
					insertSeat: ChangeSet.empty(base).insert(Seat, []),
					putSeat: ChangeSet.empty(base).put(Seat, [])
				})
			]
		})
	}
}

interface Booked {
	readonly id: number
	readonly room: number
	readonly during: { readonly start: number; readonly end: number }
	readonly ref: number
}

/**
 * Which candidate key's index PostgreSQL inserts into first, as the owner rebuilds them (see `runRaces`): the range
 * key's, then ref's, then the primary key's; or ref's, then the range key's, then the primary key's.
 */
type KeyOrder = "range first" | "ref first"

/** A booking race: the order of Booking's indexes, the requested fact and how the apply writes it, the initial facts,
 * the direct writer's fact and the blocker. */
interface BookingRace {
	readonly order: KeyOrder
	readonly requested: Booked
	readonly how: "insert" | "put"
	readonly initial: ReadonlyArray<Booked>
	readonly direct: Booked
	readonly blocker:
		| { readonly kind: "none" }
		| { readonly kind: "inserts"; readonly fact: Booked; readonly end: "commit" | "rollback" }
}

/** What a race reached: the apply waited, met a refusal and each reason, an unseen occupant with ref's index first,
 * its answer, and how each direct writer ended. */
export type BookingFeature =
	| "the apply waited"
	| "the apply refused"
	| `refused: ${TransientTag}`
	| "refused: UnseenOccupant with ref's index first"
	| `the apply answered ${WriteAnswer<WriteOutcome<unknown, string>>["_tag"]}`
	| `${"direct" | "blocker"} ${"committed" | "rolled back" | "aborted" | "failed"}`

/** A range: where it starts, and its width. */
const rangeGen: Gen<Booked["during"]> = (source) => {
	const start = source.draw(int(-999, 999))
	return { start, end: start + source.draw(int(1, 99)) }
}

/** A range starting inside `during`. */
const overlappingGen =
	(during: Booked["during"]): Gen<Booked["during"]> =>
	(source) => {
		const start = during.start + (source.draw(int(0, 2 ** 31 - 1)) % (during.end - during.start))
		return { start, end: start + source.draw(int(1, 99)) }
	}

/** How a fact stands to the requested one, the dictionary of what the keys branch on. */
const standings = [
	"the same fact",
	"overlapping in its room",
	"at its ref",
	"at its id",
	"apart"
] as const

/** The values a race's facts are drawn among: the requested fact, other ids, another room and another ref. */
interface Values {
	readonly requested: Booked
	readonly ids: readonly [number, number]
	readonly room: number
	readonly ref: number
}

const valuesGen: Gen<Values> = (source) => {
	const [id, first, second] = source.draw(threeKeys)
	const [room, otherRoom] = source.draw(twoKeys)
	const [ref, otherRef] = source.draw(twoKeys)
	return {
		requested: { id, room, during: source.draw(rangeGen), ref },
		ids: [first, second],
		room: otherRoom,
		ref: otherRef
	}
}

/** A fact standing to the requested one as drawn. */
const relatedGen =
	(x: Values): Gen<Booked> =>
	(source) => {
		const other = source.draw(element(x.ids))
		switch (source.draw(element(standings))) {
			case "the same fact":
				return x.requested
			case "overlapping in its room":
				return {
					id: other,
					room: x.requested.room,
					during: source.draw(overlappingGen(x.requested.during)),
					ref: x.ref
				}
			case "at its ref":
				return { id: other, room: x.room, during: source.draw(rangeGen), ref: x.requested.ref }
			case "at its id":
				return { id: x.requested.id, room: x.room, during: source.draw(rangeGen), ref: x.ref }
			case "apart":
				return { id: other, room: x.room, during: source.draw(rangeGen), ref: x.ref }
		}
	}

export const bookingRaceGen: Gen<BookingRace> = (source) => {
	const x = source.draw(valuesGen)
	return {
		order: source.draw(element<KeyOrder>(["range first", "ref first"])),
		requested: x.requested,
		how: source.draw(element(["insert", "put"])),
		initial: source.draw(boolean) ? [source.draw(relatedGen(x))] : [],
		direct: source.draw(relatedGen(x)),
		blocker: source.draw(boolean)
			? {
					kind: "inserts",
					fact: source.draw(relatedGen(x)),
					end: source.draw(element(["commit", "rollback"]))
				}
			: { kind: "none" }
	}
}

const rangeText = (b: { readonly during: Booked["during"] }) =>
	`[${b.during.start},${b.during.end})`

const values = (b: Booked) => `(${b.id}, ${b.room}, '${rangeText(b)}', ${b.ref})`

/** The features one explained run of `race` reached (see BookingFeature). */
const featuresOf = (
	race: BookingRace,
	e: Explained<WriteAnswer<WriteOutcome<unknown, string>>>
): ReadonlyArray<BookingFeature> => {
	const waited = Arr.some(e.run.moves, (m) => m.session === "app" && m.observed._tag === "Waited")
	return [
		...(waited ? ["the apply waited" as const] : []),
		...Arr.flatMap([...e.ends], ([session, end]): ReadonlyArray<BookingFeature> => {
			switch (end.kind) {
				case "answered":
					return [
						`the apply answered ${end.retried.answered._tag}`,
						...(end.retried.refused.length > 0 ? ["the apply refused" as const] : []),
						...Arr.map(end.retried.refused, (reason): BookingFeature => `refused: ${reason}`),
						...(race.order === "ref first" && end.retried.refused.includes("UnseenOccupant")
							? ["refused: UnseenOccupant with ref's index first" as const]
							: [])
					]
				case "committed":
				case "rolled back":
				case "aborted":
				case "failed":
					return session === "direct" || session === "blocker" ? [`${session} ${end.kind}`] : []
			}
		})
	]
}

/** Whether the direct writer writes the requested fact itself, and every other writer leaves nothing: no blocker, or
 * one that rolls back. */
const identical = (race: BookingRace): boolean =>
	sameBooked(race.direct, race.requested) &&
	(race.blocker.kind === "none" || race.blocker.end === "rollback")

const sameBooked = (a: Booked, b: Booked): boolean =>
	a.id === b.id &&
	a.room === b.room &&
	a.during.start === b.during.start &&
	a.during.end === b.during.end &&
	a.ref === b.ref

/**
 * The apply racing the direct writer's identical fact answers as the two run one after the other on its first try or
 * after one unseen occupant at most: the occupant a retry meets is the requested fact, committed, which every key the
 * retry probes reads, so the retry is a repeat, unchanged. Two unseen occupants, or one followed by any answer but
 * unchanged, would be an insert that does not read the committed fact it met.
 */
const assertSerialRetry = (
	race: BookingRace,
	e: Explained<WriteAnswer<WriteOutcome<unknown, string>>>
): void => {
	if (!identical(race)) {
		return
	}
	for (const [session, end] of e.ends) {
		if (session !== "app" || end.kind !== "answered") {
			continue
		}
		const unseen = Arr.filter(end.retried.refused, (reason) => reason === "UnseenOccupant")
		assert.ok(
			unseen.length <= 1,
			`the apply met ${unseen.length} unseen occupants of the identical fact: [${Arr.join(end.retried.refused, ", ")}]`
		)
		assert.ok(
			unseen.length === 0 || end.retried.answered._tag === "unchanged",
			`the apply retried after an unseen occupant of the identical fact answered ${end.retried.answered._tag}, not unchanged`
		)
	}
}

/** A race as the serial race runs it: its name, its transactions, the statements that store its initial state, the
 * rows of its relation, every column the run and its reference both decide read as text, and what one explained run of
 * it reached. */
interface Staged {
	readonly name: string
	readonly txns: Arr.NonEmptyReadonlyArray<RaceTxn<WriteAnswer<WriteOutcome<unknown, string>>>>
	readonly initial: ReadonlyArray<string>
	readonly table: string
	readonly columns: ReadonlyArray<string>
	readonly features: (
		e: Explained<WriteAnswer<WriteOutcome<unknown, string>>>
	) => ReadonlyArray<BookingFeature>
}

/**
 * Installs Booking with the owner's rebuilt key order (see the header), opens the apply's writer and the two direct
 * writers, and runs the booking race, every run judged by its serial reference, and the apply racing the identical fact
 * answering after one unseen occupant at most (`assertSerialRetry`). PostgreSQL inserts into a table's indexes in the
 * order it created them, so the owner drops and adds the keys of the race's order: ref's and then the primary key's,
 * leaving the range key's first; or the range key's and then the primary key's, leaving ref's first.
 */
export const runRaces = (
	race: BookingRace,
	c: Case<BookingFeature>
): Effect.Effect<
	void,
	| CompileError
	| SqlError
	| TransactionRolledBack
	| LayerError
	| OpenError
	| PsqlProcessError
	| SerialRaceFailed,
	Substrate | Scope.Scope
> =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const rig = yield* openRig(renamed)
		const names = namesOf(rig.installed)
		const booking = names.table(Booking)
		const rebuilt =
			race.order === "range first"
				? ([names.lawOf(bookingRef), "Unique", `UNIQUE (${names.column(Booking, "ref")})`] as const)
				: ([
						names.lawOf(bookingRange),
						"WithoutOverlaps",
						`UNIQUE (${names.column(Booking, "room")}, ${names.column(Booking, "during")} WITHOUT OVERLAPS)`
					] as const)
		for (const [law, kind, definition] of [
			rebuilt,
			[names.primaryKeyLaw(Booking), "PrimaryKey", `PRIMARY KEY (${names.column(Booking, "id")})`]
		] as const) {
			const constraint = quoteIdent(names.constraintOf(law, kind))
			yield* rig.owner([
				`ALTER TABLE ${booking} DROP CONSTRAINT ${constraint}, ADD CONSTRAINT ${constraint} ${definition}`
			])
		}
		const app = yield* rig.servedWriter(
			"app",
			(context) => openServed(rig.served.roles.app, {}).pipe(Effect.provideContext(context)),
			(db) => writeAnswerOf(db.workload.noop.once()).pipe(bounded)
		)
		const directWorld = rig.installed.world(rig.worlds.direct)
		const direct = yield* openActors(s, {
			direct: { kind: "raw", as: directWorld },
			blocker: { kind: "raw", as: directWorld }
		})
		/** A direct writer's transaction of one statement. */
		const directTxn = (
			session: "direct" | "blocker",
			sql: string,
			end: "commit" | "rollback"
		): RaceTxn<WriteAnswer<WriteOutcome<unknown, string>>> => ({
			kind: "direct",
			begin: beginReadCommittedAction,
			session,
			statements: [{ sql, footprint: everyRelation }],
			end
		})
		const bookingStaged = (race: BookingRace): Staged => {
			const listed = Arr.map(["id", "room", "during", "ref"] as const, (f) =>
				names.column(Booking, f)
			)
			const insert = (b: Booked) =>
				`INSERT INTO ${booking} (${Arr.join(listed, ", ")}) VALUES ${values(b)}`
			return {
				name: `an apply ${race.how} at Booking's keys, ${race.order}`,
				txns: [
					{
						kind: "grizzle",
						session: "app",
						label: `apply ${race.how}`,
						call: (race.how === "insert"
							? writeAnswerOf(
									app.db.workload.insertBooking.once({
										params: {},
										facts: { insert: { Booking: [race.requested] } }
									})
								)
							: writeAnswerOf(
									app.db.workload.putBooking.once({
										params: {},
										facts: { put: { Booking: [race.requested] } }
									})
								)
						).pipe(bounded),
						footprint: everyRelation
					},
					directTxn("direct", insert(race.direct), "commit"),
					...(race.blocker.kind === "none"
						? []
						: [directTxn("blocker", insert(race.blocker.fact), race.blocker.end)])
				],
				initial: Arr.map(race.initial, insert),
				table: booking,
				columns: listed,
				features: (e) => featuresOf(race, e)
			}
		}
		for (const staged of [bookingStaged(race)]) {
			yield* runSerialRace(
				rig.env,
				{ direct, grizzle: { app: app.actor } },
				{
					name: staged.name,
					txns: staged.txns,
					reset: rig.replace(staged.initial),
					state: Effect.map(
						rig.env.observer.queryValues(
							`SELECT ${Arr.join(
								Arr.map(staged.columns, (column) => `${column}::text`),
								", "
							)} FROM ${staged.table}`,
							[]
						),
						(rows) => Arr.map(rows, (row) => Arr.map(row, textOfValue))
					)
				},
				every,
				(e) => {
					assertSerialRetry(race, e)
					c.noteAll(staged.features(e))
				}
			)
		}
	})

/** The cases of the rotating stream; its floor runs a quarter of them. */
export const runs = 8

const requested: Booked = { id: 1, room: 1, during: { start: 0, end: 10 }, ref: 1 }
/**
 * The cases the search kept by value, which reached their situations on every run: each is the aim of the situations
 * it reaches (aimed), so a case whose turn aims at one draws it. None ever caught a bug (git log -S on the module).
 */
const raceCases: ReadonlyArray<{
	readonly why: string
	readonly value: BookingRace
	readonly reaches: ReadonlyArray<BookingFeature>
}> = [
	{
		why: "an identical insert committed while the apply waits at the range key: the blocker holds the requested ref in another room, the direct writer's range entry waits there, and the apply's waits on it, so its exclusion check meets the committed repeat, an unseen occupant, and the retry is the repeat",
		value: {
			order: "range first",
			requested,
			how: "insert",
			initial: [],
			direct: requested,
			blocker: {
				kind: "inserts",
				fact: { id: 2, room: 2, during: { start: 0, end: 10 }, ref: 1 },
				end: "rollback"
			}
		},
		reaches: [
			"the apply waited",
			"the apply refused",
			"refused: UnseenOccupant",
			"the apply answered unchanged"
		]
	},
	{
		why: "an identical put committed while the apply waits at the range key, the same window",
		value: {
			order: "range first",
			requested,
			how: "put",
			initial: [],
			direct: requested,
			blocker: {
				kind: "inserts",
				fact: { id: 2, room: 2, during: { start: 0, end: 10 }, ref: 1 },
				end: "rollback"
			}
		},
		reaches: [
			"the apply waited",
			"the apply refused",
			"refused: UnseenOccupant",
			"the apply answered unchanged"
		]
	},
	{
		why: "an identical insert committed while the apply waits at ref, a plain UNIQUE: ref's index comes first, the blocker holds a fact overlapping the requested one in its room, the direct writer's range entry waits on it after its ref entry, and the apply, past the primary key's pre-check, waits on that ref entry, so its unique check meets the committed repeat, a 23505 of an unseen occupant, and the retry is the repeat",
		value: {
			order: "ref first",
			requested,
			how: "insert",
			initial: [],
			direct: requested,
			blocker: {
				kind: "inserts",
				fact: { id: 2, room: 1, during: { start: 5, end: 15 }, ref: 2 },
				end: "rollback"
			}
		},
		reaches: [
			"the apply waited",
			"the apply refused",
			"refused: UnseenOccupant with ref's index first",
			"the apply answered unchanged"
		]
	},
	{
		why: "an overlapping fact committed while the apply waits at the range key: the retry's probe finds it, the range key's law",
		value: {
			order: "range first",
			requested,
			how: "insert",
			initial: [],
			direct: { id: 3, room: 1, during: { start: 5, end: 15 }, ref: 2 },
			blocker: { kind: "none" }
		},
		reaches: [
			"the apply waited",
			"the apply refused",
			"refused: UnseenOccupant",
			"the apply answered refused"
		]
	}
]

/** The property's aims (race): each kept case's value at every situation it reaches. */
export const raceAims: ReadonlyArray<readonly [Reached<BookingFeature>, Gen<BookingRace>]> =
	Arr.flatMap(raceCases, (c) =>
		Arr.map(c.reaches, (situation) => [situation, constant(c.value)] as const)
	)

interface Seated {
	readonly row: number
	readonly col: number
	readonly label: number
}

/** A race at Seat: how the apply writes the requested seat, an insertion or a put in place, an initial seat, and the
 * direct writer's seat. */
interface SeatRace {
	readonly how: "insert" | "put"
	readonly initial: ReadonlyArray<Seated>
	readonly direct: Seated
}

/** What a put race reached: the apply waited, its refusals, its answer. */
export type SeatFeature =
	| "the apply waited"
	| `refused: ${TransientTag}`
	| `the apply answered ${WriteAnswer<WriteOutcome<unknown, string>>["_tag"]}`

const seatRequested: Seated = { row: 1, col: 1, label: 1 }

/** A seat standing to the requested one: the same seat, at its key with another label, at its col in another row, or
 * apart. */
const seatStandings: Arr.NonEmptyReadonlyArray<Seated> = [
	seatRequested,
	{ row: 1, col: 1, label: 2 },
	{ row: 2, col: 1, label: 1 },
	{ row: 2, col: 2, label: 1 }
]

export const seatRaceGen: Gen<SeatRace> = (source) => ({
	how: source.draw(element(["insert", "put"] as const)),
	initial: source.draw(boolean) ? [source.draw(element(seatStandings))] : [],
	direct: source.draw(element(seatStandings))
})

/**
 * Runs a race at Seat, every run judged by its serial reference, a TransientFailure beside no other session among its
 * refusals (support/schedules/serial.ts), and an apply that waited on the direct writer's seat at its col in another row
 * answering after one UnseenOccupant, then refused: the insertion's ON CONFLICT DO SELECT and the put's ON CONFLICT DO
 * UPDATE each probe col under the statement's snapshot, which holds no row of the direct writer's, so the INSERT waits at
 * col's index and meets the committed seat there with a 23505, an unseen occupant (write/insert/statement.ts
 * InsertResult `unseen`, write/put/statement.ts PutResult `unseen`).
 */
export const runSeatRaces = (
	race: SeatRace,
	c: Case<SeatFeature>
): Effect.Effect<
	void,
	| CompileError
	| SqlError
	| TransactionRolledBack
	| LayerError
	| OpenError
	| PsqlProcessError
	| SerialRaceFailed,
	Substrate | Scope.Scope
> =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const rig = yield* openRig(renamed)
		const names = namesOf(rig.installed)
		const seat = names.table(Seat)
		const app = yield* rig.servedWriter(
			"app",
			(context) => openServed(rig.served.roles.app, {}).pipe(Effect.provideContext(context)),
			(db) => writeAnswerOf(db.workload.noop.once()).pipe(bounded)
		)
		const direct = yield* openActors(s, {
			direct: { kind: "raw", as: rig.installed.world(rig.worlds.direct) }
		})
		const listed = Arr.map(["row", "col", "label"] as const, (f) => names.column(Seat, f))
		const insert = (x: Seated) =>
			`INSERT INTO ${seat} (${Arr.join(listed, ", ")}) VALUES (${x.row}, ${x.col}, ${x.label})`
		const atCol = race.direct.col === seatRequested.col && race.direct.row !== seatRequested.row
		yield* runSerialRace(
			rig.env,
			{ direct, grizzle: { app: app.actor } },
			{
				name: `an apply's ${race.how} at Seat's keys`,
				txns: [
					{
						kind: "grizzle",
						session: "app",
						label: `apply ${race.how}`,
						call: (race.how === "insert"
							? writeAnswerOf(
									app.db.workload.insertSeat.once({
										params: {},
										facts: { insert: { Seat: [seatRequested] } }
									})
								)
							: writeAnswerOf(
									app.db.workload.putSeat.once({
										params: {},
										facts: { put: { Seat: [seatRequested] } }
									})
								)
						).pipe(bounded),
						footprint: everyRelation
					},
					{
						kind: "direct",
						begin: beginReadCommittedAction,
						session: "direct",
						statements: [{ sql: insert(race.direct), footprint: everyRelation }],
						end: "commit"
					}
				],
				reset: rig.replace(Arr.map(race.initial, insert)),
				state: Effect.map(
					rig.env.observer.queryValues(
						`SELECT ${Arr.join(
							Arr.map(listed, (column) => `${column}::text`),
							", "
						)} FROM ${seat}`,
						[]
					),
					(rows) => Arr.map(rows, (row) => Arr.map(row, textOfValue))
				)
			},
			every,
			(e) => {
				const waited = Arr.some(
					e.run.moves,
					(m) => m.session === "app" && m.observed._tag === "Waited"
				)
				for (const [session, end] of e.ends) {
					if (session !== "app" || end.kind !== "answered") {
						continue
					}
					if (waited && atCol) {
						assert.deepEqual(
							end.retried.refused,
							["UnseenOccupant"],
							"the apply that waited at col on the direct writer's seat meets it as one unseen occupant"
						)
					}
					c.noteAll([
						...(waited ? ["the apply waited" as const] : []),
						`the apply answered ${end.retried.answered._tag}`,
						...Arr.map(end.retried.refused, (reason): SeatFeature => `refused: ${reason}`)
					])
				}
			}
		)
	})
