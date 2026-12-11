/** What the properties of queue.test.ts read: its spaces, models and helpers. */

import { type Reached } from "@bjornpagen/testing/features"
import { constant, element, type Gen, weighted } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { bigint } from "@bjornpagen/testing/values"
import { Array as Arr, Effect, Layer, Option, type Scope, String as Str } from "effect"
import { openServed } from "#adapter/db/served.ts"
import type { OpenError, LayerError } from "#adapter/errors/execution.ts"
import type { ServedRefusal } from "#adapter/public/compile.ts"
import type { CompileError, TransientTag } from "#compiler/core/errors.ts"
import type { LawId } from "#compiler/core/ids.ts"
import type { CallError, CallErrorOf, WriteOutcome } from "#compiler/live/index.ts"
import { defect } from "#compiler/plan/runtime.ts"
import { oneOf, writeAnswerOf, type WriteAnswer } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { toInstant } from "#test/support/fixtures/api/domains.ts"
import * as Q from "#test/support/fixtures/api/queue.ts"
import { kA, kB, kG, queueFacts } from "#test/support/fixtures/golden/queue.ts"
import { replaceMigrated } from "#test/support/install-migrate.ts"
import { rebuild } from "#test/support/installed.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { openFixture } from "#test/support/open-fixture.ts"
import type { SqlError } from "#test/support/pg.ts"
import { grizzleActor, openActors, textOfValue } from "#test/support/schedules/actors.ts"
import { every, everyRelation, exploreEnv } from "#test/support/schedules/interleave.ts"
import {
	type Explained,
	type RaceTxn,
	runSerialRace,
	type SerialRaceFailed
} from "#test/support/schedules/serial.ts"
import { beginReadCommittedAction } from "#test/support/schedules/types.ts"
import type { PsqlProcessError, TransactionRolledBack } from "#test/support/substrate/errors.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

const digest = (hex: string) => Q.toDigest(Str.repeat(64)(hex))

/**
 * When the claims run, and how long a lease lasts: after kG's due time (120), the last of the wanted items due before
 * kC's (300), and before kF's live lease expires (500), so every claim meets the fixture's state as the race plants it.
 */
interface Time {
	readonly now: bigint
	readonly lease: bigint
}

const timeGen: Gen<Time> = (source) => ({
	now: source.draw(bigint(121n, 299n)),
	lease: source.draw(bigint(1n, 10_000n))
})

/**
 * A worker's write: a claim from a digest and a seat (pick from them, then claim the row it returned), or the settlement
 * of kB's expired epoch-1 lease.
 */
type QueueWrite = Claim | { readonly kind: "settle" }

type Claim = { readonly kind: "claim"; readonly from: "1" | "3" | "5"; readonly fromSeat: 1 | 3 }

/**
 * What a worker's write answered: its claim's or its settlement's answer, or, for a claim, that pick found nothing
 * claimable.
 */
type WorkerAnswer =
	| WriteAnswer<WriteOutcome<unknown, string>>
	| { readonly _tag: "nothing claimable" }

/**
 * A race a claim lost to the other write's commit, after which its holder picks again: the item it picked stopped
 * being claimable, so the claim changed nothing, or another lease took the seat it picked, so Leased's candidate key
 * (Q.leaseSeat) refused it.
 */
type LostRace = "item" | "seat"

/**
 * The session holding what the writes contend for, until its ROLLBACK: the enqueuer `e` holding an item's Work row FOR
 * UPDATE, or the worker `w` holding gpu's free seat 3 with an uncommitted lease.
 */
type Blocker =
	| { readonly kind: "locks"; readonly item: "kA" | "kB" | "kG" }
	| { readonly kind: "seat 3" }

/** A race: the claims' time, the blocker, and each worker's write. */
interface QueueRace {
	readonly time: Time
	readonly blocker: Blocker
	readonly g: QueueWrite
	readonly h: QueueWrite
}

const claimGen: Gen<Claim> = (source) => ({
	kind: "claim",
	from: source.draw(element(["1", "3", "5"] as const)),
	fromSeat: source.draw(element([1, 3] as const))
})

