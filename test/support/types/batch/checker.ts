import { gunzipSync } from "node:zlib"
import { Checkout } from "@bjornpagen/testing/checkout"
import { type Need, NeedFailed } from "@bjornpagen/testing/property"
import type * as NodeServices from "@effect/platform-node/NodeServices"
import {
	Array as Arr,
	Data,
	Deferred,
	Effect,
	Exit,
	Fiber,
	FileSystem,
	Option,
	Path,
	Ref,
	Result,
	Scope,
	type PlatformError,
	Stream,
	SynchronizedRef
} from "effect"
import { ChildProcess } from "effect/process"
import { API, type Diagnostic, type Snapshot } from "typescript/async"
import {
	CompilerStalled,
	compilerStallGuard,
	shownTree,
	stalled,
	treeOf
} from "#test/support/types/batch/compiler.ts"
import { inuseBytes } from "#test/support/types/batch/heap.ts"

/**
 * The repository's compiler kept warm for a worker's life: one tsgo API server (`tsc --api --async`), which a type-test
 * batch asks for its program's diagnostics, where each batch ran tsgo from cold. A cold check loads the sources' type
 * graph, ~1,200 files, before it reaches the batch's own modules (10 s of CPU); the server parses and binds them once,
 * and each later batch opens its own project in a snapshot updated from the last one's, which reuses every source file
 * the last one held, then asks for the diagnostics of its modules alone (~100 ms of CPU).
 *
 * The worker spawns the server itself and talks to it over the socket it listens at, a socket in a directory the worker
 * made, so the server's pid is the worker's to judge and signal and its stderr the worker's to read: TypeScript's own
 * spawn mode keeps its process private and inherits stderr. The checkout is fixed for a worker's life (a mutant's worker
 * tree holds its mutant before its workers start), so the server's sources never change under it.
 *
 * A server holds one program: the sources, parsed and bound (~300 MB live), and the open batch's checker, at most
 * twice that resident under Go's collector (GOGC 100), ~0.8 to 1.0 GB a server in the 13-worker sample of
 * ~/.cache/grizzle-release/census/warmcheck2; a run holds one server a worker that checks a batch, so at most
 * testWorkers of them, half the run's processors. What a batch it has left adds is nothing (diagnosticsOf), which
 * test/types/batch/warm-checker.test.ts holds.
 */

/** A check's failure that is the server's, not the program's: the server stopped answering as a server does. */
class CheckerFailed extends Data.TaggedError("CheckerFailed")<{ readonly reason: string }> {
	override get message(): string {
		return `the warm compiler failed: ${this.reason}`
	}
}

/**
 * A worker's warm compiler: `check(dir, files)` opens the program of `dir`'s tsconfig.json and gives the diagnostics of
 * its configuration, of the program, and of `files` alone, its syntax and its types. `held` is the bytes its server's
 * heap holds live after a collection, what a check leaves behind it (heldOf).
 */
export type WarmChecker = Readonly<{
	check: (
		dir: string,
		files: ReadonlyArray<string>
	) => Effect.Effect<ReadonlyArray<Diagnostic>, CompilerStalled | CheckerFailed>
	held: Effect.Effect<number, CompilerStalled | CheckerFailed>
}>

/**
 * The project a server's live snapshot holds open, the last batch's, and the files that batch placed: its
 * configuration and its modules, which the next batch's update reports gone.
 */
type Opened = Readonly<{ snapshot: Snapshot; config: string; placed: ReadonlyArray<string> }>

/**
 * A spawned server: its spawned process (strace's under the runner's guard, tsgo's otherwise), its executable, what
 * tsgo prints on stderr to its end, and the scope it lives in.
 */
type Spawned = Readonly<{
	pid: number
	exe: string
	stderr: Fiber.Fiber<string, PlatformError.PlatformError>
	scope: Scope.Closeable
}>

/** A running server: a spawned one, its API client, and the project it holds open, none before its first check. */
type Server = Spawned & Readonly<{ api: API; opened: Option.Option<Opened> }>

/** A worker's server: running, or dead after a stall or a failed request, opened again by the next check. */
type Held = Readonly<{ kind: "live"; server: Server }> | Readonly<{ kind: "dead" }>

/** What one request came to, and the server it leaves. */
type Step<A> = readonly [Result.Result<A, CompilerStalled | CheckerFailed>, Held]

/** A request to a live server: its answer, and the server as the request leaves it. */
type Ask<A> = (
	server: Server
) => Effect.Effect<readonly [A, Server], CheckerFailed, NodeServices.NodeServices>

