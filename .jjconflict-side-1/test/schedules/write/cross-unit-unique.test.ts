/**
 * Two calls in two units insert at one value of a key across units: PostgreSQL's unique index arbitrates them, so the
 * later call waits for the earlier at the index, meets its row as an unseen occupant once it commits, and run again is
 * refused on that key's law, with no borrow of the other's unit.
 *
 * docs/schema.md, "Units": Account sits under the unit AccountAt, keyed by its id, so every call that writes an account
 * holds that id exclusively from before its first read until it commits; its handle is a key of its own, which no unit
 * holds. An insertion probes the handle under its statement's snapshot and proposes its row, and the unique index judges
 * the row against every committed and in-progress row at its handle, waiting for an in-progress writer and raising 23505
 * once that writer commits (PostgreSQL 19 nbtinsert.c _bt_check_unique) at a handle the statement's probe saw free: a
 * TransientFailure UnseenOccupant (adapter/outcomes unseenOccupantRefusal), and the call run again reads the committed
 * row at its probe, a refusal on the handle's law (analysis/isolation/seals.ts `arbiter`).
 *
 * The role `writer` writes Account and inserts Gate. Its workload is `take`, an insertion of accounts, and `held`, an
 * insertion of accounts and then, in a later stratum, of a Gate row. Two served writers W and A: the owner holds Gate in
 * SHARE mode, so W's account is written and uncommitted, its id borrowed, when its Gate insert waits; A runs `take`
 * then; the owner's COMMIT lets W commit.
 *
 * Box: A's account at W's id or another, at W's handle or another. Exhausted.
 *
 * Properties, per case:
 * - A waits for W exactly where it requests W's id or W's handle: at W's id at its borrow, at W's handle alone at the
 *   unique index.
 * - A answers on its first call, but at W's handle in another unit, where it answers on its second after one
 *   UnseenOccupant.
 * - A answers the serial order W, then A: an exact repeat at W's id is unchanged; another handle at W's id is refused on
 *   the primary key's law, the witness A's id; W's handle at another id, in another unit, is refused on the handle's
 *   law, the witness the handle; another id and handle is inserted.
 * - The table ends as that serial order leaves it.
 *
 * Oracle: specification, the serial order W, then A, over the stated accounts.
 */

import { assert, deepEquals } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Fiber, Formatter, Result } from "effect"
import { openServed } from "#adapter/db/served.ts"
import {
	Account,
	accounts,
	accountsRig,
	Gate,
	otherHandle,
	otherId,
	type RaceFeature,
	raceGen,
	wHandle,
	wId
} from "#test/schedules/write/cross-unit-unique.fixtures.ts"
import { writeAnswerOf } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { openActors } from "#test/support/schedules/actors.ts"
import { untilAnswered } from "#test/support/schedules/grizzle.ts"
import { rigIn } from "#test/support/schedules/rig.ts"
import { waitedOrEnded } from "#test/support/substrate/barrier.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * Two calls in two units inserting at one value of a key across units: the later waits at the unique index, meets an
 * unseen occupant, and run again is refused on that key's law.
 */
