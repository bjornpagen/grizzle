import net from "node:net"
import { caVariable, type PgMember, type Platform } from "@bjornpagen/testing/pg"
import * as NodeChildProcessSpawner from "@effect/platform-node/NodeChildProcessSpawner"
import {
	Array as Arr,
	Config,
	ConfigProvider,
	Effect,
	FileSystem,
	Layer,
	Option,
	Path,
	Record as Rec,
	type PlatformError,
	Redacted,
	Result,
	type Scope,
	Stream
} from "effect"
import { ChildProcess, type ChildProcessSpawner } from "effect/process"
import pgDriver from "pg"
import { mismatchFact } from "#adapter/admission/drift.ts"
import { defineConfig } from "#adapter/config/define.ts"
import type { MigrateReason } from "#adapter/migrate/errors.ts"
import { served } from "#adapter/served/served.ts"
import { roleNameOf } from "#adapter/served/served.ts"
import type {
	GrizzleConfig,
	InstallationModule,
	MigrationConnectionConfig,
	LoginSignIn
} from "#adapter/types/config.ts"
import type { RoleSecret, ServedLogin } from "#adapter/types/layer.ts"
import { type ConfigFile, resolveConfig } from "#cli/config.ts"
import { type CliError, ConfigMissing, cliError } from "#cli/errors.ts"
import { type LoadedConfig, loadedConfig } from "#cli/installations.ts"
import { processMeter } from "#cli/main.ts"
import type { PhaseMeter } from "#cli/phases.ts"
import type { CliReport } from "#cli/report.ts"
import { type ConfigLoader, runCli } from "#cli/run.ts"
import { jsonText, trustedJson } from "#compiler/core/trusted.ts"
import type { AnyLogin } from "#compiler/public/schema.ts"
import { servedPath } from "#compiler/served/forms.ts"
import { withClosedStdin } from "#test/support/closed-stdin.ts"
import { memberAt as clusterMemberAt } from "#test/support/cluster.ts"
import { clusterPort, pgCluster, pgPin } from "#test/support/env.ts"
import { repoRoot } from "#test/support/files.ts"
import { decodersIn, type SourcedLayer, servedSourcedLayer } from "#test/support/live-layer.ts"
import {
	clusterConnection,
	loginSignIn,
	signsNoLogin,
	type SqlError,
	type TlsConnection
} from "#test/support/pg.ts"
import { crossing, ledger, recheckFamily, shop } from "#test/support/pg/cli/fixture.ts"
import { hardenedNode } from "#test/support/process.ts"
import { type BudgetedCluster, budgeted, connectionBudget } from "#test/support/substrate/budget.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { scopedTempDir } from "#test/support/temp.ts"
import { servedConfigOf } from "#test/support/worlds.ts"

const repo = repoRoot
/** The module a CLI child process's grizzle.config.ts builds its configuration through (config.child.ts). */
const configChild = `${repo}test/pg/cli/config.child.ts`

/**
 * Driving the `grizzle` command line from the CLI tests.
 *
 * A test owns a workspace: a scratch directory inside the repository, so its grizzle.config.ts resolves `effect` and
 * the repository's modules as an application's would, removed when the test's block ends. The configuration is the
 * lean one, `export default defineConfig(...)`, with defineConfig imported from the package root by its name,
 * `@bjornpagen/grizzle`, as an application imports it: the workspace lies inside the repository, so Node resolves the
 * name to the package itself, and the configuration and the command line share one module instance. What it hands
 * defineConfig is built by typed code, `configOf` here, from the spec written beside it: the shop or ledger
 * fixture (fixture.ts) under the test's unique schema names, the migrations directory `migrations`, and where migrate
 * connects. An in-process run (`cli`) builds the same configuration from the same spec, so no run imports a
 * configuration file but the bin. Every command line names the workspace's configuration file (`configName`), as an
 * application's does. `grizzle migrate` connects with the configuration's connection only, over verify-full TLS: as
 * the migration identity `grizzle_dev`, whose password and CA come from the initialised cluster
 * (test/support/cluster.ts), which a CLI child reads for itself (config.child.ts), or as a role a test created, whose
 * password its spec names.
 * `cli` runs a command line in process; `bin` runs the real bin, `node packages/grizzle/src/cli/bin.ts`, as a child
 * process the test owns.
 *
 * The password of the configuration's "wrong" connection, which no role has.
 */
