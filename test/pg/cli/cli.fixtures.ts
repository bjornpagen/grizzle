/**
 * What the command line's PostgreSQL tests (test/pg/cli) share: a statement run as the cluster's superuser, the roles
 * an installation of a root creates dropped where they stand, a file copied into a case's own project, in-process
 * and subprocess command-line runners from the checkout with the engine the Idris gate built, and a case's own project
 * of descriptions drafted, generated and migrated, with the superuser's session over it.
 *
 * In-process CLI boundary (`grizzle`, `grizzleDescribed`): runs `runCliWith` directly in the worker process over an
 * ephemeral symlink alias with hermetic `AdminConnection` (`{ tag: "Explicit", reach: SocketReach }`) and a lazily
 * opened case-scoped resident `grizzle-compile` child (whose exit status 0 is verified when the case scope closes).
 * If a project config names a package module or resolves any file outside the project directory (excluding
 * `node_modules` and the checkout's own `packages/`/`vendor/`/`test/`), `grizzle` falls back to `grizzleSubprocess`
 * and `grizzleDescribed` fails closed; concurrent in-process runs in the same process fail closed so the
 * process-global `registerHooks` resolver never overlaps.
 *
 * End-to-end process boundary (`test/pg/cli/gate-one.test.ts`, `grizzleSubprocess`): solely holds node-postgres's
 * `Env` connection (`AdminConnection` `{ tag: "Env" }` and `bin.ts`'s `adminTlsFromEnv`), production `spawnEngine`
 * (`spawnExchange`) with the real `grizzle-compile` binary, and a fresh OS process per command.
 */

import { registerHooks } from "node:module"
import { pathToFileURL } from "node:url"
import {
	itemsOf,
	type Json,
	jsonArray,
	jsonNumber,
	jsonObject,
	member as memberAt,
	parseJson
} from "@bjornpagen/grizzle-oracle/json"
import { decodeInput } from "@bjornpagen/grizzle-schema/wire"
import { sha256 } from "@bjornpagen/grizzle-text/sha256"
import { assert, defined } from "@bjornpagen/testing/assert"
import { awaitFact } from "@bjornpagen/testing/fact"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import type { PgMember } from "@bjornpagen/testing/resources"
import {
	Array as Arr,
	Console,
	Deferred,
	Effect,
	Fiber,
	FileSystem,
	Option,
	Path,
	type PlatformError,
	Random,
	Record as Rec,
	Redacted,
	Result,
	Scope,
	Stream,
	String as Str
} from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import * as Pg from "pg"
import { parseCommand } from "#cli/command.ts"
import { isPackageModule } from "#cli/config.ts"
import type { Described } from "#cli/describe.ts"
import {
	builtEngineIdentity,
	builtEngineSource,
	type Engine,
	type EngineSource
} from "#cli/engine.ts"
import type { CliError } from "#cli/errors.ts"
import { runCliWith } from "#cli/main.ts"
import { describedProject, loadProject, type Project } from "#cli/project.ts"
import {
	decodeSnapshotText,
	encodeSnapshotBytes,
	snapshotCompressedName,
	snapshotPlainName
} from "#cli/snapshot.ts"
import { type AdminConnection, AdminConnectionConfig } from "#run/layers.ts"
import { openResidentEngine, type ResidentEngineHandle } from "#test/support/engine.ts"

const config = (member: PgMember, database: string): Pg.ClientConfig => ({
	host: member.socket,
	port: member.port,
	user: bootstrapSuperuser(),
	database,
	types: { getTypeParser: () => (text: string) => text }
})

/** Runs `runMigrate` while a separate session holds `lockSql` until `ready` observes contention, then releases it. */
export const migrateAcrossObservedContention = <A, E, R>(
	member: PgMember,
	database: string,
	lockSql: string,
	ready: (holder: Pg.Client) => Effect.Effect<Option.Option<true>>,
	runMigrate: Effect.Effect<A, E, R>,
	runner: Runner
): Effect.Effect<A, E, R> =>
	Effect.gen(function* () {
		const client = yield* Effect.promise(() => {
			const c = new Pg.Client({
				...config(member, database),
				...(runner.kind === "installer" ? { user: runner.role, password: runner.password } : {})
			})
			return c
				.connect()
				.then(() => c.query(runner.kind === "installer" ? "BEGIN" : "BEGIN READ ONLY"))
				.then(() => c.query(lockSql))
				.then(() => c)
		})
		const release = Effect.promise(() => client.query("ROLLBACK").then(() => client.end()))
		let done = false
		const fiber = yield* Effect.forkChild(
			runMigrate.pipe(
				Effect.ensuring(
					Effect.sync(() => {
						done = true
					})
				)
			)
		)
		const readyOrDone = Effect.gen(function* () {
			if (done) {
				return Option.some(true as const)
			}
			return yield* ready(client)
		})
		yield* awaitFact(readyOrDone).pipe(Effect.ensuring(release))
		return yield* Fiber.join(fiber)
	})

/** Each row's cells joined by `|`, of a statement run as the superuser on the database, after the session's `setup`. */
const rowsAfter = (
	member: PgMember,
	database: string,
	setup: ReadonlyArray<Pg.QueryConfig>,
	sql: string
) =>
	Effect.scoped(
		Effect.acquireRelease(
			Effect.promise(() => {
				const client = new Pg.Client(config(member, database))
				return client.connect().then(() => client)
			}),
			(client) => Effect.promise(() => client.end())
		).pipe(
			Effect.flatMap((client) =>
				Effect.promise(() =>
					Arr.reduce(setup, Promise.resolve(), (before, step) =>
						before.then(() => client.query(step)).then(() => undefined)
					).then(() => client.query({ text: sql, rowMode: "array" }))
				)
			),
			Effect.map((result) =>
				Arr.map(result.rows, (row: ReadonlyArray<unknown>) =>
					Arr.join(
						Arr.map(row, (c) => String(c)),
						"|"
					)
				)
			)
		)
	)

