/**
 * The installation's live leader: one long-lived direct connection in replication mode that streams the
 * installation's logical replication slot (pgoutput, protocol 1) over pg's COPY BOTH (pg-copy-streams), decodes each
 * transaction (live/pgoutput.ts) and publishes, at its Commit, the transaction's xid and the rows it changed; only
 * then does it confirm the transaction's end position to the server, so the slot never forgets a change no subscriber
 * was told of. Keepalives that ask a reply are answered with the last confirmed position.
 *
 * A walsender takes simple queries alone, so the slot and the publication are named in the command's text: both are
 * the compiler's identifiers (Login.live), checked to be plain lower-case identifiers before they are printed.
 */
import { Context, Data, Deferred, Effect, Layer, PubSub, Result, type Scope } from "effect"
import * as Pg from "pg"
import { both as copyBoth } from "pg-copy-streams"
import { decodeMessage, standbyStatus, streamMessageOf, type Tuple } from "#run/live/pgoutput.ts"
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

/** One row a transaction changed: its relation (`schema.table`) and a tuple of it (the new row, or the old one's key). */
export interface Changed {
	readonly relation: string
	readonly tuple: Tuple
}

/** A committed transaction as the leader publishes it: its 32-bit xid and the rows it changed, old and new images. */
export interface Committed {
	readonly xid: number
	readonly changes: ReadonlyArray<Changed>
}

/** The leader's stream failed: the connection, the slot, or a message it could not read. */
export class LeaderFailed extends Data.TaggedError("LeaderFailed")<{ readonly reason: string }> {}

/** The live leader's commits, which every watch of the process subscribes to. */
export class LiveDb extends Context.Service<LiveDb, PubSub.PubSub<Committed>>()(
	"@bjornpagen/grizzle-run/live/leader/LiveDb"
) {}

/**
 * The clock a status update states: PostgreSQL reads it only for its replication-lag statistics, never to decide what
 * the slot keeps, so the leader states PostgreSQL's epoch rather than read a wall clock outside Effect's.
 */
const sentAt = 0n

/** A plain lower-case identifier: the only form a slot or publication name is printed in. */
const identifier = (name: string): Effect.Effect<string, LeaderFailed> => {
	let plain = name.length > 0
	for (let i = 0; i < name.length; i++) {
		const ch = name[i] ?? ""
		plain = plain && ((ch >= "a" && ch <= "z") || (ch >= "0" && ch <= "9") || ch === "_")
	}
	return plain
		? Effect.succeed(name)
		: Effect.fail(new LeaderFailed({ reason: `not a plain identifier: ${name}` }))
}

/** What the leader decoded so far of the transaction in progress. */
interface Open {
	xid: number
	changes: Array<Changed>
}

/**
 * Streams the slot until the scope closes or the stream fails: publishes each transaction at its Commit, then confirms
 * its end position.
 */
