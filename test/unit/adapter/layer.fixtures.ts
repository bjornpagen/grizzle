/** What the properties of layer.test.ts read: its spaces, models and helpers. */

import net from "node:net"
import {
	aimed,
	array,
	boolean,
	constant,
	element,
	type Gen,
	int,
	map,
	oneOf,
	string,
	weighted,
	steeredAtList
} from "@bjornpagen/testing/gen"
import { uuid as uuidValue } from "@bjornpagen/testing/values"
import {
	Array as Arr,
	Effect,
	Exit,
	Formatter,
	Layer,
	Option,
	Record as Rec,
	Redacted,
	String as Str
} from "effect"
import pgDriver from "pg"
import { OpenError } from "#adapter/errors/execution.ts"
import { ClaimRefused, type SettingRule, type TokenMismatch } from "#adapter/errors/failures.ts"
import type {
	DbConfigShape,
	DirectTlsTransport,
	Transport,
	WebSocketTransport
} from "#adapter/types/layer.ts"

import { nonEmpty } from "@bjornpagen/testing/assert"
import { query, v } from "#compiler/public/query.ts"
import { context, login, relation, role, schema } from "#compiler/public/schema.ts"
import { compiledServed } from "#test/support/compiled-served.ts"
import { Id } from "#test/support/ids.ts"
import { tlsMaterial } from "#test/support/memory-tls.ts"
import {
	type PgStartupVariable,
	pgStartupVariables,
	processValue,
	variableGen,
	type VariableValue
} from "#test/support/process-env.ts"

/**
 * DbLayer.make parses its DbConfig once, where it is given (packages/grizzle/src/adapter/pool/served.ts, connection/config.ts), and a
 * config no connection can use fails the layer before any connection.
 *
 * Over drawn configs of both transports (over the network: tricky hosts, never a path, servernames, databases and
 * passwords, the password a function of the role, a CA as one PEM text or a list; over a Unix socket: tricky absolute
 * directories and no password; over a WebSocket: wss: URLs and no password; pool bounds across their ranges, their ends included; no verify) for a login
 * whose roles read no context, a valid one builds its layer, which opens no session until a Db is opened on it. The
 * same config with one fault injected, each a refusal the typed DbConfig already rules out but a JavaScript caller can
 * pass (a setting of another type, missing, empty or null; a driver that is no node-postgres; a transport of no kind; a
 * host that is a path, which node-postgres would read as a Unix socket's, over which PostgreSQL offers no TLS; a socket
 * directory that is no absolute path or holds a NUL; a port outside 1 to 65535 or no integer; a pool bound outside its
 * range, or no integer; an unknown key at the top, in the transport or in the pool, the settings the connection no
 * longer has among them, and every setting of the other transport's kind; a password beside a Unix socket, or a credential beside a WebSocket; a bearer token alone that is no function, refused at
 * the bearer token; a credential the block only inherits, which is none of its own; a transport
 * no verify-full connection can use; a login no served(...) built, a copy of a built one and one whose file is no
 * served file among them; a verify that is no function; no verify for a login
 * one of whose roles reads a context; a verify for a login none of whose roles does), fails the layer with OpenError{stage: "config"} whose DbConfigRefused names the
 * faulty setting by its path (SettingFault), the rule an unknown key, a host that is a path, a socket directory and a
 * password beside a socket break, and never quotes the password. The migration connection's role-specific
 * faults are test/unit/cli/connection.test.ts's: one parser reads both blocks.
 *
 * The same valid configs under a drawn process environment, the one pg reads (connection/environment.ts): each startup
 * variable, `PGOPTIONS` and `PGREPLICATION`, absent, empty or at a text, beside variables pg reads that grizzle's client
 * configuration sets, at any text. The layer is refused at stage config exactly when `PGREPLICATION` holds a text, the
 * one startup variable a login's sessions cannot override, with a ConnectionEnvironmentRefused naming it and quoting no
 * value, and is built otherwise: a login's sessions set their own options, so `PGOPTIONS` reaches none of them.
 *
 * Characters a text setting may hold that a parser could read specially, and characters outside ASCII.
 *
 * Oracles: DbConfig's documented settings and ranges, restated over the drawn config and the fault injected; the
 * startup variables a login's sessions cannot override; the README's order of Db.open's stages and their reasons.
 *
 * Features: each config shape and each fault's setting; each environment's verdict; each token outcome.
 */
const tricky: Arr.NonEmptyReadonlyArray<string> = [
	"@",
	":",
	"/",
	"?",
	"#",
	"%",
	" ",
	"&",
	"=",
	"+",
	"'",
	'"',
	"\\",
	"é",
	"語",
	"😀"
]

const plainCharacters = Object.freeze(Str.split("abcxyz019_-.", ""))

const textCharacter: Gen<string> = weighted([
	[3, element(plainCharacters)],
	[1, element(tricky)]
])

const textGen: Gen<string> = string(textCharacter, { min: 1, max: 6 })

/** The tricky characters a network host may start with: all but /, with which a host is a path. */
const hostHeads = nonEmpty(
	Arr.filter(tricky, (c) => c !== "/"),
	"tricky characters a host may start with"
)

/** A network host: tricky text whose first character is never the / a path starts with. */
const hostGen: Gen<string> = (source) =>
	`${source.draw(
		weighted([
			[3, element(plainCharacters)],
			[1, element(hostHeads)]
		])
	)}${source.draw(string(textCharacter, { min: 0, max: 5 }))}`

const pem = (body: string): string =>
	`-----BEGIN CERTIFICATE-----\n${body}\n-----END CERTIFICATE-----\n`

/**
 * A login whose one role reads no context, which a valid config names; and one whose role reads a context, which needs
 * a verify.
 */
const Item = relation("Item", { id: Id, owner: Id }, ["id"])

const Shelf = schema("Shelf", [Item], [])

const Plain = login(
	Shelf,
	"plain",
	[role(Shelf, "shelver", { Item }, { writes: {}, contexts: [], scope: {} })],
	{ connections: 1000, sla: { millis: 600_000 }, workload: [] }
)

const Session = context.claims("Session", { sub: Id })

const owned = query(Shelf).rule((r) => {
	const { id, owner } = v(Item, "item")
	return r.match(Item, { id, owner }).match(Session, { sub: owner }).find({ id })
})

