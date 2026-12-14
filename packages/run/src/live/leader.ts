/**
 * The installation's live leader: one long-lived direct connection in replication mode that streams the
 * installation's logical replication slot (pgoutput, protocol 1) over pg's COPY BOTH (pg-copy-streams) and decodes
 * each transaction (live/pgoutput.ts), and one ordinary connection, its gate, on which it reads `pg_current_snapshot()`.
 *
 * The handoff a watch relies on (run.ts watch) is one invariant, `published => shown`: the leader hands a decoded
 * transaction to the watches (Hub) only once a snapshot read after its Commit was decoded shows it (Gate), so every
 * snapshot taken after the hand-over shows it too. A transaction arrives once its COMMIT record is flushed, before it
 * leaves the proc array (xact.c RecordTransactionCommit, then ProcArrayEndTransaction; under synchronous replication
 * the wait for the standby lies between the two), so a transaction may be streamed long before any snapshot shows it;
 * a watch that subscribed after such a hand-over and read its snapshot before the transaction became visible would
 * never hear of it. With the gate, a watch subscribes, then reads: a transaction its snapshot does not show was not
 * handed over before it subscribed, so it is handed to it after; the watch discards nothing, so no visibility
 * decision is made twice and none by a watch.
 *
 * A fresh slot streams only what commits after its consistent point; the snapshot CREATE_REPLICATION_SLOT exports
 * shows everything before it, transactions still leaving the proc array among them (as PostgreSQL 19 does when a
 * commit lands between snapbuild's last wait and its consistent point). So a slot is armed (arm) before it stands: it
 * stands only once an ordinary snapshot covers that exported one (covers), and no watch subscribes before it stands. A
 * slot that already stands was confirmed only up to what this or an earlier leader handed over, so nothing before its
 * position is unshown.
 *
 * Only once the hand-over is done is the transaction's end position confirmed to the server; a keepalive's position is
 * confirmed when nothing decoded waits at the gate and no transaction is open, so the slot never forgets a change no
 * watch was told of. A transaction the gate holds is read again at once, read after read, until a read shows it: it
 * holds a COMMIT already flushed, so it leaves the proc array by its own completion (microseconds), or when its
 * synchronous standby answers; no message of the stream need follow (a quiet database sends a keepalive only each half
 * wal_sender_timeout). PostgreSQL 19 offers a login without pg_read_all_stats no way to wait on another transaction's
 * end, nor to tell a commit held for a standby from one completing (pg_stat_activity's wait_event,
 * pgstatfuncs.c HAS_PGSTAT_PERMISSIONS; XactLockTableWait reached only by row locks, index inserts, DDL and slot
 * creation), so while a standby holds a commit the gate reads at its round-trip rate.
 *
 * A walsender takes simple queries alone, so the slot and the publication are named in the command's text: both are
 * the compiler's identifiers (Login.live), checked to be plain lower-case identifiers before they are printed.
 */
import { regex } from "arkregex"
import {
	Array as Arr,
	Cause,
	Context,
	Data,
	Deferred,
	Effect,
	Layer,
	Queue,
	Result,
	type Scope
} from "effect"
import * as Pg from "pg"
import { both as copyBoth } from "pg-copy-streams"
import {
	covers,
	type Decoded,
	Hub,
	type Interest,
	type Invalidation,
	placement,
	sift,
	type Snapshot,
	snapshotOf,
	type Transcript,
	transcribe
} from "#run/live/handoff.ts"
import { decodeMessage, type Message, standbyStatus, streamMessageOf } from "#run/live/pgoutput.ts"
import type { Login } from "#run/program.ts"

/**
 * pg-copy-streams' `both`, the COPY BOTH query a replication stream runs on, which @types/pg-copy-streams (written for
 * its first major version) does not declare: a duplex stream that is a pg Submittable.
 */
declare module "pg-copy-streams" {
	interface CopyBothOptions {
		/** One `data` chunk per CopyData message, the replication protocol's framing. */
		readonly alignOnCopyDataFrame: boolean
	}
	/** The duplex the leader reads CopyData from and writes Standby Status Updates to (the members it uses). */
	class CopyBothQueryStream implements Pg.Submittable {
		submit(connection: unknown): void
		on(event: "data" | "error" | "end", listener: (value: never) => void): this
		write(chunk: Uint8Array): boolean
		destroy(): this
	}
	function both(text: string, options: CopyBothOptions): CopyBothQueryStream
}

/** The leader ended: its connection, its slot, its gate, or a message it could not read. Every watch ends with it. */
export class LeaderFailed extends Data.TaggedError("LeaderFailed")<{ readonly reason: string }> {}

