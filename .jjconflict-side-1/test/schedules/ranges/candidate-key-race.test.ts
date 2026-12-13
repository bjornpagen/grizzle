/**
 * Races at a range candidate key: an apply of a Booking racing direct writers of Booking, at its range key, its other
 * candidate key and its primary key.
 *
 * Booking(id, room, during, ref) is keyed by id, with the range candidate key (room, during), a UNIQUE ... WITHOUT
 * OVERLAPS that PostgreSQL enforces as an exclusion constraint, and the candidate key ref, a plain UNIQUE. Every write
 * runs READ COMMITTED. The insert protocol settles the primary key at its ON CONFLICT DO SELECT and probes every other
 * key in the same statement under its snapshot, so an occupant that snapshot holds is refused by its key's law, grizzle's
 * 23000, before the INSERT runs. PostgreSQL's own check of a key, its 23P01 at the range key or its 23505 at ref, then
 * meets only an occupant the snapshot did not see, committed after it: the attempt fails as a TransientFailure
 * UnseenOccupant (adapter/outcomes unseenOccupantRefusal), and the retry reads the committed fact, a repeat where it is
 * the requested fact, unchanged, else that key's law with the occupant as its witness.
 *
 * PostgreSQL inserts a row into a table's indexes in the order it created them, and the owner rebuilds Booking's keys in
 * the race's order: the range key's index first, then ref's, then the primary key's; or ref's first, then the range
 * key's. An exclusion constraint inserts the row's entry before it checks, so a second writer of an overlapping fact
 * waits on the apply's entry while the apply waits on its own, a deadlock: the window one writer opens at a plain
 * candidate key cannot be opened by one here. Two open it. With the range key first: a blocker holds an uncommitted fact
 * at the requested ref in another room; a direct writer inserting the requested fact keeps its range entry and waits at
 * that ref on the blocker before it reaches the primary key; and the apply's range entry waits on the writer's. With ref
 * first: a blocker holds an uncommitted fact overlapping the requested one in its room; the direct writer keeps its ref
 * entry and waits at the range key on the blocker before it reaches the primary key; and the apply, past the primary
 * key's pre-check, which meets no entry there, waits on the writer's ref entry.
 *
 * Property: every run of a race, in every order of its moves, is explained by its serial reference
 * (test/support/schedules/serial.ts): the apply (retried after each TransientFailure until it answers), the direct
 * writer's and the blocker's transactions, each run alone from the race's initial state in an order that respects
 * real time, show what they showed in the run (the apply's outcome, each statement's SQLSTATE on its constraint) and
 * leave its state; and an apply racing the direct writer's identical fact, beside no blocker that commits, answers on
 * its first try or after one UnseenOccupant at most, then unchanged. The races draw the key order, the requested fact,
 * an insert or a put of it, an initial fact, the direct writer's fact and the blocker's, each standing to the requested
 * one as a dictionary of what the keys branch on says (the same fact, overlapping it in its room, at its ref, at its id,
 * or apart), and how the blocker ends.
 *
 * The kept races are the windows the races were first planted for: an identical insert, and an identical put,
 * committed by the direct writer while the apply waits at the range key, each an unseen occupant and then a repeat,
 * unchanged; an identical insert committed while the apply waits at ref, ref's index first, the same at a plain UNIQUE;
 * and an overlapping fact committed while the apply waits at the range key, an unseen occupant and then the range key's
 * law.
 *
 * Features: the apply waited, the apply refused, an unseen occupant, and one with ref's index first.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite, steeredAtList } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type BookingFeature,
	bookingRaceGen,
	runRaces,
	runSeatRaces,
	runs,
	raceAims,
	type SeatFeature,
	seatRaceGen
} from "#test/schedules/ranges/candidate-key-race.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/**
 * Races at a range candidate key, an apply beside direct writers every race of an apply and direct writers at a range candidate key is serializable.
 *
 * Its pre-conversion budget: runs runs, coverage cases runs (test/schedules/ranges/candidate-key-race.test.ts at d8eed1786).
 */