export const Claiming = login(
	Shelf,
	"claiming",
	[
		role(Shelf, "owner", { Owned: owned }, { writes: {}, contexts: [Session], scope: {} }),
		role(Shelf, "browser", { Item }, { writes: {}, contexts: [], scope: {} })
	],
	{ connections: 1000, sla: { millis: 600_000 }, workload: [] }
)

/**
 * Each login served as its type, over its real served file, compiled with no database
 * (test/support/compiled-served.ts): what every config names, neither login owning a workload.
 */
const PlainServed = compiledServed(Plain)

export const ClaimingServed = compiledServed(Claiming)

/**
 * A valid config: every rule parseConnection states holds; over the network its transport's credential a password, a
 * function of the role returning an Effect yielding a Redacted, over a Unix socket or a WebSocket none, `password` then
 * the mark a fault injects in a credential beside the transport.
 */
interface Drawn<C extends DbConfigShape<typeof Plain> = DbConfigShape<typeof Plain>> {
	readonly config: C
	readonly password: string
	/** Whether its pool closes its idle sessions, handed to an attach the case counts (types/layer.ts ClosingPool). */
	readonly closing: boolean
}

/** A valid config over the network. */
const networkDrawnGen: Gen<
	Drawn<DbConfigShape<typeof Plain> & { readonly transport: DirectTlsTransport }>
> = (source) => {
	const host = source.draw(hostGen)
	const port = source.draw(int(1, 65535))
	const database = source.draw(textGen)
	/** Marked, so a refusal quoting it cannot be mistaken for one that spells a setting's name alike. */
	const password = `pw-${source.draw(textGen)}`
	const ca = source.draw(
		oneOf<string | ReadonlyArray<string>>([
			map(textGen, pem),
			array(map(textGen, pem), { min: 1, max: 2 })
		])
	)
	const servername = source.draw(textGen)
	const instances = source.draw(int(1, 20))
	const closing = source.draw(boolean)
	return {
		password,
		closing,
		config: {
			driver: pgDriver,
			transport: {
				kind: "directTls",
				host,
				port,
				open: () => new net.Socket(),
				ca,
				servername,
				credential: { kind: "password", password: () => Effect.succeed(Redacted.make(password)) },
				routing: { kind: "direct" }
			},
			database,
			roleSpace: { kind: "stems" },
			pool: { kind: "kept", instances },
			login: PlainServed
		}
	}
}

/** A socket directory: an absolute path of one to three segments of tricky text, a / ending it or not. */
const directoryGen: Gen<string> = (source) =>
	`/${Arr.join(source.draw(array(textGen, { min: 1, max: 3 })), "/")}${source.draw(element(["", "/"]))}`

/** A valid config over the server's Unix socket: no password. */
const socketDrawnGen: Gen<Drawn> = (source) => {
	const directory = source.draw(directoryGen)
	const port = source.draw(int(1, 65535))
	const database = source.draw(textGen)
	const password = `pw-${source.draw(textGen)}`
	const instances = source.draw(int(1, 20))
	const closing = source.draw(boolean)
	return {
		password,
		closing,
		config: {
			driver: pgDriver,
			transport: { kind: "unixSocket", directory, port },
			database,
			roleSpace: { kind: "stems" },
			pool: { kind: "kept", instances },
			login: PlainServed
		}
	}
}

/**
 * A WebSocket's URL: `wss:`, a host of plain text, a port or none, and a path of plain text, so the WHATWG parser reads
 * it; the tricky characters are the host's and the database's to carry, since a URL's own reading of `#`, `?` and `@`
 * is the URL's.
 */
const webSocketUrlGen: Gen<string> = (source) => {
	const host = Arr.join(
		source.draw(array(element(Str.split("abcxyz", "")), { min: 1, max: 6 })),
		""
	)
	const port = source.draw(oneOf<string>([constant(""), map(int(1, 65535), (p) => `:${p}`)]))
	const path = source.draw(string(element(plainCharacters), { min: 0, max: 6 }))
	return `wss://${host}${port}/${path}`
}

/** A valid config over a WebSocket: no password, the transport's `open` a WebSocket's maker that is never called. */
const webSocketDrawnGen: Gen<
	Drawn<DbConfigShape<typeof Plain> & { readonly transport: WebSocketTransport }>
> = (source) => {
	const url = source.draw(webSocketUrlGen)
	const database = source.draw(textGen)
	const password = `pw-${source.draw(textGen)}`
	const instances = source.draw(int(1, 20))
	const closing = source.draw(boolean)
	return {
		password,
		closing,
		config: {
			driver: pgDriver,
			transport: { kind: "webSocket", url, open: (to: string) => new WebSocket(to) },
			database,
			roleSpace: { kind: "stems" },
			pool: { kind: "kept", instances },
			login: PlainServed
		}
	}
}

/** A valid config over any transport. */
export const drawnGen: Gen<Drawn> = oneOf<Drawn>([
	networkDrawnGen,
	socketDrawnGen,
	webSocketDrawnGen
])

/** A setting of DbConfig a fault breaks. */
type Setting =
	| "driver"
	| "transport"
	| "transport.kind"
	| "transport.host"
	| "transport.directory"
	| "transport.port"
	| "transport.open"
	| "transport.ca"
	| "transport.servername"
	| "transport.url"
	| "transport.credential"
	| "transport.credential.kind"
	| "transport.credential.password"
	| "transport.credential.token"
	| "database"
	| "roleSpace"
	| "roleSpace.kind"
	| "roleSpace.prefix"
	| "pool"
	| "pool.kind"
	| "pool.instances"
	| "pool.attach"
	| "pool.idleSessionTimeout"
	| "login"
	| "verify"

/**
 * What a run reaches: its valid config built, over any transport, and its fault refused at the setting it breaks, or
 * as an unknown key, a setting of another transport's among them; a host that is a path refused at the host; a
 * credential beside a Unix socket or a WebSocket refused as no setting of its transport; and a credential the network
 * transport only inherits, none of its own, refused as no credential.
 */
export type LayerFeature =
	| "valid built"
	| "valid built over a Unix socket"
	| "valid built over a WebSocket"
	| `refused DbConfig.${Setting}`
	| "refused an unknown setting"
	| "refused a setting of the other transport"
	| "refused a host that is a path"
	| "refused a closing pool of no idle timeout"
	| "refused a credential beside a Unix socket"
	| "refused a credential beside a WebSocket"
	| "refused a credential the transport only inherits"
	| "refused a copy of a served login"