const failed = (reason: string) => (cause: unknown) =>
	new CheckerFailed({ reason: `${reason}: ${String(cause)}` })

/** A request to the server. */
const asked = <A>(reason: string, request: () => Promise<A>) =>
	Effect.tryPromise({ try: request, catch: failed(reason) })

/**
 * Ends once `name` stands in `dir`: a watch of `dir` armed before the entry is looked for, so it is neither polled for
 * nor missed, `waiting` naming which of the two it waits on. The watch's end completes its arming too, with how it
 * ended: a watch that fails before it arms (effect's NodeFileSystem stats `dir` and calls Node's fs.watch before it
 * reports ready, so a missing directory fails and a throw dies) fails the arming as a CheckerFailed, and one that ends
 * without the entry fails as one, so the wait ends whatever the watch does, never on an arming that will not come. The
 * watch is of the worker's own data, which the runner's guard reads as no observation.
 */
export const entered = (
	fs: FileSystem.FileSystem,
	waiting: Ref.Ref<string>,
	dir: string,
	name: string
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const watchFailed = failed(`watching ${dir} for ${name}`)
			const armed = yield* Deferred.make<void, CheckerFailed>()
			yield* Ref.set(waiting, `the watch of ${dir} to arm, for ${name}`)
			const appeared = yield* fs
				.watch(dir, { onReady: () => Deferred.doneUnsafe(armed, Effect.void) })
				.pipe(
					Stream.filter((event) => event.path === name),
					Stream.runHead,
					Effect.mapError(watchFailed),
					Effect.catchDefect((defect) => Effect.fail(watchFailed(defect))),
					Effect.flatMap(
						Option.match({
							onNone: () =>
								Effect.fail(
									new CheckerFailed({
										reason: `the watch of ${dir} ended before ${name} stood in it`
									})
								),
							onSome: () => Effect.void
						})
					),
					Effect.onExit((exit) => Deferred.done(armed, Exit.asVoid(exit))),
					Effect.forkScoped
				)
			yield* Deferred.await(armed)
			yield* Ref.set(waiting, `${name} to stand in ${dir}, its watch armed`)
			if (!(yield* Effect.mapError(fs.exists(`${dir}/${name}`), watchFailed))) {
				yield* Fiber.join(appeared)
			}
		})
	)

/**
 * The native compiler's executable, where typescript/lib/getExePath.js finds it from the checkout's TypeScript: its
 * platform's package, which the package manager links beside the TypeScript package it is an optional dependency of,
 * where Node's resolution from TypeScript's own directory finds it.
 */
const exeOf = (root: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const typescript = yield* fs.realPath(path.join(root, "node_modules/typescript"))
		return yield* fs.realPath(
			path.join(
				path.dirname(typescript),
				"@typescript",
				`typescript-${process.platform}-${process.arch}`,
				"lib",
				"tsc"
			)
		)
	})

/** The arguments the server is spawned with, its pipe's directory last. */
const serverArgs = (root: string, pipe: string) => [
	"--api",
	"--async",
	"--cwd",
	root,
	"--pipe",
	pipe
]

/**
 * A server for the checkout at `root`, in a scope of its own under `parent`: spawned with its socket under a directory
 * this worker made, ready once the socket stands. tsgo makes `--pipe`'s directory and listens at its `socket`, before it
 * loads anything, prints nothing when ready, ignores SIGTERM (so its scope kills its tree with SIGKILL), and exits when
 * its parent does. The wait for its socket is raced against its exit and against the stall guard on its tree, so it
 * ends whatever the server does: an exit before the socket stands fails as a CheckerFailed with what the server printed,
 * and a tree that stands still for a whole window before the socket is seen is a stall, its verdict naming what the
 * worker waited on, which of the server's entries stand, the tree's kernel waits and its goroutines (CompilerStalled).
 * Its scope's close asks nothing of it, since a dead server answers no request: a live one's client is closed first
 * (closedLive).
 */
