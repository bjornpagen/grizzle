import net from "node:net"
import * as g from "@bjornpagen/grizzle"
import { Config, Effect } from "effect"
import pgDriver from "pg"
/** The CA bundle the block's "./src/certs.ts" exports. */
declare const caPem: string

/**
 * packages/grizzle/skills/grizzle/SKILL.md's grizzle.config.ts example, checked: test/types/examples/blocks.test.ts holds each line of
 * the block here, in order. Its "./src/installations.ts" is the README's (fixtures/src/installations.ts), with the CA
 * declared above. Typechecked, never executed.
 */
export default g.defineConfig({
	/** Required: each installation under its key, the module of its schema and logins, imported only by generate, check and draft-key. */
	installations: { blog: () => import("#test/types/examples/fixtures/src/installations.ts") },
	/** Required: the migrations directory, relative to this file. */
	migrations: "migrations",
	/** Required: the bytes of the longest role prefix an installation is under, 0 where none is (a test harness states its own). */
	rolePrefixBytes: 0,
	planAdvice: "pinned",
	/** Required: where grizzle migrate and grizzle drift connect, as the role that owns the schemas, built only when they run. */
	connection: Effect.sync(() => ({
		driver: pgDriver,
		transport: {
			kind: "directTls",
			host: "db.internal",
			port: 5432,
			open: () => new net.Socket(),
			ca: caPem,
			servername: "db.internal",
			routing: { kind: "direct" },
			credential: {
				kind: "password",
				password: () =>
					Config.Redacted("MIGRATION_PASSWORD").pipe(
						Effect.mapError((cause) => new g.CredentialRefused({ cause }))
					)
			}
		},
		database: "app",
		roleSpace: { kind: "stems" },
		role: "app_owner",
		/** How each login signs in, which `grizzle migrate` sets: here, by a password of its own. */
		signIn: (role) =>
			Config.Redacted(`PASSWORD_${role}`).pipe(
				Effect.mapBoth({
					onSuccess: (password): g.SignIn => ({ kind: "password", password }),
					onFailure: (cause) => new g.CredentialRefused({ cause })
				})
			)
	}))
})