/** Each row's cells joined by `|`, of a statement run as the superuser on the database. */
export const rows = (member: PgMember, database: string, sql: string) =>
	rowsAfter(member, database, [], sql)

/**
 * Each row's cells joined by `|`, of a statement run as the superuser under its plan advice, as the runtime's prologue
 * runs it: pg_plan_advice loaded and `advice` its whole advice.
 */
export const rowsAdvised = (member: PgMember, database: string, advice: string, sql: string) =>
	rowsAfter(
		member,
		database,
		[
			{ text: "LOAD 'pg_plan_advice'" },
			{ text: "SELECT pg_catalog.set_config('pg_plan_advice.advice', $1, false)", values: [advice] }
		],
		sql
	)

/**
 * The roles an installation of `root` creates, dropped where they stand (a role is the cluster's): matches every exact
 * role shape in `compiler/src/Grizzle/Name.idr` (`<root>__internals`, `<root>__maintainer`, `<root>__policy_reader`,
 * `<root>__reader_owner`, `<root>__publisher`, `<root>__importer`, `<root>__hub`, and `[lrwp]__<root>__*`) plus the
 * CLI crossing tests' exact `<root>Installer` and `<root>V1` helper roles, rather than a substring match, so dropping
 * `Standards` never touches `DenFlowStandards` and dropping `Load` never touches `r__Standards__standardsLoader`. Skips
 * any role that still holds objects in another database on the same cluster member (such as another suite's cached
 * Template.database, e.g. psql-reader's Web__reader_owner). A managed installer can grant database privileges to a
 * login. Release every grantor's dependencies before dropping any grantee, independently of the catalogue's row order.
 */
export const dropRoles = (member: PgMember, database: string, root: string) =>
	Effect.gen(function* () {
		const sqlLit = Str.replaceAll("'", "''")(root)
		const likeLit = Str.replaceAll(
			"_",
			"\\_"
		)(Str.replaceAll("%", "\\%")(Str.replaceAll("\\", "\\\\")(sqlLit)))
		const roles = yield* rows(
			member,
			database,
			`SELECT r.rolname FROM pg_catalog.pg_roles AS r
WHERE (
    r.rolname IN (
      '${sqlLit}__internals',
      '${sqlLit}__maintainer',
      '${sqlLit}__policy_reader',
      '${sqlLit}__reader_owner',
      '${sqlLit}__publisher',
      '${sqlLit}__importer',
      '${sqlLit}__hub',
      '${sqlLit}Installer',
      '${sqlLit}V1'
    )
    OR r.rolname LIKE 'l\\_\\_${likeLit}\\_\\_%' ESCAPE '\\'
    OR r.rolname LIKE 'r\\_\\_${likeLit}\\_\\_%' ESCAPE '\\'
    OR r.rolname LIKE 'w\\_\\_${likeLit}\\_\\_%' ESCAPE '\\'
    OR r.rolname LIKE 'p\\_\\_${likeLit}\\_\\_%' ESCAPE '\\'
    OR r.rolname LIKE 'o\\_\\_${likeLit}\\_\\_%' ESCAPE '\\'
  )
  AND NOT EXISTS (
    SELECT FROM pg_catalog.pg_shdepend AS sd
    WHERE sd.refclassid = 'pg_catalog.pg_authid'::pg_catalog.regclass
      AND sd.refobjid = r.oid
      AND (sd.dbid <> 0 AND sd.dbid <> (SELECT oid FROM pg_catalog.pg_database WHERE datname = pg_catalog.current_database())
        OR sd.dbid = 0 AND sd.classid = 'pg_catalog.pg_database'::pg_catalog.regclass
           AND sd.objid <> (SELECT oid FROM pg_catalog.pg_database WHERE datname = pg_catalog.current_database()))
  )`
		)
		const names = Arr.map(roles, (role) => `"${Str.replaceAll('"', '""')(role)}"`)
		for (const name of names) {
			yield* rows(member, database, `DROP OWNED BY ${name} CASCADE`)
		}
		if (Arr.isReadonlyArrayNonEmpty(names)) {
			yield* rows(member, database, `DROP ROLE ${Arr.join(names, ", ")}`)
		}
	})

/** A file's text written at `to`, a file of the case's own: the checkout's are read-only. */
export const copied = Effect.fn("copied")(function* (from: string, to: string) {
	const fs = yield* FileSystem.FileSystem
	const text = yield* fs.readFileString(from)
	yield* fs.writeFileString(to, text)
})

