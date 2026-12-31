/**
 * The `grizzle` command line: reads its arguments, loads the configuration, runs the command, and answers an exit
 * status (errors.ts, diagnosticOf): 0 done, 1 refused, 2 malformed arguments or configuration,
 * 70 an engine or internal fault. Every diagnostic is one line on standard error; standard output carries only what a
 * command prints (the usage).
 */

import { Array as Arr, Console, Effect, type FileSystem, Path, String as Str } from "effect"
import type { ChildProcessSpawner } from "effect/process"
import { drain, formatMigrateReport, migrate } from "#cli/apply.ts"
import { parseCommand, usage } from "#cli/command.ts"
import { migrateCross } from "#cli/cross.ts"
import type { EngineSource } from "#cli/engine.ts"
import {
	ArgumentsMalformed,
	type CliError,
	cliError,
	diagnosticOf,
	EngineFault
} from "#cli/errors.ts"
import { check, generate } from "#cli/generate.ts"
import { migrateNew, plan } from "#cli/migrate.ts"
import { grantOffer } from "#cli/offer.ts"
import { loadProject, type Project } from "#cli/project.ts"
import { ready } from "#cli/ready.ts"
import { verify } from "#cli/verify.ts"

/** The exit statuses a run ends with. */
export type Status = 0 | 1 | 2 | 70

const done: Status = 0

const defectDetail = (defect: unknown): string =>
	Str.trim(
		Arr.join(
			Arr.filter(
				Str.split("\n")(
					Str.replaceAll("\r", "\n")(Error.isError(defect) ? defect.message : String(defect))
				),
				(line) => line !== ""
			),
			" "
		)
	)

/**
 * Runs the command line `argv` (the arguments after the program's own) from the directory `cwd`, with the engine
 * source `engine`, to its exit status, its project the configuration file's (loadProject).
 */
export const runCli = <R>(
	argv: ReadonlyArray<string>,
	cwd: string,
	engine: EngineSource<R>
): Effect.Effect<
	Status,
	never,
	R | FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner
> => runCliWith(argv, cwd, engine, loadProject)

/**
 * Runs the command line `argv` as runCli does, its project the one `load` makes of the configuration file the command
 * names (absolute): the oracle's differential loads one whose installations a v1 entry's import already described.
 */
export const runCliWith = <R>(
	argv: ReadonlyArray<string>,
	cwd: string,
	engine: EngineSource<R>,
	load: (file: string) => Effect.Effect<Project, CliError, FileSystem.FileSystem | Path.Path>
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
		const project = yield* load(path.resolve(cwd, command.config))
		switch (command.kind) {
			case "generate": {
				const e = yield* engine.engine
				const expectedEngine = yield* engine.identity
				yield* generate(project, e, expectedEngine)
				break
			}
			case "check": {
				const e = yield* engine.engine
				const expectedEngine = yield* engine.identity
				yield* check(project, e, expectedEngine)
				break
			}
			case "migrateNew":
				yield* Effect.flatMap(engine.engine, (e) =>
					migrateNew(project, e, command.name, command.declared, command.steps)
				)
				break
			case "plan":
				yield* Effect.flatMap(engine.engine, (e) =>
					plan(project, e, command.declared, command.steps)
				)
				break
			case "migrateCross":
				yield* Effect.flatMap(engine.engine, (e) =>
					migrateCross(
						project,
						e,
						command.root,
						command.from,
						command.renames,
						command.logins,
						command.emptyNext,
						command.derivedPairs
					)
				)
				break
			case "migrate": {
				const report = yield* migrate(project, command.lockWait, command.drain, command.target)
				if (command.output.kind === "report") {
					yield* Console.log(formatMigrateReport(report))
				}
				break
			}
			case "ready": {
				const expectedEngine = yield* engine.identity
				yield* ready(project, expectedEngine)
				break
			}
			case "verify": {
				const expectedEngine = yield* engine.identity
				yield* verify(project, expectedEngine, command.target)
				break
			}
			case "drain":
				yield* drain(project, command.target)
				break
			case "grantOffer":
				yield* grantOffer(project, command.consumer, command.grantee)
				break
		}
		return done
	}).pipe(
		Effect.catchDefect((defect) =>
			new EngineFault({ detail: defectDetail(defect) }).pipe(cliError, Effect.fail)
		),
		Effect.catchTag("CliError", (e) =>
			Effect.gen(function* () {
				const { lines, status } = diagnosticOf(e.reason)
				yield* Console.error(Arr.join(lines, "\n"))
				return status
			})
		)
	)
