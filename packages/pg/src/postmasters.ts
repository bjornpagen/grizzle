import {
	Array as Arr,
	Data,
	Effect,
	FileSystem,
	Formatter,
	Option,
	type PlatformError,
	Predicate,
	Stream,
	String as Str
} from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"

import { regex } from "arkregex"

/** A file the search reads cannot be read, for a reason other than its absence. */
class Unreadable extends Data.TaggedError("Unreadable")<{
	readonly path: string
	readonly cause: PlatformError.PlatformError
}> {
	override get message(): string {
		return `${this.path} cannot be read: ${this.cause.message}`
	}
}

/**
 * Whether a failure's cause is Node's error for a process that ended between /proc's listing and the read of its entry:
 * errno ESRCH, what Linux 7.0 answered a readlink of /proc/<pid>/exe for such a process (test/unit/substrate/
 * postmasters.test.ts, red under load in the unit tier of grizzle 864cc4cc6 with toolchain b1e430ad2). Effect's mapping of Node's errors (@effect/platform-node's
 * handleErrnoException) names no reason for it, so it arrives as an Unknown system error whose cause carries the code.
 */
const reaped = (cause: unknown): boolean =>
	Predicate.hasProperty(cause, "code") && cause.code === "ESRCH"

/**
 * What `read` reads of a process's /proc entry, or none once the process has ended: the entry gone (NotFound), or the
 * process reaped as it is read (an Unknown error whose cause is `reaped`). Every other failure is the read's.
 */
const whileRunning = <A>(
	read: Effect.Effect<A, PlatformError.PlatformError>
): Effect.Effect<Option.Option<A>, PlatformError.PlatformError> =>
	read.pipe(
		Effect.asSome,
		Effect.catchReasons("PlatformError", {
			NotFound: () => Effect.succeedNone,
			Unknown: (reason, error) => (reaped(reason.cause) ? Effect.succeedNone : Effect.fail(error))
		})
	)

/**
 * A postmaster running a build some tree holds: its process; its data directory and port as its lock file,
 * postmaster.pid, records them (lines 2 and 4); and its executable as the kernel names it, which ends in ` (deleted)`
 * once the file it runs has been replaced or removed since it started.
 */
interface Postmaster {
	readonly pid: number
	readonly data: string
	readonly port: number
	readonly executable: string
}

/** A postmaster's lock file holds no process, data directory and port in its first four lines. */
class LockFileUnparsed extends Data.TaggedError("LockFileUnparsed")<{
	readonly path: string
	readonly text: string
}> {
	override get message(): string {
		return `${this.path} is not a postmaster's lock file: ${Formatter.format(this.text)}`
	}
}

/**
 * A lock file's first four lines: the process that holds it (negative for a single-user backend), the data directory,
 * the start time and the port.
 */
const lockFile = regex("^(-?[0-9]+)\n([^\n]+)\n[^\n]*\n([0-9]+)\n")

/** A process's directory under /proc: its id. */
const processId = regex("^[0-9]+$")

/** The kernel's suffix to the name of an executable that was replaced or removed after its process started. */
const deleted = " (deleted)"

/** The path an executable was started from, as the kernel names it, without the suffix of one since replaced. */
const startedFrom = (executable: string): string =>
	Str.endsWith(deleted)(executable) ? Str.slice(0, -deleted.length)(executable) : executable

/** A process discovered on macOS by `lsof -nP -d txt,cwd -F pfn` whose working directory was reported. */
interface DarwinProcess {
	readonly pid: string
	readonly cwd: string
	readonly executables: ReadonlyArray<string>
}

type LsofCwd = { readonly tag: "Unreported" } | { readonly tag: "Known"; readonly path: string }
type LsofField = "none" | "cwd" | "txt"
type LsofEntry = { pid: string; cwd: LsofCwd; executables: Array<string> }

/** Parses `lsof -nP -d txt,cwd -F pfn` output into per-process pid, cwd and text image paths. */
const parseDarwinLsof = (output: string): ReadonlyArray<DarwinProcess> => {
	const entries: Array<LsofEntry> = []
	let current: { readonly tag: "None" } | { readonly tag: "Entry"; readonly entry: LsofEntry } = {
		tag: "None"
	}
	let field: LsofField = "none"
	for (const line of Str.split("\n")(output)) {
		if (line.length === 0) {
			continue
		}
		const tag = line[0]
		const value = Str.slice(1)(line)
		if (tag === "p") {
			const entry: LsofEntry = { pid: value, cwd: { tag: "Unreported" }, executables: [] }
			entries.push(entry)
			current = { tag: "Entry", entry }
			field = "none"
		} else if (tag === "f") {
			field = value === "cwd" ? "cwd" : value === "txt" ? "txt" : "none"
		} else if (tag === "n" && current.tag === "Entry") {
			if (field === "cwd") {
				current.entry.cwd = { tag: "Known", path: value }
			} else if (field === "txt") {
				current.entry.executables.push(value)
			}
		}
	}
	const results: Array<DarwinProcess> = []
	for (const entry of entries) {
		if (entry.cwd.tag === "Known") {
			results.push({ pid: entry.pid, cwd: entry.cwd.path, executables: entry.executables })
		}
	}
	return results
}

/**
 * Enumerates postmasters running one of `binaries` on macOS (which has no `/proc`) via `/usr/sbin/lsof`, reading each
 * matching process's `postmaster.pid` from its working directory with the same lock-file contract as Linux.
 */
