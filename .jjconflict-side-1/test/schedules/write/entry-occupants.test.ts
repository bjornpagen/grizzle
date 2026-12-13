/**
 * A query entry's insertion races a commit at its key: the call waits at its key's borrow, never at the arbiter, and
 * answers on its first try as the serial order W, then A, does, never a 42501.
 *
 * docs/schema.md, "Units": Seat sits under the unit SeatAt, keyed by its id, so every call that writes a seat holds that
 * id exclusively from before its first read until it commits. The role `holder` inserts through MySeat, the seats of the
 * session's subject: its precheck refuses a row outside the entry at a key the call states, on the key's law, and the
 * insert's ON CONFLICT DO SELECT meets the entry's own rows. At READ COMMITTED a row committed past the precheck's
 * statement snapshot would reach the arbiter, where PostgreSQL 19 judges an outside row by the role's SELECT policy
 * before any WHERE and raises 42501 (nodeModifyTable.c ExecOnConflictSelect); the borrow orders the call after every
 * commit at its id, so its precheck's snapshot holds that row and no such row reaches the arbiter. The call waits for
 * that commit at its borrow, an advisory lock, never at the committing call's transaction, as an INSERT waits at the
 * arbiter for an occupant's writer: there its precheck's snapshot would miss an outside row, whose 42501 only the
 * adapter's diagnosis flight answers as the key's law (adapter/apply/run.ts hiddenOccupant). The call's ids are an
 * input's field its statements read through a carrier (write/carriers/carriers.ts), which binds the borrow at them
 * (program/isolation/extract.ts Statement `settings`).
 *
 * Seat(id, team, holder) is keyed by id. The role `holder` inserts MySeat and Gate, and nothing else. Its workload is
 * `take`, an insertion of a seat through MySeat that reads back the seats it added and met, and `held`, an insertion of
 * a seat and then, in a later stratum, of a Gate row. Two served writers run as two subjects: W runs `held` as carl or
 * as ann, and the owner holds Gate in SHARE mode, so W's seat is written and uncommitted, its id borrowed, when its Gate
 * insert waits; A runs `take` as ann then and waits for W at the borrow of its id; the owner's COMMIT lets W commit, and
 * A's statements meet W's seat.
 *
 * Box: W's subject, carl (outside ann's entry) or ann (inside it); A's seat at W's id or at another, and at W's team or
 * at another. Exhausted.
 *
 * Properties, per case:
 * - A waits for W exactly where it requests W's id, at its id's borrow, an advisory lock, never at W's transaction,
 *   and never where it requests another.
 * - A answers on its first call.
 * - A answers the serial order W, then A: at W's id, carl's seat refuses the call on Seat's key law, the witness A's
 *   submitted id; ann's own seat met as an exact repeat is unchanged, read back whole as met; ann's own seat at another
 *   team refuses the call on the key law; at another id A inserts its seat, reading it back as added.
 * - The table ends as that serial order leaves it.
 *
 * Oracle: specification, the serial order W, then A, over the stated seats.
 */

import { assert, deepEquals } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Fiber, Formatter, Result } from "effect"
import { openServed } from "#adapter/db/served.ts"
import { namedLaws } from "#compiler/runtime/law-entry.ts"
import {
	Gate,
	otherId,
	otherTeam,
	type RaceFeature,
	raceGen,
	Seat,
	seatOf,
	seats,
	seatsRig,
	wId,
	wTeam
} from "#test/schedules/write/entry-occupants.fixtures.ts"
import { writeAnswerOf } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { openActors } from "#test/support/schedules/actors.ts"
import { untilAnswered } from "#test/support/schedules/grizzle.ts"
import { rigIn } from "#test/support/schedules/rig.ts"
import { waitedOrEnded } from "#test/support/substrate/barrier.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { tokenOf } from "#test/support/worlds.ts"

/**
 * A query entry's insertion racing a commit at its key waits at its key's borrow and answers serially on its first try.
 */
