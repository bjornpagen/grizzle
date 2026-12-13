/**
 * Sessions over pg, a hot path: every query of every flight is written, and every cell of every row it answers is
 * checked, here, in native loops with no Option or closure per row.
 *
 * Sessions: clients of the caller's node-postgres (DbConnection.driver, types/driver.ts PgDriver) in pipeline mode,
 * pooled by its own Pool, but the live leader's replication connection, which pg's pipeline mode cannot stream
 * (wireModeOf). grizzle imports nothing of pg itself.
 *
 * This module is grizzle's only contact with pg, whose types expose `any` (rows, values, pool callbacks): every value
 * pg hands back is narrowed here, by its class (the driver's DatabaseError), by a type argument that pins rows to
 * unknown cells, or by a checked read of a field its types leave out (BackendKeyData), so batch.ts sees only
 * grizzle's types.
 *
 * - Transport. Every connection, a session's and a CancelRequest's, reaches its server as its transport's kind says
 *   (connection/config.ts ParsedTransport), on a socket opened for it alone (openSocket).
 *   - Over the network (`directTls`), the socket is the transport's own (Transport.open), connected to its host and
 *     port, then TLS from its first byte under the one TLS policy (connection/tls-policy.ts): no SSLRequest (pg's sslnegotiation
 *     `direct`), the ALPN protocol `postgresql`, TLS 1.3 alone, the key exchange X25519MLKEM768 alone, the two policy
 *     ciphersuites alone, and verify-full: the certificate must chain to the CA bundle and name `servername`. The parse
 *     admitted the transport, so its bundle is a nonempty list of PEM texts and its host a network host, never the path
 *     of a Unix socket, which pg would connect by path alone. pg replaces the `servername` it gives TLS with the host
 *     whenever the host is a name, so the name is verified by the identity check itself, and the SNI a server sees is
 *     the host; a CancelRequest's connection is made the same way (sessionTls). A server that cannot meet the policy
 *     is refused, naming what it lacks (policyLackOf, policyChecked); nothing negotiates less.
 *   - Over the server's Unix socket (`unixSocket`), the socket is a `net.Socket` grizzle opens, connected to the socket
 *     file `<directory>/.s.PGSQL.<port>`, and it carries no SSLRequest and no TLS, which is right: PostgreSQL offers
 *     TLS over no Unix socket; nothing the connection carries leaves the machine, so there is no network to protect it
 *     on; and the kernel, not a certificate, says who is at each end: the server learns the client's operating-system
 *     account from the socket itself (peer authentication), and the client reaches whatever listens at the socket
 *     file, which only an account that may write its directory can put there. pg is told `ssl: false`, so PGSSLMODE
 *     never turns TLS on for it.
 *   - Over a WebSocket (`webSocket`), the socket is a stream of grizzle's over a WebSocket the transport's `open` makes
 *     to its `wss:` URL (wire/websocket.ts), whose far end splices it to the server's socket. Its TLS is the
 *     WebSocket's, its runtime's, so pg is told `ssl: false` and sends no SSLRequest, which the server's Unix socket
 *     behind the splice would refuse; and it carries no password, as a Unix socket's connection carries none: the far
 *     end admits the caller and the server authenticates the far end's account. A CancelRequest goes over a WebSocket
 *     of its own.
 * - Bearer. A network connection whose credential is a bearer token signs in by SASL OAUTHBEARER alone (bearerClient):
 *   its token, from its function as a password's is, is fetched as its client is constructed, before the socket
 *   opens (fetchedNow), so the exchange never waits on a token fetch begun at sign-in; it is sent only in that exchange,
 *   only over verified TLS, and a server that asks for anything else is refused. The token's function is the bearer
 *   client's alone: pg's password function on such a connection fails with PasswordAsked, as one over a Unix socket.
 * - Password. Over the network, the configured function called with the session's role, and the Effect it returns
 *   run once per connection attempt, under the services of the lease it is opened for: pg is given a function either way (passwordOf), which it calls when the server asks for
 *   a password, since pg reads PGPASSWORD, then a password file, for any password it is given as a falsy value. A
 *   client holds those services only until its connection is set up, so one the server never asked for a password
 *   keeps no lease's context. Its CredentialRefused or CredentialUnavailable fails the attempt at the stage credential, as the failure's reason; a
 *   defect or an interruption of the Effect is the operation's defect. Over a Unix socket a connection carries no
 *   password, nor over a WebSocket, nor by a bearer token: pg is given a function all the same, which fails the attempt with PasswordAsked
 *   whenever the server asks for one, by any method, so no password is ever sent, and pg reads no PGPASSWORD and no
 *   password file.
 * - Failure. A connection attempt that fails is classified once, here, from what pg reports (failures.ts
 *   ConnectRefusal): the CredentialRefused or CredentialUnavailable, a socket error code, the
 *   server's refusal of the startup with its ErrorResponse as it gave it, TLS, a connection closed before it was ready,
 *   pg's own refusal, a password asked over a Unix socket, or no cancellation key.
 * - Startup. pg sends user and database, the user the session's role as its transport's routing names it
 *   (startupUserOf: the role, or `<role>.<branch>` to a router's branch), and a login's session its pinned defaults as `options`
 *   (physical/ddl/startup.ts loginStartupOptions), the very defaults its role stores, which Db.open's admission
 *   verifies; an owner's session sends its default level, READ COMMITTED, generic plans and row security off
 *   (startupOptionsOf), generic plans the one of them every session grizzle opens starts under, and otherwise starts
 *   under its role's and its database's defaults;
 *   a replication connection sends none. grizzle never issues a session-level SET and names no session: an application_name is the environment's (connection/
 *   environment.ts). pg reads every setting it is given as a falsy value from the environment instead: the client config
 *   states each it can (clientConfig), and the startup variables it cannot (connection/environment.ts) are refused
 *   before any session opens, a login's by DbLayer.make, an owner's by the command line.
 * - Values. Every type parser is the identity and results are requested as text, so every cell is the text the server
 *   sent, and parameters are bound as untyped text. Each row is read as it arrives (submit): a served statement whose
 *   intake takes its rows hands each on at once, and every other query's are kept for its answer. grizzle's own SQL never delivers NULL (absence is zero rows), so a
 *   result with a NULL cell is an unreadable answer: the statement ran, and its rows are none grizzle reads. Every row
 *   past this module is texts only.
 * - Statements. A served statement (batch.ts PreparedStatement) is sent under its name, which pg parses on the
 *   connection's first use of it and binds on every use after, by pg's own record of the names each connection parsed,
 *   which starts empty with every connection: a session holds the served statements it ran, and nothing else of a
 *   flight. Every other statement (batch.ts OneShotStatement) runs as PostgreSQL's unnamed statement, parsed, bound and
 *   executed in its own execution.
 * - Cancellation. pg's JavaScript client has no supported cancel: Client#cancel is undocumented and writes the
 *   CancelRequest on a plaintext socket. A session sends one CancelRequest over a connection of its own, opened as a
 *   session's and, over the network, upgraded as one's, with the BackendKeyData pg read at startup (Session.cancel); an
 *   interrupted flight sends one, and another each time the server answers a query of it after the one before was
 *   sent, until the server has ended it, and destroys the session only once a request could not reach the server
 *   (wire/batch.ts abandon).
 * - Waiting. No connection, CancelRequest or interrupted flight is bounded by a number of grizzle's: each waits for
 *   its server's own answer or failure, as the operating system reports an unreachable host (a refused or timed-out TCP
 *   connect, a reset) and as PostgreSQL ends a startup it does not finish (authentication_timeout), or for its call's
 *   deadline, its caller's (adapter/deadline.ts): a pooled connection's lease (wire/pool.ts) and a Db's flight
 *   (wire/batch.ts byDeadline) end at it, the flight abandoned as an interrupted one is, its CancelRequest sent before
 *   its session is severed.
 * - State. A session is open, in a transaction, retired or ended (SessionState): its standing moves only as
 *   sessionTransitions says, retired on an interruption with a statement in flight or a failure batch.ts cannot account
 *   for, ended once its connection ends, lost, ended by the server, or destroyed; a standing session is open only while
 *   its last ReadyForQuery reported no transaction. A pool closes a session that is not open as it is released
 *   (wire/pool.ts makePool), whatever ended its lease, so a transaction its holder left open, by an interruption or a
 *   defect between two flights, ends as its backend exits, never on the next lease.
 * - Pool. A login's sessions are pooled by wire/pool.ts makePool, over the client class and the connection attempt this
 *   module gives it (sessionClient, attemptFailed).
 */
import { Buffer } from "node:buffer"
import { isIP, Socket } from "node:net"
import { constants } from "node:os"
import {
	type ConnectionOptions,
	checkServerIdentity,
	connect as tlsConnect,
	TLSSocket
} from "node:tls"
import * as Arr from "effect/Array"
import * as Brand from "effect/Brand"
import * as Cause from "effect/Cause"
import * as Data from "effect/Data"
import * as Deferred from "effect/Deferred"
import * as Duration from "effect/Duration"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as Formatter from "effect/Formatter"
import * as Num from "effect/Number"
import * as Predicate from "effect/Predicate"
import * as Random from "effect/Random"
import * as Rec from "effect/Record"
import * as Redacted from "effect/Redacted"
import * as Result from "effect/Result"
import type * as Scope from "effect/Scope"
import type { Sla } from "#adapter/deadline.ts"
import type { Runner } from "#adapter/services.ts"
import {
	type CopyChunk,
	type CopyRows,
	type CopyStream,
	defect,
	defined,
	flightMaxBytes,
	messageMaxBytes,
	nominal,
	noCopyRows,
	type ReplicationCommand,
	sqlstates
} from "#compiler/plan/runtime.ts"

import type {
	ParsedConnection,
	ParsedDirectTls,
	ParsedTransport,
	ParsedUnixSocket,
	ParsedWebSocket
} from "#adapter/connection/config.ts"
import { routedUser, unroutedUser } from "#adapter/connection/routing.ts"
import { tlsPolicy } from "#adapter/connection/tls-policy.ts"
import { CredentialRefused, CredentialUnavailable } from "#adapter/errors/credential.ts"
import {
	type PolicyLack,
	BearerChannelUnverified,
	BearerMalformed,
	BearerRefused,
	BearerUnoffered,
	ConnectionClosed,
	type ConnectRefusal,
	DriverFailure,
	DriverRefused,
	ConnectionLost,
	NoCancelKey,
	PasswordAsked,
	ReplicationEnded,
	type ServerError,
	SocketFailed,
	StartupRefused,
	type DoubtStanding,
	unsettledDoubt,
	TlsRefused,
	UnreadableAnswer,
	unreadableCells,
	WebSocketFailed
} from "#adapter/errors/failures.ts"
import type {
	PgClient,
	PgClientConfig,
	PgDriver,
	PgQuery,
	PgQueryConfig,
	PgSocket,
	PgSubmitConnection,
	PgClientSettings,
	PgWireMode,
	StartupUser
} from "#adapter/types/driver.ts"
import type { RoleSecret } from "#adapter/types/layer.ts"
import type {
	BatchOutcome,
	ControlQuery,
	CopyStatement,
	OneShotStatement,
	PreparedStatement,
	RowIntake,
	SessionTable,
	Transaction
} from "#adapter/wire/batch.ts"
import { type ServerAnswer, serverFailure } from "#adapter/wire/failure.ts"
import { WebSocketStream } from "#adapter/wire/websocket.ts"
import type { StageTexts } from "#compiler/plan/change.ts"
import type {
	EmittedText,
	EncodingFailure,
	OutputRows,
	TransactionSnapshot
} from "#compiler/plan/common.ts"
import type { ServedSession } from "#compiler/plan/serve.ts"

/**
 * One value for each transaction control (TxControl): a read's BEGIN, a write's at a snapshot per statement, a write's
 * at one for the transaction, and its end, COMMIT or ROLLBACK.
 */
export interface ByControl<T> {
	readonly begin: { readonly read: T; readonly write: T; readonly snapshot: T }
	readonly commit: T
	readonly rollback: T
}

/**
 * What a session sends that no program states, each emitted where it was compiled (served/forms.ts ServedSession): a
 * read's BEGIN, a write's at a snapshot per statement, a write's at one for the transaction, and its end, COMMIT or
 * ROLLBACK, each with the bytes of its simple Query message, measured once where the texts are taken (wire/batch.ts
 * ControlQuery), so a flight is measured without reading them (wire/batch.ts accountFlight). A served login's file
 * carries them, and an owner's session takes generate's own.
 */
export interface ControlTexts extends ByControl<ControlQuery> {
	/**
	 * An owner's session's startup options: generic plans, READ COMMITTED as its default level, and row security off
	 * (physical/ddl/startup.ts ownerStartupOptions).
	 */
	readonly ownerStartup: ServedSession["ownerStartup"]
	/** The read of the session's reap window, also a pool's probe of a session silent past it (wire/pool.ts). */
	readonly reapWindow: EmittedText
}

/**
 * Whose session it is: a login's, every session of a pool, which starts under the options pinning its role's defaults;
 * an owner's, one outside any pool, which starts under its default level, generic plans and row security off
 * (startupOptionsOf); or a replication connection's, the live leader's walsender of its database, which states none.
 */
type Startup =
	| { readonly kind: "owner" }
	| { readonly kind: "copying" }
	| { readonly kind: "login"; readonly options: string }
	| { readonly kind: "replication" }

/**
 * The startup packet's `options` of a session of `startup`: a login's its pinned defaults (engine physical/ddl/startup.ts
 * loginStartupOptions), generic plans among them; an owner's its default level, READ COMMITTED, generic plans and row
 * security off, as its session texts carry them (ControlTexts ownerStartup, startup.ts ownerStartupOptions); a
 * replication connection's none, which runs no transaction.
 */
const startupOptionsOf = (startup: Startup, controls: ControlTexts): string | undefined => {
	switch (startup.kind) {
		case "login":
			return startup.options
		case "owner":
		case "copying":
			return controls.ownerStartup
		case "replication":
			return undefined
	}
}

/**
 * The wire mode of a session of `startup` (types/driver.ts PgWireMode): a login's and an owner's pipelined; a copying
 * owner's (connectCopying) and a replication connection's never, since pg 8.23 refuses a Submittable on a pipelined
 * client before a byte of its query is sent, a COPY's (copyingOf) and the stream's (replicationOf) alike: a pipelined
 * leader makes the slot and never streams it. A replication connection's is a walsender of its database.
 */
