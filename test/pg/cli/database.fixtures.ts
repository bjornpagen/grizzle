/** What database.test.ts reads: its cases, and the run of one over @bjornpagen/grizzle/deploy's database Effects. */

import * as gDeploy from "@bjornpagen/grizzle/deploy"
import { assert, defined } from "@bjornpagen/testing/assert"
import { awaitFact } from "@bjornpagen/testing/fact"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Option, Redacted, Result, String as Str } from "effect"
import { ChildProcess } from "effect/process"
import { quoteIdent, quoteString } from "#compiler/core/text.ts"
import { pgPin } from "#test/support/env.ts"
import { parsedKey } from "#test/support/kernel/naming.ts"
import { noLockWait } from "#test/support/migrate/lock-wait.ts"
import {
	cli,
	commandConnections,
	configName,
	ownerOn,
	specConfig,
	workspace,
	writeConfig
} from "#test/support/pg/cli/support.ts"
import { openSession } from "#test/support/substrate/session.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** Which of the template and its copy a case drops first. */
interface DatabaseCase {
	readonly first: "template" | "copy"
}

export type DatabaseFeature = "the template dropped first" | "the copy dropped first"

export const databaseCases: Gen<DatabaseCase> = (source) => ({
	first: source.draw(element(["template", "copy"] as const))
})

/**
 * The statements that hold an autovacuum worker in a database, borrowed from qti-pie's file-database.db.test.ts: a table
 * whose analyze thresholds are 0, so one row written asks autovacuum to analyze it, and an expression index on a
 * function that, on a backend of no role (an autovacuum worker's, pg_stat_activity's usesysid NULL), sleeps while a
 * session holds, on the maintenance database `maintenance`, the advisory lock keyed by this database's oid, and returns
 * at once on a session of a role. The worker's ANALYZE evaluates the expression for each row it samples, so it stands in
 * the database until the lock is let go. Every name it reads is pg_catalog's, the one schema a worker's path keeps.
 */
const analyzedHeld = (maintenance: string): ReadonlyArray<string> => [
	"CREATE SCHEMA roleless",
	`CREATE FUNCTION roleless.held(x integer) RETURNS integer IMMUTABLE LANGUAGE plpgsql AS $$ BEGIN IF NOT EXISTS (SELECT FROM pg_catalog.pg_stat_activity WHERE pid = pg_catalog.pg_backend_pid() AND usesysid IS NOT NULL) THEN WHILE EXISTS (SELECT FROM pg_catalog.pg_locks AS l JOIN pg_catalog.pg_database AS d ON d.oid = l.objid WHERE l.locktype = 'advisory' AND l.database = (SELECT oid FROM pg_catalog.pg_database WHERE datname = ${quoteString(maintenance)}) AND l.classid = 0 AND l.objsubid = 1 AND l.granted AND d.datname = pg_catalog.current_database()) LOOP PERFORM pg_catalog.pg_sleep(0.1); END LOOP; END IF; RETURN x; END $$`,
	"CREATE TABLE roleless.analyzed (x integer) WITH (autovacuum_analyze_threshold = 0, autovacuum_analyze_scale_factor = 0)",
	"CREATE INDEX ON roleless.analyzed (roleless.held(x))",
	"INSERT INTO roleless.analyzed SELECT generate_series(1, 10)"
]

/**
 * A live source's leader as it streams, standing in a database dropped beneath it: a persistent logical slot made in
 * `database` as the leader makes its own (pool/live.ts), and a WAL sender of the database reading it, pg_recvlogical
 * logged in as the substrate's owner over verify-full TLS, never reconnecting (--no-loop), a child of the case's scope,
 * killed as it closes. The
 * slot's plugin is test_decoding, which needs no publication; a slot's drop and its WAL sender's end are the plugin's
 * nothing. Answers once the slot is active, its sender attached.
 */
