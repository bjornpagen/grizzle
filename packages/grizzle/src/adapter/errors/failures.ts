import type { MatchFlags } from "@bjornpagen/grizzle-text/regex/parse"
import * as Arr from "effect/Array"
import * as Data from "effect/Data"
import * as Rec from "effect/Record"
import type { RefusedVariable } from "#adapter/connection/environment.ts"
import type { CredentialRefused, CredentialUnavailable } from "#adapter/errors/credential.ts"
import type { Law, BrokenLaws, Witness } from "#compiler/plan/change.ts"
import type {
	CodecFault,
	ColumnIdent,
	ConstraintName,
	DomainName,
	Identifier,
	IdentityKind,
	FactsBound,
	LiteralBound,
	RelationIdent,
	Sqlstate,
	StageBound
} from "#compiler/plan/common.ts"
import {
	admittedIdentifier,
	type CallInputFault,
	type InputBound,
	type InputShape,
	namedLaws,
	type ParamPlace,
	paramPlaceText,
	type PatternRefusal,
	patternRefusalText,
	type RolePrefixFault,
	rolePrefixFaultText
} from "#compiler/plan/runtime.ts"

/**
 * The reasons of grizzle's errors, and the wire's own classification of a flight's failure.
 *
 * Every error the public API's channels name (execution.ts) carries what happened as its `reason`: one of the classes
 * here, each a Data.TaggedError, so Effect.catchReason, catchReasons and unwrapReason reach it, and each rendering
 * its own `message`. A reason states only what happened, as data: whatever follows from it (an error's stage) is a
 * getter, never a stored field. `cause` is only a foreign value wrapped: what a credential Effect
 * (CredentialRefused, CredentialUnavailable) or the layer's verify (TokenRefused) failed with or threw. The adapter classifies each failure once,
 * where it happens: a connection attempt where pg reports it (wire/session.ts), a statement's answer where its flight
 * drains (wire/batch.ts), a catalog read where its rows are parsed (wire/statement.ts).
 *
 * Each class is its value's one constructor, the adapter's and the public barrel's alike, so an application's test
 * builds the exact value grizzle fails with. A constructor that reads a name the server or the installation gave (a
 * ServerError's report, a reason's constraint, a StaleSnapshot's fingerprint) admits it as the installed name it is,
 * so no caller holds a brand to build one.
 */

/**
 * A text field of an ErrorResponse, DETAIL or HINT: what the server said, or nothing, where it gave none or gave it
 * empty, which says nothing as an absent one does.
 */
export type ReportedText =
	| { readonly _tag: "Said"; readonly text: string }
	| { readonly _tag: "Unsaid" }

/** The text field of an ErrorResponse the server did not give. */
export const unsaid: ReportedText = { _tag: "Unsaid" }

/** An identity field of an ErrorResponse: the installed name it names, or none, where the server named none. */
export type ReportedName<N> =
	| { readonly _tag: "Named"; readonly name: N }
	| { readonly _tag: "Unnamed" }

/** The identity field of an ErrorResponse the server did not name. */
const unnamed: ReportedName<never> = { _tag: "Unnamed" }

/**
 * An ErrorResponse as the server wrote it: its SQLSTATE (Sqlstate.parse), its message, and each field it named or
 * gave, the constraint, the schema, the table, the column, the data type, DETAIL, HINT and the routine of the server's
 * source that raised it, each ReportedText, unsaid where it gave none. Every field is stated.
 */
export interface ErrorResponse {
	readonly sqlstate: Sqlstate
	readonly message: string
	readonly routine: ReportedText
	readonly constraint: ReportedText
	readonly schema: ReportedText
	readonly table: ReportedText
	readonly column: ReportedText
	readonly dataType: ReportedText
	readonly detail: ReportedText
	readonly hint: ReportedText
}

/** A field as the server gave it: an empty one says nothing, as an absent one does. */
const said = (field: ReportedText): ReportedText =>
	field._tag === "Said" && field.text === "" ? unsaid : field

/** A name the server gave, as the installed name it is, or none where it named none. */
const named = <K extends IdentityKind>(field: ReportedText): ReportedName<Identifier<K>> => {
	const name = said(field)
	return name._tag === "Said" ? { _tag: "Named", name: admittedIdentifier(name.text) } : unnamed
}

/**
 * An ErrorResponse: PostgreSQL refused a statement with one. It keeps the SQLSTATE, the message (its `message`), DETAIL
 * and HINT as the server gave them, and the identity fields, each the installed name it is, admitted here: the
 * constraint, the schema, the table, the column, and the data type, which a domain constraint's violation reports as its
 * domain; each unnamed or unsaid when the server did not report it or reported it empty. Its constructor reads the
 * ErrorResponse, the wire's of pg's DatabaseError (adapter/wire/failure.ts serverFailure) as an application's test's,
 * and every failure the server raised carries it as it is, so no layer re-states, re-admits or drops what the server
 * said; the application decides what to log.
 */
export class ServerError extends Data.TaggedError("ServerError")<{
	readonly sqlstate: Sqlstate
	readonly message: string
	/**
	 * The routine of PostgreSQL's source that raised it (the ErrorResponse's R field), which tells apart the causes one
	 * SQLSTATE stands for: 53300 raised by InitializeSessionUserId is a role's connection limit, any other the server's
	 * (adapter/live/call-error.ts serverCauses).
	 */
	readonly routine: ReportedText
	readonly constraint: ReportedName<ConstraintName>
	readonly schema: ReportedName<Identifier<"schema" | "roleSchema" | "wholeSchema">>
	readonly table: ReportedName<RelationIdent>
	readonly column: ReportedName<ColumnIdent>
	readonly dataType: ReportedName<DomainName>
	readonly detail: ReportedText
	readonly hint: ReportedText
}> {
	constructor(report: ErrorResponse) {
		super({
			sqlstate: report.sqlstate,
			message: report.message,
			routine: said(report.routine),
			constraint: named(report.constraint),
			schema: named(report.schema),
			table: named(report.table),
			column: named(report.column),
			dataType: named(report.dataType),
			detail: said(report.detail),
			hint: said(report.hint)
		})
	}
}

/** The server's report, as a sentence names it: its SQLSTATE and its message. */
const reportText = (error: ServerError): string => `SQLSTATE ${error.sqlstate}: ${error.message}`

/**
 * The transport failed with a socket error code, such as ECONNREFUSED (nothing listens), ENOTFOUND (the host does not
 * resolve) or ECONNRESET.
 */
export class SocketFailed extends Data.TaggedError("SocketFailed")<{ readonly code: string }> {
	override get message(): string {
		return `the socket failed (${this.code})`
	}
}

/**
 * The server refused the startup with an ErrorResponse, such as 28P01 for a wrong password, 53300 for too many
 * connections or 3D000 for no such database: `error` is its report.
 */
export class StartupRefused extends Data.TaggedError("StartupRefused")<{
	readonly error: ServerError
}> {
	override get message(): string {
		return `the server refused the login with ${reportText(this.error)}`
	}
}

/**
 * What a network connection's TLS policy found the server lacks (types/layer.ts DirectTlsTransport): TLS 1.3
 * (`tls13`); the key exchange X25519MLKEM768 or both policy ciphersuites, which a server's handshake_failure alert does
 * not tell apart (`keyExchangeOrCiphersuite`), or either alone where the handshake shows which (`keyExchange`,
 * `ciphersuite`); or the ALPN protocol `postgresql` (`alpn`).
 */
export type PolicyLack =
	| "tls13"
	| "keyExchangeOrCiphersuite"
	| "keyExchange"
	| "ciphersuite"
	| "alpn"