const lead = (
	login: Login<string, unknown>,
	connection: Pg.ClientConfig,
	commits: PubSub.PubSub<Committed>,
	slotHeld: Deferred.Deferred<void, LeaderFailed>
): Effect.Effect<never, LeaderFailed, Scope.Scope> =>
	Effect.gen(function* () {
		const slot = yield* identifier(login.live.slot)
		const publication = yield* identifier(login.live.publication)
		const client = yield* Effect.acquireRelease(
			Effect.tryPromise({
				try: () => {
					const replicating: Pg.ClientConfig & { readonly replication: "database" } = {
						...connection,
						replication: "database"
					}
					const c = new Pg.Client(replicating)
					return c.connect().then(() => c)
				},
				catch: (cause) => new LeaderFailed({ reason: `connect: ${String(cause)}` })
			}),
			(c) => Effect.promise(() => c.end())
		)
		const found = yield* Effect.tryPromise({
			try: () =>
				client.query(`SELECT 1 FROM pg_catalog.pg_replication_slots WHERE slot_name = '${slot}'`),
			catch: (cause) => new LeaderFailed({ reason: `slot lookup: ${String(cause)}` })
		})
		if (found.rowCount === 0) {
			yield* Effect.tryPromise({
				try: () => client.query(`CREATE_REPLICATION_SLOT ${slot} LOGICAL pgoutput`),
				catch: (cause) => new LeaderFailed({ reason: `slot: ${String(cause)}` })
			})
		}
		yield* Deferred.succeed(slotHeld, undefined)
		const stream = client.query(
			copyBoth(
				`START_REPLICATION SLOT ${slot} LOGICAL 0/0 (proto_version '1', publication_names '${publication}')`,
				{ alignOnCopyDataFrame: true }
			)
		)
		const relations = new Map<number, string>()
		const state: { open: Open; flushed: bigint } = { open: { xid: 0, changes: [] }, flushed: 0n }
		const confirm = (): void => {
			stream.write(standbyStatus(state.flushed, sentAt))
		}
		return yield* Effect.callback<never, LeaderFailed>((resume) => {
			const fail = (reason: string): void => resume(Effect.fail(new LeaderFailed({ reason })))
			stream.on("error", (cause: unknown) => fail(`stream: ${String(cause)}`))
			stream.on("end", () => fail("the server ended the replication stream"))
			stream.on("data", (chunk: Uint8Array) => {
				const message = streamMessageOf(chunk)
				if (Result.isFailure(message)) {
					fail(message.failure.at)
					return
				}
				if (message.success.kind === "keepalive") {
					if (message.success.replyRequested) {
						confirm()
					}
					return
				}
				const decoded = decodeMessage(message.success.data)
				if (Result.isFailure(decoded)) {
					fail(decoded.failure.at)
					return
				}
				const m = decoded.success
				switch (m.kind) {
					case "begin":
						state.open = { xid: m.xid, changes: [] }
						return
					case "relation":
						relations.set(m.relation, m.name)
						return
					case "insert":
						state.open.changes.push({ relation: relations.get(m.relation) ?? "", tuple: m.next })
						return
					case "update": {
						const relation = relations.get(m.relation) ?? ""
						if (m.previous.kind !== "keptKey") {
							state.open.changes.push({ relation, tuple: m.previous.tuple })
						}
						state.open.changes.push({ relation, tuple: m.next })
						return
					}
					case "delete":
						state.open.changes.push({
							relation: relations.get(m.relation) ?? "",
							tuple: m.previous.tuple
						})
						return
					case "truncate":
						return
					case "commit":
						PubSub.publishUnsafe(commits, { xid: state.open.xid, changes: state.open.changes })
						state.flushed = m.endLsn
						confirm()
						return
					case "skipped":
						return
				}
			})
			return Effect.sync(() => stream.destroy())
		})
	})

/** What a process that runs live reads passes: the login and the direct connection its leader streams over. */
export interface LiveOptions {
	readonly login: Login<string, unknown>
	readonly connection: Pg.ClientConfig
}

/**
 * The live leader of a long-lived process: its commits' PubSub, fed by the leader for the layer's life. The layer is
 * built once the slot is held (found, or created: CREATE_REPLICATION_SLOT returns at its consistent point, after
 * waiting out every transaction then running on the server), so every commit after any watch's snapshot is streamed,
 * and a leader that cannot hold its slot fails the layer. A later failure is logged and shuts the PubSub down, which
 * ends every watch of the process (a restart is the deployment's), so no watch waits on a leader that has stopped.
 */
export const LiveLeader = Object.freeze({
	layer: (options: LiveOptions): Layer.Layer<LiveDb, LeaderFailed> =>
		Layer.effect(
			LiveDb,
			Effect.gen(function* () {
				const commits = yield* PubSub.unbounded<Committed>()
				const slotHeld = yield* Deferred.make<void, LeaderFailed>()
				yield* lead(options.login, options.connection, commits, slotHeld).pipe(
					Effect.scoped,
					Effect.catchCause((cause) =>
						Effect.logError("LiveLeaderFailed", cause).pipe(
							Effect.andThen(Deferred.failCause(slotHeld, cause)),
							Effect.andThen(PubSub.shutdown(commits))
						)
					),
					Effect.forkScoped
				)
				yield* Deferred.await(slotHeld)
				return commits
			})
		)
})
