import { Array as Arr, Effect, FileSystem, Order, String as Str } from "effect"
import { grizzleAsk, type Question } from "#oracle/commands.ts"
import { OracleError, RunBroken } from "#oracle/errors.ts"
import type { Home } from "#oracle/home.ts"
import type { PreparedConfig, Side } from "#oracle/prepare.ts"
import { checked, literal, quoted, shell } from "#oracle/process.ts"

/**
 * The PostgreSQL 19 clusters and databases the oracle's database tiers hold: each a cluster of its own, held by
 * pg-held for a scope, one database in it that a side installs, the configurations a side's commands over it read,
 * and psql over its socket.
 */

/**
 * How long a database's `grizzle migrate` waits for a folder's locks: the database is a cluster of the oracle's own, which
 * nothing else holds, so any wait is a fault of the run.
 *
 * @limitKind derived
 * @owner oracle
 * @unit seconds
 * @scope one migrate of a database no other session holds
 */
export const lockWaitSeconds = 10

/**
 * The name of a side's cluster for one configuration of a run: its run's stamp (which carries the run's process),
 * its entry and the configuration's index, so no two runs, entries or configurations share a cluster or its roles.
 */
export const clusterName = (
	stamp: string,
	entry: string,
	index: number,
	role: Side["role"]
): string => `grizzle-oracle-${stamp}-${entry}-${String(index)}-${role}`

/** The directory of a held cluster's socket. */
const socketOf = (home: Home, cluster: string): string => `${home.runtime}/postgresql-${cluster}`

/** The database each database installs its configuration into. */
export const databaseName = "oracle"

/**
 * The session settings every read of a database runs under, so a value's text depends on the value alone, never on the
 * environment psql was started in.
 */
const readSettings =
	"-c TimeZone=UTC -c DateStyle=ISO -c IntervalStyle=postgres -c bytea_output=hex -c extra_float_digits=3"

/** Where a database is reached: its socket's directory and its port. */
export interface Database {
	readonly socket: string
	readonly port: number
}

/** A held cluster's port, which names its socket file (`.s.PGSQL.<port>`), checked a port. */
export const databaseOf = Effect.fn("databaseOf")(function* (home: Home, cluster: string) {
	const fs = yield* FileSystem.FileSystem
	const socket = socketOf(home, cluster)
	const names = yield* fs.readDirectory(socket)
	const ports = Arr.flatMap(names, (name) => {
		const port = Number(Str.slice(".s.PGSQL.".length)(name))
		return Str.startsWith(".s.PGSQL.")(name) &&
			!Str.endsWith(".lock")(name) &&
			Number.isInteger(port)
			? [port]
			: []
	})
	if (ports.length !== 1) {
		return yield* new OracleError({
			reason: new RunBroken({
				detail: `${socket} holds ${String(ports.length)} PostgreSQL sockets, not one`
			})
		})
	}
	const database: Database = { socket, port: ports[0] ?? 0 }
	return database
})

/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * The configuration a database's commands read: the prepared configuration's own, its connection replaced by the database's,
 * over its Unix socket as the account that owns the cluster. v1's is a defineConfig whose connection is an Effect, its
 * logins signed in by peer; v2's a plain object whose connection is a function of node-postgres's client settings.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * The configuration a database's commands read: the prepared configuration's own, over the database's Unix socket as the
 * account that owns the cluster. v1's is a defineConfig whose connection is an Effect, its logins signed in by peer;
 * v2's is the prepared configuration itself, the module setting the PostgreSQL environment v2's migrate connects by
 * (PGHOST, PGPORT, PGDATABASE, PGUSER) as the command loads it, since v2 reads its database from the environment.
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
 */
export const databaseConfigText = (
	side: Side,
	config: PreparedConfig,
	database: Database,
	account: string
): string =>
	side.cli === "v1"
		? `import * as g from "@bjornpagen/grizzle"
import { Effect } from "effect"
import pg from "pg"
import base from ${literal(`./${config.file}`)}

export default g.defineConfig({
	...base,
	connection: Effect.succeed({
		driver: pg,
		transport: { kind: "unixSocket", directory: ${literal(database.socket)}, port: ${String(database.port)} },
		database: ${literal(databaseName)},
		roleSpace: { kind: "stems" },
		role: ${literal(account)},
		signIn: () => Effect.succeed({ kind: "peer" })
	})
})
`
		: `import base from ${literal(`./${config.file}`)}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export default {
	...base,
	connection: () => ({
		host: ${literal(database.socket)},
		port: ${String(database.port)},
		database: ${literal(databaseName)},
		user: ${literal(account)}
	})
}
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
process.env.PGHOST = ${literal(database.socket)}
process.env.PGPORT = ${literal(String(database.port))}
process.env.PGDATABASE = ${literal(databaseName)}
process.env.PGUSER = ${literal(account)}

export default base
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
`

