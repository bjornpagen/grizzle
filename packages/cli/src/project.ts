/**
 * The project a command runs on: the configuration file the command names, its directory the project root every path
 * is read from and written to, and its default export read installation by installation (config.ts).
 */

import { registerHooks } from "node:module"
import { Effect, FileSystem, Path } from "effect"
import { type ReadConfig, readConfig } from "#cli/config.ts"
import { type CliError, cliError, ConfigMalformed, ConfigUnloaded } from "#cli/errors.ts"

/** The project: its root (the configuration's directory, absolute), its configuration file's name and its settings. */
export interface Project {
	readonly root: string
	readonly configFile: string
	readonly config: ReadConfig
}

/**
 * Imports the configuration file `url` by the one fixed specifier `grizzle:config`, which a resolve hook, registered
 * for this import alone and removed after it, maps to the file: the command line's own imports keep literal
 * specifiers, and the project's configuration is a module outside them.
 */
const importConfig = (url: string): Promise<unknown> => {
	const hook = registerHooks({
		resolve: (specifier, context, nextResolve) =>
			specifier === "grizzle:config" && context.parentURL === import.meta.url
				? nextResolve(url, context)
				: nextResolve(specifier, context)
	})
	return import("grizzle:config").finally(() => hook.deregister())
}

/** Loads the configuration file at `file` (absolute): its module imported once, its default export read. */
export const loadProject = (
	file: string
): Effect.Effect<Project, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const configFile = path.basename(file)
		const present = yield* fs
			.exists(file)
			.pipe(
				Effect.mapError((e) =>
					cliError(new ConfigUnloaded({ file: configFile, detail: e.message }))
				)
			)
		if (!present) {
			return yield* cliError(
				new ConfigUnloaded({ file: configFile, detail: `${file} does not exist` })
			)
		}
		const url = yield* path
			.toFileUrl(file)
			.pipe(
				Effect.mapError((e) =>
					cliError(new ConfigUnloaded({ file: configFile, detail: e.message }))
				)
			)
		const namespace = yield* Effect.tryPromise({
			try: () => importConfig(url.href),
			catch: (cause) =>
				cliError(
					new ConfigUnloaded({
						file: configFile,
						detail: Error.isError(cause) ? cause.message : String(cause)
					})
				)
		})
		const read = readConfig(namespace)
		if (read.kind === "refused") {
			return yield* cliError(new ConfigMalformed({ file: configFile, fault: read.fault }))
		}
		return { root: path.dirname(file), configFile, config: read.config }
	})
