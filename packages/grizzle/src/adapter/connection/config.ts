import { createSecureContext, type SecureContext } from "node:tls"
import * as Arr from "effect/Array"
import * as Brand from "effect/Brand"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Rec from "effect/Record"
import * as Result from "effect/Result"
import * as Str from "effect/String"
import { tlsPolicy } from "#adapter/connection/tls-policy.ts"
import { readHost, toResult } from "#adapter/engine.ts"
import type { SettingFault, SettingRule } from "#adapter/errors/failures.ts"
import type { LoginSignIn, MigrationConnectionConfig } from "#adapter/types/config.ts"
import type { PgDriver, PgSocket, PgWebSocket } from "#adapter/types/driver.ts"
import type {
	ClosingPool,
	ConnectionCredential,
	DbConnection,
	DirectTlsTransport,
	PoolBounds,
	RoleSecret,
	Routing,
	Transport,
	WebSocketTransport
} from "#adapter/types/layer.ts"
import {
	type CallerObject,
	type CallerRecord,
	roleInSpace,
	prefixedSpaceOf,
	type RoleSpace,
	readCaller
} from "#compiler/plan/runtime.ts"

/**
 * The least delay a Node timer waits: an SSE heartbeat's tick is a Node timer, and grizzle admits a heartbeatMs from
 * it.
 *
 * @limitKind published
 * @owner Node.js 26.13.0 timers
 * @unit milliseconds
 * @scope an HttpConfig's heartbeatMs, the delay of a Node timer
 * @constraint protocol constant
 * @source https://nodejs.org/docs/v26.13.0/api/timers.html#settimeoutcallback-delay-args
 * @quote When `delay` is larger than `2147483647` or less than `1` or `NaN`, the `delay` will be set to `1`.
 * @verified 2026-11-05
 */
export const timerMinMs = 1

/**
 * The longest delay a Node timer keeps: an SSE heartbeat's tick is a Node timer, and one longer is set to 1, so it
 * fires at once.
 *
 * @limitKind published
 * @owner Node.js 26.13.0 timers
 * @unit milliseconds
 * @scope an HttpConfig's heartbeatMs, the delay of a Node timer
 * @constraint protocol constant
 * @source https://nodejs.org/docs/v26.13.0/api/timers.html#settimeoutcallback-delay-args
 * @quote When `delay` is larger than `2147483647` or less than `1` or `NaN`, the `delay` will be set to `1`.
 * @verified 2026-11-05
 */
export const timerMaxMs = 2_147_483_647

/**
 * The largest port number: TCP's, the transport a connection's socket runs over, whose port numbers are 16 bits, the
 * Dynamic Ports ending the range.
 *
 * @limitKind published
 * @owner the IETF's transport port number registries (RFC 6335)
 * @unit port numbers
 * @scope the port of one connection's host
 * @constraint protocol constant
 * @source https://www.rfc-editor.org/rfc/rfc6335.html#section-6
 * @quote the Dynamic Ports, also known as the Private or Ephemeral Ports, from 49152-65535 (never assigned)
 * @verified 2026-11-05
 */
const portMax = 65_535

/**
 * A connection block, parsed once where it is given: the DbConfig DbLayer.make takes, and the migration connection
 * grizzle.config.ts types (cli/connection.ts). Its type says what a block holds, and a block written in JavaScript is
 * checked all the same; the rules no type states (a driver whose Client, Pool and DatabaseError are classes, a
 * transport of one of the three kinds holding exactly its own kind's settings, a nonempty network host that is no path, a
 * socket directory that is an absolute path, a WebSocket URL that is `wss:` and holds no user name, password or
 * fragment, a nonempty servername and database, a port from 1 to 65535, a nonempty CA bundle of PEM texts, a network
 * transport's credential of one of its two kinds holding exactly its own secret, a function, a migration connection's
 * nonempty role) hold for every caller, and the parsed transport's type carries the host's, the
 * directory's, the URL's and the bundle's, and the credential of its kind (ParsedTransport). The parsed block is required throughout: a session and a
 * pool connect only with one (wire/session.ts). No refusal quotes a secret.
 *
 * What a block holds besides its connection: its own settings' keys (`settings`), and what the parse of the block
 * returns of them beside the connection, `E`, read off the block's plain data where its connection's settings are read
 * (`parse`), or the setting it refuses and the rule it breaks (SettingFault).
 */
export interface BlockSettings<E> {
	readonly settings: ReadonlyArray<string>
	readonly parse: (plain: CallerRecord, where: SettingPath) => Result.Result<E, SettingFault>
}

/** Where a setting sits, its path from its block: `["DbConfig", "transport", "port"]`. */
export type SettingPath = SettingFault["setting"]

/** The fault of the setting `key` of `where`, which breaks `rule`. */
export const faultAt = (where: SettingPath, key: string, rule: SettingRule): SettingFault => ({
	setting: [...where, key],
	rule
})

/**
 * A migration connection's: its login role, a nonempty string, which the parse returns beside the connection, and its
 * logins' sign-in, a typed setting the block's read leaves unread (typedSettings), read once off the typed block by
 * parseMigrationConnection.
 */
