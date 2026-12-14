/**
 * An installation's orphaned roles: roles of its role space (core/identity.ts installationRoleOf over its levels) that no
 * row of pg_shdepend names, so nothing in any database of the cluster depends on them, and they hold nothing a drop
 * would lose. A live installation holds none: each of its roles holds a privilege in its database, and each login its
 * CONNECT on it (sql/catalog.ts signInBlock). They are left by a database dropped beneath the installation, by
 * dropDatabase once the database is gone (database.ts) or by an operator's DROP DATABASE, and both readers drop them in
 * one transaction: dropDatabase after its drop, and migrate before the first file of an installation whose ledger the
 * database does not hold (apply.ts, whose survey flight reads them, no step of its own), whose files create every role of it again, which PostgreSQL refuses for a role
 * that stands (42710).
 */
import { Array as Arr, Effect, Order } from "effect"
import type { ReadFailure, StatementFailure } from "#adapter/migrate/errors.ts"
import {
	apartRows,
	decidingFailure,
	type MigrationSession,
	type MigrationStage
} from "#adapter/migrate/session.ts"
import { oneShotStatement, sentAnswer } from "#adapter/wire/batch.ts"
import type { CatalogQuery } from "#adapter/wire/statement.ts"
import type { InstallationKey } from "#compiler/plan/common.ts"
import { C, emitCatalog, installationRoleOf } from "#compiler/plan/migrate.ts"
import type { InstallationRole, RoleSpace } from "#compiler/plan/migration.ts"

/** A role of an installation, by its name in the cluster, the key of the installation it is of, and what it is
 * (installationRoleOf). */
export interface HeldRole {
	readonly role: string
	readonly key: InstallationKey
	readonly is: InstallationRole
}

/**
 * The roles of `installations` among the cluster's roles `names`, under `roles`, the role space: each once, in code
 * point order, with the installation it is of.
 */
export const installationRolesAmong = (
	roles: RoleSpace,
	installations: ReadonlyArray<InstallationKey>,
	names: ReadonlyArray<string>
): ReadonlyArray<HeldRole> => {
	const classifiers = Arr.map(installations, (key) => ({
		key,
		roleOf: installationRoleOf(roles, key)
	}))
	const held = Arr.flatMap(Arr.dedupe(names), (role): ReadonlyArray<HeldRole> =>
		Arr.flatMap(classifiers, ({ key, roleOf }) => {
			const is = roleOf(role)
			return is === undefined ? [] : [{ role, key, is }]
		})
	)
	return Arr.sort(
		held,
		Order.mapInput(Order.String, (r: HeldRole) => r.role)
	)
}

/** The cluster's roles that no row of pg_shdepend names: none of them owns or holds anything in any database. */
export const orphanedRoles: CatalogQuery<string> = (() => {
	const r = C.from("pg_roles", "r")
	const s = C.from("pg_shdepend", "s")
	return {
		sql: emitCatalog(
			C.query(
				[C.asText(r.col("rolname"))],
				[r.item],
				[
					C.notExists(
						C.anyRow(
							[s.item],
							C.and([
								C.eq(s.col("refclassid"), C.regclass({ schema: "pg_catalog", name: "pg_authid" })),
								C.eq(s.col("refobjid"), r.col("oid"))
							])
						)
					)
				]
			)
		),
		what: "a role name",
		row: ([name]) => name
	}
})()

/** Why the orphans could not be dropped: their read failed, or the transaction that drops `roles` was refused. */
export type OrphansFailure =
	| { readonly kind: "unread"; readonly failure: ReadFailure }
	| {
			readonly kind: "refused"
			readonly roles: Arr.NonEmptyReadonlyArray<string>
			readonly failure: StatementFailure
	  }

/** The stage of the one transaction that drops an installation's orphaned roles (MigrationStage `orphans`). */
const orphansStage: MigrationStage = { kind: "orphans" }

/**
 * The orphaned roles of `installations` under the session's role space among `orphans`, the answer of
 * orphanedRoles, dropped in one transaction of the session: the roles dropped, in code point order, none where there
 * were none, and then no step is sent.
 */
export const orphansDroppedOf = (
	session: MigrationSession,
	installations: ReadonlyArray<InstallationKey>,
	orphans: ReadonlyArray<string>
): Effect.Effect<ReadonlyArray<string>, OrphansFailure> => {
	const roles = Arr.map(
		installationRolesAmong(session.installation.roles, installations, orphans),
		(r) => r.role
	)
	return Arr.isReadonlyArrayNonEmpty(roles)
		? session
				.transaction([
					{
						stage: orphansStage,
						statement: oneShotStatement(emitCatalog({ kind: "dropRoles", roles }), [])
					}
				])
				.pipe(
					Effect.as(roles),
					Effect.mapError((failure): OrphansFailure => ({
						kind: "refused",
						roles,
						failure: decidingFailure(failure)
					}))
				)
		: Effect.succeed(roles)
}

/**
 * The orphaned roles of `installations`, read on the session in a step of their own and dropped
 * (orphansDroppedOf): dropDatabase's, on the maintenance database's session, once the database is gone.
 */
export const orphansDropped = (
	session: MigrationSession,
	installations: ReadonlyArray<InstallationKey>
): Effect.Effect<ReadonlyArray<string>, OrphansFailure> =>
	session.apart([oneShotStatement(orphanedRoles.sql, [])]).pipe(
		Effect.flatMap((answers) =>
			Effect.fromResult(apartRows(orphanedRoles, sentAnswer(answers, 0)))
		),
		Effect.mapError((failure): OrphansFailure => ({ kind: "unread", failure })),
		Effect.flatMap((orphans) => orphansDroppedOf(session, installations, orphans))
	)
