import {
	Array as Arr,
	Clock,
	Duration,
	Effect,
	Fiber,
	Option,
	Schedule,
	String as Str
} from "effect"
import { planClean } from "#oracle/commands.ts"
import {
	askOn,
	clusterName,
	createDatabase,
	type Database,
	databaseName,
	databaseOf,
	type Held,
	holdCluster,
	linesDiff,
	lockWaitSeconds,
	otherConfig,
	ownConfig,
	psql,
	writeConfig
} from "#oracle/databases.ts"
import { session } from "#oracle/db.ts"
import type { Home } from "#oracle/home.ts"
import type { Json } from "#oracle/json.ts"
import type { PreparedConfig, Side } from "#oracle/prepare.ts"
import { quoted, shell } from "#oracle/process.ts"
import { serve } from "#oracle/serve.ts"
import {
	bijectionSql,
	catalogSql,
	copyBeforeSql,
	digestStatementsSql,
	stampWindowAround,
	ownSchemas
} from "#oracle/sql.ts"
import { compileConfig, dropMigrations } from "#oracle/tier1.ts"
import { routesIn } from "#oracle/workload/routes.ts"
import { runWorkload, workload } from "#oracle/workload/run.ts"

/**
 * How often the lock audit reads pg_locks while a migration runs: often enough to see every lock a statement of a
 * migration holds for longer than a page's write.
 *
 * @limitKind provisional
 * @owner oracle
 * @unit milliseconds
 * @scope one migrate's lock audit on a local database
 */
const lockPollMs = 5

/** Each relation's file node, schema-qualified, one line each: a migration that changes one rewrote it. */
const fileNodesSql = `select line from (select format('%I.%I', n.nspname, c.relname) || ' ' || c.relfilenode::text as line from pg_class c join pg_namespace n on n.oid = c.relnamespace where ${ownSchemas} and c.relkind in ('r', 'p', 'm', 'i')) lines order by line collate "C"`

/** Every lock other sessions hold on a relation of the installation, by relation and mode. */
const heldLocksSql = (own: number): string =>
	`select line from (select distinct coalesce(l.relation::regclass::text, l.locktype) || ' ' || l.mode as line from pg_locks l where l.pid <> ${String(own)} and l.granted and l.locktype in ('relation', 'object', 'advisory')) lines order by line collate "C"`

/** A database a link of a chain migrates: its held configuration and its cluster's database. */
interface Migrated {
	readonly held: Held
	readonly at: Database
}

/** The lines of a read of the chain's database. */
const read = (at: Database, account: string, run: string, sql: ReadonlyArray<string>) =>
	Effect.map(psql(at, account, databaseName, sql, run), (ran) =>
		Arr.filter(Str.split(ran.stdout, "\n"), Str.isNonEmpty)
	)

/** A table's name from a digest line (`<schema.table> <rows> <sha256>`). */
const tableOf = (line: string): string =>
	Option.getOrElse(Arr.head(Str.split(line, " ")), () => line)

/**
 * The audit of one migrate of a populated database: the lock modes every other session held while it ran, the
 * relations it rewrote (their file nodes changed), and its bijection: every table is copied whole before it, and
 * after it each table the migration kept holds the same rows over the columns it kept (a digest of the copy and of
 * the table over those columns), and no table the migration dropped held a row. Its differences (data a migration lost) and its audit (locks and rewrites, which the candidate's
 * format migration is compared against).
 */