/** Gate one's project (test/fixtures/next-gate) in `dir`: its configuration and schemas, the checkout's packages. */
export const gateProjectAt = Effect.fn("gateProjectAt")(function* (
	checkoutRoot: string,
	dir: string
) {
	const fs = yield* FileSystem.FileSystem
	const gate = `${checkoutRoot}/test/fixtures/next-gate`
	yield* fs.makeDirectory(`${dir}/qti`)
	for (const file of yield* fs.readDirectory(`${gate}/qti`)) {
		yield* copied(`${gate}/qti/${file}`, `${dir}/qti/${file}`)
	}
	yield* copied(`${gate}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

/** What one run of the command line answered: its exit status and every line it printed, out then err. */
interface Ran {
	readonly status: number
	readonly lines: ReadonlyArray<string>
}

/**
 * Who runs the command line: the cluster's bootstrap superuser, or an installer role logging in by its password (a
 * managed service's administrator).
 */
export type Runner =
	| { readonly kind: "superuser" }
	| { readonly kind: "installer"; readonly role: string; readonly password: string }

export const asSuperuser: Runner = { kind: "superuser" }

/** The PostgreSQL variables naming who connects. */
const credentialOf = (runner: Runner): Readonly<Record<string, string>> =>
	runner.kind === "superuser"
		? { PGUSER: bootstrapSuperuser() }
		: { PGUSER: runner.role, PGPASSWORD: runner.password }

/** Explicit hermetic admin connection configuration for in-process CLI runs without mutating `process.env`. */
const adminConnectionOf = (
	member: PgMember,
	database: string,
	runner: Runner
): AdminConnection => ({
	tag: "Explicit",
	reach: { tag: "Socket", directory: member.socket, port: member.port, database },
	role: runner.kind === "superuser" ? bootstrapSuperuser() : runner.role,
	credential:
		runner.kind === "superuser"
			? { tag: "Peer" }
			: {
					tag: "Password",
					secret: () => Effect.succeed(Redacted.make(runner.password))
				}
})

const noop = (): void => undefined

/** Captures Effect `Console.log` then `Console.error` output in the exact `out` then `err` line order of `node`. */
const captureConsole = (): {
	readonly service: Console.Console
	readonly lines: () => ReadonlyArray<string>
} => {
	const out: Array<string> = []
	const err: Array<string> = []
	const format = (args: ReadonlyArray<unknown>): string => Arr.join(Arr.map(args, String), " ")
	const service: Console.Console = {
		assert: noop,
		clear: noop,
		count: noop,
		countReset: noop,
		debug: noop,
		dir: noop,
		dirxml: noop,
		error: (...args: ReadonlyArray<unknown>) => {
			err.push(format(args))
		},
		group: noop,
		groupCollapsed: noop,
		groupEnd: noop,
		info: noop,
		log: (...args: ReadonlyArray<unknown>) => {
			out.push(format(args))
		},
		table: noop,
		time: noop,
		timeEnd: noop,
		timeLog: noop,
		trace: noop,
		warn: noop
	}
	return {
		service,
		lines: () =>
			Arr.filter(
				[
					...Arr.flatMap(out, (entry) => Str.split(entry, "\n")),
					...Arr.flatMap(err, (entry) => Str.split(entry, "\n"))
				],
				Str.isNonEmpty
			)
	}
}

/** Per-scope state for in-process CLI runs: lazily opened resident engines bound to the enclosing case scope. */
interface ScopeState {
	readonly engines: Map<string, Effect.Effect<ResidentEngineHandle, CliError>>
}

const scopeStates = new WeakMap<Scope.Scope, ScopeState>()

const stateOfScope = (scope: Scope.Scope): ScopeState => {
	const existing = scopeStates.get(scope)
	if (existing !== undefined) {
		return existing
	}
	const created: ScopeState = { engines: new Map() }
	scopeStates.set(scope, created)
	return created
}

/**
 * An `Engine` bound to `scope`: lazily starts ONE resident `grizzle-compile` process on the first engine request in
 * `scope` and reuses it across every subsequent exchange or CLI invocation until `scope` closes (where exit status 0
 * is verified as part of the case's verdict). Commands that never call the engine (`migrate`, `ready`, `drain`) spawn
 * no engine process at all.
 */
const scopedEngine = (
	executable: string,
	scope: Scope.Scope,
	spawner: ChildProcessSpawner.ChildProcessSpawner["Service"]
): Engine => {
	const state = stateOfScope(scope)
	const openOnce = (): Effect.Effect<ResidentEngineHandle, CliError> => {
		const kept = state.engines.get(executable)
		if (kept !== undefined) {
			return kept
		}
		const cell = Deferred.makeUnsafe<ResidentEngineHandle, CliError>()
		let started = false
		const effect = Effect.suspend(() => {
			if (started) {
				return Deferred.await(cell)
			}
			started = true
			return openResidentEngine(executable, []).pipe(
				Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
				Scope.provide(scope),
				Effect.onError(() =>
					Effect.sync(() => {
						if (state.engines.get(executable) === effect) {
							state.engines.delete(executable)
						}
					})
				),
				Deferred.into(cell),
				Effect.forkIn(scope),
				Effect.andThen(Deferred.await(cell))
			)
		})
		state.engines.set(executable, effect)
		return effect
	}
	return {
		executable,
		args: [],
		exchange: (request) => Effect.flatMap(openOnce(), (handle) => handle.exchange(request))
	}
}

/**
 * The checkout's built `grizzle-compile` engine lazily bound to the current case `Scope`: shared with any in-process
 * `grizzle` / `grizzleDescribed` calls in the same scope and verified to exit 0 when the case scope closes.
 */
export const caseEngine = (
	checkoutRoot: string
): Effect.Effect<Engine, never, ChildProcessSpawner.ChildProcessSpawner | Scope.Scope> =>
	Effect.gen(function* () {
		const scope = yield* Effect.scope
		const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
		return scopedEngine(`${checkoutRoot}/compiler/build/exec/grizzle-compile`, scope, spawner)
	})

const activeCliRuns = new WeakMap<NodeJS.Process, { dir: Option.Option<string> }>()

const activeRunOf = (): { dir: Option.Option<string> } => {
	const existing = activeCliRuns.get(process)
	if (existing !== undefined) {
		return existing
	}
	const created: { dir: Option.Option<string> } = { dir: Option.none() }
	activeCliRuns.set(process, created)
	return created
}

const isJsOrTs = (name: string): boolean =>
	Str.endsWith(".ts")(name) || Str.endsWith(".js")(name) || Str.endsWith(".mjs")(name)

/**
 * Hashes every `.ts`, `.js`, and `.mjs` file under `root` (skipping `node_modules` without calling `stat`) so the
 * in-process resolve hook can attach `?h=<sha256>` to every project module loaded directly from `root`.
 */
const collectModuleHashes = (
	fs: FileSystem.FileSystem,
	path: Path.Path,
	root: string
): Effect.Effect<ReadonlyMap<string, string>> =>
	Effect.gen(function* () {
		const hashes = new Map<string, string>()
		const topEntries = yield* fs
			.readDirectory(root)
			.pipe(Effect.orElseSucceed((): ReadonlyArray<string> => []))
		const toHash: Array<string> = []
		for (const entry of topEntries) {
			if (entry === "node_modules") {
				continue
			}
			if (isJsOrTs(entry)) {
				toHash.push(entry)
				continue
			}
			if (
				Str.endsWith(".json")(entry) ||
				Str.endsWith(".desc")(entry) ||
				Str.endsWith(".sql")(entry)
			) {
				continue
			}
			const nested = yield* fs
				.readDirectory(path.join(root, entry), { recursive: true })
				.pipe(Effect.orElseSucceed((): ReadonlyArray<string> => []))
			for (const sub of nested) {
				const rel = `${entry}/${sub}`
				if (
					!Str.includes("/node_modules/")(rel) &&
					!Str.startsWith("node_modules/")(rel) &&
					isJsOrTs(sub)
				) {
					toHash.push(rel)
				}
			}
		}
		for (const rel of toHash) {
			const bytes = yield* fs.readFile(path.join(root, rel)).pipe(
				Effect.asSome,
				Effect.orElseSucceed(() => Option.none<Uint8Array>())
			)
			if (Option.isSome(bytes)) {
				hashes.set(rel, sha256(bytes.value).toHex())
			}
		}
		return hashes
	})

const rewriteArgPath = (arg: string, fromDir: string, toDir: string): string =>
	arg === fromDir
		? toDir
		: Str.startsWith(`${fromDir}/`)(arg)
			? `${toDir}${Str.slice(fromDir.length)(arg)}`
			: arg

/** Resolves `compiler/build/exec/grizzle-compile`, falling back through `node_modules` when running in a git-tracked mutant tree. */
const builtEngineExecutable = (fs: FileSystem.FileSystem, path: Path.Path, checkoutRoot: string) =>
	Effect.gen(function* () {
		const direct = `${checkoutRoot}/compiler/build/exec/grizzle-compile`
		if (yield* fs.exists(direct)) {
			return direct
		}
		const realPnpm = yield* fs
			.realPath(`${checkoutRoot}/node_modules/.pnpm`)
			.pipe(Effect.orElseSucceed(() => `${checkoutRoot}/node_modules/.pnpm`))
		return `${path.dirname(path.dirname(realPnpm))}/compiler/build/exec/grizzle-compile`
	})

/**
 * Runs the command line in-process directly on the real project directory `dir` via `runCliWith` (exercising real
 * `loadProject` and real `describe` with zero staging or file stripping): fails closed if any other in-process run is
 * already active in this process (since `registerHooks` is process-global), binds an ephemeral scoped symlink alias to
 * `dir` so `describe.ts`'s `grizzle:schemas?...` specifier never hits a stale Node ESM entry after in-place schema
 * edits, attaches `?h=<sha256>` via `registerHooks` to every `.ts`/`.js`/`.mjs` module loaded under `dir`, detects any
 * external package module or file resolved outside `dir` (falling back to `grizzleSubprocess` when allowed, or
 * failing closed otherwise), captures `Console`, supplies hermetic `AdminConnectionConfig`, and passes an explicit
 * `Engine` backed by a lazily opened scope-bound resident engine (or `spawnEngine` when unscoped).
 */
const runCliInProcess = (
	checkoutRoot: string,
	dir: string,
	argv: ReadonlyArray<string>,
	member: PgMember,
	database: string,
	runner: Runner,
	load: (file: string) => Effect.Effect<Project, CliError, FileSystem.FileSystem | Path.Path>,
	allowSubprocessFallback: boolean
): Effect.Effect<
	Ran,
	PlatformError.PlatformError,
	FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner
> =>
	Scope.Scope.pipe(
		Effect.serviceOption,
		Effect.flatMap((outerScope) =>
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem
				const path = yield* Path.Path
				const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
				const executable = yield* builtEngineExecutable(fs, path, checkoutRoot)
				const resolvedDir = path.resolve(dir)
				const realDir = yield* fs
					.realPath(resolvedDir)
					.pipe(Effect.orElseSucceed(() => resolvedDir))
				const checkoutReal = yield* fs
					.realPath(checkoutRoot)
					.pipe(Effect.orElseSucceed(() => path.resolve(checkoutRoot)))
				const packagesPrefix = pathToFileURL(`${checkoutReal}/packages/`).href
				const vendorPrefix = pathToFileURL(`${checkoutReal}/vendor/`).href
				const testPrefix = pathToFileURL(`${checkoutReal}/test/`).href
				const activeRun = activeRunOf()

				const outcome = yield* Effect.scoped(
					Effect.gen(function* () {
						yield* Effect.acquireRelease(
							Effect.suspend(() => {
								if (Option.isSome(activeRun.dir)) {
									return Effect.die(
										`concurrent in-process CLI run over ${realDir} while ${activeRun.dir.value} holds the process-global module resolve hook; serialize callers or use grizzleSubprocess`
									)
								}
								activeRun.dir = Option.some(realDir)
								return Effect.void
							}),
							() =>
								Effect.sync(() => {
									activeRun.dir = Option.none()
								})
						)
						const aliasParent = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-run-" })
						const aliasDir = path.join(aliasParent, "p")
						yield* fs.symlink(realDir, aliasDir)
						const hashes = yield* collectModuleHashes(fs, path, realDir)
						const nonce = yield* Random.nextIntBetween(0, Number.MAX_SAFE_INTEGER)
						const realPrefix = pathToFileURL(`${realDir}/`).href
						const aliasPrefix = pathToFileURL(`${aliasDir}/`).href
						const external: { module: Option.Option<string> } = { module: Option.none() }
						yield* Effect.acquireRelease(
							Effect.sync(() =>
								registerHooks({
									resolve: (specifier, context, nextResolve) => {
										const resolved = nextResolve(specifier, context)
										const [cleanUrl] = Str.split(resolved.url, "?")
										const rel = Str.startsWith(realPrefix)(cleanUrl)
											? Str.slice(realPrefix.length)(cleanUrl)
											: Str.startsWith(aliasPrefix)(cleanUrl)
												? Str.slice(aliasPrefix.length)(cleanUrl)
												: undefined
										if (rel !== undefined) {
											if (
												Str.startsWith("node_modules/")(rel) ||
												Str.includes("/node_modules/")(rel)
											) {
												return resolved
											}
											if (isJsOrTs(rel)) {
												const hash = hashes.get(decodeURIComponent(rel))
												return {
													...resolved,
													url: `${aliasPrefix}${rel}?h=${hash ?? String(nonce)}`
												}
											}
											return { ...resolved, url: `${aliasPrefix}${rel}` }
										}
										const parent = context.parentURL ?? ""
										const fromProject =
											Str.startsWith(realPrefix)(parent) ||
											Str.startsWith(aliasPrefix)(parent) ||
											Str.startsWith("grizzle:schemas")(parent) ||
											specifier === "grizzle:config" ||
											specifier === "grizzle:step" ||
											specifier === "grizzle:admin"
										if (
											fromProject &&
											Str.startsWith("file:")(cleanUrl) &&
											!Str.includes("/node_modules/")(cleanUrl) &&
											!Str.startsWith(packagesPrefix)(cleanUrl) &&
											!Str.startsWith(vendorPrefix)(cleanUrl) &&
											!Str.startsWith(testPrefix)(cleanUrl)
										) {
											external.module = Option.some(cleanUrl)
											throw new Error(`external module outside project root: ${cleanUrl}`)
										}
										return resolved
									}
								})
							),
							(hook) => Effect.sync(() => hook.deregister())
						)
						const guardedLoad = (file: string) =>
							load(file).pipe(
								Effect.flatMap((project) => {
									if (
										project.inputs.kind === "modules" &&
										Arr.some(project.inputs.modules, isPackageModule)
									) {
										const pkg = Option.getOrElse(
											Arr.findFirst(project.inputs.modules, isPackageModule),
											() => "package module"
										)
										external.module = Option.some(pkg)
										return Effect.die(`external package module in config: ${pkg}`)
									}
									return Effect.succeed(project)
								})
							)
						const rewrittenArgv = Arr.map(argv, (arg) =>
							rewriteArgPath(rewriteArgPath(arg, resolvedDir, aliasDir), realDir, aliasDir)
						)
						const cap = captureConsole()
						const engineSource: EngineSource<FileSystem.FileSystem | Path.Path> = Option.match(
							outerScope,
							{
								onNone: () => builtEngineSource(executable),
								onSome: (scope) => ({
									engine: Effect.succeed(scopedEngine(executable, scope, spawner)),
									identity: builtEngineIdentity(executable)
								})
							}
						)
						const status = yield* runCliWith(
							rewrittenArgv,
							aliasDir,
							engineSource,
							guardedLoad
						).pipe(
							Effect.provideService(Console.Console, cap.service),
							Effect.provideService(
								AdminConnectionConfig,
								adminConnectionOf(member, database, runner)
							)
						)
						if (Option.isSome(external.module)) {
							return { kind: "external" as const, module: external.module.value }
						}
						const ran: Ran = { status, lines: cap.lines() }
						return { kind: "ran" as const, ran }
					})
				)
				if (outcome.kind === "external") {
					if (allowSubprocessFallback) {
						return yield* grizzleSubprocess(checkoutRoot, dir, argv, member, database, runner)
					}
					return yield* Effect.die(
						`in-process CLI cannot isolate module outside project directory ${realDir}: ${outcome.module}`
					)
				}
				return outcome.ran
			})
		)
	)

/**
 * `program`, an ES module's text, run with `argv` by a child of this process's own Node in `dir` (whose node_modules
 * resolve its imports), its environment exactly the member's PostgreSQL variables and nothing of the run's, so the case
 * runs alike from a shell, a systemd service or a worker: its exit status and every line it printed, out then err.
 */
export const node = (
	dir: string,
	program: string,
	argv: ReadonlyArray<string>,
	member: PgMember,
	database: string,
	runner: Runner
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
			const handle = yield* spawner.spawn(
				ChildProcess.make(process.execPath, ["--input-type=module", "-e", program, "--", ...argv], {
					cwd: dir,
					extendEnv: false,
					env: {
						PGHOST: member.socket,
						PGPORT: String(member.port),
						...credentialOf(runner),
						PGDATABASE: database
					},
					stdin: "ignore"
				})
			)
			const [out, err, status] = yield* Effect.all(
				[
					handle.stdout.pipe(Stream.decodeText, Stream.mkString),
					handle.stderr.pipe(Stream.decodeText, Stream.mkString),
					handle.exitCode
				],
				{ concurrency: "unbounded" }
			)
			const ran: Ran = {
				status: Number(status),
				lines: Arr.filter(Str.split(`${out}${err}`, "\n"), Str.isNonEmpty)
			}
			return ran
		})
	)

/** Subprocess CLI driver running `main.ts` `runCli` with real `PG*` env and production `spawnEngine`. */
const subprocessCompileDriver = (checkoutRoot: string): string =>
	Arr.join(
		[
			`import * as NodeServices from "@effect/platform-node/NodeServices"`,
			`import { Effect } from "effect"`,
			`import { builtEngineSource } from "${checkoutRoot}/packages/cli/src/engine.ts"`,
			`import { runCli } from "${checkoutRoot}/packages/cli/src/main.ts"`,
			`const executable = "${checkoutRoot}/compiler/build/exec/grizzle-compile"`,
			`process.exitCode = await Effect.runPromise(runCli(process.argv.slice(1), process.cwd(), builtEngineSource(executable)).pipe(Effect.provide(NodeServices.layer)))`
		],
		"\n"
	)

/**
 * `grizzle <argv>` in `dir` executed as a real child Node process with real `PG*` environment variables and
 * production `spawnExchange`: deploy and help commands (`migrate`, `ready`, `drain`, `help`) execute
 * `node packages/cli/src/bin.ts` directly (exercising `bin.ts`'s `adminTlsFromEnv`, `AdminConnection` `{ tag: "Env" }`,
 * and `runCli`), while compile commands run `main.ts` `runCli` against the checkout's built `grizzle-compile` with
 * default `spawnExchange`.
 */
export const grizzleSubprocess = (
	checkoutRoot: string,
	dir: string,
	argv: ReadonlyArray<string>,
	member: PgMember,
	database: string,
	runner: Runner
): Effect.Effect<Ran, PlatformError.PlatformError, ChildProcessSpawner.ChildProcessSpawner> => {
	const parsed = parseCommand(argv)
	const runBinDirectly =
		parsed.kind === "malformed" ||
		parsed.command.kind === "help" ||
		parsed.command.kind === "migrate" ||
		parsed.command.kind === "ready" ||
		parsed.command.kind === "drain" ||
		parsed.command.kind === "grantOffer"
	if (!runBinDirectly) {
		return node(dir, subprocessCompileDriver(checkoutRoot), argv, member, database, runner)
	}
	return Effect.scoped(
		Effect.gen(function* () {
			const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
			const handle = yield* spawner.spawn(
				ChildProcess.make(process.execPath, [`${checkoutRoot}/packages/cli/src/bin.ts`, ...argv], {
					cwd: dir,
					extendEnv: false,
					env: {
						PGHOST: member.socket,
						PGPORT: String(member.port),
						...credentialOf(runner),
						PGDATABASE: database
					},
					stdin: "ignore"
				})
			)
			const [out, err, status] = yield* Effect.all(
				[
					handle.stdout.pipe(Stream.decodeText, Stream.mkString),
					handle.stderr.pipe(Stream.decodeText, Stream.mkString),
					handle.exitCode
				],
				{ concurrency: "unbounded" }
			)
			const ran: Ran = {
				status: Number(status),
				lines: Arr.filter(Str.split(`${out}${err}`, "\n"), Str.isNonEmpty)
			}
			return ran
		})
	)
}

/** `grizzle <argv>` in `dir` over the described inputs `descs`, run in-process with `runCliWith`. */
export const grizzleDescribed = (
	checkoutRoot: string,
	dir: string,
	descs: ReadonlyArray<string>,
	argv: ReadonlyArray<string>,
	member: PgMember,
	database: string
): Effect.Effect<
	Ran,
	PlatformError.PlatformError,
	FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner
> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const decodedList: Array<Described> = []
		for (const file of descs) {
			const text = yield* fs.readFileString(path.resolve(dir, file))
			const decoded = decodeInput(text)
			if (decoded.kind !== "decoded") {
				const failed: Ran = { status: 1, lines: [`${file}: ${decoded.refusal.message}`] }
				return failed
			}
			decodedList.push({ input: decoded.input, text })
		}
		const [first, ...rest] = decodedList
		if (first === undefined) {
			const failed: Ran = { status: 1, lines: ["no described compile input"] }
			return failed
		}
		const described: readonly [Described, ...Array<Described>] = [first, ...rest]
		return yield* runCliInProcess(
			checkoutRoot,
			dir,
			argv,
			member,
			database,
			asSuperuser,
			(file) => describedProject(file, described),
			false
		)
	})

/** `grizzle <argv>` in `dir`: the checkout's command line (`runCliWith` + `loadProject`) with the built engine, run in-process. */
export const grizzle = (
	checkoutRoot: string,
	dir: string,
	argv: ReadonlyArray<string>,
	member: PgMember,
	database: string,
	runner: Runner
): Effect.Effect<
	Ran,
	PlatformError.PlatformError,
	FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner
> => runCliInProcess(checkoutRoot, dir, argv, member, database, runner, loadProject, true)

/** The last line a run printed, read as JSON (numbers kept as their text); a run that printed no JSON fails the case. */
export const printedJson = (ran: Ran): Json =>
	Arr.last(ran.lines).pipe(
		Option.flatMap(parseJson),
		Option.getOrElse(() => assert.fail(`the run printed no JSON: ${Arr.join(ran.lines, "; ")}`))
	)

/** A value a case states as the JSON a client prints. */
export type Printed = string | number | ReadonlyArray<Printed> | { readonly [key: string]: Printed }

/** Whether a printed value is a list. */
const isList = (value: Printed): value is ReadonlyArray<Printed> => Arr.isArray(value)

/** `value` as the JSON a client printing it prints, read back: a number as its text, an object's members in order. */
export const jsonOf = (value: Printed): Json => {
	if (typeof value === "string") {
		return value
	}
	if (typeof value === "number") {
		return jsonNumber(`${value}`)
	}
	if (isList(value)) {
		return jsonArray(Arr.map(value, jsonOf))
	}
	return jsonObject(Arr.map(Rec.toEntries(value), ([key, v]) => [key, jsonOf(v)] as const))
}

/** A read's prepared statement as a generated module states it: its text and its plan advice. */
interface Statement {
	readonly text: string
	readonly advice: string
}

/** A read of a generated module: its prepared statement, and each nested child's, in its nesting's order. */
interface Read {
	readonly statement: Statement
	readonly children: ReadonlyArray<Read>
}

/** The text a value's member `key` holds; a member that is absent or no text fails the case. */
const textAt = (value: Json, key: string): string =>
	memberAt(value, key).pipe(
		Option.filter((v): v is string => typeof v === "string"),
		Option.getOrElse(() => assert.fail(`no text member ${key}`))
	)

/** A read as the module printer prints it (readsPrinter). */
const readOf = (value: Json): Read => ({
	statement: { text: textAt(value, "text"), advice: textAt(value, "advice") },
	children: Arr.map(
		Option.match(memberAt(value, "children"), { onNone: () => [], onSome: itemsOf }),
		readOf
	)
})

/** The module `./<file>` imported, each read `process.argv.slice(1)` names printed as one JSON line (readOf's form). */
const readsPrinter = (file: string): string =>
	Arr.join(
		[
			`import * as m from "./${file}"`,
			`const readOf = (r) => ({ text: r.prepared.statement.text, advice: r.prepared.statement.advice, children: r.children.map(readOf) })`,
			`console.log(JSON.stringify(Object.fromEntries(process.argv.slice(1).map((n) => [n, readOf(m[n])]))))`
		],
		"\n"
	)

/**
 * The reads `names` of the module `file` that `grizzle generate` wrote in `dir`, as a child of this process's own Node
 * imports it (`node`): each by its name; a name the module exports no read of fails the case.
 */
export const generatedReads = (
	dir: string,
	file: string,
	names: ReadonlyArray<string>,
	member: PgMember,
	database: string
) =>
	Effect.map(node(dir, readsPrinter(file), names, member, database, asSuperuser), (ran) => {
		assert.equal(ran.status, 0, `importing ${file}: ${Arr.join(ran.lines, "; ")}`)
		const printed = printedJson(ran)
		return (name: string): Read =>
			memberAt(printed, name).pipe(
				Option.getOrElse(() => assert.fail(`the read ${name}`)),
				readOf
			)
	})

/** A client of the database as the cluster's superuser, every cell its text, ended with the scope. */
export const client = (member: PgMember, database: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const c = new Pg.Client({
				host: member.socket,
				port: member.port,
				user: bootstrapSuperuser(),
				database,
				types: { getTypeParser: () => (text: string) => text }
			})
			return c.connect().then(() => c)
		}),
		(c) => Effect.promise(() => c.end())
	)

/** A statement's rows, each its cells joined by `|`. */
export const query = (c: Pg.Client, sql: string) =>
	Effect.map(
		Effect.promise(() => c.query({ text: sql, rowMode: "array" })),
		(r) => Arr.map(r.rows, (row: ReadonlyArray<unknown>) => Arr.join(Arr.map(row, String), "|"))
	)

/** A statement's SQLSTATE: the code it fails with, or "ok". */
export const stateOf = (c: Pg.Client, sql: string) =>
	Effect.promise(() =>
		c.query(sql).then(
			() => "ok",
			(e: unknown) =>
				typeof e === "object" && e !== null && "code" in e ? String(e.code) : "unknown"
		)
	)

/** The one write program of the installation `root`: its function's schema-qualified name. */
export const writeFunction = (c: Pg.Client, root: string) =>
	Effect.map(
		query(
			c,
			`SELECT format('%I.%I', n.nspname, p.proname) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = '__grizzle__${root}' AND p.proname LIKE 'w\\_\\_%'`
		),
		(names) => defined(Arr.head(names).pipe(Option.getOrUndefined), `${root}'s write program`)
	)

/** A ROW-ABI write function's first parameter: its array type, its composite row element type, and its attribute names in attnum order. */
interface RowParamSpec {
	readonly arrayType: string
	readonly elemType: string
	readonly attributes: ReadonlyArray<string>
}

/** Reads the ROW-ABI composite array parameter of write function `fn` from pg_proc / pg_type / pg_attribute. */
export const rowParamSpec = (c: Pg.Client, fn: string) =>
	Effect.map(
		query(
			c,
			`SELECT pg_catalog.format_type(t.oid, NULL), pg_catalog.format_type(e.oid, NULL), coalesce((SELECT string_agg(a.attname, ',' ORDER BY a.attnum) FROM pg_catalog.pg_attribute a WHERE a.attrelid = e.typrelid AND a.attnum > 0 AND NOT a.attisdropped), '') FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_type t ON t.oid = (SELECT u.arg_oid FROM pg_catalog.unnest(p.proargtypes::oid[]) WITH ORDINALITY AS u(arg_oid, ord) WHERE u.ord = 1) JOIN pg_catalog.pg_type e ON e.oid = t.typelem WHERE p.oid = '${fn}'::regproc`
		),
		(found): RowParamSpec => {
			const [arrayType, elemType = "", attrs = ""] = Str.split(
				defined(Arr.head(found).pipe(Option.getOrUndefined), `${fn}'s ROW-ABI parameter`),
				"|"
			)
			return {
				arrayType,
				elemType,
				attributes: attrs === "" ? [] : Str.split(attrs, ",")
			}
		}
	)

/** Formats rows (each a map of attribute name -> SQL literal) as one ROW-ABI composite array argument for `spec`. */
export const rowArraySql = (
	spec: RowParamSpec,
	items: ReadonlyArray<Readonly<Record<string, string>>>
): string =>
	items.length === 0
		? `'{}'::${spec.arrayType}`
		: `ARRAY[${Arr.join(
				Arr.map(
					items,
					(item) =>
						`ROW(${Arr.join(
							Arr.map(spec.attributes, (a) => defined(item[a], `${spec.elemType}.${a}`)),
							", "
						)})::${spec.elemType}`
				),
				", "
			)}]::${spec.arrayType}`

/** The read role of the installation `root`'s one principal. */
export const readRole = (c: Pg.Client, root: string) =>
	Effect.map(
		query(c, `SELECT rolname FROM pg_catalog.pg_roles WHERE rolname LIKE 'r\\_\\_${root}\\_\\_%'`),
		(names) => defined(Arr.head(names).pipe(Option.getOrUndefined), `${root}'s read role`)
	)

/** A transaction begun as the read role, the claims set, as the runtime begins a call. */
export const begin = (c: Pg.Client, role: string) =>
	Effect.andThen(
		query(c, "BEGIN"),
		Effect.andThen(
			query(c, `SET LOCAL ROLE "${role}"`),
			query(c, "SELECT set_config('grizzle_r.claims', '{}', true)")
		)
	)

/** Reads a committed migration folder's snapshot (`snapshot.json.gz` or legacy plain `snapshot.json`) as canonical JSON text. */
export const readSnapshotInDir = (folderDir: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const gzPath = `${folderDir}/${snapshotCompressedName}`
		const target = (yield* fs.exists(gzPath)) ? gzPath : `${folderDir}/${snapshotPlainName}`
		const bytes = yield* fs.readFile(target)
		const decoded = decodeSnapshotText(bytes)
		return Result.isSuccess(decoded)
			? decoded.success
			: assert.fail(`unreadable snapshot ${target}: ${decoded.failure.detail}`)
	})

/** Rewrites a committed migration folder's snapshot in its existing format (`snapshot.json.gz` or legacy `snapshot.json`). */
export const writeSnapshotInDir = (folderDir: string, text: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const gzPath = `${folderDir}/${snapshotCompressedName}`
		if (yield* fs.exists(gzPath)) {
			yield* fs.writeFile(gzPath, encodeSnapshotBytes(text))
		} else {
			yield* fs.writeFileString(`${folderDir}/${snapshotPlainName}`, text)
		}
	})