export const aQueryEntrysInsertionRacingACommitAtItsKeyWaitsAtItsKeysBorrowAndAnswersSeriallyOnItsFirstTry =
	property.exhaust(finite(raceGen), {
		needs: { rigged: Substrate.fresh(seatsRig) },
		situations: [
			"an outside seat committed at the borrowed id: refused on the key's law",
			"an own seat committed at the borrowed id: met as an exact repeat",
			"an own seat at another team committed at the borrowed id: refused on the key's law",
			"a free id, inserted without waiting"
		] satisfies ReadonlyArray<Reached<RaceFeature>>,
		check:
			({ rigged }, k: Case<RaceFeature>) =>
			(c) =>
				Effect.flatMap(rigged, (taken) =>
					Effect.provideService(
						Effect.gen(function* () {
							const s = yield* Substrate
							const rig = yield* rigIn(taken, seats)
							const names = namesOf(rig.installed)
							const seatTable = names.table(Seat)
							const gate = names.table(Gate)
							const column = (field: "id" | "team" | "holder") => names.column(Seat, field)
							const openAs =
								(sub: string) => (context: Parameters<Parameters<typeof rig.servedWriter>[1]>[0]) =>
									openServed(rig.served.roles.holder, { token: tokenOf({ sub }) }).pipe(
										Effect.provideContext(context)
									)
							const a = yield* rig.servedWriter("a", openAs("u_ann"), (db) =>
								writeAnswerOf(
									db.workload.take.once({ params: {}, facts: { insert: { MySeat: [] } } })
								).pipe(bounded)
							)
							const carl = yield* rig.servedWriter("carl", openAs("u_carl"), (db) =>
								writeAnswerOf(
									db.workload.take.once({ params: {}, facts: { insert: { MySeat: [] } } })
								).pipe(bounded)
							)
							const ann = yield* rig.servedWriter("ann", openAs("u_ann"), (db) =>
								writeAnswerOf(
									db.workload.take.once({ params: {}, facts: { insert: { MySeat: [] } } })
								).pipe(bounded)
							)
							const { owner } = yield* openActors(s, {
								owner: { kind: "raw", as: rig.installed.ambientOwner.credentials }
							})
							const state = Effect.map(
								s.admin.queryValues(
									`SELECT ${column("id")}::text, ${column("team")}::text, ${column("holder")}::text FROM ${seatTable} ORDER BY 1`,
									[]
								),
								(rows) => Arr.map(rows, (row) => Arr.join(Arr.map(row, String), ","))
							)

							yield* rig.replace([])
							const w = c.outside ? carl : ann
							const wSub = c.outside ? "u_carl" : "u_ann"
							const request = {
								id: c.sameId ? wId : otherId,
								team: c.sameTeam ? wTeam : otherTeam
							}
							yield* owner.perform({ _tag: "Begin" })
							yield* owner.perform({ _tag: "Sql", sql: `LOCK TABLE ${gate} IN SHARE MODE` })
							const fiberW = yield* Effect.forkChild(
								w.db.workload.held
									.once({
										params: {},
										facts: { insert: { MySeat: [{ id: wId, team: wTeam }], Gate: [{ n: 0 }] } }
									})
									.pipe(writeAnswerOf, Effect.result),
								{ startImmediately: true }
							)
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
							const fiberA = yield* Effect.forkChild(
								a.db.workload.take
									.once({ params: {}, facts: { insert: { MySeat: [request] } } })
									.pipe(writeAnswerOf, untilAnswered, Effect.result),
								{ startImmediately: true }
							)
							const waited = yield* waitedOrEnded(s.admin, fiberA, a.actor.backend, w.actor.backend)
							yield* owner.perform({ _tag: "Commit" })
							const ranW = yield* Fiber.join(fiberW)
							const ranA = yield* Fiber.join(fiberA)
							const final = yield* state
							assert.ok(Result.isSuccess(ranW), `W commits its seat: ${Formatter.format(ranW)}`)
							assert.equal(
								waited === "ended" ? waited : waited.locktype,
								c.sameId ? "advisory" : "ended",
								"A waits for W at its id's borrow exactly where it requests W's id, never at W's transaction"
							)
							const wRow = `${wId},${wTeam},${wSub}`
							const aRow = `${request.id},${request.team},u_ann`
							assert.ok(Result.isSuccess(ranA), `A answers, never fails: ${Formatter.format(ranA)}`)
							const { refused, answered: answer } = ranA.success
							assert.deepEqual(refused, [], "A answers on its first call")
							if (!c.sameId) {
								assert.ok(
									answer._tag === "accepted" &&
										deepEquals(Arr.map(answer.reads.added, seatOf), [
											{ id: request.id, team: request.team }
										]) &&
										answer.reads.met.length === 0,
									`A inserts its seat at a free id, reading it back as added: ${Formatter.format(answer)}`
								)
								assertThat(final, setOf([wRow, aRow]), "the table holds both seats")
								k.note("a free id, inserted without waiting")
								return
							}
							if (!c.outside && c.sameTeam) {
								assert.ok(
									answer._tag === "unchanged" &&
										answer.reads.added.length === 0 &&
										deepEquals(Arr.map(answer.reads.met, seatOf), [{ id: wId, team: wTeam }]),
									`A's exact repeat of ann's own seat is unchanged, met: ${Formatter.format(answer)}`
								)
								assert.deepEqual(final, [wRow], "the table holds W's seat")
								k.note("an own seat committed at the borrowed id: met as an exact repeat")
								return
							}
							assert.ok(
								answer._tag === "refused" &&
									Arr.length(namedLaws(answer.refused)) === 1 &&
									answer.witness.kind === "key" &&
									deepEquals(answer.witness.values, { id: wId }),
								`A is refused on Seat's key law at its submitted id: ${Formatter.format(answer)}`
							)
							assert.deepEqual(final, [wRow], "the table holds W's seat alone")
							k.note(
								c.outside
									? "an outside seat committed at the borrowed id: refused on the key's law"
									: "an own seat at another team committed at the borrowed id: refused on the key's law"
							)
						}),
						Substrate,
						taken.substrate
					)
				).pipe(bounded),
		oracle: {
			kind: "specification",
			name: "the serial order W, then A, over the stated seats"
		},
		box: "W as carl or as ann; A's seat at W's id or another, at W's team or another",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: '\t\t\t\ttake(lock, "exclusive", unfounded(at, lock, w.relation, site))\n',
				replacement: '\t\t\t\ttake(lock, "shared", unfounded(at, lock, w.relation, site))\n',
				why: "A write borrows its unit's key shared: A no longer waits for W at the borrow, and A waits at W's transaction, at the arbiter, its precheck's snapshot missing W's seat, where an outside seat is judged by the SELECT policy (42501)."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					"\t\t\t\t\t\tconst by = setting === undefined ? undefined : statement.settings.get(setting)\n",
				replacement: "\t\t\t\t\t\tconst by = undefined\n",
				why: "A carrier's columns carry no binding: holder's statements read the call's ids through a carrier, so no borrow binds Seat's unit at them, generate refuses the role (BorrowRefused), and the rig never installs."
			}
		]
	})
