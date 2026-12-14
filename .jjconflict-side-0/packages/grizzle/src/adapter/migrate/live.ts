import { Array as Arr, Effect, Option, Result } from "effect"
import {
	DecoderUnreplicated,
	type MigrateError,
	type StatementFailure,
	stopped,
	WalLevelMinimal
} from "#adapter/migrate/errors.ts"
import type { MigrationSession } from "#adapter/migrate/session.ts"
import { oneShotStatement } from "#adapter/wire/batch.ts"
import type { InstallationKey } from "#compiler/plan/common.ts"
import { C, decoderLoginOf, emitCatalog, hashedRoleInSpace } from "#compiler/plan/migrate.ts"
import type { RoleSpace } from "#compiler/plan/migration.ts"
import type { DeploySnapshot } from "#compiler/plan/serve.ts"

/**
 * The live source's admission by migrate (physical/ddl/live.ts): an installation whose snapshot holds a decoder login
 * reads its changes by logical decoding, so the server's wal_level is one PostgreSQL 19 decodes at before any statement
 * of its folders runs (walLevelColumn, read by the survey, and liveSourceRefusal), and its decoder login holds the
 * replication right once its files commit
 * (grantReplicationRight), which no drafted file can give: the REPLICATION attribute and Amazon RDS's rds_replication
 * are two grants, and which one the migration identity may give only the server knows. The survey reads which one it may
 * give (ReplicationGiven); whether the decoder login holds the right is read once the files committed, by the one
 * statement that gives it where it holds none, since a folder that removes the live source drops the login and a later
 * one makes it again by the same name, without the right. The decoder login is the one the
 * snapshot's folders create, by the name the snapshot gives it (decoderLoginOf), whichever grizzle drafted them,
 * never the name the naming door mints now.
 */

/**
 * The decoder login of `snapshot`'s live source, by the name the snapshot gives it (decoderLoginOf), under the role
 * space `roles` (hashedRoleInSpace, within PostgreSQL's identifier by construction); none where it installs no live
 * source.
 */
export const decoderRole = (snapshot: DeploySnapshot, roles: RoleSpace): LiveDecoder => {
	const decoder = decoderLoginOf(snapshot.manifest.objects)
	return decoder.kind === "none"
		? noDecoder
		: { kind: "decoder", role: hashedRoleInSpace(roles, decoder.login) }
}

/** An installation's live source's decoder login: the role it logs in as, or none where it installs no live source. */
export type LiveDecoder =
	| { readonly kind: "decoder"; readonly role: string }
	| { readonly kind: "none" }

const noDecoder: LiveDecoder = { kind: "none" }

/** The server's wal_level, as the survey reads it beside the session's role. */
export const walLevelColumn: C.CatalogExpr = C.catalogCall("current_setting", [C.text("wal_level")])

/**
 * PostgreSQL 19's wal_level, as current_setting reads it: minimal, replica or logical (REL_19_0
 * src/backend/access/rmgrdesc/xlogdesc.c wal_level_options, whose hidden archive and hot_standby read as replica).
 */
const walLevels = ["minimal", "replica", "logical"] as const

/** One of PostgreSQL 19's wal_level values (walLevels). */
export type WalLevel = (typeof walLevels)[number]

/** The survey's wal_level text as PostgreSQL 19's level, none for a text no PostgreSQL 19 server reads it as. */
export const walLevelOf = (text: string): Option.Option<WalLevel> =>
	Arr.findFirst(walLevels, (level) => level === text)

/**
 * The refusal of the live source of the installation of key `key` on a server at `level`, none where PostgreSQL 19 decodes its WAL: at
 * replica, 19's default, logical decoding turns on by itself when the first logical slot is made, as the live leader
 * makes its source's (physical/ddl/live.ts), and off again, asynchronously, after the last is dropped
 * (logicaldecoding.sgml at REL_19_0, "automatically activated upon creation of the first logical replication slot"); at
 * logical it is always on; at minimal the WAL holds too little to decode, which no slot changes.
 */
export const liveSourceRefusal = (
	level: WalLevel,
	key: InstallationKey
): Option.Option<WalLevelMinimal> =>
	level === "minimal" ? Option.some(new WalLevelMinimal({ key })) : Option.none()

const self = C.from("pg_roles", "s")
const rdsReplication = C.from("pg_roles", "x")

/**
 * Whether the migration identity may give the REPLICATION attribute: it is a superuser or holds it. PostgreSQL 19 lets a
 * role that is no superuser give it where the role also holds CREATEROLE and ADMIN OPTION on the login (REL_19_0
 * src/backend/commands/user.c AlterRole), and both hold for the decoder login whenever its folders ran: they create it
 * as the migration identity, which needs CREATEROLE (CreateRole), and CreateRole makes a creator that is no superuser an
 * admin of the role it creates. So an identity like PlanetScale's `postgres`, NOSUPERUSER with REPLICATION and
 * CREATEROLE, gives the attribute (test/pg/migrate/decoder-again.test.ts, whose owner is such a role).
 */
export const attributeGrantColumn: C.CatalogExpr = C.asText(
	C.exists(
		C.query(
			[C.bool(true)],
			[self.item],
			[
				C.eq(self.col("rolname"), C.currentUser),
				C.or([self.col("rolsuper"), self.col("rolreplication")])
			]
		)
	)
)

/** Whether the migration identity may grant a membership in rds_replication: it stands, and the identity holds ADMIN. */
export const membershipGrantColumn: C.CatalogExpr = C.asText(
	C.exists(
		C.query(
			[C.bool(true)],
			[rdsReplication.item],
			[
				C.eq(rdsReplication.col("rolname"), C.literal("rds_replication", "name")),
				C.catalogCall("pg_has_role", [
					C.currentUser,
					rdsReplication.col("oid"),
					C.text("USAGE WITH ADMIN OPTION")
				])
			]
		)
	)
)

/**
 * What the migration identity may give a decoder login, from the survey's two reads of its privileges
 * (attributeGrantColumn, membershipGrantColumn): the REPLICATION attribute where it may give that, else a membership in
 * rds_replication where it may grant that, else neither.
 */
export const replicationGivenOf = (attribute: boolean, membership: boolean): C.ReplicationGiven => {
	if (attribute) {
		return "attribute"
	}
	return membership ? "rdsReplication" : "neither"
}

/**
 * Gives the decoder login `decoder` of the schema `schema`'s live source its replication right once its files
 * committed, where it holds none then: in one DO block (sql/catalog.ts replicationRightBlock), which reads whether it
 * holds the right and runs what the migration identity may give (`given`), refused where it may give neither; any
 * refusal, the server's or the session's failure under it, is DecoderUnreplicated carrying it. Nothing for a schema whose snapshot installs no live source.
 */
export const grantReplicationRight = Effect.fn("grantReplicationRight")(function* (
	session: MigrationSession,
	key: InstallationKey,
	live: LiveDecoder,
	given: C.ReplicationGiven
): Effect.fn.Return<void, MigrateError<DecoderUnreplicated>> {
	if (live.kind === "none") {
		return
	}
	const decoder = live.role
	const unreplicated = (failure: StatementFailure) =>
		stopped(new DecoderUnreplicated({ key, role: decoder, failure }))
	const answers = yield* Effect.mapError(
		session.apart([
			oneShotStatement(emitCatalog({ kind: "replicationRight", role: decoder, given }), [])
		]),
		unreplicated
	)
	const refused = Arr.findFirst(answers, Result.isFailure)
	if (Option.isSome(refused)) {
		return yield* unreplicated(refused.value.failure)
	}
})
