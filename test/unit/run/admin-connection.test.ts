/**
 * Hermetic isolation, pipeline mode, and non-retryable static-error classification of `AdminConnection`
 * (`packages/run/src/layers.ts`, `adminClientOf`, `adminConnection`, `stripExplicitEnvDefaults`, and
 * `packages/run/src/reach.ts`, `clientConfigOf`):
 *
 * 1. `explicitAdminConnectionIgnoresEveryPgEnvironmentVariable`: under poisoned values for all 13 `PG*` variables
 *    node-postgres reads (`PGHOST`, `PGPORT`, `PGUSER`, `PGDATABASE`, `PGPASSWORD`, `PGSSLMODE`, `PGSSLNEGOTIATION`,
 *    `PGAPPNAME`, `PGOPTIONS`, `PGBINARY`, `PGCLIENT_ENCODING`, `PGREPLICATION`, `PGCONNECT_TIMEOUT`; `PGBINARY` is
 *    inert on pg 8.23.1) and every conflicting `AdminTlsConfig` arm, every `SocketReach` + `Credential`
 *    (`Peer | Password | EmptyPassword`) combination preserves `pipeline: true`, isolates the admin client from every
 *    `PG*` fallback and `~/.pgpass`, rejects `Peer` password challenges with `AdminConfigError` (`retry: "never"`),
 *    forces `ssl: false` on Unix sockets, clears startup-packet `options` and `replication`, and leaves `reach.ts`'s
 *    `clientConfigOf` unchanged for runtime socket pools.
 * 2. `explicitAdminConnectionValidatesMembersAndEnvKeepsTls`: empty or malformed explicit members, missing
 *    `connectionParameters` properties, invalid `PGSSLNEGOTIATION` on `Env`, and a `Peer` credential challenged for a
 *    password by a server all fail closed in the typed error channel with `AdminConfigError` (`retry: "never"`,
 *    `phase: "connect"`), never as a defect or retry-safe `Unavailable`, while `{ tag: "Env" }` keeps `pipeline: true`,
 *    node-postgres's environment resolution, and all three `AdminTls` arms intact.
 *
 * Oracle: node-postgres's `ConnectionParameters`, `Client.pipeline`, and `Client.getStartupConf` contract.
 */

import * as net from "node:net"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Exit, FileSystem, Predicate, Redacted, type Scope } from "effect"
import {
	adminClientOf,
	AdminConfigError,
	type AdminConnection,
	AdminConnectionConfig,
	adminConnection,
	type AdminTls,
	AdminTlsConfig,
	stripExplicitEnvDefaults
} from "#run/layers.ts"
import {
	clientConfigOf,
	connectTimeoutMillis,
	type Credential,
	type SocketReach
} from "#run/reach.ts"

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

const tlsTags = ["Default", "VerifyFull", "VerifyCa"] as const
type TlsTag = (typeof tlsTags)[number]

const credentialKinds = ["Peer", "Password", "EmptyPassword"] as const
type CredentialKind = (typeof credentialKinds)[number]

interface ExplicitCase {
	readonly tlsTag: TlsTag
	readonly credentialKind: CredentialKind
}

type ExplicitSituation =
	| "socket peer"
	| "socket password"
	| "empty password secret"
	| "conflicting env verify-full"
	| "conflicting env verify-ca"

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