const lackText: { readonly [L in PolicyLack]: string } = {
	tls13: "TLS 1.3",
	keyExchangeOrCiphersuite:
		"the key exchange X25519MLKEM768 or a ciphersuite of TLS_AES_256_GCM_SHA384 and TLS_CHACHA20_POLY1305_SHA256",
	keyExchange: "the key exchange X25519MLKEM768",
	ciphersuite: "a ciphersuite of TLS_AES_256_GCM_SHA384 and TLS_CHACHA20_POLY1305_SHA256",
	alpn: "the ALPN protocol postgresql"
}

/**
 * Why TLS did not come up: the server cannot meet the TLS policy, naming what it lacks (`policy`); or TLS failed the
 * handshake otherwise, by its own code, which is no system error's, a certificate the CA bundle does not verify or a
 * name it does not carry among them (`handshake`). A socket that fails under the handshake, by a system error's code,
 * is SocketFailed, never TLS's.
 */
export type TlsFault =
	| { readonly kind: "policy"; readonly lacks: PolicyLack }
	| { readonly kind: "handshake"; readonly code: string }

const tlsFaultText = (fault: TlsFault): string => {
	switch (fault.kind) {
		case "policy":
			return `the server does not meet the TLS policy: it lacks ${lackText[fault.lacks]}`
		case "handshake":
			return `TLS did not verify (${fault.code})`
	}
}

/** TLS did not come up verified, for `fault`, and nothing was sent in plaintext. */
export class TlsRefused extends Data.TaggedError("TlsRefused")<{ readonly fault: TlsFault }> {
	override get message(): string {
		return tlsFaultText(this.fault)
	}
}

/** The server closed the connection before it was ready, without an ErrorResponse. */
export class ConnectionClosed extends Data.TaggedError("ConnectionClosed") {
	override get message(): string {
		return "the server closed the connection before it was ready"
	}
}

/**
 * pg ended the startup itself, with neither a code nor a SQLSTATE: a SCRAM exchange whose server proof does not
 * verify, a mechanism it does not support, or a server that asks a password of a role configured without one. `said`
 * is pg's own words, which name no password.
 */
export class DriverRefused extends Data.TaggedError("DriverRefused")<{ readonly said: string }> {
	override get message(): string {
		return `the driver ended the startup: ${this.said}`
	}
}

/**
 * The server asked for a password over its Unix socket or a WebSocket, where a connection carries none (types/layer.ts
 * UnixSocketConnection, WebSocketConnection): its pg_hba.conf authenticates the connection's `local` line by a password
 * method, where grizzle expects the operating-system account at the socket's end (`peer`), its own or the WebSocket's
 * far end's. Nothing was sent in answer, and neither PGPASSWORD nor a password file was read.
 */
export class PasswordAsked extends Data.TaggedError("PasswordAsked") {
	override get message(): string {
		return "the server asked for a password over its Unix socket or a WebSocket, where grizzle sends none: its pg_hba.conf must authenticate the local connection by the operating-system account at the socket's end (peer)"
	}
}

/**
 * A bearer connection's server asked for a sign-in other than SASL OAUTHBEARER (`asked`: the password method it named,
 * or the SASL mechanisms it offered without OAUTHBEARER), or answered the exchange out of turn: grizzle sent no token
 * and fell back to nothing.
 */
export class BearerUnoffered extends Data.TaggedError("BearerUnoffered")<{
	readonly asked: ReadonlyArray<string>
}> {
	override get message(): string {
		return `the server asked for ${Arr.join(this.asked, ", ")} where the connection signs in by SASL OAUTHBEARER alone: no token was sent`
	}
}

/**
 * A bearer connection reached its sign-in over a connection whose TLS was not up and verified (verify-full), so its
 * token was withheld.
 */
export class BearerChannelUnverified extends Data.TaggedError("BearerChannelUnverified") {
	override get message(): string {
		return "the connection had not met the TLS policy, verified, when the server asked for its token, so no token was sent"
	}
}

/**
 * A bearer connection's token function gave a token that is no RFC 6750 b64token (letters, digits, `-._~+/`, then any
 * `=`), which the OAUTHBEARER exchange could not carry: it was withheld.
 */
export class BearerMalformed extends Data.TaggedError("BearerMalformed") {
	override get message(): string {
		return "the bearer token is no RFC 6750 b64token, so it was not sent"
	}
}

/**
 * The server refused a bearer connection's token: `status`, the error the server answered the OAUTHBEARER exchange with
 * (RFC 7628 section 3.2.2), its JSON as the server sent it, which carries no token. grizzle answered it with the
 * exchange's one dummy byte and ended the attempt.
 */
export class BearerRefused extends Data.TaggedError("BearerRefused")<{ readonly status: string }> {
	override get message(): string {
		return `the server refused the bearer token: ${this.status}`
	}
}

/**
 * How a WebSocket's connection failed, as its runtime reported it: `closed`, the WebSocket closed before the connection
 * ended in good order (a failed open, a dropped connection), with the close's code and reason as the runtime gave them,
 * 1006 where it gives none; or `textFrame`, a text message, which carries no bytes of the server's stream, so grizzle
 * closed it.
 */
export type WebSocketFault =
	| { readonly kind: "closed"; readonly code: number; readonly reason: string }
	| { readonly kind: "textFrame" }

/** A WebSocket's connection failed (WebSocketFault), before it was ready or under a session. */
export class WebSocketFailed extends Data.TaggedError("WebSocketFailed")<{
	readonly fault: WebSocketFault
}> {
	override get message(): string {
		switch (this.fault.kind) {
			case "closed":
				return `the WebSocket closed (${this.fault.code}${this.fault.reason === "" ? "" : `: ${this.fault.reason}`})`
			case "textFrame":
				return "the WebSocket sent a text message, which carries no bytes of the server's stream, so it was closed"
		}
	}
}

/** The server reached ReadyForQuery without the BackendKeyData every session cancels with, so grizzle refused it. */
export class NoCancelKey extends Data.TaggedError("NoCancelKey") {
	override get message(): string {
		return "the server sent no cancellation key"
	}
}

/**
 * How a connection attempt failed, classified once, where pg reports it (adapter/wire/session.ts): the credential Effect
 * refused the role a credential or could not have one now; a socket error code, an unreachable host's ETIMEDOUT and a socket file that is not there (ENOENT) among
 * them; the server refused the startup; TLS; a connection closed before it was ready; pg's own refusal; a password asked
 * over a Unix socket or a WebSocket; the WebSocket's own failure; or no cancellation key. None carries a password.
 */
export type ConnectRefusal =
	| CredentialRefused
	| CredentialUnavailable
	| SocketFailed
	| StartupRefused
	| TlsRefused
	| ConnectionClosed
	| DriverRefused
	| PasswordAsked
	| BearerUnoffered
	| BearerChannelUnverified
	| BearerMalformed
	| BearerRefused
	| WebSocketFailed
	| NoCancelKey

/**
 * The DbLayer the Db was opened under has been released: its scope closed, which ended its session pools, so the Db
 * was used past its layer's lifetime. No connection was attempted.
 */
export class LayerReleased extends Data.TaggedError("LayerReleased") {
	override get message(): string {
		return "the DbLayer the Db was opened under has been released"
	}
}

/**
 * Where a lease stood when its call's deadline passed (AcquireTimedOut): `lease`, queued for a permit of its pool;
 * `cooling`, waiting to ask again after its startup was refused for the login's role being full; `connect`, its
 * connection being made, TLS and the startup among it; `seal`, its session's first read, the reap window and the seal,
 * or a probe of a session silent past its reap window.
 */
export type LeaseStage = "lease" | "cooling" | "connect" | "seal"

/**
 * The call's deadline (adapter/deadline.ts) passed before its lease had a session, at `stage`: nothing of the call was
 * sent. The ask was withdrawn, a connection it was making cut, so its permit is back. May pass later, as a server that
 * answers again or a pool with a session free.
 */
export class AcquireTimedOut extends Data.TaggedError("AcquireTimedOut")<{
	readonly stage: LeaseStage
}> {
	override get message(): string {
		return `the call's deadline passed before a session was had, at stage ${this.stage}: nothing was sent`
	}
}

