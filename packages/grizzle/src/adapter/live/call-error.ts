/**
 * The one reading of grizzle's failures as the call errors a live answer ends with (live/events.ts callErrors), by
 * where each is met (live/events.ts failures): each source's table below, keyed by what failed there, gives the kind
 * of CallError each failure reads as, and its type holds every value to its source's kinds, so a producer of a source
 * makes only that source's errors (FailureOf). A read commits nothing, so a read's broken connection is `transport`,
 * as is a write's broken before its COMMIT was sent, which changed nothing; a write whose COMMIT went unanswered is
 * `commitUnknown`. A session never opened is read by its cause, where the adapter classified it (failures.ts
 * AcquireRefusal), by the SQLSTATE or the socket's code it carries and never by its words: a connection that was not
 * authenticated is `credentialRefused`, and one that may be had later `unavailable`, each with its reason.
 */
import { Array as Arr, Option, Record as Rec } from "effect"
import type {
	ApplyError,
	ExecutionReason,
	OpenError,
	OpenReason,
	ReadError,
	ReadReason,
	StaleSnapshot,
	TransientFailure,
	TransportReason
} from "#adapter/errors/execution.ts"
import type {
	AcquireRefusal,
	BeginRefused,
	CallInputRefused,
	ConnectionLost,
	InputTooLarge,
	PatternRefused,
	RollbackRefused,
	ServerError
} from "#adapter/errors/failures.ts"
import { isAcquireRefusal } from "#adapter/errors/failures.ts"
import type { LeaderReason } from "#adapter/live/leader.ts"
import type { SourceLoss, SourceRefusal } from "#adapter/live/source.ts"
import type {
	CallErrorIn,
	CallErrorKind,
	CallErrorOf,
	CredentialCause,
	callErrors,
	FailureKind,
	FailureOf,
	FailureSource,
	InputCause,
	InputReason,
	PatternInputRefusal,
	StaleCause,
	UnavailableCause
} from "#compiler/live/index.ts"
import type { EncodingFailure } from "#compiler/plan/common.ts"
import {
	callError,
	type Sqlstate,
	sqlstateClass,
	sqlstates,
	wireRefusals
} from "#compiler/plan/runtime.ts"

/** The kinds of CallError whose payload is a message alone. */
type MessageKind = {
	readonly [K in CallErrorKind]: [
		Exclude<keyof (typeof callErrors)[K]["payload"], "message">
	] extends [never]
		? K
		: never
}[CallErrorKind]

/** Each kind of CallError whose payload is a message alone, with the error of it carrying a failure's own message. */
const messageErrors: { readonly [K in MessageKind]: (message: string) => CallErrorIn<K> } = {
	route: (message) => callError("route", { message }),
	tokenRefused: (message) => callError("tokenRefused", { message }),
	tokenExpired: (message) => callError("tokenExpired", { message }),
	transport: (message) => callError("transport", { message }),
	commitUnknown: (message) => callError("commitUnknown", { message }),
	failed: (message) => callError("failed", { message })
}

/**
 * A refusal the server reported, of a read's or a write's statement, its BEGIN or its ROLLBACK: read by its SQLSTATE
 * (serverCallError) wherever it is met, never by the call it refused.
 */
type ServerReport = ServerError | BeginRefused | RollbackRefused

/** The SQLSTATE a server's report of a refusal names. */
const reportedError = (report: ServerReport): ServerError =>
	report._tag === "ServerError" ? report : report.failure

/** Whether a read's or a write's reason is the server's report of a refusal (ServerReport). */
const isServerReport = (reason: { readonly _tag: string }): reason is ServerReport =>
	reason._tag === "ServerError" ||
	reason._tag === "BeginRefused" ||
	reason._tag === "RollbackRefused"

/** The causes of each kind whose reason names its cause alone, which a table entry names where it reads. */
interface CauseOf {
	readonly unavailable: UnavailableCause
	readonly stale: StaleCause
	readonly input: InputCause
}

/**
 * How a failure reads as a kind whose reason names its cause (CauseOf), by that cause: so a table entry that reads as
 * `unavailable` or `stale` names its cause where it reads, never the function that builds the error.
 */
type Caused<P extends keyof CauseOf = keyof CauseOf> = {
	readonly [Q in P]: { readonly kind: Q; readonly cause: CauseOf[Q] }
}[P]

