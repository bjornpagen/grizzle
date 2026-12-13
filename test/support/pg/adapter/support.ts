import { Array as Arr, Effect, type Scope } from "effect"
import type { BatchRefused } from "#adapter/errors/failures.ts"
import type { RoleSecret } from "#adapter/types/layer.ts"
import { type ApartFailure, oneShotStatement } from "#adapter/wire/batch.ts"
import { controlTexts } from "#adapter/wire/batch.ts"
import { makePool, type SessionBounds, type SessionPool } from "#adapter/wire/pool.ts"
import type { Session } from "#adapter/wire/session.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { roleDefaultSettings } from "#compiler/physical/ddl/startup.ts"
import type { ServedSeal } from "#compiler/plan/serve.ts"
import { servedSession } from "#compiler/program/session.ts"
import type { ServedSession } from "#compiler/served/forms.ts"
import type { RoleSetting } from "#compiler/sql/ast.ts"
import { printRoleSetting } from "#compiler/sql/print.ts"
import { testLoginSla } from "#test/support/deadline.ts"
import type { TlsEndpoint } from "#test/support/memory-tls.ts"
import { clusterConnection, parsedConnection, runAlone, type SqlError } from "#test/support/pg.ts"
import { sessionFunctionsSql } from "#test/support/session-seal.ts"
import { testSql } from "#test/support/sql.ts"
import { testPoolMax } from "#test/support/substrate/connections.ts"
import type { Credentials } from "#test/support/substrate/session.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { paramText } from "#test/support/wire.ts"

/**
 * Shared helpers for the adapter tests (test/pg/adapter).
 *
 * A login here is what an installation's migration makes of a login: a role `<schema>__<name>` that logs in, whose role
 * defaults are the installation's own for every login (physical/ddl/startup.ts roleDefaultSettings): search_path =
 * pg_catalog, pg_temp, lc_monetary, lc_numeric and lc_time at C.UTF-8, bytea_output = hex and extra_float_digits = 1.
 *
 * The settings an installation stores as role defaults for every login, and their values.
 */
export const roleDefaults: Arr.NonEmptyReadonlyArray<RoleDefaultSetting> = roleDefaultSettings

/** A default every login stores. */
type RoleDefaultSetting = (typeof roleDefaultSettings)[number]

/**
 * Creates the login `<schema>__<name>` with a random password and the given role defaults (an installed login's by
 * default), and the session functions in `schema` (test/support/session-seal.ts) for it, its privileges held by the
 * owner, as an installation's owner adopts each login it makes, so the seal reads the login's backends' starts.
 */
export const substrateLogin = (
	schema: string,
	name: string,
	defaults: ReadonlyArray<RoleSetting>
): Effect.Effect<Credentials, SqlError, Substrate | Scope.Scope> =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const credentials = yield* s.role(schema, name)
		for (const setting of defaults) {
			yield* s.admin.query(
				`ALTER ROLE ${quoteIdent(credentials.role)} SET ${printRoleSetting(setting)}`,
				[]
			)
		}
		yield* s.admin.query(
			`GRANT ${quoteIdent(credentials.role)} TO CURRENT_USER WITH INHERIT TRUE, SET FALSE`,
			[]
		)
		for (const statement of sessionFunctionsSql(schema, [credentials.role])) {
			yield* s.admin.query(statement, [])
		}
		return credentials
	})
interface PoolOptions {
	/**
	 * What the pool's sessions send as their password: the credentials' own, or another function of the role (a rotating one, a wrong one).
	 */
	readonly password:
		| { readonly kind: "credentials" }
		| {
				readonly kind: "given"
				readonly password: RoleSecret
		  }
	readonly pool: SessionBounds
	/**
	 * How the sessions reach the server: the cluster's own transport (test/support/pg.ts clusterConnection), or one a
	 * test supplies (a tap, a fake server, another CA, host or servername).
	 */
	readonly transport:
		| { readonly kind: "cluster" }
		| { readonly kind: "given"; readonly transport: TlsEndpoint }
	/** The startup options and control texts every session sends: a served file's, or ones a test plants. */
	readonly session: ServedSession
	/**
	 * The seal every session is sealed by at its first lease: an installation's (test/support/session-seal.ts sealText
	 * of its schema), or the one substrateLogin installs in its schema.
	 */
	readonly seal: ServedSeal
}