const wireModeOf = (startup: Startup): PgWireMode => {
	switch (startup.kind) {
		case "login":
		case "owner":
			return { pipeline: true }
		case "copying":
			return { pipeline: false }
		case "replication":
			return { pipeline: false, replication: "database" }
	}
}

/**
 * Where one session connects and as whom: the parsed connection (connection/config.ts ParsedConnection), its driver,
 * database and transport with its credential, the login role, whose session it is, installed already under the
 * connection's role space, and its transactions' control texts.
 */
export interface SessionSpec extends Omit<ParsedConnection, "roles"> {
	/** The login role. */
	readonly role: string
	readonly startup: Startup
	readonly controls: ControlTexts
}

/**
 * A transaction control of a pipeline: BEGIN, a read's or a write's at its level, or the
 * transaction's end, COMMIT or ROLLBACK. Whoever reads a pipeline reads which control it is from here, never from its
 * text.
 */
export type TxControl =
	| { readonly kind: "begin"; readonly access: "readOnly" }
	| { readonly kind: "begin"; readonly access: "readWrite"; readonly snapshot: TransactionSnapshot }
	| { readonly kind: "end"; readonly end: Transaction["end"] }

/** The value of `control` among `table`'s: its text among a session's control texts, its Query's bytes among theirs. */
export const ofControl = <T>(table: ByControl<T>, control: TxControl): T => {
	switch (control.kind) {
		case "begin":
			return control.access === "readOnly"
				? table.begin.read
				: control.snapshot === "statement"
					? table.begin.write
					: table.begin.snapshot
		case "end":
			return control.end === "COMMIT" ? table.commit : table.rollback
	}
}

/**
 * One query of a pipeline: a statement, on the extended protocol with its own Sync, served under its name, one-shot as
 * the unnamed statement, or a COPY into a stage, its data streamed after its Execute (batch.ts BatchStatement); or a
 * transaction control, a simple Query message.
 */
export type WireQuery =
	| PreparedStatement
	| OneShotStatement
	| CopyStatement
	| { readonly _tag: "control"; readonly control: TxControl }
	| MakeTables

/**
 * The session tables a transaction names across all its flights, stated in the flight that begins it (SessionTable):
 * the session makes each it has not made before that flight, outside any transaction (makeSession `ahead`), as it makes
 * the tables a flight's own statements name, so a later flight of the transaction, which runs inside it, names none
 * the session has not made. It sends nothing of its own and answers an empty result.
 */
export interface MakeTables {
	readonly _tag: "make"
	readonly tables: ReadonlyArray<SessionTable>
}

/** A query of a pipeline written whole in the write it is submitted in: every one but a COPY (copyQueryClass) and a
 * declaration of tables, which sends nothing. */
type WrittenQuery = Exclude<WireQuery, CopyStatement | MakeTables>

/**
 * What the server answered one query: its result; a result whose rows grizzle's SQL cannot deliver (a NULL cell, or a
 * cell that is no text), with its command tag, since the query ran; an ErrorResponse, with the fields grizzle keeps,
 * refused, or terminated when the server ends the session after it (failure.ts ServerAnswer); or no answer pg could
 * read, because the connection failed or pg would not send the query.
 */
export type Answer =
	| { readonly _tag: "result"; readonly outcome: BatchOutcome }
	| { readonly _tag: "unreadable"; readonly command: string }
	| ServerAnswer
	| { readonly _tag: "failed" }
	| { readonly _tag: "encoding"; readonly failure: EncodingFailure }

interface BackendKey {
	readonly processId: number
	readonly secretKey: number
}

/** pg keeps the BackendKeyData of a connected client as `processID` and `secretKey`, which its types leave out. */
const backendKeyOf = (client: PgClient): BackendKey | undefined => {
	if (!Predicate.hasProperty(client, "processID") || !Predicate.hasProperty(client, "secretKey")) {
		return undefined
	}
	const processId = client.processID
	const secretKey = client.secretKey
	return Predicate.isNumber(processId) && Predicate.isNumber(secretKey)
		? { processId, secretKey }
		: undefined
}

/** One result row whose every cell arrived as text: PostgreSQL's output texts, minted here, where they arrive. */
type OutputRow = OutputRows[number]

const outputRow = nominal<ReadonlyArray<string>, OutputRow>()

/** A result's rows whose every cell arrived as text (outputRow). */
const outputRows = nominal<ReadonlyArray<OutputRow>, OutputRows>()

/** A row every cell of which arrived as text: a native loop over its cells. */
const isTextRow = (row: ReadonlyArray<unknown>): row is ReadonlyArray<string> => {
	for (const cell of row) {
		if (typeof cell !== "string") {
			return false
		}
	}
	return true
}

/**
 * The answer of a query pg ended with `error`: its DatabaseError for an ErrorResponse, as the server's failure, and its
 * own Error for a failed connection or a query it would not send.
 */
const errorAnswer = (driver: PgDriver, error: unknown): Answer =>
	error instanceof driver.DatabaseError
		? (serverFailure(error) ?? { _tag: "failed" })
		: { _tag: "failed" }

/** The identity of every type: each cell stays the text the server sent. */
const rawText = { getTypeParser: () => (text: string) => text } as const

/** The key exchange group and the ciphersuites the policy admits, as a TLS socket names them once connected. */
const policyGroup = "X25519MLKEM768"
const policyCiphers: ReadonlySet<string> = new Set([
	"TLS_AES_256_GCM_SHA384",
	"TLS_CHACHA20_POLY1305_SHA256"
])

/** The ALPN protocol PostgreSQL requires of a direct TLS connection. */
const postgresAlpn = "postgresql"

/**
 * verify-full against the CA bundle and `servername`, under the TLS policy (tlsPolicy). The identity check names the
 * server explicitly, so it holds whatever pg sets as the SNI; the SNI is never an IP address. The bundle is the
 * transport's authority, parsed once from its nonempty list of PEM texts (connection/config.ts ParsedTransport): a
 * context built from a list trusts that list alone, never Node's own root certificates, so no bundle ever lets a public
 * authority's certificate verify. pg 8.23 offers the ALPN protocol itself on a session's socket (lib/connection.js
 * upgradeToSSL, sslnegotiation `direct`).
 */
const verifyFull = (transport: ParsedDirectTls): ConnectionOptions => {
	const servername = transport.servername
	return {
		...tlsPolicy,
		secureContext: transport.authority,
		rejectUnauthorized: true,
		...(isIP(servername) === 0 ? { servername } : {}),
		checkServerIdentity: (...[, certificate]) => checkServerIdentity(servername, certificate)
	}
}

/**
 * The TLS a connection's socket is wrapped in, as pg 8.23 wraps a session's (lib/connection.js upgradeToSSL):
 * verify-full under the policy, the host, the host as the SNI whenever it is a name, and the ALPN protocol. A
 * CancelRequest's connection is made with exactly these, so it verifies as the session it cancels did.
 */
const sessionTls = (transport: ParsedDirectTls, socket: PgSocket): ConnectionOptions => ({
	socket,
	host: transport.host,
	...verifyFull(transport),
	...(isIP(transport.host) === 0 ? { servername: transport.host } : {}),
	ALPNProtocols: [postgresAlpn]
})

/** What a fatal TLS alert, by its number, says the server lacks of the policy (policyLackOf); none for another. */
const alertLacks: ReadonlyMap<string, PolicyLack> = new Map<string, PolicyLack>([
	["70", "tls13"],
	["40", "keyExchangeOrCiphersuite"],
	["120", "alpn"]
])

/** What a failed handshake says the server lacks of the policy, by OpenSSL's code as Node reports it (policyLackOf). */
const codeLacks: ReadonlyMap<string, PolicyLack> = new Map<string, PolicyLack>([
	["ERR_SSL_TLSV1_ALERT_PROTOCOL_VERSION", "tls13"],
	["ERR_SSL_UNSUPPORTED_PROTOCOL", "tls13"],
	["ERR_SSL_SSL/TLS_ALERT_HANDSHAKE_FAILURE", "keyExchangeOrCiphersuite"],
	["ERR_SSL_SSLV3_ALERT_HANDSHAKE_FAILURE", "keyExchangeOrCiphersuite"],
	["ERR_SSL_NO_SHARED_CIPHER", "ciphersuite"],
	["ERR_SSL_TLSV1_ALERT_NO_APPLICATION_PROTOCOL", "alpn"]
])

/** The words OpenSSL writes before a fatal alert's number in the message of the write the alert failed. */
const alertNumberMark = "SSL alert number "

/** Whether a code unit is an ASCII digit. */
const isDigitUnit = (unit: number): boolean => Num.between(unit, { minimum: 0x30, maximum: 0x39 })

/**
 * The number of the fatal alert a failed write's message names, the digits after alertNumberMark, read unit by unit;
 * none where the message names no alert.
 */
const alertNumberOf = (message: string): string | undefined => {
	const at = message.indexOf(alertNumberMark)
	if (at === -1) {
		return undefined
	}
	const from = at + alertNumberMark.length
	let to = from
	while (to < message.length && isDigitUnit(message.charCodeAt(to))) {
		to += 1
	}
	return message.slice(from, to)
}

/**
 * The code Node gives a write over TLS that a fatal alert ended (a socket over TCP's): a system error's name, EPROTO,
 * that is TLS's own failure, the alert's number in its message (policyLackOf).
 */
const alertedWrite = "EPROTO"

/**
 * What the policy finds a server lacks from the error its handshake failed with, by OpenSSL's code as Node reports it
 * (codeLacks), or, where Node reports the alert as the failed write it ended (code EPROTO, as a socket over TCP does),
 * by the alert's number in its message (RFC 8446 section 6, alertLacks): an alert that the protocol version is
 * unsupported (70), TLS 1.3; a handshake_failure alert (40), which a server sends for want of a shared group or a
 * shared ciphersuite alike, the key exchange or a ciphersuite; an alert that no application protocol is shared (120),
 * the ALPN protocol. None for any other code or alert, a certificate's among them.
 */
const policyLackOf = (code: string, message: string): PolicyLack | undefined => {
	if (code === alertedWrite) {
		const alert = alertNumberOf(message)
		return alert === undefined ? undefined : alertLacks.get(alert)
	}
	return codeLacks.get(code)
}

/**
 * What a connected TLS socket shows it lacks of the policy, read once its handshake is done: the ALPN protocol, which a
 * server may simply not select, then the group and the ciphersuite, which the policy's options already require and
 * which are read again so nothing but the policy is ever used. None where it meets the policy.
 */
const policyChecked = (secure: unknown): PolicyLack | undefined => {
	if (!(secure instanceof TLSSocket) || secure.alpnProtocol !== postgresAlpn) {
		return "alpn"
	}
	if (secure.getProtocol() !== "TLSv1.3") {
		return "tls13"
	}
	const group = secure.getEphemeralKeyInfo()
	if (!Predicate.hasProperty(group, "name") || group.name !== policyGroup) {
		return "keyExchange"
	}
	return policyCiphers.has(secure.getCipher().standardName) ? undefined : "ciphersuite"
}

/**
 * The socket file of a Unix socket transport, `<directory>/.s.PGSQL.<port>`: the name PostgreSQL gives the socket it
 * listens on in each of its unix_socket_directories, and the path pg 8.23 connects a session to from the same host and
 * port (lib/client.js), so a CancelRequest reaches the server its session did.
 */
const socketFile = (transport: ParsedUnixSocket): string =>
	`${transport.directory}/.s.PGSQL.${transport.port}`

/**
 * A new, unconnected socket for one connection over `transport`: the network transport's own (Transport.open), a
 * `net.Socket` of grizzle's for a Unix socket, which no caller's code needs to open, or a stream of grizzle's over a
 * WebSocket the transport's `open` makes once pg connects it (wire/websocket.ts).
 */
const openSocket = (transport: ParsedTransport): PgSocket => {
	switch (transport.kind) {
		case "directTls":
			return transport.open()
		case "unixSocket":
			return new Socket()
		case "webSocket":
			return new WebSocketStream(transport.url, transport.open)
	}
}

/**
 * The failures pg reports only by their message, as the pinned pg spells them: a connection that ended before
 * ReadyForQuery with no ErrorResponse. pg's own connect timeout
 * ("timeout expired") is never set (clientConfig), so pg never reports one.
 */
const messageRefusals: ReadonlyMap<string, () => ConnectRefusal> = new Map<
	string,
	() => ConnectRefusal
>([["Connection terminated unexpectedly", () => new ConnectionClosed()]])

/**
 * The password function of an attempt threw, or its Effect died or was interrupted: a defect of the operation that opened the session, never
 * a connection failure. The password function rejects with it, so the attempt's end can tell it from pg's failures.
 */
class PasswordDefect extends Data.TaggedError("PasswordDefect")<{ readonly defect: unknown }> {}

/** What pg said with a failure it reports by message alone: the message, or the value it failed with, rendered. */
const saidBy = (error: unknown): string =>
	Predicate.hasProperty(error, "message") && Predicate.isString(error.message)
		? error.message
		: Formatter.format(error)

/**
 * The errors TLS itself raised in the upgrade of a client's connection before its handshake completed, each the very
 * error pg then fails the attempt with: a TLS failure is told by when it happened and by a code that is no socket's
 * (tlsRaised), so a certificate the CA bundle does not verify, a name it does not carry and a server that
 * refuses the handshake are TLS alike, and a socket that fails under the handshake (a reset, a timeout) is the socket's.
 * Each pool, and each owner's session, keeps its own, which its clients fill (sessionClient) and its attempts' ends read
 * (attemptFailed).
 */
export type Handshakes = WeakSet<object>

/**
 * The codes a socket fails with: every system error's of this platform, by its errno's name (os.constants.errno), but
 * the alerted write's, which is TLS's.
 */
const socketErrors: ReadonlySet<string> = new Set(
	Arr.filter(Rec.keys(constants.errno), (code) => code !== alertedWrite)
)

/**
 * Whether an error the TLS socket raised is TLS's own: an error with a code that is no socket's (socketErrors). A
 * socket's code is its failure under TLS, which connectRefusalOf reads as SocketFailed.
 */
const tlsRaised = (error: unknown): error is object =>
	Predicate.isObject(error) &&
	Predicate.hasProperty(error, "code") &&
	Predicate.isString(error.code) &&
	!socketErrors.has(error.code)