export const wrongPassword = "not-the-password"

/**
 * A scratch workspace inside the repository, where the CLI resolves the package, removed when the scope closes; an
 * interrupted run's leftover is ignored by git and the formatter (.gitignore, .oxfmtrc.json).
 *
 * @internal
 */
export const workspace = (
	label: string
): Effect.Effect<string, PlatformError.PlatformError, FileSystem.FileSystem | Scope.Scope> =>
	scopedTempDir(`${repo}test/pg/cli`, `.ws-${label}-`)

/**
 * One schema of a configuration (fixture.ts): the shop at a version, its login owning a workload (both programs,
 * ordersOf alone, or none), the ledger, with its plan arms, derived relation and full workload, the crossing
 * property's schema at a stage, or the replayed re-check property's family.
 */
export type SchemaSpec =
	| {
			readonly name: string
			readonly fixture: "shop"
			readonly version: 1 | 2
			readonly workload: "full" | "withoutByName" | "none"
	  }
	| { readonly name: string; readonly fixture: "ledger" }
	| {
			readonly name: string
			readonly fixture: "crossing"
			readonly stage: "repinned" | "followed up"
	  }
	| { readonly name: string; readonly fixture: "recheck family" }

/**
 * Who migrate connects as: the migration identity, with its password (`owner`), a wrong one, or an Effect yielding its
 * password; or a role a test created, with the password the test was given for it.
 */
type ConnectionAs =
	| { readonly kind: "migration identity"; readonly password: "owner" | "wrong" | "effect" }
	| { readonly kind: "role"; readonly role: string; readonly password: string }

/**
 * A connection to a member of the cluster: `database` at `port`, the member's, on the cluster's host, verify-full
 * against the cluster's CA, as `as`.
 */
export type MemberConnection = {
	readonly kind: "member"
	readonly database: string
	readonly port: number
	readonly as: ConnectionAs
}

/**
 * Where migrate connects: a member (MemberConnection), or nowhere, for a configuration no command of the test connects
 * with (`unconnected`), which reads no member.
 */
type ConnectionSpec = MemberConnection | { readonly kind: "offline" }

/** A configuration: its schemas, and where migrate connects. */
export type ConfigSpec = {
	readonly schemas: ReadonlyArray<SchemaSpec>
	readonly connection: ConnectionSpec
}

/** The migration identity on `database` of `cluster`, the member this process reaches, with its password. */
export const ownerOn = (cluster: PgMember, database: string): MemberConnection => ({
	kind: "member",
	database,
	port: cluster.port,
	as: { kind: "migration identity", password: "owner" }
})

/**
 * The connection of a configuration no command of the test connects with: generate, check and names never read it.
 * It names no member, so its configuration is built reading none (specConfig), the migration identity's connection to
 * no cluster (offlineOwner) standing in for it, and a command line over it needs no settled cluster.
 */
export const unconnected: ConnectionSpec = { kind: "offline" }

/** The file every workspace's configuration lies in, as its command lines name it, relative to the workspace. */
export const configName = "grizzle.config.ts"

/** The password of the offline connection, which a refusal must never quote. */
export const offlinePassword = "offline-password"

/**
 * A connection to no cluster, which no command or layer of a test opens: generate, check and names never read a
 * configuration's connection, and a DbLayer builds without connecting. Its CA signs nothing.
 *
 * @internal
 */
export const offlineConnection: TlsConnection = {
	driver: pgDriver,
	transport: {
		kind: "directTls",
		host: pgPin.host,
		port: clusterPort,
		open: () => new net.Socket(),
		ca: "-----BEGIN CERTIFICATE-----\nAA==\n-----END CERTIFICATE-----\n",
		servername: pgPin.host,
		routing: { kind: "direct" },
		credential: {
			kind: "password",
			password: () => Effect.succeed(Redacted.make(offlinePassword))
		}
	},
	database: "offline",
	roleSpace: { kind: "stems" }
}