const darwinPostmastersOf = (
	fs: FileSystem.FileSystem,
	trees: ReadonlyArray<string>
): Effect.Effect<
	ReadonlyArray<Postmaster>,
	Unreadable | LockFileUnparsed,
	ChildProcessSpawner.ChildProcessSpawner
> =>
	Effect.scoped(
		Effect.gen(function* () {
			const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
			const resolvedTrees = yield* Effect.forEach(trees, (tree) =>
				fs.realPath(tree).pipe(Effect.orElseSucceed(() => tree))
			)
			const binaries = Arr.dedupe(
				Arr.map([...trees, ...resolvedTrees], (tree) => `${tree}/bin/postgres`)
			)
			const lsof = "/usr/sbin/lsof"
			const handle = yield* spawner
				.spawn(
					ChildProcess.make(lsof, ["-nP", "-d", "txt,cwd", "-F", "pfn"], {
						stdin: "ignore",
						stderr: "ignore"
					})
				)
				.pipe(Effect.mapError((cause) => new Unreadable({ path: lsof, cause })))
			const [stdout, exitCode] = yield* Effect.all(
				[handle.stdout.pipe(Stream.decodeText, Stream.mkString), handle.exitCode],
				{ concurrency: "unbounded" }
			).pipe(Effect.mapError((cause) => new Unreadable({ path: lsof, cause })))
			if (exitCode !== 0 && stdout.length === 0) {
				return []
			}
			const postmasters = yield* Effect.forEach(
				parseDarwinLsof(stdout),
				(proc): Effect.Effect<Option.Option<Postmaster>, Unreadable | LockFileUnparsed> =>
					Effect.gen(function* () {
						const executable = Arr.findFirst(proc.executables, (exe) =>
							Arr.contains(binaries, startedFrom(exe))
						)
						if (Option.isNone(executable)) {
							return Option.none()
						}
						const lock = `${proc.cwd}/postmaster.pid`
						const text = yield* fs.readFileString(lock).pipe(
							whileRunning,
							Effect.mapError((cause) => new Unreadable({ path: lock, cause }))
						)
						if (Option.isNone(text)) {
							return Option.none()
						}
						const lines = lockFile.exec(text.value)
						if (lines === null) {
							return yield* new LockFileUnparsed({ path: lock, text: text.value })
						}
						const [, holder, data, port] = lines
						if (holder !== proc.pid) {
							return Option.none()
						}
						return Option.some({
							pid: Number(proc.pid),
							data,
							port: Number(port),
							executable: executable.value
						})
					})
			)
			return Arr.getSomes(postmasters)
		})
	)

/**
 * Every postmaster running the bin/postgres of one of `trees`: each process whose executable, as /proc/<pid>/exe names
 * it on Linux (or `/usr/sbin/lsof` on macOS), is or was one of those files, and whose data directory's lock file names
 * the process itself. A postmaster works in its data directory, so /proc/<pid>/cwd (or lsof `cwd`) is that directory,
 * and its backends, which share it, are not the process the lock file names. A process that ends while it is read
 * (whileRunning: its /proc entry gone, or the process reaped as it is read), or whose executable this user may not
 * read, is none; any other failure to read is Unreadable, so the list is never short of a postmaster this user can see.
 */
export const postmastersOf = (
	trees: ReadonlyArray<string>
): Effect.Effect<
	ReadonlyArray<Postmaster>,
	Unreadable | LockFileUnparsed,
	FileSystem.FileSystem | ChildProcessSpawner.ChildProcessSpawner
> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const binaries = Arr.map(trees, (tree) => `${tree}/bin/postgres`)
		if (process.platform === "darwin") {
			return yield* darwinPostmastersOf(fs, trees)
		}
		const postmaster = (
			pid: string
		): Effect.Effect<Option.Option<Postmaster>, Unreadable | LockFileUnparsed> =>
			Effect.gen(function* () {
				const exe = `/proc/${pid}/exe`
				const executable = yield* whileRunning(fs.readLink(exe)).pipe(
					Effect.catchReason("PlatformError", "PermissionDenied", () => Effect.succeedNone),
					Effect.mapError((cause) => new Unreadable({ path: exe, cause }))
				)
				if (Option.isNone(executable) || !Arr.contains(binaries, startedFrom(executable.value))) {
					return Option.none()
				}
				const cwd = `/proc/${pid}/cwd`
				const lock = `${cwd}/postmaster.pid`
				const text = yield* fs.readFileString(lock).pipe(
					whileRunning,
					Effect.mapError((cause) => new Unreadable({ path: lock, cause }))
				)
				if (Option.isNone(text)) {
					return Option.none()
				}
				const lines = lockFile.exec(text.value)
				if (lines === null) {
					return yield* new LockFileUnparsed({ path: lock, text: text.value })
				}
				const [, holder, data, port] = lines
				if (holder !== pid) {
					return Option.none()
				}
				return Option.some({
					pid: Number(pid),
					data,
					port: Number(port),
					executable: executable.value
				})
			})
		const pids = yield* Effect.mapError(
			fs.readDirectory("/proc"),
			(cause) => new Unreadable({ path: "/proc", cause })
		)
		const postmasters = yield* Effect.forEach(
			Arr.filter(pids, (name) => processId.test(name)),
			postmaster
		)
		return Arr.getSomes(postmasters)
	})