/**
 * The class of a failed connection attempt, from what pg reported (failures.ts ConnectRefusal): the CredentialRefused, CredentialUnavailable or
 * the PasswordAsked the password function rejected with; an error TLS itself raised in the handshake (Handshakes), as
 * TLS with its code; an ErrorResponse, the server's refusal of the startup as it gave it; any other Node error by its
 * code, a system error's under the handshake among them, as the socket's; pg's own failures that carry no code by their
 * message; and anything else pg ended the startup with as its own refusal, with pg's words.
 */
const connectRefusalOf = (
	spec: SessionSpec,
	handshakes: Handshakes,
	error: unknown
): ConnectRefusal => {
	if (
		error instanceof CredentialRefused ||
		error instanceof CredentialUnavailable ||
		error instanceof PasswordAsked ||
		error instanceof BearerUnoffered ||
		error instanceof BearerChannelUnverified ||
		error instanceof BearerMalformed ||
		error instanceof BearerRefused ||
		error instanceof WebSocketFailed ||
		error instanceof TlsRefused
	) {
		return error
	}
	if (
		Predicate.isObject(error) &&
		handshakes.has(error) &&
		Predicate.hasProperty(error, "code") &&
		Predicate.isString(error.code)
	) {
		const lacks = policyLackOf(
			error.code,
			Predicate.hasProperty(error, "message") && Predicate.isString(error.message)
				? error.message
				: ""
		)
		return new TlsRefused({
			fault:
				lacks === undefined ? { kind: "handshake", code: error.code } : { kind: "policy", lacks }
		})
	}
	if (error instanceof spec.driver.DatabaseError) {
		const answer = serverFailure(error)
		return answer === undefined
			? new DriverRefused({ said: error.message })
			: new StartupRefused({ error: answer.error })
	}
	if (Predicate.hasProperty(error, "code") && Predicate.isString(error.code)) {
		return new SocketFailed({ code: error.code })
	}
	const said = saidBy(error)
	const known = messageRefusals.get(said)
	return known === undefined ? new DriverRefused({ said }) : known()
}

/**
 * The routine of PostgreSQL 19's source that refuses a session's startup past its role's connection limit, 53300
 * too_many_connections with the message `too many connections for role "<role>"` (src/backend/utils/init/miscinit.c
 * InitializeSessionUserId): no other 53300 is raised there, the server's every slot taken (src/backend/storage/lmgr/
 * proc.c InitProcess), its last slots reserved (postinit.c InitPostgres) or a database's limit (postinit.c
 * CheckMyDatabase).
 */
const roleLimitRoutine = "InitializeSessionUserId"

/**
 * What a failed connection attempt of a pool comes to: `roleFull`, its startup refused because the login's role held
 * as many sessions as its CONNECTION LIMIT admits as the backend counted them, its own among them (InitializeSessionUserId
 * sets the backend's role before it counts, so two starting together may each count the other), with nothing of a
 * caller's sent: a refusal another moment may not meet, which the pool asks again for (wire/pool.ts); or `refused`, any
 * other, as attemptFailed fails it.
 */
export type FailedAttempt =
	| { readonly _tag: "roleFull"; readonly refusal: StartupRefused }
	| { readonly _tag: "refused"; readonly failure: Effect.Effect<never, ConnectRefusal> }

/**
 * A pool's failed connection attempt read once (FailedAttempt): a defect of the password Effect is the operation's;
 * any other refusal is read by its class (connectRefusalOf), once, and a startup the server refused for the role's
 * connection limit is roleFull.
 */
export const attemptFailure = (
	spec: SessionSpec,
	handshakes: Handshakes,
	error: unknown
): FailedAttempt => {
	if (error instanceof PasswordDefect) {
		return { _tag: "refused", failure: Effect.die(error.defect) }
	}
	const refusal = connectRefusalOf(spec, handshakes, error)
	return refusal._tag === "StartupRefused" && roleFull(refusal)
		? { _tag: "roleFull", refusal }
		: { _tag: "refused", failure: Effect.fail(refusal) }
}

/**
 * How long an ask cools after its `refusals`-th attempt in a row was refused at its startup for the login's role being
 * full, `elapsed` the refused attempt's own latency: a wait drawn at random from zero up to `elapsed` times
 * 2^(refusals − 1). PostgreSQL counts a starting backend before it checks the role's limit (miscinit.c
 * InitializeSessionUserId), so asks refused together, of this pool or another process's, met the same count: drawn
 * apart, they ask again apart. Each most is one latency past the sum of every earlier most, so a slot that frees is
 * asked for within about the time the ask had already waited, and no wait outlasts its lease: the lease's interruption
 * or its call's deadline ends it (wire/pool.ts withdraw), as it ends every wait of a lease.
 *
 * @limitKind derived
 * @owner the session pool (wire/pool.ts makePool, an ask's cooling)
 * @unit milliseconds
 * @scope one wait of one ask between two of its connection attempts
 * @derivation binary exponential backoff with full jitter over the refused attempt's own latency: the latency is the
 *   time one startup took to meet the count, the doubling is a factor that scales it, the draw is Effect's Random
 * @from the refused attempt's latency on the pool's monotonic clock (Attempt `started`)
 */
export const coolingWait = (elapsed: bigint, refusals: number): Effect.Effect<Duration.Duration> =>
	Effect.map(Random.next, (drawn) =>
		Duration.millis((Number(elapsed) / 1_000_000) * drawn * 2 ** (refusals - 1))
	)

/**
 * Whether a startup refusal is the login's role holding every session its CONNECTION LIMIT admits (FailedAttempt
 * `roleFull`): a refusal another moment may not meet.
 */
export const roleFull = (refusal: StartupRefused): boolean =>
	refusal.error.sqlstate === sqlstates.tooManyConnections &&
	refusal.error.routine._tag === "Said" &&
	refusal.error.routine.text === roleLimitRoutine

/** The end of a lone session's failed connection attempt (connectSession), as a pool's reads it (attemptFailure). */
const attemptFailed = (
	spec: SessionSpec,
	handshakes: Handshakes,
	error: unknown
): Effect.Effect<never, ConnectRefusal> => {
	const failure = attemptFailure(spec, handshakes, error)
	switch (failure._tag) {
		case "roleFull":
			return Effect.fail(failure.refusal)
		case "refused":
			return failure.failure
	}
}

/**
 * The services a client's password Effect runs under, each a Runner: `current`, else its pool's or its caller's (`own`). A pool's are
 * its layer's own (services.ts ownServices, its runPromise), the trace its layer was built in left behind; a lone session's are its
 * caller's, for whom it connects.
 *
 * A pool's: a client is constructed synchronously inside the call that needs it (pg's Pool constructs and connects one
 * inside `connect` when it has room), so the lease holds `current` around that call and gives it back to `own`. A
 * client's own: its lease's from its construction until its connection is set up, then `own`. pg keeps a password
 * function it never called (trust, peer or certificate authentication) for the client's life, and a lease's services
 * hold its Scope, which keeps its Exit, so no connected client keeps a lease's.
 */
export interface AttemptServices {
	current: Runner
	readonly own: Runner
}

/**
 * The password of one connection attempt: a function pg calls when the server asks for one, by any method. pg is
 * never given a text, which it would read as unset when empty, falling back to PGPASSWORD and then to a password file;
 * a function it calls, whatever it yields. A network connection whose credential is a password runs the password the
 * configured function gives for the session's role, under the services `current` holds then (networkPassword); every
 * other connection carries no password, a bearer's among them, whose token pg never holds (bearerClient), so it
 * rejects with PasswordAsked, which fails the attempt with nothing sent.
 */
const passwordOf = (spec: SessionSpec, services: AttemptServices): (() => Promise<string>) => {
	const transport = spec.transport
	switch (transport.kind) {
		case "directTls":
			return credentialPassword(transport.credential, spec.role, services)
		case "unixSocket":
		case "webSocket":
			return passwordAsked
	}
}

/** The password function of a connection that carries no password: PasswordAsked, nothing sent. */
const passwordAsked = (): Promise<string> => Promise.reject(new PasswordAsked())

/** pg's password function for a network connection's credential: its password's, or none for a bearer token's. */
const credentialPassword = (
	credential: ParsedDirectTls["credential"],
	role: string,
	services: AttemptServices
): (() => Promise<string>) => {
	switch (credential.kind) {
		case "password":
			return networkPassword(credential.password, role, services)
		case "bearer":
			return passwordAsked
	}
}

/**
 * A network connection's credential function (passwordOf, bearerClient): the configured function called with `role`, the role the
 * session signs in as, and the Effect it returns run under the services `current` holds when pg calls it. A typed
 * failure rejects with the CredentialRefused or CredentialUnavailable, which fails the attempt at the credential stage; a throw of the function, a
 * defect or an interruption of the Effect rejects with a PasswordDefect, the operation's defect.
 */
const networkPassword = (
	configured: RoleSecret,
	role: string,
	services: AttemptServices
): (() => Promise<string>) => {
	const secret = Effect.suspend(() => configured(role))
	return () =>
		services.current(
			secret.pipe(
				Effect.map(Redacted.value),
				Effect.sandbox,
				Effect.mapError((cause) => {
					const error = Cause.findError(cause)
					return Result.isSuccess(error)
						? error.success
						: new PasswordDefect({ defect: Cause.squash(cause) })
				})
			)
		)
}

/**
 * A session's client configuration over `socket`, the one opened for it (openSocket): it states every startup and
 * wire setting pg would otherwise read from the environment and can be told, the client encoding and the TLS
 * negotiation among them, so `PGCLIENT_ENCODING`, `PGSSLNEGOTIATION` and `PGSSLMODE` reach no session, and a login's
 * and an owner's session its options (startupOptionsOf), so `PGOPTIONS` reaches none of theirs; the startup variables
 * it cannot be told are connection/environment.ts's. The password is the attempt's (passwordOf), and the destination
 * the transport's (destinationOf).
 */
const clientConfig = (
	spec: SessionSpec,
	socket: PgSocket,
	password: () => Promise<string>
): PgClientConfig => {
	const settings: PgClientSettings = {
		...destinationOf(spec.transport),
		database: spec.database,
		user: startupUserOf(spec.transport, spec.role),
		password,
		client_encoding: "utf8",
		sslnegotiation: spec.transport.kind === "directTls" ? "direct" : "postgres",
		...wireModeOf(spec.startup),
		types: rawText,
		connectionTimeoutMillis: 0,
		stream: () => socket
	}
	const options = startupOptionsOf(spec.startup, spec.controls)
	return options === undefined ? settings : { ...settings, options }
}

/**
 * The startup packet's `user` for a session of `role` over `transport` (types/driver.ts StartupUser): a network
 * transport's by its routing (routedUser); the role itself over a Unix socket or a WebSocket, which reach their server
 * with no router between.
 */
const startupUserOf = (transport: ParsedTransport, role: string): StartupUser => {
	switch (transport.kind) {
		case "directTls":
			return routedUser(transport.routing, role)
		case "unixSocket":
		case "webSocket":
			return unroutedUser(role)
	}
}

/**
 * The port pg hands a WebSocket's socket to connect to, which ignores it: the WebSocket's URL says where it goes.
 *
 * @formatConstant RFC 6455 section 3's default port of a wss: URL
 */
const wssPort = 443

/**
 * Where pg connects a session's socket, and its TLS: a network transport's host and port, verify-full TLS over them;
 * a Unix socket's directory as pg's host, which pg reads as a socket's directory since it starts with /, and its port,
 * which names the socket file in it (socketFile), with no TLS; a WebSocket's URL as pg's host, which pg hands the
 * socket's connect and reads for nothing else, with no TLS of pg's, the WebSocket's being its runtime's.
 */
const destinationOf = (
	transport: ParsedTransport
): Pick<PgClientConfig, "host" | "port" | "ssl"> => {
	switch (transport.kind) {
		case "directTls":
			return { host: transport.host, port: transport.port, ssl: verifyFull(transport) }
		case "unixSocket":
			return { host: transport.directory, port: transport.port, ssl: false }
		case "webSocket":
			return { host: transport.url, port: wssPort, ssl: false }
	}
}

/** Destroys a client's connection at once: the TLS socket pg reads, if any, and the socket under it. */
export const destroyWire = (client: PgClient, socket: PgSocket): void => {
	client.connection.stream.destroy()
	socket.destroy()
}

/**
 * The bytes of a CancelRequest in protocol 3.0, the version the driver speaks: four Int32 fields, its length, the
 * request code, and the backend's process ID and secret key ("Before protocol version 3.2, the secret key was always 4
 * bytes long.", https://www.postgresql.org/docs/19/protocol-message-formats.html#PROTOCOL-MESSAGE-FORMATS-CANCELREQUEST).
 *
 * @formatConstant protocol 3.0's CancelRequest: four Int32 fields, its length counting itself
 */
const cancelRequestBytes = 16

/** The CancelRequest message: its length, cancelRequestBytes, the request code 80877102, and the backend's key. */
const cancelFrame = (key: BackendKey): Uint8Array => {
	const frame = new Uint8Array(cancelRequestBytes)
	const view = new DataView(frame.buffer)
	view.setInt32(0, cancelRequestBytes)
	view.setInt32(4, 80877102)
	view.setInt32(8, key.processId)
	view.setInt32(12, key.secretKey)
	return frame
}

/**
 * How a CancelRequest ended: `sent`, written over its connection, its write completed without error, over the network
 * once its TLS was up, which the server closes once it has read it and signalled the backend; or `unreached`, its
 * connection failed or ended before the request's write completed, or the write itself failed, as the operating system reports an unreachable host or socket file (refused, timed out,
 * reset, not there), or as the TLS handshake failed or the server did not meet the TLS policy. An unreached request is the
 * server's own verdict that the client cannot reach it now.
 */
export type CancelEnd = "sent" | "unreached"

/**
 * One CancelRequest for whatever statement the session's backend is running, over a connection of its own to the
 * server the session reached, by its transport's kind: over the network, verify-full TLS as a session's (cancelOverTls);
 * over the server's Unix socket, in plaintext on a second connection to the socket file, as a session's carries no TLS
 * there (cancelOverSocket); over a WebSocket, on a WebSocket of its own to the same URL (cancelOverWebSocket). It ends when that connection closes or fails (CancelEnd): `sent` once the request was
 * written, which the server reads and then closes the connection, `unreached` if it ended before. No clock of
 * grizzle's ends it. Either way, or when it is interrupted, its sockets are destroyed.
 */