/** Each kind whose reason names its cause (CauseOf): its error for a cause, carrying a failure's own message. */
const causedErrors: {
	readonly [Q in keyof CauseOf]: (cause: CauseOf[Q], message: string) => CallErrorIn<Q>
} = {
	unavailable: (cause, message) => callError("unavailable", { message, reason: { _tag: cause } }),
	stale: (cause, message) => callError("stale", { message, reason: { _tag: cause } }),
	input: (cause, message) => callError("input", { message, reason: { _tag: cause } })
}

/** The error a caused entry (Caused) reads as, carrying a failure's own message. */
const causedError = <P extends keyof CauseOf>(caused: Caused<P>, message: string): CallErrorIn<P> =>
	causedErrors[caused.kind](caused.cause, message)

/**
 * How a failure reads among the kinds K: a kind, or a kind whose reason names its cause by that cause (Caused); an
 * `unavailable` failure always names its cause where it reads. A kind whose payload is no message alone, `refused`,
 * `paramRejected`, `transient` or a `stale` whose cause is its failure's, is built where its failure is read.
 */
type ReadsAs<K extends CallErrorKind> =
	| Exclude<K, "unavailable">
	| Caused<Extract<K, keyof CauseOf>>

/**
 * A source's reading: each tag of what fails there (Tag, a union its owner's failures close), with how it reads
 * (ReadsAs), among the source's kinds.
 */
type Reading<Tag extends string, S extends FailureSource> = {
	readonly [T in Tag]: ReadsAs<FailureKind<S>>
}

/** The kind a reading's entry reads as. */
const kindOf = (reads: CallErrorKind | Caused): CallErrorKind =>
	typeof reads === "string" ? reads : reads.kind

/**
 * The kinds a source's table reads its failures as, each entry's (kindOf): each entry is held to its source's kinds
 * where its table is written (Reading), so this is a view of them.
 */
const kindsOf = (
	table: Readonly<Record<string, CallErrorKind | Caused>>
): ReadonlyArray<CallErrorKind> => Arr.map(Rec.values(table), kindOf)

/** The error a table's entry reads a failure as, carrying the failure's own message. */
const readAs = <K extends MessageKind, P extends keyof CauseOf>(
	reads: K | Caused<P>,
	message: string
): CallErrorIn<K> | CallErrorIn<P> =>
	typeof reads === "string" ? messageErrors[reads](message) : causedError(reads, message)

/**
 * The HTTP door's refusals, before any member runs (http/request.ts, http/handler.ts): a request line no route serves;
 * a wire header naming no digest or another form of the member (live/events.ts wireRefusals); an Authorization header
 * holding no bearer token68; a body that cannot be read, is no JSON text
 * in UTF-8, or does not parse as the member's input.
 */
const doorReading = {
	RouteUnserved: "route",
	WireAbsent: { kind: wireRefusals.absent, cause: "wireAbsent" },
	WireOther: { kind: wireRefusals.other, cause: "wireOther" },
	TokenUnreadable: "tokenRefused",
	BodyUnreadable: { kind: "input", cause: "bodyUnreadable" },
	BodyNoJson: { kind: "input", cause: "bodyNoJson" },
	InputUnparsed: "input"
} as const satisfies Reading<string, "door">

/**
 * Why opening a Db failed: a token that is no token68, one verify refused, or claims or an `exp` that do not decode
 * are `tokenRefused`; a verifier that could not judge the token now is `unavailable`, its reason `verifierUnavailable`,
 * retried safely, never read as a refused token; a role no layer serves is no route; the rest is the server's own
 * configuration, the server's attested facts that do not decode among it.
 */
const openReading = {
	DbConfigRefused: "failed",
	ConnectionEnvironmentRefused: "failed",
	ServedLoginRefused: "failed",
	LiveSourceMissing: "failed",
	RoleOutsideLayers: "route",
	TokenMalformed: "tokenRefused",
	TokenUnmatched: "tokenRefused",
	TokenRefused: "tokenRefused",
	VerifierUnavailable: { kind: "unavailable", cause: "verifierUnavailable" },
	PayloadRefused: "tokenRefused",
	ClaimRefused: "tokenRefused",
	ExpiryRefused: "tokenRefused",
	AttestationRefused: "failed",
	CompileError: "failed"
} as const satisfies Reading<OpenReason["_tag"], "open">