/**
 * Why no session was acquired: a connection attempt's refusal, a released layer, or the call's deadline passed first
 * (AcquireTimedOut).
 */
export type AcquireRefusal = ConnectRefusal | LayerReleased | AcquireTimedOut

/** Each tag of a refusal of a session (AcquireRefusal), under itself: the roster is complete by its type. */
const acquireTags: { readonly [T in AcquireRefusal["_tag"]]: T } = {
	CredentialRefused: "CredentialRefused",
	CredentialUnavailable: "CredentialUnavailable",
	SocketFailed: "SocketFailed",
	StartupRefused: "StartupRefused",
	TlsRefused: "TlsRefused",
	ConnectionClosed: "ConnectionClosed",
	DriverRefused: "DriverRefused",
	PasswordAsked: "PasswordAsked",
	BearerUnoffered: "BearerUnoffered",
	BearerChannelUnverified: "BearerChannelUnverified",
	BearerMalformed: "BearerMalformed",
	BearerRefused: "BearerRefused",
	WebSocketFailed: "WebSocketFailed",
	NoCancelKey: "NoCancelKey",
	LayerReleased: "LayerReleased",
	AcquireTimedOut: "AcquireTimedOut"
}

/** The tags of a refusal of a session (acquireTags). */
const acquireTagSet: ReadonlySet<string> = new Set(Rec.keys(acquireTags))

/** Whether a failure is a refusal of a session (AcquireRefusal), by its tag. */
export const isAcquireRefusal = (failure: { readonly _tag: string }): failure is AcquireRefusal =>
	acquireTagSet.has(failure._tag)

/**
 * What a connection block's or a DbConfig's setting must be, as its parse holds it (connection/config.ts): the rule a
 * refused setting breaks. A refusal never holds the value it refuses, which may be a credential.
 *
 * - `object`: an object holding `settings`; `data`: an object whose settings read as data, with no getter, setter or
 *   refusing proxy; `known`: a setting of its block, one of `settings`;
 * - `driver`: node-postgres as imported, its Client, Pool and DatabaseError classes; `transportKind`: a transport kind,
 *   "directTls", "unixSocket" or "webSocket"; `poolKind`: a pool kind, "kept", "watched", "closing" or "watchedClosing"; `socketOpener`: a function returning a new, unconnected socket;
 *   `webSocketUrl`: a `wss:` URL holding no user name, password or fragment; `webSocketOpener`: a function of a URL
 *   returning a new WebSocket to it;
 * - `nonemptyText`; `networkHost`: a name or an IP address, never a path, which node-postgres reads as a Unix socket's
 *   directory, over which PostgreSQL offers no TLS; `socketDirectory`: an absolute path, holding no NUL;
 * - `integer`: an integer from `least` to `most`, a port number, milliseconds or sessions; `integerFrom`: an integer
 *   from `least`; `instances`: a kept pool's processes, at most `connections`, `login`'s CONNECTION LIMIT;
 * - `certificates`: PEM certificate text or a nonempty list of them; `readableCertificates`: PEM text TLS reads as
 *   certificates;
 * - `credentialKind`: a network credential's kind, "password" or "bearer"; `secret`: a function of the role a
 *   connection signs in as, returning an Effect yielding a Redacted, its password or its bearer token;
 * - `servedLogin`: a served login, a served module's or compileServed's; `builtLogin`: a login login(...) built; `snapshot`: the committed
 *   snapshot.json, as an import of it yields;
 * - `function`; `verifier`: a function, since `role` of `login` declares a token's context; `tokenless`: left out,
 *   since no role of `login` declares a token's context, so no Db of it reads a token; `attester`: a function, since
 *   `role` of `login` declares a context its server attests;
 * - `roleSpaceKind`: a role space's kind, "stems" or "prefixed"; `rolePrefix`: a role prefix, used verbatim; `installedRole`: a prefix under which `role` fits `limit` bytes;
 *   `declaredPrefix`: a prefix of at most `bound` bytes, the configuration's rolePrefixBytes, not `bytes`.
 */
export type SettingRule =
	| { readonly kind: "object"; readonly settings: ReadonlyArray<string> }
	| { readonly kind: "data" }
	| { readonly kind: "known"; readonly settings: ReadonlyArray<string> }
	| { readonly kind: "driver" }
	| { readonly kind: "transportKind" }
	| { readonly kind: "poolKind" }
	| { readonly kind: "socketOpener" }
	| { readonly kind: "nonemptyText" }
	| { readonly kind: "networkHost" }
	| { readonly kind: "socketDirectory" }
	| { readonly kind: "webSocketUrl" }
	| { readonly kind: "webSocketOpener" }
	| {
			readonly kind: "integer"
			readonly least: number
			readonly most: number
			readonly unit: "port" | "milliseconds"
	  }
	| { readonly kind: "integerFrom"; readonly least: number }
	| { readonly kind: "sla" }
	| {
			readonly kind: "instances"
			readonly login: string
			readonly connections: number
			readonly watched: boolean
	  }
	| { readonly kind: "certificates" }
	| { readonly kind: "readableCertificates" }
	| { readonly kind: "credentialKind" }
	| { readonly kind: "secret" }
	| { readonly kind: "routingKind" }
	| { readonly kind: "branchId" }
	| { readonly kind: "servedLogin" }
	| { readonly kind: "builtLogin" }
	| { readonly kind: "snapshot" }
	| { readonly kind: "function" }
	| { readonly kind: "verifier"; readonly role: string; readonly login: string }
	| { readonly kind: "tokenless"; readonly login: string }
	| { readonly kind: "attester"; readonly role: string; readonly login: string }
	| { readonly kind: "unattested" }
	| { readonly kind: "roleSpaceKind" }
	| { readonly kind: "rolePrefix"; readonly fault: RolePrefixFault }
	| { readonly kind: "installedRole"; readonly role: string; readonly limit: number }
	| { readonly kind: "declaredPrefix"; readonly bytes: number; readonly bound: number }

/**
 * A setting a block's parse refuses: `setting`, its path from the block (`["DbConfig", "transport", "port"]`, an
 * unknown key's ending with the key), and the rule it breaks.
 */
export interface SettingFault {
	readonly setting: readonly [string, ...Array<string>]
	readonly rule: SettingRule
}

