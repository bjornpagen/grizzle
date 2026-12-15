/**
 * The services a call runs against, one per transport capability (QueryDb, CopyDb), each a Session: the login, the
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * deployment's transport, and what the runtime learned once per pool or isolate (the handshake's facts, the lease's
 * last renewal). Deployment layers (node.ts, vercel.ts, cloudflare.ts) build them; nothing else does.
 */
import { Context, type Deferred, type Effect } from "effect"
import { Unavailable } from "#run/errors.ts"
import type { Connection } from "#run/pg.ts"
import type { Login, PlanAdviceMode } from "#run/program.ts"
import * as wire from "#run/wire.ts"

/** A leased connection and how to give it back: clean (to the pool) or destroyed (after any error or interruption). */
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * deployment's transport, and what the runtime learned once per pool or isolate (the handshake's facts, the lease
 * registered with them). Deployment layers (node.ts, vercel.ts, cloudflare.ts) build them; nothing else does.
 */
import { Context, type Deferred, type Effect } from "effect"
import { type EngineFault, type Stale, Unavailable } from "#run/errors.ts"
import type { BackendKey, Connection } from "#run/pg.ts"
import type { Login, PlanAdviceMode } from "#run/program.ts"
import * as wire from "#run/wire.ts"

/**
 * A leased session and how to give it back when its call ends: clean (handed to a waiting call of the instance, or
 * ended) or destroyed (after any error or interruption). No session outlives its call unless another call takes it.
 */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export interface Lease {
	readonly connection: Connection
	readonly release: (how: "clean" | "destroy") => Effect.Effect<void>
}

/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * How a deployment reaches PostgreSQL. `Direct`: itself, so it can ask a backend to cancel (`pg_cancel_backend` from a
 * fresh connection); `Hyperdrive`: through Cloudflare's transaction-mode pooler, where only the server's own timeouts
 * end a statement.
 */
export type Reach =
	| { readonly tag: "Direct"; readonly cancel: (backend: number) => Effect.Effect<void> }
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * How a deployment reaches PostgreSQL. `Direct`: by connections it opens itself, to the server, so it can cancel a
 * session by a CancelRequest naming its BackendKeyData; `Hyperdrive`: through Cloudflare's pooler, where only the
 * server's own timeouts end a statement.
 */
export type Reach =
	| { readonly tag: "Direct"; readonly cancel: (key: BackendKey) => Effect.Effect<void> }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	| { readonly tag: "Hyperdrive" }

/** A deployment's way to PostgreSQL. */
export interface Transport {
	readonly mode: Reach
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	readonly acquire: Effect.Effect<Lease, Unavailable>
	/** Runs `work` after the response, without delaying it (Vercel's and Workers' `waitUntil`, a daemon on Node). */
	readonly background: (work: Effect.Effect<void>) => Effect.Effect<void>
	/** The deployment's id, the lease's key beside the binding's fingerprint. */
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	/** A lease of a session from the login's budget (lessor.ts); its caller bounds the wait by its deadline. */
	readonly acquire: Effect.Effect<Lease, Unavailable>
	/** Runs `work` after the response, without delaying it (Vercel's and Workers' `waitUntil`, a daemon on Node). */
	readonly background: (work: Effect.Effect<void>) => Effect.Effect<void>
	/** The deployment's id, the lease's key beside the calling login and its member. */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	readonly deploymentId: string
}

/** The handshake's facts about the server (docs/generated-module.md section 5.5). */
export interface ServerFacts {
	readonly mode: PlanAdviceMode
	readonly recorded: PlanAdviceMode
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	/**
	 * A transaction's share of the server's lock table: its `max_locks_per_transaction`. Every call is packed and admitted to it
	 * (locks.ts), so no session fills the table PostgreSQL shares among all of them.
	 */
	readonly lockShare: number
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
}

/**
 * A fact learned once: not yet, being learned by one call (whose answer every other call awaits, so two first calls
 * never both run the handshake), or its value.
 */