const cancelRequest = (spec: SessionSpec, key: BackendKey): Effect.Effect<CancelEnd> => {
	const transport = spec.transport
	switch (transport.kind) {
		case "directTls":
			return cancelOverDirectTls(transport, key)
		case "unixSocket":
			return cancelOverSocket(transport, key)
		case "webSocket":
			return cancelOverWebSocket(transport, key)
	}
}

/** A socket a CancelRequest's connection runs over: a stream, plain or TLS. */
type CancelSocket = NonNullable<ConnectionOptions["socket"]>

/**
 * What a CancelRequest's connection is handed (cancelOver): how to track a socket, send the request over one, and end
 * it.
 */
interface CancelConnection {
	readonly track: (socket: CancelSocket) => void
	readonly send: (socket: CancelSocket) => void
	readonly finish: () => void
}

/**
 * A CancelRequest for the backend `key` over its connection, as `start` opens it: every socket it tracks ends the
 * request at its first error or close, and every one is destroyed when the request ends, at its first end or its
 * interruption; the request is `unreached` until the write `start` sends it by completes without error, whose callback
 * alone marks it sent, so a write that fails (a reset, a broken pipe) leaves it unreached.
 */
const cancelOver = (
	key: BackendKey,
	start: (connection: CancelConnection) => void
): Effect.Effect<CancelEnd> =>
	Effect.callback<CancelEnd>((resume) => {
		const sockets: Array<CancelSocket> = []
		let end: CancelEnd = "unreached"
		let finished = false
		const finish = (): void => {
			if (finished) {
				return
			}
			finished = true
			for (const socket of sockets) {
				socket.destroy()
			}
			resume(Effect.succeed(end))
		}
		start({
			track: (socket) => {
				sockets.push(socket)
				socket.on("error", finish)
				socket.once("close", finish)
			},
			send: (socket) => {
				socket.write(cancelFrame(key), (error) => {
					if (error === undefined || error === null) {
						end = "sent"
					}
				})
			},
			finish
		})
		return Effect.sync(finish)
	})

/**
 * A CancelRequest over the network: a socket the transport opens, connected to its host and port, TLS over it from the
 * first byte under the policy, exactly as a session's (sessionTls), and the request written once TLS is up and meets
 * the policy (policyChecked); a server that does not leaves it unsent.
 */
const cancelOverDirectTls = (
	transport: ParsedDirectTls,
	key: BackendKey
): Effect.Effect<CancelEnd> =>
	cancelOver(key, ({ track, send, finish }) => {
		const raw = transport.open()
		track(raw)
		raw.once("connect", () => {
			const secure = tlsConnect(sessionTls(transport, raw))
			track(secure)
			secure.once("secureConnect", () => {
				if (policyChecked(secure) !== undefined) {
					finish()
					return
				}
				send(secure)
			})
		})
		raw.setNoDelay(true)
		raw.connect(transport.port, transport.host)
	})

/**
 * A CancelRequest over the server's Unix socket: a new connection to its socket file (socketFile), the request written
 * as it connects, in plaintext, the one message the connection carries.
 */
const cancelOverSocket = (transport: ParsedUnixSocket, key: BackendKey): Effect.Effect<CancelEnd> =>
	cancelOver(key, ({ track, send }) => {
		const socket = new Socket()
		track(socket)
		socket.once("connect", () => {
			send(socket)
		})
		socket.connect(socketFile(transport))
	})

/**
 * A CancelRequest over a WebSocket: a new WebSocket to the transport's URL (wire/websocket.ts), the request written as
 * it opens, the one message it carries, which the far end splices to the server as a session's bytes.
 */
const cancelOverWebSocket = (
	transport: ParsedWebSocket,
	key: BackendKey
): Effect.Effect<CancelEnd> =>
	cancelOver(key, ({ track, send }) => {
		const stream = new WebSocketStream(transport.url, transport.open)
		track(stream)
		stream.once("connect", () => {
			send(stream)
		})
		stream.connect()
	})

/**
 * Where a session stands, the one state whatever reads it consults: `open`, its connection up, accounted for and its
 * last ReadyForQuery reporting no transaction (status `I`), the one state in which a session is reused;
 * `inTransaction`, its connection up and accounted for, its last ReadyForQuery reporting a transaction, in progress
 * (`T`) or failed (`E`), as between the flights of a transaction of several, so a lease released then, whatever
 * released it (an interruption or a defect between two flights among them), leaves it to be closed, and the server
 * rolls the transaction back as its backend exits; `retired`, its connection up but never reused, since what ran on it
 * left it unaccounted for (a refused BEGIN, an answer the pipeline cannot account for, an interruption with a
 * statement in flight); or `ended`, its connection gone, lost, ended by the server or destroyed, so nothing can run on
 * it and it is never reused either. Every pair of "reusable" and "connected" a session can be in is one of these: an
 * ended session is never open, and no session comes back from retired or ended. A session is never released open with
 * a transaction of its own: no path ends one for the pool's sake.
 */
export type SessionState = "open" | "inTransaction" | "retired" | "ended"

/**
 * What grizzle and the connection decided of a session (sessionTransitions), the part of its state no ReadyForQuery
 * reports: `open` here is a session neither retired nor ended, whose transaction status then decides its state
 * (sessionState).
 */
export type SessionStanding = Exclude<SessionState, "inTransaction">

/**
 * What moves a session's standing: grizzle's own decision never to reuse it (`retire`), and its connection's end
 * (`end`), which pg reports, or a destroy causes.
 */
export type SessionEvent = "retire" | "end"

/**
 * The standing each event leaves a session in, from each standing: the whole of a session's transitions. Retiring an
 * ended session leaves it ended, and every standing ends.
 */
export const sessionTransitions: {
	readonly [S in SessionStanding]: { readonly [E in SessionEvent]: SessionStanding }
} = {
	open: { retire: "retired", end: "ended" },
	retired: { retire: "retired", end: "ended" },
	ended: { retire: "ended", end: "ended" }
}

/**
 * Whether a ReadyForQuery reported no transaction: its status byte (PostgreSQL's protocol, ReadyForQuery's Byte1) `I`,
 * as pg-protocol 1.16 parses it (ReadyForQueryMessage `status`); `T`, in a transaction block, `E`, in a failed one, and
 * anything else are not idle.
 */
const idleAt = (message: unknown): boolean =>
	Predicate.hasProperty(message, "status") && message.status === "I"

/**
 * A session's state from its standing and whether its last ReadyForQuery reported no transaction: a standing session
 * is open only while it did, in a transaction otherwise.
 */
export const sessionState = (standing: SessionStanding, idle: boolean): SessionState =>
	standing === "open" && !idle ? "inTransaction" : standing

/** One connected client in pipeline mode, with what grizzle keeps beside it. */
/**
 * A login session's secret, which its seal returned to the pool that sealed it, at its first lease (engine
 * physical/ddl/session.ts; wire/pool.ts firstRead): the one thing that states the claims of a transaction on it. No
 * other holder has it, and no SQL of the session reads it.
 */
export type SessionSecret = string & Brand.Brand<"SessionSecret">

/** The secret a seal returned. */
export const sessionSecret = Brand.nominal<SessionSecret>()

/**
 * A login session as its pool leases it, sealed: the session with its seal's secret, which every Db transaction's
 * prologue on it enters its claims with (wire/batch.ts enterOf). A session no pool sealed is no Db's.
 */
export interface SealedSession extends Session {
	readonly secret: SessionSecret
	/**
	 * Its login's role's transaction_timeout (adapter/deadline.ts transactionTimeoutOf), from the SLA the pool's login
	 * states: how long after a transaction's start the server itself ends it (wire/batch.ts byDeadline).
	 */
	readonly transactionTimeout: Sla
	/** How a write's COMMIT whose answer never came is settled before its call ends (Settle): its pool's. */
	readonly settle: Settle
}

/**
 * The transaction id a committing flight read right before its COMMIT (wire/batch.ts xidStep), by the answer that
 * arrived: `assigned`, its top-level xid as pg_current_xact_id_if_assigned printed it; `unassigned`, none, so the
 * transaction wrote nothing and its COMMIT commits nothing; `unseen`, no answer came, the connection lost first.
 */
export type XidSeen =
	| { readonly _tag: "assigned"; readonly xid: string }
	| { readonly _tag: "unassigned" }
	| { readonly _tag: "unseen" }

/**
 * A write's COMMIT whose answer never came, or came with its wait for synchronous replication cancelled: the backend
 * that ran the flight, by its BackendKeyData pid, and the xid the flight read, where it read one.
 */
export interface CommitDoubt {
	readonly backendPid: number
	readonly xid: Exclude<XidSeen, { readonly _tag: "unassigned" }>
}

/**
 * What settling a CommitDoubt found, from another session of the same login once the flight's backend can neither commit
 * nor become visible any more (wire/settle.ts): `committed`, the transaction committed and every snapshot taken since
 * sees it, replicated as far as the login's synchronous_commit promises; `rolledBack`, it never committed and never
 * will; `inDoubt`, neither proved, with what the settle left of the doubt (DoubtStanding).
 */
export type Settlement =
	| { readonly _tag: "committed" }
	| { readonly _tag: "rolledBack" }
	| { readonly _tag: "inDoubt"; readonly standing: DoubtStanding }

/** Settles a CommitDoubt (Settlement), by a bound of its own; it never fails. */
export type Settle = (doubt: CommitDoubt) => Effect.Effect<Settlement>

/** The Settle of a session no pool leased (a migration's, the live leader's): it proves nothing, so every doubt stays. */
export const unsettled: Settle = () => Effect.succeed({ _tag: "inDoubt", standing: unsettledDoubt })

export interface Session {
	/** The pid of the session's backend, from its BackendKeyData, which its CancelRequest names too. */
	readonly backendPid: number
	/** The login role the session logged in as, which its statements run as unless a prologue enters another. */
	readonly role: string
	/** The texts its transactions' controls send (ControlTexts). */
	readonly controls: ControlTexts
	/**
	 * One CancelRequest for the statement the backend is running, ended once its connection closes or fails, `sent` or
	 * `unreached` (CancelEnd): it never waits on the statement it cancels. The server ignores one that reaches the
	 * backend while it reads a command (REL_19_0 src/backend/tcop/postgres.c 3536-3546), a statement not read yet among
	 * them, so it stops nothing then.
	 */
	readonly cancel: Effect.Effect<CancelEnd>
	/** Where the session stands now (SessionState). */
	readonly state: () => SessionState
	/** Never reuse the session: it is retired, or stays ended. */
	readonly retire: () => void
	/**
	 * Ends the connection at once, failing whatever it was waiting for: its sockets are destroyed, nothing is awaited,
	 * and the session is ended from this call on. Only a session grizzle cannot end as it ends one it is done with
	 * (`close`) is destroyed: one a lease may still run on, one an interrupted flight cannot account for, or one whose
	 * close is interrupted.
	 */
	readonly destroy: () => void
	/**
	 * The wait for the connection's end, once a Terminate is on its way: done when pg reports it ended, which for a
	 * Terminate the server read is once the server closed it, and the server closes it only once the session's backend
	 * has exited, its temporary relations dropped and the backend out of the database's backends (wire/pool.ts makePool). The wait
	 * has no deadline; interrupted, it destroys the connection (`destroy`) and ends at once.
	 */
	readonly closed: Effect.Effect<void>
	/**
	 * The session ended as grizzle ends every session it is done with, the one way a session ends normally: an open one
	 * by a Terminate (pg's Client.end, which writes it and half-closes the connection), then the wait for the server's
	 * close (`closed`); a retired or ended one destroyed, its connection unaccounted for or gone. A pool's idle sessions
	 * are given their Terminate by pg's Pool as it ends, and their end waits for the same close (wire/pool.ts makePool).
	 */
	readonly close: Effect.Effect<void>
	/**
	 * The most bytes one write of the session's connection carries, and so one flight (flightMaxBytes):
	 * the flight's builder refuses a longer flight before any byte of it is written (wire/batch.ts send).
	 */
	readonly flightMaxBytes: number
	/**
	 * The longest message the session's server reads, as its length word counts it (messageMaxBytes):
	 * the flight's builder refuses a flight with a longer Parse or Bind before any byte of it is written (wire/batch.ts
	 * send, bindOverrun).
	 */
	readonly messageMaxBytes: number
	/**
	 * Writes `pipeline` in one corked write, and reports each query's answer by its index, then the pipeline's end: the ReadyForQuery after its last query, or the connection's end once every query
	 * has failed. Its bytes, as pg writes them, are within flightMaxBytes, and each of its Parse and Bind messages within
	 * messageMaxBytes. `onCut` reports, before any query fails for it,
	 * a write that failed while its stream stood: the end of the pipeline's last message never left the process
	 * (flightEnd). `onNotice` reports each NoticeResponse the server sends while the flight runs, a WARNING among them,
	 * by its message and the index of the query it came with: the next to answer, since the server sends a query's
	 * notices before the query's own answer.
	 */
	readonly send: (
		pipeline: ReadonlyArray<WireQuery>,
		onAnswer: (index: number, answer: Answer) => void,
		onEnd: () => void,
		onCut: () => void,
		onNotice: (index: number, message: string) => void
	) => void
}

/**
 * A served statement on the extended protocol, under its name: pg sends its Parse only where the connection has not
 * parsed the name yet (pg 8.23 query.js prepare, hasBeenParsed), then its Bind of the name. pg refuses a query before
 * its bytes go out only for what this never builds: no text, parameters that are no array or that its value mapper
 * throws on (every parameter is a string, or a Uint8Array it sends in binary, a view of the same bytes), or a name the
 * connection parsed for another text, which only a SHA-256 collision gives (core/prepared.ts). So a pipeline is
 * written whole: no statement is skipped while the ones after it, COMMIT included, are sent.
 */
const preparedQuery = (query: PreparedStatement): PgQueryConfig => ({
	name: query.text.name,
	text: query.text.sql,
	values: query.params.slice(),
	rowMode: "array"
})

