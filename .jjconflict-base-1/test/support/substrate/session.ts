import type { PgMember } from "@bjornpagen/testing/pg"
import { Effect, Formatter, Option, type Redacted, type Scope } from "effect"
import { pgCluster } from "#test/support/env.ts"
import { ownPidOf, ownPidQuery } from "#test/support/kernel/sanitize.ts"
import {
	type PgConnection,
	type PipelineRefused,
	type RawAnswer,
	type RawQueryResult,
	type SqlError,
	session
} from "#test/support/pg.ts"
import type { BudgetedCluster } from "#test/support/substrate/budget.ts"
import { TransactionRolledBack } from "#test/support/substrate/errors.ts"

/** A login role and its password. */
export interface Credentials {
	readonly role: string
	readonly password: Redacted.Redacted
}

/** A world role as a session takes it on: log in as the login that holds it, then SET ROLE to it. */
export interface SubstrateWorld {
	readonly login: Credentials
	readonly role: string
	/** The installation's schema, which holds the session functions a direct writer seals and enters claims by. */
	readonly installation: string
}

/** The migration identity and database owner (Rules), whose password is the initialised cluster's. */
export const ownerCredentials = (cluster: PgMember): Credentials => ({
	role: pgCluster.owner,
	password: cluster.password
})

/** The BEGIN of every transaction a direct writer runs: READ COMMITTED, as every transaction grizzle sends. */
export const beginReadCommitted = "BEGIN ISOLATION LEVEL READ COMMITTED"

/** The BEGIN of a transaction that reads one snapshot throughout: REPEATABLE READ. */
export const beginSnapshot = "BEGIN ISOLATION LEVEL REPEATABLE READ"

export interface RawSession {
	readonly label: string
	readonly role: string
	readonly database: string
	/**
	 * The pid of the server backend running this session's statements, as pg_backend_pid() answers it (kernel/sanitize.ts
	 * ownPidQuery), read once when the session opens.
	 */
	readonly pid: number
	/**
	 * One statement per call, through the extended protocol, its answer positional (RawAnswer): its rows in its columns'
	 * order, so two columns of one name are each read.
	 */
	readonly answer: (
		sql: string,
		params: ReadonlyArray<unknown>
	) => Effect.Effect<RawAnswer, SqlError>
	/** One statement per call, through the extended protocol; parameters are text-cast by the caller's SQL. */
	readonly query: (
		sql: string,
		params: ReadonlyArray<unknown>
	) => Effect.Effect<RawQueryResult, SqlError>
	readonly values: (
		sql: string,
		params: ReadonlyArray<unknown>
	) => Effect.Effect<ReadonlyArray<ReadonlyArray<unknown>>, SqlError>
	/**
	 * Statements of no parameters in one write, before any answer is read (PgConnection pipeline): every answer in order,
	 * or the first statement PostgreSQL refused, by its position (PipelineRefused).
	 */
	readonly pipeline: (
		statements: ReadonlyArray<string>
	) => Effect.Effect<ReadonlyArray<RawQueryResult>, PipelineRefused>
	/** BEGIN ISOLATION LEVEL READ COMMITTED. */
	readonly begin: Effect.Effect<void, SqlError>
	/** BEGIN ISOLATION LEVEL REPEATABLE READ, for a reader of one snapshot. */
	readonly beginSnapshot: Effect.Effect<void, SqlError>
	/** COMMIT, failing with TransactionRolledBack when PostgreSQL answers it with ROLLBACK (an aborted transaction). */
	readonly commit: Effect.Effect<void, SqlError | TransactionRolledBack>
	readonly rollback: Effect.Effect<void, SqlError>
	/**
	 * The entry of the claims of the world role the session took on, under its seal, in the transaction it is in
	 * (substrate.ts TakenRole): what `begin` and `beginSnapshot` send right after BEGIN, for a caller that begins its
	 * transaction by a BEGIN of its own; nothing for a session of no claims.
	 */
	readonly enterClaims: Effect.Effect<void, SqlError>
}

/**
 * A session's statements and nothing that begins or ends a transaction (RawSession without begin, commit, rollback):
 * what a case on a rolled-back transaction (substrate.ts Substrate.rolledBack) gets, whose one transaction the case
 * cannot end, and what a helper that only runs statements takes, so a raw session serves it too.
 */
export type CaseSession = Omit<
	RawSession,
	"begin" | "beginSnapshot" | "commit" | "rollback" | "enterClaims"
>

/** A substrate connection: the database, the login and the session's name in reports. */
interface SessionOptions {
	readonly database: string
	readonly credentials: Credentials
	readonly label: string
}

/**
 * A verify-full TLS connection to the cluster as `credentials.role`, the server's certificate chained to the cluster's
 * CA for the local host, closed when the scope closes, drawing one of the cluster's budget's permits for its life.
 */
export const connect = (
	cluster: BudgetedCluster,
	options: SessionOptions
): Effect.Effect<PgConnection, SqlError, Scope.Scope> =>
	session(cluster, {
		database: options.database,
		username: options.credentials.role,
		password: options.credentials.password,
		applicationName: `grizzle-substrate ${options.label}`
	})

/**
 * Raw pinned sessions: one backend each, and explicit BEGIN.
 *
 * A raw session is a direct SQL client, not grizzle: schedules use it to play a concurrent writer, as direct SQL
 * writers need. Every transaction it begins is READ COMMITTED, as every transaction grizzle sends, or REPEATABLE READ
 * for a reader of one snapshot. It connects as the adapter does, over TCP with verify-full TLS and
 * a SCRAM password, through the one connection helper the TLS tests exercise (test/support/pg.ts).
 *
 * Opens a session as `credentials.role` and pins its backend until the scope closes.
 */
export const openSession = Effect.fnUntraced(function* (
	cluster: BudgetedCluster,
	options: SessionOptions
): Effect.fn.Return<RawSession, SqlError, Scope.Scope> {
	const label = options.label
	const connection = yield* connect(cluster, options)
	const pinned = yield* connection.pin
	const query = (sql: string, params: ReadonlyArray<unknown>) => pinned.query(sql, params)
	const values = (sql: string, params: ReadonlyArray<unknown>) => pinned.queryValues(sql, params)
	const answered = yield* pinned.queryValues(ownPidQuery, [])
	const own = ownPidOf(answered)
	if (Option.isNone(own)) {
		return yield* Effect.die(
			new Error(
				`raw session ${label}: its backend's pg_backend_pid() is not one pid: ${Formatter.format(answered)}`
			)
		)
	}

	return {
		label,
		role: options.credentials.role,
		database: options.database,
		pid: own.value,
		answer: pinned.answer,
		query,
		values,
		pipeline: pinned.pipeline,
		begin: Effect.asVoid(query(beginReadCommitted, [])),
		beginSnapshot: Effect.asVoid(query(beginSnapshot, [])),
		enterClaims: Effect.void,
		commit: Effect.flatMap(query("COMMIT", []), (result) =>
			result.command === "COMMIT"
				? Effect.void
				: Effect.fail(new TransactionRolledBack({ label, command: result.command }))
		),
		rollback: Effect.asVoid(query("ROLLBACK", []))
	}
})