const auditedMigrate = Effect.fn("auditedMigrate")(function* (
	migrated: Migrated,
	account: string,
	run: string,
	label: string
) {
	const copyFile = `${run}/oracle-copy-before.sql`
	const bijectionFile = `${run}/oracle-bijection.sql`
	yield* shell(
		"write the bijection statements",
		`cat > ${quoted(copyFile)} <<'SQL'\n${copyBeforeSql}\nSQL\ncat > ${quoted(bijectionFile)} <<'SQL'\n${bijectionSql}\nSQL`,
		{ cwd: run, env: {} }
	)
	yield* read(migrated.at, account, run, ["-f", copyFile])
	const nodesBefore = yield* read(migrated.at, account, run, ["-c", fileNodesSql])
	const locks = new Set<string>()
	const ran = yield* Effect.scoped(
		Effect.gen(function* () {
			const own = yield* session({
				socket: migrated.at.socket,
				port: migrated.at.port,
				database: databaseName,
				user: account
			})
			const sampler = yield* Effect.forkScoped(
				own.rows(heldLocksSql(own.pid)).pipe(
					Effect.tap((rows) =>
						Effect.sync(() => {
							for (const row of rows) {
								locks.add(row[0] ?? "")
							}
						})
					),
					Effect.repeat(Schedule.spaced(Duration.millis(lockPollMs))),
					Effect.ignore
				)
			)
			const migrate = yield* askOn(
				migrated.held,
				ownConfig,
				{ kind: "migrate", lockWaitSeconds },
				run
			)
			yield* Fiber.interrupt(sampler)
			return migrate
		})
	)
	const nodesAfter = yield* read(migrated.at, account, run, ["-c", fileNodesSql])
	const bijection = yield* read(migrated.at, account, run, ["-f", bijectionFile])
	const sides = (which: string) =>
		Arr.map(
			Arr.filter(bijection, (line) => Str.includes(` ${which} `)(line)),
			(line) => Str.replace(` ${which} `, " ")(line)
		)
	const changed = linesDiff(Arr.join(sides("before"), "\n"), Arr.join(sides("after"), "\n"))
	const dropped = Arr.filter(
		bijection,
		(line) => Str.startsWith("dropped ")(line) && !Str.endsWith(" 0")(line)
	)
	const rewrites = linesDiff(Arr.join(nodesBefore, "\n"), Arr.join(nodesAfter, "\n"))
	return {
		differences: [
			...(ran.status === 0
				? []
				: [`${label}: migrate ended with status ${String(ran.status)}: ${Str.trim(ran.stderr)}`]),
			...Arr.map(
				changed.onlyReference,
				(line) =>
					`${label}: rows of ${tableOf(line)} changed across the migration over its kept columns (before ${line})`
			),
			...Arr.map(dropped, (line) => `${label}: ${line} rows, a table the migration dropped`)
		],
		audit: [
			...Arr.map(Arr.fromIterable(locks).sort(), (lock) => `${label}: lock ${lock}`),
			...Arr.map(rewrites.onlyCandidate, (line) => `${label}: rewrote ${tableOf(line)}`)
		]
	}
})

/**
 * Installs a configuration's migrations directory into a held database: writes its configuration over the database,
 * then migrates.
 */
const install = (migrated: Migrated, account: string, run: string) =>
	Effect.andThen(
		writeConfig(migrated.held, ownConfig, migrated.at, account),
		askOn(migrated.held, ownConfig, { kind: "migrate", lockWaitSeconds }, run)
	)

/** Restores the migrations directory a compile kept under `out/<which>` as the configuration's own. */
const useKept = (config: PreparedConfig, out: string, which: "committed" | "history" | "fresh") =>
	shell(
		`use ${config.label}'s ${which} migrations`,
		`${dropMigrations(config)}
mkdir -p ${quoted(config.migrations)}
if [ -d ${quoted(`${out}/${which}`)} ]; then cp -a ${quoted(`${out}/${which}`)}/. ${quoted(config.migrations)}/; fi`,
		{ cwd: config.dir, env: {} }
	)

/** One link of a chain as the oracle runs it: the side of its grizzle commit, and its consumer's configuration. */
export interface Link {
	readonly side: Side
	readonly config: PreparedConfig
	/** The link's own run directory, where its consumer was prepared and its compiles keep their outputs. */
	readonly run: string
}

/** Where a link's compile keeps its outputs (tier1.ts compileConfig). */
const outOf = (link: Link): string => `${link.run}/${link.side.role}/out/${link.config.label}`