/** The installation in `descs` drafted, generated and migrated in `dir` by the command line, each run asserted. */
export const installed = (
	checkoutRoot: string,
	dir: string,
	descs: ReadonlyArray<string>,
	member: PgMember,
	database: string
) =>
	Effect.forEach(
		[
			["migrate", "new", "grizzle.config.ts", "init"],
			["generate", "grizzle.config.ts"],
			["migrate", "grizzle.config.ts", "--lock-wait", "2"]
		],
		(argv) =>
			Effect.map(grizzleDescribed(checkoutRoot, dir, descs, argv, member, database), (ran) =>
				assert.equal(ran.status, 0, `grizzle ${Arr.join(argv, " ")}: ${Arr.join(ran.lines, "; ")}`)
			)
	)

/** A project in a fresh directory of the scope holding `inputs` by root: their files, its configuration, the checkout's packages. */
export const projectOf = (checkoutRoot: string, inputs: ReadonlyArray<readonly [string, string]>) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-cli-" })
		yield* Effect.forEach(inputs, ([root, text]) => fs.writeFileString(`${dir}/${root}.desc`, text))
		yield* fs.writeFileString(
			`${dir}/grizzle.config.ts`,
			`export default { modules: [${Arr.join(
				Arr.map(inputs, ([root]) => `"${root}.schema.ts"`),
				", "
			)}], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] }\n`
		)
		yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
		return { dir, descs: Arr.map(inputs, ([root]) => `${dir}/${root}.desc`) }
	})
