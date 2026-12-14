import type { Effect, FileSystem, Path, Redacted } from "effect"
import type { CredentialFailure } from "#adapter/errors/credential.ts"
import type { DbConnection } from "#adapter/types/layer.ts"
import type { AnyLogin, AnyMcpLogin, AnySchema, PlanAdvice } from "#compiler/plan/common.ts"

/**
 * How one login of an installation signs in to its cluster, which `grizzle migrate` sets on the login's role after every
 * apply, so the cluster holds exactly the sign-in its configuration states:
 *
 * - `password`: by SCRAM-SHA-256 with `password`, printable ASCII (U+0020 to U+007E), the one alphabet over which
 *   PostgreSQL's, libpq's and node-postgres's SASLprep agree, so every client that signs in with it computes the same
 *   proof. migrate never sends it: it sends the SCRAM verifier it computes from it (adapter/migrate/sign-in.ts), and only
 *   as COPY data, which no server log, statement statistic or plan log records;
 * - `iam`: by Amazon RDS's IAM authentication: no password, and a membership in `rds_iam` (WITH INHERIT TRUE, SET FALSE),
 *   refused on a cluster that has no such role;
 * - `peer`: by the operating-system account the kernel names, over the server's Unix socket or a WebSocket's far end
 *   (pg_hba.conf's `peer`): no password, and no membership in `rds_iam`.
 */
export type SignIn =
	| { readonly kind: "password"; readonly password: Redacted.Redacted }
	| { readonly kind: "iam" }
	| { readonly kind: "peer" }

/**
 * Every login's sign-in, a function of the login's PostgreSQL role as its installation names it (roleNameOf under the
 * connection's role space, the installation's decoder login's among them), as a connection's secret is a function of
 * the role it signs in as (RoleSecret): migrate calls it once for each login of the snapshot it applies, before
 * any file runs, so a secret it cannot read refuses the apply with nothing run.
 */
export type LoginSignIn = (role: string) => Effect.Effect<SignIn, CredentialFailure>

/**
 * Where the migration identity connects: exactly a DbLayer's connection (its driver, its transport and credential, its
 * database and role space;
 * no login, verify or pool: migrate opens its own sessions), with the migration identity's login role, which owns every
 * declared schema, and how each login of the installation signs in (`signIn`), which migrate sets.
 */
export type MigrationConnectionConfig = DbConnection & {
	readonly role: string
	readonly signIn: LoginSignIn
}

/**
 * The module an installation's entry in a configuration's `installations` imports: its schema and its logins, two named
 * exports, so the module that composes an application's schema is loaded only by the commands that compile it (`grizzle
 * generate`, `grizzle check` and `grizzle draft-key`), never by the ones that apply what generate committed:
 *
 *     export const schema = Blog
 *     export const logins = [Web, EtlJob] as const
 */
export interface InstallationModule {
	/**
	 * The declared schema value to migrate, the installation's top level, a schema(...) or schema.extend(...) value:
	 * the installation is every level of it, each in its own PostgreSQL schema, `<key>_<level>`.
	 */
	readonly schema: AnySchema
	/**
	 * The logins installed with it, each over a level of the schema; every role a Db opens is in exactly one of them,
	 * and their workloads plan the schema's access paths. A login served through an MCP door stands here as its door
	 * (mcp(login, declaration)), in place of the login.
	 */
	readonly logins: ReadonlyArray<AnyLogin | AnyMcpLogin>
}

/**
 * A configuration's installations `I` as defineConfig takes them: a record of at least one key, so a configuration of
 * no installation, `installations: {}`, is a type error at its setting, as the command line's loader refuses it
 * (cli/errors.ts SettingRefused `keyless`). A record whose keys its type does not list (Record<string, ...>) is
 * admitted, its keys read by the loader.
 */
export type NonEmptyInstallations<I> = [keyof I] extends [never]
	? { readonly "declare at least one installation under its key": never }
	: I

