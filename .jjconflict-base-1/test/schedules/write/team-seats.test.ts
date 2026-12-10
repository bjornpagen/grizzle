/**
 * A count of a group of rows outside every unit, at a foreign key into the referenced row's place, is held by that
 * place's lock at the group: a write of the group's rows, counted or not, borrows it exclusively there, so a count and
 * an insert at one team serialize, and the count never misses a seat another call inserts at once.
 *
 * docs/schema.md, "Units": Seat sits outside every unit, its crew a foreign key into Team's key; Team sits under the
 * unit Squad at its team, or in no unit, where its place is its derived unit at its team (BorrowLock `rows`). `seat`
 * counts the seats at :team and inserts one where it holds fewer than seatsPerTeam: a read of the group Seat(crew) ->
 * Team(team), which the installation's pre-pass finds, so every served write of Seat borrows Team's place exclusively
 * at the crew of the rows it makes (analysis/isolation/borrows.ts groupPlaces, parentPlace, program/isolation/borrows.ts
 * regroupedChanges): `seat`'s own, `enrol`'s, which reads no group, ruling (a), and `found`'s, which inserts the Team
 * row there first in the same call. `seat` reads the Team row at :team too, and where Team sits in no unit and a role
 * inserts it, that read is a group of its own, Team at its derived unit's key, so every insert of a Team borrows that
 * lock at its team, `heldTeam`'s alone among them (analysis/isolation/borrows.ts groupOf), and `seat`'s read of the
 * row, an immutable fact the lock then holds, is no fact the gate judges. Either place is an advisory lock at the
 * team's key, so it holds a team whose row is absent as it holds one whose row is present: a team W inserts is W's
 * alone until W commits.
 *
 * The role `writer` inserts Team, Seat and Gate. Two served writers W and A: the owner holds Gate in SHARE mode, so W's seat is
 * written and uncommitted, Team's place borrowed at its team, when its Gate insert waits; A runs `seat` then; the
 * owner's COMMIT lets W commit.
 *
 * Box: W's member, `seat`, `enrol`, `found` or `heldTeam`'s; A's `seat` at W's team or another; the seats W's team
 * holds before, 0, 1 or 2, or, where W inserts the team, no Team row and no seat there; Team under Squad or in no unit.
 * Exhausted: 32 cases.
 *
 * Properties, per case:
 * - A waits for W exactly where it counts W's team.
 * - Both answer on their first call, never refused.
 * - A answers the serial order W, then A: it is seated where its team holds fewer than seatsPerTeam after W, and is
 *   unchanged otherwise; the table ends as that order leaves it. At one seat before, W's `seat` seated, a count that
 *   missed W's uncommitted seat would seat A too, a third seat at a team of two; a count at a team W founds that ran
 *   before W commits would find no team and leave A unseated, which W, then A, seats.
 *
 * Oracle: specification, the serial order W, then A, over the seeded seats (team-seats.fixtures.ts serialWThenA).
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Fiber, Formatter, Result } from "effect"
import { openServed } from "#adapter/db/served.ts"
import {
	absentGen,
	type AbsentFeature,
	absentTeam,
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
import { writeAnswerOf } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { refusedLaws } from "#test/support/refused.ts"
import { openActors } from "#test/support/schedules/actors.ts"
import { untilAnswered } from "#test/support/schedules/grizzle.ts"
import { rigIn } from "#test/support/schedules/rig.ts"
import { waitedOrEnded } from "#test/support/substrate/barrier.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A count of a group at a foreign key and a write of the group's rows serialize at the referenced row's place. */
export const aCountOfAGroupAtAForeignKeyAndAWriteOfItsRowsSerializeAtTheReferencedRowsPlace =
	property.exhaust(finite(raceGen), {
		needs: { squad: Substrate.fresh(squadRig), loose: Substrate.fresh(looseRig) },
		situations: [
			"W counts and inserts",
			"W inserts reading no group",
			"W founds the team and seats there",
			"W inserts the team alone",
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
									writeAnswerOf(
										db.workload.enrol.once({ params: {}, facts: { insert: { Seat: [] } } })
									).pipe(bounded)
								)
							const w = yield* writer("w")
							const a = yield* writer("a")
							const { owner } = yield* openActors(s, {
								owner: { kind: "raw", as: rig.installed.ambientOwner.credentials }
							})
							yield* rig.replace([
								`INSERT INTO ${names.table(Team)} (${names.column(Team, "team")}) VALUES ${c.w === "found" || c.w === "team" ? "" : `(${wTeam}), `}(${otherTeam})`,
								...Arr.map(
									seededSeats(c.before),
									(id) =>
										`INSERT INTO ${seats} (${names.column(Seat, "id")}, ${names.column(Seat, "crew")}) VALUES (${id}, ${wTeam})`
								)
							])
							yield* owner.perform({ _tag: "Begin" })
							yield* owner.perform({
								_tag: "Sql",
								sql: `LOCK TABLE ${names.table(Gate)} IN SHARE MODE`
							})
							const held =
								c.w === "seat"
									? w.db.workload.heldSeat.once({
											params: { id: wSeat, team: wTeam },
											facts: { insert: { Gate: [{ n: 0 }] } }
										})
									: c.w === "found"
										? w.db.workload.heldFound.once({
												params: { id: wSeat, team: wTeam },
												facts: { insert: { Gate: [{ n: 0 }] } }
											})
										: c.w === "team"
											? w.db.workload.heldTeam.once({
													params: { team: wTeam },
													facts: { insert: { Gate: [{ n: 0 }] } }
												})
											: w.db.workload.heldEnrol.once({
													params: {},
													facts: {
														insert: { Seat: [{ id: wSeat, crew: wTeam }], Gate: [{ n: 0 }] }
													}
												})
							const fiberW = yield* Effect.forkChild(held.pipe(writeAnswerOf, Effect.result), {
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
							const final = Arr.map(rows, (row) => Arr.join(Arr.map(row, String), ","))
							const serial = serialWThenA(c)
							assert.ok(Result.isSuccess(ranW), `W commits: ${Formatter.format(ranW)}`)
							assert.ok(
								ranW.success._tag === "accepted" || ranW.success._tag === "unchanged",
								`W answers: ${Formatter.format(ranW.success)}`
							)
							assert.equal(
								waited !== "ended",
								c.sameTeam,
								"A waits for W exactly where it counts W's team"
							)
							assert.ok(Result.isSuccess(ranA), `A answers, never fails: ${Formatter.format(ranA)}`)
							const { refused, answered } = ranA.success
							assert.deepEqual(refused, [], "A answers on its first call")
							assert.equal(
								answered._tag,
								serial.aSeated ? "accepted" : "unchanged",
								`A answers the serial order W, then A: ${Formatter.format(answered)}`
							)
							assertThat(
								final,
								multisetOf(serial.seats),
								"the table ends as the serial order W, then A, leaves it"
							)
							k.note(
								c.w === "seat"
									? "W counts and inserts"
									: c.w === "found"
										? "W founds the team and seats there"
										: c.w === "team"
											? "W inserts the team alone"
											: "W inserts reading no group"
							)
							k.note(c.sameTeam ? "A at W's team" : "A at another team")
							k.note(serial.aSeated ? "A seated after W" : "A refused a seat after W")
							k.note(c.squad ? "Team under Squad" : "Team in no unit")
						}),
						Substrate,
						taken.substrate
					)
				).pipe(bounded),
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
					"\tconst place = unit === undefined ? rowsPlace(at, carried.relation) : unitKey(unit)\n",
				replacement: "\tconst place = unit === undefined ? undefined : unitKey(unit)\n",
				why: "A referenced row in no declared unit given no place: `seat`'s count of the seats of a team in no unit is held by no lock, so generate refuses it (BorrowRefused) and the rig never installs."
			},
			{
				file: "packages/engine/src/write/borrow/plan.ts",
				original: "\t\t\tlock,\n\t\t\texclusive,\n",
				replacement: '\t\t\tlock,\n\t\t\texclusive: lock.kind === "unit" && exclusive,\n',
				why: "A derived unit's lock taken shared by its exclusive borrowers: W and A each hold Team's row at W's team at once, so A's count misses W's uncommitted seat, a third seat at a team of two."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\tconst own = rowsPlace(at, relation)\n",
				replacement: "\tconst own = undefined\n",
				why: "A read of a Team row a role inserts, at its whole key, gathered as no group: `seat`'s read of the team's absence is held by no lock, so generate refuses it (BorrowRefused) where Team sits in no unit, and the rig never installs."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\t\theldFacts.add(p)\n",
				replacement: "",
				why: "An immutable fact a group's lock holds judged by the gate still: `heldSeat`'s Gate insert, after the statement that read the Team row and joined with no row of the call's, is refused (gate, unowned), and the rig never installs."
			}
		]
	})

