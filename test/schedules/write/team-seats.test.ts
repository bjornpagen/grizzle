/**
 * A count of a group of rows outside every unit, at a foreign key into the referenced row's place, is held by that
 * place's lock at the group: a write of the group's rows, counted or not, borrows it exclusively there, so a count and
 * an insert at one team serialize, and the count never misses a seat another call inserts at once.
 *
 * docs/schema.md, "Units": Seat sits outside every unit, its crew a foreign key into Team's key; Team sits under the
 * unit Squad at its team, or in no unit, where its derived unit is its own row (BorrowLock `rows`, a FOR NO KEY UPDATE
 * of the row). `seat` counts the seats at :team and inserts one where it holds fewer than seatsPerTeam: a read of the
 * group Seat(crew) -> Team(team), which the installation's pre-pass finds, so every served write of Seat borrows Team's
 * place exclusively at the crew of the rows it makes (analysis/isolation/borrows.ts groupPlaces, parentPlace,
 * program/isolation/borrows.ts regroupedChanges): `seat`'s own, and `enrol`'s, which reads no group, ruling (a).
 *
 * The role `writer` inserts Seat and Gate. Two served writers W and A: the owner holds Gate in SHARE mode, so W's seat is
 * written and uncommitted, Team's place borrowed at its team, when its Gate insert waits; A runs `seat` then; the
 * owner's COMMIT lets W commit.
 *
 * Box: W's member, `seat` or `enrol`; A's `seat` at W's team or another; the seats W's team holds before, 0, 1 or 2;
 * Team under Squad or in no unit. Exhausted: 24 cases.
 *
 * Properties, per case:
 * - A waits for W exactly where it counts W's team.
 * - Both answer on their first call, never refused.
 * - A answers the serial order W, then A: it is seated where its team holds fewer than seatsPerTeam after W, and is
 *   unchanged otherwise; the table ends as that order leaves it. At one seat before, W's `seat` seated, a count that
 *   missed W's uncommitted seat would seat A too, a third seat at a team of two.
 *
 * Oracle: specification, the serial order W, then A, over the seeded seats (team-seats.fixtures.ts serialWThenA).
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Fiber, Formatter, Order, Result } from "effect"
import { openServed } from "#adapter/db/served.ts"
import { writeAnswerOf } from "#test/support/calls.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { openActors } from "#test/support/schedules/actors.ts"
import { untilAnswered } from "#test/support/schedules/grizzle.ts"
import { rigIn } from "#test/support/schedules/rig.ts"
import { waitedOrEnded } from "#test/support/substrate/barrier.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import {
	aSeat,
	Gate,
	looseRig,
	looseSeats,
	otherTeam,
	type RaceFeature,
	raceGen,
	Seat,
	seededSeats,
	serialWThenA,
	squadRig,
	squadSeats,
	Team,
	wSeat,
	wTeam
} from "#test/schedules/write/team-seats.fixtures.ts"

/** A count of a group at a foreign key and a write of the group's rows serialize at the referenced row's place. */
export const aCountOfAGroupAtAForeignKeyAndAWriteOfItsRowsSerializeAtTheReferencedRowsPlace =
	property.exhaust(finite(raceGen), {
		needs: { squad: Substrate.fresh(squadRig), loose: Substrate.fresh(looseRig) },
		situations: [
			"W counts and inserts",
			"W inserts reading no group",
			"A at W's team",
			"A at another team",
			"A seated after W",
			"A refused a seat after W",
			"Team under Squad",
			"Team in no unit"
		] satisfies ReadonlyArray<Reached<RaceFeature>>,
		check:
			({ squad, loose }, k: Case<RaceFeature>) =>
			(c) =>
				Effect.flatMap(c.squad ? squad : loose, (taken) =>
					Effect.provideService(
						Effect.gen(function* () {
							const s = yield* Substrate
							const rig = yield* rigIn(taken, c.squad ? squadSeats : looseSeats)
							const names = namesOf(rig.installed)
							const seats = names.table(Seat)
							const open = (context: Parameters<Parameters<typeof rig.servedWriter>[1]>[0]) =>
								openServed(rig.served.roles.writer, {}).pipe(Effect.provideContext(context))
							const writer = (who: string) =>
								rig.servedWriter(who, open, (db) =>
									writeAnswerOf(db.workload.enrol.once({ params: {}, facts: { insert: { Seat: [] } } }))
								)
							const w = yield* writer("w")
							const a = yield* writer("a")
							const { owner } = yield* openActors(s, {
								owner: { kind: "raw", as: rig.installed.ambientOwner.credentials }
							})
							yield* rig.replace([
								`INSERT INTO ${names.table(Team)} (${names.column(Team, "team")}) VALUES (${wTeam}), (${otherTeam})`,
								...Arr.map(
									seededSeats(c.before),
									(id) =>
										`INSERT INTO ${seats} (${names.column(Seat, "id")}, ${names.column(Seat, "crew")}) VALUES (${id}, ${wTeam})`
								)
							])
							yield* owner.perform({ _tag: "Begin" })
							yield* owner.perform({ _tag: "Sql", sql: `LOCK TABLE ${names.table(Gate)} IN SHARE MODE` })
							const held =
								c.w === "seat"
									? w.db.workload.heldSeat.once({
											params: { id: wSeat, team: wTeam },
											facts: { insert: { Gate: [{ n: 0 }] } }
										})
									: w.db.workload.heldEnrol.once({
											params: {},
											facts: { insert: { Seat: [{ id: wSeat, crew: wTeam }], Gate: [{ n: 0 }] } }
										})
							const fiberW = yield* Effect.forkChild(Effect.result(writeAnswerOf(held)), {
								startImmediately: true
							})
							const atGate = yield* waitedOrEnded(
								s.admin,
								fiberW,
								w.actor.backend,
								Effect.succeedSome(owner.pid)
							)
							if (atGate === "ended") {
								const endedW = yield* Fiber.join(fiberW)
								assert.fail(
									`W writes its seat and waits at Gate, where its call ended first: ${Formatter.format(endedW)}`
								)
							}
							const aTeam = c.sameTeam ? wTeam : otherTeam
							const fiberA = yield* Effect.forkChild(
								a.db.workload.seat
									.once({ params: { id: aSeat, team: aTeam }, facts: {} })
									.pipe(writeAnswerOf, untilAnswered, Effect.result),
								{ startImmediately: true }
							)
							const waited = yield* waitedOrEnded(s.admin, fiberA, a.actor.backend, w.actor.backend)
							yield* owner.perform({ _tag: "Commit" })
							const ranW = yield* Fiber.join(fiberW)
							const ranA = yield* Fiber.join(fiberA)
							const rows = yield* s.admin.queryValues(
								`SELECT ${names.column(Seat, "id")}::text, ${names.column(Seat, "crew")}::text FROM ${seats}`,
								[]
							)
							const final = Arr.sort(
								Arr.map(rows, (row) => Arr.join(Arr.map(row, String), ",")),
								Order.String
							)
							const serial = serialWThenA(c)
							assert.ok(Result.isSuccess(ranW), `W commits: ${Formatter.format(ranW)}`)
							assert.ok(
								ranW.success._tag === "accepted" || ranW.success._tag === "unchanged",
								`W answers: ${Formatter.format(ranW.success)}`
							)
							assert.equal(waited === "waited", c.sameTeam, "A waits for W exactly where it counts W's team")
							assert.ok(Result.isSuccess(ranA), `A answers, never fails: ${Formatter.format(ranA)}`)
							const { refused, answered } = ranA.success
							assert.deepEqual(refused, [], "A answers on its first call")
							assert.equal(
								answered._tag,
								serial.aSeated ? "accepted" : "unchanged",
								`A answers the serial order W, then A: ${Formatter.format(answered)}`
							)
							assert.deepEqual(final, [...serial.seats], "the table ends as the serial order W, then A, leaves it")
							k.note(c.w === "seat" ? "W counts and inserts" : "W inserts reading no group")
							k.note(c.sameTeam ? "A at W's team" : "A at another team")
							k.note(serial.aSeated ? "A seated after W" : "A refused a seat after W")
							k.note(c.squad ? "Team under Squad" : "Team in no unit")
						}),
						Substrate,
						taken.substrate
					)
				),
		oracle: { kind: "specification", name: "the serial order W, then A, over the seeded seats" },
		box: "W's member, A's team, the seats W's team holds before, Team under Squad or in no unit",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					'\t\t\t\tconst made = w.op === "insert" ? madeKey(statement, w, grouped) : undefined\n',
				replacement: "\t\t\t\tconst made = undefined\n",
				why: "An insert's group lock keyed by the occupant its arbitration finds, not by the row it makes: `enrol`'s new seat has no occupant, so it locks no team, and A's count at W's team neither waits for it nor sees it, a third seat at a team of two."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\tconst place = unit === undefined ? rowsPlace(at, stated.relation) : unitKey(unit)\n",
				replacement: "\tconst place = unit === undefined ? undefined : unitKey(unit)\n",
				why: "A referenced row in no declared unit given no place: `seat`'s count of the seats of a team in no unit is held by no lock, so generate refuses it (BorrowRefused) and the rig never installs."
			},
			{
				file: "packages/engine/src/write/borrow/plan.ts",
				original: "\t\t\tlock,\n\t\t\texclusive,\n",
				replacement: '\t\t\tlock,\n\t\t\texclusive: lock.kind === "unit" && exclusive,\n',
				why: "A derived unit's lock taken shared by its exclusive borrowers: W and A each hold Team's row at W's team at once, so A's count misses W's uncommitted seat, a third seat at a team of two."
			}
		]
	})