/** What a refusal must name: a setting of DbConfig, or an unknown key, quoted. */
type Named =
	| { readonly kind: "setting"; readonly setting: Setting }
	| { readonly kind: "unknown"; readonly key: string }

/**
 * Where a fault overrides settings: at the top, in the transport, in the network transport's credential, or in the
 * pool; or in place of the network transport's credential, left out of it and the fault's settings only its
 * prototype's (`inherited`), which a block's read never takes for its own.
 */
type Place = "top" | "transport" | "credential" | "pool" | "inherited"

/** One fault: the settings it overrides at its place, what the refusal must name, and what its refusal reaches. */
interface Fault {
	readonly place: Place
	readonly override: Readonly<Record<string, unknown>>
	readonly names: Named
	readonly reaches: LayerFeature
}

const fault = (names: Named, place: Place, override: Readonly<Record<string, unknown>>): Fault => ({
	place,
	override,
	names,
	reaches:
		names.kind === "setting" ? `refused DbConfig.${names.setting}` : "refused an unknown setting"
})

/** A host that is a path, which the refusal names as the host. */
const pathHost = (host: string): Fault => ({
	place: "transport",
	override: { host },
	names: { kind: "setting", setting: "transport.host" },
	reaches: "refused a host that is a path"
})

const setting = (s: Setting): Named => ({ kind: "setting", setting: s })

/**
 * A login that is a copy of one served(...) built, its file as built or no served file: no handle served built, which
 * the refusal names as the login.
 */
const copiedLogin = (login: unknown): Fault => ({
	place: "top",
	override: { login },
	names: setting("login"),
	reaches: "refused a copy of a served login"
})

const unknownKey = (key: string): Named => ({ kind: "unknown", key })

/** The text a refusal names `names` by, for a failure's report. */
export const nameText = (names: Named): string =>
	names.kind === "setting" ? `DbConfig.${names.setting}` : Formatter.format(names.key)

/**
 * A drawn config with `f` injected at its place (Place), the rest of the config as drawn: its settings at the top, its
 * transport's or its pool's overridden, or its own credential left out and the fault's settings given as its own or as
 * its prototype's.
 */
export const injectedConfig = (d: Drawn, f: Fault): DbConfigShape<typeof Plain> => {
	switch (f.place) {
		case "top":
			return Object.assign({ ...d.config }, f.override)
		case "transport":
			return Object.assign(
				{ ...d.config },
				{
					transport: Object.assign({ ...d.config.transport }, f.override)
				}
			)
		case "pool":
			return Object.assign(
				{ ...d.config },
				{ pool: Object.assign({ ...d.config.pool }, f.override) }
			)
		case "credential":
			return Object.assign(
				{ ...d.config },
				{
					transport: Object.assign(
						{ ...d.config.transport },
						{
							credential: Object.assign({ ...drawnCredential(d) }, f.override)
						}
					)
				}
			)
		case "inherited": {
			const uncredentialed = { ...d.config.transport }
			Reflect.deleteProperty(uncredentialed, "credential")
			Reflect.setPrototypeOf(uncredentialed, f.override)
			return Object.assign({ ...d.config }, { transport: uncredentialed })
		}
	}
}

/** A drawn config's network credential, none over a Unix socket or a WebSocket. */
const drawnCredential = (d: Drawn): Readonly<Record<string, unknown>> => {
	const transport = d.config.transport
	return transport.kind === "directTls" ? transport.credential : {}
}

/** The setting a fault's refusal must name, its path from the DbConfig: a setting's, or an unknown key's at its place. */
export const settingOf = (f: Fault): ReadonlyArray<string> =>
	f.names.kind === "setting"
		? ["DbConfig", ...Str.split(f.names.setting, ".")]
		: f.place === "top"
			? ["DbConfig", f.names.key]
			: f.place === "credential"
				? ["DbConfig", "transport", "credential", f.names.key]
				: ["DbConfig", f.place, f.names.key]

/**
 * The rule a fault's refusal must name where the fault decides it: an unknown key's, a credential's beside a Unix
 * socket or a WebSocket among them, a host that is a path's, a socket directory's, a WebSocket URL's, a credential's
 * kind's and its secret's, and a credential the transport only inherits, none of its own.
 */
export const ruleOf = (f: Fault): Option.Option<SettingRule["kind"]> =>
	f.names.kind === "unknown"
		? Option.some("known")
		: Option.fromNullishOr(decidedRules.get(f.reaches))

/** The rule each feature's refusal names where the fault decides it (ruleOf). */
const decidedRules: ReadonlyMap<LayerFeature, SettingRule["kind"]> = new Map([
	["refused a host that is a path", "networkHost"],
	["refused a closing pool of no idle timeout", "integer"],
	["refused DbConfig.transport.directory", "socketDirectory"],
	["refused DbConfig.transport.url", "webSocketUrl"],
	["refused DbConfig.transport.credential.kind", "credentialKind"],
	["refused DbConfig.transport.credential.password", "secret"],
	["refused DbConfig.transport.credential.token", "secret"],
	["refused a credential the transport only inherits", "object"]
])

/**
 * A credential beside a transport that holds none, a Unix socket's or a WebSocket's: no setting of it, refused as an
 * unknown key at its transport.
 */
const credentialBeside =
	(
		reaches: "refused a credential beside a Unix socket" | "refused a credential beside a WebSocket"
	): Gen<Fault> =>
	(source) => ({
		place: "transport",
		override: {
			credential: {
				kind: source.draw(element(["password", "bearer"] as const)),
				password: () => Effect.succeed(Redacted.make(`pw-${source.draw(textGen)}`))
			}
		},
		names: { kind: "unknown", key: "credential" },
		reaches
	})

/** A setting of the other transport's kind, beside this one's: no setting of it, refused as an unknown key. */
const otherKindSetting = (key: string, value: unknown): Fault => ({
	place: "transport",
	override: { [key]: value },
	names: { kind: "unknown", key },
	reaches: "refused a setting of the other transport"
})

/** The settings of a network transport no Unix socket holds, each with a value it would hold. */
const networkOnly: Arr.NonEmptyReadonlyArray<readonly [string, unknown]> = [
	["host", "localhost"],
	["open", () => new net.Socket()],
	["ca", pem("ca")],
	["servername", "localhost"]
]

/** The settings of a WebSocket transport no network transport or Unix socket holds, each with a value it would hold. */
const webSocketOnly: Arr.NonEmptyReadonlyArray<readonly [string, unknown]> = [
	["url", "wss://db.example/"]
]