/**
 * Why a read failed, by its reason, and its refusal by the fence by its class, a session never had (connectCallError)
 * and the server's report of a refusal (serverCallError) aside: a connection broken while it ran is `transport`, since a read commits nothing; the
 * call's deadline passed before its answer came is `unavailable`, `timedOut`, its session destroyed; the host's refusal of its input is `input`; PostgreSQL's refusal of a parameter's value by its pattern as it binds it is
 * `paramRejected`, naming the parameter; a refusal by laws, PostgreSQL's by a domain's or a pattern's domain
 * (LawRejected) or an explain's of the host's key parse (InputRejected), is `refused` with its laws; the fence's refusal
 * is `stale`; the rest is the server's or the driver's, `failed`: pg's refusal of a query on a connection still
 * standing (DriverFailure), which is no connection broken; and a session that does not load pg_plan_advice (AdviceUnloaded), which every call meets
 * until the database loads it.
 */
const readReading = {
	LawRejected: "refused",
	InputRejected: "refused",
	ParamRejected: "paramRejected",
	ConnectionLost: "transport",
	CommitLost: "transport",
	FlightTimedOut: { kind: "unavailable", cause: "timedOut" },
	DriverFailure: "failed",
	UnreadableAnswer: "failed",
	CompileError: "failed",
	EncodingFailure: "input",
	InputTooLarge: "input",
	StatementTooLarge: "failed",
	CallInputRefused: "input",
	PatternRefused: "input",
	StaleSnapshot: "stale",
	AdviceUnloaded: "failed"
} as const satisfies Reading<
	| Exclude<ReadReason["_tag"], AcquireRefusal["_tag"] | ServerReport["_tag"]>
	| Exclude<ReadError["_tag"], "ReadFailure">,
	"read"
>

/**
 * Why a write failed, by the reason of its transport's or its execution's failure, and by its class otherwise, a
 * session never had (connectCallError) and the server's report of a refusal (serverCallError) aside: its session broke
 * before its COMMIT was sent, `transport`; the call's deadline passed before its COMMIT was sent, `unavailable`,
 * `timedOut`, nothing committed; a relation input past its bound, or an input the host refused, `input`; a
 * parameter's value PostgreSQL refused by its pattern as it bound it, `paramRejected`, naming the parameter; a deadlock
 * or a concurrent writer's change, `transient`; the fence's refusal, `stale`; a COMMIT sent and unanswered,
 * `commitUnknown`, the call's deadline passing after it was sent among them; the laws' refusal, `refused` with which
 * laws and the witness; a fact outside the world relation, `outsideWorld`; the rest is the server's or the driver's,
 * `failed`: pg's refusal of a query on a connection still
 * standing (DriverFailure), which broke no connection; and a session that does not load pg_plan_advice
 * (AdviceUnloaded).
 */
const applyReading = {
	ConnectionLost: "transport",
	FlightTimedOut: { kind: "unavailable", cause: "timedOut" },
	DriverFailure: "failed",
	ParamRejected: "paramRejected",
	CompileError: "failed",
	InputTooLarge: "input",
	StatementTooLarge: "failed",
	UnreadableAnswer: "failed",
	EncodingFailure: "input",
	CallInputRefused: "input",
	TransientFailure: "transient",
	StaleSnapshot: "stale",
	AdviceUnloaded: "failed",
	CommitUnknown: "commitUnknown",
	InvariantRejected: "refused",
	OutsideWorld: "outsideWorld"
} as const satisfies Reading<
	| Exclude<
			TransportReason["_tag"] | ExecutionReason["_tag"],
			AcquireRefusal["_tag"] | ServerReport["_tag"]
	  >
	| Exclude<ApplyError["_tag"], "TransportFailure" | "ExecutionFailure">,
	"apply"
>

/**
 * What a live source's listener fails with or loses its source by, beyond a refused connection (connectCallError), the
 * server's report (serverCallError), a lost connection (lostCallError) and its leader's failure (leaderCallError):
 * its own causes (listenerReading).
 */
type ListenerTag = Exclude<
	(SourceRefusal | SourceLoss)["_tag"],
	AcquireRefusal["_tag"] | "ServerError" | "ConnectionLost" | "LeaderFailed"
>

/**
 * What the process's candidacy for the installation's live leader fails with, beyond a refused connection
 * (connectCallError), the server's report of a refusal of a statement, of a fan-out's statement, of its BEGIN, its
 * COMMIT or its ROLLBACK (serverCallError) and a lost connection (lostCallError): its own causes (leaderReading).
 */
type LeaderTag = Exclude<
	LeaderReason["_tag"],
	| AcquireRefusal["_tag"]
	| "ServerError"
	| "BatchRefused"
	| "BeginRefused"
	| "CommitRefused"
	| "RollbackRefused"
	| "ConnectionLost"