const leaderStreaming = (database: string, slot: string) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		yield* openSession(substrate.cluster, {
			database,
			credentials: substrate.owner,
			label: "the live source's slot maker"
		}).pipe(
			Effect.flatMap((maker) =>
				maker.values(
					"SELECT pg_catalog.pg_create_logical_replication_slot($1::name, 'test_decoding', false)::text",
					[slot]
				)
			),
			Effect.scoped
		)
		const conninfo = `host=${pgPin.host} port=${String(substrate.cluster.port)} dbname=${database} user=${substrate.owner.role} sslmode=verify-full sslrootcert=${substrate.cluster.tls.caFile}`
		yield* ChildProcess.make(
			`${pgPin.prefix}/bin/pg_recvlogical`,
			["--no-loop", "--start", "--slot", slot, "--file", "/dev/null", "--dbname", conninfo],
			{
				env: { PGPASSWORD: Redacted.value(substrate.owner.password) },
				extendEnv: true,
				stdin: "ignore",
				stdout: "ignore",
				stderr: "ignore"
			}
		)
		yield* awaitFact(
			substrate.admin
				.queryValues(
					"SELECT s.active::text FROM pg_catalog.pg_replication_slots AS s WHERE s.slot_name = $1::name",
					[slot]
				)
				.pipe(Effect.map((rows) => (rows[0]?.[0] === "true" ? Option.some(rows) : Option.none())))
		)
	})

/** The failure an Effect ended with, asserted to be one. */
const failureOf = <A, E>(result: Result.Result<A, E>, what: string): E => {
	assert.ok(Result.isFailure(result), `${what} is refused`)
	return result.failure
}

/**
 * A case: a shop installation generated by the command line into a database no one has made yet. ensureDatabase makes
 * it, then takes it as it stands; migrate installs it; copyDatabase copies it, and the copy's drift matches its
 * snapshot; each of the two preloads pg_plan_advice in its sessions by a setting of its own. The case drops one of the
 * two first, which leaves every role, since the other still holds them, then the other, while an autovacuum worker
 * stands in it (analyzedHeld), and a live source's leader streams from a slot made in it (leaderStreaming), which drops
 * exactly the installation's roles and the slot, ending the leader's WAL sender; no database and no role of it is left,
 * and a drop again finds the database absent. A database dropped beneath its installation by a superuser leaves its
 * roles standing, which a migrate into the database made again adopts. A database standing under libc's C locale is
 * refused by ensureDatabase (DatabaseUnfit).
 */
