import { Array as Arr, Effect, Option, type Scope } from "effect"
import {
	type DatabaseLocale,
	DatabaseRefused,
	DatabaseUnfit,
	DatabaseUnread,
	type MigrateError,
	OrphansRefused,
	stopped
} from "#adapter/migrate/errors.ts"
import type { MigrationTarget } from "#adapter/migrate/input.ts"
import {
	apartRows,
	decidingFailure,
	type MigrationConnection,
	type MigrationSession,
	openMigrationSession
} from "#adapter/migrate/session.ts"
import { installationRolesAmong } from "#adapter/migrate/uninstall.ts"
import { type BatchStatement, oneShotStatement, sentAnswer } from "#adapter/wire/batch.ts"
import type { CatalogQuery } from "#adapter/wire/statement.ts"
import type { DatabaseStatement } from "#compiler/plan/catalog.ts"
import {
	C,
	emitCatalog,
	planAdviceModule,
	terminationWaitMaxMillis,
	textArrayParam
} from "#compiler/plan/migrate.ts"

/**
 * A deployment's database: made, copied and dropped by the migration identity on a session of `maintenance`, another
 * database of the cluster (`postgres` on most), since PostgreSQL makes and drops a database from outside it, each
 * statement alone, its own implicit transaction (sql/catalog.ts DatabaseStatement). The database is the connection's
 * `database`, named by a quoted identifier, never spliced; the migration identity needs CREATEDB.
 *
 * - ensureDatabase makes it from template0 under the one locale grizzle assumes, the builtin provider's C.UTF-8 in UTF-8,
 *   its sessions preloading pg_plan_advice (sql/catalog.ts DatabaseStatement `preloadAdvice`), where none of that name
 *   stands, and takes one that stands under that locale as it is; one under another locale is
 *   refused (DatabaseUnfit), since every installation's text orders and compares by it.
 * - copyDatabase makes it as a byte copy of `template`, another database of the cluster (a test's installed template),
 *   which PostgreSQL refuses while any other session is connected to the template; one of that name standing is refused.
 *   Its sessions preload pg_plan_advice too, a setting of the database's own that no copy carries, and it holds its
 *   template's grants on the database (sql/catalog.ts databaseAccessCopied), which CREATE DATABASE does not copy, so the
 *   copy's drift is its template's.
 * - dropDatabase closes it to new sessions (ALLOW_CONNECTIONS false), ends every client's and WAL sender's session in it,
 *   each awaited (sessionsEnded), drops the replication slots made in it, which PostgreSQL refuses to drop it beside, and
 *   drops it without FORCE, so PostgreSQL ends its autovacuum workers itself, which FORCE refuses an identity without
 *   pg_signal_backend's privileges (sql/catalog.ts DatabaseStatement); then, in one transaction, every role of its committed installations no
 *   database or shared object depends on any longer (pg_shdepend holds no row of it): the roles a copy shares with its
 *   template stand while the template does, and the last database's drop takes them. A rerun drops what is left.
 */

/** The cluster's databases among the names $1, each with whether it stands under grizzle's locale, and what it has. */
const databasesNamed: CatalogQuery<DatabaseLocale> = (() => {
	const d = C.from("pg_database", "d")
	return {
		sql: emitCatalog(
			C.query(
				[
					C.asText(d.col("datlocprovider")),
					C.coalesce([C.asText(d.col("datlocale")), C.text("")]),
					C.asText(C.catalogCall("pg_encoding_to_char", [d.col("encoding")]))
				],
				[d.item],
				C.any(C.asText(d.col("datname")), C.arrayParam(1, "text"))
			)
		),
		what: "a database's locale",
		row: ([provider, locale, encoding]) =>
			provider === undefined || locale === undefined || encoding === undefined
				? undefined
				: { provider, locale, encoding }
	}
})()

/** The locale every installation assumes (CONTRIBUTING.md, hard-assume C.UTF-8): builtin C.UTF-8 in UTF-8. */
const assumed: DatabaseLocale = { provider: "b", locale: "C.UTF-8", encoding: "UTF8" }

/** Whether `locale` is the one grizzle assumes. */
const fits = (locale: DatabaseLocale): boolean =>
	locale.provider === assumed.provider &&
	locale.locale === assumed.locale &&
	locale.encoding === assumed.encoding