>

/**
 * What ends a live read's subscription besides its source (live/subscriptions.ts): its layer's release, a layer whose
 * login's served file holds no live source, and its token's expiry.
 */
export type WatchEnd = "SourceClosed" | "LayerReleased" | "Unsourced" | "TokenExpired"

/**
 * The causes a live source meets at its listener and at its leader alike, each read once, here, by both, since the
 * next candidacy reads the same secret and setting and replays the same WAL from the slot's confirmed position, so
 * each is `failed`: an answer no format reads, a secret that is no key, a statement past a bound, pg's refusal of a
 * query on a connection still standing (DriverFailure).
 */
const sourceFailures = {
	UnreadableAnswer: "failed",
	DriverFailure: "failed",
	SecretUnreadable: "failed",
	InputTooLarge: "failed",
	StatementTooLarge: "failed"
} as const satisfies Reading<Extract<ListenerTag, LeaderTag>, "watch">

/**
 * A live source's listener's own causes (ListenerTag): those it meets as its leader does (sourceFailures); a
 * migration of the installation, `stale`; its listening session's end, `unavailable`, `sessionLost`; the
 * installation's slot invalidated, `unavailable`, `slotInvalidated`, which its leader makes again.
 */
const listenerReading = {
	...sourceFailures,
	SourceMigrated: { kind: "stale", cause: "migrated" },
	ListenerLost: { kind: "unavailable", cause: "sessionLost" },
	SourceInvalidated: { kind: "unavailable", cause: "slotInvalidated" }
} as const satisfies Reading<ListenerTag, "watch">

/**
 * The live leader's candidacy's own causes (LeaderTag): those it meets as its listener does (sourceFailures); a
 * wal_sender_timeout that is no count of milliseconds, a replicated message no format reads or a change no route reads,
 * and a candidacy's defect (LeaderDied), which every candidacy meets again, `failed`; a fan-out's COMMIT whose answer
 * was lost, or a replication stream silent past its deadline, `unavailable`, `sessionLost`, a session of the leader
 * lost; and a stream the server ended, `unavailable`, `leaderFailed`, since the next candidacy streams afresh.
 */
const leaderReading = {
	...sourceFailures,
	SenderTimeoutUnreadable: "failed",
	MessageUnreadable: "failed",
	ChangesUnroutable: "failed",
	LeaderDied: "failed",
	CommitLost: { kind: "unavailable", cause: "sessionLost" },
	ReplicationSilent: { kind: "unavailable", cause: "sessionLost" },
	ReplicationEnded: { kind: "unavailable", cause: "leaderFailed" }
} as const satisfies Reading<LeaderTag, "watch">

/**
 * What ends a live read's subscription besides its source (WatchEnd): its layer's release, `unavailable`,
 * `layerReleased`; a layer whose login's served file holds no live source, `failed`; its token's expiry,
 * `tokenExpired`.
 */
const watchEndReading = {
	SourceClosed: { kind: "unavailable", cause: "layerReleased" },
	LayerReleased: { kind: "unavailable", cause: "layerReleased" },
	Unsourced: "failed",
	TokenExpired: "tokenExpired"
} as const satisfies Reading<WatchEnd, "watch">

/** The kinds a refusal of a session reads as (connectCallError), under themselves: complete by their type. */
const connectKindRoster: { readonly [K in ConnectKind]: K } = {
	credentialRefused: "credentialRefused",
	unavailable: "unavailable",
	failed: "failed"
}

/**
 * The kinds a refusal of a session reads as: the connection not authenticated, `credentialRefused`; no session for
 * now, `unavailable`; a server that sends no cancellation key, which every attempt meets again, `failed`.
 */
type ConnectKind = "credentialRefused" | "unavailable" | "failed"

/** The kinds a refusal of a session reads as (connectKindRoster). */
const connectKinds: ReadonlyArray<ConnectKind> = Rec.values(connectKindRoster)

/**
 * Every source's reading (live/events.ts failures): the kinds each source's table reads its failures as, and for a
 * source that opens a session, the kinds a refusal of one reads as (connectKinds): what the document's error union of
 * an answer is held to (test/unit/live/openapi.test.ts).
 */
export const readings: { readonly [S in FailureSource]: ReadonlyArray<CallErrorKind> } = {
	door: kindsOf(doorReading),
	open: kindsOf(openReading),
	read: [...kindsOf(readReading), ...connectKinds],
	watch: [
		...kindsOf(listenerReading),
		...kindsOf(leaderReading),
		...kindsOf(watchEndReading),
		...connectKinds
	],
	apply: [...kindsOf(applyReading), ...connectKinds]
}