const serverOf = (root: string, exe: string, parent: Scope.Scope) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const scope = yield* Scope.fork(parent)
		const started = Effect.gen(function* () {
			const dir = yield* Effect.mapError(
				fs.makeTempDirectoryScoped({ prefix: "tsgo-" }),
				failed("making the server's directory")
			)
			const pipe = `${dir}/api`
			const waiting = yield* Ref.make(`the watch of ${dir} to arm, for api`)
			const ready = yield* entered(fs, waiting, dir, "api").pipe(
				Effect.andThen(entered(fs, waiting, pipe, "socket")),
				Effect.forkScoped
			)
			const handle = yield* Effect.mapError(
				ChildProcess.make(exe, serverArgs(root, pipe), {
					cwd: root,
					env: { PWD: root },
					extendEnv: true,
					stdin: "ignore",
					stdout: "ignore",
					stderr: "pipe",
					killSignal: "SIGKILL"
				}),
				failed("spawning the server")
			)
			const stderr = yield* handle.stderr.pipe(
				Stream.decodeText,
				Stream.mkString,
				Effect.forkScoped
			)
			const spawned: Spawned = { pid: handle.pid, exe, stderr, scope }
			const ended = yield* Effect.raceAllFirst([
				ready.pipe(Fiber.join, Effect.as({ kind: "ready" as const })),
				Effect.mapBoth(handle.exitCode, {
					onFailure: failed("waiting on the server"),
					onSuccess: (code) => ({ kind: "exited" as const, code })
				}),
				Effect.map(stalled(handle.pid, compilerStallGuard), (stall) => ({
					kind: "stalled" as const,
					stall
				}))
			])
			switch (ended.kind) {
				case "ready": {
					const server: Server = {
						...spawned,
						api: new API({ pipe: `${pipe}/socket` }),
						opened: Option.none()
					}
					return server
				}
				case "exited": {
					const printed = yield* stderr.pipe(
						Fiber.join,
						Effect.orElseSucceed(() => ""),
						Effect.timeoutOption(compilerStallGuard.window)
					)
					return yield* new CheckerFailed({
						reason: `the server exited with ${String(ended.code)} while the worker waited on ${yield* Ref.get(waiting)}, having printed: ${Option.getOrElse(printed, () => "(nothing it closed within a stall window)")}`
					})
				}
				case "stalled": {
					const standing = yield* Effect.filter([pipe, `${pipe}/socket`], (entry) =>
						Effect.orElseSucceed(fs.exists(entry), () => false)
					)
					const waited = `${yield* Ref.get(waiting)} (of ${pipe} and its socket, standing: [${Arr.join(standing, ", ")}])`
					const tree = yield* shownTree(fs, handle.pid)
					return yield* new CompilerStalled({
						command: exe,
						args: serverArgs(root, pipe),
						overrun: ended.stall,
						waited,
						tree,
						goroutines: yield* dumped(spawned)
					})
				}
			}
		})
		return yield* started.pipe(
			Scope.provide(scope),
			Effect.onError((cause) => Scope.close(scope, Exit.failCause(cause)))
		)
	})

/**
 * Asks a stalled server for its goroutines and ends it: SIGQUIT to the tree's tsgo (under the guard the spawned process
 * is strace, which a SIGQUIT kills before tsgo prints anything), on which Go's runtime prints every goroutine and exits;
 * what it printed on stderr to its end, read within one stall window, is the dump. Then its scope closes, which kills
 * what is left of the tree.
 */
const dumped = (server: Spawned) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const tree = yield* treeOf(fs, server.pid)
		const tsgo = yield* Effect.filter(tree, (pid) =>
			fs.readLink(`/proc/${pid}/exe`).pipe(
				Effect.option,
				Effect.map((exe) => Option.isSome(exe) && exe.value === server.exe)
			)
		)
		for (const pid of tsgo) {
			yield* Effect.ignore(
				Effect.try({
					try: () => process.kill(pid, "SIGQUIT"),
					catch: failed("asking tsgo for its goroutines")
				})
			)
		}
		const goroutines = yield* server.stderr.pipe(
			Fiber.join,
			Effect.orElseSucceed(() => ""),
			Effect.timeoutOption(compilerStallGuard.window)
		)
		yield* Scope.close(server.scope, Exit.void)
		return Option.getOrElse(goroutines, () => "(tsgo printed nothing within a stall window)")
	})

/**
 * The diagnostics `files` of the program of `config` raise, asked of `server`: the project opened in a snapshot updated
 * from the server's last (which closes the last project and keeps every source file the two share), the last disposed,
 * then the configuration's diagnostics, the program's, and the syntax and types of `files` alone. Never the global
 * diagnostics or the whole program's types, each a check of every file (~8 s): the sources' facts make them moot
 * (moduleDetection force, so no batch module adds a global), and the repository's typecheck owns them.
 *
 * The update reports the last batch's files deleted, as they are (its Scratch.dir went with its case): a file-change
 * notice is what makes tsgo's session drop every file text it cached that no open project reads (project/snapshot.go
 * shouldCleanDiskCache), and the API's project opens and closes are none, so without it a server kept the text of every
 * batch it ever checked, ~0.7 MB a batch of the schema and ChangeSet agreements, for the worker's life. So a server
 * holds the sources and one batch's files, never more; the last batch's are held until the next update, the first
 * moment they can go, since closing its project before the next opens would release the sources as well.
 */