/**
 * The shape of a configuration file, grizzle.config.ts by convention, which every command names as its argument. Types
 * only: packages/grizzle/src/adapter/config/define.ts implements defineConfig, and the command line
 * (packages/grizzle/src/cli/config.ts, packages/grizzle/src/cli/connection.ts) parses a configuration once into its
 * required form.
 *
 * Every setting is required, and nothing else is configurable: grizzle chooses no directory and takes no setting from
 * the environment. A configuration names its installations, each by its key with the module of its schema and its logins (and through them
 * every role and workload), the migrations directory, the longest role prefix an installation is under, whether its
 * database has pg_plan_advice, and where migrate, drift, roles and uninstall connect:
 *
 *     import * as g from "@bjornpagen/grizzle"
 *     import { connection } from "./src/connection.ts"
 *
 *     export default g.defineConfig({
 *         installations: { blog: () => import("./src/installations.ts") },
 *         migrations: "migrations", rolePrefixBytes: 0, planAdvice: "pinned", connection
 *     })
 *
 * The configuration module imports no schema: `grizzle migrate`, `grizzle drift`, `grizzle roles`, `grizzle uninstall`
 * and `grizzle names` read the installations the migrations directory commits, one directory each, and never call
 * `installations`, so they load nothing of the application's schemas. `grizzle check` holds the directory to the
 * configuration: it holds exactly the configured installations, so removing one is deleting its directory (and
 * uninstalling it), not editing the configuration alone.
 *
 * The connection is the application's to build, an Effect a command that connects runs, under the command line's
 * FileSystem and Path, so it reads a CA file or a secret as any Effect does; its transport's secret is a function of the role
 * signed in as, called for each connection attempt (an RDS IAM token, a secret manager's lookup).
 *
 * The default export of a configuration file.
 */
export interface GrizzleConfig {
	/**
	 * The configuration's installations, at least one, each under its installation key (InstallationKey's rule,
	 * `[a-z][a-z0-9]*`, not `pg` or `grizzle`): the one identity of its migration history, declared here once and never
	 * derived from a level. Its migrations directory is `<migrations>/<key>/`, its internals schema `__grizzle_<key>`,
	 * its apply lock is its key's, and every level installs as `<key>_<level>`, its logins' and roles' roles under it.
	 * Each is the import of its module (InstallationModule), called only by a command that compiles it.
	 */
	readonly installations: Readonly<Record<string, () => Promise<InstallationModule>>>
	/** The migrations directory: absolute, or relative to the configuration file's directory. */
	readonly migrations: string
	/**
	 * The bytes of the longest role prefix (DbConnection.roleSpace) any installation of this configuration is under, a
	 * fact of its deployment: 0 where every installation's roles are at their stems, as a production database's alone
	 * on its cluster, or the length of the longest prefix one is under, as a test harness's that installs each case under
	 * a prefix of its own. An integer from 0 to maxRolePrefixBytes (core/identity.ts RolePrefixBound). Every command
	 * refuses a login or role whose PostgreSQL role would pass PostgreSQL's 63 bytes under a prefix of this length,
	 * before anything is written, and every command that calls `connection` refuses one whose role space's prefix is longer.
	 */
	readonly rolePrefixBytes: number
	/**
	 * Whether the database every installation of this configuration is deployed to has pg_plan_advice, a fact of its
	 * deployment (engine core/advice.ts PlanAdvice), stated, never defaulted:
	 *
	 * - `"pinned"`: it loads pg_plan_advice, by shared_preload_libraries or the database's session_preload_libraries,
	 *   and every statement grizzle sends is planned under the advice its compiler proved: every routine `grizzle
	 *   generate` drafts sets its own, every Db transaction and migration file its own, and `grizzle migrate` refuses a
	 *   session or database that does not load it;
	 * - `"absent"`: it has no pg_plan_advice (a host that offers no such library), so generate drafts no routine's SET
	 *   clause of it and a snapshot guard that reads no loaded module, no transaction sets advice, migrate does not
	 *   require it, ensureDatabase and copyDatabase do not preload it, and PostgreSQL plans every statement by its own
	 *   costs. Advice is speed, never correctness: every check, law and refusal stands alike.
	 *
	 * generate records it in the committed snapshot, which migrate, drift and every Db act by; ensureDatabase and
	 * copyDatabase, which read no snapshot, act by this setting.
	 *
	 * grizzle assumes pg_plan_advice; `"absent"` serves a host that lacks it until it offers it. Turning it back to
	 * `"pinned"` is a change `grizzle generate` drafts as the migration that sets every routine's advice again.
	 */
	readonly planAdvice: PlanAdvice
	/**
	 * Where `grizzle migrate`, `grizzle drift`, `grizzle roles` and `grizzle uninstall` connect, and under which role
	 * space (its `roleSpace`): an Effect each of them runs once, under the command line's FileSystem, Path and
	 * ConfigProvider, failing as they fail, with any Error (a CA file not read, a setting not set, an application's own
	 * tagged error): its failure or defect is refused as ConnectionFailed, which reads nothing of its type. generate, check and names never run it, so they read no cluster setting and no CA file, and run
	 * where no cluster is reachable.
	 */
	readonly connection: Effect.Effect<
		MigrationConnectionConfig,
		Error,
		FileSystem.FileSystem | Path.Path
	>
}