/**
 * A historical chain for one configuration (corpus.ts Chain): the consumer's committed history at each link's grizzle
 * installed, populated by the first link's test host with the entry's workload, then migrated link by link to the
 * last (the reference), the last link drafting over its committed history as a repin does; each migrate audited
 * (bijection, locks, rewrites). Then the candidate's drift and plan over the migrated database must be clean (the
 * format format migration tier 1's gate); a fresh install at the last link must have the migrated database's catalog (path
 * independence); the last migrate, interrupted at its first statement and run again, must end where the uninterrupted
 * one did; and drift of both sides must find each tamper of the fresh install's catalog. It returns its differences, its
 * audit, and the candidate's own commands (drift and plan) with their status and output, for the report's tally.
 */
export const chainRun = Effect.fn("chainRun")(function* (
	home: Home,
	account: string,
	run: string,
	stamp: string,
	entry: string,
	index: number,
	links: readonly [Link, ...ReadonlyArray<Link>],
	candidate: Link,
	claims: readonly [Json, ...ReadonlyArray<Json>],
	seed: number
) {
	const first = links[0]
	const last = Arr.lastNonEmpty(links)
	const names = {
		chain: clusterName(stamp, entry, index, "reference"),
		fresh: clusterName(stamp, `${entry}-fresh`, index, "reference"),
		interrupted: clusterName(stamp, `${entry}-interrupted`, index, "reference")
	}
	yield* holdCluster(home, run, names.chain)
	yield* holdCluster(home, run, names.fresh)
	yield* holdCluster(home, run, names.interrupted)
	const chain = yield* databaseOf(home, names.chain)
	const fresh = yield* databaseOf(home, names.fresh)
	const interrupted = yield* databaseOf(home, names.interrupted)
	for (const at of [chain, fresh, interrupted]) {
		yield* createDatabase(at, account, run)
	}
	const differences: Array<string> = []
	const audit: Array<string> = []
	const candidateRan: Array<{ readonly status: number; readonly output: string }> = []
	const heldOf = (link: Link, cluster: string): Held => ({
		side: link.side,
		config: link.config,
		cluster,
		out: outOf(link)
	})
	for (const link of links) {
		yield* compileConfig(link.run, link.side, link.config)
		yield* useKept(link.config, outOf(link), link === last ? "history" : "committed")
	}
	const installed = yield* install({ held: heldOf(first, names.chain), at: chain }, account, run)
	const installedToo = yield* install(
		{ held: heldOf(first, names.interrupted), at: interrupted },
		account,
		run
	)
	for (const [what, ran] of [
		["the chain's first install", installed],
		["the interrupted chain's first install", installedToo]
	] as const) {
		if (ran.status !== 0) {
			differences.push(`${what} ended with status ${String(ran.status)}: ${Str.trim(ran.stderr)}`)
		}
	}
	if (differences.length > 0) {
		return { differences, audit, candidateRan }
	}
	const routes = yield* routesIn(first.config.migrations)
	if (routes.length > 0) {
		yield* Effect.scoped(
			Effect.gen(function* () {
				const chainHost = yield* serve(first.side, first.config, ownConfig, {
					socket: chain.socket,
					port: chain.port,
					database: databaseName,
					user: account
				})
				yield* writeConfig(heldOf(first, names.interrupted), otherConfig, interrupted, account)
				const interruptedHost = yield* serve(first.side, first.config, otherConfig, {
					socket: interrupted.socket,
					port: interrupted.port,
					database: databaseName,
					user: account
				})
				const populated = yield* runWorkload(
					workload(routes, claims, seed),
					chainHost,
					interruptedHost
				)
				for (const line of populated.differences) {
					differences.push(`populating: ${line}`)
				}
			})
		)
	}
	const millis = yield* Clock.currentTimeMillis
	const now = BigInt(millis) * 1000n
	yield* shell(
		"write the digest statements",
		`cat > ${quoted(`${run}/oracle-digest.sql`)} <<'SQL'\n${digestStatementsSql(stampWindowAround(now))}\nSQL`,
		{ cwd: run, env: {} }
	)
	for (const [at, link] of Arr.drop(links, 1).entries()) {
		yield* writeConfig(heldOf(link, names.chain), ownConfig, chain, account)
		const audited = yield* auditedMigrate(
			{ held: heldOf(link, names.chain), at: chain },
			account,
			run,
			`link ${String(at + 1)} (${link.side.commit})`
		)
		for (const line of audited.differences) {
			differences.push(line)
		}
		for (const line of audited.audit) {
			audit.push(line)
		}
		if (link !== last) {
			yield* writeConfig(heldOf(link, names.interrupted), ownConfig, interrupted, account)
			yield* askOn(
				heldOf(link, names.interrupted),
				ownConfig,
				{ kind: "migrate", lockWaitSeconds },
				run
			)
		}
	}
	const lastInterrupted = heldOf(last, names.interrupted)
	yield* writeConfig(lastInterrupted, ownConfig, interrupted, account)
	yield* Effect.scoped(
		Effect.gen(function* () {
			const own = yield* session({
				socket: interrupted.socket,
				port: interrupted.port,
				database: databaseName,
				user: account
			})
			const migrating = yield* Effect.forkScoped(
				askOn(lastInterrupted, ownConfig, { kind: "migrate", lockWaitSeconds }, run)
			)
			yield* own
				.rows(
					`select pg_terminate_backend(pid)::text from pg_stat_activity where pid <> ${String(own.pid)} and datname = '${databaseName}' and state = 'active'`
				)
				.pipe(
					Effect.repeat({
						schedule: Schedule.spaced(Duration.millis(lockPollMs)),
						until: (rows) => rows.length > 0
					}),
					Effect.timeoutOption(Duration.seconds(lockWaitSeconds)),
					Effect.raceFirst(migrating.pipe(Fiber.join, Effect.as([]))),
					Effect.ignore
				)
			yield* Fiber.join(migrating)
		})
	)
	const resumed = yield* askOn(
		lastInterrupted,
		ownConfig,
		{ kind: "migrate", lockWaitSeconds },
		run
	)
	if (resumed.status !== 0) {
		differences.push(
			`the interrupted last migrate, run again, ended with status ${String(resumed.status)}: ${Str.trim(resumed.stderr)}`
		)
	}
	const chainCatalog = yield* read(chain, account, run, ["-c", catalogSql])
	const interruptedCatalog = yield* read(interrupted, account, run, ["-c", catalogSql])
	const chainState = yield* read(chain, account, run, ["-f", `${run}/oracle-digest.sql`])
	const interruptedState = yield* read(interrupted, account, run, [
		"-f",
		`${run}/oracle-digest.sql`
	])
	const resumedCatalog = linesDiff(Arr.join(chainCatalog, "\n"), Arr.join(interruptedCatalog, "\n"))
	const resumedState = linesDiff(Arr.join(chainState, "\n"), Arr.join(interruptedState, "\n"))
	for (const line of [...resumedCatalog.onlyReference, ...resumedState.onlyReference]) {
		differences.push(`resumed after interruption, missing: ${line}`)
	}
	for (const line of [...resumedCatalog.onlyCandidate, ...resumedState.onlyCandidate]) {
		differences.push(`resumed after interruption, extra: ${line}`)
	}
	const candidateHeld = heldOf(candidate, names.chain)
	yield* writeConfig(candidateHeld, otherConfig, chain, account)
	const drift = yield* askOn(candidateHeld, otherConfig, { kind: "drift" }, run)
	const plan = yield* askOn(candidateHeld, otherConfig, { kind: "plan" }, run)
	for (const ran of [drift, plan]) {
		candidateRan.push({ status: ran.status, output: `${ran.stdout}\n${ran.stderr}` })
	}
	if (drift.status !== 0) {
		differences.push(
			`the candidate's drift over the migrated chain ended with status ${String(drift.status)}`
		)
	}
	if (!planClean(candidate.side.cli, plan)) {
		differences.push(
			`the candidate's plan over the migrated chain is not clean: ${Str.trim(plan.stdout)}`
		)
	}
	const freshLast: Link = last
	yield* compileConfig(freshLast.run, freshLast.side, freshLast.config)
	yield* useKept(freshLast.config, outOf(freshLast), "fresh")
	const freshInstalled = yield* install(
		{ held: heldOf(freshLast, names.fresh), at: fresh },
		account,
		run
	)
	if (freshInstalled.status !== 0) {
		differences.push(
			`the fresh install at the last link ended with status ${String(freshInstalled.status)}`
		)
		return { differences, audit, candidateRan }
	}
	const freshCatalog = yield* read(fresh, account, run, ["-c", catalogSql])
	const diamond = linesDiff(Arr.join(chainCatalog, "\n"), Arr.join(freshCatalog, "\n"))
	for (const line of diamond.onlyReference) {
		differences.push(`path independence: only the migrated chain holds ${line}`)
	}
	for (const line of diamond.onlyCandidate) {
		differences.push(`path independence: only the fresh install holds ${line}`)
	}
	for (const line of yield* tampers(fresh, account, run, [
		heldOf(freshLast, names.fresh),
		heldOf(candidate, names.fresh)
	])) {
		differences.push(line)
	}
	return { differences, audit, candidateRan }
})