/** The transports this agreement draws: every kind. */
type DrawnKind = Transport["kind"]

/** A fault's arm: the feature its refusal reaches, and the faults it draws. */
type FaultArm = readonly [LayerFeature, Gen<Fault>]

/** The faults of a transport's own settings, by its kind, and those of the other kind's settings beside it. */
const transportFaults = (kind: DrawnKind): ReadonlyArray<FaultArm> => {
	switch (kind) {
		case "directTls":
			return [
				[
					"refused DbConfig.transport.host",
					map(element<unknown>(["", 7, undefined, null]), (host) =>
						fault(setting("transport.host"), "transport", { host })
					)
				],
				[
					"refused a host that is a path",
					map(element(["/", "/tmp", "/var/run/postgresql", "/tmp/.s.PGSQL.5432"]), pathHost)
				],
				[
					"refused DbConfig.transport.open",
					map(element<unknown>(["socket", 1, null, undefined]), (open) =>
						fault(setting("transport.open"), "transport", { open })
					)
				],
				[
					"refused DbConfig.transport.ca",
					map(element<unknown>(["", [], [""], 42, undefined]), (ca) =>
						fault(setting("transport.ca"), "transport", { ca })
					)
				],
				[
					"refused DbConfig.transport.servername",
					map(element<unknown>(["", 7, null, undefined]), (servername) =>
						fault(setting("transport.servername"), "transport", { servername })
					)
				],
				[
					"refused DbConfig.transport.credential",
					map(element<unknown>(["password", 1, null, undefined, []]), (credential) =>
						fault(setting("transport.credential"), "transport", { credential })
					)
				],
				[
					"refused DbConfig.transport.credential.kind",
					map(element<unknown>(["oauth", "Password", 1, null, undefined]), (kind) =>
						fault(setting("transport.credential.kind"), "credential", { kind })
					)
				],
				[
					"refused DbConfig.transport.credential.password",
					map(
						element<unknown>([
							"plain text",
							undefined,
							42,
							{ value: "x" },
							null,
							Redacted.make("x"),
							Effect.succeed(Redacted.make("x"))
						]),
						(password) =>
							fault(setting("transport.credential.password"), "credential", { password })
					)
				],
				[
					"refused DbConfig.transport.credential.token",
					map(element<unknown>(["token", 1, null, Redacted.make("token")]), (token) => {
						const bearer: Fault = fault(setting("transport.credential.token"), "credential", {
							kind: "bearer",
							token
						})
						return bearer
					})
				],
				[
					"refused an unknown setting",
					map(element(["token", "bearer", "role"] as const), (key) =>
						fault(unknownKey(key), "credential", {
							[key]: () => Effect.succeed(Redacted.make("beside"))
						})
					)
				],
				[
					"refused a credential the transport only inherits",
					map(element(["password", "bearer"] as const), (kind) => ({
						place: "inherited",
						override: {
							credential: {
								kind,
								...(kind === "password"
									? { password: () => Effect.succeed(Redacted.make("inherited")) }
									: { token: () => Effect.succeed(Redacted.make("inherited")) })
							}
						},
						names: setting("transport.credential"),
						reaches: "refused a credential the transport only inherits"
					}))
				],
				[
					"refused a setting of the other transport",
					map(element<unknown>(["/run/postgresql", "relative"]), (directory) =>
						otherKindSetting("directory", directory)
					)
				],
				[
					"refused a setting of the other transport",
					map(element(webSocketOnly), ([key, value]) => otherKindSetting(key, value))
				]
			]
		case "unixSocket":
			return [
				[
					"refused DbConfig.transport.directory",
					map(
						element<unknown>([
							"",
							"run/postgresql",
							"./run",
							"~/run",
							"/run/post\0gresql",
							7,
							undefined,
							null
						]),
						(directory) => fault(setting("transport.directory"), "transport", { directory })
					)
				],
				[
					"refused a setting of the other transport",
					map(element([...networkOnly, ...webSocketOnly]), ([key, value]) =>
						otherKindSetting(key, value)
					)
				],
				[
					"refused a credential beside a Unix socket",
					credentialBeside("refused a credential beside a Unix socket")
				]
			]
		case "webSocket":
			return [
				[
					"refused DbConfig.transport.url",
					map(
						element<unknown>([
							"",
							"db.example",
							"ws://db.example/",
							"https://db.example/",
							"wss://user:pw@db.example/",
							"wss://db.example/#fragment",
							"wss://db.example/#",
							"wss://",
							7,
							undefined,
							null
						]),
						(url) => fault(setting("transport.url"), "transport", { url })
					)
				],
				[
					"refused DbConfig.transport.open",
					map(element<unknown>(["socket", 1, null, undefined]), (open) =>
						fault(setting("transport.open"), "transport", { open })
					)
				],
				[
					"refused a setting of the other transport",
					map(
						element<readonly [string, unknown]>([
							["host", "localhost"],
							["ca", pem("ca")],
							["servername", "localhost"],
							["directory", "/run/postgresql"]
						]),
						([key, value]) => otherKindSetting(key, value)
					)
				],
				[
					"refused a credential beside a WebSocket",
					credentialBeside("refused a credential beside a WebSocket")
				]
			]
	}
}

/**
 * Each fault a JavaScript caller can pass to a config over a transport of `kind`, by the feature its refusal reaches.
 * The last: a login one of whose roles reads a context, without a verify, so no Db of it could turn a token into claims;
 * and a verify beside a login whose roles read none, which no Db of it would call.
 */