/** The cluster's roles that no row of pg_shdepend names: none of them owns or holds anything in any database. */
const orphanedRoles: CatalogQuery<string> = (() => {
	const r = C.from("pg_roles", "r")
	const s = C.from("pg_shdepend", "s")
	return {
		sql: emitCatalog(
			C.query(
				[C.asText(r.col("rolname"))],
				[r.item],
				C.notExists(
					C.anyRow(
						[s.item],
						C.and([
							C.eq(s.col("refclassid"), C.regclass({ schema: "pg_catalog", name: "pg_authid" })),
							C.eq(s.col("refobjid"), r.col("oid"))
						])
					)
				)
			)
		),
		what: "a role name",
		row: ([name]) => name
	}
})()

/**
 * The end of every session in the database $1 that is a client's or a WAL sender's, each awaited to its exit
 * (pg_terminate_backend's wait, terminationWaitMaxMillis): the sessions a drop without FORCE refuses beside it, each of
 * a role the migration identity holds the privileges of (its installations' logins, adopted) or one PostgreSQL refuses
 * it (42501). An autovacuum worker and its parallel workers are PostgreSQL's own to end at the drop.
 */
const sessionsEnded = (() => {
	const a = C.from("pg_stat_activity", "a")
	return emitCatalog(
		C.query(
			[
				C.catalogCall("pg_terminate_backend", [
					a.col("pid"),
					C.literal(BigInt(terminationWaitMaxMillis), "bigint")
				])
			],
			[a.item],
			C.and([
				C.any(C.asText(a.col("datname")), C.arrayParam(1, "text")),
				C.inList(a.col("backend_type"), [C.text("client backend"), C.text("walsender")])
			])
		)
	)
})()

/** The drop of every replication slot made in the database $1, which PostgreSQL refuses while a leader streams (55006). */
const slotsDropped = (() => {
	const s = C.from("pg_replication_slots", "s")
	return emitCatalog(
		C.query(
			[C.catalogCall("pg_drop_replication_slot", [s.col("slot_name")])],
			[s.item],
			C.any(C.asText(s.col("database")), C.arrayParam(1, "text"))
		)
	)
})()

/** A session of the migration identity on `maintenance`, the cluster's other database, for the scope. */
const maintenanceSession = (connection: MigrationConnection, maintenance: string) =>
	openMigrationSession({ ...connection, database: maintenance })

/** The database `name` as pg_database states it, or none. */
const standing = (
	session: MigrationSession,
	name: string
): Effect.Effect<Option.Option<DatabaseLocale>, MigrateError> =>
	session.apart([oneShotStatement(databasesNamed.sql, [textArrayParam([name])])]).pipe(
		Effect.flatMap((answers) =>
			Effect.fromResult(apartRows(databasesNamed, sentAnswer(answers, 0)))
		),
		Effect.mapBoth({
			onSuccess: Arr.head,
			onFailure: (failure) => stopped(new DatabaseUnread({ database: name, failure }))
		})
	)

/** `statement` sent alone on `session`: its own implicit transaction, its refusal DatabaseRefused. */
const sentAlone = (
	session: MigrationSession,
	database: string,
	step: DatabaseRefused["step"],
	statement: BatchStatement
): Effect.Effect<void, MigrateError> =>
	session.apart([statement]).pipe(
		Effect.flatMap((answers) => Effect.fromResult(sentAnswer(answers, 0))),
		Effect.asVoid,
		Effect.mapError((failure) => stopped(new DatabaseRefused({ database, step, failure })))
	)

/** A database lifecycle statement as it is sent alone: printed, its names quoted identifiers, no parameter. */
const databaseStatement = (statement: DatabaseStatement): BatchStatement =>
	oneShotStatement(emitCatalog(statement), [])

/** The database's sessions made to preload pg_plan_advice (sql/catalog.ts DatabaseStatement `preloadAdvice`). */
const advicePreloaded = (
	session: MigrationSession,
	database: string
): Effect.Effect<void, MigrateError> =>
	sentAlone(
		session,
		database,
		"preload",
		databaseStatement({ kind: "preloadAdvice", name: database, library: planAdviceModule })
	)