/** The error `unavailable` for the named cause `cause`, carrying a failure's own message. */
const unavailable = (cause: UnavailableCause, message: string): CallErrorOf<"unavailable"> =>
	causedErrors.unavailable(cause, message)

/** The error `credentialRefused` for `cause`, carrying a failure's own message. */
const credentialRefused = (
	cause: CredentialCause,
	message: string
): CallErrorOf<"credentialRefused"> =>
	callError("credentialRefused", { message, reason: { _tag: cause } })

/**
 * The server's refusals of a connection that name a cause, each by its SQLSTATE: shut down by its administrator, after a
 * crash, or accepting no connection now, a router's connection to it failing among them (08006, PlanetScale's "no
 * primary available" during a failover), or a write refused on a node a failover left read-only (25006, its session
 * retired so the pool opens one to the writer, wire/batch.ts demotedServer), `serverDown`; every connection slot taken, the server's, its reserved ones' or
 * a database's, `tooManyConnections`. A login's own CONNECTION LIMIT reached at a pooled session's startup never reaches
 * a call: its pool asks again until a session of the login frees (wire/pool.ts, wire/session.ts attemptFailure).
 */
const serverCauses: ReadonlyArray<{
	readonly sqlstate: Sqlstate
	readonly cause: UnavailableCause
}> = [
	{ sqlstate: sqlstates.adminShutdown, cause: "serverDown" },
	{ sqlstate: sqlstates.crashShutdown, cause: "serverDown" },
	{ sqlstate: sqlstates.cannotConnectNow, cause: "serverDown" },
	{ sqlstate: sqlstates.connectionFailure, cause: "serverDown" },
	{ sqlstate: sqlstates.readOnlySqlTransaction, cause: "serverDown" },
	{ sqlstate: sqlstates.tooManyConnections, cause: "tooManyConnections" }
]

/**
 * The one reading of the server's report of a refusal, wherever it is met: of a connection's startup, of a read's or
 * a write's statement, BEGIN or ROLLBACK, of a statement of a live source or its leader, and of a session it ended.
 * Class 28 (invalid authorization specification) is `credentialRefused`, 28P01 the password's and any other code of
 * the class the login's; a report serverCauses names, one that may pass, is `unavailable` with its cause; any other is
 * `failed`, since nothing says it passes: a database that does not exist (3D000), a privilege the role lacks (42501),
 * a setting the server holds (55000, 53400) meet the same call again, so none is retried.
 */
const serverCallError = (report: ServerError, message: string): CallErrorIn<ConnectKind> => {
	const sqlstate = report.sqlstate
	if (sqlstateClass(sqlstate) === sqlstateClass(sqlstates.invalidAuthorizationSpecification)) {
		return credentialRefused(
			sqlstate === sqlstates.invalidPassword ? "passwordRefused" : "loginRefused",
			message
		)
	}
	return Option.match(
		Arr.findFirst(serverCauses, (c) => c.sqlstate === sqlstate),
		{
			onNone: () => messageErrors.failed(message),
			onSome: (named) => unavailable(named.cause, message)
		}
	)
}

/**
 * The socket codes a connection's failure names a cause by, each with it, its errno's name or the resolver's: nothing
 * accepting at the address, `connectionRefused`; no route, `hostUnreachable`; a name that did not resolve,
 * `hostUnresolved`; the socket's own timeout, `timedOut`; a connection reset or broken, `connectionClosed`.
 */
const socketCauses: ReadonlyMap<string, UnavailableCause> = new Map<string, UnavailableCause>([
	["ECONNREFUSED", "connectionRefused"],
	["ENOENT", "connectionRefused"],
	["EHOSTUNREACH", "hostUnreachable"],
	["ENETUNREACH", "hostUnreachable"],
	["EHOSTDOWN", "hostUnreachable"],
	["ENETDOWN", "hostUnreachable"],
	["ENOTFOUND", "hostUnresolved"],
	["EAI_AGAIN", "hostUnresolved"],
	["ETIMEDOUT", "timedOut"],
	["ECONNRESET", "connectionClosed"],
	["EPIPE", "connectionClosed"],
	["ECONNABORTED", "connectionClosed"]
])

/**
 * The socket's failure with `code`: its cause where socketCauses names one, one that may pass; else `failed`, since
 * nothing says it passes (EACCES, EINVAL).
 */