const roleSettings: BlockSettings<{ readonly role: string }> = {
	settings: ["role", "signIn"],
	parse: (plain, where) => {
		const { role } = plain
		return typeof role === "string" && role !== ""
			? Result.succeed({ role })
			: Result.fail(faultAt(where, "role", { kind: "nonemptyText" }))
	}
}

/**
 * Whether `value` is a login sign-in: a function, which migrate calls with a login's role and whose result it parses
 * as the Effect of a SignIn (adapter/migrate/sign-in.ts), so every function a caller passes is one, as a closing pool's
 * `attach` is (isAttach).
 */
const isLoginSignIn = (value: unknown): value is LoginSignIn => Predicate.isFunction(value)

/**
 * Where the migration identity connects, parsed (parseMigrationConnection): where it connects and as whom, and how each
 * login of its installation signs in. The command line reads it from its configuration.
 */
export interface MigrationConnection extends ParsedConnection {
	readonly role: string
	readonly signIn: LoginSignIn
}

/**
 * The migration connection `block`, parsed as every connection block is (parseConnection) with its role, and its
 * `signIn` read once off the block, its own data property alone, so neither a getter nor an inherited value is read: a
 * function (isLoginSignIn), or the setting refused. No refusal quotes a password.
 */
export const parseMigrationConnection = (
	block: MigrationConnectionConfig,
	where: SettingPath
): Result.Result<MigrationConnection, SettingFault> =>
	Result.flatMap(parseConnection(block, where, roleSettings), (parsed) => {
		const refused = faultAt(where, "signIn", { kind: "function" })
		return readHost(refused, () => {
			const given: unknown = Object.getOwnPropertyDescriptor(block, "signIn")?.value
			return isLoginSignIn(given)
				? Result.succeed({ ...parsed, signIn: given })
				: Result.fail(refused)
		})
	})

/**
 * A served DbConfig's: its served login, pool bounds and verify. The parse returns the pool bounds, read once with the
 * connection's settings (parsePool), a closing pool's `attach` among them; the served login and verify are read off the
 * typed config by the layer (pool/served.ts).
 */
export const servedLoginSettings: BlockSettings<{ readonly pool: PoolBounds }> = {
	settings: ["login", "pool", "verify"],
	parse: (plain, where) => {
		const { pool } = plain
		return Result.map(parsePool(pool, [...where, "pool"]), (bounds) => ({ pool: bounds }))
	}
}

/** LiveSource.layer's: the served login whose file carries its installation's live source, which the layer reads. */
export const liveSourceSettings: BlockSettings<Readonly<Record<string, never>>> = {
	settings: ["login"],
	parse: () => Result.succeed({})
}

/**
 * The settings the block's read leaves unread, each read once off the typed block instead: the driver, a module whose
 * members may be getters; the transport, read by its own read (readTransport), whose
 * `open`, a network transport's or a WebSocket's, is the caller's function; and a DbConfig's login value and its
 * verify, which the layer reads (pool/served.ts); and a migration connection's signIn (parseMigrationConnection).
 */
const typedSettings: ReadonlySet<string> = new Set([
	"driver",
	"transport",
	"login",
	"verify",
	"signIn"
])

/**
 * The transport settings its read leaves unread, read once off the typed transport: `open`, a network transport's or a
 * WebSocket's function, the caller's; and a network transport's credential, which holds the caller's secret function.
 */
const typedTransportSettings: ReadonlySet<string> = new Set(["open", "credential"])

/** A connection block's own settings, every block's beside its extras' (BlockSettings). */
export const connectionSettings = ["driver", "transport", "database", "roleSpace"] as const

/**
 * A transport's settings, by its kind: each kind admits exactly its own, so a setting of the other kind's, a CA beside a
 * Unix socket or a directory beside a network host, is no setting of it. Every kind a Transport has is here, by its
 * type.
 */
export const transportSettings = {
	directTls: ["kind", "host", "port", "open", "ca", "servername", "credential", "routing"],
	unixSocket: ["kind", "directory", "port"],
	webSocket: ["kind", "url", "open"]
} as const satisfies {
	readonly [K in Transport["kind"]]: ReadonlyArray<keyof Extract<Transport, { readonly kind: K }>>
}

/**
 * A pool's settings, by its kind (types/layer.ts PoolBounds): each kind admits exactly its own, so an `attach` beside a
 * kept pool is no setting of it. Every kind a PoolBounds has is here, by its type.
 */
export const poolSettings = {
	kept: ["kind", "instances"],
	closing: ["kind", "attach", "idleSessionTimeout"]
} as const satisfies {
	readonly [K in PoolBounds["kind"]]: ReadonlyArray<keyof Extract<PoolBounds, { readonly kind: K }>>
}

/**
 * A host a socket reaches over the network, as the parse admits it (parseTransport): a name or an IP address, nonempty,
 * and never a path. node-postgres reads a host that starts with / as the directory of a Unix socket, which it connects
 * by path alone, and PostgreSQL offers TLS over no Unix socket, so a directTls transport never has one: a Unix socket
 * is the unixSocket transport's.
 */
