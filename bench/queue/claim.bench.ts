import {
	Array as Arr,
	Data,
	Duration,
	Effect,
	Fiber,
	Formatter,
	Option,
	Record as Rec,
	Result,
	type Scope,
	String as Str
} from "effect"
import type { ApplyError, OpenError } from "#adapter/errors/execution.ts"
import { summarize, type Summary } from "#bench/cold/stats.ts"
import { type EstimatedNode, parsePlanTree, planNodes } from "#bench/harness/explain.ts"
import {
	type CaseRecord,
	defineGate,
	equivalence,
	mechanism,
	type VerdictInput
} from "#bench/harness/gate.ts"

import {
	type LoadBound,
	type LoadMeasure,
	type LoadOptions,
	type OperationResult,
	backoffOf,
	type Retried,
	type RetryPolicy,
	retried,
	runLoad,
	sqlAttempted,
	withRetries
} from "#bench/harness/load.ts"

import {
	failedAt,
	failedAtStatement,
	type FailedOutcome,
	type Outcome
} from "#bench/harness/outcome.ts"
import { type Fixture, fill, GateSetupError, settle } from "#bench/query/support/kit.ts"
import {
	claimLabel,
	claimOf,
	digestOf,
	leaseSeat,
	pickOf,
	queueSchema,
	queueBenchWorlds,
	randomDigest,
	settleOf,
	toDigest,
	toSeatNo,
	toSlot,
	Wanted,
	QueueWork
} from "#bench/queue/support/queue.ts"

import { appendAll, indices } from "@bjornpagen/grizzle-text/base/array"
import {
	type BeforeCommit,
	installWrites,
	labelText,
	lawObjects,
	loadedByOwner,
	type ObservedApply,
	observedChange,
	type ObservedStatement,
	type ObservedValue,
	oneRow,
	type OpenedDb,
	openDb,
	ownerTransaction,
	readBackRows,
	type RoleSamples,
	sampleRole,
	writesOf,
	writtenInPlace
} from "#bench/write/support/writes.ts"
import type { LawId } from "#compiler/core/ids.ts"
import { trusted } from "#compiler/core/trusted.ts"
import type { CallError } from "#compiler/live/index.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import type { ParamMap } from "#compiler/types/core/phantom.ts"
import { oneOf, readOnce, writeAnswerOf, writeOnce } from "#test/support/calls.ts"
import { toInstant } from "#test/support/fixtures/api/domains.ts"
import { lawIdOf } from "#test/support/kernel/naming.ts"
import type { SqlError } from "#test/support/pg.ts"
import { member } from "#test/support/served-db.ts"
import { connectionsPerWorker } from "#test/support/substrate/connections.ts"
import { beginReadCommitted, type RawSession } from "#test/support/substrate/session.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/**
 * The work-queue gate: claims/s of concurrent holders over more than 1M pending items, the p95, and the transient
 * failure rate by reason are recorded. A handwritten SKIP LOCKED baseline exists in bench only.
 *
 * "Measure it against a reference production load: about 800 claims/s on one lane with 256 holders, over a `Work` relation of more
 * than a million pending items, with a claim p95 of 54 to 109 ms at a width of 16 as the latency reference.
 * Record claim throughput and tail latency; the transient failure rate by reason, item collision against seat
 * collision, with fresh random and fixed start keys; the per-claim cost of the standing arms' reverse check; settlement
 * latency; reclaim behavior after worker loss; large enqueues running beside claimers. Compare against a hand-written
 * claim using a locking scan with skipped rows on the same schema". Work is open, mutable inside its item's unit, since
 * a claim and a settlement change it: the immutable Work the requirement once compared it with is gone, a closed
 * relation's facts being inserted, never changed or deleted.
 *
 * Holders. A holder is one claimer: a serverless instance that runs a claim loop. Each is its own client
 * with its own DbLayer and so its own session pool, on direct connections; a holder runs one operation at a time, so
 * its pool holds one backend but while it replaces one it retired (holderConnections), and the server-side width, the "width" the reference p95 is quoted at, is the holder count,
 * which the record reports as observed (the worker role's backends sampled from pg_stat_activity during each load).
 * The holders share the cluster's max_connections with everything else on it, so their number is what the budget of the
 * bench's database of its own (test/support/substrate/connections.ts connectionsPerWorker, budget.ts) leaves after the
 * bench's own connections (holderCount below), at both scales. The reference's 256 holders at a width of 16 are what a record is read
 * against, not a load this machine reproduces.
 *
 * Each holder operation is a claim as the queue's holder runs it: pick, the item it claims next and its seat, a read its
 * Db serves, then the claim of the row pick returned through the runtime's own application (the claim's served member,
 * observed per statement: bench/write/support/writes.ts observedChange); a claim that changed nothing lost its item, and
 * one Leased's candidate key refused lost its seat, so the holder picks again (pickedClaim). When it leased an item, the
 * operation settles that lease.
 * grizzle makes one attempt per call, and the holder retries a TransientFailure on its own side, as an application does
 * (bench/harness/load.ts retried). A retry's reason is the TransientFailure's (Deadlock for 40P01, the one transient
 * failure a READ COMMITTED transaction meets) and its label the program statement that raised it, by its step: a write
 * of Work or of the item's Wanted fact is an item collision, the write of the lease a seat collision, COMMIT a
 * commit-time failure.
 *
 * Throughput, availability under the Dbs' acquisition budgets and the enqueuer's contention are recorded, never
 * checked: they depend on the machine. The checks are the claim's specification: its put of Work by its steps, its
 * reads by key, its one borrow and no SSI read lock, no law refusal, the reclaim, and no two accepted claims leasing
 * the same (key, epoch).
 *
 * The hand-written baseline claims with SELECT ... FOR UPDATE SKIP LOCKED on the same installed schema, READ COMMITTED
 * as every grizzle write runs, as the owner (FOR UPDATE needs UPDATE privilege, which the worker identity has on no
 * Seat), and retries a deadlock as the holders do: the first unlocked wanted item at or after the holder's start key
 * (then below it), the first unlocked free seat from the holder's seat, the same three writes, and COMMIT, which fires
 * the same standing arms' laws. SKIP LOCKED is excluded from the language and exists only here.
 */
interface Options extends Readonly<Record<string, unknown>> {
	/** Pending items of the claimed lane. */
	readonly pending: number
	/** How long each load runs: a wall-clock budget, or operations per holder. */
	readonly bound: LoadBound
	/** Items of the enqueue that runs beside the claimers, per batch. */
	readonly enqueueBatch: number
	/** Leases a dead worker leaves behind for the reclaim case. */
	readonly dead: number
	/** The holders' and the baseline's retry policy, an application's own. */
	readonly retry: RetryPolicy
	/** The retry policy of the enqueue beside the claimers, a patient application's. */
	readonly enqueueRetry: RetryPolicy
	/** How often the role sampler reads the claimers' backends, in milliseconds. */
	readonly roleSampleMs: number
	/** How often the lock sampler reads the claimers' borrows and SSI read locks, in milliseconds. */
	readonly lockSampleMs: number
}

/**
 * The connections the bench holds besides its holders, at its peak (the probe beside the first group's holders), each
 * drawn from the bench's budget: the substrate's admin, the two observers, the enqueuer's Db and the probing Db, one
 * backend each.
 */
const benchConnections = 5

/**
 * The connections one holder holds at its peak, each drawn from the bench's budget: its pool's session, and the session
 * that replaces one it retired while the retired one ends. A retired session goes back to pg's Pool with an error, which
 * ends it with a Terminate and opens the next ask's client at once (packages/grizzle/src/adapter/wire/session.ts), so for
 * one round trip the holder holds both backends. The bench retries transient failures, which retire sessions, so
 * every holder may be there at once.
 */