const socketCallError = (code: string, message: string): CallErrorIn<"unavailable" | "failed"> => {
	const cause = socketCauses.get(code)
	return cause === undefined ? messageErrors.failed(message) : unavailable(cause, message)
}

/**
 * A session never had, by its cause (failures.ts AcquireRefusal), carrying a failure's own message: the credential
 * Effect's refusal, `providerRefused`, pg's own end of the startup or a password asked over a Unix socket, which
 * grizzle ends as pg ends one it cannot answer, `driverRefused`, and TLS's, `tlsUnverified`, are `credentialRefused`;
 * the server's refusal reads by its SQLSTATE (serverCallError) and the socket's by its code (socketCallError), an
 * unreachable host's ETIMEDOUT `timedOut` among them; the credential Effect's provider unavailable,
 * `providerUnavailable`, and a connection closed before it was ready, `connectionClosed`, are `unavailable`; a server
 * that sends no cancellation key is `failed`, since every attempt meets it; a released layer is `unavailable`,
 * `layerReleased`; and the call's deadline passed before a session was had, nothing sent, `unavailable`, `timedOut`.
 */
const connectCallError = (refusal: AcquireRefusal, message: string): CallErrorIn<ConnectKind> => {
	switch (refusal._tag) {
		case "CredentialRefused":
			return credentialRefused("providerRefused", message)
		case "CredentialUnavailable":
			return unavailable("providerUnavailable", message)
		case "StartupRefused":
			return serverCallError(refusal.error, message)
		case "SocketFailed":
			return socketCallError(refusal.code, message)
		case "TlsRefused":
			return credentialRefused("tlsUnverified", message)
		case "ConnectionClosed":
			return unavailable("connectionClosed", message)
		case "DriverRefused":
		case "PasswordAsked":
		case "BearerUnoffered":
		case "BearerChannelUnverified":
		case "BearerMalformed":
		case "BearerRefused":
			return credentialRefused("driverRefused", message)
		case "WebSocketFailed":
			return unavailable("connectionClosed", message)
		case "NoCancelKey":
			return messageErrors.failed(message)
		case "LayerReleased":
			return unavailable("layerReleased", message)
		case "AcquireTimedOut":
			return unavailable("timedOut", message)
	}
}

/**
 * A connection a live source's session lost: one the server ended with its report reads by its SQLSTATE
 * (serverCallError), 57P01 `serverDown` among them; one the transport lost, `unavailable`, `sessionLost`. A read's or a
 * write's session the server ended before its COMMIT was sent reads alike by the report (readCallError,
 * applyCallError): a crossing's termination of the installation's logins' backends, 57P01, is `unavailable`
 * `serverDown`, nothing committed and the session ended, never leased again.
 */
const lostCallError = (lost: ConnectionLost, message: string): CallErrorIn<ConnectKind> =>
	lost.ended.by === "server"
		? serverCallError(lost.ended.error, message)
		: unavailable("sessionLost", message)

/**
 * The failure of the process's candidacy for the installation's live leader, by its cause: a refused connection as
 * connectCallError reads it; the server's refusal of a statement, of a fan-out's statement, of its BEGIN, its COMMIT
 * or its ROLLBACK by its SQLSTATE (serverCallError); a connection lost as lostCallError reads it; and its own causes
 * as leaderReading reads them.
 */
const leaderCallError = (reason: LeaderReason, message: string): CallErrorIn<ConnectKind> => {
	if (isAcquireRefusal(reason)) {
		return connectCallError(reason, message)
	}
	if (reason._tag === "ServerError") {
		return serverCallError(reason, message)
	}
	if (
		reason._tag === "BatchRefused" ||
		reason._tag === "BeginRefused" ||
		reason._tag === "CommitRefused" ||
		reason._tag === "RollbackRefused"
	) {
		return serverCallError(reason.failure, message)
	}
	if (reason._tag === "ConnectionLost") {
		return lostCallError(reason, message)
	}
	return readAs(leaderReading[reason._tag], message)
}

/** The HTTP door's refusal `refusal` (doorReading), carrying its own message. */
export const doorRefusal = <T extends MessageDoor>(
	refusal: T,
	message: string
): CallErrorIn<(typeof doorReading)[T]> => messageErrors[doorReading[refusal]](message)