/** What a watch takes from the live leader: a subscription, once the leader can account for every commit after it. */
export interface Live {
	/**
	 * Subscribes `interest` for the scope's life: every transaction handed over after this returns reaches the
	 * subscription's `next` as an invalidation of the keys it changed. Fails once the leader has ended.
	 */
	readonly subscribe: (
		interest: Interest
	) => Effect.Effect<
		{ readonly next: Effect.Effect<Invalidation, LeaderFailed> },
		LeaderFailed,
		Scope.Scope
	>
}

/** The process's live leader, which every watch of the process subscribes to. */
export class LiveDb extends Context.Service<LiveDb, Live>()(
	"@bjornpagen/grizzle-run/live/leader/LiveDb"
) {}

/**
 * The clock a status update states: PostgreSQL reads it only for its replication-lag statistics, never to decide what
 * the slot keeps, so the leader states PostgreSQL's epoch rather than read a wall clock outside Effect's.
 */
const sentAt = 0n

const plainIdentifier = regex("^[a-z0-9_]+$")

/** An exported snapshot's name as snapmgr.c ExportSnapshot writes it: hex words joined by dashes. */
const exportedName = regex("^[0-9A-F]+(?:-[0-9A-F]+)+$")

/**
 * A plain lower-case identifier: the only form a slot or publication name is printed in, short enough (NAMEDATALEN - 1,
 * 63 bytes) that the arming slot's name, the slot's and `_arming`, is one too.
 */
const identifier = (name: string): Effect.Effect<string, LeaderFailed> =>
	plainIdentifier.test(name) && name.length + armingSuffix.length <= 63
		? Effect.succeed(name)
		: Effect.fail(new LeaderFailed({ reason: `not a plain identifier: ${name}` }))

/** The suffix of the temporary slot a fresh slot is armed through (arm). */
const armingSuffix = "_arming"

/** A snapshot name CREATE_REPLICATION_SLOT exports (snapmgr.c ExportSnapshot: hex words and dashes), to print. */
const snapshotName = (name: unknown): Effect.Effect<string, LeaderFailed> =>
	typeof name === "string" && exportedName.test(name)
		? Effect.succeed(name)
		: Effect.fail(new LeaderFailed({ reason: `not an exported snapshot's name: ${String(name)}` }))

/**
 * The session settings every connection of the leader starts with, so a tuple's text is the text the generated
 * readers read (LiveSpec.keyOf), as the runtime's own sessions are pinned: UTC, ISO dates, PostgreSQL's interval
 * style, and the shortest exact float text.
 */
const pinnedSettings =
	"-c TimeZone=UTC -c DateStyle=ISO,YMD -c IntervalStyle=postgres -c extra_float_digits=1"

const connected = (
	config: Pg.ClientConfig,
	what: string
): Effect.Effect<Pg.Client, LeaderFailed, Scope.Scope> =>
	Effect.acquireRelease(
		Effect.tryPromise({
			try: () => {
				const c = new Pg.Client({
					...config,
					options:
						config.options === undefined ? pinnedSettings : `${config.options} ${pinnedSettings}`
				})
				return c.connect().then(() => c)
			},
			catch: (cause) => new LeaderFailed({ reason: `${what} connect: ${String(cause)}` })
		}),
		(c) => Effect.promise(() => c.end())
	)

const queried = (
	client: Pg.Client,
	text: string,
	what: string
): Effect.Effect<ReadonlyArray<ReadonlyArray<unknown>>, LeaderFailed> =>
	Effect.tryPromise({
		try: () => client.query<Array<unknown>>({ text, rowMode: "array" }).then((r) => r.rows),
		catch: (cause) => new LeaderFailed({ reason: `${what}: ${String(cause)}` })
	})

/** The snapshot of the one row and column `rows` answers, or the leader fails. */
const snapshotIn = (
	rows: ReadonlyArray<ReadonlyArray<unknown>>,
	what: string
): Effect.Effect<Snapshot, LeaderFailed> => {
	const cell = rows.length === 1 ? rows[0]?.[0] : undefined
	const read = typeof cell === "string" ? snapshotOf(cell) : Result.fail(`${rows.length} rows`)
	return Result.isSuccess(read)
		? Effect.succeed(read.success)
		: Effect.fail(new LeaderFailed({ reason: `${what}: ${read.failure}` }))
}

/** The gate's read: an ordinary READ COMMITTED statement's snapshot, taken after every message read before it. */
const gateRead = "SELECT pg_catalog.pg_current_snapshot()::text"

