/**
 * The grizzle tier's configuration (twins.ts): the login of world.ts, drafted by `grizzle generate` into the migrations
 * directory EOCG_GRIZZLE_MIGRATIONS names (a twin's scratch directory), and installed by `grizzle migrate` into the
 * database EOCG_GRIZZLE_DATABASE names under the role prefix EOCG_GRIZZLE_ROLE_PREFIX, as the cluster's owner,
 * EOCG_GRIZZLE_ROLE, reached on EOCG_GRIZZLE_PORT with the CA EOCG_GRIZZLE_CA and the password EOCG_GRIZZLE_PASSWORD,
 * each login signed in by the password the owner's derives (connection.ts loginPasswordOf).
 * `grizzle generate` never runs the connection, so it reads none of the connection's variables, and `grizzle migrate`
 * and `grizzle uninstall` never import the installations (installations.ts).
 */
import net from "node:net"
import * as g from "@bjornpagen/grizzle"
import * as gRuntime from "@bjornpagen/grizzle/runtime"
import { Config, Data, Effect } from "effect"
import pg from "pg"
import { loginPasswordOf, serverName } from "#test/grizzle/connection.ts"

/** The clone's role prefix, which the rule refuses (rolePrefixOf): the configuration's connection fails with it. */
class PrefixRefused extends Data.TaggedError("PrefixRefused")<{
	readonly fault: gRuntime.RolePrefixFault
}> {}

export default g.defineConfig({
	/** The one installation, under its key `items`: its history in `<migrations>/items/`. */
	installations: { items: () => import("#test/grizzle/installations.ts") },
	migrations: Effect.runSync(Config.String("EOCG_GRIZZLE_MIGRATIONS")),
	/**
	 * Each twin installs under its clone's database name as its role prefix (twins.ts twinOf): the repository's prefix,
	 * `c_`, its owner's 16 hex digits, `_` and the owner's serial for it (vendor/toolchain names.ts cloneName), a serial
	 * being a safe integer of at most 16 digits.
	 *
	 * @formatConstant `gz_` (3, test/support/runner.ts) + `c_` (2) + 16 + `_` (1) + 16 = 38 bytes
	 */
	rolePrefixBytes: 38,
	planAdvice: "pinned",
	connection: Effect.gen(function* () {
		const port = yield* Config.Port("EOCG_GRIZZLE_PORT")
		const ca = yield* Config.String("EOCG_GRIZZLE_CA")
		const database = yield* Config.String("EOCG_GRIZZLE_DATABASE")
		const role = yield* Config.String("EOCG_GRIZZLE_ROLE")
		const prefix = yield* Config.String("EOCG_GRIZZLE_ROLE_PREFIX").pipe(
			Effect.flatMap((text) =>
				Effect.fromResult(gRuntime.rolePrefixOf(text)).pipe(
					Effect.mapError((fault) => new PrefixRefused({ fault }))
				)
			)
		)
		return {
			driver: pg,
			transport: {
				kind: "directTls",
				host: serverName,
				port,
				open: () => new net.Socket(),
				ca,
				servername: serverName,
				routing: { kind: "direct" },
				credential: {
					kind: "password",
					password: () =>
						Config.Redacted("EOCG_GRIZZLE_PASSWORD").pipe(
							Effect.mapError((cause) => new g.CredentialRefused({ cause }))
						)
				}
			},
			database,
			roleSpace: { kind: "prefixed", prefix },
			role,
			signIn: (role: string) =>
				Config.Redacted("EOCG_GRIZZLE_PASSWORD").pipe(
					Effect.mapBoth({
						onSuccess: (owner): g.SignIn => ({
							kind: "password",
							password: loginPasswordOf(owner, role)
						}),
						onFailure: (cause) => new g.CredentialRefused({ cause })
					})
				)
		} as const
	})
})