type NetworkHost = string & Brand.Brand<"NetworkHost">
const networkHost = Brand.nominal<NetworkHost>()

/**
 * The directory a server's Unix socket is in, as the parse admits it (parseTransport): an absolute path, which
 * node-postgres reads as a socket's directory, the host it connects to by path, and holding no NUL, which no path
 * holds.
 */
type SocketDirectory = string & Brand.Brand<"SocketDirectory">
const socketDirectory = Brand.nominal<SocketDirectory>()

/**
 * A WebSocket's URL, as the parse admits it (parseWebSocket): a URL the WHATWG parser reads, its scheme `wss:`, so the
 * WebSocket's connection is TLS, holding no user name or password, which a URL would carry in the clear to whatever
 * reads it, and no fragment, which a WebSocket's URL may not hold; the parser's serialization of it.
 */
type WebSocketUrl = string & Brand.Brand<"WebSocketUrl">
const webSocketUrl = Brand.nominal<WebSocketUrl>()

/**
 * A branch id, as the parse admits it (parseRouting): lowercase ASCII letters and digits, nonempty (types/layer.ts
 * Routing), so `<role>.<branch>` holds the branch after its last period and the role before it.
 */
type BranchId = string & Brand.Brand<"BranchId">
const branchId = Brand.nominal<BranchId>()

/** A network transport's routing as the parse admits it (parseRouting): a branch's id a BranchId. */
export type ParsedRouting =
	| { readonly kind: "direct" }
	| { readonly kind: "branch"; readonly branch: BranchId }

/** PEM certificate text, as the parse admits it (caBundle): more than whitespace, which no certificate is. */
type PemText = string & Brand.Brand<"PemText">
const pemText = Brand.nominal<PemText>()

/**
 * A transport as the parse admits it (parseTransport), the one a connection reaches its server through, with the
 * credential the connection signs in with over it: a network connection's TLS and its password or bearer token
 * (ParsedDirectTls, its ConnectionCredential); a Unix socket, over which the server authenticates the operating-system account the kernel names,
 * with none (ParsedUnixSocket); or a WebSocket, whose far end admits the caller, with none (ParsedWebSocket). So no
 * parsed connection holds a credential beside a Unix socket or a WebSocket. Only the parse makes one.
 */
export type ParsedTransport = ParsedDirectTls | ParsedUnixSocket | ParsedWebSocket

/**
 * A network credential's settings, by its kind (types/layer.ts ConnectionCredential): each kind admits exactly its own,
 * a password's `password` and a bearer token's `token`. Every kind a ConnectionCredential has is here, by its type.
 */
const credentialSettings = {
	password: ["kind", "password"],
	bearer: ["kind", "token"]
} as const satisfies {
	readonly [K in ConnectionCredential["kind"]]: ReadonlyArray<
		keyof Extract<ConnectionCredential, { readonly kind: K }>
	>
}

/**
 * A network transport as the parse admits it: its host a network host, its port from 1 to 65535, the caller's `open`,
 * its CA bundle a nonempty list of PEM texts, so a certificate always has an authority to chain to, the bundle parsed
 * once into the trust store every connection's TLS verifies against (`authority`), its servername nonempty, and the
 * credential it signs in with once TLS is up.
 */
export interface ParsedDirectTls {
	readonly kind: "directTls"
	readonly host: NetworkHost
	readonly port: number
	readonly open: () => PgSocket
	readonly ca: Arr.NonEmptyReadonlyArray<PemText>
	/**
	 * The CA bundle as TLS reads it, `ca` parsed once, where the transport is: each session's and each CancelRequest's
	 * connection verifies against it, so no connection parses the bundle again. It holds the bundle's certificates and
	 * none of Node's own roots.
	 */
	readonly authority: SecureContext
	readonly servername: string
	readonly credential: ConnectionCredential
	readonly routing: ParsedRouting
}

/**
 * A Unix socket transport as the parse admits it: its directory an absolute path, and its port from 1 to 65535, which
 * names the socket file in it. It holds no credential.
 */
export interface ParsedUnixSocket {
	readonly kind: "unixSocket"
	readonly directory: SocketDirectory
	readonly port: number
}

/**
 * A WebSocket transport as the parse admits it: its URL `wss:`, holding no user name, password or fragment, and the
 * caller's `open` (types/layer.ts WebSocketTransport).
 */
export interface ParsedWebSocket {
	readonly kind: "webSocket"
	readonly url: WebSocketUrl
	readonly open: (url: string) => PgWebSocket
}

/**
 * A block's destination and credentials, its transport's (ParsedTransport), as its driver connects them, and the role
 * space of the installation in its database (parseRoleSpace).
 */
export interface ParsedConnection {
	readonly driver: PgDriver
	readonly transport: ParsedTransport
	readonly database: string
	readonly roles: RoleSpace
}

/** Whether `v` is a safe integer from `least` to `most`. */
const integerIn = (v: number, least: number, most: number): boolean =>
	Number.isSafeInteger(v) && v >= least && v <= most