/** The door's refusals whose error is a message alone (doorReading): every one but the other wire's (wireOther). */
type MessageDoor = {
	readonly [T in keyof typeof doorReading]: (typeof doorReading)[T] extends MessageKind ? T : never
}[keyof typeof doorReading]

/** The door's refusals whose error names its cause (doorReading): the wire header's and the body's. */
type CausedDoor = Exclude<keyof typeof doorReading, MessageDoor | "InputUnparsed">

/**
 * The HTTP door's refusal `refusal` whose error names its cause (CausedDoor), carrying its own message: a wire header
 * naming no digest or another form, a body unread or no JSON.
 */
export const doorCaused = (refusal: CausedDoor, message: string): FailureOf<"door"> =>
	causedError(doorReading[refusal], message)

/**
 * What ends a live read's subscription by its change source's refusal or loss, carrying `message`: a refused
 * connection (connectCallError), the server's refusal by its SQLSTATE (serverCallError), a lost connection by who
 * ended it (lostCallError), the leader's failure by its cause (leaderCallError), or its listener's own cause as
 * listenerReading reads it.
 */
export const sourceCallError = (
	reason: SourceRefusal | SourceLoss,
	message: string
): FailureOf<"watch"> => {
	if (isAcquireRefusal(reason)) {
		return connectCallError(reason, message)
	}
	if (reason._tag === "ServerError") {
		return serverCallError(reason, message)
	}
	if (reason._tag === "LeaderFailed") {
		return leaderCallError(reason.reason, message)
	}
	if (reason._tag === "ConnectionLost") {
		return lostCallError(reason, message)
	}
	return readAs(listenerReading[reason._tag], message)
}

/** What ends a live read's subscription besides its source (WatchEnd), as watchEndReading reads it, carrying its own message. */
export const watchEnded = (ended: WatchEnd, message: string): FailureOf<"watch"> =>
	readAs(watchEndReading[ended], message)

/** The call error a Db's opening fails a served call with, as openReading reads its reason, its message the failure's. */
export const openCallError = (error: OpenError): FailureOf<"open"> =>
	readAs(openReading[error.reason._tag], error.message)

/** The witness of a refusal PostgreSQL raised by a domain, which states no row. */
const unreported = { kind: "unreported" } as const

/** The call error a read fails with, its message the failure's. */
export const readCallError = (error: ReadError): FailureOf<"read"> => {
	switch (error._tag) {
		case "ReadFailure": {
			const reason = error.reason
			if (isAcquireRefusal(reason)) {
				return connectCallError(reason, error.message)
			}
			if (isServerReport(reason)) {
				return serverCallError(reportedError(reason), error.message)
			}
			if (reason._tag === "ConnectionLost" && reason.ended.by === "server") {
				return serverCallError(reason.ended.error, error.message)
			}
			if (reason._tag === "LawRejected") {
				return callError(readReading.LawRejected, {
					message: error.message,
					refused: reason.refused,
					witness: unreported
				})
			}
			if (reason._tag === "InputRejected") {
				return callError(readReading.InputRejected, {
					message: error.message,
					refused: reason.refused,
					witness: reason.witness
				})
			}
			if (reason._tag === "ParamRejected") {
				return callError(readReading.ParamRejected, {
					message: error.message,
					param: reason.param
				})
			}
			if (isInputRefusal(reason)) {
				return inputCallError(reason, error.message)
			}
			return readAs(readReading[reason._tag], error.message)
		}
		case "StaleSnapshot":
			return staleCallError(error)
		case "AdviceUnloaded":
			return messageErrors[readReading[error._tag]](error.message)
	}
}

/**
 * Each reason the fence or the seal refuses a transaction by (StaleReason), as the wire's stale cause names it: a
 * migration running or stopped part-way, and an installation not yet migrated to the served file's layout, which a
 * migration places it in (Behind), `migrating`, the same call passing once it completes; one to another snapshot
 * completed, `migrated`.
 */
const staleCauseOf: { readonly [T in StaleSnapshot["reason"]["_tag"]]: StaleCause } = {
	Migrating: "migrating",
	Behind: "migrating",
	Migrated: "migrated"
}

/** The fence's or the seal's refusal of a read's or a write's transaction (StaleSnapshot), by its reason (staleCauseOf). */
const staleCallError = (error: StaleSnapshot): CallErrorOf<"stale"> =>
	causedErrors.stale(staleCauseOf[error.reason._tag], error.message)

/**
 * A transient refusal's reason as the wire carries it (engine core/errors.ts TransientReason): its tag and what its arm
 * names, the relation and the constraint, as data.
 */
