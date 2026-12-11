/**
 * A lock keyed by a lookup is held at the key the lookup finds once the call holds every lock, never at a key another
 * call moved while this one waited: a call whose borrow statement looked up a row another call then moved is refused
 * as a concurrent change (core/errors.ts TransientReason `LookupMoved`), and runs again at the key it now finds.
 *
 * docs/schema.md, "Units": Account sits open under the unit Desk at its clerk, Need under the unit Person at its
 * person. `bump` inserts a Need at the person Account(:clerk) serves where that person holds none: its read of Need's
 * absence and its insert are held by Person's lock at that person, a key it finds by a lookup of Account at :clerk
 * (core/certificate.ts KeySite `held`), a row every writer of Account borrows Desk exclusively at, and `bump` holds
 * Desk shared there. Its borrow statement reads the lookup at its own snapshot, before it holds Desk, and takes every
 * lock in the order of their ids; its guard, the next statement, reads the lookup again once it holds them all, and
 * refuses the call where it now finds a person whose lock the borrow statement did not take exclusively
 * (write/borrow/plan.ts borrowStatements, statement.ts buildGuard).
 *
 * The role `writer` writes Account and inserts Need, Gate and Latch. Three served writers W, B and A: the owner holds
 * Gate in SHARE mode, so W's put is written and uncommitted, Desk borrowed at its clerk, when its Gate insert waits; the
 * latch holds Latch in SHARE mode, so B's bump at its own clerk, which serves B's person, holds Person there with its
 * Need inserted and uncommitted when its Latch insert waits; A bumps at its clerk then, once, and again where its call
 * is refused as transient; the owner's COMMIT lets W commit, the latch's B.
 *
 * Box: W's put: A's clerk moved to B's person, A's clerk's row changed at its own person, or another clerk moved to B's
 * person; B bumping B's person while A runs, or absent. Exhausted: 6 cases.
 *
 * Properties, per case:
 * - A waits for W exactly where W's put writes A's clerk's row, and for B exactly where W moves A's clerk to B's
 *   person.
 * - A's first call is refused as transient, its lookup moved, exactly where W moves A's clerk; else it answers. Its
 *   second call answers.
 * - A answers the serial order W, then B, then A: it bumps the person A's clerk serves after W where that person holds
 *   no Need after B, and is unchanged otherwise; the tables end as that order leaves them. Where W moves A's clerk to
 *   B's person and B bumps there, a call that held Person at the person its borrow statement found, A's own, would
 *   insert a second Need at B's person, beside B's uncommitted one.
 *
 * Oracle: specification, the serial order W, then B, then A, over the seeded accounts (moved-lookups.fixtures.ts
 * serialWBA).
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Fiber, Formatter, Option, Order, Result } from "effect"
import { openServed } from "#adapter/db/served.ts"
import {
	Account,
	aClerk,
	aN,
	atAClerk,
	bClerk,
	bN,
	Gate,
	Latch,
	movedLookups,
	movedRig,
	Need,
	type RaceFeature,
	raceGen,
	seededAccounts,
	serialWBA,
	wPut
} from "#test/schedules/write/moved-lookups.fixtures.ts"
import { writeAnswerOf } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { openActors } from "#test/support/schedules/actors.ts"
import { rigIn } from "#test/support/schedules/rig.ts"
import { waitedOrEnded } from "#test/support/substrate/barrier.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A lock keyed by a lookup is held at the key the lookup finds under every lock, or the call runs again. */
export const aLockKeyedByALookupIsHeldAtTheKeyItFindsUnderEveryLock = property.exhaust(
	finite(raceGen),
	{
		needs: { taken: Substrate.fresh(movedRig) },
		situations: [
			"W moves A's clerk to B's person",
			"W changes A's clerk's row, its person kept",
			"W moves another clerk",
			"B bumps B's person while A runs",
			"B absent",
			"A refused once, its lookup moved",
			"A answers on its first call",
			"A bumps its person",
			"A unchanged, its person in need already"
		] satisfies ReadonlyArray<Reached<RaceFeature>>,
		check:
			({ taken }, k: Case<RaceFeature>) =>
			(c) =>
				Effect.flatMap(taken, (taken) =>
					Effect.provideService(
						Effect.gen(function* () {
							const s = yield* Substrate
							const rig = yield* rigIn(taken, movedLookups)
							const names = namesOf(rig.installed)
							const accounts = names.table(Account)
							const needs = names.table(Need)
							const open = (context: Parameters<Parameters<typeof rig.servedWriter>[1]>[0]) =>
								openServed(rig.served.roles.writer, {}).pipe(Effect.provideContext(context))
							const writer = (who: string) =>
								rig.servedWriter(who, open, (db) =>
									writeAnswerOf(
										db.workload.move.once({ params: {}, facts: { put: { Account: [] } } })
									).pipe(bounded)
								)
							const w = yield* writer("w")
							const b = yield* writer("b")
							const a = yield* writer("a")
							const { owner, latch } = yield* openActors(s, {
								owner: { kind: "raw", as: rig.installed.ambientOwner.credentials },
								latch: { kind: "raw", as: rig.installed.ambientOwner.credentials }
							})
							yield* rig.replace(
								Arr.map(
									seededAccounts,
									(row) =>
										`INSERT INTO ${accounts} (${names.column(Account, "clerk")}, ${names.column(Account, "person")}, ${names.column(Account, "shift")}) VALUES (${row.clerk}, ${row.person}, ${row.shift})`
								)
							)
							yield* owner.perform({ _tag: "Begin" })
							yield* owner.perform({
								_tag: "Sql",
								sql: `LOCK TABLE ${names.table(Gate)} IN SHARE MODE`
							})
							const fiberW = yield* Effect.forkChild(
								w.db.workload.heldMove
									.once({
										params: {},
										facts: { put: { Account: [wPut(c.w)] }, insert: { Gate: [{ n: 0 }] } }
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
									`W puts its account and waits at Gate, where its call ended first: ${Formatter.format(endedW)}`
								)
							}
							const startB = Effect.gen(function* () {
								yield* latch.perform({ _tag: "Begin" })
								yield* latch.perform({
									_tag: "Sql",
									sql: `LOCK TABLE ${names.table(Latch)} IN SHARE MODE`
								})
								const fiber = yield* Effect.forkChild(
									b.db.workload.heldBump
										.once({
											params: { clerk: bClerk, n: bN },
											facts: { insert: { Latch: [{ n: 0 }] } }
										})
										.pipe(writeAnswerOf, Effect.result),
									{ startImmediately: true }
								)
								const atLatch = yield* waitedOrEnded(
									s.admin,
									fiber,
									b.actor.backend,
									Effect.succeedSome(latch.pid)
								)
								if (atLatch === "ended") {
									const endedB = yield* Fiber.join(fiber)
									assert.fail(
										`B bumps its person and waits at Latch, where its call ended first: ${Formatter.format(endedB)}`
									)
								}
								return fiber
							})
							const fiberB = yield* c.b ? Effect.asSome(startB) : Effect.succeedNone
							const bumpA = a.db.workload.bump
								.once({ params: { clerk: aClerk, n: aN }, facts: {} })
								.pipe(writeAnswerOf, Effect.result)
							const fiberA = yield* Effect.forkChild(
								Effect.gen(function* () {
									const first = yield* bumpA
									const again = Result.isFailure(first) && first.failure._tag === "transient"
									const second = yield* again ? Effect.asSome(bumpA) : Effect.succeedNone
									return { first, second }
								}),
								{ startImmediately: true }
							)
							const waitedW = yield* waitedOrEnded(
								s.admin,
								fiberA,
								a.actor.backend,
								w.actor.backend
							)
							yield* owner.perform({ _tag: "Commit" })
							const ranW = yield* Fiber.join(fiberW)
							const waitedB = Option.isSome(fiberB)
								? yield* waitedOrEnded(s.admin, fiberA, a.actor.backend, b.actor.backend)
								: "ended"
							const ranB = yield* Option.isSome(fiberB)
								? latch
										.perform({ _tag: "Commit" })
										.pipe(Effect.andThen(Fiber.join(fiberB.value)), Effect.asSome)
								: Effect.succeedNone
							const ranA = yield* Fiber.join(fiberA)
							const table = (sql: string) =>
								Effect.map(s.admin.queryValues(sql, []), (rows) =>
									Arr.sort(
										Arr.map(rows, (row) => Arr.join(Arr.map(row, String), ",")),
										Order.String
									)
								)
							const finalAccounts = yield* table(
								`SELECT ${names.column(Account, "clerk")}::text, ${names.column(Account, "person")}::text, ${names.column(Account, "shift")}::text FROM ${accounts}`
							)
							const finalNeeds = yield* table(
								`SELECT ${names.column(Need, "person")}::text, ${names.column(Need, "n")}::text FROM ${needs}`
							)
							const serial = serialWBA(c)
							const moved = c.w === "moved"
							assert.ok(
								Result.isSuccess(ranW) && ranW.success._tag === "accepted",
								`W puts its account: ${Formatter.format(ranW)}`
							)
							if (Option.isSome(ranB)) {
								assert.ok(
									Result.isSuccess(ranB.value) && ranB.value.success._tag === "accepted",
									`B bumps its person: ${Formatter.format(ranB.value)}`
								)
							}
							assert.equal(
								waitedW !== "ended",
								atAClerk(c.w),
								"A waits for W exactly where W writes A's clerk's row"
							)
							assert.equal(
								waitedB !== "ended",
								moved && c.b,
								"A waits for B exactly where W moves A's clerk to B's person"
							)
							const { first, second } = ranA
							assert.equal(
								Result.isFailure(first) &&
									first.failure._tag === "transient" &&
									first.failure.reason._tag === "LookupMoved",
								moved,
								`A's first call is refused as its lookup moved exactly where W moves A's clerk: ${Formatter.format(first)}`
							)
							const answered = Option.getOrElse(second, () => first)
							assert.ok(
								Result.isSuccess(answered),
								`A answers, on its first call or its second: ${Formatter.format(ranA)}`
							)
							assert.equal(
								answered.success._tag,
								serial.aBumped ? "accepted" : "unchanged",
								`A answers the serial order W, then B, then A: ${Formatter.format(answered.success)}`
							)
							assert.deepEqual(
								finalAccounts,
								[...serial.accounts],
								"Account ends as the serial order leaves it"
							)
							assert.deepEqual(
								finalNeeds,
								[...serial.needs],
								"Need ends as the serial order leaves it"
							)
							k.note(
								c.w === "moved"
									? "W moves A's clerk to B's person"
									: c.w === "kept"
										? "W changes A's clerk's row, its person kept"
										: "W moves another clerk"
							)
							k.note(c.b ? "B bumps B's person while A runs" : "B absent")
							k.note(
								Option.isSome(second)
									? "A refused once, its lookup moved"
									: "A answers on its first call"
							)
							k.note(
								serial.aBumped ? "A bumps its person" : "A unchanged, its person in need already"
							)
						}),
						Substrate,
						taken.substrate
					)
				).pipe(bounded),
		oracle: {
			kind: "specification",
			name: "the serial order W, then B, then A, over the seeded accounts"
		},
		box: "W's put, at A's clerk moved or kept or at another clerk, and B bumping B's person or absent",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/borrow/plan.ts",
				original: "\treturn isNonEmpty(guarded)\n",
				replacement: "\treturn false\n",
				why: "A lookup's keys read at the borrow statement's snapshot alone, no guard: where W moves A's clerk, A holds Person at A's own person and inserts at B's, which it never locked, so beside B's uncommitted Need it inserts a second at B's person, and where B is absent its call answers on its first try."
			},
			{
				file: "packages/engine/src/write/borrow/statement.ts",
				original: "\t\t\t\ta.exclusive ? [col(borrowed, exclusive)] : []\n",
				replacement:
					'\t\t\t\ta.exclusive ? [{ kind: "not", expr: col(borrowed, exclusive) }] : []\n',
				why: "A guard refusing a lookup's key where the call holds it exclusively: every bump is refused as its lookup moved, raced or not, so A's second call is refused too."
			}
		]
	}
)
