/**
 * A grizzle.config.ts over one relation, as README's "Migrations" writes one: its schema, a login whose workload reads
 * the relation, and where migrate connects, whose password function returns an Effect failing with CredentialRefused.
 */
import net from "node:net"
import * as g from "@bjornpagen/grizzle"
import { Config, Effect } from "effect"
import pgDriver from "pg"

const Slug = g.str.regex("^[a-z0-9-]{1,96}$")
const Note = g.relation("Note", { slug: Slug, title: g.str.regex("^.{1,200}$", "su") }, ["slug"])
const Notes = g.schema("Notes", [Note], [])
const reader = g.role(Notes, "reader", g.wholeEntriesOf(Notes), {
	writes: {},
	contexts: [],
	scope: {}
})
const Web = g.login(Notes, "web", [reader], {
	connections: 1000,
	sla: { millis: 600_000 },
	workload: []
})

export default g.defineConfig({
	installations: { t: () => Promise.resolve({ schema: Notes, logins: [Web] }) },
	migrations: "migrations",
	rolePrefixBytes: 0,
	planAdvice: "pinned",
	connection: Effect.succeed({
		driver: pgDriver,
		transport: {
			kind: "directTls",
			host: "db.internal",
			port: 5432,
			open: () => new net.Socket(),
			ca: "",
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
		signIn: () => Effect.succeed({ kind: "peer" })
	})
})