/**
 * A one-shot statement on the extended protocol, as the unnamed statement. pg sends a query without parameters or a
 * name as a simple Query message, which accepts several statements in one text, unless its `queryMode` is "extended",
 * which pg's types leave out. pg refuses it before its bytes go out only for what preparedQuery's statements never
 * hold either.
 */
const oneShotQuery = (query: OneShotStatement): PgQueryConfig => ({
	text: query.sql,
	values: query.params.slice(),
	rowMode: "array",
	queryMode: "extended"
})

const controlQuery = (sql: EmittedText | ReplicationCommand): PgQueryConfig => ({
	text: sql,
	rowMode: "array"
})

/** The rows no taken statement's outcome holds (batch.ts RowIntake). */
const noRows: OutputRows = outputRows([])

/**
 * The configuration of one query of a pipeline, in array row mode: a served statement under its name, a one-shot
 * statement as the unnamed statement on the extended protocol, a control as a simple Query.
 */
const queryConfig = (query: WrittenQuery, controls: ControlTexts): PgQueryConfig => {
	switch (query._tag) {
		case "control":
			return controlQuery(ofControl(controls, query.control).text)
		case "prepared":
			return preparedQuery(query)
		case "oneShot":
			return oneShotQuery(query)
	}
}

/**
 * Submits one query of a pipeline to `client` as the driver's own Query, with listeners and no callback, so pg keeps no
 * row (types/driver.ts PgQuery), and reports its answer to `answer` once. Each row is admitted as it arrives,
 * every cell a text, a native loop with no closure per row: a served statement's taken rows go to its intake's `take`
 * at once, every other query's are kept for its answer. A row with a NULL, or a cell that is no text, makes the answer
 * unreadable, and no row after it is taken or kept; the query ran, so its answer still carries its command tag.
 */
const submit = (
	client: PgClient,
	spec: SessionSpec,
	query: WrittenQuery,
	answer: (answer: Answer) => void
): void => {
	submitConfig(
		client,
		spec,
		queryConfig(query, spec.controls),
		query._tag === "prepared" ? query.intake : keptRows,
		answer
	)
}

/**
 * Submits one query of its configuration (submit), its rows going to its `intake`: a served statement's taken as they
 * arrive by its own, every other query's kept for its answer: a pipeline's query, or a replication connection's simple Query
 * (ReplicationSession).
 */
const submitConfig = (
	client: PgClient,
	spec: SessionSpec,
	config: PgQueryConfig,
	intake: RowIntake,
	answer: (answer: Answer) => void
): void => {
	submitQuery(client, spec, new spec.driver.Query(config), intake, answer)
}

/** Submits `pg`, a query of pg's own class, its rows going to `intake` and its one answer to `answer` (submitConfig). */
const submitQuery = (
	client: PgClient,
	spec: SessionSpec,
	pg: PgQuery,
	intake: RowIntake,
	answer: (answer: Answer) => void
): void => {
	const kept: Array<OutputRow> = []
	let readable = true
	pg.on("row", (row) => {
		if (!readable) {
			return
		}
		if (!isTextRow(row)) {
			readable = false
			return
		}
		if (intake.kind === "kept") {
			kept.push(outputRow(row))
		} else {
			intake.take(outputRow(row))
		}
	})
	pg.on("end", (result) => {
		answer(
			readable
				? {
						_tag: "result",
						outcome: {
							command: result.command,
							rows: intake.kind === "kept" ? outputRows(kept) : noRows
						}
					}
				: { _tag: "unreadable", command: result.command }
		)
	})
	/**
	 * An error, the query's one answer: an end pg emits after it, at the ReadyForQuery of the Sync it writes in place of
	 * a query it never sent (types/driver.ts PgQuery), is heard by no one, so a query pg skipped never answers as one
	 * that ran, and a flight counts one answer per query.
	 */
	const failed = (error: unknown): void => {
		pg.removeAllListeners("end")
		answer(errorAnswer(spec.driver, error))
	}
	pg.on("error", failed)
	client.query(pg)
}

/**
 * The CopyData head: its type byte `d` and its Int32 length, itself and the bytes after it, and the whole CopyDone and
 * Sync after the data (PostgreSQL's protocol, Message Formats).
 *
 * @formatConstant a frontend message's type byte and Int32 length word, and the type bytes of CopyData, CopyDone, CopyFail
 */
const copyMessage = { head: 5, data: 0x64, done: 0x63, fail: 0x66 } as const

/** A frontend message of no body: its type byte, then its length word, 4. */
const bodiless = (type: number): Uint8Array => Uint8Array.of(type, 0, 0, 0, 4)

/** CopyDone, which ends a COPY's data. */
const copyDone = bodiless(copyMessage.done)

/**
 * CopyFail, the COPY refused by grizzle before its data ended: its message, one PostgreSQL logs as the COPY's error
 * (copyfromparse.c CopyGetData: "COPY from stdin failed: %s").
 */
const copyFail = (() => {
	const said = new TextEncoder().encode("grizzle stopped the copy")
	const out = new Uint8Array(copyMessage.head + said.length + 1)
	const view = new DataView(out.buffer)
	view.setUint8(0, copyMessage.fail)
	view.setInt32(1, out.length - 1)
	out.set(said, copyMessage.head)
	return out
})()

/** The head of a CopyData carrying `bytes` bytes. */
const copyDataHead = (bytes: number): Uint8Array => {
	const out = new Uint8Array(copyMessage.head)
	const view = new DataView(out.buffer)
	view.setUint8(0, copyMessage.data)
	view.setInt32(1, copyMessage.head - 1 + bytes)
	return out
}

/**
 * Why grizzle's own side stopped a COPY before its data ended: its stream refused a value (`refused`), a bytes value its
 * caller changed since admission, or its stream threw (`threw`), a defect of the stream's code that no Result carries.
 * Either ends the COPY by CopyFail and Sync, and answers in place of the server's answer to the CopyFail: the refusal as
 * the encoding failure it is, a throw as a query grizzle could not send, whose session is never reused.
 */
type CopyStop =
	| { readonly _tag: "refused"; readonly failure: EncodingFailure }
	| { readonly _tag: "threw" }

/** What a COPY grizzle stopped answers in place of the server's answer to its CopyFail (CopyStop). */
const stoppedAnswer = (stop: CopyStop): Answer => {
	switch (stop._tag) {
		case "refused":
			return { _tag: "encoding", failure: stop.failure }
		case "threw":
			return { _tag: "failed" }
	}
}

/**
 * The next piece of a COPY's stream, read through the pump's one door: its piece, or why the stream stopped the COPY
 * (CopyStop), a throw of the stream's caught here, so nothing the stream throws leaves the pump, which runs inside the
 * socket's own 'drain' listener once it has waited, where a throw would end the process.
 */
const pieceOf = (stream: CopyStream, frame: number): Result.Result<CopyChunk, CopyStop> => {
	const read = Result.try(() => stream.next(frame))
	if (Result.isFailure(read)) {
		return Result.fail({ _tag: "threw" })
	}
	const piece = read.success
	return piece.ok
		? Result.succeed(piece.value)
		: Result.fail({ _tag: "refused", failure: piece.error })
}

/**
 * How a COPY of a pipeline was written, as its writer reports it to its flight: `synced`, its Sync is written, after
 * its CopyDone or its CopyFail, so the flight's writer submits the query after it; the COPY's answer is the server's,
 * but where grizzle's own side stopped it (`stopped`, CopyStop), which answers in the server's refusal's place.
 */
interface CopyWriter {
	readonly synced: () => void
	readonly stopped: (stop: CopyStop) => void
}

/**
 * The class of a pipeline's COPY into a stage over `driver`'s own Query, so a pipelined client takes it (pg 8.23
 * lib/client.js refuses any other Submittable in pipeline mode): its submit writes the COPY's Parse, Bind and Execute as
 * the unnamed statement, with no Describe, then pumps its rows' stream (CopyRows `open`) as CopyData of at most the
 * socket's high-water mark each, the most it buffers before it asks a writer to wait, writing a frame only while the
 * socket takes more and waiting for its `drain` otherwise, then CopyDone and Sync. The data may follow Execute before
 * the server's CopyInResponse: the server reads it as the COPY's once it begins (copyfromparse.c ReceiveCopyBegin, then
 * CopyGetData), and so nothing waits for the response, whose handler writes nothing (pg's own sends CopyFail). Its
 * answer is pg's, read as any query's (submitQuery): COPY's command tag at its ReadyForQuery, or its ErrorResponse, at
 * which it stops pumping and writes Sync at once, since the server discards every CopyData until a Sync after an error
 * (postgres.c ignores 'd', 'c' and 'f' then). Each pump step writes whole messages, so a Sync or a CopyFail written
 * between two steps never splits one. A value its stream refuses, a bytes value its caller changed since admission, ends
 * the COPY with CopyFail and Sync, as does the session's retirement while it pumps (`stopCopy`): a CancelRequest alone
 * does not end a backend reading a COPY's data (copyfromparse.c CopyGetData holds cancel interrupts), only CopyFail or
 * the connection's end does. A connection that ends while the pump waits for a drain that never comes ends the COPY as
 * it ends every query pg sent: pg fails each (client.js _errorAllQueries), the COPY's failure among them, which ends it
 * as a refusal does, its Sync unwritten, and the flight writes on, each query after it failed by pg unsent.
 */