const diagnosticsOf = (server: Server, config: string, files: ReadonlyArray<string>) =>
	Effect.gen(function* () {
		const snapshot = yield* Option.match(server.opened, {
			onNone: () =>
				asked("opening the program", () => server.api.createSnapshot({ openProjects: [config] })),
			onSome: (opened) =>
				asked("opening the program", () =>
					opened.snapshot.update({
						openProjects: [config],
						closeProjects: [opened.config],
						fileNotifications: { deleted: [...opened.placed] }
					})
				)
		})
		yield* Option.match(server.opened, {
			onNone: () => Effect.void,
			onSome: (opened) => asked("releasing the last program", () => opened.snapshot.dispose())
		})
		const next: Server = {
			...server,
			opened: Option.some({ snapshot, config, placed: [config, ...files] })
		}
		const project = snapshot.getConfiguredProject(config)
		if (project === undefined) {
			return yield* new CheckerFailed({ reason: `the server opened no project for ${config}` })
		}
		const program = project.program
		const [configured, programmed, syntax, types] = yield* Effect.all([
			asked("reading the configuration's diagnostics", () =>
				program.getConfigFileParsingDiagnostics()
			),
			asked("reading the program's diagnostics", () => program.getProgramDiagnostics()),
			asked("reading the syntax's diagnostics", () => program.getSyntacticDiagnostics(files)),
			asked("reading the types' diagnostics", () => program.getSemanticDiagnostics(files))
		])
		const checked: ReadonlyArray<Diagnostic> = [...configured, ...programmed, ...syntax, ...types]
		return [checked, next] as const
	})

/**
 * The bytes `server`'s heap holds live, and the server: the inuse_space of a heap profile it writes into a directory
 * this worker made, taken twice, since Go's heap profile counts the heap as of the last collection whose sweep has
 * ended and the first request's collection (runtime.GC in tsgo's pprof.SaveHeapProfile) is the one the second reads.
 */
const heldOf: Ask<number> = (server) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* Effect.mapError(
				fs.makeTempDirectoryScoped({ prefix: "tsgo-heap-" }),
				failed("making the heap profile's directory")
			)
			yield* asked("collecting the server's heap", () => server.api.debug.saveHeapProfile(dir))
			const written = yield* asked("profiling the server's heap", () =>
				server.api.debug.saveHeapProfile(dir)
			)
			const profile = yield* Effect.mapError(
				fs.readFile(written),
				failed("reading the heap profile")
			)
			const unzipped = yield* Effect.try({
				try: () => gunzipSync(profile),
				catch: failed("unzipping the heap profile")
			})
			const bytes = yield* inuseBytes(unzipped).pipe(
				Effect.fromOption,
				Effect.mapError(
					() => new CheckerFailed({ reason: `the heap profile ${written} counts no inuse_space` })
				)
			)
			return [bytes, server] as const
		})
	)

/**
 * One request on `held`'s server, `what` it asks, opened first where it is dead: the request raced against the stall
 * guard on the server's process tree. A stall's verdict names the request it waited on and the tree's kernel waits,
 * dumps the server's goroutines and leaves it dead; a failed request leaves it dead too, its scope closed, since its
 * state is then unknown.
 */
const askedOn = <A>(
	root: string,
	exe: string,
	parent: Scope.Scope,
	held: Held,
	what: string,
	ask: Ask<A>
): Effect.Effect<Step<A>, CheckerFailed | CompilerStalled, NodeServices.NodeServices> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const dead: Held = { kind: "dead" }
		const server = held.kind === "live" ? held.server : yield* serverOf(root, exe, parent)
		const ended = yield* ask(server).pipe(
			Effect.result,
			Effect.map((result) => ({
				kind: "answered" as const,
				result
			})),
			Effect.raceFirst(
				Effect.map(stalled(server.pid, compilerStallGuard), (stall) => ({
					kind: "stalled" as const,
					stall
				}))
			)
		)
		switch (ended.kind) {
			case "answered":
				return yield* Result.match(ended.result, {
					onSuccess: ([answer, next]) => {
						const live: Held = { kind: "live", server: next }
						return Effect.succeed([Result.succeed(answer), live] as const)
					},
					onFailure: (error) =>
						Effect.as(Scope.close(server.scope, Exit.void), [
							Result.fail<CompilerStalled | CheckerFailed>(error),
							dead
						] as const)
				})
			case "stalled": {
				const tree = yield* shownTree(fs, server.pid)
				const goroutines = yield* dumped(server)
				const stall = new CompilerStalled({
					command: exe,
					args: ["--api", "--async", "--cwd", root],
					overrun: ended.stall,
					waited: `its answer to ${what}`,
					tree,
					goroutines
				})
				return [Result.fail<CompilerStalled | CheckerFailed>(stall), dead] as const
			}
		}
	})