/** What a setting rule asks, as a refusal's text states it. */
const ruleText = (rule: SettingRule): string => {
	switch (rule.kind) {
		case "object":
			return `must be an object: { ${Arr.join(rule.settings, ", ")} }`
		case "data":
			return "must be an object whose settings read as data: no getter, setter or refusing proxy"
		case "known":
			return `is no setting; the settings are ${Arr.join(rule.settings, ", ")}`
		case "driver":
			return 'must be node-postgres as imported (import pg from "pg"): its Client, Pool and DatabaseError classes'
		case "transportKind":
			return 'must be "directTls", verify-full TLS 1.3 from the first byte under grizzle\'s TLS policy over a socket of the network, "unixSocket", the server\'s Unix-domain socket on this machine, or "webSocket", a wss: WebSocket spliced to the server\'s socket, whose far end admits the caller'
		case "poolKind":
			return 'must be "kept", a pool that keeps its sessions for its life, "watched", a kept pool whose process also waits for its ledger\'s head, "closing", one that closes each session idle for its server\'s reap window and hands pg\'s Pool to its `attach`, or "watchedClosing", a closing pool whose requests also wait for their ledger\'s head'
		case "socketOpener":
			return "must be a function returning a new, unconnected socket"
		case "nonemptyText":
			return "must be a nonempty string"
		case "networkHost":
			return "must be a network host, a name or an IP address: node-postgres reads a host starting with / as a Unix socket's directory, and PostgreSQL offers no TLS over a Unix socket, which is the \"unixSocket\" transport's"
		case "socketDirectory":
			return "must be an absolute path holding no NUL: the directory the server's Unix socket is in, one of its unix_socket_directories"
		case "webSocketUrl":
			return "must be a wss: URL holding no user name, password or fragment: a WebSocket's connection is TLS its runtime makes"
		case "webSocketOpener":
			return "must be a function of a URL returning a new WebSocket to it: (url) => new WebSocket(url)"
		case "integer":
			return `must be an integer ${rule.unit === "port" ? "port number" : "number of milliseconds"} from ${rule.least} to ${rule.most}`
		case "integerFrom":
			return `must be an integer from ${rule.least}`
		case "sla":
			return "must be an Sla, the bound of each call, as Sla.parse reads it from a duration"
		case "instances":
			return rule.watched
				? `must be at most half of ${rule.connections}, login ${rule.login}'s connections: each of the watched pool's processes holds at least one session of its pool and one for its head watch`
				: `must be at most ${rule.connections}, login ${rule.login}'s connections: each of the processes holds at least one of its sessions`
		case "certificates":
			return "must be PEM certificate text, or a nonempty list of them: TLS is always verify-full"
		case "readableCertificates":
			return "must be PEM certificate text TLS reads as certificates"
		case "credentialKind":
			return 'must be "password", a password the server asks for by whatever method, or "bearer", an OAuth bearer token sent by SASL OAUTHBEARER alone'
		case "secret":
			return "must be a function of the role a connection signs in as, returning an Effect yielding a Redacted, called for each connection attempt"
		case "routingKind":
			return 'must be "direct", the startup packet naming the role itself, or "branch", naming it `<role>.<branch>` for a router that routes by it (PlanetScale\'s branch id)'
		case "branchId":
			return "must be a branch id: lowercase ASCII letters and digits, nonempty"
		case "servedLogin":
			return "must be a served login, its served module's or compileServed's"
		case "builtLogin":
			return "must be a login built by login(...)"
		case "snapshot":
			return "must be the committed snapshot.json, as an import of it yields"
		case "function":
			return "must be a function"
		case "verifier":
			return `must be a function: role ${rule.role} of login ${rule.login} declares a token's context`
		case "tokenless":
			return `must be left out: no role of login ${rule.login} declares a token's context, so no Db of it reads a token`
		case "attester":
			return `must be a function: role ${rule.role} of login ${rule.login} declares a context its server attests`
		case "unattested":
			return "must be left out: no served role declares a context its server attests"
		case "roleSpaceKind":
			return 'must be "stems", each role the name grizzle generate committed, or "prefixed", each under its `prefix`'
		case "rolePrefix":
			return `must be a role prefix, used verbatim: ${rolePrefixFaultText(rule.fault)}`
		case "installedRole":
			return `must be a role prefix under which the role ${rule.role} fits ${rule.limit} bytes`
		case "declaredPrefix":
			return `must be a role prefix of at most ${rule.bound} bytes, the configuration's rolePrefixBytes, not ${rule.bytes}: every login's and role's PostgreSQL role is held to PostgreSQL's 63 bytes under that length alone`
	}
}

/** A setting fault as a refusal's text states it: the setting's path, then what its rule asks. */
export const settingFaultText = (fault: SettingFault): string =>
	`${Arr.join(fault.setting, ".")} ${ruleText(fault.rule)}`

/** A DbConfig no connection can use: the setting it refuses and the rule it breaks (SettingFault), never a value. */
export class DbConfigRefused extends Data.TaggedError("DbConfigRefused")<SettingFault> {
	override get message(): string {
		return settingFaultText(this)
	}
}

/** What a startup variable would do to every session pg starts with it. */
const variableEffect: { readonly [V in RefusedVariable]: string } = {
	PGREPLICATION: "it makes each session a replication connection"
}

/**
 * A variable of the process environment that node-postgres would send at the startup of every session of a kind
 * grizzle opens, and that no value grizzle configures turns off (connection/environment.ts): DbLayer.make's refusal
 * for a login's sessions, the command line's for an owner's. Its value is never quoted.
 */
export class ConnectionEnvironmentRefused extends Data.TaggedError("ConnectionEnvironmentRefused")<{
	readonly variable: RefusedVariable
}> {
	override get message(): string {
		return `the environment sets ${this.variable}, which node-postgres would send at the startup of every session it opens, where ${variableEffect[this.variable]}: unset it`
	}
}

/**
 * DbLayer.make was handed a served file of another login: a served login was built from the file of the login `file`
 * names, as the login `login`. `grizzle generate` writes each login's file under its own name, so the import named the
 * wrong file.
 */
export class ServedLoginRefused extends Data.TaggedError("ServedLoginRefused")<{
	readonly login: string
	readonly file: string
}> {
	override get message(): string {
		return `the served file is login ${this.file}'s, served as login ${this.login}: import served/${this.login}.json`
	}
}

/**
 * recordedOf was given a stem the login's served file carries no records of: the records' relations are none its
 * programs read or write, so `grizzle generate` wrote no form of them into its file, or the file was written before
 * they joined its programs.
 */
export class RecordsUnserved extends Data.TaggedError("RecordsUnserved")<{
	readonly login: string
	readonly stem: string
}> {
	override get message(): string {
		return `the served file of login ${this.login} carries no records ${this.stem}: none of its programs reads or writes their relations, or grizzle generate has not written the file since they joined them`
	}
}

/**
 * No provided DbLayer serves the role: the context holds no layer built for the login that holds it (`login`).
 */
export class RoleOutsideLayers extends Data.TaggedError("RoleOutsideLayers")<{
	readonly role: string
	readonly login: string
}> {
	override get message(): string {
		return `no provided DbLayer is built for login ${this.login}, which holds role ${this.role}`
	}
}

/**
 * A token that is no token68 (RFC 7235 section 2.1, the b64token of RFC 6750 section 2.1): one or more letters, digits
 * and `- . _ ~ + /`, then any number of `=`. Every door a token enters by reads it so (db/token.ts parseToken), Db.open's
 * options and an HTTP call's Authorization header alike, before any verify runs, so the two doors accept exactly the
 * same tokens. It is the reason of an OpenError at stage `token`; no token's text is quoted.
 */
export class TokenMalformed extends Data.TaggedError("TokenMalformed") {
	override get message(): string {
		return "the token is no token68: one or more letters, digits and - . _ ~ + /, then any number of ="
	}
}

/**
 * A token was refused: the layer's verify judged it and refused it, its `cause` the verifier's own, or verify threw,
 * its `cause` what it threw. The application's verify fails with it where its verifier answered that the token is no
 * good (a bad signature, an expired or revoked session); grizzle builds one only for a verify that throws. It is the
 * reason of an OpenError at stage `token`, never retried: the same token meets the same answer. CredentialRefused stays
 * a connection's credential refused, as VerifierUnavailable mirrors CredentialUnavailable.
 */
export class TokenRefused extends Data.TaggedError("TokenRefused")<{ readonly cause: unknown }> {
	override get message(): string {
		return "the layer's verify refused the token"
	}
}

/**
 * The layer's verify could not judge a token now: its verifier is unavailable (its service down, unreachable or timing
 * out), its `cause` the verifier's own. The application's verify fails with it where no answer about the token came,
 * never where one refused it, since a token it reads as refused is no outage. It is the reason of an OpenError at stage
 * `token` whose retry is `safe`: nothing was judged and nothing ran, so the same call may pass once the verifier
 * answers.
 */
export class VerifierUnavailable extends Data.TaggedError("VerifierUnavailable")<{
	readonly cause: unknown
}> {
	override get message(): string {
		return "the layer's verify could not judge the token now: its verifier is unavailable"
	}
}

