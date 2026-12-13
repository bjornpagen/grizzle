import { Array as Arr, Effect, FileSystem, Record, Stream, String as Str } from "effect"
import { ChildProcess } from "effect/process"
import { OracleError, CommandFailed } from "#oracle/errors.ts"

/** What a child run to completion did: its exit status and its output. */
interface Ran {
	readonly status: number
	readonly stdout: string
	readonly stderr: string
}

/** The flags every Node the oracle runs is started with, as the `grizzle` bin's own shebang gives them. */
export const hardened = ["--disable-proto=delete", "--disable-sigusr1"] as const

/** Where a child runs and what its environment adds to the oracle's. */
interface Spawn {
	readonly cwd: string
	readonly env: Readonly<Record<string, string>>
}

/**
 * Runs `command` over `args` to completion in a scope of its own, which kills it when the run is interrupted; its stdin
 * is empty. A child that cannot be spawned or read is a defect of the run.
 */
export const run = Effect.fn("run")(
	function* (command: string, args: ReadonlyArray<string>, spawn: Spawn) {
		const handle = yield* ChildProcess.make(command, args, {
			cwd: spawn.cwd,
			env: { ...spawn.env },
			extendEnv: true,
			stdin: "ignore"
		})
		const [stdout, stderr, status] = yield* Effect.all(
			[
				handle.stdout.pipe(Stream.decodeText, Stream.mkString),
				handle.stderr.pipe(Stream.decodeText, Stream.mkString),
				handle.exitCode
			],
			{ concurrency: "unbounded" }
		)
		const ran: Ran = { status, stdout, stderr }
		return ran
	},
	Effect.scoped,
	Effect.orDie
)

/** The last lines of a command's output, which a failure names. */
const tailOf = (ran: Ran): string => {
	const lines = Str.split(Str.trimEnd(`${ran.stdout}\n${ran.stderr}`), "\n")
	return Arr.join(Arr.takeRight(lines, tailLines), "\n")
}

/**
 * How many lines of a failed command's output its failure carries.
 *
 * @limitKind provisional
 * @owner oracle
 * @unit lines
 * @scope one failed command's report
 */
const tailLines = 40

/** Runs a command the oracle's own work needs: one exiting other than 0 fails the command, naming it. */
export const checked = (name: string, command: string, args: ReadonlyArray<string>, spawn: Spawn) =>
	run(command, args, spawn).pipe(
		Effect.filterOrFail(
			(ran) => ran.status === 0,
			(ran) =>
				new OracleError({
					reason: new CommandFailed({
						command: name,
						cwd: spawn.cwd,
						status: ran.status,
						tail: tailOf(ran)
					})
				})
		)
	)

/** A shell line run as a command, for the pipes and redirections the oracle's preparation uses. */
export const shell = (name: string, line: string, spawn: Spawn) =>
	checked(name, "/bin/bash", ["-c", `set -euo pipefail\n${line}`], spawn)

/** A text quoted for the shell: one word, whatever it holds. */
export const quoted = (text: string): string => `'${Str.replaceAll("'", "'\\''")(text)}'`

/** A text as a TypeScript string literal, for the modules the oracle writes. */
export const literal = (text: string): string => {
	const escaped = [
		["\\", "\\\\"],
		['"', '\\"'],
		["\n", "\\n"],
		["\r", "\\r"],
		["\u2028", "\\u2028"],
		["\u2029", "\\u2029"]
	] as const
	return `"${Arr.reduce(escaped, text, (t, [from, to]) => Str.replaceAll(from, to)(t))}"`
}

/**
 * The variables of a child's environment of its own under `dir`: its temporary directory and every XDG base directory,
 * each made, so nothing a command caches, keeps or leaves behind is read by another.
 */
export const isolated = Effect.fn("isolated")(function* (dir: string) {
	const fs = yield* FileSystem.FileSystem
	const vars: Readonly<Record<string, string>> = {
		TMPDIR: `${dir}/tmp`,
		XDG_CACHE_HOME: `${dir}/cache`,
		XDG_STATE_HOME: `${dir}/state`,
		XDG_DATA_HOME: `${dir}/data`,
		XDG_CONFIG_HOME: `${dir}/config`
	}
	yield* Effect.forEach(Record.values(vars), (path) => fs.makeDirectory(path, { recursive: true }))
	return vars
})