export const racesAtARangeCandidateKeyAnApplyBesideDirectWritersEveryRaceOfAnApplyAndDirectWritersAtARangeCandidateKeyIsSerializable =
	property.explore(steeredAtList(bookingRaceGen, raceAims), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"the apply waited",
			"the apply refused",
			"refused: UnseenOccupant",
			"refused: UnseenOccupant with ref's index first"
		] satisfies ReadonlyArray<Reached<BookingFeature>>,
		check:
			({ substrate }, c: Case<BookingFeature>) =>
			(races) =>
				runRaces(races, c).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "serializability: the apply and the direct transactions run alone in a real-time order show and leave what the run did"
		},
		budget: { floor: Math.ceil(runs / 4), steered: runs },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/seals.ts",
				original:
					"\t\t\t\tfacts.exclusions.find((k) => k.length > 0 && k.every((c) => group.includes(c))))\n",
				replacement: "\t\t\t\tundefined)\n",
				why: "An arbitration of a range candidate key taken as no constraint's: the insert's probe of (room, during), which binds room and tests the range by overlap, reads rows of other Bookings at no unit key, so generate refuses the apply (BorrowRefused) and nothing installs."
			},
			{
				file: "packages/grizzle/src/adapter/outcomes/index.ts",
				original: "\tsqlstates.exclusionViolation\n",
				replacement: "",
				why: "An unseen occupant's 23P01 left a refusal: the apply waiting at the range key on the direct writer's identical fact meets its committed repeat there and answers refused by the range key's law, where the serial order, the direct writer first, answers unchanged."
			},
			{
				file: "packages/grizzle/src/adapter/outcomes/index.ts",
				original: "\tsqlstates.uniqueViolation,\n",
				replacement: "",
				why: "An unseen occupant's 23505 left a refusal: with ref's index first, the apply waiting at ref on the direct writer's identical fact meets its committed repeat there and answers refused by ref's law, where the serial order, the direct writer first, answers unchanged."
			}
		]
	})

/**
 * An insertion or a put in place racing a direct writer at a candidate key over a field of its primary key: Seat(row,
 * col, label) keyed (row, col) with the candidate key col, its insertion ON CONFLICT DO SELECT and its put an upsert, ON
 * CONFLICT DO UPDATE, each probing col under its snapshot. An apply that waits at col on the direct writer's seat in
 * another row meets its commit there as an unseen occupant, a TransientFailure, and run again is refused by col's probe,
 * the outcome of the direct writer first; and an apply beside no other session, the direct writer committed before it
 * began or an initial seat, never meets one (the serial reference refuses a TransientFailure beside no other session):
 * the invariant that an UnseenOccupant implies a concurrent commit, which the kills of the probes hold.
 *
 * Box: an insertion or a put, an initial seat or none, and the direct writer's seat, each the requested seat, at its key
 * with another label, at its col in another row, or apart. Exhausted, every run in every order.
 */
export const anInsertOrAPutInPlaceRacingADirectWriterAtACandidateKeyInsideItsPrimaryKeyMeetsItsCommitAsAnUnseenOccupantAndAnswersSerially =
	property.exhaust(finite(seatRaceGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"the apply waited",
			"refused: UnseenOccupant",
			"the apply answered refused",
			"the apply answered unchanged",
			"the apply answered accepted"
		] satisfies ReadonlyArray<Reached<SeatFeature>>,
		check:
			({ substrate }, c: Case<SeatFeature>) =>
			(race) =>
				runSeatRaces(race, c).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "serializability: the apply and the direct writer run alone in a real-time order show and leave what the run did, a wait at col answered after one unseen occupant"
		},
		box: "an insertion or a put, an initial seat or none, and the direct writer's seat, each standing to the requested seat as drawn",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/put/statement.ts",
				original: "\t\t\tunseen: unseenAt(spec.relation.uniques)\n",
				replacement: "\t\t\tunseen: []\n",
				why: "An upsert names no object its 23505 is an unseen occupant at: the apply waiting at col on the direct writer's seat is refused by col's law on its first try, where it meets the commit as one UnseenOccupant."
			},
			{
				file: "packages/engine/src/write/insert/protocol.ts",
				original: "\t\tconst checks: ReadonlyArray<Probed> = probed.checks\n",
				replacement: "\t\tconst checks: ReadonlyArray<Probed> = []\n",
				why: "An insertion probes no unique object besides its arbiter while its statement still names col unseen: an insertion after an initial seat at its col in another row meets PostgreSQL's 23505 there with no other session, an UnseenOccupant no concurrent commit explains."
			},
			{
				file: "packages/engine/src/write/put/statement.ts",
				original:
					"\t\t\t\t\t? spec.relation.uniques.checks\n\t\t\t\t\t: unnormalized(spec.relation.uniques.checks),\n",
				replacement: "\t\t\t\t\t? []\n\t\t\t\t\t: [],\n",
				why: "A put in place probes no unique object besides its arbiter while its result still names col unseen: a put after an initial seat at its col in another row meets PostgreSQL's 23505 there with no other session, an UnseenOccupant no concurrent commit explains."
			}
		]
	})