const faultArms = (kind: DrawnKind): Arr.NonEmptyReadonlyArray<FaultArm> => [
	[
		"refused an unknown setting",
		map(
			element([
				"role",
				"user",
				"ssl",
				"sslmode",
				"options",
				"host",
				"port",
				"tls",
				"connectTimeoutMs",
				"attachPool"
			]),
			(key) => fault(unknownKey(key), "top", { [key]: "x" })
		)
	],
	[
		"refused DbConfig.driver",
		map(
			element<unknown>([undefined, null, 42, {}, { Client: 1, Pool: 1, DatabaseError: 1 }]),
			(driver) => fault(setting("driver"), "top", { driver })
		)
	],
	[
		"refused DbConfig.transport",
		map(element<unknown>([undefined, null, "directTls", []]), (transport) =>
			fault(setting("transport"), "top", { transport })
		)
	],
	[
		"refused an unknown setting",
		map(element(["mode", "sslmode", "rejectUnauthorized", "tls"]), (key) =>
			fault(unknownKey(key), "transport", { [key]: "x" })
		)
	],
	[
		"refused DbConfig.transport.kind",
		map(element<unknown>(["tls", "unix", "socket", "", undefined]), (transportKind) =>
			fault(setting("transport.kind"), "transport", { kind: transportKind })
		)
	],
	...transportFaults(kind),
	[
		"refused DbConfig.transport.port",
		map(
			element<unknown>([
				0,
				-1,
				65536,
				54.32,
				"5432",
				Number.NaN,
				Number.POSITIVE_INFINITY,
				undefined
			]),
			(port) => fault(setting("transport.port"), "transport", { port })
		)
	],
	[
		"refused DbConfig.database",
		(source) => {
			const value = source.draw(element<unknown>(["", 1, undefined, null]))
			return fault(setting("database"), "top", { database: value })
		}
	],
	[
		"refused DbConfig.roleSpace",
		map(element<unknown>([undefined, null, "stems", "app"]), (roleSpace) =>
			fault(setting("roleSpace"), "top", { roleSpace })
		)
	],
	[
		"refused DbConfig.roleSpace.kind",
		map(element<unknown>(["prefix", "Stems", undefined, 1]), (kind) =>
			fault(setting("roleSpace.kind"), "top", { roleSpace: { kind } })
		)
	],
	[
		"refused DbConfig.roleSpace.prefix",
		map(element<unknown>(["", "App", "a__b", "pg_x", "a_", 1, undefined]), (prefix) =>
			fault(setting("roleSpace.prefix"), "top", { roleSpace: { kind: "prefixed", prefix } })
		)
	],
	[
		"refused DbConfig.pool",
		map(element<unknown>([undefined, null, 10, []]), (pool) =>
			fault(setting("pool"), "top", { pool })
		)
	],
	[
		"refused an unknown setting",
		map(element(["min", "idleTimeoutMs", "size", "connectionTimeoutMillis"]), (key) =>
			fault(unknownKey(key), "pool", { [key]: 1 })
		)
	],
	[
		"refused DbConfig.pool.kind",
		map(element<unknown>(["closed", "Kept", undefined, null, 1]), (kind) =>
			fault(setting("pool.kind"), "pool", { kind })
		)
	],
	[
		"refused DbConfig.pool.instances",
		map(element<unknown>([0, -1, 1.5, "10", Number.NaN, undefined, 1001]), (instances) =>
			fault(setting("pool.instances"), "pool", { instances })
		)
	],
	[
		"refused DbConfig.pool.attach",
		map(element<unknown>([undefined, null, 1, "attach"]), (attach) =>
			fault(setting("pool.attach"), "top", {
				pool: { kind: "closing", attach, idleSessionTimeout: 1 }
			})
		)
	],
	[
		"refused DbConfig.pool.idleSessionTimeout",
		map(
			element<unknown>([-1, 1.5, "1000", Number.NaN, undefined, null, 2_147_483_648]),
			(idleSessionTimeout) =>
				fault(setting("pool.idleSessionTimeout"), "top", {
					pool: { kind: "closing", attach: () => undefined, idleSessionTimeout }
				})
		)
	],
	[
		"refused an unknown setting",
		constant(fault(unknownKey("attach"), "pool", { attach: () => undefined }))
	],
	[
		"refused a closing pool of no idle timeout",
		constant({
			place: "top",
			override: { pool: { kind: "closing", attach: () => undefined, idleSessionTimeout: 0 } },
			names: { kind: "setting", setting: "pool.idleSessionTimeout" },
			reaches: "refused a closing pool of no idle timeout"
		})
	],
	[
		"refused DbConfig.login",
		map(element<unknown>(["", 1, undefined, null, {}, Shelf, "plain"]), (value) =>
			fault(setting("login"), "top", { login: value })
		)
	],
	[
		"refused a copy of a served login",
		map(element<unknown>([{ ...PlainServed }, { ...PlainServed, file: null }]), copiedLogin)
	],
	[
		"refused DbConfig.verify",
		map(element<unknown>(["verify", 1, null, {}]), (value) =>
			fault(setting("verify"), "top", { verify: value })
		)
	],
	[
		"refused DbConfig.verify",
		constant(fault(setting("verify"), "top", { login: ClaimingServed, verify: undefined }))
	],
	["refused DbConfig.verify", constant(fault(setting("verify"), "top", { login: ClaimingServed }))],
	[
		"refused DbConfig.verify",
		constant(fault(setting("verify"), "top", { verify: () => Effect.succeed({}) }))
	]
]

/** Each fault a JavaScript caller can pass to a config over a transport of `kind` (faultArms). */
const faultGen = (kind: DrawnKind): Gen<Fault> =>
	oneOf<Fault>(Arr.map(faultArms(kind), ([, arm]) => arm))

/** A valid config and a fault of it. */
type ConfigCase = readonly [Drawn, Fault]

const configCaseGen: Gen<ConfigCase> = (source) => {
	const drawn = source.draw(drawnGen)
	return [drawn, source.draw(faultGen(drawn.config.transport.kind))] as const
}

/** A valid config of each transport kind. */
const drawnOf = (kind: DrawnKind): Gen<Drawn> => {
	switch (kind) {
		case "directTls":
			return networkDrawnGen
		case "unixSocket":
			return socketDrawnGen
		case "webSocket":
			return webSocketDrawnGen
	}
}

/**
 * The case that reaches `feature` on every draw: a config over a Unix socket for its built feature; for a refusal, a
 * config over a transport whose faults reach it, and a fault of an arm that does (faultArms).
 */
const configAt = (feature: LayerFeature): Gen<ConfigCase> => {
	if (feature === "valid built over a Unix socket") {
		return (source) => {
			const drawn = source.draw(socketDrawnGen)
			return [drawn, source.draw(faultGen("unixSocket"))] as const
		}
	}
	if (feature === "valid built over a WebSocket") {
		return (source) => {
			const drawn = source.draw(webSocketDrawnGen)
			return [drawn, source.draw(faultGen("webSocket"))] as const
		}
	}
	if (feature === "valid built") {
		return configCaseGen
	}
	const kinds = nonEmpty(
		Arr.filter(["directTls", "unixSocket", "webSocket"] as const, (kind) =>
			Arr.some(faultArms(kind), ([f]) => f === feature)
		),
		`a transport whose faults reach ${feature}`
	)
	return (source) => {
		const kind = source.draw(element(kinds))
		const arms = nonEmpty(
			Arr.flatMap(faultArms(kind), ([f, arm]) => (f === feature ? [arm] : [])),
			`a fault reaching ${feature}`
		)
		return [source.draw(drawnOf(kind)), source.draw(oneOf(arms))] as const
	}
}

