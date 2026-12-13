/**
 * The `grizzle` command line: reads its arguments, loads the configuration, runs the command, and answers an exit
 * status (docs/engine.md "6. The command line's own codes"): 0 done, 1 refused, 2 malformed arguments or configuration,
 * 70 an engine or internal fault. Every diagnostic is one line on standard error; standard output carries only what a
 * command prints (the usage).
 */

import { Array as Arr, Console, Effect, type FileSystem, Path } from "effect"
import type { ChildProcessSpawner } from "effect/process"
import { parseCommand, usage } from "#cli/command.ts"
import type { Engine } from "#cli/engine.ts"
import { ArgumentsMalformed, type CliError, cliError, diagnosticOf } from "#cli/errors.ts"
import { check, generate } from "#cli/generate.ts"
import { loadProject } from "#cli/project.ts"

/** The exit statuses a run ends with. */
export type Status = 0 | 1 | 2 | 70

const done: Status = 0

/**
 * Runs the command line `argv` (the arguments after the program's own) from the directory `cwd`, with the engine
 * `engine` yields, to its exit status.
 */
export const runCli = <R>(
	argv: ReadonlyArray<string>,
	cwd: string,
	engine: Effect.Effect<Engine, CliError, R>
): Effect.Effect<
	Status,
	never,
	R | FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner
> =>
	Effect.gen(function* () {
		const parsed = parseCommand(argv)
		if (parsed.kind === "malformed") {
			return yield* cliError(new ArgumentsMalformed({ detail: parsed.detail }))
		}
		const command = parsed.command
		if (command.kind === "help") {
			yield* Console.log(usage)
			return done
		}
		const path = yield* Path.Path
		const project = yield* loadProject(path.resolve(cwd, command.config))
		const run = command.kind === "generate" ? generate : check
		const located = yield* engine
		yield* run(project, located)
		return done
	}).pipe(
		Effect.catchTag("CliError", (e) =>
			Effect.gen(function* () {
				const { lines, status } = diagnosticOf(e.reason)
				yield* Console.error(Arr.join(lines, "\n"))
				return status
			})
		)
	)