const credentialOf = (kind: CredentialKind): Credential => {
	switch (kind) {
		case "Peer":
			return { tag: "Peer" }
		case "Password":
			return { tag: "Password", secret: () => Effect.succeed(Redacted.make("explicit_secret")) }
		case "EmptyPassword":
			return { tag: "Password", secret: () => Effect.succeed(Redacted.make("")) }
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
		tlsTag: source.draw(element(tlsTags)),
		credentialKind: source.draw(element(credentialKinds))
	})),
	{
		needs: {},
		situations: [
			"socket peer",
			"socket password",
			"empty password secret",
			"conflicting env verify-full",
			"conflicting env verify-ca"
		] satisfies ReadonlyArray<Reached<ExplicitSituation>>,
		check:
			(_, c: Case<ExplicitSituation>) =>
			({ tlsTag, credentialKind }) =>
				Effect.scoped(
					Effect.gen(function* () {
						yield* withEnv(poisonedEnv)
						const reach: SocketReach = {
							tag: "Socket",
							directory: "/var/run/grizzle-explicit",
							port: 5439,
							database: "explicit_db"
						}
						const credential = credentialOf(credentialKind)
						const explicit: AdminConnection = {
							tag: "Explicit",
							reach,
							role: "explicit_admin",
							credential
						}
						const conflictingEnvTls = tlsOf(tlsTag, "POISONED-ENV-CA")
						if (tlsTag === "VerifyFull") {
							c.note("conflicting env verify-full")
						} else if (tlsTag === "VerifyCa") {
							c.note("conflicting env verify-ca")
						}
						c.note(credential.tag === "Peer" ? "socket peer" : "socket password")
						const client = yield* adminClientOf(explicit, conflictingEnvTls)
						const params = propOf(client, "connectionParameters")
						assert.ok(Predicate.isObject(params), "pg client exposes connectionParameters")

						assert.equal(
							propOf(client, "pipeline"),
							true,
							"Explicit admin client keeps pipeline mode"
						)
						assert.equal(propOf(params, "host"), "/var/run/grizzle-explicit")
						assert.equal(propOf(params, "port"), 5439)
						assert.equal(propOf(params, "isDomainSocket"), true)
						assert.equal(propOf(params, "ssl"), false, "socket never enables TLS")
						assert.equal(propOf(client, "ssl"), false)
						assert.equal(propOf(params, "user"), "explicit_admin")
						assert.equal(propOf(params, "database"), "explicit_db")
						assert.equal(propOf(params, "sslnegotiation"), "postgres")
						assert.equal(propOf(params, "application_name"), "grizzle")
						assert.equal(propOf(params, "client_encoding"), "UTF8")
						assert.equal(propOf(params, "connect_timeout"), Math.floor(connectTimeoutMillis / 1000))
						assert.equal(propOf(params, "options"), undefined, "PGOPTIONS never leaks")
						assert.equal(
							propOf(params, "replication"),
							undefined,
							"PGREPLICATION never leaks into params"
						)

						const poolConfig = clientConfigOf(reach, { tag: "Peer" }, "pool_role")
						assert.equal(
							propOf(poolConfig, "application_name"),
							undefined,
							"runtime socket pool config keeps reach.ts unchanged"
						)
						assert.equal(
							propOf(poolConfig, "password"),
							undefined,
							"runtime socket pool Peer config does not inject an admin password callback"
						)
						assert.equal(
							propOf(poolConfig, "pipeline"),
							undefined,
							"runtime pool config never enables pipeline mode"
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
								catch: (cause) =>
									cause instanceof AdminConfigError
										? ({ tag: "AdminConfigError", retry: cause.retry, phase: cause.phase } as const)
										: ({ tag: "Other", detail: String(cause) } as const)
							}).pipe(Effect.result)
							if (credentialKind === "Peer") {
								assert.equal(
									outcome._tag,
									"Failure",
									"Peer password callback rejects instead of falling back"
								)
								if (outcome._tag === "Failure") {
									assert.equal(
										outcome.failure.tag,
										"AdminConfigError",
										"Peer password callback rejects with non-retryable AdminConfigError"
									)
									if (outcome.failure.tag === "AdminConfigError") {
										assert.equal(outcome.failure.retry, "never")
										assert.equal(outcome.failure.phase, "connect")
									}
								}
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
			name: "packages/run/src/{layers,reach}.ts: Explicit SocketReach + Credential keeps pipeline mode, isolates admin PG* env fallbacks and ~/.pgpass, and leaves reach.ts socket pools unchanged"
		},
		box: "SocketReach x (Default | VerifyFull | VerifyCa conflicting AdminTls) x (Peer | Password | EmptyPassword) under all 13 poisoned PG* variables",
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
				original: '\t\tReflect.set(params, "replication", undefined)',
				replacement: "",
				why: "Leaving connectionParameters.replication set lets PGREPLICATION leak into Explicit admin connections."
			},
			{
				file: "packages/run/src/layers.ts",
				original: '\t\tssl: false,\n\t\tsslnegotiation: "postgres",',
				replacement: '\t\tsslnegotiation: "postgres",',
				why: "Leaving ssl undefined on Explicit admin SocketReach lets PGSSLMODE enable TLS on local Unix-domain sockets."
			},
			{
				file: "packages/run/src/layers.ts",
				original:
					"\t\t...clientConfigOf(conn.reach, conn.credential, conn.role),\n\t\t...adminClientBaseConfig,",
				replacement:
					"\t\t...clientConfigOf(conn.reach, conn.credential, conn.role),\n\t\ttypes: rawTypes,",
				why: "Dropping adminClientBaseConfig on Explicit admin connections silently disables pipeline mode while keeping the PipelinedConnection type."
			}
		]
	}
)