/** The migration identity's connection to no cluster, for a configuration no test migrates with: it signs no login in. */
export const offlineOwner: TlsConnection & {
	readonly role: string
	readonly signIn: LoginSignIn
} = {
	...offlineConnection,
	role: pgCluster.owner,
	signIn: signsNoLogin
}

/**
 * A connection's role and password as its spec names them: the migration identity's password, the wrong one, or an
 * Effect yielding the identity's, its one source, so a connection whose password is the Effect connects only once the
 * Effect ran; or a test's role, with its password.
 */
const credentialsOf = (
	cluster: PgMember,
	as: ConnectionAs
): { readonly role: string; readonly password: RoleSecret } => {
	if (as.kind === "role") {
		return { role: as.role, password: () => Effect.succeed(Redacted.make(as.password)) }
	}
	switch (as.password) {
		case "wrong":
			return { role: pgCluster.owner, password: () => Effect.succeed(Redacted.make(wrongPassword)) }
		case "effect":
			return { role: pgCluster.owner, password: () => Effect.sync(() => cluster.password) }
		case "owner":
			return { role: pgCluster.owner, password: () => Effect.succeed(cluster.password) }
	}
}

/**
 * The connection a spec describes: the cluster's (test/support/pg.ts clusterConnection) on its port, verifying its
 * CA, as the spec's role with its password, every login signed in by its password (test/support/pg.ts loginSignIn).
 *
 * @internal
 */
export const connectionOf = (
	cluster: BudgetedCluster,
	spec: MemberConnection
): MigrationConnectionConfig => {
	const { role, password } = credentialsOf(cluster, spec.as)
	const base = clusterConnection(cluster, spec.database, password)
	return {
		...base,
		transport: { ...base.transport, port: spec.port },
		role,
		signIn: loginSignIn(cluster)
	}
}

/**
 * The configuration a spec describes, built from the fixtures (fixture.ts), as defineConfig takes it: its installations,
 * its schemas and their logins, which own their workloads, the migrations directory `migrations`, and its connection.
 *
 * @internal
 */
export const configOf = (
	spec: ConfigSpec,
	connection: GrizzleConfig["connection"]
): GrizzleConfig => {
	const built = Arr.map(spec.schemas, (s) => {
		switch (s.fixture) {
			case "ledger":
				return ledger(s.name)
			case "shop":
				return shop(s.name, s.version, s.workload)
			case "crossing":
				return crossing(s.name, s.stage)
			case "recheck family":
				return recheckFamily(s.name)
		}
	})
	if (built.length === 0) {
		throw new Error("configOf: a configuration names at least one schema")
	}
	/** Each spec's installation under its key, its name: its fixture is built under it, and its one login over it. */
	const installations = Rec.fromEntries(
		Arr.map(Arr.zip(spec.schemas, built), ([s, b]) => [
			s.name,
			(): Promise<InstallationModule> => Promise.resolve({ schema: b.schema, logins: [b.server] })
		])
	)
	return {
		installations,
		migrations: "migrations",
		rolePrefixBytes: 0,
		planAdvice: "pinned",
		connection
	}
}

/** The file a workspace's spec lies in, which its grizzle.config.ts builds its configuration from. */
const specFileName = "grizzle.spec.json"

/**
 * The connections one command line opens on the cluster at once: the migration identity's session, one a command
 * (packages/grizzle/src/adapter/migrate/session.ts openMigrationSession), and the CancelRequest's connection an
 * interrupted statement of it opens beside it. The configuration of a spec grants a command line exactly these
 * (specConfig), in a process of its own or in the test's, and a test that runs command lines over it draws as many
 * from its file's budget while it does.
 */
export const commandConnections = ["migration session", "cancel request"].length

/**
 * The variable a command line's child names the CA file in for the test's own reads of the cluster (memberAt): the
 * child runs with a stray PGSSLROOTCERT (cli.fixtures.ts strayEnvironment), which the command line must read none of,
 * and which the testing library's reads of the members take the CA from (@bjornpagen/testing/pg caVariable), so in a
 * process that names this variable those reads take the CA from it instead.
 */