/** The valid configs and their faults, aimed at each situation (configAt). */
export const configSpace = aimed(configCaseGen, {
	"valid built": configAt("valid built"),
	"valid built over a Unix socket": configAt("valid built over a Unix socket"),
	"valid built over a WebSocket": configAt("valid built over a WebSocket"),
	"refused DbConfig.driver": configAt("refused DbConfig.driver"),
	"refused DbConfig.transport": configAt("refused DbConfig.transport"),
	"refused DbConfig.transport.kind": configAt("refused DbConfig.transport.kind"),
	"refused DbConfig.transport.host": configAt("refused DbConfig.transport.host"),
	"refused DbConfig.transport.directory": configAt("refused DbConfig.transport.directory"),
	"refused DbConfig.transport.port": configAt("refused DbConfig.transport.port"),
	"refused DbConfig.transport.open": configAt("refused DbConfig.transport.open"),
	"refused DbConfig.transport.ca": configAt("refused DbConfig.transport.ca"),
	"refused DbConfig.transport.servername": configAt("refused DbConfig.transport.servername"),
	"refused DbConfig.transport.url": configAt("refused DbConfig.transport.url"),
	"refused DbConfig.database": configAt("refused DbConfig.database"),
	"refused DbConfig.transport.credential": configAt("refused DbConfig.transport.credential"),
	"refused DbConfig.transport.credential.kind": configAt(
		"refused DbConfig.transport.credential.kind"
	),
	"refused DbConfig.transport.credential.password": configAt(
		"refused DbConfig.transport.credential.password"
	),
	"refused DbConfig.transport.credential.token": configAt(
		"refused DbConfig.transport.credential.token"
	),
	"refused DbConfig.roleSpace": configAt("refused DbConfig.roleSpace"),
	"refused DbConfig.roleSpace.kind": configAt("refused DbConfig.roleSpace.kind"),
	"refused DbConfig.roleSpace.prefix": configAt("refused DbConfig.roleSpace.prefix"),
	"refused DbConfig.pool": configAt("refused DbConfig.pool"),
	"refused DbConfig.pool.kind": configAt("refused DbConfig.pool.kind"),
	"refused DbConfig.pool.instances": configAt("refused DbConfig.pool.instances"),
	"refused DbConfig.pool.attach": configAt("refused DbConfig.pool.attach"),
	"refused DbConfig.pool.idleSessionTimeout": configAt("refused DbConfig.pool.idleSessionTimeout"),
	"refused DbConfig.login": configAt("refused DbConfig.login"),
	"refused DbConfig.verify": configAt("refused DbConfig.verify"),
	"refused an unknown setting": configAt("refused an unknown setting"),
	"refused a setting of the other transport": configAt("refused a setting of the other transport"),
	"refused a host that is a path": configAt("refused a host that is a path"),
	"refused a closing pool of no idle timeout": configAt(
		"refused a closing pool of no idle timeout"
	),
	"refused a credential beside a Unix socket": configAt(
		"refused a credential beside a Unix socket"
	),
	"refused a credential beside a WebSocket": configAt("refused a credential beside a WebSocket"),
	"refused a credential the transport only inherits": configAt(
		"refused a credential the transport only inherits"
	),
	"refused a copy of a served login": configAt("refused a copy of a served login")
})

/** A layer, whatever it provides, built in a scope of its own and closed: its exit. */
export const built = (
	layer: Layer.Layer<never, OpenError>
): Effect.Effect<Exit.Exit<unknown, OpenError>> =>
	layer.pipe(Layer.build, Effect.scoped, Effect.exit)

/**
 * Variables pg reads into a session that grizzle's client configuration sets itself, that pg's client never uses, or
 * that grizzle leaves to the environment (PGAPPNAME, the label of a session in pg_stat_activity): none changes what a
 * session does, so none refuses a layer.
 */
const statedVariables: Arr.NonEmptyReadonlyArray<string> = [
	"PGAPPNAME",
	"PGCLIENT_ENCODING",
	"PGSSLNEGOTIATION",
	"PGSSLMODE",
	"PGHOST",
	"PGPORT",
	"PGUSER",
	"PGDATABASE",
	"PGPASSWORD",
	"PGPASSFILE",
	"PGCONNECT_TIMEOUT",
	"PGBINARY"
]

/** A drawn environment: each startup variable's value, and variables grizzle sets itself, each at a text. */
interface Environment {
	readonly variables: { readonly [V in PgStartupVariable]: VariableValue }
	readonly stated: ReadonlyArray<readonly [string, string]>
}

export const environmentGen: Gen<Environment> = (source) => ({
	variables: { PGOPTIONS: source.draw(variableGen), PGREPLICATION: source.draw(variableGen) },
	stated: source.draw(
		array(
			(inner) =>
				[
					inner.draw(element(statedVariables)),
					inner.draw(element(["direct", "latin1", "1", "x"]))
				] as const,
			{ min: 0, max: 3 }
		)
	)
})

/** A drawn environment as the process holds it, every variable it does not set unset. */
export const processValues = (e: Environment): Readonly<Record<string, Option.Option<string>>> => ({
	...Rec.fromEntries(Arr.map(statedVariables, (name) => [name, Option.none<string>()] as const)),
	...Rec.fromEntries(Arr.map(e.stated, ([name, text]) => [name, Option.some(text)] as const)),
	...Rec.fromEntries(
		Arr.map(pgStartupVariables, (name) => [name, processValue(e.variables[name])] as const)
	)
})

/** What a run of the environment property reaches. */
export type EnvironmentFeature =
	| "refused PGREPLICATION set"
	| "refused PGREPLICATION beside PGOPTIONS set"
	| "built with PGOPTIONS set"
	| "built with a variable empty"
	| "built beside a variable grizzle sets"