/**
 * The longest idle_session_timeout a closing pool's sessions start with (types/layer.ts ClosingPool
 * `idleSessionTimeout`): PostgreSQL holds it as an int of milliseconds; a DbConfig's pool past it is refused at its
 * parse (parsePool).
 *
 * @limitKind published
 * @owner PostgreSQL 19.0's idle_session_timeout setting
 * @unit milliseconds
 * @scope the idle_session_timeout of each session of one closing pool
 * @constraint hard quota
 * @source https://github.com/postgres/postgres/blob/REL_19_0/src/backend/utils/misc/guc_parameters.dat#L1322
 * @quote max => 'INT_MAX',
 * @verified 2026-12-13
 */
const mostIdleSessionTimeout = 2_147_483_647

/** Whether `v` is a timer's delay: an integer number of milliseconds from 1 to the longest a timer keeps. */
export const timerDelay = (v: number): boolean => integerIn(v, timerMinMs, timerMaxMs)

/** The rule a timer's delay keeps. */
export const timerRule: SettingRule = {
	kind: "integer",
	least: timerMinMs,
	most: timerMaxMs,
	unit: "milliseconds"
}

/** The fault of the first of `keys` that is no setting of `where`, or none. */
const unknownKey = (
	keys: ReadonlyArray<string>,
	allowed: ReadonlyArray<string>,
	where: SettingPath
): Option.Option<SettingFault> =>
	Option.map(
		Arr.findFirst(keys, (k) => !allowed.includes(k)),
		(unknown) => faultAt(where, unknown, { kind: "known", settings: allowed })
	)

/** `text` as PEM certificate text: a text of more than whitespace; none for anything else. */
const pemTextOf = (text: unknown): Option.Option<PemText> =>
	typeof text === "string" && Str.trim(text) !== "" ? Option.some(pemText(text)) : Option.none()

/**
 * A block's transport.ca, read as the bundle TLS is handed: one PEM text, the bundle of it alone, or a nonempty list of
 * PEM texts, copied out of the caller's list so a later change to it reaches no connection; none for anything else.
 */
const caBundle = (setting: unknown): Option.Option<Arr.NonEmptyReadonlyArray<PemText>> => {
	if (!Arr.isArray(setting)) {
		return Option.map(pemTextOf(setting), (text) => Arr.of(text))
	}
	const texts: Array<PemText> = []
	for (const text of setting) {
		const pem = pemTextOf(text)
		if (Option.isNone(pem)) {
			return Option.none()
		}
		texts.push(pem.value)
	}
	return Arr.isArrayNonEmpty(texts) ? Option.some(texts) : Option.none()
}

/**
 * The driver a block names, its four members each read once: the classes grizzle builds sessions, pools, the queries of
 * its flights and its reading of an ErrorResponse from. A module, `import pg from "pg"` or `import * as pg from "pg"`,
 * is read only for these, so a getter of another member (pg's `native`) never runs.
 */
const driverOf = (given: PgDriver): Option.Option<PgDriver> => {
	const passed: unknown = given
	if (typeof passed !== "object" || passed === null) {
		return Option.none()
	}
	const { Client, Pool, Query, DatabaseError } = given
	const members: ReadonlyArray<unknown> = [Client, Pool, Query, DatabaseError]
	return Arr.every(members, (member) => typeof member === "function")
		? Option.some({ Client, Pool, Query, DatabaseError })
		: Option.none()
}

/**
 * The caller's `open` of a typed transport, by the kind the transport names: a network transport's, which makes a
 * socket, or a WebSocket's, which makes a WebSocket to a URL.
 */
type Opener =
	| { readonly kind: "socket"; readonly open: DirectTlsTransport["open"] }
	| { readonly kind: "webSocket"; readonly open: WebSocketTransport["open"] }
	| { readonly kind: "none" }

const noOpener: Opener = { kind: "none" }

/**
 * A block's transport as its one read leaves it (readTransport): the copy of its settings, every own key among them,
 * the caller's `open` where the typed transport holds one, read once off it, a network transport's or a WebSocket's,
 * or none, and a network transport's credential, read once off it where it is the transport's own (credentialOf).
 */
interface TransportRead {
	readonly setting: CallerObject
	readonly opener: Opener
	readonly credential: CredentialRead
}

/**
 * A network transport's credential as its one read finds it: left out, read as its kind and its secret where the
 * secret is a function, which the credential stage calls with the role it signs in as, or given as anything else a
 * JavaScript caller passes, the setting it refuses.
 */
type CredentialRead =
	| { readonly kind: "absent" }
	| { readonly kind: "read"; readonly credential: ConnectionCredential }
	| { readonly kind: "refused"; readonly fault: SettingFault }

/** Whether `value` is a credential's secret: a function, which the credential stage calls with a role. */
const isRoleSecret = (value: unknown): value is RoleSecret => Predicate.isFunction(value)