/** What ensureDatabase found: the database made, or standing under grizzle's locale already. */
export interface EnsuredDatabase {
	readonly database: string
	readonly outcome: "made" | "stood"
}

/** The connection's database, made from template0 under grizzle's locale where it does not stand (see the header). */
export const databaseEnsured = Effect.fn("databaseEnsured")(function* (input: {
	readonly connection: MigrationConnection
	readonly maintenance: string
}): Effect.fn.Return<EnsuredDatabase, MigrateError, Scope.Scope> {
	const database = input.connection.database
	const session = yield* maintenanceSession(input.connection, input.maintenance)
	const stood = yield* standing(session, database)
	if (Option.isNone(stood)) {
		yield* sentAlone(
			session,
			database,
			"create",
			databaseStatement({ kind: "createDatabase", name: database, from: { kind: "empty" } })
		)
		yield* advicePreloaded(session, database)
		return { database, outcome: "made" }
	}
	if (!fits(stood.value)) {
		return yield* stopped(new DatabaseUnfit({ database, found: stood.value, assumed }))
	}
	return { database, outcome: "stood" }
}, Effect.scoped)

/** The connection's database, made as a copy of `template` (see the header). */
export const databaseCopied = Effect.fn("databaseCopied")(function* (input: {
	readonly connection: MigrationConnection
	readonly maintenance: string
	readonly template: string
}): Effect.fn.Return<void, MigrateError, Scope.Scope> {
	const session = yield* maintenanceSession(input.connection, input.maintenance)
	const database = input.connection.database
	yield* sentAlone(
		session,
		database,
		"copy",
		databaseStatement({
			kind: "createDatabase",
			name: database,
			from: { kind: "copy", template: input.template }
		})
	)
	yield* sentAlone(
		session,
		database,
		"copy",
		oneShotStatement(emitCatalog(C.databaseAccessCopied(input.template, database)), [])
	)
	yield* advicePreloaded(session, database)
}, Effect.scoped)

/** What dropDatabase dropped: the database, where it stood, and the installations' roles it left no dependent of. */
export interface DroppedDatabase {
	readonly database: string
	readonly outcome: "dropped" | "absent"
	readonly roles: ReadonlyArray<string>
}

/** The connection's database dropped, then its installations' roles nothing depends on (see the header). */
export const databaseDropped = Effect.fn("databaseDropped")(function* (input: {
	readonly connection: MigrationConnection
	readonly maintenance: string
	readonly targets: ReadonlyArray<MigrationTarget>
}): Effect.fn.Return<DroppedDatabase, MigrateError, Scope.Scope> {
	const database = input.connection.database
	const session = yield* maintenanceSession(input.connection, input.maintenance)
	const stood = yield* standing(session, database)
	if (Option.isSome(stood)) {
		yield* sentAlone(
			session,
			database,
			"close",
			databaseStatement({ kind: "closeDatabase", name: database })
		)
		yield* sentAlone(
			session,
			database,
			"endSessions",
			oneShotStatement(sessionsEnded, [textArrayParam([database])])
		)
		yield* sentAlone(
			session,
			database,
			"dropSlots",
			oneShotStatement(slotsDropped, [textArrayParam([database])])
		)
		yield* sentAlone(
			session,
			database,
			"drop",
			databaseStatement({ kind: "dropDatabase", name: database })
		)
	}
	const orphans = yield* session.apart([oneShotStatement(orphanedRoles.sql, [])]).pipe(
		Effect.flatMap((answers) =>
			Effect.fromResult(apartRows(orphanedRoles, sentAnswer(answers, 0)))
		),
		Effect.mapError((failure) => stopped(new DatabaseUnread({ database, failure })))
	)
	const roles = installationRolesAmong(session, input.targets, orphans)
	if (Arr.isReadonlyArrayNonEmpty(roles)) {
		yield* Effect.mapError(
			session.transaction([
				{
					stage: { kind: "uninstall" },
					statement: oneShotStatement(emitCatalog({ kind: "dropRoles", roles }), [])
				}
			]),
			(failure) =>
				stopped(new OrphansRefused({ database, roles, failure: decidingFailure(failure) }))
		)
	}
	return { database, outcome: Option.isSome(stood) ? "dropped" : "absent", roles }
}, Effect.scoped)