export const harnessCaVariable = "GRIZZLE_TEST_CA"

/**
 * The member of grizzle's local cluster at `port`, read once: the member a spec's connection names by its port, so a
 * configuration connects with that member's CA and migration identity's password whichever process builds it, a case's
 * runner worker (on the member its runner places it, which no variable of the process names) or a command line's child,
 * whose reads take the CA from harnessCaVariable where it names one; that member alone is read (cluster.ts memberAt). A
 * port no member is at fails, naming the members' ports.
 */
const memberAt = (port: number) =>
	Config.String(harnessCaVariable).pipe(
		Config.option,
		Effect.orDie,
		Effect.flatMap((named) => {
			const read = clusterMemberAt(port)
			return Option.match(named, {
				onNone: () => read,
				onSome: () =>
					Effect.provideService(
						read,
						ConfigProvider.ConfigProvider,
						ConfigProvider.mapInput(ConfigProvider.fromEnv(), (path) =>
							path.length === 1 && path[0] === caVariable ? [harnessCaVariable] : path
						)
					)
			})
		})
	)

/**
 * The configuration of the spec in `dir`, as its grizzle.config.ts and an in-process run build it: a member
 * connection's password and CA are those of the member its port names (memberAt), read once for it, and its sockets
 * draw from a budget of commandConnections of its own; an offline one reads no member, its connection offlineOwner.
 *
 * @internal
 */
export const specConfig = (
	dir: string
): Effect.Effect<
	GrizzleConfig,
	PlatformError.PlatformError | Effect.Error<ReturnType<typeof memberAt>>,
	Platform
> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const text = yield* fs.readFileString(`${dir}/${specFileName}`)
		const spec = trustedJson<ConfigSpec>(text)
		switch (spec.connection.kind) {
			case "offline":
				return configOf(spec, Effect.succeed(offlineOwner))
			case "member": {
				const member = spec.connection
				const reached = yield* memberAt(member.port)
				const cluster = budgeted(reached, connectionBudget(commandConnections))
				return configOf(spec, Effect.succeed(connectionOf(cluster, member)))
			}
		}
	})

/**
 * The grizzle.config.ts every spec's workspace holds: config.child.ts's configModule builds the configuration from the
 * spec beside it.
 */
const configText = `import * as g from "@bjornpagen/grizzle"\nimport { configModule } from ${jsonText(configChild)}\n\nexport default g.defineConfig(await configModule(import.meta.dirname))\n`

/**
 * A grizzle.config.ts of `text` itself in `dir`: a malformed configuration, or one written by hand, which the bin
 * imports.
 *
 * @internal
 */
export const writeConfigText = (
	dir: string,
	text: string
): Effect.Effect<void, PlatformError.PlatformError, FileSystem.FileSystem> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		yield* fs.writeFileString(`${dir}/${configName}`, text)
	})

/**
 * The configuration of `spec` in `dir`: the spec, and the grizzle.config.ts that builds it.
 *
 * @internal
 */
export const writeConfig = (
	dir: string,
	spec: ConfigSpec
): Effect.Effect<void, PlatformError.PlatformError, FileSystem.FileSystem> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		yield* fs.writeFileString(`${dir}/${specFileName}`, jsonText(spec))
		yield* writeConfigText(dir, configText)
	})

/**
 * A command line's run in process: its exit status and its output as the bin writes it, and its report itself, whose
 * refused arm carries the refusal.
 */
export interface CliRun {
	readonly code: number
	readonly stdout: string
	readonly stderr: string
	readonly report: CliReport
}

/**
 * A configuration value checked as the default export of `file`, its directories resolved by Path.
 *
 * @internal
 */
export const resolvedConfig = (
	value: unknown,
	file: string
): Effect.Effect<Result.Result<LoadedConfig, CliError>, never, Path.Path> =>
	resolveConfig(value, file).pipe(Effect.flatMap(loadedConfig), Effect.result)

const text = (lines: ReadonlyArray<string>): string =>
	lines.length === 0 ? "" : `${Arr.join(lines, "\n")}\n`

/**
 * The configuration file at `file`, as the bin imports it: the configuration of the spec writeConfig wrote beside it,
 * or refused as missing when no configuration file is there.
 */