/** A worker's write: a claim twice as often as the settlement. */
const writeGen: Gen<QueueWrite> = weighted<QueueWrite>([
	[2, claimGen],
	[1, constant({ kind: "settle" })]
])

const lockGen: Gen<Blocker> = (source) => ({
	kind: "locks",
	item: source.draw(element(["kA", "kB", "kG"] as const))
})

export const raceGen: Gen<QueueRace> = (source) => ({
	time: source.draw(timeGen),
	blocker: source.draw(
		weighted<Blocker>([
			[1, lockGen],
			[1, constant({ kind: "seat 3" })]
		])
	),
	g: source.draw(writeGen),
	h: source.draw(writeGen)
})

const items: Readonly<Record<"kA" | "kB" | "kG", string>> = { kA, kB, kG }

/**
 * What a race reached: a write waited, the two in flight together, a transient refusal and each reason, each race a
 * claim lost, each write's answer.
 */
export type QueueFeature =
	| "a write waited"
	| "two writes in flight together"
	| "a write refused"
	| `refused: ${TransientTag}`
	| `a claim lost its ${LostRace}`
	| `${QueueWrite["kind"]} ${WorkerAnswer["_tag"]}`

/**
 * The features one explained run reached, beside the races its claims lost and the transient refusals its claims were
 * run again once after (see QueueFeature).
 */
const featuresOf =
	(race: QueueRace, lost: ReadonlyArray<LostRace>, refused: ReadonlyArray<TransientTag>) =>
	(e: Explained<WorkerAnswer>): ReadonlyArray<QueueFeature> => {
		const waited = Arr.some(
			e.run.moves,
			(m) => (m.session === "g" || m.session === "h") && m.observed._tag === "Waited"
		)
		const [g, h] = [e.run.ranges["g"], e.run.ranges["h"]]
		const together = g !== undefined && h !== undefined && g.start < h.end && h.start < g.end
		return [
			...(waited ? ["a write waited" as const] : []),
			...(together ? ["two writes in flight together" as const] : []),
			...Arr.map(lost, (lostRace): QueueFeature => `a claim lost its ${lostRace}`),
			...(refused.length > 0 ? ["a write refused" as const] : []),
			...Arr.map(refused, (reason): QueueFeature => `refused: ${reason}`),
			...Arr.flatMap(["g", "h"] as const, (session): ReadonlyArray<QueueFeature> => {
				const end = e.ends.get(session)
				if (end?.kind !== "answered") {
					return []
				}
				return [
					`${race[session].kind} ${end.retried.answered._tag}`,
					...(end.retried.refused.length > 0 ? ["a write refused" as const] : []),
					...Arr.map(end.retried.refused, (reason): QueueFeature => `refused: ${reason}`)
				]
			})
		]
	}

/** Whether a call's failure is a transient refusal, which a claim is run again once after (runRace's `claimed`). */
const isTransient = (error: CallError): error is CallErrorOf<"transient"> =>
	error._tag === "transient"

/**
 * The race a claim's answer shows it lost (LostRace): an unchanged claim lost its item, and one the Db's own laws refused
 * by Leased's candidate key on (resource, seat) alone, the law `seatLaw`, lost its seat; any other answer lost none.
 */
const lostRaceOf = (
	answer: WriteAnswer<WriteOutcome<unknown, string>>,
	seatLaw: LawId
): Option.Option<LostRace> => {
	switch (answer._tag) {
		case "unchanged":
			return Option.some("item")
		case "refused":
			return answer.refused.kind !== "above" &&
				answer.refused.kind !== "missing" &&
				Arr.every(answer.refused.laws, (refused) => refused.id === seatLaw)
				? Option.some("seat")
				: Option.none()
		case "accepted":
		case "outsideWorld":
			return Option.none()
	}
}

/**
 * Opens the queue at its golden state, two worker Dbs (each pool keeps one session of the login, whose backend the
 * driver watches) and the two blockers, and runs the race.
 */