/** Opens a local Unix-domain socket listener that replies to any PostgreSQL startup packet with AuthenticationCleartextPassword. */
const withPasswordChallengeSocket = (
	port: number
): Effect.Effect<string, never, Scope.Scope | FileSystem.FileSystem> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const dir = yield* Effect.orDie(fs.makeTempDirectoryScoped({ prefix: "pg-auth-" }))
		const socketPath = `${dir}/.s.PGSQL.${String(port)}`
		const sockets = new Set<net.Socket>()
		yield* Effect.acquireRelease(
			Effect.callback<net.Server>((resume) => {
				const server = net.createServer((socket) => {
					sockets.add(socket)
					socket.on("close", () => {
						sockets.delete(socket)
					})
					socket.once("data", () => {
						socket.write(Buffer.from([0x52, 0x00, 0x00, 0x00, 0x08, 0x00, 0x00, 0x00, 0x03]))
					})
					socket.on("error", () => undefined)
				})
				server.listen(socketPath, () => resume(Effect.succeed(server)))
			}),
			(server) =>
				Effect.callback<void>((resume) => {
					for (const socket of sockets) {
						socket.destroy()
					}
					server.close(() => resume(Effect.void))
				})
		)
		return dir
	})

const validationCases = [
	"empty role",
	"empty database",
	"zero port",
	"port above 65535",
	"fractional port",
	"empty socket directory",
	"relative socket directory",
	"missing connectionParameters",
	"connectionParameters missing options",
	"connectionParameters missing replication",
	"env default",
	"env verify-full",
	"env verify-ca",
	"env invalid sslnegotiation",
	"adminConnection typed empty role",
	"adminConnection peer password challenge"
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
						assert.equal(propOf(client, "pipeline"), true, "Env admin client keeps pipeline mode")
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

					if (which === "env invalid sslnegotiation") {
						yield* withEnv([["PGSSLNEGOTIATION", "bogus"]])
						const failed = yield* Effect.flip(adminClientOf({ tag: "Env" }, { tag: "Default" }))
						assert.ok(
							failed instanceof AdminConfigError,
							`invalid PGSSLNEGOTIATION must fail with AdminConfigError, got ${failed._tag}`
						)
						assert.equal(failed._tag, "AdminConfigError")
						assert.equal(failed.phase, "connect")
						assert.equal(failed.retry, "never")
						return
					}

					if (which === "adminConnection typed empty role") {
						const exit = yield* Effect.exit(
							adminConnection.pipe(
								Effect.provideService(AdminConnectionConfig, {
									tag: "Explicit",
									reach: { tag: "Socket", directory: "/var/run/pg", port: 5432, database: "app" },
									role: "",
									credential: { tag: "Peer" }
								}),
								Effect.provideService(AdminTlsConfig, { tag: "Default" })
							)
						)
						assert.ok(Exit.isFailure(exit), "empty role fails adminConnection")
						const reason = exit.cause.reasons[0]
						assert.equal(
							reason?._tag,
							"Fail",
							"AdminConfigError stays in the typed error channel instead of dying as a defect"
						)
						if (reason?._tag === "Fail") {
							assert.ok(reason.error instanceof AdminConfigError)
							assert.equal(reason.error.retry, "never")
						}
						return
					}

					if (which === "adminConnection peer password challenge") {
						const port = 55_432
						const dir = yield* withPasswordChallengeSocket(port)
						const failed = yield* Effect.flip(
							adminConnection.pipe(
								Effect.provideService(AdminConnectionConfig, {
									tag: "Explicit",
									reach: { tag: "Socket", directory: dir, port, database: "app" },
									role: "peer_admin",
									credential: { tag: "Peer" }
								}),
								Effect.provideService(AdminTlsConfig, { tag: "Default" })
							)
						)
						assert.ok(
							failed instanceof AdminConfigError,
							`Peer password challenge must fail with AdminConfigError, got ${failed._tag}`
						)
						assert.equal(failed._tag, "AdminConfigError")
						assert.equal(failed.phase, "connect")
						assert.equal(failed.retry, "never")
						return
					}

					if (
						which === "missing connectionParameters" ||
						which === "connectionParameters missing options" ||
						which === "connectionParameters missing replication"
					) {
						const brokenClient: unknown =
							which === "missing connectionParameters"
								? {}
								: which === "connectionParameters missing options"
									? { connectionParameters: { replication: undefined } }
									: { connectionParameters: { options: undefined } }
						const failed = yield* Effect.flip(stripExplicitEnvDefaults(brokenClient))
						assert.ok(failed instanceof AdminConfigError)
						assert.equal(failed._tag, "AdminConfigError")
						assert.equal(failed.phase, "connect")
						assert.equal(failed.retry, "never")
						return
					}

					yield* withEnv(poisonedEnv)
					const invalid: AdminConnection = (() => {
						const validReach: SocketReach = {
							tag: "Socket",
							directory: "/var/run/pg",
							port: 5432,
							database: "app"
						}
						switch (which) {
							case "empty role":
								return {
									tag: "Explicit",
									reach: validReach,
									role: "",
									credential: { tag: "Peer" }
								}
							case "empty database":
								return {
									tag: "Explicit",
									reach: { ...validReach, database: "" },
									role: "admin",
									credential: { tag: "Peer" }
								}
							case "zero port":
								return {
									tag: "Explicit",
									reach: { ...validReach, port: 0 },
									role: "admin",
									credential: { tag: "Peer" }
								}
							case "port above 65535":
								return {
									tag: "Explicit",
									reach: { ...validReach, port: 70_000 },
									role: "admin",
									credential: { tag: "Peer" }
								}
							case "fractional port":
								return {
									tag: "Explicit",
									reach: { ...validReach, port: 5432.5 },
									role: "admin",
									credential: { tag: "Peer" }
								}
							case "empty socket directory":
								return {
									tag: "Explicit",
									reach: { ...validReach, directory: "" },
									role: "admin",
									credential: { tag: "Peer" }
								}
							case "relative socket directory":
								return {
									tag: "Explicit",
									reach: { ...validReach, directory: "var/run/pg" },
									role: "admin",
									credential: { tag: "Peer" }
								}
						}
					})()
					const failed = yield* Effect.flip(adminClientOf(invalid, { tag: "Default" }))
					assert.ok(failed instanceof AdminConfigError)
					assert.equal(failed._tag, "AdminConfigError")
					assert.equal(failed.phase, "connect")
					assert.equal(failed.retry, "never")
				})
			),
		oracle: {
			kind: "specification",
			name: "packages/run/src/layers.ts adminClientOf and stripExplicitEnvDefaults: static Explicit mistakes and missing connectionParameters fail closed with retry: never while Env preserves PG* + AdminTls"
		},
		box: "all invalid Explicit SocketReach member combinations, broken connectionParameters shapes, and all three Env AdminTls arms",
		kept: [],
		kills: [
			{
				file: "packages/run/src/layers.ts",
				original: '\tif (conn.role === "") {',
				replacement: "\tif (false) {",
				why: "Skipping the empty-role check lets pg fall back to PGUSER on Explicit connections."
			},
			{
				file: "packages/run/src/layers.ts",
				original: '\tif (conn.reach.database === "") {',
				replacement: "\tif (false) {",
				why: "Skipping the empty-database check lets pg fall back to PGDATABASE on Explicit connections."
			},
			{
				file: "packages/run/src/layers.ts",
				original:
					"\t\treturn Effect.try({\n\t\t\ttry: () => new Pg.Client(adminEnvClientConfigOf(tls)),\n\t\t\tcatch: configThrowError\n\t\t})",
				replacement: "\t\treturn Effect.sync(() => new Pg.Client(adminEnvClientConfigOf(tls)))",
				why: "Leaving synchronous Env pg.Client constructor throws uncaught turns invalid PG* settings into a defect (EngineFault status 70) instead of a typed AdminConfigError."
			},
			{
				file: "packages/run/src/layers.ts",
				original:
					"\t\t\t\t\tcatch: (cause): Unavailable | AdminConfigError =>\n\t\t\t\t\t\tcause instanceof AdminConfigError ? cause : connectFailed(cause)",
				replacement: "\t\t\t\t\tcatch: connectFailed",
				why: "Routing connect() rejections unconditionally through connectFailed turns a Peer password challenge's AdminConfigError into retry-safe Unavailable."
			}
		]
	}
)