/**
 * Closes a worker's server at the worker's end: a live one's client first, which releases its snapshot, within one
 * stall window, then its scope, which kills its tree.
 */
const closedLive = (held: Held) =>
	held.kind === "live"
		? asked("closing the client", () => held.server.api.close()).pipe(
				Effect.ignore,
				Effect.timeoutOption(compilerStallGuard.window),
				Effect.andThen(Scope.close(held.server.scope, Exit.void))
			)
		: Effect.void

/**
 * The CPU WarmChecker's open may spend (property.ts Need budget): it resolves the native compiler, spawns its API
 * server and waits for the server's socket, which the server makes before it loads anything.
 *
 * @limitKind measured
 * @owner the type tier's agreements (test/support/types/batch/agreement.ts)
 * @unit milliseconds of CPU as the runner's meter reads it (live.ts processWorkNow): the worker's and its descendants'
 * @scope each open of WarmChecker on one worker, in the group of an agreement's needs (Scratch.dir, Checkout.dir)
 * @evidence ~/.cache/grizzle-release/census/warmcheck/open.txt: five runs of warm.mjs (beside it), which spawns the
 *   server and waits for its socket as serverOf does, and reads the server's CPU from /proc/<pid>/stat
 * @observed 2026-12-01, 23:38 UTC
 * @environment cassowary, Ubuntu 26.04 (Linux 7.0.0) on an AWS Graviton3 (arm64) instance with 64 logical CPUs, Node
 *   26.13.1, TypeScript 7.1.0-beta (tsgo, patched by effect-tsgo); load average 38 to 69
 * @workload one open: the spawn, the two watches and the socket's appearance
 * @result 7 to 137 ms of wall from the spawn to the socket (the slowest the first, a cold executable), the server's
 *   CPU under one clock tick (10 ms) in each
 * @decision 1 s: seven times the slowest open measured, whose wall bounds its CPU. Nothing the open does can take long;
 *   past it the spawn or the server's start has regressed
 * @revalidate a TypeScript 7 or tsgo upgrade, a server that loads its sources before it listens, another machine
 */
const warmCheckerBudgetMillis = 1000

/** The key of WarmChecker, by which every agreement of a worker shares its one server. */
const key = "grizzle test/support/types/batch/checker.ts WarmChecker"

const needFailed = (error: { readonly message: string }) =>
	NeedFailed.make({ need: key, message: error.message })

/**
 * A worker's warm compiler, its server opened with the need and kept for the worker's life, killed with the worker's
 * scope. Its checks are one at a time: each moves the server's one live snapshot to its own program.
 */
export const WarmChecker: Need<WarmChecker> = {
	key,
	budget: warmCheckerBudgetMillis,
	runNeeds: [],
	open: Effect.map(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const path = yield* Path.Path
			const parent = yield* Scope.Scope
			const services = yield* Effect.context<NodeServices.NodeServices>()
			const checkout = yield* Effect.flatMap(Checkout.dir.open, (take) => Effect.scoped(take))
			const root = yield* Effect.mapError(fs.realPath(checkout), needFailed)
			const exe = yield* Effect.mapError(exeOf(root), needFailed)
			const first = yield* Effect.mapError(serverOf(root, exe, parent), needFailed)
			const held = yield* SynchronizedRef.make<Held>({ kind: "live", server: first })
			yield* Effect.addFinalizer(() => held.pipe(SynchronizedRef.get, Effect.flatMap(closedLive)))
			const onServer = <A>(what: string, ask: Ask<A>) =>
				held.pipe(
					SynchronizedRef.modifyEffect((now) =>
						askedOn(root, exe, parent, now, what, ask).pipe(
							Effect.catch((error) => {
								const step: Step<A> = [Result.fail(error), now]
								return Effect.succeed(step)
							}),
							Effect.provideContext(services)
						)
					),
					Effect.flatMap((step: Step<A>[0]) => Effect.fromResult(step))
				)
			const checker: WarmChecker = {
				check: (dir, files) =>
					onServer(`the diagnostics of ${dir}`, (server) =>
						diagnosticsOf(server, path.join(dir, "tsconfig.json"), files)
					),
				held: onServer("its heap's live bytes", heldOf)
			}
			return checker
		}),
		Effect.succeed
	)
}
