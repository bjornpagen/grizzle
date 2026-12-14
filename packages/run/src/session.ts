/**
 * The services a call runs against, one per transport capability (QueryDb, CopyDb), each a Session: the login, the
 * deployment's transport, and what the runtime learned once per pool or isolate (the handshake's facts, the lease's
 * last renewal). Deployment layers (node.ts, vercel.ts, cloudflare.ts) build them; nothing else does.
 */
import { Context, type Deferred, type Effect } from "effect"
import { Unavailable } from "#run/errors.ts"
import type { Connection } from "#run/pg.ts"
import type { Login, PlanAdviceMode } from "#run/program.ts"
import * as wire from "#run/wire.ts"

/** A leased connection and how to give it back: clean (to the pool) or destroyed (after any error or interruption). */
export interface Lease {
	readonly connection: Connection
	readonly release: (how: "clean" | "destroy") => Effect.Effect<void>
}

/**
 * How a deployment reaches PostgreSQL. `Direct`: itself, so it can ask a backend to cancel (`pg_cancel_backend` from a
 * fresh connection); `Hyperdrive`: through Cloudflare's transaction-mode pooler, where only the server's own timeouts
 * end a statement.
 */
export type Reach =
	| { readonly tag: "Direct"; readonly cancel: (backend: number) => Effect.Effect<void> }
	| { readonly tag: "Hyperdrive" }

/** A deployment's way to PostgreSQL. */
export interface Transport {
	readonly mode: Reach
	readonly acquire: Effect.Effect<Lease, Unavailable>
	/** Runs `work` after the response, without delaying it (Vercel's and Workers' `waitUntil`, a daemon on Node). */
	readonly background: (work: Effect.Effect<void>) => Effect.Effect<void>
	/** The deployment's id, the lease's key beside the binding's fingerprint. */
	readonly deploymentId: string
}

/** The handshake's facts about the server (docs/generated-module.md section 5.5). */
export interface ServerFacts {
	readonly mode: PlanAdviceMode
	readonly recorded: PlanAdviceMode
}

/**
 * A fact learned once: not yet, being learned by one call (whose answer every other call awaits, so two first calls
 * never both run the handshake), or its value.
 */
export type Learned<A, E> =
	| { readonly tag: "Unknown" }
	| { readonly tag: "Learning"; readonly answer: Deferred.Deferred<A, E> }
	| { readonly tag: "Known"; readonly value: A }

/** What a session learned once and keeps: mutable cells, written only by run.ts. */
export interface SessionState {
	facts: Learned<ServerFacts, Unavailable>
	leaseRenewedAt: number
}

/** A session of login `L` over a transport. */
export interface Session<L extends string> {
	readonly login: Login<L, unknown>
	readonly transport: Transport
	readonly state: SessionState
}

/** The requirement of a call as a principal of login `L` that reads or writes: its login's query session. */
export interface QueryDb<L extends string> {
	readonly QueryDb: L
}

/** The requirement of a load as a principal of login `L`: its login's COPY session. */
export interface CopyDb<L extends string> {
	readonly CopyDb: L
}

/**
 * The service of login `login`'s reads, pages and writes, one key per login, so a principal of one login cannot run
 * on another login's session: the call requires `QueryDb<L>` of its principal's login, which only that login's layer
 * provides.
 */
export const QueryDb = <L extends string>(login: L): Context.Service<QueryDb<L>, Session<L>> =>
	Context.Service<QueryDb<L>, Session<L>>(`@bjornpagen/grizzle-run/session/QueryDb/${login}`)

/** The service of login `login`'s loads, whose COPY needs a client out of pipeline mode on a direct connection. */
export const CopyDb = <L extends string>(login: L): Context.Service<CopyDb<L>, Session<L>> =>
	Context.Service<CopyDb<L>, Session<L>>(`@bjornpagen/grizzle-run/session/CopyDb/${login}`)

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
		throw wire.unreadable(`the handshake answers 10 columns, not ${cells.length}`)
	}
	return cell
}

/**
 * The handshake's row facts: the facts, or the first setting that refuses the server. Columns, in order: mode,
 * recorded, server_version_num, plan_cache_mode, jit, geqo, geqo_threshold, join_collapse_limit, from_collapse_limit,
 * stash.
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
			recorded: modeOf(wire.text(cellAt(cells, 1)))
		}
	)
}