/**
 * Db.open judges the token on the host and contacts nothing (adapter/db/served.ts): a token that is no token68 (RFC
 * 7235 section 2.1) is OpenError{stage: "token"} whose reason is TokenMalformed, and verify never runs on it; a token
 * where the role reads no context, or none where it reads Session, is OpenError{stage: "token"} whose reason is
 * TokenUnmatched, before verify runs, and a role reading none opens with none; with any other token, the layer's
 * verify runs on it once, and its refusal, or anything it throws instead of returning its Effect, is OpenError{stage:
 * "token"} whose reason is a TokenRefused, the throw its cause; the payload it returns is decoded through the contexts
 * the role reads, Session's one uuid claim `sub` read from the payload's top level: a payload that is no object is
 * PayloadRefused, and one that lacks the claim or holds a value its field refuses is ClaimRefused naming the fault, a
 * refused value's by its encoder's own word (uuidSyntax, nullValue). A token whose claims decode
 * opens a Db, though the layer's endpoint, a memory one, ends every connection once TLS is up: whatever the token, the
 * transport opens no socket.
 *
 * The oracle is the README's order of Db.open's stages (role, schema, token) and its table of their reasons, restated
 * over the drawn verify and payload.
 */
/** A memory endpoint that ends every connection as soon as its TLS is up, its sockets counted by the case. */
export const closingMaterial = tlsMaterial("closing.grizzle.test")

type Thrown = "an Error" | "a TypeError" | "a RangeError" | "an Error with a cause"

type Payload =
	| { readonly kind: "a claim of sub"; readonly sub: string; readonly more: boolean }
	| { readonly kind: "no sub" }
	| {
			readonly kind: "a sub its field refuses"
			readonly value: "a text" | "a number" | "null" | "a boolean"
	  }
	| {
			readonly kind: "no object"
			readonly value: "a text" | "a number" | "a list" | "null" | "undefined"
	  }

type VerifyBehaviour =
	| { readonly kind: "refuses" }
	| { readonly kind: "unavailable" }
	| { readonly kind: "throws"; readonly thrown: Thrown }
	| { readonly kind: "returns"; readonly payload: Payload }

/**
 * Which role of Claiming a case opens, and whether it hands a token: `owner` reads Session, so it takes a token, and
 * `browser` reads no context, so it takes none; a case hands one or not whatever the role takes, as a JavaScript
 * caller may.
 */
type Opening =
	| { readonly role: "owner"; readonly handed: "token" | "none" }
	| { readonly role: "browser"; readonly handed: "token" | "none" }

interface TokenCase {
	readonly opening: Opening
	readonly token: string
	readonly verify: VerifyBehaviour
}

/** The opening most cases make: the owner, handed its token. */
const ownersToken: Opening = { role: "owner", handed: "token" }

const payloadGen: Gen<Payload> = oneOf<Payload>([
	(source) => ({
		kind: "a claim of sub",
		sub: source.draw(uuidValue(4)),
		more: source.draw(boolean)
	}),
	constant({ kind: "no sub" }),
	(source) => ({
		kind: "a sub its field refuses",
		value: source.draw(element(["a text", "a number", "null", "a boolean"] as const))
	}),
	(source) => ({
		kind: "no object",
		value: source.draw(element(["a text", "a number", "a list", "null", "undefined"] as const))
	})
])

const tokenCaseGen: Gen<TokenCase> = (source) => ({
	opening: source.draw(
		weighted<Opening>([
			[5, constant(ownersToken)],
			[1, constant({ role: "owner", handed: "none" })],
			[1, constant({ role: "browser", handed: "token" })],
			[1, constant({ role: "browser", handed: "none" })]
		])
	),
	token: source.draw(textGen),
	verify: source.draw(
		weighted<VerifyBehaviour>([
			[1, constant({ kind: "refuses" })],
			[1, constant({ kind: "unavailable" })],
			[
				1,
				(inner) => ({
					kind: "throws",
					thrown: inner.draw(
						element<Thrown>(["an Error", "a TypeError", "a RangeError", "an Error with a cause"])
					)
				})
			],
			[4, (inner) => ({ kind: "returns", payload: inner.draw(payloadGen) })]
		])
	)
})

/** The situations the token property must reach: each verdict of the README's stages and each throw. */
export const tokenSituations: Arr.NonEmptyReadonlyArray<TokenFeature> = [
	"a token that is no token68",
	"verify refuses",
	"verify's verifier unavailable",
	"verify throws an Error",
	"verify throws a TypeError",
	"verify throws a RangeError",
	"verify throws an Error with a cause",
	"refused a payload that is no object",
	"refused missing",
	"refused refused",
	"claims decoded",
	"no token for a role reading a context",
	"a token for a role reading none",
	"no token for a role reading none"
]

/** A token68: letters, digits and the punctuation of plainCharacters, which token68 holds. */
const token68Gen: Gen<string> = string(element(plainCharacters), { min: 1, max: 6 })

/** The owner handed a token of `token`, and a verify of `verify`. */
const tokenCaseOf =
	(token: Gen<string>, verify: Gen<VerifyBehaviour>): Gen<TokenCase> =>
	(source) => ({ opening: ownersToken, token: source.draw(token), verify: source.draw(verify) })

/** `opening`, with a token68 where it hands one, and any verify. */
const openingCase =
	(opening: Opening): Gen<TokenCase> =>
	(source) => ({
		opening,
		token: source.draw(token68Gen),
		verify: source.draw(tokenCaseGen).verify
	})

/** A verify that returns a payload of `kind`, as payloadGen draws one. */
const returning =
	(kind: Payload["kind"]): Gen<VerifyBehaviour> =>
	(source) => {
		switch (kind) {
			case "a claim of sub":
				return {
					kind: "returns",
					payload: { kind, sub: source.draw(uuidValue(4)), more: source.draw(boolean) }
				}
			case "no sub":
				return { kind: "returns", payload: { kind } }
			case "a sub its field refuses":
				return {
					kind: "returns",
					payload: {
						kind,
						value: source.draw(element(["a text", "a number", "null", "a boolean"] as const))
					}
				}
			case "no object":
				return {
					kind: "returns",
					payload: {
						kind,
						value: source.draw(
							element(["a text", "a number", "a list", "null", "undefined"] as const)
						)
					}
				}
		}
	}

/**
 * The case that reaches `feature` on every draw: a token holding a space, which token68 holds none of; else a token68
 * and the verify that reaches it: refusing, unavailable, throwing it, or returning a payload no object, without sub,
 * with a sub its field refuses, or with a claim of sub.
 */