export const runRace = (
	race: QueueRace,
	c: Case<QueueFeature>
): Effect.Effect<
	void,
	| CompileError
	| SqlError
	| TransactionRolledBack
	| LayerError
	| OpenError
	| PsqlProcessError
	| SerialRaceFailed
	| ServedRefusal,
	Substrate | Scope.Scope
> =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const f = yield* openFixture(
			(name) => {
				const named = rebuild(Q.Queue, name)
				return { schema: named, logins: [Q.queueWorlds(named).server] }
			},
			{ facts: queueFacts, after: [] }
		)
		const queue = f.rebuilt(Q.Queue)
		const worlds = Q.queueWorlds(queue)
		const served = yield* f.served(worlds.server)
		/**
		 * A worker's Db, opened through a DbLayer of its own over the served login, and the context it reads: its pool keeps
		 * one session.
		 */
		const workerDb = served.layer.pipe(
			Layer.build,
			Effect.flatMap((context) =>
				Effect.provideContext(openServed(served.login.roles.worker, {}), context)
			)
		)
		const withWorker = <A, E, R>(
			body: (opened: Effect.Success<typeof workerDb>) => Effect.Effect<A, E, R>
		) => workerDb.pipe(Effect.flatMap(body), Effect.scoped)
		const env = yield* exploreEnv(s)
		const names = namesOf(f.installed)
		/** A worker's actor, named after its Db's first call: the backend its calls hold (grizzleActor). */
		const worker = (name: string, opened: Effect.Success<typeof workerDb>) =>
			opened.db.workload.noop
				.once()
				.pipe(writeAnswerOf, Effect.orDie, Effect.andThen(grizzleActor(name, opened.ctx.pool)))
		const work = names.table(Q.QueueWork)
		const leased = names.table(Q.Leased)
		const workColumn = (field: "key" | "standing" | "epoch") => names.column(Q.QueueWork, field)
		const leasedColumn = (field: "key" | "resource" | "seat" | "epoch" | "expires") =>
			names.column(Q.Leased, field)
		const gpu = names.code(Q.Resource, "gpu")
		const seatLaw = names.lawOf(Q.leaseSeat)
		/**
		 * The races the claims of the run being explored lost, in the order they lost them: the run's claims add them, and
		 * noting the run reads and clears them. Run alone, as the serial reference runs it, a claim loses none.
		 */
		const lost: Array<LostRace> = []
		/**
		 * The transient refusals the claims of the run being explored were run again once after, each its reason, kept
		 * and cleared as `lost` is: a claim alone meets none, a refusal proving a concurrent transaction's work.
		 */
		const refused: Array<TransientTag> = []
		const blocker: RaceTxn<WorkerAnswer> =
			race.blocker.kind === "locks"
				? {
						kind: "direct",
						begin: beginReadCommittedAction,
						session: "e",
						statements: [
							{
								sql: `SELECT 1 FROM ${work} WHERE ${workColumn("key")} = '${items[race.blocker.item]}' FOR UPDATE`,
								footprint: everyRelation
							}
						],
						end: "rollback"
					}
				: {
						kind: "direct",
						begin: beginReadCommittedAction,
						session: "w",
						statements: [
							{
								sql: `INSERT INTO ${leased} (${leasedColumn("key")}, ${leasedColumn("resource")}, ${leasedColumn("seat")}, ${leasedColumn("epoch")}, ${leasedColumn("expires")}) VALUES ('${digest("6")}', ${gpu}, 3, 1, 999)`,
								footprint: everyRelation
							}
						],
						end: "rollback"
					}
		const state = Arr.join(
			[
				`SELECT 'Work'::text, ${workColumn("key")}::text, ${workColumn("standing")}::text, ${workColumn("epoch")}::text, NULL::text, NULL::text FROM ${work}`,
				`SELECT 'Wanted'::text, ${names.column(Q.Wanted, "key")}::text, ${names.column(Q.Wanted, "due")}::text, ${names.column(Q.Wanted, "attempts")}::text, NULL::text, NULL::text FROM ${names.table(Q.Wanted)}`,
				`SELECT 'Leased'::text, ${leasedColumn("key")}::text, ${leasedColumn("resource")}::text, ${leasedColumn("seat")}::text, ${leasedColumn("epoch")}::text, ${leasedColumn("expires")}::text FROM ${leased}`,
				`SELECT 'Done'::text, ${names.column(Q.Done, "key")}::text, ${names.column(Q.Done, "outcome")}::text, NULL::text, NULL::text, NULL::text FROM ${names.table(Q.Done)}`
			],
			" UNION ALL "
		)
		yield* withWorker((first) =>
			Effect.gen(function* () {
				const g = yield* worker("g", first)
				yield* withWorker((second) =>
					Effect.gen(function* () {
						const h = yield* worker("h", second)
						const direct = yield* openActors(s, {
							e: { kind: "psql", as: f.installed.world(worlds.enqueuer) },
							w: { kind: "psql", as: f.installed.world(worlds.worker) }
						})
						/**
						 * A worker's claim as a holder runs it: pick the item it claims next and its seat, then claim that row; a
						 * claim that lost a race to the other write's commit (LostRace) picks again, and that pick sees the commit.
						 * The other write commits once, so a claim loses at most once and picks at most twice: a claim that loses
						 * after its second pick is a defect of the claim's guard against pick. A claim a transient refusal ended is
						 * run again exactly once, the same call with the row it picked, and answers as it would after the commit
						 * that refused it: a lease meeting the other's at the seat after its statement's snapshot is an
						 * UnseenOccupant (adapter/outcomes unseenOccupantRefusal), and run again it reads that lease, refused by
						 * the seat key, so the claim lost its seat. One rerun is the bound by construction: the refusal proves the
						 * other write's commit (an UnseenOccupant is its committed lease), that write commits once and the blocker
						 * commits nothing, ending in ROLLBACK, so the rerun runs alone, and a rerun refused again is a defect of
						 * that construction, never a cause to run the claim a third time.
						 */
						const claimed = (
							db: typeof first.db,
							write: Claim
						): Effect.Effect<WorkerAnswer, CallError> => {
							const pickedThenClaimed = (picks: 1 | 2): Effect.Effect<WorkerAnswer, CallError> =>
								Effect.gen(function* () {
									const picked = yield* oneOf(
										db.workload.pick.once({
											params: {
												kind: "render" as const,
												slot: Q.toSlot(0),
												resource: "gpu" as const,
												from: digest(write.from),
												fromSeat: Q.toSeatNo(write.fromSeat),
												now: toInstant(race.time.now)
											},
											facts: {}
										})
									)
									if (Option.isNone(picked)) {
										return { _tag: "nothing claimable" } as const
									}
									const claim = db.workload.claim.once({
										params: {
											key: picked.value.key,
											epoch: picked.value.epoch,
											seat: picked.value.seat,
											resource: "gpu" as const,
											now: toInstant(race.time.now),
											expires: toInstant(race.time.now + race.time.lease)
										},
										facts: {}
									})
									const answer = yield* claim.pipe(
										Effect.catchIf(isTransient, (transient) =>
											Effect.suspend(() => {
												refused.push(transient.reason._tag)
												return Effect.catchIf(claim, isTransient, (again) =>
													Effect.sync(() =>
														defect(
															`a claim refused by ${transient.reason._tag} was refused again by ${again.reason._tag} when run alone`
														)
													)
												)
											})
										),
										writeAnswerOf
									)
									const lostRace = lostRaceOf(answer, seatLaw)
									if (Option.isNone(lostRace)) {
										return answer
									}
									if (picks === 2) {
										return yield* Effect.sync(() =>
											defect(`a claim lost its ${lostRace.value} after its second pick`)
										)
									}
									lost.push(lostRace.value)
									return yield* pickedThenClaimed(2)
								}).pipe(bounded)
							return pickedThenClaimed(1)
						}
						const writeOf = (session: "g" | "h", db: typeof first.db): RaceTxn<WorkerAnswer> => {
							const write = race[session]
							return {
								kind: "grizzle",
								session,
								label:
									write.kind === "claim"
										? `claim from ${write.from} at seat ${write.fromSeat}`
										: "settle kB epoch 1",
								call: (write.kind === "claim"
									? claimed(db, write)
									: writeAnswerOf(
											db.workload.settle.once({
												params: {
													key: Q.toDigest(kB),
													epoch: 1n,
													outcome: "succeeded"
												},
												facts: {}
											})
										)
								).pipe(bounded),
								footprint: everyRelation
							}
						}
						yield* runSerialRace(
							env,
							{ direct, grizzle: { g, h } },
							{
								name: "two workers' writes racing a held row",
								txns: [writeOf("g", first.db), writeOf("h", second.db), blocker],
								reset: Effect.provideService(
									replaceMigrated(f.installed, queueFacts),
									Substrate,
									s
								),
								state: Effect.map(env.observer.queryValues(state, []), (rows) =>
									Arr.map(rows, (row) => Arr.map(row, textOfValue))
								)
							},
							every,
							(e) => {
								c.noteAll(featuresOf(race, lost.splice(0), refused.splice(0))(e))
							}
						)
					})
				)
			})
		)
	}).pipe(bounded)