const transientOf = (reason: TransientFailure["reason"]): CallErrorOf<"transient">["reason"] => {
	switch (reason._tag) {
		case "Deadlock":
		case "LockTableFull":
			return { _tag: reason._tag }
		case "LookupMoved":
		case "PutTargetConflict":
			return { _tag: reason._tag, relation: reason.relation }
		case "UnseenOccupant":
			return { _tag: reason._tag, relation: reason.relation, constraint: reason.constraint }
	}
}

/**
 * A refusal of a call's input on the host, before any SQL: a codec's, a transport's bound, its shape's, or a pattern
 * parameter's source's.
 */
type InputRefusal = EncodingFailure | InputTooLarge | CallInputRefused | PatternRefused

/** Whether a read's or a write's reason is a refusal of its input (InputRefusal). */
const isInputRefusal = (reason: { readonly _tag: string }): reason is InputRefusal =>
	reason._tag === "EncodingFailure" ||
	reason._tag === "InputTooLarge" ||
	reason._tag === "CallInputRefused" ||
	reason._tag === "PatternRefused"

/** A pattern parameter's refusal as the wire carries it: its construct at its offset, or its compile space. */
const patternInputRefusal = (refusal: PatternRefused["refusal"]): PatternInputRefusal => {
	switch (refusal.kind) {
		case "diagnostic":
			return {
				kind: "construct",
				offset: refusal.diagnostic.offset,
				construct: refusal.diagnostic.construct
			}
		case "compileSpace":
			return { kind: "compileSpace" }
	}
}

/**
 * A refusal of a call's input as the error `input` states it, as data (live/events.ts InputReason): a codec's, where
 * the value sits and the codec's word; a transport's, its bound; a part of the input refused, its fault.
 */
const inputCallError = (refusal: InputRefusal, message: string): CallErrorOf<"input"> => {
	switch (refusal._tag) {
		case "EncodingFailure":
			return callError("input", {
				message,
				reason: { _tag: "encoding", place: refusal.place, fault: refusal.reason._tag }
			})
		case "InputTooLarge":
			return callError("input", { message, reason: { _tag: "tooLarge", bound: refusal.bound } })
		case "CallInputRefused":
			return callError("input", { message, reason: { _tag: "refused", fault: refusal.fault } })
		case "PatternRefused":
			return callError("input", {
				message,
				reason: {
					_tag: "pattern",
					param: refusal.param,
					refusal: patternInputRefusal(refusal.refusal)
				}
			})
	}
}

/** The door's refusal of a body its member's wire does not parse (InputUnparsed): the fault, at its path. */
export const inputUnparsed = (
	fault: Omit<Extract<InputReason, { readonly _tag: "unparsed" }>, "_tag">,
	message: string
): CallErrorOf<"input"> =>
	callError("input", { message, reason: { _tag: "unparsed", kind: fault.kind, at: fault.at } })

/** The call error a write fails with, its message the failure's. */
export const applyCallError = (error: ApplyError): FailureOf<"apply"> => {
	switch (error._tag) {
		case "TransportFailure": {
			const reason = error.reason
			return isAcquireRefusal(reason)
				? connectCallError(reason, error.message)
				: isServerReport(reason)
					? serverCallError(reportedError(reason), error.message)
					: reason._tag === "ConnectionLost" && reason.ended.by === "server"
						? serverCallError(reason.ended.error, error.message)
						: readAs(applyReading[reason._tag], error.message)
		}
		case "ExecutionFailure": {
			const reason = error.reason
			return isServerReport(reason)
				? serverCallError(reportedError(reason), error.message)
				: isInputRefusal(reason)
					? inputCallError(reason, error.message)
					: reason._tag === "ParamRejected"
						? callError(applyReading.ParamRejected, { message: error.message, param: reason.param })
						: messageErrors[applyReading[reason._tag]](error.message)
		}
		case "TransientFailure":
			return callError(applyReading.TransientFailure, {
				message: error.message,
				reason: transientOf(error.reason)
			})
		case "InvariantRejected":
			return callError(applyReading.InvariantRejected, {
				message: error.message,
				refused: error.refused,
				witness: error.witness
			})
		case "OutsideWorld":
			return callError(applyReading.OutsideWorld, {
				message: error.message,
				relation: error.relation
			})
		case "StaleSnapshot":
			return staleCallError(error)
		case "AdviceUnloaded":
		case "CommitUnknown":
			return messageErrors[applyReading[error._tag]](error.message)
	}
}