/**
 * The adapter's own pool for the local cluster: the cluster's transport, the credentials' password, the test pool's
 * bounds and the served session texts. A test spreads it, states the seal of its schema, and overrides what it means.
 */
export const defaultPool: Omit<PoolOptions, "seal"> = {
	password: { kind: "credentials" },
	pool: { kind: "kept", max: testPoolMax },
	transport: { kind: "cluster" },
	session: servedSession
}

/**
 * A session pool for `credentials` in this file's database, closed with the scope, its connection parsed as grizzle
 * parses one (test/support/pg.ts parsedConnection).
 */
export const poolFor = (
	credentials: Credentials,
	options: PoolOptions
): Effect.Effect<SessionPool, never, Substrate | Scope.Scope> =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const connection = clusterConnection(
			s.cluster,
			s.database,
			options.password.kind === "credentials" ? credentials.password : options.password.password
		)
		return yield* makePool({
			connection: parsedConnection(
				{
					...connection,
					transport:
						options.transport.kind === "given"
							? { ...options.transport.transport, credential: connection.transport.credential }
							: connection.transport
				},
				credentials.role
			),
			startup: options.session.startup,
			controls: controlTexts(options.session),
			bounds: options.pool,
			seal: options.seal,
			sla: testLoginSla
		})
	})

/** The rows of one statement sent alone on `session`, parameters as their texts. */
export const rowsOn = (
	session: Session,
	sql: string,
	params: ReadonlyArray<string>
): Effect.Effect<ReadonlyArray<ReadonlyArray<unknown>>, ApartFailure | BatchRefused> =>
	Effect.map(
		runAlone(session, oneShotStatement(testSql(sql), Arr.map(params, paramText))),
		(outcome) => outcome.rows
	)

/** The backend a session runs on, as pg_backend_pid() reports it. */
export const backendPidOf = (
	session: Session
): Effect.Effect<number, ApartFailure | BatchRefused> =>
	Effect.map(rowsOn(session, "SELECT pg_catalog.pg_backend_pid()::text", []), (rows) =>
		Number(rows[0]?.[0])
	)

/**
 * Looks at `check` until it holds, giving the event loop a turn between looks (Effect.yieldNow: the default scheduler
 * resumes the fiber by setImmediate, after the loop's poll phase has read every socket that is ready), so a fact that a
 * server's answer or a socket's event makes true is seen at the first look after it. No timer stands between two
 * looks: the verdict waits on the fact, never on the time, and a wait that never ends is the test runner's hung test,
 * never a verdict of the suite. A look is a query of the server's state (pg_stat_activity, pg_locks) or a read of a
 * tap's counters, and the fact it waits for comes within a server round trip of what causes it. A comment at each call
 * names the fact.
 */
export const until = <E, R>(check: Effect.Effect<boolean, E, R>): Effect.Effect<void, E, R> =>
	Effect.gen(function* () {
		for (;;) {
			if (yield* check) {
				return
			}
			yield* Effect.yieldNow
		}
	})

/** The state of backend `pid` in pg_stat_activity, or "gone". */
export const backendState = (pid: number) =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const rows = yield* s.admin.queryValues(
			"SELECT state::text, wait_event::text FROM pg_catalog.pg_stat_activity WHERE pid = $1::int4",
			[pid]
		)
		const row = rows[0]
		return row === undefined
			? { state: "gone", waitEvent: "" }
			: { state: String(row[0]), waitEvent: String(row[1]) }
	})