const holderConnections = ["its session", "the session replacing one it retired"].length

/**
 * The holders, as many as the bench's budget leaves beside the bench's own connections, each at its peak
 * (holderConnections). The SKIP LOCKED baseline runs as many owner sessions, after every holder's Db is closed.
 */
const holderCount = Math.floor((connectionsPerWorker - benchConnections) / holderConnections)

/** A lane a holder claims on: its work's kind and slot, and the resource its leases take seats of. */
interface Lane {
	readonly kind: "render" | "transcode"
	readonly slot: number
	readonly resource: "gpu" | "cpu"
}

const lane: Lane = { kind: "render", slot: 0, resource: "gpu" }
/** The lane of the dead workers' leases, which the reclaim case reclaims. */
const deadLane: Lane = { kind: "transcode", slot: 0, resource: "cpu" }
const now = 1_000_000n
/** A lease that does not expire during a load. */
const forever = 1_000_000_000_000n

/**
 * An enqueue beside the claimers that ended in a CallError neither a law's refusal nor transient, which fails the gate
 * with it.
 */
class EnqueueFailed extends Data.TaggedError("EnqueueFailed")<{ readonly error: CallError }> {
	override get message(): string {
		return `${this.error._tag}: ${this.error.message}`
	}
}

/**
 * A pick that ended in a CallError: the holder's operation records it as unavailable under this error's tag, as it records
 * an ApplyError under its own, and its message leads with the CallError's tag.
 */
class PickFailed extends Data.TaggedError("PickFailed")<{ readonly error: CallError }> {
	override get message(): string {
		return `${this.error._tag}: ${this.error.message}`
	}
}

/** The row pick returned: the item a holder claims next, at the epoch pick read it at, and its seat. */
interface Picked {
	readonly key: string
	readonly epoch: bigint
	readonly seat: number
}

/** A race a holder's claim lost, after which it picks again: its item stopped being claimable, or its seat was taken. */
type LostRace = "item" | "seat"

/**
 * What a holder's claim ended as (pickedClaim): the races its claims lost, in order, and the last claim it applied,
 * retried while transient by the gate's policy; none where pick found nothing claimable.
 */
interface HolderClaim {
	readonly lost: ReadonlyArray<LostRace>
	readonly claimed: Option.Option<Retried<ObservedApply>>
}

/** A claimed row of a claim's read-back. */
interface Claimed {
	readonly key: string
	readonly epoch: bigint
	readonly seat: number
}

/** The leases an observed claim made, by its read-back: none unless it was accepted. */
const leasedRows = (o: ObservedApply): ReadonlyArray<Claimed> =>
	o.value.kind === "accepted"
		? trusted<ReadonlyArray<Claimed>>(readBackRows(o.value.reads, "claimed"))
		: []

/** The leases a holder's claim made: its last claim's (leasedRows), none where it claimed nothing. */
const leasesOf = (c: HolderClaim): ReadonlyArray<Claimed> =>
	Option.match(c.claimed, { onNone: () => [], onSome: (r) => leasedRows(r.last) })

/**
 * The race an observed claim lost (LostRace): an unchanged claim lost its item, and one the Db's own laws refused by
 * Leased's candidate key on (resource, seat) alone, the law `seatLaw`, lost its seat; any other lost none.
 */
const lostRaceOf = (o: ObservedApply, seatLaw: LawId): Option.Option<LostRace> => {
	switch (o.value.kind) {
		case "no-change":
			return Option.some("item")
		case "invariant-rejected":
			return o.value.refused.kind !== "above" &&
				Arr.every(o.value.refused.laws, (refused) => refused.id === seatLaw)
				? Option.some("seat")
				: Option.none()
		case "accepted":
		case "outside-world":
		case "transient":
			return Option.none()
	}
}

type TextRow = readonly [text: string]
type ItemRow = readonly [key: string, epoch: string]
type JsonRow = readonly [json: unknown]

interface HolderStats {
	claims: Array<number>
	settles: Array<number>
	leased: number
	/** Claims whose pick found nothing claimable. */
	empty: number
	rejected: number
	/** Claims that lost a race, by the race, each followed by a pick again (pickedClaim). */
	lost: Map<LostRace, number>
	/** Claims whose every attempt the holder's retries allow ended in a TransientFailure. */
	transient: number
	/**
	 * Claims and settlements that failed without an outcome, by the ApplyError's tag: a session the Db could not acquire
	 * within its budget, or a lost connection. A load records them and goes on, so a saturated run still reports what it
	 * measured.
	 */
	unavailable: Map<string, number>
	/** Settlements of live leases, by their outcome's kind, and those that failed without one, by the ApplyError's tag. */
	settled: Map<ObservedValue["kind"], number>
	settleUnavailable: Map<string, number>
	/** Every accepted claim's lease, by its read-back. */
	claimed: Array<{ readonly key: string; readonly epoch: bigint }>
}

const newStats = (): HolderStats => ({
	claims: [],
	settles: [],
	leased: 0,
	empty: 0,
	rejected: 0,
	lost: new Map(),
	transient: 0,
	unavailable: new Map(),
	settled: new Map(),
	settleUnavailable: new Map(),
	claimed: []
})

const bump = <K>(counts: Map<K, number>, key: K): void => {
	counts.set(key, (counts.get(key) ?? 0) + 1)
}

const tally = <K extends string>(counts: ReadonlyMap<K, number>): string =>
	Formatter.format(Rec.fromEntries(counts))

const round2 = (x: number): number => Math.round(x * 100) / 100

/** A phase timed over `ms`, and a tail-latency measure over it: absent when nothing was timed. */
const phaseOf = (name: string, ms: ReadonlyArray<number>): Readonly<Record<string, Summary>> =>
	ms.length === 0 ? {} : { [name]: summarize(ms) }

const p95Of = (name: string, ms: ReadonlyArray<number>): Readonly<Record<string, number>> =>
	ms.length === 0 ? {} : { [name]: summarize(ms).p95 }

/**
 * The locks of the backends `who` selects that a write's isolation rests on, counted by kind and mode: each borrow, a
 * transaction-scoped advisory lock, exclusive or shared (write/borrow/lock.ts), and each SSI read lock (SIReadLock),
 * which no transaction takes at READ COMMITTED, where every grizzle write runs.
 */
const isolationLocksSql = (who: string): string =>
	"SELECT l.locktype::text, l.mode::text, pg_catalog.count(*)::text FROM pg_catalog.pg_locks AS l " +
	`WHERE (l.locktype = 'advisory'::text OR l.mode = 'SIReadLock'::text) AND l.database = (SELECT d.oid FROM pg_catalog.pg_database AS d WHERE d.datname = pg_catalog.current_database()) AND ${who} ` +
	"GROUP BY 1, 2 ORDER BY 1, 2"

type LockRow = readonly [locktype: string, mode: string, count: string]

/** Locks of one kind and mode a set of backends holds (isolationLocksSql). */
interface IsolationLocks {
	readonly locktype: string
	readonly mode: string
	readonly count: number
}

const isolationLocks = (
	rows: ReadonlyArray<ReadonlyArray<unknown>>
): ReadonlyArray<IsolationLocks> =>
	Arr.map(trusted<ReadonlyArray<LockRow>>(rows), ([locktype, mode, count]) => ({
		locktype,
		mode,
		count: Number(count)
	}))