/**
 * The credential of a typed transport, where it is the transport's own (`own`, its read's) and the transport a network
 * one: read once off it, a plain object of exactly its kind's settings (credentialSettings), its secret a function,
 * so the function keeps the channels its type states; anything else is refused at `credential`, at its kind or at its
 * secret. A Unix socket's or a WebSocket's holds none, and its read leaves `credential` to the roster, which knows no
 * such setting of those kinds.
 */
const credentialOf = (
	typed: Transport,
	own: ReadonlyArray<string>,
	where: SettingPath
): CredentialRead => {
	if (typed.kind !== "directTls" || !own.includes("credential")) {
		return { kind: "absent" }
	}
	const at: SettingPath = [...where, "credential"]
	const given: unknown = Object.getOwnPropertyDescriptor(typed, "credential")?.value
	if (!Predicate.isObject(given)) {
		return { kind: "refused", fault: { setting: at, rule: { kind: "object", settings: ["kind"] } } }
	}
	const { kind } = given
	switch (kind) {
		case "password":
		case "bearer": {
			const key = kind === "password" ? "password" : "token"
			const secret: unknown = Object.getOwnPropertyDescriptor(given, key)?.value
			if (!isRoleSecret(secret)) {
				return { kind: "refused", fault: faultAt(at, key, { kind: "secret" }) }
			}
			const extra = unknownKey(Rec.keys(given), credentialSettings[kind], at)
			if (Option.isSome(extra)) {
				return { kind: "refused", fault: extra.value }
			}
			return {
				kind: "read",
				credential: kind === "password" ? { kind, password: secret } : { kind, token: secret }
			}
		}
		default:
			return { kind: "refused", fault: faultAt(at, "kind", { kind: "credentialKind" }) }
	}
}

/**
 * The caller's `open` of `typed`, by the kind it names, where it is among the transport's own keys (`own`, its read's);
 * none for a kind that holds none, or a transport without one.
 */
const openerOf = (typed: Transport, own: ReadonlyArray<string>): Opener => {
	switch (typed.kind) {
		case "directTls":
			return own.includes("open") ? { kind: "socket", open: typed.open } : noOpener
		case "webSocket":
			return own.includes("open") ? { kind: "webSocket", open: typed.open } : noOpener
		case "unixSocket":
			return noOpener
	}
}

/**
 * A block's transport, read once off the typed block: its settings copied but `open`, which is read once off the typed
 * transport where it holds one; none for a value that is no object, and refused when its reading throws or meets a
 * getter or a setter.
 */
const readTransport = (
	typed: Transport,
	where: SettingPath
): Result.Result<Option.Option<TransportRead>, undefined> => {
	const passed: unknown = typed
	if (!Predicate.isObject(passed)) {
		return Result.succeed(Option.none())
	}
	const read = readCaller(passed, typedTransportSettings)
	return read.ok
		? Result.succeed(
				Option.some({
					setting: read.value,
					opener: openerOf(typed, read.value.keys),
					credential: credentialOf(typed, read.value.keys, where)
				})
			)
		: Result.fail(undefined)
}

/** The port of a transport at `where`: an integer from 1 to 65535, or refused. */
const parsePort = (port: unknown, where: SettingPath): Result.Result<number, SettingFault> =>
	typeof port === "number" && integerIn(port, 1, portMax)
		? Result.succeed(port)
		: Result.fail(
				faultAt(where, "port", { kind: "integer", least: 1, most: portMax, unit: "port" })
			)

/**
 * A block's transport as its read left it (readTransport): its kind read first, and then exactly its kind's settings
 * (transportSettings), each parsed, or the setting it refuses, a setting of the other kind's refused as no setting of
 * it.
 */
const parseTransport = (
	read: TransportRead,
	where: SettingPath
): Result.Result<ParsedTransport, SettingFault> => {
	const { kind } = read.setting.data
	switch (kind) {
		case "directTls":
			return parseNetwork(read, where)
		case "unixSocket":
			return parseUnixSocket(read, where)
		case "webSocket":
			return parseWebSocket(read, where)
		default:
			return Result.fail(faultAt(where, "kind", { kind: "transportKind" }))
	}
}

/**
 * A network transport's credential as its read found it (CredentialRead): the one it signs in with, or refused, at
 * `credential` where it gives none.
 */
const signedIn = (
	read: CredentialRead,
	where: SettingPath
): Result.Result<ConnectionCredential, SettingFault> => {
	switch (read.kind) {
		case "read":
			return Result.succeed(read.credential)
		case "refused":
			return Result.fail(read.fault)
		case "absent":
			return Result.fail(faultAt(where, "credential", { kind: "object", settings: ["kind"] }))
	}
}

/** A network transport's settings as its read left them: its host minted a network host and its CA a bundle of PEM
 * texts, or the setting it refuses. */