const copyQueryClass = (driver: PgDriver) =>
	class CopyQuery extends driver.Query {
		readonly #text: EmittedText
		readonly #rows: CopyRows
		readonly #writer: CopyWriter
		#state: CopyState = unsentCopy

		constructor(text: EmittedText, rows: CopyRows, writer: CopyWriter) {
			super({ text, values: [], rowMode: "array", queryMode: "extended" })
			this.#text = text
			this.#rows = rows
			this.#writer = writer
			this.on("error", () => {
				this.#end([])
			})
		}

		override submit = (connection: PgSubmitConnection): void => {
			connection.parse({ text: this.#text, name: "", types: [] }, true)
			connection.bind({ portal: "", statement: "", values: [] }, true)
			connection.execute({ portal: "" }, true)
			const socket = connection.stream
			this.#state = { kind: "pumping", socket }
			const frame = socket.writableHighWaterMark
			const stream = this.#rows.open()
			const pump = (): void => {
				while (this.#state.kind === "pumping") {
					const piece = pieceOf(stream, frame)
					if (Result.isFailure(piece)) {
						this.#writer.stopped(piece.failure)
						this.#end([copyFail])
						return
					}
					socket.write(copyDataHead(piece.success.bytes.length))
					const more = socket.write(piece.success.bytes)
					if (piece.success.last) {
						this.#end([copyDone])
						return
					}
					if (!more) {
						socket.once("drain", pump)
						return
					}
				}
			}
			pump()
		}

		/** The server asks for the data, which the submit already writes: nothing more is written (pg's own writes CopyFail). */
		readonly handleCopyInResponse = unread

		/**
		 * Ends the COPY with CopyFail and Sync where it pumps (`end`); a pump waiting for the socket then finds it ended and
		 * writes nothing.
		 */
		readonly stopCopy = (): void => {
			if (this.#state.kind === "pumping") {
				this.#end([copyFail])
			}
		}

		/**
		 * Ends the COPY once: where it pumps, `before`, its CopyDone or CopyFail, or none after an ErrorResponse, then Sync,
		 * unless its socket is gone; where pg never submitted it, nothing is written. Its writer hears it either way.
		 */
		#end(before: ReadonlyArray<Uint8Array>): void {
			const state = this.#state
			this.#state = syncedCopy
			switch (state.kind) {
				case "synced":
					return
				case "unsent":
					break
				case "pumping":
					if (!state.socket.destroyed) {
						for (const message of before) {
							state.socket.write(message)
						}
						state.socket.write(sync)
					}
					break
			}
			this.#writer.synced()
		}
	}

/**
 * The class of a pipeline's plan of a served statement over `driver`'s own Query (makeSession `planned`): its Parse,
 * where the connection has not parsed its name, its Bind of every parameter NULL and a Describe of the portal, as pg
 * 8.23 writes any named statement's (query.js prepare), then Close of the portal and Sync in place of its Execute
 * (query.js _getRows, which prepare calls last). PostgreSQL builds the statement's generic plan at Bind
 * (postgres.c exec_bind_message, plancache.c GetCachedPlan under plan_cache_mode force_generic_plan) and reads no row:
 * a write's portal starts at its Execute, a plain read's executor starts at Bind (pquery.c PortalStart, ExecutorStart:
 * its permissions checked as the call's role, its nodes made) and runs at none, its portal closed. The statement is
 * planned where the plan stands, its every later Execute in the session reusing that plan (CheckCachedPlan) while
 * nothing invalidates it: rows written into a temporary table invalidate nothing. A NULL passes every domain grizzle installs, each of whose checks
 * holds of NULL, its column's NOT NULL refusing a NULL stored, never the domain.
 */
const planQueryClass = (driver: PgDriver) =>
	class PlanQuery extends driver.Query {
		constructor(query: PreparedStatement) {
			super({ ...preparedQuery(query), values: query.params.map(() => null) })
		}

		/** Close of the portal Bind made, and Sync, where pg would Execute it. */
		readonly _getRows = (connection: PgSubmitConnection): void => {
			connection.close({ type: "P", name: "" }, true)
			connection.sync()
		}
	}

/**
 * Where a COPY of a pipeline stands (copyQueryClass): not submitted, pg having refused it or not reached it; pumping its
 * data to `socket`; or its Sync written, or its connection gone, so nothing more of it is written.
 */
type CopyState =
	| { readonly kind: "unsent" }
	| { readonly kind: "pumping"; readonly socket: PgSubmitConnection["stream"] }
	| { readonly kind: "synced" }

const unsentCopy: CopyState = { kind: "unsent" }

const syncedCopy: CopyState = { kind: "synced" }

/** Sync, which ends an extended query's messages, a COPY's after its CopyDone or CopyFail. */
const sync = bodiless(0x53)

/**
 * What a session writes ahead of a flight, answered to none of its queries (makeSession `ahead`): a zero-row COPY that
 * empties a stage a flight that did not commit filled, or the commands that make a session table (SessionTable).
 */
type SessionStep =
	| { readonly _tag: "empty"; readonly stage: StageTexts }
	| { readonly _tag: "make"; readonly table: SessionTable }

/** The session tables a query names: a COPY's stage, a statement's own (PreparedStatement `tables`); a control's none. */
const tablesOf = (query: WireQuery): ReadonlyArray<SessionTable> => {
	switch (query._tag) {
		case "copy":
			return [[query.step.stage.create]]
		case "prepared":
		case "make":
			return query.tables
		case "oneShot":
		case "control":
			return []
	}
}

/** What a declaration of a transaction's tables answers (MakeTables): an empty result, its tables made ahead of it. */
const madeAnswer: Answer = { _tag: "result", outcome: { command: "", rows: [] } }

/** The intake of a query whose outcome holds its rows: every query's but a served statement's that takes them. */
export const keptRows: RowIntake = { kind: "kept" }

/** What no one reads: a session step's answer, whose outcome decides nothing, or a message a Submittable leaves alone. */
const unread = (): void => undefined

/**
 * Whether `answer` is a COMMIT's that committed: its command tag COMMIT, which PostgreSQL gives no COMMIT of an aborted
 * transaction (it answers ROLLBACK), so every stage the transaction filled is empty again (ON COMMIT DELETE ROWS).
 */
const committed = (query: WrittenQuery, answer: Answer): boolean =>
	query._tag === "control" &&
	query.control.kind === "end" &&
	answer._tag === "result" &&
	answer.outcome.command === "COMMIT"

/**
 * The last chunk of every flight's corked write, a new empty one, whose callback reports how the write ended: Node calls
 * every chunk's callback of one corked write with its one outcome, an error before it destroys the stream for it. An
 * error while the stream stands is the write's own (the socket's, or SSL_write's): it failed before its last byte, the
 * end of the pipeline's last message, left the process, since a write that hands its every byte on succeeds. So the
 * server never read that message whole and never ran it: a COMMIT there never ran. An error once the stream is destroyed
 * cancels a write that may have gone out whole, and proves nothing; so does every failure of a transport's socket that
 * is no native one, which Node's TLS reaches through a JavaScript stream that reports a write's failure only after the
 * stream is destroyed.
 */
const flightEnd = (): Uint8Array => new Uint8Array(0)

/**
 * The whole flight is written corked and flushed at once; the stream is uncorked whatever the writes threw. The session
 * is ended in the step that reports its connection's end to whoever waits for it (`closed`), so a caller its close
 * resumes finds it ended.
 */
const makeSession = (
	client: PgClient,
	socket: PgSocket,
	spec: SessionSpec,
	key: BackendKey,
	firstIdle: boolean
): Session => {
	let standing: SessionStanding = "open"
	const move = (event: SessionEvent): void => {
		standing = sessionTransitions[standing][event]
	}
	/**
	 * Whether the last ReadyForQuery the session read reported no transaction (idleAt), heard ahead of pg's own handling
	 * of it, which ends the query it answers, so whoever that end resumes reads the state it left.
	 */
	let idle = firstIdle
	client.connection.prependListener("readyForQuery", (message) => {
		idle = idleAt(message)
	})
	const state = (): SessionState => sessionState(standing, idle)
	const end = (): void => {
		move("end")
	}
	/** Done once the connection has ended, the session with it (`closed`). */
	const ended = Deferred.makeUnsafe<void>()
	const connectionEnded = (): void => {
		move("end")
		Deferred.doneUnsafe(ended, Exit.void)
	}
	client.on("error", end)
	client.on("end", connectionEnded)
	const destroy = (): void => {
		destroyWire(client, socket)
		move("end")
	}
	const closed: Effect.Effect<void> = Deferred.await(ended).pipe(
		Effect.interruptible,
		Effect.onInterrupt(() => Effect.sync(destroy))
	)
	const CopyQuery = copyQueryClass(spec.driver)
	/** The session tables the session made, by their CREATE (SessionTable's first command): each made once, outside any
	 * transaction. */
	const made = new Set<EmittedText>()
	/**
	 * The stages the session copied into since its last COMMIT that committed, by their texts: a COMMIT empties each
	 * (ON COMMIT DELETE ROWS), any other end leaves their rows, which the session's next flight empties first.
	 */
	const filled = new Map<EmittedText, StageTexts>()
	const PlanQuery = planQueryClass(spec.driver)
	/**
	 * The names of the served statements the session planned before a COPY (`planned`): each planned once, generically,
	 * while every stage of the session is empty.
	 */
	const plannedNames = new Set<string>()
	/** The COPY whose data is being written, if any: retiring the session stops it (copyQueryClass). */
	let pumping: { readonly stopCopy: () => void } | undefined
	/**
	 * What the session writes ahead of a flight, each answered to none of the flight's: a zero-row COPY into each stage
	 * a flight that did not commit filled, in autocommit, whose commit empties every stage of the session in place
	 * (PreCommit_on_commit_actions truncates each ON COMMIT DELETE ROWS table its transaction reached, no new relfilenode);
	 * then the text that makes each stage the flight copies into and the session did not make, outside any transaction,
	 * once. Both only while no transaction is open, so a flight that opens one is the first to reach a new stage: a copy
	 * into a stage not made, in a flight that starts inside a transaction, is a defect.
	 */
	const ahead = (pipeline: ReadonlyArray<WireQuery>): ReadonlyArray<SessionStep> => {
		const steps: Array<SessionStep> = []
		if (idle) {
			for (const stage of filled.values()) {
				steps.push({ _tag: "empty", stage })
			}
			filled.clear()
		}
		const making = new Set<EmittedText>()
		for (const table of pipeline.flatMap(tablesOf)) {
			const create = table[0]
			if (made.has(create) || making.has(create)) {
				continue
			}
			if (!idle) {
				defect("a flight inside a transaction names a session table its session has not made")
			}
			making.add(create)
			steps.push({ _tag: "make", table })
		}
		return steps
	}
	const send: Session["send"] = (pipeline, onAnswer, onEnd, onCut, onNotice) => {
		const connection = client.connection
		let answered = 0
		let drained = false
		/**
		 * A NoticeResponse's message, its M field, which PostgreSQL sends in every one: pg types each field as maybe
		 * sent, so a notice without its message is a defect of the driver or of a peer that breaks the protocol, never one
		 * the flight reports or drops.
		 *
		 * @source https://github.com/postgres/postgres/blob/REL_19_0/doc/src/sgml/protocol.sgml#L6414-L6416
		 * @quote Message: the primary human-readable error message. This should be accurate but terse (typically one
		 * line). Always present.
		 * @verified 2026-12-12
		 */
		const noticed = (notice: { readonly message: unknown }): void => {
			onNotice(
				answered,
				typeof notice.message === "string"
					? notice.message
					: defect("a NoticeResponse without its message, a field PostgreSQL always sends")
			)
		}
		const settle = (): void => {
			if (answered < pipeline.length || !(drained || standing === "ended")) {
				return
			}
			client.off("drain", drain)
			client.off("end", drain)
			client.off("notice", noticed)
			onEnd()
		}
		const drain = (): void => {
			drained = true
			settle()
		}
		/** The refusals of the stages this flight makes, by their texts: a COPY into one answers its refusal. */
		const unmade = new Map<EmittedText, Answer>()
		const steps = ahead(pipeline)
		const answerAt = (index: number, answer: Answer): void => {
			onAnswer(index, answer)
			answered += 1
			settle()
		}
		/**
		 * Submits a COPY (copyQueryClass), and reports whether its Sync is written already, its data having fit the
		 * socket; else `resume` is called once it is.
		 */
		const copying = (
			text: EmittedText,
			rows: CopyRows,
			answer: (answer: Answer) => void,
			resume: () => void
		): boolean => {
			let stop: CopyStop | undefined
			const writing = { synced: false, waited: false }
			const query = new CopyQuery(text, rows, {
				synced: () => {
					pumping = undefined
					writing.synced = true
					if (writing.waited) {
						resume()
					}
				},
				stopped: (why) => {
					stop = why
					if (why._tag === "threw") {
						move("retire")
					}
				}
			})
			pumping = query
			submitQuery(client, spec, query, keptRows, (heard) => {
				answer(stop === undefined ? heard : stoppedAnswer(stop))
			})
			writing.waited = !writing.synced
			return writing.synced
		}
		/**
		 * Writes what is at `position` of the flight, the session's steps (`ahead`) then the pipeline's queries, and
		 * reports whether the next may follow in the same write: false for a COPY whose data waits for the socket, the
		 * flight then written on from the position after it once that COPY's Sync is written.
		 */
		/** The first refusal of the flight's plans (`planned`), or none. */
		let planRefused:
			| { readonly kind: "none" }
			| { readonly kind: "refused"; readonly answer: Answer } = {
			kind: "none"
		}
		/**
		 * Plans each served statement after the flight's first COPY that the session has not planned (PlanQuery), before
		 * that COPY, every stage of the session empty then: the session's steps (`ahead`) empty every stage a flight that
		 * did not commit filled, and no COPY of the flight has run. An empty stage made by the session and never counted
		 * is sized at ten pages of its rows' width (tableam.c table_block_relation_estimate_size, reltuples -1), whatever
		 * the call copies into it, so a statement's generic plan, built once and reused (plancache.c), is the same for a
		 * first call of one row and one of 850,000. A plan answers to no query of the flight's own: its refusal is the
		 * flight's first (`planRefused`), which the COPY written right after the plans answers in place of the 25P02 its
		 * transaction, aborted by the refusal, gives it.
		 */
		const planned = (from: number): void => {
			for (const query of pipeline.slice(from)) {
				if (query._tag === "prepared" && !plannedNames.has(query.text.name)) {
					plannedNames.add(query.text.name)
					submitQuery(client, spec, new PlanQuery(query), keptRows, (answer) => {
						if (answer._tag !== "result" && planRefused.kind === "none") {
							planRefused = { kind: "refused", answer }
						}
					})
				}
			}
		}
		const firstCopy = pipeline.findIndex((query) => query._tag === "copy")
		const writeAt = (position: number): boolean => {
			const step = steps[position]
			if (step !== undefined) {
				switch (step._tag) {
					case "empty":
						return copying(step.stage.copy, noCopyRows, unread, () => {
							writeFrom(position + 1)
						})
					case "make": {
						const create = step.table[0]
						for (const [at, command] of step.table.entries()) {
							submitConfig(client, spec, controlQuery(command), keptRows, (answer) => {
								if (answer._tag !== "result") {
									unmade.set(create, unmade.get(create) ?? answer)
								} else if (at === step.table.length - 1 && !unmade.has(create)) {
									made.add(create)
								}
							})
						}
						return true
					}
				}
			}
			const index = position - steps.length
			const query = defined(pipeline[index], "a flight's query at its position")
			switch (query._tag) {
				case "control":
				case "prepared":
				case "oneShot":
					submit(client, spec, query, (answer) => {
						if (committed(query, answer)) {
							filled.clear()
						}
						answerAt(index, answer)
					})
					return true
				case "make":
					answerAt(index, madeAnswer)
					return true
				case "copy": {
					if (index === firstCopy) {
						planned(index + 1)
					}
					const stage = query.step.stage
					filled.set(stage.create, stage)
					return copying(
						stage.copy,
						query.step.rows,
						(answer) => {
							answerAt(
								index,
								planRefused.kind === "refused"
									? planRefused.answer
									: answer._tag === "refused"
										? (unmade.get(stage.create) ?? answer)
										: answer
							)
						},
						() => {
							writeFrom(position + 1)
						}
					)
				}
			}
		}
		/**
		 * Writes the flight from `from` in one corked write, up to the first COPY whose data waits for the socket
		 * (writeAt); the flight's last write ends with flightEnd.
		 */
		const writeFrom = (from: number): void => {
			connection.stream.cork()
			const written = Result.try(() => {
				const total = steps.length + pipeline.length
				for (let position = from; position < total; position++) {
					if (!writeAt(position)) {
						return
					}
				}
				connection.stream.write(flightEnd(), (error) => {
					if (Predicate.isError(error) && !connection.stream.destroyed) {
						onCut()
					}
				})
			})
			connection.stream.uncork()
			if (Result.isFailure(written)) {
				throw written.failure
			}
		}
		client.on("drain", drain)
		client.on("end", drain)
		client.on("notice", noticed)
		writeFrom(0)
	}
	return {
		backendPid: key.processId,
		role: spec.role,
		controls: spec.controls,
		flightMaxBytes: flightMaxBytes,
		messageMaxBytes: messageMaxBytes,
		cancel: cancelRequest(spec, key),
		state,
		retire: () => {
			move("retire")
			pumping?.stopCopy()
		},
		destroy,
		closed,
		close: Effect.suspend((): Effect.Effect<void> => {
			switch (state()) {
				case "open":
				case "inTransaction":
					client.end(terminated)
					return closed
				case "retired":
				case "ended":
					return Effect.sync(destroy)
			}
		}),
		send
	}
}

/**
 * A session from a client pg has just connected over `socket`, at its first ReadyForQuery, whose report is `idle`: its
 * BackendKeyData must be there.
 */
const sessionOf = (
	client: PgClient,
	socket: PgSocket,
	spec: SessionSpec,
	idle: boolean
): Session | undefined => {
	const key = backendKeyOf(client)
	return key === undefined ? undefined : makeSession(client, socket, spec, key, idle)
}

/**
 * What the owner of a client class learns of each client it constructs: `opened`, the client and the socket the
 * transport opened for it, as it is constructed; and `ready`, the client and its session once the server has answered
 * its startup and sent its BackendKeyData, before pg hands the client to anyone: a client the server sent none is no
 * session, and `ready` hears nothing of it.
 */
interface ClientHooks {
	readonly opened: (client: PgClient, socket: PgSocket) => void
	readonly ready: (client: PgClient, session: Session) => void
}

/**
 * The client class of the sessions over `spec`, derived from the driver's own Client. pg's Pool constructs each client
 * with its own copy of its options, from which it hides the password, and reads `connectionTimeoutMillis` from those
 * options as its own bound on the wait for a free client; so a client takes its configuration from here instead, with
 * no connect timeout (clientConfig), and the wait stays the lease's. Each client opens its socket for its transport
 * (openSocket) as it is constructed. An `error` event of a client in use is also the failure of its queries, which their callbacks
 * receive, so the event is dropped rather than left to crash the process. A connection that failed is destroyed: pg
 * leaves it open when the failure is the client's own, a rejected password function or a SCRAM proof that does not
 * verify. The client's password runs under the services of the attempt that constructs it until its connection is set
 * up, and under `own` after.
 *
 * The session is made at the first ReadyForQuery, by a listener the constructor adds before pg's own, so it is there
 * before pg calls back whoever asked for the client (ClientHooks.ready). Once pg upgrades the connection to TLS, every
 * error the TLS socket raises before its handshake completes joins `handshakes`, by a listener ahead of pg's, which
 * fails the attempt with it.
 */
export const sessionClient = (
	spec: SessionSpec,
	attempt: AttemptServices,
	handshakes: Handshakes,
	hooks: ClientHooks
): new () => PgClient => {
	class SessionClient extends spec.driver.Client {
		constructor() {
			const services: AttemptServices = { current: attempt.current, own: attempt.own }
			const socket = openSocket(spec.transport)
			super(clientConfig(spec, socket, passwordOf(spec, services)))
			hooks.opened(this, socket)
			this.connection.once("sslconnect", () => {
				const secure = this.connection.stream
				const handshake = { done: false }
				secure.once("secureConnect", () => {
					handshake.done = true
					const lacks = policyChecked(secure)
					if (lacks !== undefined) {
						this.connection.emit("error", new TlsRefused({ fault: { kind: "policy", lacks } }))
					}
				})
				secure.prependListener("error", (error: unknown) => {
					if (!handshake.done && tlsRaised(error)) {
						handshakes.add(error)
					}
				})
			})
			this.connection.once("readyForQuery", (message) => {
				services.current = services.own
				const session = sessionOf(this, socket, spec, idleAt(message))
				if (session !== undefined) {
					hooks.ready(this, session)
				}
			})
			this.on("error", () => undefined)
			this.connection.on("error", () => {
				destroyWire(this, socket)
			})
		}
	}
	switch (spec.transport.kind) {
		case "directTls":
			return credentialClient(SessionClient, spec.transport.credential, spec.role, attempt)
		case "unixSocket":
		case "webSocket":
			return SessionClient
	}
}

/**
 * The client class of a network connection's credential over `Base`: a password's, `Base` itself, whose password
 * function pg holds (passwordOf); a bearer token's, a bearer client (bearerClient) holding the token's function, which
 * pg never holds.
 */
const credentialClient = (
	Base: new () => PgClient,
	credential: ParsedDirectTls["credential"],
	role: string,
	attempt: AttemptServices
): new () => PgClient => {
	switch (credential.kind) {
		case "password":
			return Base
		case "bearer":
			return bearerClient(Base, networkPassword(credential.token, role, attempt))
	}
}

/**
 * `credential` called now, as its client is constructed and before its socket opens, its one answer handed to the
 * exchange that asks for it: a bearer token is fetched while the connection and its TLS handshake are made, so the
 * server's authentication timeout runs only from the SASL exchange, which waits for a token already on its way (a
 * token exchange slower than the handshake is waited for from where it stands, not begun). A rejection the exchange
 * never asks for, its connection failed first, is dropped here and nowhere surfaces: the attempt fails with its own.
 */
const fetchedNow = (credential: () => Promise<string>): Promise<string> => {
	const token = credential()
	token.catch(() => undefined)
	return token
}

/** The SASL mechanism a bearer connection signs in by (RFC 7628), the one it accepts. */
const oauthBearer = "OAUTHBEARER"

/** The separator of an OAUTHBEARER message's key-value pairs, and its one dummy byte: 0x01 (RFC 7628 section 3.1). */
const kvsep = "\x01"

/**
 * A SASLInitialResponse message (type p): the mechanism's name, NUL-terminated, then the initial response's length as
 * an Int32 and its bytes.
 */
const saslInitialResponse = (mechanism: string, response: string): Uint8Array => {
	const name = Buffer.from(`${mechanism}\0`, "utf8")
	const data = Buffer.from(response, "utf8")
	const frame = Buffer.alloc(1 + 4 + name.length + 4 + data.length)
	frame.writeUInt8(0x70, 0)
	frame.writeInt32BE(4 + name.length + 4 + data.length, 1)
	name.copy(frame, 5)
	frame.writeInt32BE(data.length, 5 + name.length)
	data.copy(frame, 9 + name.length)
	return frame
}

/** A SASLResponse message (type p) carrying `data` as it is. */
const saslResponse = (data: string): Uint8Array => {
	const bytes = Buffer.from(data, "utf8")
	const frame = Buffer.alloc(1 + 4 + bytes.length)
	frame.writeUInt8(0x70, 0)
	frame.writeInt32BE(4 + bytes.length, 1)
	bytes.copy(frame, 5)
	return frame
}

/**
 * The OAUTHBEARER initial client response for `token` (RFC 7628 section 3.1): the GS2 header `n,,` (no channel binding,
 * no authorization identity), then `auth=Bearer <token>`, the pair and the message each ended by kvsep.
 */
const bearerResponse = (token: string): string =>
	Arr.join(["n,,", kvsep, "auth=Bearer ", token, kvsep, kvsep], "")

/**
 * Whether `token` is an RFC 6750 b64token, the one form OAUTHBEARER's `auth` value carries: one or more of letters,
 * digits and `-._~+/`, then any number of `=`. Nothing else can stand between kvsep bytes.
 */
const isB64Token = (token: string): boolean => {
	let padded = false
	for (let i = 0; i < token.length; i++) {
		const c = token.charCodeAt(i)
		if (c === 0x3d) {
			padded = i > 0
			if (!padded) {
				return false
			}
			continue
		}
		const ordinary =
			Num.between(c, { minimum: 0x30, maximum: 0x39 }) ||
			Num.between(c, { minimum: 0x41, maximum: 0x5a }) ||
			Num.between(c, { minimum: 0x61, maximum: 0x7a }) ||
			c === 0x2d ||
			c === 0x2e ||
			c === 0x5f ||
			c === 0x7e ||
			c === 0x2b ||
			c === 0x2f
		if (!ordinary || padded) {
			return false
		}
	}
	return token.length > 0
}

/** The mechanisms an AuthenticationSASL offered, as pg 8.23 parses them; none where it holds no list of texts. */
const mechanismsOf = (message: unknown): ReadonlyArray<string> => {
	if (!Predicate.hasProperty(message, "mechanisms") || !Arr.isArray(message.mechanisms)) {
		return []
	}
	return Arr.filter(message.mechanisms, Predicate.isString)
}

/** The data of an AuthenticationSASLContinue, as pg 8.23 parses it into text; empty where it holds none. */
const continueData = (message: unknown): string =>
	Predicate.hasProperty(message, "data") && Predicate.isString(message.data) ? message.data : ""

/**
 * The name pg 8.23 gives an authentication request it hands a handler (pg-protocol MessageName, PostgreSQL's name of
 * the message with its first letter lower-cased), as a refusal names what the server asked for; a generic name where
 * the message carries none.
 */
const requestName = (message: unknown): string =>
	Predicate.hasProperty(message, "name") && Predicate.isString(message.name)
		? message.name
		: "an authentication request"

/** Whether a client's stream is TLS whose handshake verified the server: encrypted, and authorized. */
const verifiedTls = (stream: unknown): boolean =>
	Predicate.hasProperty(stream, "encrypted") &&
	stream.encrypted === true &&
	Predicate.hasProperty(stream, "authorized") &&
	stream.authorized === true

/**
 * Where a bearer client's exchange stands: `waiting` for the server's AuthenticationSASL, `sent` its initial response,
 * or `ended`, refused or failed, so no later message of the server's is answered.
 */
type BearerState = "waiting" | "sent" | "ended"

/**
 * A client that signs in by SASL OAUTHBEARER alone (RFC 7628), over a network transport whose credential is a
 * bearer token. pg 8.23 speaks only SCRAM, so the class answers the server's authentication requests itself, in place
 * of pg's own handlers, which pg binds by these names when it connects (lib/client.js _attachListeners):
 * - AuthenticationSASL: refused unless it offers OAUTHBEARER (BearerUnoffered) and the connection is TLS whose
 *   certificate verified (BearerChannelUnverified); then the token, fetched for this attempt from `credential`, the
 *   token's function, as the client was constructed, before its socket opened (fetchedNow), is awaited, refused
 *   unless it is a b64token (BearerMalformed), and sent as the initial response (bearerResponse).
 *   The token is sent nowhere else and kept by nothing but the client: pg's password function, which any password
 *   request of pg's reads, is the client's own PasswordAsked (passwordOf), never the token.
 * - AuthenticationSASLContinue after the initial response: the server's error (RFC 7628 section 3.2.2). The client
 *   answers it with the dummy byte the exchange requires, and the server's FATAL that follows, or the connection's end,
 *   whichever comes first, ends the attempt with the error as the server sent it (BearerRefused).
 * - Anything else, a password request by any method, a SASLContinue before the initial response or a SASLFinal, which
 *   OAUTHBEARER never sends: refused (BearerUnoffered), nothing sent, and no fallback to another mechanism.
 * Success is the server's AuthenticationOk, which pg handles.
 */
const bearerClient = (
	Base: new () => PgClient,
	credential: () => Promise<string>
): new () => PgClient =>
	class BearerClient extends Base {
		#state: BearerState = "waiting"
		readonly #token: Promise<string>

		constructor() {
			const fetched = fetchedNow(credential)
			super()
			this.#token = fetched
		}

		/** Ends the attempt with `error`, once: pg fails the startup with it, and the connection is destroyed. */
		#fail(error: unknown): void {
			if (this.#state === "ended") {
				return
			}
			this.#state = "ended"
			this.connection.emit("error", error)
		}

		_handleAuthSASL(message: unknown): void {
			const offered = mechanismsOf(message)
			if (this.#state !== "waiting" || !offered.includes(oauthBearer)) {
				this.#fail(new BearerUnoffered({ asked: ["SASL", ...offered] }))
				return
			}
			if (
				!verifiedTls(this.connection.stream) ||
				policyChecked(this.connection.stream) !== undefined
			) {
				this.#fail(new BearerChannelUnverified())
				return
			}
			this.#token.then(
				(token) => {
					if (this.#state !== "waiting") {
						return
					}
					if (!isB64Token(token)) {
						this.#fail(new BearerMalformed())
						return
					}
					this.#state = "sent"
					this.connection.stream.write(
						saslInitialResponse(oauthBearer, bearerResponse(token)),
						() => undefined
					)
				},
				(error: unknown) => {
					this.#fail(error)
				}
			)
		}

		_handleAuthSASLContinue(message: unknown): void {
			if (this.#state !== "sent") {
				this.#fail(new BearerUnoffered({ asked: ["AuthenticationSASLContinue"] }))
				return
			}
			const status = continueData(message)
			const refused = (): void => {
				this.#fail(new BearerRefused({ status }))
			}
			this.connection.prependOnceListener("errorMessage", refused)
			this.connection.prependOnceListener("end", refused)
			this.connection.stream.write(saslResponse(kvsep), () => undefined)
		}

		_handleAuthSASLFinal(): void {
			this.#fail(new BearerUnoffered({ asked: ["AuthenticationSASLFinal"] }))
		}

		_handleAuthCleartextPassword(): void {
			this.#fail(new BearerUnoffered({ asked: ["AuthenticationCleartextPassword"] }))
		}

		_handleAuthMD5Password(message: unknown): void {
			this.#fail(new BearerUnoffered({ asked: [requestName(message)] }))
		}
	}

