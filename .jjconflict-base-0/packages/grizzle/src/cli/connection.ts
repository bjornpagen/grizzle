import { Cause, Effect, Option, Result } from "effect"
import type { FileSystem, Path } from "effect"
import { parseMigrationConnection } from "#adapter/connection/config.ts"
import { startupVariableSet } from "#adapter/connection/environment.ts"
import { ConnectionEnvironmentRefused } from "#adapter/errors/failures.ts"
import type { MigrationConnection } from "#adapter/migrate/session.ts"
import type { GrizzleConfig, MigrationConnectionConfig } from "#adapter/types/config.ts"
import { malformedSetting } from "#cli/config.ts"
import {
	type CliError,
	ConnectionFailed,
	ConnectionRefused,
	cliError,
	thrownOf
} from "#cli/errors.ts"
import type { RolePrefixBound } from "#compiler/plan/common.ts"
import { parseRolePrefixBound, prefixPastBound } from "#compiler/plan/migrate.ts"

/**
 * Where `grizzle migrate`, `grizzle drift`, `grizzle roles` and `grizzle uninstall` connect: the configuration's
 * connection, and nothing else. The command
 * line reads no environment for it, no URL, no password variable and no CA file; the only variable it reads is the one
 * of the process environment pg would send at an owner's session's startup by itself, whatever grizzle configures,
 * PGREPLICATION (ownerEnvironment).
 *
 * The configuration's typed connection, parsed with its role and its logins' sign-in: defineConfig typed it, and a
 * configuration written in JavaScript is checked here all the same (connection/config.ts parseMigrationConnection). No
 * refusal quotes a password.
 */
export const resolveConnection = (
	typed: MigrationConnectionConfig
): Result.Result<MigrationConnection, CliError> =>
	Result.mapError(parseMigrationConnection(typed, ["connection"]), (fault) =>
		cliError(new ConnectionRefused(fault))
	)

/**
 * The process environment the migration identity's sessions would start in, read where pg reads it, never through the
 * ConfigProvider: refused when it sets a startup variable that reaches an owner's session (connection/environment.ts),
 * PGREPLICATION, which pg would send at the startup of each; PGOPTIONS reaches none, since an owner's session sets its
 * own options, generic plans among them (physical/ddl/startup.ts ownerStartupOptions).
 */
export const ownerEnvironment: Effect.Effect<void, CliError> = Effect.flatMap(
	Effect.sync(() => startupVariableSet()),
	Option.match({
		onNone: () => Effect.void,
		onSome: (startupVariable) =>
			new ConnectionEnvironmentRefused({ variable: startupVariable }).pipe(cliError, Effect.fail)
	})
)

/**
 * The connection the configuration's `connection` Effect yields, run once under the command line's FileSystem and
 * Path, then parsed (resolveConnection): an Effect that fails or dies is refused as ConnectionFailed, which holds its
 * failure or its defect, its cause Redacted, and states its name and message (errors.ts Thrown), so an application's
 * own refusal reaches the person running the command. An interruption stays one, so SIGINT ends the command.
 */
export const runConnection = (
	connect: GrizzleConfig["connection"]
): Effect.Effect<MigrationConnection, CliError, FileSystem.FileSystem | Path.Path> =>
	connect.pipe(
		Effect.catchCause((cause) =>
			Cause.hasInterruptsOnly(cause)
				? Effect.interrupt
				: new ConnectionFailed({ thrown: cause.pipe(Cause.squash, thrownOf) }).pipe(
						cliError,
						Effect.fail
					)
		),
		Effect.flatMap((typed) => Effect.fromResult(resolveConnection(typed)))
	)

/**
 * The migration connection `connection`, refused where its role prefix is longer than `bound`, the configuration's
 * rolePrefixBytes (core/identity.ts prefixPastBound): its logins' and roles' PostgreSQL roles were held to PostgreSQL's
 * 63 bytes under a prefix of that length alone (config.ts), so under a longer one a migration could name a role
 * PostgreSQL cuts short.
 */
const withinBound = (
	connection: MigrationConnection,
	bound: RolePrefixBound
): Result.Result<MigrationConnection, CliError> => {
	const bytes = prefixPastBound(connection.roles, bound)
	return bytes === undefined
		? Result.succeed(connection)
		: new ConnectionRefused({
				setting: ["connection", "roleSpace", "prefix"],
				rule: { kind: "declaredPrefix", bytes, bound }
			}).pipe(cliError, Result.fail)
}

/**
 * Where a deployment's commands connect (migrate.ts Deployment): its connection, run once here, the one place a command
 * runs it, in a process environment that sends no startup variable (ownerEnvironment), under a role prefix within its
 * rolePrefixBytes (withinBound), which is refused (SettingRefused) where it is no integer from 0 to maxRolePrefixBytes.
 */
export const migrationConnection = (deployment: {
	readonly rolePrefixBytes: number
	readonly connection: GrizzleConfig["connection"]
}): Effect.Effect<MigrationConnection, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		yield* ownerEnvironment
		const bound = parseRolePrefixBound(deployment.rolePrefixBytes)
		if (bound === undefined) {
			return yield* Effect.fromResult(malformedSetting("rolePrefixBytes"))
		}
		const connection = yield* runConnection(deployment.connection)
		return yield* Effect.fromResult(withinBound(connection, bound))
	})