const parseNetwork = (
	read: TransportRead,
	where: SettingPath
): Result.Result<ParsedTransport, SettingFault> => {
	const extra = unknownKey(read.setting.keys, transportSettings.directTls, where)
	if (Option.isSome(extra)) {
		return Result.fail(extra.value)
	}
	const {
		host,
		port: portSetting,
		ca: caSetting,
		servername,
		routing: routingSetting
	} = read.setting.data
	const open = read.opener.kind === "socket" ? read.opener.open : undefined
	if (typeof host !== "string" || host === "") {
		return Result.fail(faultAt(where, "host", { kind: "nonemptyText" }))
	}
	if (Str.startsWith("/")(host)) {
		return Result.fail(faultAt(where, "host", { kind: "networkHost" }))
	}
	const port = parsePort(portSetting, where)
	if (Result.isFailure(port)) {
		return Result.fail(port.failure)
	}
	if (typeof open !== "function") {
		return Result.fail(faultAt(where, "open", { kind: "socketOpener" }))
	}
	const ca = caBundle(caSetting)
	if (Option.isNone(ca)) {
		return Result.fail(faultAt(where, "ca", { kind: "certificates" }))
	}
	if (typeof servername !== "string" || servername === "") {
		return Result.fail(faultAt(where, "servername", { kind: "nonemptyText" }))
	}
	const credential = signedIn(read.credential, where)
	if (Result.isFailure(credential)) {
		return Result.fail(credential.failure)
	}
	const routing = parseRouting(routingSetting, where)
	if (Result.isFailure(routing)) {
		return Result.fail(routing.failure)
	}
	const bundle = ca.value
	return Result.map(
		readHost(faultAt(where, "ca", { kind: "readableCertificates" }), () =>
			Result.succeed(createSecureContext({ ...tlsPolicy, ca: [...bundle] }))
		),
		(authority): ParsedTransport => ({
			kind: "directTls",
			host: networkHost(host),
			port: port.success,
			open,
			ca: bundle,
			authority,
			servername,
			credential: credential.success,
			routing: routing.success
		})
	)
}

/**
 * A routing's settings, by its kind (types/layer.ts Routing): a direct routing's none beside the kind, a branch's
 * `branch`. Every kind a Routing has is here, by its type.
 */
const routingSettings = {
	direct: ["kind"],
	branch: ["kind", "branch"]
} as const satisfies {
	readonly [K in Routing["kind"]]: ReadonlyArray<keyof Extract<Routing, { readonly kind: K }>>
}

/** A direct routing: the startup packet names the role itself. */
const direct: ParsedRouting = Object.freeze({ kind: "direct" })

/** The code units of a branch id, as one-unit texts compare: the ASCII digits and small letters. */
const branchUnits = [
	{ least: "0", most: "9" },
	{ least: "a", most: "z" }
] as const

/**
 * Whether `text` is a branch id: nonempty, each code unit a lowercase ASCII letter or digit (types/layer.ts Routing).
 * Str.split splits the empty text into one empty unit, which no range holds, so the empty text is none.
 */
const isBranchId = (text: string): boolean =>
	Arr.every(Str.split("")(text), (unit) =>
		Arr.some(branchUnits, (range) => unit >= range.least && unit <= range.most)
	)

/**
 * A network transport's routing, `setting` as its plain data holds it: its kind read first, then exactly its kind's
 * settings (routingSettings), a branch's id of lowercase ASCII letters and digits, nonempty; or the setting it refuses
 * and the rule it breaks.
 */
export const parseRouting = (
	setting: unknown,
	where: SettingPath
): Result.Result<ParsedRouting, SettingFault> => {
	const at: SettingPath = [...where, "routing"]
	if (!Predicate.isObject(setting)) {
		return Result.fail({ setting: at, rule: { kind: "object", settings: ["kind"] } })
	}
	const { kind } = setting
	switch (kind) {
		case "direct":
			return Option.match(unknownKey(Rec.keys(setting), routingSettings.direct, at), {
				onNone: () => Result.succeed(direct),
				onSome: Result.fail
			})
		case "branch": {
			const extra = unknownKey(Rec.keys(setting), routingSettings.branch, at)
			if (Option.isSome(extra)) {
				return Result.fail(extra.value)
			}
			const { branch } = setting
			return typeof branch === "string" && isBranchId(branch)
				? Result.succeed({ kind: "branch", branch: branchId(branch) })
				: Result.fail(faultAt(at, "branch", { kind: "branchId" }))
		}
		default:
			return Result.fail(faultAt(at, "kind", { kind: "routingKind" }))
	}
}

/** A Unix socket transport's settings as its read left them: its directory minted a socket directory, or the setting
 * it refuses. */
const parseUnixSocket = (
	read: TransportRead,
	where: SettingPath
): Result.Result<ParsedTransport, SettingFault> => {
	const extra = unknownKey(read.setting.keys, transportSettings.unixSocket, where)
	if (Option.isSome(extra)) {
		return Result.fail(extra.value)
	}
	const { directory, port: portSetting } = read.setting.data
	if (
		typeof directory !== "string" ||
		!Str.startsWith("/")(directory) ||
		Str.includes("\0")(directory)
	) {
		return Result.fail(faultAt(where, "directory", { kind: "socketDirectory" }))
	}
	return Result.map(parsePort(portSetting, where), (port): ParsedTransport => ({
		kind: "unixSocket",
		directory: socketDirectory(directory),
		port
	}))
}

