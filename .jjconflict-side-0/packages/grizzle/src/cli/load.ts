/**
 * A load as a deploying program opens it (@bjornpagen/grizzle/deploy openLoad): the installation owner's load session
 * (adapter/load/run.ts LoadSession) over its deployment's migration connection, the one identity a load runs as, read
 * as `grizzle migrate` reads it (connection.ts migrationConnection), closed with the scope.
 */
import { Effect, type FileSystem, type Path, type Scope } from "effect"
import {
	type LoadDefect,
	type LoadFailed,
	type LoadLost,
	type LoadStale,
	type LoadSession,
	openLoad as openLoadOn
} from "#adapter/load/run.ts"
import type { ConnectRefused, MigrateError } from "#adapter/migrate/errors.ts"
import type { GrizzleConfig } from "#adapter/types/config.ts"
import { migrationConnection } from "#cli/connection.ts"
import { loadMachine } from "#cli/machine.ts"
import type { CliError } from "#cli/errors.ts"

/** The installation owner's load session over `deployment`'s connection, for the scope. */
export const openLoad = (
	deployment: Pick<GrizzleConfig, "connection" | "rolePrefixBytes">
): Effect.Effect<
	LoadSession,
	CliError | MigrateError<ConnectRefused> | LoadFailed | LoadStale | LoadLost | LoadDefect,
	FileSystem.FileSystem | Path.Path | Scope.Scope
> =>
	Effect.gen(function* () {
		const connection = yield* migrationConnection(deployment)
		const machine = yield* loadMachine
		return yield* openLoadOn(connection, machine)
	})