/**
 * Why a claim object does not decode through its context's fields: it is present but no object (the payload itself,
 * for a context read from its top level), a field's claim is missing from it, or a claim's value is refused by its
 * field's encoder, `fault` the encoder's own word (CodecFault). A refined field's refinement is PostgreSQL's to judge,
 * at the statement that reads the context (db/claims.ts), never here. An absent claim object is no fact, never a
 * refusal. No claim value is quoted.
 */
export type ClaimFault =
	| { readonly kind: "notAnObject" }
	| { readonly kind: "missing"; readonly field: string }
	| { readonly kind: "refused"; readonly field: string; readonly fault: CodecFault }

/**
 * The verified payload does not decode through `context`'s fields, for `fault`: the reason of an OpenError at stage
 * `token`.
 */
export class ClaimRefused extends Data.TaggedError("ClaimRefused")<{
	readonly context: string
	readonly fault: ClaimFault
}> {
	override get message(): string {
		const fault = this.fault
		switch (fault.kind) {
			case "notAnObject":
				return `the claim object of context ${this.context} is no object`
			case "missing":
				return `the claim object of context ${this.context} has no ${fault.field}`
			case "refused":
				return `the claim ${fault.field} of context ${this.context} is no value of its field (${fault.fault})`
		}
	}
}

/**
 * Why the facts a server attests for a Db (Db.open's `attested`, an HTTP handler's `attest`) do not decode through its
 * role's attested contexts: a member names no context the role declares as attested (`undeclared`), an attested
 * context the role declares has no member (`absent`), or a member names one by a value that is no object; a fact lacks a field of its context, or holds a field its context has not; or a field's
 * value is refused by its field's encoder, `fault` the encoder's own word (CodecFault). No value is quoted.
 */
export type AttestationFault =
	| { readonly kind: "undeclared" }
	| { readonly kind: "absent" }
	| { readonly kind: "notAnObject" }
	| { readonly kind: "missing"; readonly field: string }
	| { readonly kind: "unknownField"; readonly field: string }
	| { readonly kind: "refused"; readonly field: string; readonly fault: CodecFault }

/**
 * The facts a server attests do not decode through `context`'s fields, for `fault`: the reason of an OpenError at stage
 * `schema`, since they are the server's own value, which no client states.
 */
export class AttestationRefused extends Data.TaggedError("AttestationRefused")<{
	readonly context: string
	readonly fault: AttestationFault
}> {
	override get message(): string {
		const fault = this.fault
		switch (fault.kind) {
			case "undeclared":
				return `the attested facts name ${this.context}, which the role declares as no attested context`
			case "absent":
				return `the attested facts hold no fact of context ${this.context}, which the role declares attested`
			case "notAnObject":
				return `the attested fact of context ${this.context} is no object`
			case "missing":
				return `the attested fact of context ${this.context} has no ${fault.field}`
			case "unknownField":
				return `the attested fact of context ${this.context} holds ${fault.field}, which its context has not`
			case "refused":
				return `the attested ${fault.field} of context ${this.context} is no value of its field (${fault.fault})`
		}
	}
}

/**
 * How a Db's token does not match its role (ir/token.ts TokenReading): `absent`, no token where the role declares a
 * context of a token's claims, whose facts are read from one; `unread`, a token where it declares none, which no fact
 * of its Db is read from.
 */
export type TokenMismatch = "absent" | "unread"

/**
 * A Db of `role` was opened with a token where its role reads none, or with none where it reads one (TokenMismatch):
 * Db.open's options and an HTTP call alike, before any verify runs. It is the reason of an OpenError at stage `token`.
 */
export class TokenUnmatched extends Data.TaggedError("TokenUnmatched")<{
	readonly role: string
	readonly fault: TokenMismatch
}> {
	override get message(): string {
		switch (this.fault) {
			case "absent":
				return `role ${this.role} declares a token's context, and its Db is opened with no token`
			case "unread":
				return `role ${this.role} declares no token's context, and its Db is opened with a token, which no fact of it is read from`
		}
	}
}

/**
 * The payload the layer's verify returned is no object, a list among them, or its top level could not be read: no JWT's
 * claims set, whatever contexts the role reads. The reason of an OpenError at stage `token`; the payload is not quoted.
 */
export class PayloadRefused extends Data.TaggedError("PayloadRefused") {
	override get message(): string {
		return "the verified payload is no object"
	}
}

/**
 * The verified payload states an `exp` that is no NumericDate a Db can end at, a JSON number of seconds since the epoch
 * whose milliseconds are a finite number: the reason of an OpenError at stage `token`. The value is not quoted. A
 * payload without `exp` is a token that never expires (db/claims.ts Expiry).
 */
export class ExpiryRefused extends Data.TaggedError("ExpiryRefused") {
	override get message(): string {
		return "the token's exp is no number of seconds since the epoch"
	}
}

/** The catalog answered what its statement cannot: `what` is what the statement answers. */
export class CatalogRowRefused extends Data.TaggedError("CatalogRowRefused")<{
	readonly what: string
}> {
	override get message(): string {
		return `the catalog's answer is not ${this.what}`
	}
}

/**
 * A DbLayer of a login that serves a read was built where no live source of its installation is provided
 * (LiveSource.layer), which its watches register on: the reason of an OpenError at stage `config`. The type of
 * DbLayer.make states the requirement, so only a JavaScript caller meets it.
 */
export class LiveSourceMissing extends Data.TaggedError("LiveSourceMissing")<{
	readonly base: string
}> {
	override get message(): string {
		return `no live source of the installation of ${this.base} is provided: provide LiveSource.layer for it`
	}
}

/**
 * The layer's listening session ended, lost, ended by the server or closed, so no change after it reaches the layer's
 * live reads, each of which ends with it: a call watching again opens another.
 */
export class ListenerLost extends Data.TaggedError("ListenerLost") {
	override get message(): string {
		return "the session the layer's live reads listen on ended"
	}
}

/**
 * What a head watch's session met instead of a verdict (adapter/pool/head.ts): its connection refused, its LISTEN or a
 * check refused by the server where the fence explains nothing (wire/batch.ts fenceReason), its flight failed, or its
 * session ended under it.
 */
export type HeadReadFailure =
	| ConnectRefusal
	| ServerError
	| ConnectionLost
	| DriverFailure
	| UnreadableAnswer
	| BatchFailure
	| InputTooLarge
	| StatementTooLarge
	| ListenerLost

/** A wait for the ledger's head (adapter/public/head.ts waitForHead) found no verdict: its watch's session failed. */
export class HeadUnread extends Data.TaggedError("HeadUnread")<{ readonly cause: HeadReadFailure }> {
	override get message(): string {
		return `the wait for the ledger's head read no verdict: ${this.cause.message}`
	}
}

/**
 * A wait for the ledger's head of a layer whose pool is no watched one (types/layer.ts WatchedPool,
 * WatchedClosingPool): a kept or a closing pool's, whose share of the login's sessions is its pool's alone.
 */
export class HeadUnwatched extends Data.TaggedError("HeadUnwatched") {
	override get message(): string {
		return "the layer's pool is no watched pool: only a \"watched\" or a \"watchedClosing\" pool holds a head watch"
	}
}

/**
 * The installation's replication slot is invalidated, PostgreSQL having dropped the WAL it needs
 * (max_slot_wal_keep_size), so changes committed since can no longer be decoded: every live read ends with it, and none
 * registers until the slot is made again.
 */
export class SourceInvalidated extends Data.TaggedError("SourceInvalidated") {
	override get message(): string {
		return "the installation's replication slot is invalidated, so its changes can no longer be decoded"
	}
}

/**
 * The installation was migrated: a row of its migrations ledger was committed, which the live source's leader decodes
 * and fans out as `:migrated` (engine live/notify.ts), so every served file of the installation, this process's among
 * them, is stale, and every live read ends with it, `stale`, a constant read's as a routed one's.
 */
export class SourceMigrated extends Data.TaggedError("SourceMigrated") {
	override get message(): string {
		return "the installation was migrated, so this process's served files are stale: serve the files generate wrote for the migration"
	}
}