/**
 * A WebSocket transport's settings as its read left them: its URL minted a WebSocket URL, the WHATWG parser's
 * serialization of it, or the setting it refuses.
 */
const parseWebSocket = (
	read: TransportRead,
	where: SettingPath
): Result.Result<ParsedTransport, SettingFault> => {
	const extra = unknownKey(read.setting.keys, transportSettings.webSocket, where)
	if (Option.isSome(extra)) {
		return Result.fail(extra.value)
	}
	const { url } = read.setting.data
	const parsed = typeof url === "string" ? URL.parse(url) : null
	if (
		typeof url !== "string" ||
		parsed?.protocol !== "wss:" ||
		parsed.username !== "" ||
		parsed.password !== "" ||
		Str.includes("#")(url)
	) {
		return Result.fail(faultAt(where, "url", { kind: "webSocketUrl" }))
	}
	const open = read.opener.kind === "webSocket" ? read.opener.open : undefined
	return typeof open === "function"
		? Result.succeed({ kind: "webSocket", url: webSocketUrl(parsed.href), open })
		: Result.fail(faultAt(where, "open", { kind: "webSocketOpener" }))
}

/**
 * The block at `where`, which holds `extras` besides its connection: parsed, with what `extras` parses of it, or the
 * setting it refuses and the rule it breaks.
 *
 * A DbConfig's login value and verify are the layer's to read (pool/served.ts), never plain data.
 */
export const parseConnection = <E>(
	block: DbConnection,
	where: SettingPath,
	extras: BlockSettings<E>
): Result.Result<ParsedConnection & E, SettingFault> => {
	const value: unknown = block
	const settings = [...connectionSettings, ...extras.settings]
	if (!Predicate.isObject(value)) {
		return Result.fail({ setting: where, rule: { kind: "object", settings } })
	}
	/**
	 * The caller's block, read once at the boundary (core/host.ts readCaller): each own setting once. The driver's
	 * classes are read off the typed block's own driver, once each, and so is its own transport, whose read copies its
	 * settings but the caller's `open` and a network transport's credential, whose secret is read off the typed
	 * credential where it is its own so the function keeps the channels its type states, kept opaque: the credential
	 * stage calls it with its role and runs what it returns (readTransport). A setting the block only inherits is none
	 * of its own. Every other setting is plain data, copied as the read finds it, and every later read is of the copy,
	 * never of the caller's block.
	 */
	const unreadable: SettingFault = { setting: where, rule: { kind: "data" } }
	const read = readHost(unreadable, () => {
		const own = readCaller(value, typedSettings)
		if (!own.ok) {
			return Result.fail(unreadable)
		}
		const keys = own.value.keys
		const driver = keys.includes("driver") ? driverOf(block.driver) : Option.none()
		const transport = keys.includes("transport")
			? readTransport(block.transport, [...where, "transport"])
			: Result.succeed(Option.none<TransportRead>())
		if (Result.isFailure(transport)) {
			return Result.fail(unreadable)
		}
		return Result.succeed({
			keys,
			plain: own.value.data,
			driver,
			transport: transport.success
		})
	})
	if (Result.isFailure(read)) {
		return Result.fail(read.failure)
	}
	const { keys, plain, driver, transport: transportRead } = read.success
	const extra = unknownKey(keys, settings, where)
	if (Option.isSome(extra)) {
		return Result.fail(extra.value)
	}
	if (Option.isNone(driver)) {
		return Result.fail(faultAt(where, "driver", { kind: "driver" }))
	}
	const { database, roleSpace } = plain
	if (Option.isNone(transportRead)) {
		return Result.fail(faultAt(where, "transport", { kind: "object", settings: ["kind"] }))
	}
	const transport = parseTransport(transportRead.value, [...where, "transport"])
	if (Result.isFailure(transport)) {
		return Result.fail(transport.failure)
	}
	if (typeof database !== "string" || database === "") {
		return Result.fail(faultAt(where, "database", { kind: "nonemptyText" }))
	}
	const roles = parseRoleSpace(roleSpace, where)
	if (Result.isFailure(roles)) {
		return Result.fail(roles.failure)
	}
	const parsedExtras = extras.parse(plain, where)
	if (Result.isFailure(parsedExtras)) {
		return Result.fail(parsedExtras.failure)
	}
	return Result.succeed({
		driver: driver.value,
		transport: transport.success,
		database,
		roles: roles.success,
		...parsedExtras.success
	})
}

/**
 * A role space's settings, by its kind (types/layer.ts ConnectionTarget roleSpace): the stems' none beside the kind, a
 * prefixed space's prefix. Every kind a RoleSpace has is here, by its type.
 */
const roleSpaceSettings = {
	stems: ["kind"],
	prefixed: ["kind", "prefix"]
} as const satisfies {
	readonly [K in RoleSpace["kind"]]: ReadonlyArray<keyof Extract<RoleSpace, { readonly kind: K }>>
}

/** The role space of the stems: every role the name `grizzle generate` committed. */
const stems: RoleSpace = Object.freeze({ kind: "stems" })