/** A client end's callback that wants nothing: pg calls it once the connection has ended. */
export const terminated = (): void => undefined

/**
 * The wait for every one of `sessions` to close (Session closed), each a Terminate on its way, all at once and
 * interruptible as one. Interrupted, it destroys every one of them still open before it ends, whether or not the
 * wait for that one had begun: a wait interrupted before its own fiber ran never reaches the destroy its `closed`
 * holds, so a pool's release in a fiber already interrupted, the case of every scope an interruption closes, would
 * return with idle sessions open, their backends alive past the release.
 */
export const closedAll = (sessions: ReadonlyArray<Session>): Effect.Effect<void> =>
	Effect.all(
		Arr.map(sessions, (session) => session.closed),
		{ concurrency: "unbounded", discard: true }
	).pipe(
		Effect.interruptible,
		Effect.onInterrupt(() =>
			Effect.sync(() => {
				for (const session of sessions) {
					session.destroy()
				}
			})
		)
	)

/**
 * One session outside any pool over `spec`, closed with the scope as every session grizzle is done with is (Session
 * close): its Terminate written, then the wait for the server's close, which the server makes only once the session's
 * backend has exited, so a DROP DATABASE after `grizzle migrate` finds no backend of its session. `attach` is handed its
 * client once it is connected and before the session is returned, so a listener it adds misses nothing the session
 * receives, and what it makes of the client is returned beside the session. The attempt is interruptible.
 */
const connectOne = <A>(
	spec: SessionSpec,
	attach: (client: PgClient) => A
): Effect.Effect<
	{ readonly session: Session; readonly attached: A },
	ConnectRefusal,
	Scope.Scope
> =>
	Effect.uninterruptibleMask((restore) =>
		Effect.gen(function* () {
			const context = yield* Effect.context()
			const services: Runner = context.pipe(Effect.runPromiseWith)
			const sockets: Array<PgSocket> = []
			const sessions: Array<Session> = []
			const handshakes: Handshakes = new WeakSet()
			const SessionClient = sessionClient(spec, { current: services, own: services }, handshakes, {
				opened: (_client, socket) => {
					sockets.push(socket)
				},
				ready: (_client, session) => {
					sessions.push(session)
				}
			})
			const client = new SessionClient()
			const destroy = (): void => {
				client.connection.stream.destroy()
				for (const socket of sockets) {
					socket.destroy()
				}
			}
			const connected = Effect.callback<void, ConnectRefusal>((resume) => {
				client.connect((error: unknown) => {
					resume(
						error === null || error === undefined
							? Effect.void
							: attemptFailed(spec, handshakes, error)
					)
				})
				return Effect.sync(destroy)
			})
			yield* Effect.onError(restore(connected), () => Effect.sync(destroy))
			const [session] = sessions
			if (session === undefined) {
				destroy()
				return yield* new NoCancelKey()
			}
			yield* Effect.addFinalizer(() => session.close)
			return { session, attached: attach(client) }
		})
	)

/**
 * One session outside any pool (the migration owner's, the live leader's), an owner's, which starts under no options of
 * a login's, closed with the scope (connectOne).
 */