/**
 * The server ended a replication stream: its COPY ended, its ReadyForQuery came, and no change after reaches the live
 * leader that read it.
 */
export class ReplicationEnded extends Data.TaggedError("ReplicationEnded") {
	override get message(): string {
		return "the server ended the installation's replication stream"
	}
}

/**
 * The transport failed (socket error or close), or the server ended the session with a FATAL or PANIC ErrorResponse
 * (pg_terminate_backend's 57P01, a shutdown), after which it closes the connection, with no COMMIT of a write on the
 * wire: a flight that carries no write's COMMIT (a read's, a rollback's), or a write's whose write failed before it
 * left the process (wire/batch.ts Sent.cut), so a known rollback. The session is unusable and never reused: retired, or
 * ended with its connection; whether a statement in flight ran is unknown, and nothing committed. A loss once a write's
 * flight, its COMMIT with it, was written whole is CommitLost, never this.
 *
 * `ended` is how it ended: by the server, with its FATAL or PANIC report, or by the transport, with no report.
 */
export class ConnectionLost extends Data.TaggedError("ConnectionLost")<{
	readonly ended:
		| { readonly by: "server"; readonly error: ServerError }
		| { readonly by: "transport" }
}> {
	override get message(): string {
		return this.ended.by === "server"
			? `the connection was lost: the server ended the session with ${reportText(this.ended.error)}`
			: "the connection was lost"
	}
}

/**
 * The server refused a transaction's BEGIN with an ErrorResponse, `failure` its report: no transaction ran, nothing of the
 * flight ran, and the session is retired.
 */
export class BeginRefused extends Data.TaggedError("BeginRefused")<{
	readonly failure: ServerError
}> {
	override get message(): string {
		return `the server refused BEGIN with ${reportText(this.failure)}: no transaction ran`
	}
}

/**
 * The server refused the ROLLBACK that ends a transaction's flight with an ErrorResponse, `failure` its report. The
 * flight sent no COMMIT, so nothing of it committed; the session, whose transaction the refusal may leave open, is
 * retired.
 */
export class RollbackRefused extends Data.TaggedError("RollbackRefused")<{
	readonly failure: ServerError
}> {
	override get message(): string {
		return `the server refused ROLLBACK with ${reportText(this.failure)}: nothing committed, and the session is retired`
	}
}

/**
 * Why a write's COMMIT went unanswered (CommitLost): its connection was `lost`, or the call's deadline passed first,
 * `timedOut`, which abandoned the flight, its connection severed once COMMIT's CancelRequest was sent and before its
 * answer came (adapter/deadline.ts, wire/batch.ts byDeadline).
 */
export type CommitLostWhy = "lost" | "timedOut"

/**
 * The connection was gone once a write's flight, its COMMIT with it, was written whole, before a refusal or COMMIT's
 * answer decided the transaction: the transport failed, a FATAL ended the session, or a router in front of the server
 * reported the link behind it lost (class 08, PlanetScale's 08006); or the call's deadline passed with those answers
 * still to come (`why`). The server may have run every statement and the COMMIT behind them (wire/batch.ts
 * runEntered), so the transaction may have committed, and it is never retried as unavailable: the one failure whose
 * commit is unknown.
 */
export class CommitLost extends Data.TaggedError("CommitLost")<{
	readonly why: CommitLostWhy
	readonly standing: DoubtStanding
}> {
	override get message(): string {
		return `${commitLostWhyText[this.why]}: ${doubtStandingText(this.standing)}`
	}
}

const commitLostWhyText: { readonly [W in CommitLostWhy]: string } = {
	lost: "the connection was lost after COMMIT was sent",
	timedOut: "the call's deadline passed after COMMIT was sent and before its answer"
}

/**
 * What settling a doubted COMMIT left of the doubt (wire/settle.ts), when it could not prove the commit's fate:
 *
 * - `unsettled`: no settle ran, the session being no pool's (a migration's, the live leader's): the flight's backend
 *   may still commit, so a read back may be stale;
 * - `ended`: the flight's backend was ended and has exited, its xid never seen: the fate is decided at the server and a
 *   read back decides it;
 * - `unreplicated`: the transaction committed on the primary and every snapshot there sees it, but no commit proved it
 *   replicated to the synchronous standbys, so a failover can lose it;
 * - `refused`: the server refused the settle for the login's privileges (42501), `grant` the grant that lets it;
 * - `unreached`: the settle proved nothing by its bound (the server unreached, the login's sessions all taken, the
 *   backend still running): a read back may be stale.
 */
export type DoubtStanding =
	| { readonly _tag: "unsettled" }
	| { readonly _tag: "ended" }
	| { readonly _tag: "unreplicated" }
	| { readonly _tag: "refused"; readonly grant: string }
	| { readonly _tag: "unreached" }

/** A COMMIT whose doubt no settle ran for (DoubtStanding `unsettled`). */
export const unsettledDoubt: DoubtStanding = Object.freeze({ _tag: "unsettled" })

/** What a doubt's standing says of the transaction, the end of a CommitLost's or CommitUnknown's message. */
export const doubtStandingText = (standing: DoubtStanding): string => {
	switch (standing._tag) {
		case "unsettled":
			return "the transaction may have committed, and its backend may still commit it"
		case "ended":
			return "its backend has exited, so the transaction committed or never will, and a read decides which"
		case "unreplicated":
			return "the transaction committed on the primary, but no standby is proven to hold it"
		case "refused":
			return `the transaction may have committed; the login may not settle it until ${standing.grant}`
		case "unreached":
			return "the transaction may have committed, and no session of its login could settle it by the bound"
	}
}

/**
 * The call's deadline (adapter/deadline.ts) passed while a flight that sends no write's COMMIT waited for its answers,
 * or before the flight was written: the flight was abandoned, its statement cancelled at the server and its
 * connection then severed (wire/batch.ts byDeadline), so the session is never reused, and nothing committed. May
 * pass later.
 */
export class FlightTimedOut extends Data.TaggedError("FlightTimedOut") {
	override get message(): string {
		return "the call's deadline passed before the server answered: nothing committed"
	}
}

/** pg would not send a query, or answered what the pipeline cannot account for. The session is retired, never reused. */
export class DriverFailure extends Data.TaggedError("DriverFailure") {
	override get message(): string {
		return "the driver would not send a query, or answered what the pipeline cannot account for"
	}
}

/**
 * What a transaction's flight did, from every answer it got: BEGIN was refused, so no transaction ran
 * ("noTransaction"); a statement was refused, so it aborted ("aborted"); every statement ran and its end answered
 * ("committed" for COMMIT's COMMIT, "rolledBack" for ROLLBACK or a refused COMMIT); or an answer that would decide never
 * came ("unknown").
 */
export type TransactionFate = "noTransaction" | "aborted" | "committed" | "rolledBack" | "unknown"

const fateText: Readonly<Record<TransactionFate, string>> = {
	noTransaction: "no transaction ran",
	aborted: "the transaction aborted",
	committed: "the transaction committed",
	rolledBack: "the transaction rolled back",
	unknown: "whether the transaction committed is unknown"
}

/**
 * Statement `index` answered rows grizzle cannot read, `what` saying what it could not read of them: a NULL cell, or a
 * cell that is no text (only a catalog change since the migration makes one, such as a dropped NOT NULL), a plan that
 * names what the served file does not, or rows its compiled proof says it cannot deliver (a second row of a query
 * proved at most one row, more rows than its LIMIT binds, a window's rows out of its fetch order). The server ran it,
 * so it decided nothing; `fate` is what the flight's transaction then did, "committed" for a statement alone, which
 * commits at its own Sync.
 */