/**
 * A block's role space, `setting` as its plain data holds it: its kind read first, then exactly its kind's settings
 * (roleSpaceSettings), a prefixed space's prefix parsed by the one rule of a role prefix (core/identity.ts
 * prefixedSpaceOf); or the setting it refuses and the rule it breaks.
 */
const parseRoleSpace = (
	setting: unknown,
	where: SettingPath
): Result.Result<RoleSpace, SettingFault> => {
	const at: SettingPath = [...where, "roleSpace"]
	if (!Predicate.isObject(setting)) {
		return Result.fail({ setting: at, rule: { kind: "object", settings: ["kind"] } })
	}
	const { kind } = setting
	switch (kind) {
		case "stems":
			return Option.match(unknownKey(Rec.keys(setting), roleSpaceSettings.stems, at), {
				onNone: () => Result.succeed(stems),
				onSome: Result.fail
			})
		case "prefixed": {
			const extra = unknownKey(Rec.keys(setting), roleSpaceSettings.prefixed, at)
			if (Option.isSome(extra)) {
				return Result.fail(extra.value)
			}
			const { prefix } = setting
			return typeof prefix === "string"
				? Result.mapError(toResult(prefixedSpaceOf(prefix)), (fault) =>
						faultAt(at, "prefix", { kind: "rolePrefix", fault })
					)
				: Result.fail(faultAt(at, "prefix", { kind: "rolePrefix", fault: { kind: "notText" } }))
		}
		default:
			return Result.fail(faultAt(at, "kind", { kind: "roleSpaceKind" }))
	}
}

/**
 * The PostgreSQL role a block's installation installs for the role stem `stem`, a role a served file or a compile names,
 * under the block's role space (core/identity.ts roleInSpace), or the block's role prefix refused when the role is past
 * PostgreSQL's longest identifier: the one place a layer makes the role its pool logs in as and its Dbs take on.
 */
export const connectionRole = (
	connection: ParsedConnection,
	where: SettingPath,
	stem: string
): Result.Result<string, SettingFault> => {
	const role = roleInSpace(connection.roles, stem)
	return role.ok
		? Result.succeed(role.value)
		: Result.fail(
				faultAt([...where, "roleSpace"], "prefix", {
					kind: "installedRole",
					role: role.error.role,
					limit: role.error.limit
				})
			)
}

/**
 * Whether `value` is a closing pool's `attach`: a function, which the layer calls once with pg's Pool, its result
 * unread, so every function a caller passes is one.
 */
const isAttach = (value: unknown): value is ClosingPool["attach"] => Predicate.isFunction(value)

/**
 * A DbConfig's pool bounds, `setting` as its block's one read holds them (parseConnection: plain data, a function kept
 * as the caller passed it): its kind read first, then exactly its kind's settings (poolSettings), each parsed: a kept
 * pool's instances, an integer from 1, or a closing pool's `attach` and its `idleSessionTimeout`, an integer of
 * milliseconds from 1 to PostgreSQL's most (mostIdleSessionTimeout); or the setting it refuses and the rule it breaks, a
 * setting of the other kind's refused as no setting of it. Whether the instances fit the login's `connections` is the
 * layer's to judge once it has read the served file (pool/served.ts sessionBounds).
 */
const parsePool = (
	setting: unknown,
	where: SettingPath
): Result.Result<PoolBounds, SettingFault> => {
	if (!Predicate.isObject(setting)) {
		return Result.fail({ setting: where, rule: { kind: "object", settings: ["kind"] } })
	}
	const { kind } = setting
	switch (kind) {
		case "kept":
			return Result.flatMap(exactSettings(setting, poolSettings.kept, where), () => {
				const { instances } = setting
				return typeof instances === "number" && Number.isSafeInteger(instances) && instances >= 1
					? Result.succeed({ kind, instances })
					: Result.fail(faultAt(where, "instances", { kind: "integerFrom", least: 1 }))
			})
		case "closing":
			return Result.flatMap(exactSettings(setting, poolSettings.closing, where), () => {
				const { attach, idleSessionTimeout } = setting
				if (!isAttach(attach)) {
					return Result.fail(faultAt(where, "attach", { kind: "function" }))
				}
				return typeof idleSessionTimeout === "number" &&
					integerIn(idleSessionTimeout, 1, mostIdleSessionTimeout)
					? Result.succeed({ kind, attach, idleSessionTimeout })
					: Result.fail(
							faultAt(where, "idleSessionTimeout", {
								kind: "integer",
								least: 1,
								most: mostIdleSessionTimeout,
								unit: "milliseconds"
							})
						)
			})
		default:
			return Result.fail(faultAt(where, "kind", { kind: "poolKind" }))
	}
}

/** `setting` when its settings are exactly `settings`, or the first it holds besides them. */
const exactSettings = (
	setting: { readonly [key: PropertyKey]: unknown },
	settings: ReadonlyArray<string>,
	where: SettingPath
): Result.Result<void, SettingFault> => {
	const extra = unknownKey(Rec.keys(setting), settings, where)
	return Option.isSome(extra) ? Result.fail(extra.value) : Result.void
}