/** A gate read now, or the leader fails. */
const shownNow = (gate: Pg.Client): Promise<Result.Result<Snapshot, string>> =>
	gate.query<[string]>({ text: gateRead, rowMode: "array" }).then(
		(answer) =>
			answer.rows.length === 1 ? snapshotOf(answer.rows[0]?.[0] ?? "") : Result.fail("no row"),
		(cause: unknown) => Result.fail(String(cause))
	)

/** A replication connection (`replication=database`). */
const replicationConnection = (
	connection: Pg.ClientConfig
): Effect.Effect<Pg.Client, LeaderFailed, Scope.Scope> => {
	const replicating: Pg.ClientConfig & { readonly replication: "database" } = {
		...connection,
		replication: "database"
	}
	return connected(replicating, "replication")
}

/** What a stream's follower may do: end the stream with a value or a failure, or send a Standby Status Update now. */
interface Control<A> {
	readonly finish: (a: A) => void
	readonly fail: (reason: string) => void
	readonly confirm: () => void
}

/** What a stream's follower is told of: each transaction decoded at its Commit, and each message at all. */
interface Following<A> {
	/** A transaction decoded whole. */
	readonly committed: (decoded: Decoded) => void
	/** A Relation message naming a relation anew, by its old and new `schema.table`. */
	readonly renamed: (from: string, to: string) => void
	/** After every message, and once at the start. */
	readonly heard: (control: Control<A>) => void
}

/**
 * Streams `slot` until its follower finishes or fails it, the scope closes, or the stream fails. `confirmed` is the
 * position a Standby Status Update states, asked when one is sent: at a keepalive that asks a reply (its position, and
 * whether no transaction is open), and when the follower confirms.
 */
const stream = <A>(
	client: Pg.Client,
	slot: string,
	publication: string,
	confirmed: (keepalive: { readonly walEnd: bigint; readonly between: boolean } | "none") => bigint,
	follow: Following<A>
): Effect.Effect<A, LeaderFailed> =>
	Effect.callback<A, LeaderFailed>((resume) => {
		const copy = client.query(
			copyBoth(
				`START_REPLICATION SLOT ${slot} LOGICAL 0/0 (proto_version '1', publication_names '${publication}')`,
				{ alignOnCopyDataFrame: true }
			)
		)
		const state: { transcript: Transcript; ended: boolean } = {
			transcript: { tag: "Between", relations: new Map() },
			ended: false
		}
		const control: Control<A> = {
			finish: (a) => {
				if (state.ended) {
					return
				}
				state.ended = true
				copy.destroy()
				resume(Effect.succeed(a))
			},
			fail: (reason) => {
				if (!state.ended) {
					state.ended = true
					resume(Effect.fail(new LeaderFailed({ reason })))
				}
			},
			confirm: () => {
				if (!state.ended) {
					copy.write(standbyStatus(confirmed("none"), sentAt))
				}
			}
		}
		copy.on("error", (cause: unknown) => control.fail(`stream: ${String(cause)}`))
		copy.on("end", () => control.fail("the server ended the replication stream"))
		copy.on("data", (chunk: Uint8Array) => {
			const message = streamMessageOf(chunk)
			if (Result.isFailure(message)) {
				control.fail(message.failure.at)
				return
			}
			if (message.success.kind === "keepalive") {
				const at = confirmed({
					walEnd: message.success.walEnd,
					between: state.transcript.tag === "Between"
				})
				if (message.success.replyRequested && !state.ended) {
					copy.write(standbyStatus(at, sentAt))
				}
				follow.heard(control)
				return
			}
			const decoded = decodeMessage(message.success.data)
			if (Result.isFailure(decoded)) {
				control.fail(decoded.failure.at)
				return
			}
			const pgoutput: Message = decoded.success
			if (pgoutput.kind === "relation") {
				const before = state.transcript.relations.get(pgoutput.relation)
				if (before !== undefined && before.name !== pgoutput.name) {
					follow.renamed(before.name, pgoutput.name)
				}
			}
			const next = transcribe(state.transcript, pgoutput)
			if (Result.isFailure(next)) {
				control.fail(next.failure)
				return
			}
			state.transcript = next.success.transcript
			if (next.success.ended.tag === "Committed") {
				follow.committed(next.success.ended.decoded)
			}
			follow.heard(control)
		})
		follow.heard(control)
		return Effect.sync(() => copy.destroy())
	})