/** psql over a database's socket as the cluster's owner, under the read settings, stopping at the first error. */
export const psql = (
	at: Database,
	account: string,
	database: string,
	args: ReadonlyArray<string>,
	cwd: string
) =>
	checked(
		"psql",
		"psql",
		[
			"-X",
			"-q",
			"-At",
			"-v",
			"ON_ERROR_STOP=1",
			"-h",
			at.socket,
			"-p",
			String(at.port),
			"-U",
			account,
			"-d",
			database,
			...args
		],
		{ cwd, env: { PGOPTIONS: readSettings } }
	)

/**
 * How two multisets of lines differ: the lines the reference's holds more often than the candidate's, and the lines
 * the candidate's holds more often, each in code point order, a line once for each surplus copy.
 */
interface LinesDiff {
	readonly onlyReference: ReadonlyArray<string>
	readonly onlyCandidate: ReadonlyArray<string>
}

export const linesDiff = (reference: string, candidate: string): LinesDiff => {
	const sorted = (text: string) =>
		Arr.sort(Arr.filter(Str.split(text, "\n"), Str.isNonEmpty), Order.String)
	const r = sorted(reference)
	const c = sorted(candidate)
	const onlyReference: Array<string> = []
	const onlyCandidate: Array<string> = []
	let i = 0
	let j = 0
	while (i < r.length || j < c.length) {
		const a = r[i]
		const b = c[j]
		if (b === undefined || (a !== undefined && a < b)) {
			onlyReference.push(a ?? "")
			i++
		} else if (a === undefined || b < a) {
			onlyCandidate.push(b)
			j++
		} else {
			i++
			j++
		}
	}
	return { onlyReference, onlyCandidate }
}

/** A side's prepared configuration, the cluster it owns, and where its commands' environments and outputs go. */
export interface Held {
	readonly side: Side
	readonly config: PreparedConfig
	readonly cluster: string
	readonly out: string
}

/** The configuration file a side's commands over its own database read, and the one over the other side's database. */
export const ownConfig = "oracle-own.config.ts"
export const otherConfig = "oracle-other.config.ts"

/** Runs a command of a held side over the database a configuration file names. */
export const askOn = (held: Held, file: string, asked: Question, run: string) =>
	grizzleAsk(
		held.side,
		held.config,
		file,
		asked,
		`${run}/${held.side.role}`,
		`${held.out}/env-${asked.kind}-${file}`
	)

/**
 * A side's cluster, held for the scope: a unit of grizzle's slice runs pg-held over a holder that marks the
 * cluster up and waits; when the scope closes, however it closes, the unit is stopped, which ends the hold and stops
 * the cluster, and the cluster's data directory is removed, so no database outlives its run.
 */
export const holdCluster = (home: Home, run: string, cluster: string) =>
	Effect.acquireRelease(
		Effect.andThen(
			checked(
				`hold ${cluster}`,
				"systemd-run",
				[
					"--user",
					"--quiet",
					"--collect",
					"--slice=grizzle.slice",
					"-u",
					cluster,
					`--working-directory=${run}`,
					"--",
					`${home.user}/.local/libexec/metis-box/pg-held`,
					cluster,
					"--",
					"/bin/bash",
					"-c",
					`echo up > ${quoted(`${run}/${cluster}.up`)} && exec sleep infinity`
				],
				{ cwd: run, env: {} }
			),
			shell(
				`wait for ${cluster}`,
				`until [ -e ${quoted(`${run}/${cluster}.up`)} ]; do
	systemctl --user is-active -q ${quoted(cluster)} || { echo "${cluster} ended before its cluster came up" >&2; exit 1; }
	inotifywait -q -q -t 5 -e create ${quoted(run)} || true
done`,
				{ cwd: run, env: {} }
			)
		),
		() =>
			Effect.ignore(
				shell(
					`release ${cluster}`,
					`systemctl --user stop ${quoted(cluster)} || true
rm -rf ${quoted(`${home.user}/.local/var/postgres/${cluster}`)}`,
					{ cwd: run, env: {} }
				)
			)
	)

/**
 * Makes the database a side installs on a held cluster, loading pg_plan_advice in its every session (plan advice On,
 * as PostgreSQL 19 serves it) and logging every statement, which the plan assertions read back.
 */
export const createDatabase = Effect.fn("createDatabase")(function* (
	at: Database,
	account: string,
	run: string
) {
	yield* psql(at, account, "postgres", ["-c", `create database ${databaseName}`], run)
	yield* psql(
		at,
		account,
		"postgres",
		["-c", `alter database ${databaseName} set session_preload_libraries = 'pg_plan_advice'`],
		run
	)
	yield* psql(
		at,
		account,
		"postgres",
		["-c", `alter database ${databaseName} set log_statement = 'all'`],
		run
	)
})

/** Writes a held side's configuration over a database, as `file` beside the side's own. */
export const writeConfig = Effect.fn("writeConfig")(function* (
	held: Held,
	file: string,
	at: Database,
	account: string
) {
	const fs = yield* FileSystem.FileSystem
	yield* fs.writeFileString(
		`${held.config.dir}/${file}`,
		databaseConfigText(held.side, held.config, at, account)
	)
})