/**
 * An insert of a Seat at a team no row holds, alone: the group's lock, an advisory lock at the team's key, holds an
 * absent team as a present one, and the insert meets the foreign key's own check, refused on Seat's containment in
 * Team, the law PostgreSQL's 23503 names (adapter/witness/classify.ts), never an execution failure; `seat`, which
 * counts the team's seats only where its Team row is, finds no row to insert and is unchanged.
 *
 * Box: the member, `seat` or `enrol`, and Team under Squad or in no unit. Exhausted: 4 cases.
 *
 * Oracle: specification, the containment of Seat's crew in Team's team.
 */
export const anInsertAtATeamNoRowHoldsIsRefusedOnItsContainment = property.exhaust(
	finite(absentGen),
	{
		needs: { squad: Substrate.fresh(squadRig), loose: Substrate.fresh(looseRig) },
		situations: [
			"a counted insert at an absent team: unchanged",
			"an insert at an absent team: refused on Seat's containment",
			"Team under Squad",
			"Team in no unit"
		] satisfies ReadonlyArray<Reached<AbsentFeature>>,
		check:
			({ squad, loose }, k: Case<AbsentFeature>) =>
			(c) =>
				Effect.flatMap(c.squad ? squad : loose, (taken) =>
					Effect.provideService(
						Effect.gen(function* () {
							const s = yield* Substrate
							const rig = yield* rigIn(taken, c.squad ? squadSeats : looseSeats)
							const names = namesOf(rig.installed)
							const open = (context: Parameters<Parameters<typeof rig.servedWriter>[1]>[0]) =>
								openServed(rig.served.roles.writer, {}).pipe(Effect.provideContext(context))
							const a = yield* rig.servedWriter("a", open, (db) =>
								writeAnswerOf(
									db.workload.enrol.once({ params: {}, facts: { insert: { Seat: [] } } })
								).pipe(bounded)
							)
							yield* rig.replace([
								`INSERT INTO ${names.table(Team)} (${names.column(Team, "team")}) VALUES (${wTeam})`
							])
							const ran = yield* (
								c.member === "seat"
									? a.db.workload.seat.once({
											params: { id: aSeat, team: absentTeam },
											facts: {}
										})
									: a.db.workload.enrol.once({
											params: {},
											facts: { insert: { Seat: [{ id: aSeat, crew: absentTeam }] } }
										})
							).pipe(writeAnswerOf, Effect.result)
							const rows = yield* s.admin.queryValues(
								`SELECT count(*)::text FROM ${names.table(Seat)}`,
								[]
							)
							assert.deepEqual(rows, [["0"]], "no seat is inserted")
							assert.ok(Result.isSuccess(ran), `A answers, never fails: ${Formatter.format(ran)}`)
							const answer = ran.success
							if (c.member === "seat") {
								assert.equal(
									answer._tag,
									"unchanged",
									`seat finds no team: ${Formatter.format(answer)}`
								)
								k.note("a counted insert at an absent team: unchanged")
							} else {
								assert.ok(
									answer._tag === "refused" &&
										Arr.some(
											refusedLaws(answer.refused),
											(law) =>
												law.kind === "contained" &&
												law.from.relation === "Seat" &&
												law.to.relation === "Team"
										),
									`enrol is refused on Seat's containment in Team: ${Formatter.format(answer)}`
								)
								k.note("an insert at an absent team: refused on Seat's containment")
							}
							k.note(c.squad ? "Team under Squad" : "Team in no unit")
						}),
						Substrate,
						taken.substrate
					)
				).pipe(bounded),
		oracle: { kind: "specification", name: "the containment of Seat's crew in Team's team" },
		box: "the member, seat or enrol, and Team under Squad or in no unit",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/witness/classify.ts",
				original: "\t\tif (owner === undefined) {\n",
				replacement: '\t\tif (owner === undefined || failure.sqlstate === "23503") {\n',
				why: "A foreign key's 23503 read as no law: enrol at a team no row holds fails with the server's report, an execution failure, where the containment it breaks names the refusal."
			}
		]
	}
)
