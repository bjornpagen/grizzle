/**
 * gDeploy.openExplain: an explaining Db (types/db.ts ExplainDbOf) over a deployment's migration identity, the
 * installation's owner, where its connection connects (connection.ts migrationConnection): what explains a write's
 * statements as its flight function runs them, as the installation's writer, which no login can (docs/access.md).
 */
import { Effect, type FileSystem, type Path, type Scope } from "effect"
import { openExplain as openExplainOver } from "#adapter/db/served.ts"
import type { OpenError } from "#adapter/errors/execution.ts"
import { loginConnection } from "#adapter/pool/served.ts"
import type { ExplainDbOf, OpenOptions } from "#adapter/types/db.ts"
import type { DbLayerService, ServedRole } from "#adapter/types/layer.ts"
import { migrationConnection } from "#cli/connection.ts"
import type { CliError } from "#cli/errors.ts"
import type { Deployment } from "#cli/migrate.ts"
import type { AnyRole } from "#compiler/plan/common.ts"

/**
 * An explaining Db of `role` opened with `options` as Db.open opens one, its sessions the migration identity's at
 * `deployment`'s connection, scoped: the connection read as every deployment command reads it, then the Db opened over
 * it (db/served.ts openExplain).
 */
export const openExplain = <R extends AnyRole, P>(
	deployment: Pick<Deployment, "rolePrefixBytes" | "connection">,
	role: ServedRole<R, P, "transaction">,
	options: OpenOptions<R>
): Effect.Effect<
	ExplainDbOf<R, P>,
	CliError | OpenError,
	DbLayerService<R, "transaction"> | Scope.Scope | FileSystem.FileSystem | Path.Path
> =>
	Effect.flatMap(migrationConnection(deployment), (connection) =>
		openExplainOver(role, options, loginConnection(connection, connection.role))
	)