const workspaceConfig: ConfigLoader = (file) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		if (!(yield* Effect.orDie(fs.exists(file)))) {
			return yield* cliError(new ConfigMissing({ file }))
		}
		const config = yield* NodeChildProcessSpawner.layer.pipe(
			Layer.build,
			Effect.flatMap((spawning) => Effect.provideContext(specConfig(path.dirname(file)), spawning)),
			Effect.scoped,
			Effect.orDie
		)
		const value = defineConfig(config)
		const loaded: ConfigFile = { file, value, closure: () => [] }
		return loaded
	})

/**
 * Runs a command line in process in `dir`, its configuration file imported by `load` and its phases, where it asks
 * (`--phases`), written to `meter`; its report's lines read back as the text the bin writes.
 */
const runIn = (
	dir: string,
	load: ConfigLoader,
	argv: ReadonlyArray<string>,
	meter: PhaseMeter
): Effect.Effect<CliRun, never, FileSystem.FileSystem | Path.Path> =>
	withClosedStdin(runCli(argv, dir, process.version, load, meter)).pipe(
		Effect.map((report) => ({
			code: report.code,
			stdout: text(report.stdout),
			stderr: text(report.stderr),
			report
		}))
	)

/**
 * Runs a command line in process in `dir`, over the configuration of the spec writeConfig wrote beside the
 * configuration file it names; its report's lines read back as the text the bin writes.
 *
 * @internal
 */
export const cli = (
	dir: string,
	argv: ReadonlyArray<string>
): Effect.Effect<CliRun, never, FileSystem.FileSystem | Path.Path> =>
	runIn(dir, workspaceConfig, argv, processMeter)

/**
 * Runs a command line in process in `dir`, its configuration file imported by `load` as the bin's import would, its
 * closure what `load` records of it.
 *
 * @internal
 */
export const cliLoading = (
	dir: string,
	load: ConfigLoader,
	argv: ReadonlyArray<string>
): Effect.Effect<CliRun, never, FileSystem.FileSystem | Path.Path> =>
	runIn(dir, load, argv, processMeter)

/**
 * Runs a command line in process in `dir` over `value`, the default export of whatever configuration file it names, as
 * the bin imports it.
 *
 * @internal
 */
export const cliOver = (
	dir: string,
	value: unknown,
	argv: ReadonlyArray<string>
): Effect.Effect<CliRun, never, FileSystem.FileSystem | Path.Path> =>
	runIn(dir, (file) => Effect.succeed({ file, value, closure: () => [] }), argv, processMeter)

/**
 * Runs a command line in process in `dir` over `value` (cliOver), its phases, where it asks (`--phases`), written to
 * `meter`.
 *
 * @internal
 */
export const cliMetered = (
	dir: string,
	value: unknown,
	argv: ReadonlyArray<string>,
	meter: PhaseMeter
): Effect.Effect<CliRun, never, FileSystem.FileSystem | Path.Path> =>
	runIn(dir, (file) => Effect.succeed({ file, value, closure: () => [] }), argv, meter)

/**
 * The drift check's mismatches a refused `grizzle migrate` or `grizzle drift` reports, each as its kind and fact: none
 * for a report the drift check did not refuse. A refusal at stage drift is exactly one with a mismatch.
 */
export const driftMismatches = (ran: CliRun): ReadonlyArray<string> => {
	const report = ran.report
	if (report.outcome !== "refused" || report.refusal._tag !== "CommandRefused") {
		return []
	}
	const stop = report.refusal.reason
	const reason: MigrateReason = stop.error.reason
	return reason._tag === "Drifted"
		? Arr.map(reason.mismatches, (m) => `${m.kind} ${mismatchFact(m)}`)
		: []
}

/** What the bin did: its exit code and its output. */
export interface BinRun {
	readonly status: number
	readonly stdout: string
	readonly stderr: string
}

/**
 * Runs the real bin in `dir` as a child process of the effect, killed when it is interrupted, its environment this
 * process's extended by `env`. The bin and the backends it is the client of are the case's own work, as its process
 * tree's.
 *
 * @internal
 */