export const databaseLifecycle = (c: DatabaseCase) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const schema = yield* substrate.schema({ create: false, label: "dbs" })
		const [template, copy, unfit, held, orphaned] = yield* Effect.forEach(
			["dbt", "dbc", "dbu", "dbv", "dbo"],
			(label) => substrate.schema({ create: false, label })
		)
		const made = [
			defined(template, "a name"),
			defined(copy, "a name"),
			defined(unfit, "a name"),
			defined(held, "a name"),
			defined(orphaned, "a name")
		]
		yield* Effect.addFinalizer(() =>
			Effect.forEach(
				made,
				(name) => substrate.superuser(`DROP DATABASE IF EXISTS ${quoteIdent(name)} WITH (FORCE)`),
				{ discard: true }
			)
		)
		const ws = yield* workspace("dbs")
		yield* substrate.cluster.budget.within("a deployment's run", commandConnections)
		const templateName = defined(template, "the template")
		const copyName = defined(copy, "the copy")
		const unfitName = defined(unfit, "the unfit database")
		const heldName = defined(held, "the database dropped under autovacuum")
		const orphanedName = defined(orphaned, "the database dropped beneath its installation")
		yield* writeConfig(ws, {
			schemas: [{ name: schema, fixture: "shop", version: 1, workload: "none" }],
			connection: ownerOn(substrate.cluster, templateName)
		})
		const generated = yield* cli(ws, ["generate", configName])
		assert.equal(generated.code, 0, `grizzle generate: ${generated.stderr}`)
		const config = yield* Effect.orDie(specConfig(ws))
		/** The deployment of the generated installation into `database`. */
		const into = (database: string): gDeploy.Deployment => ({
			migrations: `${ws}/migrations`,
			rolePrefixBytes: config.rolePrefixBytes,
			planAdvice: "pinned",
			connection: Effect.map(config.connection, (connection) => ({ ...connection, database }))
		})
		const maintenance = substrate.database
		/** The libraries `database`'s own setting has each of its sessions preload, as pg_db_role_setting holds it. */
		const preloads = (database: string) =>
			Effect.map(
				substrate.admin.queryValues(
					"SELECT coalesce((SELECT s.c FROM pg_catalog.pg_db_role_setting AS r JOIN pg_catalog.pg_database AS d ON d.oid = r.setdatabase, pg_catalog.unnest(r.setconfig) AS s(c) WHERE d.datname = $1::text AND r.setrole = 0 AND s.c LIKE 'session\\_preload\\_libraries=%'), '')",
					[database]
				),
				(rows) => String(rows[0]?.[0])
			)
		const first = yield* Effect.orDie(gDeploy.ensureDatabase(into(templateName), maintenance))
		assert.deepEqual(first, { database: templateName, outcome: "made" }, "ensureDatabase makes it")
		const madePreloads = yield* preloads(templateName)
		assert.ok(
			Str.includes("pg_plan_advice")(madePreloads),
			`a made database's sessions preload pg_plan_advice: ${madePreloads}`
		)
		const again = yield* Effect.orDie(gDeploy.ensureDatabase(into(templateName), maintenance))
		assert.deepEqual(
			again,
			{ database: templateName, outcome: "stood" },
			"and then takes it as it stands"
		)
		yield* Effect.orDie(
			gDeploy.migrate(
				into(templateName),
				parsedKey(schema),
				noLockWait,
				{ kind: "unstated" },
				{ kind: "immediate" }
			)
		)
		const roles = yield* Effect.orDie(gDeploy.roles(into(templateName), parsedKey(schema)))
		assert.ok(roles.length > 0, "the installation has roles")
		yield* Effect.orDie(
			gDeploy.copyDatabase(into(copyName), { maintenance, template: templateName })
		)
		const copiedPreloads = yield* preloads(copyName)
		assert.ok(
			Str.includes("pg_plan_advice")(copiedPreloads),
			`a copy's sessions preload pg_plan_advice, which CREATE DATABASE does not copy: ${copiedPreloads}`
		)
		const copied = yield* Effect.orDie(gDeploy.drift(into(copyName), parsedKey(schema)))
		assert.deepEqual(
			Arr.map(copied, (m): string => m.key),
			[schema],
			"the copy holds the installation, its catalog its snapshot's"
		)
		const [early, late] =
			c.first === "template" ? [templateName, copyName] : [copyName, templateName]
		const earlyDrop = yield* Effect.orDie(gDeploy.dropDatabase(into(early), maintenance))
		assert.deepEqual(
			earlyDrop,
			{ database: early, outcome: "dropped", roles: [] },
			"the first drop leaves every role, which the other database holds"
		)
		const standing = yield* Effect.orDie(gDeploy.roles(into(late), parsedKey(schema)))
		assert.deepEqual(standing, roles, "the other database's installation keeps its roles")
		const slot = `${late}_leader`
		yield* leaderStreaming(late, slot)
		const lateDrop = yield* Effect.orDie(gDeploy.dropDatabase(into(late), maintenance))
		const slots = yield* substrate.admin.queryValues(
			"SELECT count(*)::int4 FROM pg_catalog.pg_replication_slots WHERE slot_name = $1::name",
			[slot]
		)
		assert.equal(Number(slots[0]?.[0]), 0, "the drop drops the slot a leader streamed from")
		assert.deepEqual(
			lateDrop,
			{ database: late, outcome: "dropped", roles },
			"the last drop drops exactly the installation's roles"
		)
		const left = yield* substrate.admin.queryValues(
			"SELECT (SELECT count(*)::int4 FROM pg_catalog.pg_database WHERE datname = ANY($1::text[])), (SELECT count(*)::int4 FROM pg_catalog.pg_roles WHERE rolname = ANY($2::text[]))",
			[[templateName, copyName], [...roles]]
		)
		assert.deepEqual(
			Arr.map(defined(left[0], "the counts"), Number),
			[0, 0],
			"no database and no role of the installation is left"
		)
		const absent = yield* Effect.orDie(gDeploy.dropDatabase(into(late), maintenance))
		assert.deepEqual(
			absent,
			{ database: late, outcome: "absent", roles: [] },
			"a drop again finds it absent"
		)
		/**
		 * The deployment into a database dropped beneath its installation, as an operator drops one (DROP DATABASE WITH (FORCE)), leaves the
		 * installation's roles standing with nothing depending on them; a database made again under the same name holds
		 * no ledger of it, and migrate adopts them: it drops them before the first file, which creates them again
		 * (adapter/migrate/orphans.ts), where PostgreSQL refuses a CREATE ROLE of a role that stands (42710).
		 */
		const orphanedInto = into(orphanedName)
		yield* Effect.orDie(gDeploy.ensureDatabase(orphanedInto, maintenance))
		yield* Effect.orDie(
			gDeploy.migrate(
				orphanedInto,
				parsedKey(schema),
				noLockWait,
				{ kind: "unstated" },
				{ kind: "immediate" }
			)
		)
		const installed = yield* Effect.orDie(gDeploy.roles(orphanedInto, parsedKey(schema)))
		yield* substrate.superuser(`DROP DATABASE ${quoteIdent(orphanedName)} WITH (FORCE)`)
		const orphans = yield* substrate.admin.queryValues(
			"SELECT count(*)::int4 FROM pg_catalog.pg_roles WHERE rolname = ANY($1::text[])",
			[[...installed]]
		)
		assert.equal(
			Number(orphans[0]?.[0]),
			installed.length,
			"the dropped database leaves its installation's roles standing"
		)
		yield* Effect.orDie(gDeploy.ensureDatabase(orphanedInto, maintenance))
		const adopted = yield* Effect.result(
			gDeploy.migrate(
				orphanedInto,
				parsedKey(schema),
				noLockWait,
				{ kind: "unstated" },
				{ kind: "immediate" }
			)
		)
		assert.ok(
			Result.isSuccess(adopted),
			`migrate installs again over the roles a dropped database left: ${Result.isFailure(adopted) ? adopted.failure.message : ""}`
		)
		const readopted = yield* Effect.orDie(gDeploy.roles(orphanedInto, parsedKey(schema)))
		assert.deepEqual(readopted, installed, "the installation holds the same roles again")
		const orphanedDrop = yield* Effect.orDie(gDeploy.dropDatabase(orphanedInto, maintenance))
		assert.deepEqual(
			orphanedDrop,
			{ database: orphanedName, outcome: "dropped", roles: installed },
			"its drop drops them"
		)
		yield* substrate.superuser(
			`CREATE DATABASE ${quoteIdent(unfitName)} TEMPLATE template0 ENCODING 'SQL_ASCII' LOCALE_PROVIDER libc LOCALE 'C'`
		)
		const unfitRun = yield* Effect.result(gDeploy.ensureDatabase(into(unfitName), maintenance))
		const refused = failureOf(unfitRun, "ensureDatabase of a database under libc's C")
		assert.ok(
			refused instanceof gDeploy.MigrateError && refused.reason instanceof gDeploy.DatabaseUnfit,
			`ensureDatabase refuses a database under another locale: ${refused.message}`
		)
		/**
		 * A deployment of an identity that holds no pg_signal_backend, as a cluster's owner on Amazon RDS or qti-pie's
		 * holds none: CREATEDB and SET on session_preload_libraries alone. Its database is dropped while an autovacuum
		 * worker stands in it (analyzedHeld), which a drop WITH (FORCE) refuses such an identity (42501), and which a
		 * drop without it leaves PostgreSQL to end. The parameter's grant is the bootstrap superuser's, which the role's own
		 * release (DROP OWNED as the owner) leaves, so the case revokes it first.
		 */
		const dropper = yield* substrate.role(heldName, "dropper")
		yield* substrate.superuser(`ALTER ROLE ${quoteIdent(dropper.role)} CREATEDB`)
		yield* substrate.superuser(
			`GRANT SET ON PARAMETER session_preload_libraries TO ${quoteIdent(dropper.role)}`
		)
		yield* Effect.addFinalizer(() =>
			Effect.orDie(
				substrate.superuser(
					`REVOKE SET ON PARAMETER session_preload_libraries FROM ${quoteIdent(dropper.role)}`
				)
			)
		)
		const asDropper = (database: string): gDeploy.Deployment => ({
			...into(database),
			connection: Effect.flatMap(config.connection, (connection) =>
				connection.transport.kind === "directTls" &&
				connection.transport.credential.kind === "password"
					? Effect.succeed({
							driver: connection.driver,
							transport: {
								...connection.transport,
								credential: {
									kind: "password" as const,
									password: () => Effect.succeed(dropper.password)
								}
							},
							database,
							roleSpace: connection.roleSpace,
							role: dropper.role,
							signIn: connection.signIn
						})
					: Effect.die(new Error("the case's configuration connects over TLS by password"))
			)
		})
		yield* Effect.orDie(gDeploy.ensureDatabase(asDropper(heldName), maintenance))
		const holder = yield* openSession(substrate.cluster, {
			database: maintenance,
			credentials: substrate.owner,
			label: "the autovacuum worker's holder"
		})
		yield* holder.values(
			"SELECT pg_catalog.pg_advisory_lock(d.oid::int8) FROM pg_catalog.pg_database AS d WHERE d.datname = $1::text",
			[heldName]
		)
		yield* openSession(substrate.cluster, {
			database: heldName,
			credentials: substrate.owner,
			label: "the held table's maker"
		}).pipe(
			Effect.flatMap((maker) =>
				Effect.forEach(analyzedHeld(maintenance), (sql) => maker.query(sql, []), {
					discard: true
				})
			),
			Effect.scoped
		)
		/**
		 * The autovacuum workers analyzing the held table, by the SHARE UPDATE EXCLUSIVE lock each holds on it in the
		 * database: pg_locks shows every backend's locks to every role, where pg_stat_activity hides a worker's
		 * backend_type from a role without pg_read_all_stats. The launcher reaches the database within its
		 * autovacuum_naptime, a minute by default, so each read waits a hundredth of a second on the server before it
		 * reads: polled back to back, the wait spent its minute of CPU and hung the case on a busy cluster.
		 */
		const workers = holder.values(
			"SELECT count(*)::int4 FROM pg_catalog.pg_sleep(0.01), pg_catalog.pg_locks AS l JOIN pg_catalog.pg_database AS d ON d.oid = l.database WHERE d.datname = $1::text AND l.locktype = 'relation' AND l.mode = 'ShareUpdateExclusiveLock' AND l.granted",
			[heldName]
		)
		yield* awaitFact(
			workers.pipe(
				Effect.map((rows) => (Number(rows[0]?.[0]) > 0 ? Option.some(rows) : Option.none()))
			)
		)
		const heldDrop = yield* Effect.orDie(gDeploy.dropDatabase(asDropper(heldName), maintenance))
		yield* holder.values("SELECT pg_catalog.pg_advisory_unlock_all()", [])
		assert.deepEqual(
			heldDrop,
			{ database: heldName, outcome: "dropped", roles: [] },
			"a database is dropped while an autovacuum worker stands in it, by an identity with no pg_signal_backend"
		)
		const reached: DatabaseFeature =
			c.first === "template" ? "the template dropped first" : "the copy dropped first"
		return reached
	})