const tokenAt = (feature: TokenFeature): Gen<TokenCase> => {
	switch (feature) {
		case "a token that is no token68":
			return tokenCaseOf(
				(source) => `${source.draw(textGen)} ${source.draw(textGen)}`,
				(source) => source.draw(tokenCaseGen).verify
			)
		case "verify refuses":
			return tokenCaseOf(token68Gen, constant({ kind: "refuses" }))
		case "verify's verifier unavailable":
			return tokenCaseOf(token68Gen, constant({ kind: "unavailable" }))
		case "verify throws an Error":
			return tokenCaseOf(token68Gen, constant({ kind: "throws", thrown: "an Error" }))
		case "verify throws a TypeError":
			return tokenCaseOf(token68Gen, constant({ kind: "throws", thrown: "a TypeError" }))
		case "verify throws a RangeError":
			return tokenCaseOf(token68Gen, constant({ kind: "throws", thrown: "a RangeError" }))
		case "verify throws an Error with a cause":
			return tokenCaseOf(token68Gen, constant({ kind: "throws", thrown: "an Error with a cause" }))
		case "refused a payload that is no object":
			return tokenCaseOf(token68Gen, returning("no object"))
		case "refused missing":
			return tokenCaseOf(token68Gen, returning("no sub"))
		case "refused refused":
			return tokenCaseOf(token68Gen, returning("a sub its field refuses"))
		case "claims decoded":
			return tokenCaseOf(token68Gen, returning("a claim of sub"))
		case "no token for a role reading a context":
			return openingCase({ role: "owner", handed: "none" })
		case "a token for a role reading none":
			return openingCase({ role: "browser", handed: "token" })
		case "no token for a role reading none":
			return openingCase({ role: "browser", handed: "none" })
	}
}

/** A valid config over the network and a token case, aimed at each situation (tokenAt). */
export const tokenSpace = steeredAtList(
	(source) => [source.draw(networkDrawnGen), source.draw(tokenCaseGen)] as const,
	Arr.map(tokenSituations, (feature) => {
		const at = tokenAt(feature)
		return [
			feature,
			(source: Parameters<Gen<TokenCase>>[0]) =>
				[source.draw(networkDrawnGen), source.draw(at)] as const
		] as const
	})
)

/** The error a verify that throws throws. */
export const thrownValue = (thrown: Thrown): Error => {
	switch (thrown) {
		case "an Error":
			return new Error("the verifier's own failure")
		case "a TypeError":
			return new TypeError("the verifier read the token as something it is not")
		case "a RangeError":
			return new RangeError("the verifier's clock is out of range")
		case "an Error with a cause":
			return new Error("the verifier's key could not be fetched", { cause: { status: 503 } })
	}
}

/** The payload a verify returns. */
export const payloadValue = (payload: Payload): unknown => {
	switch (payload.kind) {
		case "a claim of sub":
			return payload.more ? { sub: payload.sub, exp: 1, other: "claim" } : { sub: payload.sub }
		case "no sub":
			return { subject: "user_1" }
		case "a sub its field refuses":
			switch (payload.value) {
				case "a text":
					return { sub: "user_1" }
				case "a number":
					return { sub: 7 }
				case "null":
					return { sub: null }
				case "a boolean":
					return { sub: true }
			}
		case "no object":
			switch (payload.value) {
				case "a text":
					return "sub"
				case "a number":
					return 7
				case "a list":
					return [{ sub: "00000000-0000-4000-8000-000000000001" }]
				case "null":
					return null
				case "undefined":
					return undefined
			}
	}
}

/** What the README's stages say a case's Db.open meets. */
type TokenVerdict =
	| { readonly kind: "TokenMalformed" }
	| { readonly kind: "TokenRefused" }
	| { readonly kind: "VerifierUnavailable" }
	| { readonly kind: "PayloadRefused" }
	| {
			readonly kind: "ClaimRefused"
			readonly fault: Exclude<ClaimRefused["fault"], { readonly kind: "notAnObject" }>
	  }
	| { readonly kind: "TokenUnmatched"; readonly fault: TokenMismatch }
	| { readonly kind: "opened" }

/** The characters RFC 7235's token68 holds before its `=` padding, as the RFC's ABNF lists them. */
const token68Characters: ReadonlySet<string> = new Set([
	...Str.split("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789", ""),
	"-",
	".",
	"_",
	"~",
	"+",
	"/"
])

/** Whether `text` is RFC 7235's token68: 1*( ALPHA / DIGIT / "-" / "." / "_" / "~" / "+" / "/" ) *"=". */
const isToken68 = (text: string): boolean => {
	const characters = Str.split(text, "")
	const padded = Arr.findFirstIndex(characters, (c) => c === "=")
	const body = Option.getOrElse(padded, () => characters.length)
	return (
		body > 0 &&
		Arr.every(Arr.take(characters, body), (c) => token68Characters.has(c)) &&
		Arr.every(Arr.drop(characters, body), (c) => c === "=")
	)
}

export const tokenVerdict = (c: TokenCase): TokenVerdict => {
	const { role, handed } = c.opening
	if (handed === "token" && !isToken68(c.token)) {
		return { kind: "TokenMalformed" }
	}
	if (role === "owner" && handed === "none") {
		return { kind: "TokenUnmatched", fault: "absent" }
	}
	if (role === "browser") {
		return handed === "token" ? { kind: "TokenUnmatched", fault: "unread" } : { kind: "opened" }
	}
	const verify = c.verify
	switch (verify.kind) {
		case "refuses":
		case "throws":
			return { kind: "TokenRefused" }
		case "unavailable":
			return { kind: "VerifierUnavailable" }
		case "returns": {
			const payload = verify.payload
			switch (payload.kind) {
				case "a claim of sub":
					return { kind: "opened" }
				case "no sub":
					return { kind: "ClaimRefused", fault: { kind: "missing", field: "sub" } }
				case "a sub its field refuses":
					return {
						kind: "ClaimRefused",
						fault: {
							kind: "refused",
							field: "sub",
							fault: payload.value === "null" ? "nullValue" : "uuidSyntax"
						}
					}
				case "no object":
					return { kind: "PayloadRefused" }
			}
		}
	}
}

export type TokenFeature =
	| "a token that is no token68"
	| "verify refuses"
	| "verify's verifier unavailable"
	| `verify throws ${Thrown}`
	| `refused ${Exclude<ClaimRefused["fault"], { readonly kind: "notAnObject" }>["kind"]}`
	| "refused a payload that is no object"
	| "claims decoded"
	| "no token for a role reading a context"
	| "a token for a role reading none"
	| "no token for a role reading none"