/** The locks as `<locktype> <mode>` -> count, for the record. */
const lockCounts = (locks: ReadonlyArray<IsolationLocks>): Readonly<Record<string, number>> =>
	Rec.fromEntries(Arr.map(locks, (l) => [`${l.locktype} ${l.mode}`, l.count]))

/** Whether a claim's locks are its one borrow: one exclusive advisory lock, its item's unit, and no SSI read lock. */
const oneBorrow = (locks: ReadonlyArray<IsolationLocks>): boolean => {
	const [only, ...more] = locks
	return (
		only !== undefined &&
		more.length === 0 &&
		only.locktype === "advisory" &&
		only.mode === "ExclusiveLock" &&
		only.count === 1
	)
}

/**
 * One read of a stored relation in a plan: the node, the relation, and whether an index condition bounds it (an Index
 * Cond on an index scan, a Recheck Cond on a bitmap heap scan). A sequential scan, or an index scan with no condition,
 * reads the relation from one end.
 */
interface StoredRead {
	readonly statement: number
	readonly node: EstimatedNode
	readonly relation: string
	readonly bounded: boolean
}

const storedReads = (statement: number, plan: EstimatedNode): ReadonlyArray<StoredRead> =>
	planNodes(plan)
		.flatMap((n) =>
			Option.isSome(n.operation) || n.nodeType === "Bitmap Index Scan"
				? []
				: Arr.map(Option.toArray(n.relation), (relation) => ({
						statement,
						node: n,
						relation,
						bounded:
							((n.nodeType === "Index Scan" || n.nodeType === "Index Only Scan") &&
								Option.isSome(n.indexCond)) ||
							(n.nodeType === "Bitmap Heap Scan" && Option.isSome(n.recheckCond))
					}))
		)
		.toArray()

const showRead = (r: StoredRead): string =>
	`statement ${r.statement}: ${r.node.nodeType} on ${r.relation}${Option.match(r.node.index, { onNone: () => "", onSome: (index) => ` using ${index}` })}${r.bounded ? "" : " (unbounded)"}`

/**
 * The put of Work a claim program makes where Work is mutable, by its steps: one UPDATE in place. Work's UNIQUE (key,
 * standing), which the standings' arms reference, compares its whole primary key, so no update of one fact meets
 * it, and nothing else would make the put the pair.
 */
const putsWorkInPlace = (statements: ReadonlyArray<ObservedStatement>): boolean =>
	writtenInPlace(writesOf(statements, QueueWork.name))

/** No two accepted claims of one installation leased the same (key, epoch), and there was at least one. */
const distinctLeases = (
	claimed: ReadonlyArray<{ readonly key: string; readonly epoch: bigint }>
): boolean =>
	claimed.length > 0 &&
	new Set(Arr.map(claimed, (c) => `${c.key}\u0000${c.epoch}`)).size === claimed.length

/** Where a SKIP LOCKED claim's statement failed: at BEGIN, at a labelled statement, or at COMMIT. */
type BaselineStep =
	| { readonly kind: "begin" }
	| { readonly kind: "statement"; readonly label: string }
	| { readonly kind: "commit" }

interface BaselineFailure {
	readonly at: BaselineStep
	readonly error: SqlError
}

const baselineFailed = (f: BaselineFailure): Option.Option<FailedOutcome> => {
	switch (f.at.kind) {
		case "begin":
			return failedAt(f.error, "begin")
		case "commit":
			return failedAt(f.error, "commit")
		case "statement":
			return failedAtStatement(f.error, f.at.label)
	}
}