export type Learned<A, E> =
	| { readonly tag: "Unknown" }
	| { readonly tag: "Learning"; readonly answer: Deferred.Deferred<A, E> }
	| { readonly tag: "Known"; readonly value: A }

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** What a session learned once and keeps: mutable cells, written only by run.ts. */
export interface SessionState {
	facts: Learned<ServerFacts, Unavailable>
	leaseRenewedAt: number
=======
/** What a deployment's sessions learned once and keep: mutable cells, written only by run.ts. */
export interface SessionState {
	facts: Learned<ServerFacts, Stale | EngineFault | Unavailable>
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
/** What a deployment's sessions learned once and keep: mutable cells, written only by run.ts. */
export interface SessionState {
	facts: Learned<ServerFacts, Stale | EngineFault | Unavailable>
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
/** What a deployment's sessions learned once and keep: mutable cells, written only by run.ts. */
export interface SessionState {
	facts: Learned<ServerFacts, Stale | EngineFault | Unavailable>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
/** What a deployment's sessions learned once and keep: mutable cells, written only by run.ts. */
export interface SessionState {
	facts: Learned<ServerFacts, Stale | EngineFault | Unavailable>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
}

/** A login's session over a transport. */
export interface Session {
	readonly login: Login<string, unknown>
	readonly transport: Transport
	readonly state: SessionState
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** The session of reads, pages and writes. */
export class QueryDb extends Context.Service<QueryDb, Session>()(
	"@bjornpagen/grizzle-run/session/QueryDb"
) {}

/** The session of loads, whose COPY needs a client out of pipeline mode on a direct connection. */
export class CopyDb extends Context.Service<CopyDb, Session>()(
	"@bjornpagen/grizzle-run/session/CopyDb"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * Login L's session of reads, pages and writes, as an Effect service's identity: invariant in L, so one login's session
 * never stands for another's. A program of login L requires QueryDb<L>; an app of eight logins provides eight.
 */
export interface QueryDb<L extends string> {
	readonly queryDbOf: (login: L) => L
}

/** Login L's session of loads, whose COPY needs a client out of pipeline mode on a direct connection. */
export interface CopyDb<L extends string> {
	readonly copyDbOf: (login: L) => L
}

/** The service key of login `login`'s query sessions. */
export const QueryDb = {
	of: <L extends string>(login: L): Context.Service<QueryDb<L>, Session> =>
		Context.Service<QueryDb<L>, Session>(`@bjornpagen/grizzle-run/session/QueryDb/${login}`)
}

/** The service key of login `login`'s load sessions. */
export const CopyDb = {
	of: <L extends string>(login: L): Context.Service<CopyDb<L>, Session> =>
		Context.Service<CopyDb<L>, Session>(`@bjornpagen/grizzle-run/session/CopyDb/${login}`)
}

/**
 * A watch hub's login: the role holding EXECUTE on its installation's two hub functions (watch_poll, watch_gc) and
 * nothing else, and the SLA its rounds are held to (each round's deadline, and the grace a direct connection waits
 * after asking the server to cancel).
 */
export interface HubLogin {
	readonly name: string
	readonly slaMillis: number
}

/**
 * The watch hub's session: its login over a transport. It is a session of its own kind, not a Session without a
 * fence: it validates nothing. The hub's login runs no prologue (it takes no role, claims or deadline setting, and
 * carries no member a fence could check), learns no handshake facts (its two statements call SECURITY DEFINER
 * functions, whose plans no advice reaches), and reads no relation; an installation whose hub functions changed or
 * are gone answers the call's own SQLSTATE, which the hub reads as Stale.
 */
export interface HubSession {
	readonly login: HubLogin
	readonly transport: Transport
}

/** The session of a watch hub's rounds and collections. */
export class HubDb extends Context.Service<HubDb, HubSession>()(
	"@bjornpagen/grizzle-run/session/HubDb"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
) {}

const modeOf = (text: string): PlanAdviceMode => {
	if (text === "On" || text === "Off") {
		return text
	}
	throw wire.unreadable(`a plan-advice mode is Off or On, not ${text}`)
}

const refusedBy = (setting: string, value: string): Unavailable =>
	new Unavailable({
		retry: "safe",
		phase: "handshake",
		detail: `${setting} = ${value} is not what grizzle requires`
	})

/** The least `server_version_num` grizzle serves: PostgreSQL 19.0. */
const serverVersionFloor = 190_000

/** The most relations a join problem holds after pull-up; the collapse limits must reach it and GEQO stay above it. */
const joinProblemCap = 8

const cellAt = (cells: ReadonlyArray<string>, i: number): string => {
	const cell = cells[i]
	if (cell === undefined) {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		throw wire.unreadable(`the handshake answers 10 columns, not ${cells.length}`)
=======
		throw wire.unreadable(`the handshake answers 11 columns, not ${cells.length}`)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		throw wire.unreadable(`the handshake answers 11 columns, not ${cells.length}`)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		throw wire.unreadable(`the handshake answers 11 columns, not ${cells.length}`)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		throw wire.unreadable(`the handshake answers 11 columns, not ${cells.length}`)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	}
	return cell
}

/**
 * The handshake's row facts: the facts, or the first setting that refuses the server. Columns, in order: mode,
 * recorded, server_version_num, plan_cache_mode, jit, geqo, geqo_threshold, join_collapse_limit, from_collapse_limit,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * stash.
=======
 * stash, max_locks_per_transaction.
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
 * stash, max_locks_per_transaction.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 * stash, max_locks_per_transaction.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
 * stash, max_locks_per_transaction.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 */
export const handshakeFacts = (cells: ReadonlyArray<string>): ServerFacts | Unavailable => {
	const version = wire.int4(cellAt(cells, 2))
	const planCache = wire.text(cellAt(cells, 3))
	const geqoThreshold = wire.int4(cellAt(cells, 6))
	const join = wire.int4(cellAt(cells, 7))
	const from = wire.int4(cellAt(cells, 8))
	const stash = wire.text(cellAt(cells, 9))
	const refusal =
		version < serverVersionFloor
			? refusedBy("server_version_num", String(version))
			: planCache !== "force_generic_plan"
				? refusedBy("plan_cache_mode", planCache)
				: wire.bool(cellAt(cells, 4))
					? refusedBy("jit", "on")
					: wire.bool(cellAt(cells, 5)) && geqoThreshold <= joinProblemCap
						? refusedBy("geqo_threshold", String(geqoThreshold))
						: join < joinProblemCap
							? refusedBy("join_collapse_limit", String(join))
							: from < joinProblemCap
								? refusedBy("from_collapse_limit", String(from))
								: stash !== ""
									? refusedBy("pg_stash_advice.stash_name", stash)
									: undefined
	return (
		refusal ?? {
			mode: modeOf(wire.text(cellAt(cells, 0))),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			recorded: modeOf(wire.text(cellAt(cells, 1)))
=======
			recorded: modeOf(wire.text(cellAt(cells, 1))),
			lockShare: wire.int4(cellAt(cells, 10))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			recorded: modeOf(wire.text(cellAt(cells, 1))),
			lockShare: wire.int4(cellAt(cells, 10))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			recorded: modeOf(wire.text(cellAt(cells, 1))),
			lockShare: wire.int4(cellAt(cells, 10))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			recorded: modeOf(wire.text(cellAt(cells, 1))),
			lockShare: wire.int4(cellAt(cells, 10))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		}
	)
}