export const bin = (
	dir: string,
	argv: ReadonlyArray<string>,
	env: Readonly<Record<string, string>>
): Effect.Effect<BinRun, PlatformError.PlatformError, ChildProcessSpawner.ChildProcessSpawner> =>
	binWith(dir, argv, [], env)

/**
 * Runs the real bin as bin does, Node importing each of `imports` before it (`--import`): a module that records what the
 * process does, such as test/support/read-trace.ts.
 *
 * @internal
 */
export const binWith = (
	dir: string,
	argv: ReadonlyArray<string>,
	imports: ReadonlyArray<string>,
	env: Readonly<Record<string, string>>
): Effect.Effect<BinRun, PlatformError.PlatformError, ChildProcessSpawner.ChildProcessSpawner> =>
	binOf(repo, dir, argv, imports, env)

/**
 * Runs the bin of the grizzle tree at `root` (this repository's, or another commit's: test/support/pg/migrate/previous.ts)
 * as bin does, in `dir`, Node importing each of `imports` before it.
 *
 * @internal
 */
export const binOf = (
	root: string,
	dir: string,
	argv: ReadonlyArray<string>,
	imports: ReadonlyArray<string>,
	env: Readonly<Record<string, string>>
): Effect.Effect<BinRun, PlatformError.PlatformError, ChildProcessSpawner.ChildProcessSpawner> =>
	Effect.scoped(
		Effect.gen(function* () {
			const handle = yield* ChildProcess.make(
				process.execPath,
				[
					...hardenedNode,
					...Arr.flatMap(imports, (m) => ["--import", m]),
					`${root}packages/grizzle/src/cli/bin.ts`,
					...argv
				],
				{ cwd: dir, env: { ...env }, extendEnv: true, stdin: "ignore" }
			)
			const [stdout, stderr, status] = yield* Effect.all(
				[
					handle.stdout.pipe(Stream.decodeText, Stream.mkString),
					handle.stderr.pipe(Stream.decodeText, Stream.mkString),
					handle.exitCode
				],
				{ concurrency: "unbounded" }
			)
			const ran: BinRun = { status, stdout, stderr }
			return ran
		})
	)

/** A login served from the file generate wrote, as an application serves it: its served login, typed by L, and its layer. */
interface ServedFromFile<L> {
	readonly login: ServedLogin<L, "transaction">
	readonly layer: SourcedLayer<L, "transaction">
}

/**
 * The served file `grizzle generate` wrote for `login` in the schema directory `directory`, served under L's type as an
 * application's import of it is.
 */
export const servedAt = <L extends AnyLogin>(
	directory: string,
	login: L
): Effect.Effect<
	ServedLogin<L, "transaction">,
	PlatformError.PlatformError,
	FileSystem.FileSystem
> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const text = yield* fs.readFileString(`${directory}/${servedPath(login.name)}`)
		return Result.getOrThrow(
			served<L, "transaction">(trustedJson<unknown>(text), login.name, "transaction")
		)
	})

/**
 * The served file `grizzle generate` wrote for `login` in the workspace `dir`, under the PostgreSQL schema `schema`'s
 * directory (servedAt), and the DbLayer of it on the substrate's database as the login's own PostgreSQL role, with its
 * password, the test pool and its verify (servedConfigOf): what a deployment of the workspace runs.
 */
export const servedFromFile = <L extends AnyLogin>(
	dir: string,
	schema: string,
	login: L
): Effect.Effect<
	ServedFromFile<L>,
	PlatformError.PlatformError | SqlError,
	FileSystem.FileSystem | Substrate | Scope.Scope
> =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const file = yield* servedAt(`${dir}/migrations/${schema}`, login)
		const credentials = yield* substrate.login(roleNameOf(file, file.file.key, { kind: "stems" }))
		const scope = yield* Effect.scope
		const decoderOf = yield* decodersIn(substrate, scope)
		return {
			login: file,
			layer: servedSourcedLayer(
				decoderOf,
				servedConfigOf(
					{
						...clusterConnection(substrate.cluster, substrate.database, credentials.password)
					},
					file
				)
			)
		}
	})
