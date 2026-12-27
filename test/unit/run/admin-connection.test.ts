/**
 * Hermetic isolation of `AdminConnection` (`packages/run/src/layers.ts`, `adminClientOf`):
 *
 * 1. `explicitAdminConnectionIgnoresEveryPgEnvironmentVariable`: under poisoned values for every `PG*` variable
 *    node-postgres reads (`PGHOST`, `PGPORT`, `PGUSER`, `PGDATABASE`, `PGPASSWORD`, `PGSSLMODE`, `PGSSLNEGOTIATION`,
 *    `PGAPPNAME`, `PGOPTIONS`, `PGBINARY`, `PGCLIENTENCODING`, `PGCLIENT_ENCODING`, `PGREPLICATION`,
 *    `PGCONNECT_TIMEOUT`) and a conflicting `AdminTlsConfig`, every `(AdminTransport, AdminTls, AdminCredential)`
 *    combination resolves strictly from its explicit members, sets an async password callback so neither `PGPASSWORD`
 *    nor `~/.pgpass` is ever consulted, forces `ssl: false` on Unix sockets and `Tcp`/`Default`, and strips all
 *    falsy-default environment fallbacks (`options`, `binary`, `replication`) before connecting.
 * 2. `explicitAdminConnectionValidatesMembersAndEnvKeepsTls`: empty or malformed explicit members fail closed with
 *    `Unavailable` before constructing a `pg.Client` (never falling back to `PGUSER`/`PGDATABASE`/`PGHOST`/`PGPORT`),
 *    while `{ tag: "Env" }` keeps node-postgres's environment resolution and `AdminTls` handling intact.
 *
 * Oracle: node-postgres's `ConnectionParameters` and `Client.getStartupConf` contract.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Predicate, Redacted, type Scope } from "effect"
import {
	adminClientOf,
	type AdminConnection,
	type AdminCredential,
	type AdminTls,
	type AdminTransport
} from "#run/layers.ts"
import { connectTimeoutMillis } from "#run/reach.ts"

const poisonedEnv: ReadonlyArray<readonly [string, string]> = [
	["PGHOST", "poisoned.invalid"],
	["PGPORT", "19999"],
	["PGUSER", "poisoned_user"],
	["PGDATABASE", "poisoned_db"],
	["PGPASSWORD", "poisoned_password"],
	["PGSSLMODE", "require"],
	["PGSSLNEGOTIATION", "direct"],
	["PGAPPNAME", "poisoned_app"],
	["PGOPTIONS", "-c search_path=poisoned"],
	["PGBINARY", "true"],
	["PGCLIENTENCODING", "LATIN1"],
	["PGCLIENT_ENCODING", "LATIN1"],
	["PGREPLICATION", "database"],
	["PGCONNECT_TIMEOUT", "999"]
]

const applyEnvEntries = (
	entries: ReadonlyArray<readonly [string, string]>
): ReadonlyArray<readonly [string, unknown]> => {
	const env: unknown = Reflect.get(process, "env")
	if (!Predicate.isObject(env)) {
		return []
	}
	const saved: Array<readonly [string, unknown]> = []
	for (const [key, value] of entries) {
		saved.push([key, Reflect.get(env, key)])
		Reflect.set(env, key, value)
	}
	return saved
}

const restoreEnvEntries = (saved: ReadonlyArray<readonly [string, unknown]>): void => {
	const env: unknown = Reflect.get(process, "env")
	if (!Predicate.isObject(env)) {
		return
	}
	for (const [key, prior] of saved) {
		if (prior === undefined) {
			Reflect.deleteProperty(env, key)
		} else {
			Reflect.set(env, key, prior)
		}
	}
}

const withEnv = (
	entries: ReadonlyArray<readonly [string, string]>
): Effect.Effect<void, never, Scope.Scope> =>
	Effect.acquireRelease(
		Effect.sync(() => applyEnvEntries(entries)),
		(saved) => Effect.sync(() => restoreEnvEntries(saved))
	).pipe(Effect.asVoid)

const transportKinds = ["Socket", "Tcp"] as const
type TransportKind = (typeof transportKinds)[number]

const tlsTags = ["Default", "VerifyFull", "VerifyCa"] as const
type TlsTag = (typeof tlsTags)[number]

const credentialKinds = ["Peer", "Password", "EmptyPassword"] as const
type CredentialKind = (typeof credentialKinds)[number]

interface ExplicitCase {
	readonly transportKind: TransportKind
	readonly tlsTag: TlsTag
	readonly credentialKind: CredentialKind
}

type ExplicitSituation =
	| "socket peer"
	| "socket password"
	| "tcp default tls"
	| "tcp verify-full"
	| "tcp verify-ca"
	| "empty password secret"

const tlsOf = (tag: TlsTag, ca: string): AdminTls => {
	switch (tag) {
		case "Default":
			return { tag: "Default" }
		case "VerifyFull":
			return { tag: "VerifyFull", ca }
		case "VerifyCa":
			return { tag: "VerifyCa", ca }
	}
}

const transportOf = (kind: TransportKind, tlsTag: TlsTag): AdminTransport =>
	kind === "Socket"
		? { tag: "Socket", directory: "/var/run/grizzle-explicit", port: 5439 }
		: { tag: "Tcp", host: "db.explicit.test", port: 5440, tls: tlsOf(tlsTag, "EXPLICIT-CA") }

const credentialOf = (kind: CredentialKind): AdminCredential => {
	switch (kind) {
		case "Peer":
			return { tag: "Peer" }
		case "Password":
			return { tag: "Password", secret: Redacted.make("explicit_secret") }
		case "EmptyPassword":
			return { tag: "Password", secret: Redacted.make("") }
	}
}

const propOf = (target: unknown, key: string): unknown =>
	Predicate.isObject(target) ? Reflect.get(target, key) : undefined

const startupConfOf = (client: object): unknown => {
	const fn: unknown = Reflect.get(client, "getStartupConf")
	return typeof fn === "function" ? Reflect.apply(fn, client, []) : undefined
}

export const explicitAdminConnectionIgnoresEveryPgEnvironmentVariable = property.exhaust(
	finite<ExplicitCase>((source) => ({
		transportKind: source.draw(element(transportKinds)),
		tlsTag: source.draw(element(tlsTags)),
		credentialKind: source.draw(element(credentialKinds))
	})),
	{
		needs: {},
		situations: [
			"socket peer",
			"socket password",
			"tcp default tls",
			"tcp verify-full",
			"tcp verify-ca",
			"empty password secret"
		] satisfies ReadonlyArray<Reached<ExplicitSituation>>,
		check:
			(_, c: Case<ExplicitSituation>) =>
			({ transportKind, tlsTag, credentialKind }) =>
				Effect.scoped(
					Effect.gen(function* () {
						yield* withEnv(poisonedEnv)
						const transport = transportOf(transportKind, tlsTag)
						const credential = credentialOf(credentialKind)
						const explicit: AdminConnection = {
							tag: "Explicit",
							transport,
							user: "explicit_admin",
							database: "explicit_db",
							credential
						}
						const poisonedEnvTls: AdminTls = { tag: "VerifyFull", ca: "POISONED-ENV-CA" }
						const client = yield* adminClientOf(explicit, poisonedEnvTls)
						const params = propOf(client, "connectionParameters")
						assert.ok(Predicate.isObject(params), "pg client exposes connectionParameters")

						if (transport.tag === "Socket") {
							c.note(credential.tag === "Peer" ? "socket peer" : "socket password")
							assert.equal(propOf(params, "host"), "/var/run/grizzle-explicit")
							assert.equal(propOf(params, "port"), 5439)
							assert.equal(propOf(params, "isDomainSocket"), true)
							assert.equal(propOf(params, "ssl"), false, "socket never enables TLS")
							assert.equal(propOf(client, "ssl"), false)
						} else {
							c.note(
								tlsTag === "Default"
									? "tcp default tls"
									: tlsTag === "VerifyFull"
										? "tcp verify-full"
										: "tcp verify-ca"
							)
							assert.equal(propOf(params, "host"), "db.explicit.test")
							assert.equal(propOf(params, "port"), 5440)
							assert.equal(propOf(params, "isDomainSocket"), false)
							const ssl = propOf(params, "ssl")
							if (tlsTag === "Default") {
								assert.equal(ssl, false, "Tcp Default forces ssl: false instead of PGSSLMODE")
								assert.equal(propOf(client, "ssl"), false)
							} else {
								assert.ok(
									Predicate.isObject(ssl),
									"Tcp VerifyFull/VerifyCa sets explicit TLS object"
								)
								assert.equal(
									propOf(ssl, "ca"),
									"EXPLICIT-CA",
									"uses transport CA, never AdminTlsConfig"
								)
								assert.equal(propOf(ssl, "rejectUnauthorized"), true)
								const checkId = propOf(ssl, "checkServerIdentity")
								assert.equal(
									typeof checkId,
									tlsTag === "VerifyCa" ? "function" : "undefined",
									"VerifyCa overrides server identity check; VerifyFull does not"
								)
							}
						}

						assert.equal(propOf(params, "user"), "explicit_admin")
						assert.equal(propOf(params, "database"), "explicit_db")
						assert.equal(propOf(params, "sslnegotiation"), "postgres")
						assert.equal(propOf(params, "application_name"), "grizzle")
						assert.equal(propOf(params, "client_encoding"), "UTF8")
						assert.equal(propOf(params, "connect_timeout"), Math.floor(connectTimeoutMillis / 1000))
						assert.equal(propOf(params, "options"), undefined, "PGOPTIONS never leaks")
						assert.equal(propOf(params, "binary"), false, "PGBINARY never leaks into params")
						assert.equal(propOf(client, "binary"), false, "PGBINARY never leaks into client")
						assert.equal(
							propOf(params, "replication"),
							undefined,
							"PGREPLICATION never leaks into params"
						)
						assert.equal(
							propOf(client, "replication"),
							undefined,
							"PGREPLICATION never leaks into client"
						)

						assert.deepEqual(
							startupConfOf(client),
							{
								user: "explicit_admin",
								database: "explicit_db",
								application_name: "grizzle"
							},
							"startup packet carries zero leaked PGOPTIONS or PGREPLICATION"
						)

						const passwordFn = propOf(client, "password")
						assert.equal(
							typeof passwordFn,
							"function",
							"password is always a function so pg never reads PGPASSWORD or ~/.pgpass"
						)
						if (typeof passwordFn === "function") {
							const outcome = yield* Effect.tryPromise({
								try: () => Promise.resolve(Reflect.apply(passwordFn, client, [])),
								catch: (cause) => (Error.isError(cause) ? cause.message : String(cause))
							}).pipe(Effect.result)
							if (credentialKind === "Peer") {
								assert.equal(
									outcome._tag,
									"Failure",
									"Peer password callback rejects instead of falling back"
								)
							} else if (credentialKind === "Password") {
								assert.equal(outcome._tag, "Success")
								if (outcome._tag === "Success") {
									assert.equal(outcome.success, "explicit_secret")
								}
							} else {
								c.note("empty password secret")
								assert.equal(outcome._tag, "Success")
								if (outcome._tag === "Success") {
									assert.equal(
										outcome.success,
										"",
										"empty secret stays empty instead of reading PGPASSWORD"
									)
								}
							}
						}
					})
				),
		oracle: {
			kind: "specification",
			name: "packages/run/src/layers.ts adminClientOf: Explicit isolates every node-postgres PG* env fallback and ~/.pgpass"
		},
		box: "(Socket | Tcp) x (Default | VerifyFull | VerifyCa) x (Peer | Password | EmptyPassword) under all 14 poisoned PG* variables",
		kept: [],
		kills: [
			{
				file: "packages/run/src/layers.ts",
				original: '\t\tReflect.set(params, "options", undefined)',
				replacement: "",
				why: "Leaving connectionParameters.options set lets PGOPTIONS leak into Explicit admin connections."
			},
			{
				file: "packages/run/src/layers.ts",
				original: '\t\tReflect.set(params, "binary", false)',
				replacement: "",
				why: "Leaving connectionParameters.binary set lets PGBINARY leak into Explicit admin connections."
			},
			{
				file: "packages/run/src/layers.ts",
				original: '\t\tReflect.set(params, "replication", undefined)',
				replacement: "",
				why: "Leaving connectionParameters.replication set lets PGREPLICATION leak into Explicit admin connections."
			},
			{
				file: "packages/run/src/layers.ts",
				original: '\t\tcase "Default":\n\t\t\treturn false',
				replacement: '\t\tcase "Default":\n\t\t\treturn undefined',
				why: "Leaving ssl undefined on Tcp Default lets PGSSLMODE override explicit TLS settings."
			}
		]
	}
)

const validationCases = [
	"empty user",
	"empty database",
	"zero port",
	"port above 65535",
	"empty socket directory",
	"relative socket directory",
	"empty tcp host",
	"socket path as tcp host",
	"env default",
	"env verify-full",
	"env verify-ca"
] as const
type ValidationCase = (typeof validationCases)[number]

export const explicitAdminConnectionValidatesMembersAndEnvKeepsTls = property.exhaust(
	finite((source) => source.draw(element(validationCases))),
	{
		needs: {},
		situations: [...validationCases] satisfies ReadonlyArray<Reached<ValidationCase>>,
		check: (_, c: Case<ValidationCase>) => (which) =>
			Effect.scoped(
				Effect.gen(function* () {
					c.note(which)
					if (which === "env default" || which === "env verify-full" || which === "env verify-ca") {
						yield* withEnv([
							["PGHOST", "env.example.test"],
							["PGPORT", "5432"],
							["PGUSER", "env_user"],
							["PGDATABASE", "env_db"],
							["PGSSLMODE", "disable"],
							["PGSSLNEGOTIATION", "postgres"]
						])
						const tls: AdminTls =
							which === "env default"
								? { tag: "Default" }
								: which === "env verify-full"
									? { tag: "VerifyFull", ca: "ENV-CA" }
									: { tag: "VerifyCa", ca: "ENV-CA" }
						const client = yield* adminClientOf({ tag: "Env" }, tls)
						const params = propOf(client, "connectionParameters")
						assert.equal(propOf(params, "host"), "env.example.test")
						assert.equal(propOf(params, "port"), 5432)
						assert.equal(propOf(params, "user"), "env_user")
						assert.equal(propOf(params, "database"), "env_db")
						const ssl = propOf(params, "ssl")
						if (which === "env default") {
							assert.equal(ssl, false, "Env Default delegates SSL mode to PGSSLMODE")
						} else {
							assert.ok(Predicate.isObject(ssl), "Env VerifyFull/VerifyCa supplies TLS object")
							assert.equal(propOf(ssl, "ca"), "ENV-CA")
							assert.equal(propOf(ssl, "rejectUnauthorized"), true)
							assert.equal(
								typeof propOf(ssl, "checkServerIdentity"),
								which === "env verify-ca" ? "function" : "undefined"
							)
						}
						return
					}

					yield* withEnv(poisonedEnv)
					const invalid: AdminConnection = (() => {
						const validSocket: AdminTransport = {
							tag: "Socket",
							directory: "/var/run/pg",
							port: 5432
						}
						switch (which) {
							case "empty user":
								return {
									tag: "Explicit",
									transport: validSocket,
									user: "",
									database: "app",
									credential: { tag: "Peer" }
								}
							case "empty database":
								return {
									tag: "Explicit",
									transport: validSocket,
									user: "admin",
									database: "",
									credential: { tag: "Peer" }
								}
							case "zero port":
								return {
									tag: "Explicit",
									transport: { tag: "Socket", directory: "/var/run/pg", port: 0 },
									user: "admin",
									database: "app",
									credential: { tag: "Peer" }
								}
							case "port above 65535":
								return {
									tag: "Explicit",
									transport: { tag: "Tcp", host: "db.test", port: 70_000, tls: { tag: "Default" } },
									user: "admin",
									database: "app",
									credential: { tag: "Peer" }
								}
							case "empty socket directory":
								return {
									tag: "Explicit",
									transport: { tag: "Socket", directory: "", port: 5432 },
									user: "admin",
									database: "app",
									credential: { tag: "Peer" }
								}
							case "relative socket directory":
								return {
									tag: "Explicit",
									transport: { tag: "Socket", directory: "var/run/pg", port: 5432 },
									user: "admin",
									database: "app",
									credential: { tag: "Peer" }
								}
							case "empty tcp host":
								return {
									tag: "Explicit",
									transport: { tag: "Tcp", host: "", port: 5432, tls: { tag: "Default" } },
									user: "admin",
									database: "app",
									credential: { tag: "Peer" }
								}
							case "socket path as tcp host":
								return {
									tag: "Explicit",
									transport: {
										tag: "Tcp",
										host: "/var/run/pg",
										port: 5432,
										tls: { tag: "Default" }
									},
									user: "admin",
									database: "app",
									credential: { tag: "Peer" }
								}
						}
					})()
					const failed = yield* Effect.flip(adminClientOf(invalid, { tag: "Default" }))
					assert.equal(failed._tag, "Unavailable")
					assert.equal(failed.phase, "connect")
					assert.equal(failed.retry, "safe")
				})
			),
		oracle: {
			kind: "specification",
			name: "packages/run/src/layers.ts adminClientOf: empty/malformed Explicit fields fail closed as Unavailable and Env preserves PG* + AdminTls"
		},
		box: "all invalid Explicit member combinations plus all three Env AdminTls arms",
		kept: [],
		kills: [
			{
				file: "packages/run/src/layers.ts",
				original: '\tif (conn.user === "") {',
				replacement: "\tif (false) {",
				why: "Skipping the empty-user check lets pg fall back to PGUSER on Explicit connections."
			},
			{
				file: "packages/run/src/layers.ts",
				original: '\tif (conn.database === "") {',
				replacement: "\tif (false) {",
				why: "Skipping the empty-database check lets pg fall back to PGDATABASE on Explicit connections."
			}
		]
	}
)