/**
 * The gate, one read at a time: each `review` while `due` takes a read now, or, while one is out, one more after it,
 * so every message is followed by a read taken after it, and reads number the stream's bursts, not its messages. Each
 * read is passed to `decide`; while `due` still holds after it (a transaction still unshown), the next read follows at
 * once (see the header). A read that fails, or a decision that throws, fails the stream: nothing escapes the read.
 */
const reviewer = <A>(
	gate: Pg.Client,
	due: () => boolean,
	decide: (shownAt: Snapshot, control: Control<A>) => void
): ((control: Control<A>) => void) => {
	const state = { checking: false, again: false }
	const review = (control: Control<A>): void => {
		if (state.checking) {
			state.again = true
			return
		}
		if (!due()) {
			return
		}
		state.checking = true
		state.again = false
		void shownNow(gate).then((read) => {
			state.checking = false
			if (Result.isFailure(read)) {
				control.fail(`gate: ${read.failure}`)
				return
			}
			const decided = Result.try(() => decide(read.success, control))
			if (Result.isFailure(decided)) {
				control.fail(`gate: ${String(decided.failure)}`)
				return
			}
			if (state.again || due()) {
				review(control)
			}
		})
	}
	return review
}

/**
 * Makes the installation's slot, armed: a slot that stands only once every transaction before its position is shown.
 * A temporary slot is made first, with the snapshot it exports (everything its consistent point counts committed,
 * transactions still leaving the proc array among them); its stream is followed, its transactions discarded, until a
 * gate read covers that snapshot; only then is it copied to the persistent slot (pg_copy_logical_replication_slot
 * copies its confirmed position, slotfuncs.c copy_replication_slot), and the temporary slot ends with its connection.
 * The export is read before the replication connection runs another command, which would end it. A leader that ends
 * before the copy leaves no slot, so the next one arms again; a slot that stands was armed. Two
 * leaders arming at once both copy: the second copy fails ("already exists") and ends that leader and its watches; its
 * next start finds the slot. An installation runs one leader: a slot streams to one walsender at a time.
 */
const arm = (
	connection: Pg.ClientConfig,
	gate: Pg.Client,
	slot: string,
	publication: string
): Effect.Effect<void, LeaderFailed, Scope.Scope> =>
	Effect.gen(function* () {
		const client = yield* replicationConnection(connection)
		const arming = `${slot}${armingSuffix}`
		const made = yield* queried(
			client,
			`CREATE_REPLICATION_SLOT ${arming} TEMPORARY LOGICAL pgoutput (SNAPSHOT 'export')`,
			"the arming slot"
		)
		const name = yield* snapshotName(made[0]?.[2])
		yield* queried(gate, "BEGIN ISOLATION LEVEL REPEATABLE READ", "the arming slot's snapshot")
		yield* queried(gate, `SET TRANSACTION SNAPSHOT '${name}'`, "the arming slot's snapshot")
		const exportedRows = yield* queried(gate, gateRead, "the arming slot's snapshot")
		const exported = yield* snapshotIn(exportedRows, "the arming slot's snapshot")
		yield* queried(gate, "COMMIT", "the arming slot's snapshot")
		const armed = { covered: false }
		const review = reviewer<void>(
			gate,
			() => !armed.covered,
			(shownAt, control) => {
				armed.covered = covers(shownAt, exported)
				if (armed.covered) {
					control.finish(undefined)
				}
			}
		)
		yield* stream<void>(client, arming, publication, () => 0n, {
			committed: () => {},
			renamed: () => {},
			heard: review
		})
		yield* queried(
			gate,
			`SELECT pg_catalog.pg_copy_logical_replication_slot('${arming}', '${slot}', false)`,
			"arming the slot"
		)
	})

/**
 * Holds the armed slot (arm), then streams it until the scope closes or the stream fails: each decoded transaction
 * waits at the gate (held, in commit order) until a snapshot shows it, is handed to the hub, then the end position
 * through which every transaction was handed over is confirmed (flushed). A keepalive's position is confirmed when no
 * transaction is open and none held: every transaction before it arrived whole on the one ordered stream and was
 * handed over.
 */