export class UnreadableAnswer extends Data.TaggedError("UnreadableAnswer")<{
	readonly index: number
	readonly what: string
	readonly fate: TransactionFate
}> {
	override get message(): string {
		return `statement ${this.index} answered rows grizzle cannot read (${this.what}), and ${fateText[this.fate]}`
	}
}

/** What a row is unreadable for where a cell of it is (UnreadableAnswer `what`), which only a catalog change makes. */
export const unreadableCells = "a NULL cell, or a cell that is no text"

/**
 * A change member's explain of a call whose input the host refuses before any SQL, as the call's apply answers
 * `invariant-rejected`: two facts one stratum adds at one key that differ elsewhere, the parse of a relation's facts into
 * the set its keys hold, or a nested write's generated field with no value at a row its fill reads; `refused` and
 * `witness` as the apply's outcome names them.
 */
export class InputRejected extends Data.TaggedError("InputRejected")<{
	readonly refused: BrokenLaws
	readonly witness: Witness
}> {
	override get message(): string {
		return `the ChangeSet's input breaks ${this.refused.kind} of its ${namedLaws(this.refused).length} named laws before any SQL`
	}
}

/**
 * PostgreSQL refused a read by laws of the schema: a value a refinement's domain refuses as a statement casts it, a
 * parameter's value outside its domain as PostgreSQL binds it among them, which nothing on the host checks.
 * `refused` names the laws the domain discharges as a write's outcome names them, each refused by the domain:
 * `every` where it discharges one, `some` where several, at least one of which the value breaks.
 */
export class LawRejected extends Data.TaggedError("LawRejected")<{ readonly refused: BrokenLaws }> {
	override get message(): string {
		return `PostgreSQL refused a value by ${this.refused.kind} of ${namedLaws(this.refused).length} laws`
	}
}

/**
 * PostgreSQL refused a parameter's value outside its declared pattern as it bound it, by the parameter's own pattern
 * domain: `param`, where, a scalar parameter or a field of a relation parameter's facts (ParamPlace), and `patterns`,
 * the pattern as the parameter's type spells it. Nothing on the host checks a pattern, so a call is refused here, one
 * round trip in, whatever the rest of its input holds.
 */
export class ParamRejected extends Data.TaggedError("ParamRejected")<{
	readonly param: ParamPlace
	readonly patterns: Extract<Law, { readonly kind: "pattern" }>["patterns"]
}> {
	override get message(): string {
		return `the value of parameter ${paramPlaceText(this.param)} is outside its pattern ${Arr.join(
			Arr.map(this.patterns, (p) => `/${p.source}/${p.flags}`),
			" & "
		)}`
	}
}

/**
 * An execution's parameters are past a bound of their transport (InputBound), before any SQL: split the input across
 * calls.
 */
export class InputTooLarge extends Data.TaggedError("InputTooLarge")<{
	readonly bound: InputBound
}> {
	override get message(): string {
		const bound = this.bound
		switch (bound.kind) {
			case "message":
				return `statement ${bound.statement} of the call would send a Bind message of ${bound.bytes} bytes, past PostgreSQL's limit of ${bound.limit}; split the input across calls`
			case "literal":
				return `the binary array of column ${bound.column} of input ${bound.input} would be longer than ${bound.limit} bytes, the longest message PostgreSQL reads; split the input across calls`
			case "elements":
				return `the array of column ${bound.column} of input ${bound.input} would hold ${bound.count} elements, past the ${bound.limit} PostgreSQL receives in one array; split the input across calls`
			case "memory":
				return `the array PostgreSQL would build of column ${bound.column} of input ${bound.input} would take ${bound.bytes} bytes, past its largest allocation of ${bound.limit}; split the input across calls`
			case "facts":
				return `the call states more than ${bound.limit} facts, the most the host deduplicates in one call; split the input across calls`
			case "flight":
				return `the flight would write ${bound.bytes} bytes, past the ${bound.limit} one write over TLS carries; split the input across calls`
			case "stage":
				return `input ${bound.input} would stage ${bound.count} rows, past the ${bound.limit} its stage's int4 ordinal numbers; split the input across calls`
		}
	}
}

/**
 * A statement no message carries, found on the host before its flight is sent: its Parse message, its text with its
 * name and the message's fields, would be `bytes` long, as its length word counts it, past the longest message
 * PostgreSQL reads, `limit` (messageMaxBytes), past which the backend ends the connection instead of answering. The
 * statement's text sizes it, never a call's input, so it is the statement's own failure: no split of the input reaches
 * it.
 */
export class StatementTooLarge extends Data.TaggedError("StatementTooLarge")<{
	readonly bytes: number
	readonly limit: number
}> {
	override get message(): string {
		return `a statement's Parse message would be ${this.bytes} bytes, past PostgreSQL's limit of ${this.limit}: its text is longer than one message carries`
	}
}

/** The bound of a call that states more facts than the host holds of one call, as the engine reports it. */
export const factsBound = (bound: FactsBound): InputTooLarge =>
	new InputTooLarge({ bound: { kind: "facts", count: bound.count, limit: bound.limit } })

/** The bound of a relation input of more rows than its stage numbers, as the engine reports it (copyRows). */
export const stageBound = (bound: StageBound): InputTooLarge =>
	new InputTooLarge({
		bound: { kind: "stage", input: bound.input, count: bound.count, limit: bound.limit }
	})

/** The bound of PostgreSQL's a relation input's column's array passes, as the engine reports it. */
export const literalBound = (bound: LiteralBound): InputTooLarge => {
	const { input, column, excess } = bound
	switch (excess.kind) {
		case "elements":
			return new InputTooLarge({
				bound: { kind: "elements", input, column, count: excess.count, limit: excess.limit }
			})
		case "message":
			return new InputTooLarge({ bound: { kind: "literal", input, column, limit: excess.limit } })
		case "memory":
			return new InputTooLarge({
				bound: { kind: "memory", input, column, bytes: excess.bytes, limit: excess.limit }
			})
	}
}

/** What each input shape's fault says. */
const inputShapeTexts: { readonly [F in InputShape]: string } = {
	envelope: "the input is no record of exactly its params and facts, and a paged member's window",
	params: "the input's params is no record of the program's parameters",
	facts: "the member takes no facts: its input's facts are {}",
	window: "the window is no record of exactly an anchor and a size",
	size: "the window's size is no safe integer of at least 1",
	anchor:
		"the anchor is no start, end, or after or before with one key value per column of the page's order, each its column's"
}

/**
 * A pattern parameter's source (Text.patternParam) its read refused where the call's parameters are read, before any
 * SQL: `param` the parameter, `source` the call's text, `flags` the flags the read reads it under, and `refusal` why, a
 * construct outside grizzle's grammar at its offset (its diagnostic) or a size past PostgreSQL's regex compile space
 * (its measure), so no source PostgreSQL could refuse (2201B) reaches the server.
 */
export class PatternRefused extends Data.TaggedError("PatternRefused")<{
	readonly param: string
	readonly source: string
	readonly flags: MatchFlags
	readonly refusal: PatternRefusal
}> {
	override get message(): string {
		return `pattern parameter ${this.param} refused: ${patternRefusalText(this.refusal, this.source, this.flags)}`
	}
}

/** A call's input refused for `fault`, before any SQL (CallInputFault). */
export class CallInputRefused extends Data.TaggedError("CallInputRefused")<{
	readonly fault: CallInputFault
}> {
	override get message(): string {
		const fault = this.fault
		switch (fault.kind) {
			case "undeclared":
				return `${fault.program} declares no parameter ${fault.parameter}`
			case "envelope":
			case "params":
			case "facts":
			case "window":
			case "size":
			case "anchor":
				return inputShapeTexts[fault.kind]
		}
	}
}

/** SQLSTATE 40P01: this transaction and a concurrent one each waited for a lock the other held. */
export class Deadlock extends Data.TaggedError("Deadlock") {
	override get message(): string {
		return "this transaction and a concurrent one each waited for a lock the other held"
	}
}

