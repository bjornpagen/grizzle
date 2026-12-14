/**
 * No login of an installation can read another installation by replication, against PostgreSQL 19: the web fixture's
 * installation (packages/run/test/fixtures/web.install.sql) installed beside a co-tenant's table in one database, its
 * login `l_qti_web` tries each way replication offers into the database, and PostgreSQL refuses each with 42501.
 * REPLICATION is a whole-cluster read (a database walsender may BASE_BACKUP every database's files, a test_decoding
 * slot decodes every table whatever publication exists; postinit.c, slot.c CheckSlotPermissions, walsender.c
 * exec_replication_command), so no installation's role holds it and the installation creates no publication.
 *
 * Oracle: PostgreSQL's privilege checks, against what an installation's login may reach (its own grants alone).
 *
 * Features: each attempt.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import {
	Database,
	type PgMember,
	Template,
	type TemplateDatabase
} from "@bjornpagen/testing/resources"
import { Effect, FileSystem } from "effect"
import * as Pg from "pg"

/**
 * The CPU a worker may spend opening the installation's template: one install of a few dozen statements and the
 * co-tenant's table.
 *
 * @limitKind provisional
 * @owner the runtime's PostgreSQL tests (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build of web.install.sql and the co-tenant on one member
 * @guards a build that hangs or grows holds a worker without bound
 */
const templateBudgetMillis = 30_000

/** The installation's SQL file. */
const installFile = new URL("../../../packages/run/test/fixtures/web.install.sql", import.meta.url)
	.pathname

/** Another installation's table in the same database, holding a row no login of `qti` may read. */
const coTenant =
	"CREATE SCHEMA metis; CREATE TABLE metis.secret (k text PRIMARY KEY); INSERT INTO metis.secret VALUES ('metis-only')"

/** The installation and its co-tenant, built once per member by the bootstrap superuser. */
const installed = Template.database({
	declaredIn: import.meta,
	name: "replication-fence",
	content: "packages/run/test/fixtures/web.install.sql",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const sql = yield* Effect.orDie(fs.readFileString(installFile))
			yield* Effect.acquireUseRelease(
				Effect.promise(() => connected(superuser(target.member, target.name))),
				(client) => Effect.promise(() => client.query(sql).then(() => client.query(coTenant))),
				(client) => Effect.promise(() => client.end())
			)
		})
})

/** The member's bootstrap superuser over its socket, in `database`. */
const superuser = (member: PgMember, database: string): Pg.ClientConfig => ({
	host: member.socket,
	port: member.port,
	user: bootstrapSuperuser(),
	database
})

/** The installation's login, as a deployment connects it. */
const login = (member: PgMember, database: string): Pg.ClientConfig => ({
	user: "l_qti_web",
	password: "web",
	database,
	port: member.port,
	...(member.tls.kind === "tls"
		? { host: "localhost", ssl: { ca: member.tls.ca, servername: "localhost" } }
		: { host: member.socket })
})

const connected = (config: Pg.ClientConfig): Promise<Pg.Client> => {
	const client = new Pg.Client(config)
	return client.connect().then(() => client)
}

/** A server error's SQLSTATE, or what else the attempt failed with. */
const codeOf = (error: unknown): string =>
	typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
		? error.code
		: `not a server error: ${String(error)}`

/** `text` as the login on its own connection, settled to the SQLSTATE it ended with, or `none` when it ran. */
const asLogin = (config: Pg.ClientConfig, text: string): Effect.Effect<string> =>
	Effect.acquireUseRelease(
		Effect.tryPromise({ try: () => connected(config), catch: codeOf }),
		(client) => Effect.tryPromise({ try: () => client.query(text), catch: codeOf }),
		(client) => Effect.promise(() => client.end())
	).pipe(Effect.match({ onSuccess: () => "none", onFailure: (code) => code }))

/** A database walsender's connection (`replication=database`), which @types/pg does not declare. */
const walsender = (
	config: Pg.ClientConfig
): Pg.ClientConfig & { readonly replication: "database" } => ({
	...config,
	replication: "database"
})

const attempts = [
	"a database walsender",
	"a test_decoding slot",
	"a pgoutput slot",
	"a read of the co-tenant's table"
] as const

type Attempt = (typeof attempts)[number]

/** What the login sends for `attempt`, settled to the SQLSTATE PostgreSQL answered. */
const tried = (attempt: Attempt, config: Pg.ClientConfig): Effect.Effect<string> => {
	switch (attempt) {
		case "a database walsender":
			return asLogin(walsender(config), "IDENTIFY_SYSTEM")
		case "a test_decoding slot":
			return asLogin(
				config,
				"SELECT pg_create_logical_replication_slot('fence', 'test_decoding', true)"
			)
		case "a pgoutput slot":
			return asLogin(config, "SELECT pg_create_logical_replication_slot('fence', 'pgoutput', true)")
		case "a read of the co-tenant's table":
			return asLogin(config, "SELECT k FROM metis.secret")
	}
}

/**
 * Each way into another installation by replication is refused to the installation's login (42501, insufficient
 * privilege), and its catalog holds no role with REPLICATION and no publication.
 */
export const noLoginOfAnInstallationReadsAnotherByReplication = property.exhaust(
	finite((source) => source.draw(element(attempts))),
	{
		needs: { db: Database.fresh(installed) },
		situations: [],
		check:
			({ db }) =>
			(attempt) =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const answered = yield* tried(attempt, login(clone.member, clone.name))
						assert.equal(answered, "42501", attempt)
						const catalog = yield* Effect.acquireUseRelease(
							Effect.promise(() => connected(superuser(clone.member, clone.name))),
							(client) =>
								Effect.promise(() =>
									client.query<{ readonly replicating: string; readonly publications: string }>(
										"SELECT (SELECT count(*) FROM pg_roles WHERE rolreplication AND rolname IN ('l_qti_web', 'r_qti_author', 'w_qti_author'))::text AS replicating, (SELECT count(*) FROM pg_publication)::text AS publications"
									)
								),
							(client) => Effect.promise(() => client.end())
						)
						assert.deepEqual(
							catalog.rows,
							[{ replicating: "0", publications: "0" }],
							"the installation's catalog"
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "PostgreSQL's privilege checks against the login's own grants"
		},
		box: "every way replication offers into a database (a database walsender, a test_decoding or pgoutput slot) and a plain read of the co-tenant",
		kept: [],
		kills: []
	}
)