/** The first table and the first index that backs no constraint, of a database, each with how to restore it. */
const tamperTargetsSql = `select 'table ' || format('%I.%I', n.nspname, c.relname) from pg_class c join pg_namespace n on n.oid = c.relnamespace where ${ownSchemas} and c.relkind = 'r' union all select 'index ' || format('%I.%I', n.nspname, c.relname) || ' ' || pg_get_indexdef(i.indexrelid) from pg_index i join pg_class c on c.oid = i.indexrelid join pg_namespace n on n.oid = c.relnamespace where ${ownSchemas} and not exists (select from pg_constraint co where co.conindid = i.indexrelid)`

/**
 * Negative drift: each tamper of a database's catalog (a column added to its first table, an index that backs no
 * constraint dropped), made and undone in turn, must be found by every side's drift; one a side's drift passes is a
 * difference.
 */
const tampers = Effect.fn("tampers")(function* (
	at: Database,
	account: string,
	run: string,
	sides: ReadonlyArray<Held>
) {
	const targets = yield* read(at, account, run, ["-c", tamperTargetsSql])
	const table = Arr.findFirst(targets, Str.startsWith("table "))
	const index = Arr.findFirst(targets, Str.startsWith("index "))
	const cases: Array<readonly [string, string, string]> = []
	if (Option.isSome(table)) {
		const name = Str.slice(6)(table.value)
		cases.push([
			`a column added to ${name}`,
			`alter table ${name} add column oracle_tamper int4`,
			`alter table ${name} drop column oracle_tamper`
		])
	}
	if (Option.isSome(index)) {
		const [, name, ...definition] = Str.split(index.value, " ")
		cases.push([
			`the index ${name ?? ""} dropped`,
			`drop index ${name ?? ""}`,
			Arr.join(definition, " ")
		])
	}
	const lines: Array<string> = []
	for (const [what, tamper, undo] of cases) {
		yield* psql(at, account, databaseName, ["-c", tamper], run)
		for (const held of sides) {
			yield* writeConfig(held, otherConfig, at, account)
			const drift = yield* askOn(held, otherConfig, { kind: "drift" }, run)
			if (drift.status === 0) {
				lines.push(`the ${held.side.role}'s drift missed ${what}`)
			}
		}
		yield* psql(at, account, databaseName, ["-c", undo], run)
	}
	return lines
})