export const twoCallsInTwoUnitsAtOneValueOfAKeyAcrossUnitsTheLaterWaitsAtItsIndexAndIsRefusedOnItsLaw =
	property.exhaust(finite(raceGen), {
		needs: { rigged: Substrate.fresh(accountsRig) },
		situations: [
			"an exact repeat at W's id: unchanged",
			"another handle at W's id: refused on the primary key's law",
			"W's handle in another unit: refused on the handle's law",
			"another id and handle: inserted without waiting"
		] satisfies ReadonlyArray<Reached<RaceFeature>>,
		check:
			({ rigged }, k: Case<RaceFeature>) =>
			(c) =>
				Effect.flatMap(rigged, (taken) =>
					Effect.provideService(
						Effect.gen(function* () {
							const s = yield* Substrate
							const rig = yield* rigIn(taken, accounts)
							const names = namesOf(rig.installed)
							const table = names.table(Account)
							const gate = names.table(Gate)
							const open = (context: Parameters<Parameters<typeof rig.servedWriter>[1]>[0]) =>
								openServed(rig.served.roles.writer, {}).pipe(Effect.provideContext(context))
							const take = (who: string) =>
								rig.servedWriter(who, open, (db) =>
									writeAnswerOf(
										db.workload.take.once({ params: {}, facts: { insert: { Account: [] } } })
									).pipe(bounded)
								)
							const w = yield* take("w")
							const a = yield* take("a")
							const { owner } = yield* openActors(s, {
								owner: { kind: "raw", as: rig.installed.ambientOwner.credentials }
							})
							const state = Effect.map(
								s.admin.queryValues(
									`SELECT ${names.column(Account, "id")}::text, ${names.column(Account, "handle")}::text FROM ${table} ORDER BY 1`,
									[]
								),
								(rows) => Arr.map(rows, (row) => Arr.join(Arr.map(row, String), ","))
							)
							yield* rig.replace([])
							const request = {
								id: c.sameId ? wId : otherId,
								handle: c.sameHandle ? wHandle : otherHandle
							}
							yield* owner.perform({ _tag: "Begin" })
							yield* owner.perform({ _tag: "Sql", sql: `LOCK TABLE ${gate} IN SHARE MODE` })
							const fiberW = yield* Effect.forkChild(
								w.db.workload.held
									.once({
										params: {},
										facts: {
											insert: { Account: [{ id: wId, handle: wHandle }], Gate: [{ n: 0 }] }
										}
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
									`W writes its account and waits at Gate, where its call ended first: ${Formatter.format(endedW)}`
								)
							}
							const fiberA = yield* Effect.forkChild(
								a.db.workload.take
									.once({ params: {}, facts: { insert: { Account: [request] } } })
									.pipe(writeAnswerOf, untilAnswered, Effect.result),
								{ startImmediately: true }
							)
							const waited = yield* waitedOrEnded(s.admin, fiberA, a.actor.backend, w.actor.backend)
							yield* owner.perform({ _tag: "Commit" })
							const ranW = yield* Fiber.join(fiberW)
							const ranA = yield* Fiber.join(fiberA)
							const final = yield* state
							assert.ok(Result.isSuccess(ranW), `W commits its account: ${Formatter.format(ranW)}`)
							assert.equal(
								waited !== "ended",
								c.sameId || c.sameHandle,
								"A waits for W exactly where it requests W's id or W's handle"
							)
							assert.ok(Result.isSuccess(ranA), `A answers, never fails: ${Formatter.format(ranA)}`)
							const { refused, answered: answer } = ranA.success
							assert.deepEqual(
								refused,
								c.sameHandle && !c.sameId ? ["UnseenOccupant"] : [],
								"A answers on its first call, or at W's handle in another unit after one unseen occupant"
							)
							const wRow = `${wId},${wHandle}`
							if (!c.sameId && !c.sameHandle) {
								assert.ok(
									answer._tag === "accepted",
									`A inserts its account: ${Formatter.format(answer)}`
								)
								assertThat(
									final,
									setOf([wRow, `${otherId},${otherHandle}`]),
									"the table holds both accounts"
								)
								k.note("another id and handle: inserted without waiting")
								return
							}
							if (c.sameId && c.sameHandle) {
								assert.ok(
									answer._tag === "unchanged",
									`A's exact repeat is unchanged: ${Formatter.format(answer)}`
								)
								assert.deepEqual(final, [wRow], "the table holds W's account")
								k.note("an exact repeat at W's id: unchanged")
								return
							}
							const witness = c.sameId ? { id: wId } : { handle: wHandle }
							assert.ok(
								answer._tag === "refused" &&
									answer.witness.kind === "key" &&
									deepEquals(answer.witness.values, witness),
								`A is refused on the key it meets W at, its witness ${Formatter.format(witness)}: ${Formatter.format(answer)}`
							)
							assert.deepEqual(final, [wRow], "the table holds W's account alone")
							k.note(
								c.sameId
									? "another handle at W's id: refused on the primary key's law"
									: "W's handle in another unit: refused on the handle's law"
							)
						}),
						Substrate,
						taken.substrate
					)
				).pipe(bounded),
		oracle: { kind: "specification", name: "the serial order W, then A, over the stated accounts" },
		box: "A's account at W's id or another, at W's handle or another",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/seals.ts",
				original:
					"\t\treturn at.writers.insertOnly(read.relation) || at.writers.inUnit(read.relation)\n",
				replacement: "\t\treturn at.writers.insertOnly(read.relation)\n",
				why: "An arbitration of a unit's mutable relation at a key across units taken as no unique check's: the insert's probe of the handle reads Accounts of other units at no unit key, so generate refuses the writer (BorrowRefused) and the rig never installs."
			}
		]
	})