const lead = (
	login: Login<string, unknown>,
	connection: Pg.ClientConfig,
	hub: Hub,
	opened: (published: Effect.Effect<ReadonlySet<string>, LeaderFailed>) => void
): Effect.Effect<never, LeaderFailed, Scope.Scope> =>
	Effect.gen(function* () {
		const slot = yield* identifier(login.live.slot)
		const publication = yield* identifier(login.live.publication)
		const gate = yield* connected(connection, "gate")
		const found = yield* queried(
			gate,
			`SELECT 1 FROM pg_catalog.pg_replication_slots WHERE slot_name = '${slot}'`,
			"slot lookup"
		)
		if (found.length === 0) {
			yield* Effect.scoped(arm(connection, gate, slot, publication))
		}
		const client = yield* replicationConnection(connection)
		const state: { held: Array<Decoded>; flushed: bigint } = { held: [], flushed: 0n }
		const review = reviewer<never>(
			gate,
			() => state.held.length > 0,
			(shownAt, control) => {
				const sifted = sift(state.held, shownAt, placement)
				for (const decoded of sifted.shown) {
					hub.publish(decoded.changes)
				}
				state.held = [...sifted.kept]
				if (sifted.through.tag === "Through") {
					state.flushed = sifted.through.endLsn
					control.confirm()
				}
			}
		)
		opened(
			Effect.map(
				queried(
					gate,
					`SELECT schemaname || '.' || tablename FROM pg_catalog.pg_publication_tables WHERE pubname = '${publication}'`,
					"the publication's tables"
				),
				(rows) => new Set(Arr.flatMap(rows, (row) => (typeof row[0] === "string" ? [row[0]] : [])))
			)
		)
		return yield* stream<never>(
			client,
			slot,
			publication,
			(keepalive) => {
				if (
					keepalive !== "none" &&
					keepalive.between &&
					state.held.length === 0 &&
					keepalive.walEnd > state.flushed
				) {
					state.flushed = keepalive.walEnd
				}
				return state.flushed
			},
			{
				committed: (decoded) => {
					state.held.push(decoded)
				},
				renamed: (from, to) => hub.renamed(from, to),
				heard: review
			}
		)
	})

/** What a process that runs live reads passes: the login and the direct connection its leader streams over. */
export interface LiveOptions {
	readonly login: Login<string, unknown>
	readonly connection: Pg.ClientConfig
}

/**
 * The live leader of a long-lived process. The layer is built once the leader can account for every commit a watch's
 * snapshot does not show: its slot held and, for a fresh slot, everything before its consistent point shown. The
 * leader's end, a failure or the layer's scope closing, ends every subscription with its reason (Hub.end), so no
 * watch waits on a leader that has stopped; a restart is the deployment's. The gate proves a transaction visible on
 * the leader's server alone, so a watch's reads (QueryDb) must reach that same server: never a replica.
 */
export const LiveLeader = Object.freeze({
	layer: (options: LiveOptions): Layer.Layer<LiveDb, LeaderFailed> =>
		Layer.effect(
			LiveDb,
			Effect.gen(function* () {
				const hub = new Hub()
				const opened = yield* Deferred.make<
					Effect.Effect<ReadonlySet<string>, LeaderFailed>,
					LeaderFailed
				>()
				yield* lead(options.login, options.connection, hub, (published) => {
					Deferred.doneUnsafe(opened, Effect.succeed(published))
				}).pipe(
					Effect.scoped,
					Effect.onExit((exit) => {
						const failed = new LeaderFailed({
							reason: exit._tag === "Failure" ? Cause.pretty(exit.cause) : "the live leader stopped"
						})
						return Effect.sync(() => hub.end(failed.reason)).pipe(
							Effect.andThen(Deferred.fail(opened, failed))
						)
					}),
					Effect.forkScoped
				)
				const published = yield* Deferred.await(opened)
				const live: Live = {
					subscribe: (interest) =>
						Effect.gen(function* () {
							const tables = yield* published
							const unpublished = Arr.filter(interest.dependencies, (d) => !tables.has(d.relation))
							if (Arr.isReadonlyArrayNonEmpty(unpublished)) {
								return yield* new LeaderFailed({
									reason: `the watch depends on ${Arr.join(
										Arr.map(unpublished, (d) => d.relation),
										", "
									)}, which the installation's publication does not hold, so no change to it is streamed`
								})
							}
							const wake = yield* Queue.sliding<void>(1)
							const subscription = yield* Effect.acquireRelease(
								Effect.sync(() =>
									hub.subscribe(interest, () => Queue.offerUnsafe(wake, undefined))
								),
								(s) => Effect.sync(() => s.close())
							)
							const next: Effect.Effect<Invalidation, LeaderFailed> = Effect.suspend(() => {
								const taken = subscription.take()
								switch (taken.tag) {
									case "Clean":
										return Effect.andThen(Queue.take(wake), next)
									case "Ended":
										return Effect.fail(new LeaderFailed({ reason: taken.reason }))
									case "Keys":
									case "Everything":
										return Effect.succeed(taken)
								}
							})
							return { next }
						})
				}
				return live
			})
		)
})