/** The cases of the rotating stream; its floor runs a quarter of them. */
export const runs = 8

const time: Time = { now: 200n, lease: 100n }

/**
 * The cases the search kept by value, which reached their situations on every run: each is the aim of the situations
 * it reaches (aimed), so a case whose turn aims at one draws it. None ever caught a bug (git log -S on the module).
 */
const raceCases: ReadonlyArray<{
	readonly why: string
	readonly value: QueueRace
	readonly reaches: ReadonlyArray<QueueFeature>
}> = [
	{
		why: "two claimers of one item: from 55...5 both pick kG, wanted and due, with gpu's free seat 3, while the enqueuer holds kG's row; one leases it with gpu's one free seat, and the other's claim of kG changes nothing, so it picks again and finds nothing claimable",
		value: {
			time,
			blocker: { kind: "locks", item: "kG" },
			g: { kind: "claim", from: "5", fromSeat: 1 },
			h: { kind: "claim", from: "5", fromSeat: 1 }
		},
		reaches: [
			"two writes in flight together",
			"a write waited",
			"a claim lost its item",
			"claim accepted",
			"claim nothing claimable"
		]
	},
	{
		why: "two claimers of one seat: g picks kG and h picks kA, both with gpu's one free seat 3, which a worker holds; one takes it, the other's lease meets it unseen by its statement's snapshot, an UnseenOccupant, and run again is refused by Leased's candidate key, so its pick again finds no free seat and its item stays wanted",
		value: {
			time,
			blocker: { kind: "seat 3" },
			g: { kind: "claim", from: "5", fromSeat: 3 },
			h: { kind: "claim", from: "1", fromSeat: 3 }
		},
		reaches: [
			"two writes in flight together",
			"a write waited",
			"a write refused",
			"refused: UnseenOccupant",
			"a claim lost its seat",
			"claim nothing claimable"
		]
	},
	{
		why: "a late settlement racing a reclaim: the worker of kB's expired epoch-1 lease settles it while a claimer from 33...3 reclaims kB, and the enqueuer holds kB's row; exactly one of them lands",
		value: {
			time,
			blocker: { kind: "locks", item: "kB" },
			g: { kind: "settle" },
			h: { kind: "claim", from: "3", fromSeat: 3 }
		},
		reaches: [
			"two writes in flight together",
			"a write waited",
			"a claim lost its item",
			"settle accepted",
			"settle unchanged"
		]
	}
]

/** The property's aims (race): each kept case's value at every situation it reaches. */
export const raceAims: ReadonlyArray<readonly [Reached<QueueFeature>, Gen<QueueRace>]> =
	Arr.flatMap(raceCases, (c) =>
		Arr.map(c.reaches, (situation) => [situation, constant(c.value)] as const)
	)