/**
 * SQLSTATE 53200 at the call's borrow statement, the one statement of a write that takes locks of its own: the
 * server's shared lock table had no room for one of the call's locks. Every session of the server shares the table,
 * max_locks_per_transaction × (max_connections + autovacuum_worker_slots + max_worker_processes + max_wal_senders + 2 +
 * max_prepared_transactions) locked objects (migrate/locks.ts lockTableFormula), and every transaction of the
 * installation holds at most max_locks_per_transaction of them, its borrows escalating past their budget
 * (write/borrow/function.ts), so other sessions' locks, ones grizzle does not serve, took the room the call needed.
 */
export class LockTableFull extends Data.TaggedError("LockTableFull") {
	override get message(): string {
		return "the server's shared lock table had no room for this call's locks, other sessions' locks holding the rest: run the call again once they release them"
	}
}

/**
 * A row of `relation` the call read to key its locks, before the lock that row is held under, a concurrent transaction
 * moved and committed before that lock was taken: the call's guard, reading it again once every lock is taken, found it
 * keys a lock the call does not hold at its mode (write/borrow/plan.ts). The call run again reads it under the lock.
 */
export class LookupMoved extends Data.TaggedError("LookupMoved")<{
	readonly relation: string
}> {
	override get message(): string {
		return `a concurrent transaction moved a row of ${this.relation} this call read to key its locks before it held them`
	}
}

/**
 * A put into `relation` deleted the fact at its key, and a concurrent transaction then committed a fact at that key: met
 * as a conflict on the put's insert, or as the unique violation a MERGE raised there.
 */
export class PutTargetConflict extends Data.TaggedError("PutTargetConflict")<{
	readonly relation: string
}> {
	override get message(): string {
		return `a concurrent transaction committed a fact of ${this.relation} at a key this put replaced`
	}
}

/**
 * An insert into `relation` met, at the unique or exclusion object `constraint`, a fact a concurrent transaction
 * committed after the statement's snapshot: the statement's probe saw no occupant there, so its INSERT ran, and
 * PostgreSQL's own check raised the object's 23505 or 23P01. It implies a concurrent commit: a call with no concurrent
 * writer never meets one (adapter/outcomes unseenOccupantRefusal names the single-writer properties that hold it:
 * test/schedules/ranges/candidate-key-race.test.ts
 * anInsertOrAPutInPlaceRacingADirectWriterAtACandidateKeyInsideItsPrimaryKeyMeetsItsCommitAsAnUnseenOccupantAndAnswersSerially
 * and test/pg/write/oracle/oracle.test.ts writeOracle among them). The call run again reads the occupant, and answers as it
 * would after that commit: a repeat where the occupant is the requested fact, else the object's law refused, witnessed
 * by the key the call submitted.
 */
export class UnseenOccupant extends Data.TaggedError("UnseenOccupant")<{
	readonly relation: string
	readonly constraint: string
}> {
	override get message(): string {
		return `a concurrent transaction committed a fact of ${this.relation} at ${this.constraint} after this insert's snapshot`
	}
}

/**
 * Why a TransientFailure's attempt was refused: a concurrent transaction's work met it. Each reason carries the facts
 * every occurrence of it has, the relation and the constraint involved where it has them.
 */
export type TransientReason =
	| Deadlock
	| LockTableFull
	| LookupMoved
	| PutTargetConflict
	| UnseenOccupant

/**
 * A migration holds the ledger's lock or waits for it (the lock's 55P03), or the ledger holds a folder unfinished, a run
 * stopped part-way included (the guard's 55Z02).
 */
export class Migrating extends Data.TaggedError("Migrating") {
	override get message(): string {
		return "a migration is running or stopped part-way"
	}
}

/**
 * No folder is unfinished, a folder the ledger records has the Db's snapshot as its target, and the head is past it
 * at another, outside the run of compatible folders (the guard's 55Z01): the image is older than its installation,
 * and no wait serves it.
 */
export class Migrated extends Data.TaggedError("Migrated") {
	override get message(): string {
		return "the installation is migrated past this snapshot"
	}
}

/**
 * The installation is behind the Db's snapshot, which a migration not yet run reaches; nothing of the call ran. Either
 * its ledger records no folder at the snapshot (the guard's 55Z03), an image deployed before its migrate; or it holds
 * no internals schema where the snapshot places it (core/identity.ts internalsSchema), as the session's seal reads it
 * (3F000, SealBehind), an installation not yet migrated to the snapshot's layout, such as one before the crossing that
 * moves its internals into their own schema. A Db pointed at a database that holds no installation of its root reads
 * the same.
 */
export class Behind extends Data.TaggedError("Behind") {
	override get message(): string {
		return "the installation is not yet migrated to this snapshot"
	}
}

/**
 * A session's seal refused where the installation holds no internals schema where the served file places it (3F000),
 * or holds its seal under a former layout's name, not this one's (42883, wire/pool.ts sealPlacement), as Behind reads
 * it. The lease's refusal (wire/pool.ts sealRefused), which every call surfaces as StaleSnapshot whose reason is Behind,
 * its Db's snapshot named (wire/pool.ts leaseRefused).
 */
export class SealBehind extends Data.TaggedError("SealBehind")<{ readonly error: ServerError }> {
	override get message(): string {
		return `the session's seal found no internals where the served file places them: ${this.error.message}`
	}
}

/**
 * A session's seal refused 42883, no seal under the name the served file gives it in an internals schema that stands,
 * before the lease reads which layout the installation stands at (wire/pool.ts sealPlacement), which decides it as
 * SealBehind or SealAhead: never a lease's refusal itself.
 */
export class SealUnplaced extends Data.TaggedError("SealUnplaced")<{
	readonly error: ServerError
}> {
	override get message(): string {
		return `the session's seal found no seal under its name: ${this.error.message}`
	}
}

/**
 * A session's seal refused 42883 where the internals schema holds no seal under this layout's name or a former one's
 * (wire/pool.ts sealPlacement): the installation is migrated past the layout the served file places, so the image is
 * older than its installation and no retry of it serves. The lease's refusal, which every call surfaces as StaleSnapshot
 * whose reason is Migrated, its Db's snapshot named (wire/pool.ts leaseRefused).
 */
export class SealAhead extends Data.TaggedError("SealAhead")<{ readonly error: ServerError }> {
	override get message(): string {
		return `the session's seal found the installation migrated past the layout the served file places: ${this.error.message}`
	}
}

/** Why the fence or the session's seal refused a Db's transaction (physical/ddl/ledger.ts snapshotGuardDdl). */
export type StaleReason = Migrating | Migrated | Behind

/** Statement `index` was refused, and nothing committed: the server rejected it and skipped the statements after it. */
export class BatchRefused extends Data.TaggedError("BatchRefused")<{
	readonly index: number
	readonly failure: ServerError
}> {
	override get message(): string {
		return `statement ${this.index} was refused with ${reportText(this.failure)}`
	}
}

/**
 * The checks COMMIT runs were refused after every statement ran, and nothing committed: at COMMIT, or at the SET
 * CONSTRAINTS ... IMMEDIATE a write sends before it (engine runtime/write/flight.ts WriteImmediate), which runs its
 * deferred foreign keys' checks there, in a flight that commits or one that rolls back.
 */
export class CommitRefused extends Data.TaggedError("CommitRefused")<{
	readonly failure: ServerError
}> {
	override get message(): string {
		return `COMMIT was refused with ${reportText(this.failure)}`
	}
}

/** How a statement alone fails: it meets no COMMIT. */
export type AloneFailure = BatchRefused | ConnectionLost | DriverFailure | UnreadableAnswer

/** How a flight fails: as a statement alone does, or at its transaction's BEGIN, COMMIT or ROLLBACK. */
export type BatchFailure =
	| AloneFailure
	| BeginRefused
	| CommitRefused
	| CommitLost
	| RollbackRefused
