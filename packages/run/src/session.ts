/**
 * The services a call runs against, one per transport capability (QueryDb, CopyDb), each a Session: the login, the
 * deployment's transport, and what the runtime learned once per pool or isolate (the handshake's facts, the lease
 * registered with them). Deployment layers (node.ts, vercel.ts, cloudflare.ts) build them; nothing else does.
 */
import { Context, type Deferred, type Effect } from "effect"
import { type Stale, Unavailable } from "#run/errors.ts"
import type { BackendKey, Connection } from "#run/pg.ts"
import type { Login, PlanAdviceMode } from "#run/program.ts"
import * as wire from "#run/wire.ts"

/**
 * A leased session and how to give it back when its call ends: clean (handed to a waiting call of the instance, or
 * ended) or destroyed (after any error or interruption). No session outlives its call unless another call takes it.
 */
export interface Lease {
	readonly connection: Connection
	readonly release: (how: "clean" | "destroy") => Effect.Effect<void>
}

/**
 * How a deployment reaches PostgreSQL. `Direct`: by connections it opens itself, to the server or to a transaction
 * pooler (PgBouncer), so it can cancel a session by a CancelRequest naming its BackendKeyData, which the pooler routes
 * to the server session its client holds; `Hyperdrive`: through Cloudflare's pooler, where only the server's own
 * timeouts end a statement.
 */
export type Reach =
	| { readonly tag: "Direct"; readonly cancel: (key: BackendKey) => Effect.Effect<void> }
	| { readonly tag: "Hyperdrive" }

/** A deployment's way to PostgreSQL. */
export interface Transport {
	readonly mode: Reach
	/** A lease of a session from the login's budget (lessor.ts); its caller bounds the wait by its deadline. */
	readonly acquire: Effect.Effect<Lease, Unavailable>
	/** Runs `work` after the response, without delaying it (Vercel's and Workers' `waitUntil`, a daemon on Node). */
	readonly background: (work: Effect.Effect<void>) => Effect.Effect<void>
	/** The deployment's id, the lease's key beside the calling login and its member. */
	readonly deploymentId: string
}

/** The handshake's facts about the server (docs/generated-module.md section 5.5). */
export interface ServerFacts {
	readonly mode: PlanAdviceMode
	readonly recorded: PlanAdviceMode
	/**
	 * A transaction's share of the server's lock table: its `max_locks_per_transaction`. Every call is packed and admitted to it
	 * (locks.ts), so no session fills the table PostgreSQL shares among all of them.
	 */
	readonly lockShare: number
}

/**
 * A fact learned once: not yet, being learned by one call (whose answer every other call awaits, so two first calls
 * never both run the handshake), or its value.
 */
export type Learned<A, E> =
	| { readonly tag: "Unknown" }
	| { readonly tag: "Learning"; readonly answer: Deferred.Deferred<A, E> }
	| { readonly tag: "Known"; readonly value: A }

/** What a deployment's sessions learned once and keep: mutable cells, written only by run.ts. */
export interface SessionState {
	facts: Learned<ServerFacts, Stale | Unavailable>
}

/** A login's session over a transport. */
export interface Session {
	readonly login: Login<string, unknown>
	readonly transport: Transport
	readonly state: SessionState
}

/** The session of reads, pages and writes. */
export class QueryDb extends Context.Service<QueryDb, Session>()(
	"@bjornpagen/grizzle-run/session/QueryDb"
) {}

/** The session of loads, whose COPY needs a client out of pipeline mode on a direct connection. */
export class CopyDb extends Context.Service<CopyDb, Session>()(
	"@bjornpagen/grizzle-run/session/CopyDb"
) {}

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
		throw wire.unreadable(`the handshake answers 11 columns, not ${cells.length}`)
	}
	return cell
}

/**
 * The handshake's row facts: the facts, or the first setting that refuses the server. Columns, in order: mode,
 * recorded, server_version_num, plan_cache_mode, jit, geqo, geqo_threshold, join_collapse_limit, from_collapse_limit,
 * stash, max_locks_per_transaction.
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
			recorded: modeOf(wire.text(cellAt(cells, 1))),
			lockShare: wire.int4(cellAt(cells, 10))
		}
	)
}
