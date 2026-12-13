import { Array as Arr, Effect, FileSystem, Order, String as Str } from "effect"
import { OracleError, StageBroken } from "#oracle/errors.ts"
import type { Home } from "#oracle/home.ts"
import { hardened, isolated, literal, quoted, run, shell, step } from "#oracle/process.ts"
import { catalogSql, digestStatementsSql } from "#oracle/sql.ts"
import type { Side, StagedConfig } from "#oracle/stage.ts"
import { type Command, dropMigrations } from "#oracle/tier1.ts"

/**
 * How long a twin's `grizzle migrate` waits for a folder's locks: the twin is a cluster of the oracle's own, which
 * nothing else holds, so any wait is a fault of the run.
 *
 * @limitKind derived
 * @owner oracle
 * @unit seconds
 * @scope one migrate of a twin no other session holds
 */
const lockWaitSeconds = 10

/**
 * The name of a side's twin cluster for one configuration of a run: its run's stamp (which carries the run's process),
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

/** The database each twin installs its configuration into. */
const twinDatabase = "oracle"

/**
 * The session settings every read of a twin runs under, so a value's text depends on the value alone, never on the
 * environment psql was started in.
 */
const readSettings =
	"-c TimeZone=UTC -c DateStyle=ISO -c IntervalStyle=postgres -c bytea_output=hex -c extra_float_digits=3"

/** Where a twin is reached: its socket's directory and its port. */
interface Twin {
	readonly socket: string
	readonly port: number
}

/** A held cluster's port, which names its socket file (`.s.PGSQL.<port>`), checked a port. */
const twinOf = Effect.fn("twinOf")(function* (home: Home, cluster: string) {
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
			reason: new StageBroken({
				detail: `${socket} holds ${String(ports.length)} PostgreSQL sockets, not one`
			})
		})
	}
	const twin: Twin = { socket, port: ports[0] ?? 0 }
	return twin
})

/**
 * The configuration a twin's commands read: the staged configuration's own, its connection replaced by the twin's,
 * over its Unix socket as the account that owns the cluster, every login signed in by peer.
 */
const twinConfigText = (
	config: StagedConfig,
	twin: Twin,
	account: string
): string => `import * as g from "@bjornpagen/grizzle"
import { Effect } from "effect"
import pg from "pg"
import base from ${literal(`./${config.file}`)}

export default g.defineConfig({
	...base,
	connection: Effect.succeed({
		driver: pg,
		transport: { kind: "unixSocket", directory: ${literal(twin.socket)}, port: ${String(twin.port)} },
		database: ${literal(twinDatabase)},
		roleSpace: { kind: "stems" },
		role: ${literal(account)},
		signIn: () => Effect.succeed({ kind: "peer" })
	})
})
`