export const connectSession = (
	given: Omit<SessionSpec, "startup">
): Effect.Effect<Session, ConnectRefusal, Scope.Scope> =>
	Effect.map(
		connectOne({ ...given, startup: { kind: "owner" } }, () => undefined),
		(connected) => connected.session
	)

/**
 * One session of a login outside its pool, under the login's startup (SessionSpec `startup`), closed with the scope
 * (connectOne): the session a pool settles a write's doubted COMMIT on (wire/settle.ts), which holds no permit of the
 * pool, so a settle never waits behind the sessions it settles.
 */
export const connectLoginSession = (
	spec: SessionSpec
): Effect.Effect<Session, ConnectRefusal, Scope.Scope> =>
	Effect.map(
		connectOne(spec, () => undefined),
		(connected) => connected.session
	)

/**
 * What a listening session reports, each in pg's own event, in the order the server sent it: `notified`, the payload of
 * a notification on a channel it listens on, where pg read one, a notification of none heard by no hook; and `ended`,
 * once, when its connection ends, lost, ended by the server or destroyed, after which nothing more is notified.
 */
export interface ListenHooks {
	readonly notified: (payload: string) => void
	readonly ended: () => void
}

/**
 * A listening session outside any pool (adapter/live/listen.ts), the installation's decoder login's, an owner's, which
 * starts under no login's options, closed with the scope (connectOne), its hooks attached before the session is
 * returned, so every notification it receives and its end are reported once it LISTENs. A connection the network drops
 * without a word is found only by the transport's own keepalive (Transport.open), for which grizzle sets no interval.
 */
export const connectListener = (
	given: Omit<SessionSpec, "startup">,
	hooks: ListenHooks
): Effect.Effect<Session, ConnectRefusal, Scope.Scope> =>
	Effect.map(
		connectOne({ ...given, startup: { kind: "owner" } }, (client) => {
			client.on("notification", (message) => {
				const payload = message.payload
				if (payload !== undefined) {
					hooks.notified(payload)
				}
			})
			client.once("end", hooks.ended)
		}),
		(connected) => connected.session
	)
/**
 * How a query on a replication connection failed: the server refused it, the session ended under it, or pg would not
 * send it or answered what the connection cannot account for (DriverFailure).
 */
export type ReplicationFailure = ServerError | ConnectionLost | DriverFailure

/**
 * A replication query's end with no ErrorResponse, by whether its connection ended, as batch.ts `broken` reads a
 * pipeline's by its session's state: a stream destroyed, or whose read side ended, is the connection's loss; a stream
 * still standing is pg's own refusal of the query, a DriverFailure and never a transport loss.
 */
const unexplained = (client: PgClient): ConnectionLost | DriverFailure =>
	client.connection.stream.destroyed || client.connection.stream.readableEnded
		? new ConnectionLost({ ended: { by: "transport" } })
		: new DriverFailure()

/** The failure an answer that is no result reads as on `client`'s replication connection. */
const replicationFailure = (
	client: PgClient,
	answer: Exclude<Answer, { readonly _tag: "result" | "unreadable" }>
): ReplicationFailure => {
	switch (answer._tag) {
		case "refused":
			return answer.error
		case "terminated":
			return new ConnectionLost({
				ended: { by: "server", error: answer.error }
			})
		case "failed":
		case "encoding":
			return unexplained(client)
	}
}

/**
 * The live leader's replication connection (adapter/live/leader.ts): a walsender of the database, which reads only
 * simple Queries, SQL or a replication command, each sent alone and waited for, either for its completion alone
 * (`run`), whose rows none of the leader's reads, a slot's creation answering a NULL snapshot name among them, or for
 * its rows (`read`), a row it cannot read its failure; then the one stream START_REPLICATION opens (`stream`), each
 * CopyData of which is handed to `data` the moment it arrives, as the bytes it carries, and which ends only in failure,
 * the server's refusal, the session's end, or the server ending the stream; and the replies the stream takes, each one
 * CopyData (`reply`), written by pg's own writer of one (copyWriterOf).
 */
export interface ReplicationSession {
	readonly run: (text: EmittedText | ReplicationCommand) => Effect.Effect<void, ReplicationFailure>
	readonly read: (
		text: EmittedText
	) => Effect.Effect<OutputRows, ReplicationFailure | UnreadableAnswer>
	readonly stream: (
		start: ReplicationCommand,
		data: (chunk: Uint8Array) => void
	) => Effect.Effect<never, ReplicationFailure | ReplicationEnded>
	readonly reply: (chunk: Uint8Array) => void
}

/**
 * One simple Query on a replication connection, sent alone, as it completed: its rows, or rows it could not read; its
 * refusal or the session's end its failure. A query outside a transaction block runs in its own, which its completion
 * committed.
 */
const completed = (
	client: PgClient,
	spec: SessionSpec,
	text: EmittedText | ReplicationCommand
): Effect.Effect<Extract<Answer, { readonly _tag: "result" | "unreadable" }>, ReplicationFailure> =>
	Effect.callback((resume) => {
		submitConfig(client, spec, controlQuery(text), keptRows, (answer) => {
			switch (answer._tag) {
				case "result":
				case "unreadable":
					resume(Effect.succeed(answer))
					return
				case "refused":
				case "terminated":
				case "failed":
				case "encoding":
					resume(Effect.fail(replicationFailure(client, answer)))
			}
		})
	})

/**
 * The writer of one CopyData message on a client's connection, pg 8.23's `sendCopyFromChunk` (lib/connection.js), which
 * its types leave out: read once, checked, and bound to the connection; none where pg has no such member. pg-protocol's
 * writer copies the chunk by Buffer's own `copy` (buffer-writer.js Writer.add), which a plain Uint8Array lacks, so each
 * chunk is handed over as a Buffer viewing its bytes, never a copy of them.
 */
const copyWriterOf = (client: PgClient): ((chunk: Uint8Array) => void) | undefined => {
	const connection: unknown = client.connection
	if (!Predicate.hasProperty(connection, "sendCopyFromChunk")) {
		return undefined
	}
	const write: unknown = connection.sendCopyFromChunk
	return Predicate.isFunction(write)
		? (chunk) => {
				Reflect.apply(write, connection, [
					Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength)
				])
			}
		: undefined
}

/** The bytes a CopyData message carries, as pg 8.23 parses it (pg-protocol copyData's `chunk`). */
const copyChunk = (message: unknown): Uint8Array | undefined =>
	Predicate.hasProperty(message, "chunk") && message.chunk instanceof Uint8Array
		? message.chunk
		: undefined

/**
 * A replication session over `client` (ReplicationSession). The stream is pg's own Submittable, which pg makes the
 * client's active query (client.js _pulseQueryQueue) and hands every CopyData it reads (_handleCopyData), the
 * CopyBothResponse before them being a message pg reads and leaves to no one; its every other handler is the end of
 * the stream: an ErrorResponse its refusal, the connection's end its loss, pg's own error on a connection still
 * standing, or a CopyData that carries no chunk, a DriverFailure (unexplained), a ReadyForQuery the server's end of it.
 */
const replicationOf = (
	client: PgClient,
	spec: SessionSpec,
	write: (chunk: Uint8Array) => void
): ReplicationSession => ({
	run: (text) => Effect.asVoid(completed(client, spec, text)),
	read: (text) =>
		Effect.flatMap(completed(client, spec, text), (answer) =>
			answer._tag === "result"
				? Effect.succeed(answer.outcome.rows)
				: Effect.fail(new UnreadableAnswer({ index: 0, what: unreadableCells, fate: "committed" }))
		),
	stream: (start, data) =>
		Effect.callback<never, ReplicationFailure | ReplicationEnded>((resume) => {
			const finished = (): void => {
				resume(Effect.fail(new ReplicationEnded()))
			}
			client.query({
				submit: (connection) => {
					connection.query(start)
				},
				handleCopyData: (message: unknown) => {
					const chunk = copyChunk(message)
					if (chunk === undefined) {
						resume(Effect.fail(new DriverFailure()))
						return
					}
					data(chunk)
				},
				handleError: (error: unknown) => {
					const answer = errorAnswer(spec.driver, error)
					resume(
						Effect.fail(
							answer._tag === "result" || answer._tag === "unreadable"
								? unexplained(client)
								: replicationFailure(client, answer)
						)
					)
				},
				handleReadyForQuery: finished,
				handleRowDescription: unread,
				handleDataRow: unread,
				handleCommandComplete: unread,
				handleEmptyQuery: unread,
				handlePortalSuspended: unread,
				handleCopyInResponse: finished
			})
		}),
	reply: write
})

/**
 * The live leader's replication connection, outside any pool: a session of `given`'s role, the decoder login, which
 * starts as a walsender of its database and states no login's options (Startup), closed with the scope (connectOne).
 */
export const connectReplication = (
	given: Omit<SessionSpec, "startup">
): Effect.Effect<ReplicationSession, ConnectRefusal, Scope.Scope> => {
	const spec: SessionSpec = { ...given, startup: { kind: "replication" } }
	return Effect.flatMap(
		connectOne(spec, (client) => ({ client, write: copyWriterOf(client) })),
		({ attached: { client, write } }) =>
			write === undefined
				? Effect.fail(new DriverRefused({ said: "the driver's connection writes no CopyData" }))
				: Effect.succeed(replicationOf(client, spec, write))
	)
}

/**
 * A step of a copying session's transaction (CopyingSession): a statement, sent alone as a simple Query and waited for
 * to complete, its rows unread; or a COPY FROM STDIN, sent alone as one, whose data, `data`, is written as one CopyData
 * and a CopyDone once the server answers CopyInResponse. COPY data is no statement's text: no setting of the server's
 * logs it (PostgreSQL 19 src/backend/tcop/postgres.c logs a statement's text and its parameters, never the CopyData a
 * COPY reads), and pg_stat_statements records the COPY's text alone.
 */
export type CopyingStep =
	| { readonly kind: "statement"; readonly text: EmittedText }
	| { readonly kind: "copy"; readonly text: EmittedText; readonly data: Uint8Array }

/**
 * An owner's session outside any pool, unpipelined, that runs one transaction of steps (CopyingStep): BEGIN at a
 * snapshot per statement, each step in order, then COMMIT, each sent alone and waited for. A failure leaves the
 * transaction as it stood, aborted or open, and the session is used no more: its scope closes it, and the server rolls
 * the transaction back as its backend exits.
 */
export interface CopyingSession {
	readonly transaction: (
		steps: Arr.NonEmptyReadonlyArray<CopyingStep>
	) => Effect.Effect<void, ReplicationFailure>
}

/**
 * The writers of a COPY's data on a client's connection, pg 8.23's `sendCopyFromChunk` and `endCopyFrom`
 * (lib/connection.js), which its types leave out: read once, checked and bound to the connection, the chunk handed over
 * as a Buffer viewing its bytes (copyWriterOf); none where pg has no such members.
 */
const copyInOf = (
	client: PgClient
): { readonly chunk: (chunk: Uint8Array) => void; readonly done: () => void } | undefined => {
	const chunk = copyWriterOf(client)
	const connection: unknown = client.connection
	if (chunk === undefined || !Predicate.hasProperty(connection, "endCopyFrom")) {
		return undefined
	}
	const end: unknown = connection.endCopyFrom
	return Predicate.isFunction(end)
		? {
				chunk,
				done: () => {
					Reflect.apply(end, connection, [])
				}
			}
		: undefined
}

/**
 * One COPY FROM STDIN on a copying session, sent alone as a simple Query, its data written once the server asks for it
 * (`write`), complete at the ReadyForQuery that ends it; an ErrorResponse its refusal, the connection's end its loss.
 * The COPY is pg's own Submittable, which pg makes the client's active query and hands the CopyInResponse.
 */
const copiedIn = (
	client: PgClient,
	spec: SessionSpec,
	text: EmittedText,
	write: (connection: unknown) => void
): Effect.Effect<void, ReplicationFailure> =>
	Effect.callback<void, ReplicationFailure>((resume) => {
		client.query({
			submit: (connection) => {
				connection.query(text)
			},
			handleCopyInResponse: write,
			handleError: (error: unknown) => {
				const answer = errorAnswer(spec.driver, error)
				resume(
					Effect.fail(
						answer._tag === "result" || answer._tag === "unreadable"
							? unexplained(client)
							: replicationFailure(client, answer)
					)
				)
			},
			handleReadyForQuery: () => {
				resume(Effect.void)
			},
			handleRowDescription: unread,
			handleDataRow: unread,
			handleCommandComplete: unread,
			handleEmptyQuery: unread,
			handlePortalSuspended: unread,
			handleCopyData: unread
		})
	})

/** A copying session over `client` (CopyingSession), its COPYs' data written by `copyIn`. */
const copyingOf = (
	client: PgClient,
	spec: SessionSpec,
	copyIn: { readonly chunk: (chunk: Uint8Array) => void; readonly done: () => void }
): CopyingSession => {
	const step = (s: CopyingStep): Effect.Effect<void, ReplicationFailure> => {
		switch (s.kind) {
			case "statement":
				return Effect.asVoid(completed(client, spec, s.text))
			case "copy":
				return copiedIn(client, spec, s.text, () => {
					copyIn.chunk(s.data)
					copyIn.done()
				})
		}
	}
	return {
		transaction: (steps) =>
			Effect.forEach(
				[
					{ kind: "statement", text: spec.controls.begin.write.text } satisfies CopyingStep,
					...steps,
					{ kind: "statement", text: spec.controls.commit.text } satisfies CopyingStep
				],
				step,
				{ discard: true }
			)
	}
}

/**
 * A copying session (CopyingSession) outside any pool, an owner's, which starts under the owner's options, unpipelined
 * (wireModeOf), closed with the scope (connectOne).
 */
export const connectCopying = (
	given: Omit<SessionSpec, "startup">
): Effect.Effect<CopyingSession, ConnectRefusal, Scope.Scope> => {
	const spec: SessionSpec = { ...given, startup: { kind: "copying" } }
	return Effect.flatMap(
		connectOne(spec, (client) => ({ client, copyIn: copyInOf(client) })),
		({ attached: { client, copyIn } }) =>
			copyIn === undefined
				? Effect.fail(new DriverRefused({ said: "the driver's connection writes no COPY data" }))
				: Effect.succeed(copyingOf(client, spec, copyIn))
	)
}

/** Where a login's sessions connect: the driver, the transport with its credential, the database and the login role. */
export type LoginConnection = Omit<SessionSpec, "startup" | "controls">