export default defineGate({
	name: "queue-claim",
	gates: ["queue"],
	title: "The queue claim at a reference load against a hand-written SKIP LOCKED claim",
	scope:
		"Holders on direct connections within the cluster's connection lease, each its own Db, claiming and settling on one lane of more " +
		"than a million pending items: claims/s, claim and settlement p95, retries by reason and label, with fresh and " +
		"fixed start keys, an enqueue beside the claimers, reclaim after worker loss, and the SKIP " +
		"LOCKED baseline.",
	phases: ["operationMs", "claimMs", "settleMs", "enqueueMs", "reclaimMs"],
	options: {
		full: {
			pending: 1_200_000,
			bound: { kind: "deadline", ms: 60_000 },
			enqueueBatch: 5000,
			dead: 64,
			retry: { times: 4, baseMs: 5 },
			enqueueRetry: { times: 10, baseMs: 10 },
			roleSampleMs: 20,
			lockSampleMs: 1000
		},
		quick: {
			pending: 3000,
			bound: { kind: "operations", n: 4 },
			enqueueBatch: 50,
			dead: 3,
			retry: { times: 4, baseMs: 5 },
			enqueueRetry: { times: 10, baseMs: 10 },
			roleSampleMs: 20,
			lockSampleMs: 1000
		}
	} satisfies { readonly full: Options; readonly quick: Options },
	run: ({ options }) =>
		Effect.gen(function* () {
			const s = yield* Substrate
			const seats = holderCount
			const loadOptions: LoadOptions = { bound: options.bound, sampler: { kind: "none" } }

			/**
			 * The lane: `pending` wanted render items in slot 0, `seats` gpu seats; `dead` transcode items and cpu seats for the
			 * reclaim case. The owner loads the lawful state in one transaction, its rows captured and judged at its COMMIT
			 * (ownerTransaction): the standing arms' foreign key is native and deferred, and holds only once each item's
			 * Wanted row is in beside it.
			 */
			const seed = <F>(fx: Fixture<F>) =>
				Effect.gen(function* () {
					const c = (rel: string, f: string) => fx.column(rel, f)
					const kind = (handle: string) => fx.handle("Kind", handle)
					const standing = (handle: string) => fx.handle("Standing", handle)
					const resource = (handle: string) => fx.handle("Resource", handle)
					const work = (from: number, n: number, k: string) =>
						`INSERT INTO ${fx.table("Work")} (${Arr.join(
							Arr.map(["key", "kind", "slot", "standing", "epoch", "enqueued"], (f) =>
								c("Work", f)
							),
							", "
						)}) ` +
						`SELECT ${digestOf("g")}, ${kind(k)}, 0, ${standing("wanted")}, 0, g FROM pg_catalog.generate_series(${from}, ${from + n - 1}) AS g`
					const wanted = (from: number, n: number) =>
						`INSERT INTO ${fx.table("Wanted")} (${Arr.join(
							Arr.map(["key", "due", "attempts"], (f) => c("Wanted", f)),
							", "
						)}) ` +
						`SELECT ${digestOf("g")}, 0, 0 FROM pg_catalog.generate_series(${from}, ${from + n - 1}) AS g`
					yield* ownerTransaction([
						work(1, options.pending, "render"),
						wanted(1, options.pending),
						work(options.pending + 1, options.dead, "transcode"),
						wanted(options.pending + 1, options.dead)
					])
					yield* fill(fx, "Seat", seats, { resource: resource("gpu"), seat: "(g - 1)::int4" })
					yield* fill(fx, "Seat", options.dead, {
						resource: resource("cpu"),
						seat: "(g - 1)::int4"
					})
					yield* settle(fx)
				})
			/**
			 * "The claim belongs to the application's workload, which justifies a seek index over Work's kind, slot, standing, and
			 * key for the start-key seek, in the form the shipped policy picks": each installation carries the access paths its
			 * claim and settlement request.
			 */
			const base = queueSchema("Queue")
			const fx = yield* installWrites(base, "benchqueue", {
				programs: { claim: claimOf(base), settle: settleOf(base) },
				writes: {},
				logins: (name) => {
					const named = queueBenchWorlds(queueSchema(name))
					return [named.workers, named.enqueuers, named.operators]
				}
			})
			const installedIndexes = (yield* lawObjects(fx)).indexes
			yield* seed(fx)
			const Q = queueSchema(fx.installed.declared)
			/** The worlds over the rebuilt schemas, which a Db opens. */
			const worlds = queueBenchWorlds(Q)
			const observer = yield* s.session({ ...ownerSession(), label: "m15c queue observer" })
			const lockObserver = yield* s.session({
				...ownerSession(),
				label: "m15c queue isolation-lock observer"
			})

			/** Leased's candidate key on (resource, seat), the law a claim of a taken seat is refused by. */
			const seatLaw = lawIdOf(Q, leaseSeat)
			interface Holder {
				readonly pick: (params: ParamMap) => Effect.Effect<Option.Option<Picked>, PickFailed>
				readonly claim: (params: ParamMap) => Effect.Effect<ObservedApply, ApplyError>
				readonly settle: (key: string, epoch: bigint) => Effect.Effect<ObservedApply, ApplyError>
			}
			/** pick served on `d`, its row read as a Picked (pick returns at most one). */
			const pickerOf = (d: OpenedDb) =>
				Effect.map(
					Effect.orDie(d.serve({ pick: pickOf(Q) })),
					(served) =>
						(params: ParamMap): Effect.Effect<Option.Option<Picked>, PickFailed> =>
							Effect.mapBoth(oneOf(readOnce(member(served, "pick"))({ params, facts: {} })), {
								onFailure: (error) => new PickFailed({ error }),
								onSuccess: (row) => Option.map(row, (r) => trusted<Picked>(r))
							})
				)
			/**
			 * Holder `h`'s claim on `on` from the start key `from` and seat `fromSeat` at `at`, leasing until `expires`, as the
			 * queue's holder runs it: pick the item it claims next and its seat, then claim that row, retried while transient
			 * by the gate's policy; a claim that lost a race to a commit the next pick sees (lostRaceOf) picks again.
			 */
			const pickedClaim = (
				h: Holder,
				on: Lane,
				from: string,
				fromSeat: number,
				at: bigint,
				expires: bigint
			): Effect.Effect<HolderClaim, ApplyError | PickFailed> => {
				const after = (
					lost: ReadonlyArray<LostRace>
				): Effect.Effect<HolderClaim, ApplyError | PickFailed> =>
					Effect.gen(function* () {
						const picked = yield* h.pick({
							kind: on.kind,
							slot: toSlot(on.slot),
							resource: on.resource,
							from: toDigest(from),
							fromSeat: toSeatNo(fromSeat),
							now: toInstant(at)
						})
						if (Option.isNone(picked)) {
							return { lost, claimed: Option.none() }
						}
						const claimed = yield* retried(
							() =>
								h.claim({
									key: toDigest(picked.value.key),
									epoch: picked.value.epoch,
									seat: toSeatNo(picked.value.seat),
									resource: on.resource,
									now: toInstant(at),
									expires: toInstant(expires)
								}),
							(o) => o.attempted.transient,
							options.retry
						)
						return yield* Option.match(lostRaceOf(claimed.last, seatLaw), {
							onNone: () => Effect.succeed<HolderClaim>({ lost, claimed: Option.some(claimed) }),
							onSome: (race) => after([...lost, race])
						})
					})
				return after([])
			}
			/**
			 * The holders of one installation, each its own Db on the substrate's route with pick served and the claim and the
			 * settlement compiled on it, and the claim program's statements, which every holder's program holds alike.
			 */
			const holdersOf = (
				open: () => Effect.Effect<OpenedDb, OpenError, Substrate | Scope.Scope>,
				claim: unknown,
				settlement: unknown
			) =>
				Effect.gen(function* () {
					const built = yield* Effect.forEach(
						Arr.map(indices(holderCount), (i) => i),
						() =>
							Effect.gen(function* () {
								const d = yield* open()
								const pick = yield* pickerOf(d)
								const c = yield* observedChange(d, claim, claimLabel, { kind: "none" })
								const st = yield* observedChange(d, settlement, claimLabel, { kind: "none" })
								const holder: Holder = {
									pick,
									claim: (p) => c.apply(p),
									settle: (key, epoch) => st.apply({ key, epoch, outcome: "succeeded" })
								}
								return { holder, statements: c.statements }
							})
					)
					const [first] = built
					if (first === undefined) {
						throw new GateSetupError({ what: "a load of no holder" })
					}
					return { holders: Arr.map(built, (b) => b.holder), claimStatements: first.statements }
				})
			type Start = "fresh" | "fixed"
			/**
			 * A claim loop: claim (pickedClaim), and settle what was leased. The operation's result is the last claim's, and
			 * where pick found nothing claimable, its read's, which committed its one statement.
			 */
			const claimLoad = (holders: ReadonlyArray<Holder>, start: Start, stats: HolderStats) => {
				const fixed = Arr.map(holders, () => randomDigest())
				/** The start key of holder `w`'s next claim: a fresh random one per claim, or the holder's own fixed one. */
				const startKey = (w: number): string => {
					if (start === "fresh") {
						return randomDigest()
					}
					const key = fixed[w]
					if (key === undefined) {
						throw new GateSetupError({ what: `no fixed start key for holder ${w}` })
					}
					return key
				}
				return runLoad(
					holders,
					(h, w) =>
						Effect.gen(function* () {
							const from = startKey(w)
							const t0 = performance.now()
							const attempt = yield* Effect.result(
								pickedClaim(h, lane, from, w % seats, now, forever)
							)
							stats.claims.push(performance.now() - t0)
							if (Result.isFailure(attempt)) {
								bump(stats.unavailable, attempt.failure._tag)
								const unavailable: OperationResult = {
									outcome: { kind: "rolledBack" },
									attempts: 1,
									retries: []
								}
								return unavailable
							}
							for (const race of attempt.success.lost) {
								bump(stats.lost, race)
							}
							if (Option.isNone(attempt.success.claimed)) {
								stats.empty += 1
								const empty: OperationResult = {
									outcome: { kind: "committed" },
									attempts: 1,
									retries: []
								}
								return empty
							}
							const retriedClaim = attempt.success.claimed.value
							const claimed = retriedClaim.last
							if (claimed.value.kind === "invariant-rejected") {
								stats.rejected += 1
							}
							if (claimed.value.kind === "transient") {
								stats.transient += 1
							}
							const rows = leasedRows(claimed)
							if (rows.length > 0) {
								stats.leased += 1
								for (const row of rows) {
									stats.claimed.push({ key: row.key, epoch: row.epoch })
									const t1 = performance.now()
									const settled = yield* Effect.result(
										retried(
											() => h.settle(row.key, row.epoch),
											(o) => o.attempted.transient,
											options.retry
										)
									)
									stats.settles.push(performance.now() - t1)
									if (Result.isSuccess(settled)) {
										bump(stats.settled, settled.success.last.value.kind)
									} else {
										bump(stats.settleUnavailable, settled.failure._tag)
									}
								}
							}
							const result: OperationResult = {
								outcome: claimed.attempted.outcome,
								attempts: retriedClaim.attempts,
								retries: retriedClaim.retries
							}
							return result
						}),
					loadOptions
				)
			}
			/**
			 * The workers' borrows and SSI read locks sampled every lockSampleMs during a run (isolationLocksSql): the most of
			 * each kind and mode, and the most in all, seen in one sample. Only the fresh run samples them.
			 */
			type LockSamples =
				| { readonly kind: "notSampled" }
				| {
						readonly kind: "sampled"
						readonly samples: number
						readonly max: Readonly<Record<string, number>>
						readonly maxTotal: number
				  }
			interface Run {
				readonly load: LoadMeasure
				readonly stats: HolderStats
				readonly role: RoleSamples
				readonly claimsPerSecond: number
				readonly isolationLocks: LockSamples
			}
			/** What runs alongside the claimers: nothing, or the enqueue loop, told when they are done by `claimersDone`. */
			type Beside =
				| { readonly kind: "none" }
				| {
						readonly kind: "alongside"
						readonly run: Effect.Effect<void, EnqueueFailed | SqlError>
				  }
			let claimersDone = false
			const measureRun = Effect.fn("measureRun")(function* (
				role: string,
				holders: ReadonlyArray<Holder>,
				start: Start,
				beside: Beside,
				sampleLocks: boolean
			) {
				const stats = newStats()
				claimersDone = false
				const lockMax = new Map<string, number>()
				let lockSamples = 0
				let lockMaxTotal = 0
				const lockSample = Effect.map(
					lockObserver.values(
						isolationLocksSql(
							`l.pid IN (SELECT a.pid FROM pg_catalog.pg_stat_activity AS a WHERE a.usename = '${role}'::name)`
						),
						[]
					),
					(rows) => {
						const locks = isolationLocks(rows)
						lockSamples += 1
						lockMaxTotal = Math.max(
							lockMaxTotal,
							Arr.reduce(locks, 0, (sum, l) => sum + l.count)
						)
						for (const l of locks) {
							const key = `${l.locktype} ${l.mode}`
							const prior = lockMax.get(key)
							lockMax.set(key, prior === undefined ? l.count : Math.max(prior, l.count))
						}
					}
				)
				const lockFiber = sampleLocks
					? yield* Effect.forkChild(
							Effect.forever(
								Effect.andThen(Effect.sleep(Duration.millis(options.lockSampleMs)), lockSample)
							)
						)
					: undefined
				const claimers = Effect.ensuring(
					claimLoad(holders, start, stats),
					Effect.sync(() => {
						claimersDone = true
					})
				)
				const sampled = yield* sampleRole(
					observer,
					role,
					options.roleSampleMs,
					beside.kind === "none"
						? claimers
						: Effect.map(
								Effect.all([claimers, beside.run], { concurrency: "unbounded" }),
								([load]) => load
							)
				)
				if (lockFiber !== undefined) {
					yield* Fiber.interrupt(lockFiber)
				}
				const load = sampled.value
				const run: Run = {
					load,
					stats,
					role: sampled.role,
					claimsPerSecond: round2((stats.leased / load.wallMs) * 1000),
					isolationLocks: sampleLocks
						? {
								kind: "sampled",
								samples: lockSamples,
								max: Rec.fromEntries(lockMax),
								maxTotal: lockMaxTotal
							}
						: { kind: "notSampled" }
				}
				return run
			})

			/** The worker's login role: what pg_stat_activity names a worker's session by. */
			const worker = fx.installed.as(worlds.workers).role
			/** Each group of holders is its own scope, so one group's connections are open at a time. */
			const groupA = yield* Effect.scoped(
				Effect.gen(function* () {
					const { holders, claimStatements } = yield* holdersOf(
						() => openDb(fx, worlds.workers.roles.worker),
						claimOf(Q),
						settleOf(Q)
					)
					const fresh = yield* measureRun(worker, holders, "fresh", { kind: "none" }, true)
					const fixed = yield* measureRun(worker, holders, "fixed", { kind: "none" }, false)

					/**
					 * Large enqueues beside the claimers: one enqueuer applies batches of new items until the claimers finish,
					 * through the enqueue its Db serves, whose array members take each batch's items.
					 */
					const enqueuer = yield* openDb(fx, worlds.enqueuers.roles.enqueuer)
					const enqueues = yield* Effect.orDie(
						enqueuer.serve({
							enqueue: ChangeSet.empty(Q).insert(QueueWork, []).insert(Wanted, [])
						})
					)
					const enqueue = member(enqueues, "enqueue")
					const enqueueMs: Array<number> = []
					let nextItem = options.pending + options.dead + 1
					const enqueueBatch = Effect.gen(function* () {
						const from = nextItem
						nextItem += options.enqueueBatch
						const keys = Arr.map(indices(options.enqueueBatch), (i) => `${from + i}`)
						const rows = yield* s.admin.queryValues(
							`SELECT ${digestOf("x")} FROM pg_catalog.unnest($1::int8[]) AS x`,
							[`{${Arr.join(keys, ",")}}`]
						)
						const digests = trusted<ReadonlyArray<TextRow>>(rows)
						const facts = Arr.map(digests, ([key], i) => ({ key: toDigest(key), i }))
						const items = {
							insert: {
								[QueueWork.name]: Arr.map(facts, (f) => ({
									key: f.key,
									kind: "render" as const,
									slot: toSlot(0),
									standing: "wanted" as const,
									epoch: 0n,
									enqueued: toInstant(BigInt(from + f.i))
								})),
								[Wanted.name]: Arr.map(facts, (f) => ({
									key: f.key,
									due: toInstant(0n),
									attempts: 0
								}))
							}
						}
						const t = performance.now()
						/**
						 * Beside the claimers an enqueue can meet one of their commits: a transient CallError, which the enqueuer
						 * retries as a patient application does, by the gate's enqueueRetry policy. An enqueue whose every attempt
						 * failed is tallied as `transient`, one a law refused by its refusal's kind, and any other CallError fails the
						 * gate (EnqueueFailed).
						 */
						const outcome = yield* writeAnswerOf(
							writeOnce(enqueue)({ params: {}, facts: items })
						).pipe(
							Effect.retry({
								times: options.enqueueRetry.times,
								schedule: backoffOf(options.enqueueRetry),
								while: (e) => e._tag === "transient"
							}),
							Effect.catchTag("transient", () => Effect.succeed({ _tag: "transient" } as const)),
							Effect.mapError((error) => new EnqueueFailed({ error }))
						)
						enqueueMs.push(performance.now() - t)
						return outcome
					})
					const enqueueOutcomes = new Map<string, number>()
					const enqueueLoop = Effect.whileLoop({
						while: () => !claimersDone,
						body: () => enqueueBatch,
						step: (outcome) => {
							bump(enqueueOutcomes, outcome._tag)
						}
					})
					const beside = yield* measureRun(
						worker,
						holders,
						"fresh",
						{ kind: "alongside", run: enqueueLoop },
						false
					)
					bump(enqueueOutcomes, (yield* enqueueBatch)._tag)

					/**
					 * One claim's footprint at READ COMMITTED. With `live` leases held and not settled (as `live` holders would hold
					 * them mid-load), one more claim on a Db of its own reads, just before its COMMIT and inside its transaction, the
					 * locks its isolation rests on (isolationLocksSql: its borrows, and any SSI read lock), and the generic plan of
					 * every statement it ran (EXPLAIN GENERIC_PLAN, each under a
					 * savepoint, after the lock reading; a statement executed with its values may plan otherwise for its first five
					 * executions, plan_cache_mode auto); then every lease is settled.
					 */
					const probeDb = yield* openDb(fx, worlds.workers.roles.worker)
					const probePick = yield* pickerOf(probeDb)
					const plainClaim = yield* observedChange(probeDb, claimOf(Q), claimLabel, {
						kind: "none"
					})
					const probeSettle = yield* observedChange(probeDb, settleOf(Q), claimLabel, {
						kind: "none"
					})
					/**
					 * The claim's statements, which the probed claim's program holds alike: a carrier's fill runs as it is.
					 */
					const explained = Arr.flatMap(plainClaim.statements, (statement, i) =>
						statement.label.kind === "carrier" ? [] : [{ number: i + 1, sql: statement.sql }]
					)
					const footprint: {
						locks: ReadonlyArray<IsolationLocks>
						plans: Array<string>
						reads: Array<StoredRead>
					} = { locks: [], plans: [], reads: [] }
					const probe: BeforeCommit = {
						kind: "probe",
						run: (session) =>
							Effect.gen(function* () {
								const rows = yield* session.rows(
									isolationLocksSql("l.pid = pg_catalog.pg_backend_pid()"),
									[]
								)
								footprint.locks = isolationLocks(rows)
								footprint.plans = []
								footprint.reads = []
								yield* session.rows(
									"CREATE OR REPLACE FUNCTION pg_temp.grizzle_bench_explain(q text) RETURNS SETOF text LANGUAGE plpgsql AS $f$ BEGIN RETURN QUERY EXECUTE 'EXPLAIN (GENERIC_PLAN, COSTS OFF) ' || q; END $f$",
									[]
								)
								yield* session.rows(
									"CREATE OR REPLACE FUNCTION pg_temp.grizzle_bench_explain_json(q text) RETURNS SETOF json LANGUAGE plpgsql AS $f$ BEGIN RETURN QUERY EXECUTE 'EXPLAIN (GENERIC_PLAN, FORMAT JSON) ' || q; END $f$",
									[]
								)
								for (const statement of explained) {
									yield* session.rows("SAVEPOINT grizzle_bench_probe", [])
									const plan = yield* Effect.result(
										session.rows("SELECT pg_temp.grizzle_bench_explain($1::text)", [statement.sql])
									)
									if (Result.isSuccess(plan)) {
										footprint.plans.push(
											`-- statement ${statement.number}\n${Arr.join(
												Arr.map(trusted<ReadonlyArray<TextRow>>(plan.success), ([line]) => line),
												"\n"
											)}`
										)
										/** The same generic plan as JSON, for the reads of stored relations it makes. */
										const rows = yield* session.rows(
											"SELECT pg_temp.grizzle_bench_explain_json($1::text)",
											[statement.sql]
										)
										const [json] = trusted<JsonRow>(oneRow(rows))
										const tree = parsePlanTree(json)
										if (Result.isFailure(tree)) {
											return yield* Effect.die(tree.failure)
										}
										appendAll(footprint.reads, storedReads(statement.number, tree.success))
										yield* session.rows("RELEASE SAVEPOINT grizzle_bench_probe", [])
									} else {
										const f = plan.failure
										footprint.plans.push(
											`-- statement ${statement.number}: EXPLAIN failed: ${f._tag === "ServerError" ? `${f.sqlstate}${f.detail === undefined ? "" : ` ${f.detail}`}` : f._tag}`
										)
										yield* session.rows("ROLLBACK TO SAVEPOINT grizzle_bench_probe", [])
									}
								}
							})
					}
					const probedClaim = yield* observedChange(probeDb, claimOf(Q), claimLabel, probe)
					const live = Math.max(1, Math.floor(seats / 2))
					const settleProbed = (key: string, epoch: bigint) =>
						probeSettle.apply({ key, epoch, outcome: "succeeded" })
					const plainHolder: Holder = {
						pick: probePick,
						claim: (p) => plainClaim.apply(p),
						settle: settleProbed
					}
					const probedHolder: Holder = { ...plainHolder, claim: (p) => probedClaim.apply(p) }
					const held: Array<{ readonly key: string; readonly epoch: bigint }> = []
					for (let i = 0; i < live; i++) {
						const claimed = yield* pickedClaim(
							plainHolder,
							lane,
							randomDigest(),
							i % seats,
							now,
							forever
						)
						appendAll(held, leasesOf(claimed))
					}
					const probed = yield* pickedClaim(
						probedHolder,
						lane,
						randomDigest(),
						live % seats,
						now,
						forever
					)
					appendAll(held, leasesOf(probed))
					for (const h of held) {
						yield* settleProbed(h.key, h.epoch)
					}
					const claimFootprint = {
						live,
						held: held.length,
						probeOutcome: Option.match(probed.claimed, {
							onNone: () => "nothing claimable",
							onSome: (r) => r.last.value.kind
						}),
						probeTransient: Option.match(probed.claimed, {
							onNone: () => undefined,
							onSome: (r) => r.last.attempted.transient
						}),
						locks: footprint.locks,
						plans: footprint.plans,
						reads: footprint.reads,
						settleStatements: probeSettle.statements
					}

					/**
					 * Reclaim after worker loss: dead workers lease transcode items with leases already expired, never settle; a live
					 * claimer reclaims each in its own seat with the next epoch, and the dead worker's late settlement is no-change.
					 */
					const [reclaimer] = holders
					if (reclaimer === undefined) {
						throw new GateSetupError({ what: "no holder" })
					}
					const deadLeases: Array<{
						readonly key: string
						readonly epoch: bigint
						readonly seat: number
					}> = []
					for (let i = 0; i < options.dead; i++) {
						const leased = yield* pickedClaim(reclaimer, deadLane, Str.repeat(64)("0"), 0, now, now)
						appendAll(deadLeases, leasesOf(leased))
					}
					const reclaimMs: Array<number> = []
					const reclaimed: Array<{
						readonly key: string
						readonly epoch: bigint
						readonly seat: number
					}> = []
					const lateSettles: Array<string> = []
					for (const lease of deadLeases) {
						const t = performance.now()
						const o = yield* pickedClaim(reclaimer, deadLane, lease.key, 0, now + 10n, forever)
						reclaimMs.push(performance.now() - t)
						appendAll(reclaimed, leasesOf(o))
						lateSettles.push((yield* reclaimer.settle(lease.key, lease.epoch)).value.kind)
					}
					const reclaimOk =
						deadLeases.length === options.dead &&
						reclaimed.length === deadLeases.length &&
						Arr.every(deadLeases, (d) =>
							Arr.some(
								reclaimed,
								(r) => r.key === d.key && r.epoch === d.epoch + 1n && r.seat === d.seat
							)
						)
					return {
						fresh,
						fixed,
						beside,
						claimStatements,
						claimFootprint,
						enqueueMs,
						enqueueOutcomes,
						deadLeases,
						reclaimed,
						reclaimMs,
						lateSettles,
						reclaimOk
					}
				})
			)
			const {
				fresh,
				fixed,
				beside,
				claimStatements,
				claimFootprint,
				enqueueMs,
				enqueueOutcomes,
				deadLeases,
				reclaimed,
				reclaimMs,
				lateSettles,
				reclaimOk
			} = groupA

			/** The hand-written SKIP LOCKED claim on the same schema, as the owner. */
			const c = (rel: string, f: string) => fx.column(rel, f)
			const W = fx.table("Work")
			const kind = (handle: string) => fx.handle("Kind", handle)
			const standing = (handle: string) => fx.handle("Standing", handle)
			const resource = (handle: string) => fx.handle("Resource", handle)
			const baselineStats = newStats()
			const pick = (side: ">=" | "<") =>
				`SELECT w.${c("Work", "key")}::text, w.${c("Work", "epoch")}::text FROM ${W} AS w WHERE w.${c("Work", "kind")} = ${kind("render")} AND w.${c("Work", "slot")} = 0 AND w.${c("Work", "standing")} = ${standing("wanted")} AND w.${c("Work", "key")} ${side} $1::text ` +
				`AND EXISTS (SELECT 1 FROM ${fx.table("Wanted")} AS x WHERE x.${c("Wanted", "key")} = w.${c("Work", "key")} AND x.${c("Wanted", "due")} <= ${now}) ORDER BY w.${c("Work", "key")} LIMIT 1 FOR UPDATE OF w SKIP LOCKED`
			const seat = (side: ">=" | "<") =>
				`SELECT s.${c("Seat", "seat")}::text FROM ${fx.table("Seat")} AS s WHERE s.${c("Seat", "resource")} = ${resource("gpu")} AND s.${c("Seat", "seat")} ${side} $1::int4 ` +
				`AND NOT EXISTS (SELECT 1 FROM ${fx.table("Leased")} AS l WHERE l.${c("Leased", "resource")} = s.${c("Seat", "resource")} AND l.${c("Leased", "seat")} = s.${c("Seat", "seat")}) ORDER BY s.${c("Seat", "seat")} LIMIT 1 FOR UPDATE OF s SKIP LOCKED`
			const baselineOp = (session: RawSession, w: number): Effect.Effect<OperationResult> => {
				const step = (at: BaselineStep, sql: string, params: ReadonlyArray<string>) =>
					Effect.mapError(session.values(sql, params), (error): BaselineFailure => ({ at, error }))
				const statement = (label: string, sql: string, params: ReadonlyArray<string>) =>
					step({ kind: "statement", label }, sql, params)
				const begin = step({ kind: "begin" }, beginReadCommitted, [])
				const commit = step({ kind: "commit" }, "COMMIT", [])
				/** The first unlocked row at or after `from`, then below it. */
				const wrapped = (label: string, sql: (side: ">=" | "<") => string, from: string) =>
					Effect.gen(function* () {
						const above = yield* statement(label, sql(">="), [from])
						return above.length > 0 ? above : yield* statement(label, sql("<"), [from])
					})
				const attempt = Effect.gen(function* () {
					const t0 = performance.now()
					yield* begin
					const itemRows = yield* wrapped("pick item", pick, randomDigest())
					const seatRows = yield* wrapped("pick seat", seat, String(w % seats))
					const [item] = trusted<ReadonlyArray<ItemRow>>(itemRows)
					const [free] = trusted<ReadonlyArray<TextRow>>(seatRows)
					if (item === undefined || free === undefined) {
						yield* Effect.orDie(session.values("ROLLBACK", []))
						baselineStats.empty += 1
						baselineStats.claims.push(performance.now() - t0)
						const empty: Outcome = { kind: "rolledBack" }
						return empty
					}
					const [key, current] = item
					const epoch = BigInt(current) + 1n
					yield* statement(
						"lease item",
						`UPDATE ${W} SET ${c("Work", "standing")} = ${standing("leased")}, ${c("Work", "epoch")} = ${epoch} WHERE ${c("Work", "key")} = $1::text`,
						[key]
					)
					yield* statement(
						"delete wanted",
						`DELETE FROM ${fx.table("Wanted")} WHERE ${c("Wanted", "key")} = $1::text`,
						[key]
					)
					yield* statement(
						"insert lease",
						`INSERT INTO ${fx.table("Leased")} (${Arr.join(
							Arr.map(["key", "resource", "seat", "epoch", "expires"], (f) => c("Leased", f)),
							", "
						)}) VALUES ($1::text, ${resource("gpu")}, $2::int4, ${epoch}, ${forever})`,
						[key, free[0]]
					)
					yield* commit
					baselineStats.claims.push(performance.now() - t0)
					baselineStats.leased += 1
					const t1 = performance.now()
					yield* begin
					yield* statement(
						"delete lease",
						`DELETE FROM ${fx.table("Leased")} WHERE ${c("Leased", "key")} = $1::text AND ${c("Leased", "epoch")} = ${epoch}`,
						[key]
					)
					yield* statement(
						"insert done",
						`INSERT INTO ${fx.table("Done")} (${c("Done", "key")}, ${c("Done", "outcome")}) VALUES ($1::text, ${fx.handle("Outcome", "succeeded")})`,
						[key]
					)
					yield* statement(
						"settle item",
						`UPDATE ${W} SET ${c("Work", "standing")} = ${standing("done")} WHERE ${c("Work", "key")} = $1::text`,
						[key]
					)
					yield* commit
					baselineStats.settles.push(performance.now() - t1)
					const committed: Outcome = { kind: "committed" }
					return committed
				}).pipe(
					Effect.catch((failure: BaselineFailure) =>
						Option.match(baselineFailed(failure), {
							onNone: () => Effect.die(failure.error),
							onSome: (failed) => Effect.as(Effect.orDie(session.values("ROLLBACK", [])), failed)
						})
					)
				)
				return withRetries(
					() => Effect.map(attempt, (outcome) => sqlAttempted(outcome, { label: () => undefined })),
					options.retry
				)
			}
			const baselineSampled = yield* Effect.scoped(
				Effect.gen(function* () {
					const baselineSessions = yield* Effect.forEach(
						Arr.map(indices(holderCount), (i) => i),
						(i) => s.session({ ...ownerSession(), label: `m15c queue skip locked ${i}` })
					)
					return yield* sampleRole(
						observer,
						s.owner.role,
						options.roleSampleMs,
						runLoad(baselineSessions, (session, w) => baselineOp(session, w), loadOptions)
					)
				})
			)
			const baseline = baselineSampled.value

			const retryRate = (l: LoadMeasure) => round2(l.retries.total / Math.max(1, l.operations))
			const loadParameters = { holders: holderCount, bound: options.bound }
			const runCase = (name: string, run: Run, workload: string): CaseRecord<"queue"> => ({
				name,
				gates: ["queue"],
				conditions: {
					workload,
					schemaState: loadedByOwner,
					dataDistribution: `${options.pending} pending render items in slot 0 (keys are SHA-256 digests, uniform), ${seats} gpu seats`,
					parameters: loadParameters,
					resultSemantics: "every claim leases one item or finds none; every lease is settled done",
					cacheState: "warm: each holder's Db compiled its claim and settlement before the load"
				},
				phases: {
					...phaseOf("claimMs", run.stats.claims),
					...phaseOf("settleMs", run.stats.settles)
				},
				variants: [],
				comparisons: [],
				transactions: {},
				loads: { holders: run.load },
				measures: {
					claimsPerSecond: run.claimsPerSecond,
					...p95Of("claimP95Ms", run.stats.claims),
					...p95Of("settleP95Ms", run.stats.settles),
					retryRate: retryRate(run.load),
					retriesByReason: Formatter.format(run.load.retries.byReason),
					retriesByLabel: Formatter.format(run.load.retries.byLabel),
					leased: run.stats.leased,
					leasedPerHolder: round2(run.stats.leased / holderCount),
					empty: run.stats.empty,
					rejected: run.stats.rejected,
					lostRaces: tally(run.stats.lost),
					transient: run.stats.transient,
					unavailableByReason: tally(run.stats.unavailable),
					settlements: tally(run.stats.settled),
					settlementsUnavailable: tally(run.stats.settleUnavailable),
					serverWidthMax: run.role.backends.max,
					activeBackends: run.role.active,
					lockWaitSessionMs: run.role.lockWaitSessionMs,
					...(run.isolationLocks.kind === "notSampled"
						? {}
						: {
								isolationLockSamples: run.isolationLocks.samples,
								isolationLocksMaxTotal: run.isolationLocks.maxTotal,
								isolationLocksMax: Formatter.format(run.isolationLocks.max)
							})
				}
			})
			const besideCase = runCase(
				"an enqueue beside the claimers",
				beside,
				`fresh random start keys while one enqueuer applies batches of ${options.enqueueBatch} new items`
			)
			const cases: Array<CaseRecord<"queue">> = [
				runCase(
					"fresh random start keys, mutable Work",
					fresh,
					"each holder claims from a fresh random key per claim, then settles"
				),
				runCase(
					"fixed start keys, mutable Work",
					fixed,
					"each holder claims from its own fixed random key, then settles"
				),
				{
					...besideCase,
					phases: { ...besideCase.phases, ...phaseOf("enqueueMs", enqueueMs) },
					measures: { ...besideCase.measures, enqueueOutcomes: tally(enqueueOutcomes) }
				},
				{
					name: "reclaim after worker loss",
					gates: ["queue"],
					conditions: {
						workload: `${options.dead} transcode items leased on cpu with leases already expired and never settled; a live holder reclaims each, then the dead worker settles late`,
						schemaState: loadedByOwner,
						dataDistribution: `${options.dead} transcode items, ${options.dead} cpu seats`,
						parameters: {},
						resultSemantics:
							"each reclaim takes the next epoch in the dead lease's seat; each late settlement is no-change",
						cacheState: "warm: each holder's Db compiled its claim and settlement before the load"
					},
					phases: phaseOf("reclaimMs", reclaimMs),
					variants: [],
					comparisons: [],
					transactions: {},
					loads: {},
					measures: {
						deadLeases: deadLeases.length,
						reclaimed: reclaimed.length,
						lateSettlements: Arr.join(lateSettles, ", "),
						claimStatements: Arr.join(
							Arr.map(claimStatements, (x) => labelText(x.label)),
							", "
						)
					}
				},
				{
					name: "one claim's statements and isolation locks",
					gates: ["queue"],
					conditions: {
						workload: `with ${claimFootprint.live} leases held and not settled, one more claim on a Db of its own reads its own borrows and SSI read locks just before its COMMIT, and EXPLAIN (GENERIC_PLAN) of each statement it ran; then every lease is settled`,
						schemaState: loadedByOwner,
						dataDistribution: `the mutable installation after its loads; ${seats} gpu seats`,
						parameters: {},
						resultSemantics:
							"information for the transient failure analysis: the claim's SQL, its plans, and the locks its isolation rests on",
						cacheState: "warm: the probing Db compiled its claim before the probe"
					},
					phases: {},
					variants: [],
					comparisons: [],
					transactions: {},
					loads: {},
					measures: {
						held: claimFootprint.held,
						probeOutcome: claimFootprint.probeOutcome,
						...(claimFootprint.probeTransient === undefined
							? {}
							: { probeTransient: claimFootprint.probeTransient.reason }),
						indexes: Arr.join(installedIndexes, "\n"),
						isolationLocks: Formatter.format(lockCounts(claimFootprint.locks)),
						claimPlans: Arr.join(claimFootprint.plans, "\n"),
						claimSql: Arr.join(
							Arr.map(claimStatements, (x, i) => `-- statement ${i + 1}\n${x.sql}`),
							"\n"
						),
						settleSql: Arr.join(
							Arr.map(claimFootprint.settleStatements, (x, i) => `-- statement ${i + 1}\n${x.sql}`),
							"\n"
						)
					}
				},
				{
					name: "the hand-written SKIP LOCKED claim",
					gates: ["queue"],
					conditions: {
						workload:
							"each holder claims the first unlocked wanted item from a fresh random key and the first unlocked free seat from its own, with FOR UPDATE SKIP LOCKED, then settles",
						schemaState: loadedByOwner,
						dataDistribution: `the same installation after the grizzle loads; ${seats} gpu seats`,
						parameters: loadParameters,
						resultSemantics: "every claim leases one item or finds none; the laws hold at COMMIT",
						cacheState: "warm sessions; each holder's operations run back to back"
					},
					phases: {
						...phaseOf("claimMs", baselineStats.claims),
						...phaseOf("settleMs", baselineStats.settles)
					},
					variants: [],
					comparisons: [],
					transactions: {},
					loads: { holders: baseline },
					measures: {
						claimsPerSecond: round2((baselineStats.leased / baseline.wallMs) * 1000),
						...p95Of("claimP95Ms", baselineStats.claims),
						retryRate: retryRate(baseline),
						leased: baselineStats.leased,
						empty: baselineStats.empty,
						serverWidthMax: baselineSampled.role.backends.max
					}
				}
			]
			const runs = [fresh, fixed, beside]
			const workRelation = fx.relationName("Work")
			const wantedRelation = fx.relationName("Wanted")
			const keyed = Arr.filter(
				claimFootprint.reads,
				(r) => r.relation === workRelation || r.relation === wantedRelation
			)
			/** The reads of Wanted in the generic plan of the claim's deletion of Wanted, a statement numbered from one. */
			const wantedDeletions = writesOf(claimStatements, Wanted.name)
			const deletionReads = Arr.filter(
				claimFootprint.reads,
				(r) =>
					r.relation === wantedRelation &&
					Arr.some(wantedDeletions, (w) => w.position + 1 === r.statement)
			)
			const locks = claimFootprint.locks
			/** The accepted claims of the runs, by their read-backs. */
			const leases = Arr.flatMap(runs, (r) => r.stats.claimed)

			const queue: VerdictInput = {
				checks: [
					mechanism(
						"the claim's put of Work is one UPDATE in place",
						putsWorkInPlace(claimStatements),
						Arr.join(Arr.map(writesOf(claimStatements, QueueWork.name), labelText), ", ")
					),
					mechanism(
						"every claim ends accepted or with nothing claimable: none is refused by a law but a lost seat, which its holder picks again after",
						Arr.every(runs, (r) => r.stats.rejected === 0),
						Arr.join(
							Arr.map(runs, (r) => String(r.stats.rejected)),
							", "
						)
					),
					mechanism(
						"no settlement of a live lease is invariant-rejected or no-change",
						Arr.every(
							runs,
							(r) => !r.stats.settled.has("invariant-rejected") && !r.stats.settled.has("no-change")
						),
						Arr.join(
							Arr.map(runs, (r) => tally(r.stats.settled)),
							" "
						)
					),
					mechanism(
						"reclaim after worker loss: the next epoch in the dead lease's seat, and the late settlement is no-change",
						reclaimOk && Arr.every(lateSettles, (k) => k === "no-change"),
						Formatter.format({ dead: deadLeases.length, reclaimed: reclaimed.length, lateSettles })
					),
					mechanism(
						"one claim's every read of Work and Wanted in its generic plans is an index scan with an index condition: key seeks and key joins, no sequential or unbounded scan",
						keyed.length > 0 && Arr.every(keyed, (r) => r.bounded),
						Arr.join(Arr.map(keyed, showRead), "; ")
					),
					mechanism(
						"the claim's deletion of Wanted reads Wanted once in its generic plan, by an index condition: one probe per claim",
						wantedDeletions.length === 1 &&
							deletionReads.length === 1 &&
							Arr.every(deletionReads, (r) => r.bounded),
						Arr.join(Arr.map(deletionReads, showRead), "; ")
					),
					mechanism(
						"one claim borrows its item's unit and takes no SSI read lock: before its COMMIT it holds one exclusive advisory lock and no SIReadLock",
						oneBorrow(locks),
						Formatter.format(lockCounts(locks))
					),
					equivalence(
						"no two accepted claims leased the same (key, epoch)",
						distinctLeases(leases),
						`${leases.length} leases`
					)
				]
			}
			return { cases, verdicts: { queue } }
		})
})