/** psql over a twin's socket as the cluster's owner, under the read settings, stopping at the first error. */
const psql = (
	twin: Twin,
	account: string,
	database: string,
	args: ReadonlyArray<string>,
	cwd: string
) =>
	step(
		"psql",
		"psql",
		[
			"-X",
			"-q",
			"-At",
			"-v",
			"ON_ERROR_STOP=1",
			"-h",
			twin.socket,
			"-p",
			String(twin.port),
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

const linesDiff = (reference: string, candidate: string): LinesDiff => {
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

/** Whether a `grizzle plan`'s answer applies nothing: it exits 0 and every schema's line says nothing to apply. */
const planClean = (plan: Command): boolean =>
	plan.status === 0 &&
	Arr.every(
		Arr.filter(Str.split(plan.stdout, "\n"), Str.isNonEmpty),
		Str.includes(": nothing to apply, at ")
	)

/** One configuration's tier-2 verdict. */
export interface TwinVerdict {
	readonly label: string
	/** Each side's migrate of its own twin. */
	readonly migrate: { readonly reference: Command; readonly candidate: Command }
	/** How many relations the reference's twin holds: an install of none compares nothing. */
	readonly relations: number
	/** The twins' catalogs after install, fact by fact. */
	readonly catalog: LinesDiff
	/** The twins' whole-database state digests, table by table. */
	readonly state: LinesDiff
	/** Each side's drift and plan over the other side's twin, which must find nothing. */
	readonly cross: {
		readonly candidateOverReference: { readonly drift: Command; readonly plan: Command }
		readonly referenceOverCandidate: { readonly drift: Command; readonly plan: Command }
	}
}

/** What differs in a twin verdict, a line each; none when it passes. */
export const twinDiffs = (verdict: TwinVerdict): ReadonlyArray<string> => {
	const cross = verdict.cross
	const failed = (differs: boolean, what: string): ReadonlyArray<string> => (differs ? [what] : [])
	return [
		...failed(verdict.migrate.reference.status !== 0, "the reference's migrate failed"),
		...failed(verdict.migrate.candidate.status !== 0, "the candidate's migrate failed"),
		...failed(verdict.relations === 0, "the reference's twin holds no relation"),
		...Arr.map(verdict.catalog.onlyReference, (line) => `catalog only the reference's: ${line}`),
		...Arr.map(verdict.catalog.onlyCandidate, (line) => `catalog only the candidate's: ${line}`),
		...Arr.map(verdict.state.onlyReference, (line) => `state only the reference's: ${line}`),
		...Arr.map(verdict.state.onlyCandidate, (line) => `state only the candidate's: ${line}`),
		...failed(
			cross.candidateOverReference.drift.status !== 0,
			"the candidate's drift over the reference's twin"
		),
		...failed(
			!planClean(cross.candidateOverReference.plan),
			"the candidate's plan over the reference's twin"
		),
		...failed(
			cross.referenceOverCandidate.drift.status !== 0,
			"the reference's drift over the candidate's twin"
		),
		...failed(
			!planClean(cross.referenceOverCandidate.plan),
			"the reference's plan over the candidate's twin"
		)
	]
}

/** A side's staged configuration, the twin cluster it owns, and where its commands' environments go. */
interface Held {
	readonly config: StagedConfig
	readonly cluster: string
	readonly out: string
}

/** Runs `grizzle <command> <configFile> <options>` of a side in its configuration's directory, isolated. */
const grizzleOn = Effect.fn("grizzleOn")(function* (
	held: Held,
	command: "migrate" | "drift" | "plan",
	configFile: string,
	options: ReadonlyArray<string>
) {
	const env = yield* isolated(`${held.out}/env-${command}-${configFile}`)
	const ran = yield* run("node", [...hardened, held.config.bin, command, configFile, ...options], {
		cwd: held.config.dir,
		env
	})
	const result: Command = ran
	return result
})

/**
 * One configuration's twins, both clusters held: the twin database made on each, each side's migrate of its own twin,
 * both catalogs and state digests read, then each side's drift and plan over the other's twin.
 */
export const compareTwins = Effect.fn("compareTwins")(function* (
	home: Home,
	account: string,
	runDir: string,
	reference: Held,
	candidate: Held
) {
	const fs = yield* FileSystem.FileSystem
	const r = yield* twinOf(home, reference.cluster)
	const c = yield* twinOf(home, candidate.cluster)
	yield* psql(r, account, "postgres", ["-c", `create database ${twinDatabase}`], runDir)
	yield* psql(c, account, "postgres", ["-c", `create database ${twinDatabase}`], runDir)
	const own = "oracle-own.config.ts"
	const other = "oracle-other.config.ts"
	yield* fs.writeFileString(
		`${reference.config.dir}/${own}`,
		twinConfigText(reference.config, r, account)
	)
	yield* fs.writeFileString(
		`${reference.config.dir}/${other}`,
		twinConfigText(reference.config, c, account)
	)
	yield* fs.writeFileString(
		`${candidate.config.dir}/${own}`,
		twinConfigText(candidate.config, c, account)
	)
	yield* fs.writeFileString(
		`${candidate.config.dir}/${other}`,
		twinConfigText(candidate.config, r, account)
	)
	const lockWait = ["--lock-wait", String(lockWaitSeconds)]
	const migrateReference = yield* grizzleOn(reference, "migrate", own, lockWait)
	const migrateCandidate = yield* grizzleOn(candidate, "migrate", own, lockWait)
	const digestFile = `${runDir}/oracle-digest.sql`
	yield* fs.writeFileString(digestFile, `${digestStatementsSql}\n`)
	const catalogR = yield* psql(r, account, twinDatabase, ["-c", catalogSql], runDir)
	const catalogC = yield* psql(c, account, twinDatabase, ["-c", catalogSql], runDir)
	const stateR = yield* psql(r, account, twinDatabase, ["-f", digestFile], runDir)
	const stateC = yield* psql(c, account, twinDatabase, ["-f", digestFile], runDir)
	const verdict: TwinVerdict = {
		label: reference.config.label,
		migrate: { reference: migrateReference, candidate: migrateCandidate },
		relations: Arr.filter(Str.split(catalogR.stdout, "\n"), Str.startsWith("relation ")).length,
		catalog: linesDiff(catalogR.stdout, catalogC.stdout),
		state: linesDiff(stateR.stdout, stateC.stdout),
		cross: {
			candidateOverReference: {
				drift: yield* grizzleOn(candidate, "drift", other, []),
				plan: yield* grizzleOn(candidate, "plan", other, [])
			},
			referenceOverCandidate: {
				drift: yield* grizzleOn(reference, "drift", other, []),
				plan: yield* grizzleOn(reference, "plan", other, [])
			}
		}
	}
	return verdict
})

/**
 * Restores a configuration's committed migration history where tier 1 kept one (else the side's own fresh draft
 * stands), so the twin installs the history as committed.
 */
export const restoreHistory = (config: StagedConfig, out: string) =>
	shell(
		`restore ${config.label}'s history`,
		`if [ -n "$(ls -A ${quoted(`${out}/committed`)} 2> /dev/null)" ]; then
	${dropMigrations(config)}
	mkdir -p ${quoted(config.migrations)}
	cp -a ${quoted(`${out}/committed`)}/. ${quoted(config.migrations)}/
fi`,
		{ cwd: config.dir, env: {} }
	)
