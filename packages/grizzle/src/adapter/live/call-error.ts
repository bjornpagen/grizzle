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
import { Record as Rec } from "effect"
import type {
	ApplyError,
	ExecutionReason,
	OpenError,
	OpenReason,
	ReadError,
	ReadReason,
	TransportReason
} from "#adapter/errors/execution.ts"
import type {
	AcquireRefusal,
	BeginRefused,
	ConnectionLost,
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
	CredentialReason,
	callErrors,
	FailureKind,
	FailureOf,
	FailureSource,
	UnavailableCause
} from "#compiler/live/index.ts"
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
const messageErrors: { readonly [K in MessageKind]: (message: string) => CallErrorOf<K> } = {
	route: (message) => callError("route", { message }),
	input: (message) => callError("input", { message }),
	tokenRefused: (message) => callError("tokenRefused", { message }),
	tokenExpired: (message) => callError("tokenExpired", { message }),
	transport: (message) => callError("transport", { message }),
	stale: (message) => callError("stale", { message }),
	commitUnknown: (message) => callError("commitUnknown", { message }),
	failed: (message) => callError("failed", { message })
}

/**
 * A refusal the server reported, of a read's or a write's statement, its BEGIN or its ROLLBACK: read by its SQLSTATE
 * (serverCallError) wherever it is met, never by the call it refused.
 */
type ServerReport = ServerError | BeginRefused | RollbackRefused

/** The SQLSTATE a server's report of a refusal names. */
const reportedSqlstate = (report: ServerReport): Sqlstate =>
	report._tag === "ServerError" ? report.sqlstate : report.failure.sqlstate

/** Whether a read's or a write's reason is the server's report of a refusal (ServerReport). */
const isServerReport = (reason: { readonly _tag: string }): reason is ServerReport =>
	reason._tag === "ServerError" ||
	reason._tag === "BeginRefused" ||
	reason._tag === "RollbackRefused"

/** A source's reading: each tag of what fails there, with the kind of CallError it reads as, one of the source's. */
type Reading<Tag extends string, S extends FailureSource> = { readonly [T in Tag]: FailureKind<S> }

/**
 * The HTTP door's refusals, before any member runs (http/request.ts, http/handler.ts): a request line no route serves;
 * a wire header naming no digest or another form of the member (live/events.ts wireRefusals); an Authorization header
 * holding no bearer token68, or no token where the role declares a context; a body that cannot be read, is no JSON text
 * in UTF-8, or does not parse as the member's input.
 */
const doorReading = {
	RouteUnserved: "route",
	WireAbsent: wireRefusals.absent,
	WireOther: wireRefusals.other,
	TokenUnreadable: "tokenRefused",
	TokenAbsent: "tokenRefused",
	BodyUnreadable: "input",
	BodyNoJson: "input",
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
	TokenRefused: "tokenRefused",
	VerifierUnavailable: "unavailable",
	PayloadRefused: "tokenRefused",
	ClaimRefused: "tokenRefused",
	ExpiryRefused: "tokenRefused",
	AttestationRefused: "failed",
	CompileError: "failed"
} as const satisfies Reading<OpenReason["_tag"], "open">

/**
 * Why a read failed, by its reason, and its refusal by the fence by its class, a session never had (connectCallError)
 * and the server's report of a refusal (serverCallError) aside: a connection broken while it ran is `transport`, since a read commits nothing; the
 * host's refusal of its input is `input`; PostgreSQL's refusal of a parameter's value by its pattern as it binds it is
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
	DriverFailure: "failed",
	UnreadableAnswer: "failed",
	CompileError: "failed",
	EncodingFailure: "input",
	InputTooLarge: "input",
	StatementTooLarge: "failed",
	CallInputRefused: "input",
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
 * before its COMMIT was sent, `transport`; a relation input past its bound, or an input the host refused, `input`; a
 * parameter's value PostgreSQL refused by its pattern as it bound it, `paramRejected`, naming the parameter; a deadlock
 * or a concurrent writer's change, `transient`; the fence's refusal, `stale`; a COMMIT sent and unanswered,
 * `commitUnknown`; the rest is the server's or the driver's, `failed`: pg's refusal of a query on a connection still
 * standing (DriverFailure), which broke no connection; and a session that does not load pg_plan_advice
 * (AdviceUnloaded).
 */
const applyReading = {
	ConnectionLost: "transport",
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
	CommitUnknown: "commitUnknown"
} as const satisfies Reading<
	| Exclude<
			TransportReason["_tag"] | ExecutionReason["_tag"],
			AcquireRefusal["_tag"] | ServerReport["_tag"]
	  >
	| Exclude<ApplyError["_tag"], "TransportFailure" | "ExecutionFailure">,
	"apply"
>

/**
 * The causes a live source meets that every next attempt meets again, at its listener or its leader alike, since the
 * next candidacy reads the same secret and setting and replays the same WAL from the slot's confirmed position, so
 * each is `failed`: an answer no format reads, a secret that is no key, a statement past a bound, pg's refusal of a
 * query on a connection still standing (DriverFailure), a wal_sender_timeout that is no count of milliseconds, a
 * replicated message no format reads or a change no route reads, and a candidacy's defect (LeaderDied).
 */
const sourceFailures = {
	UnreadableAnswer: "failed",
	DriverFailure: "failed",
	SecretUnreadable: "failed",
	InputTooLarge: "failed",
	StatementTooLarge: "failed",
	SenderTimeoutUnreadable: "failed",
	MessageUnreadable: "failed",
	ChangesUnroutable: "failed",
	LeaderDied: "failed"
} as const satisfies Reading<string, "watch">

/**
 * What ends a live read's subscription (live/subscriptions.ts) as a kind of its own, besides its source's refusal of a
 * connection and its server's refusals (sourceCallError) and the causes that leave it unavailable (watchUnavailable):
 * a cause its source meets again (sourceFailures), `failed`; a migration of the installation, `stale`; a layer whose
 * login's served file holds no live source, `failed`; and its token's expiry, `tokenExpired`.
 */
const watchReading = {
	...sourceFailures,
	SourceMigrated: "stale",
	Unsourced: "failed",
	TokenExpired: "tokenExpired"
} as const satisfies Reading<string, "watch">

/**
 * What ends a live read's subscription and leaves it `unavailable`, which a client calls again, by its reason: its
 * listening session's end, `sessionLost`; the installation's slot invalidated, `slotInvalidated`, which its leader
 * makes again; its layer's release, `layerReleased`. A connection its source
 * lost reads by who ended it (lostCallError).
 */
const watchUnavailable = {
	ListenerLost: "sessionLost",
	SourceInvalidated: "slotInvalidated",
	SourceClosed: "layerReleased"
} as const satisfies { readonly [tag: string]: UnavailableCause }

/**
 * A ChangeSet's application that is a refusal, by its outcome's kind (types/db.ts ApplyOutcome): the laws', `refused`
 * with which laws and the witness; a fact outside the world relation, `outsideWorld`.
 */
export const outcomeReading = {
	"invariant-rejected": "refused",
	"outside-world": "outsideWorld"
} as const satisfies Reading<string, "outcome">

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
export const readings: { readonly [S in FailureSource]: ReadonlyArray<FailureKind<S>> } = {
	door: Rec.values(doorReading),
	open: Rec.values(openReading),
	read: [...Rec.values(readReading), ...connectKinds],
	watch: [...Rec.values(watchReading), ...connectKinds],
	apply: [...Rec.values(applyReading), ...connectKinds],
	outcome: Rec.values(outcomeReading)
}

/** The error `unavailable` for the named cause `cause`, carrying a failure's own message. */
const unavailable = (cause: UnavailableCause, message: string): CallErrorOf<"unavailable"> =>
	callError("unavailable", { message, reason: { _tag: cause } })

/** The error `credentialRefused` for `reason`, carrying a failure's own message. */
const credentialRefused = (
	reason: CredentialReason,
	message: string
): CallErrorOf<"credentialRefused"> => callError("credentialRefused", { message, reason })

/**
 * The SQLSTATEs a server's refusal of a connection names a cause by, each with it: shut down by its administrator,
 * after a crash, or accepting no connection now, `serverDown`; every slot taken, `tooManyConnections`.
 */
const serverCauses: ReadonlyMap<Sqlstate, UnavailableCause> = new Map<Sqlstate, UnavailableCause>([
	[sqlstates.adminShutdown, "serverDown"],
	[sqlstates.crashShutdown, "serverDown"],
	[sqlstates.cannotConnectNow, "serverDown"],
	[sqlstates.tooManyConnections, "tooManyConnections"]
])

/**
 * The one reading of the server's report of a refusal with `sqlstate`, wherever it is met: of a connection's startup,
 * of a read's or a write's statement, BEGIN or ROLLBACK, of a statement of a live source or its leader, and of a
 * session it ended. Class 28 (invalid authorization specification) is `credentialRefused`, 28P01 the password's and
 * any other code of the class the login's; a code serverCauses names, one that may pass, is `unavailable` with its
 * cause; any other is `failed`, since nothing says it passes: a database that does not exist (3D000), a privilege the
 * role lacks (42501), a setting the server holds (55000, 53400) meet the same call again, so none is retried.
 */
const serverCallError = (sqlstate: Sqlstate, message: string): CallErrorIn<ConnectKind> => {
	if (sqlstateClass(sqlstate) === sqlstateClass(sqlstates.invalidAuthorizationSpecification)) {
		return credentialRefused(
			sqlstate === sqlstates.invalidPassword ? "passwordRefused" : "loginRefused",
			message
		)
	}
	const cause = serverCauses.get(sqlstate)
	return cause === undefined ? messageErrors.failed(message) : unavailable(cause, message)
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
 * that sends no cancellation key is `failed`, since every attempt meets it; and a released layer is `unavailable`,
 * `layerReleased`.
 */
const connectCallError = (refusal: AcquireRefusal, message: string): CallErrorIn<ConnectKind> => {
	switch (refusal._tag) {
		case "CredentialRefused":
			return credentialRefused("providerRefused", message)
		case "CredentialUnavailable":
			return unavailable("providerUnavailable", message)
		case "StartupRefused":
			return serverCallError(refusal.error.sqlstate, message)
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
	}
}

/**
 * A connection a live source's session lost: one the server ended with its report reads by its SQLSTATE
 * (serverCallError), 57P01 `serverDown` among them; one the transport lost, `unavailable`, `sessionLost`.
 */
const lostCallError = (lost: ConnectionLost, message: string): CallErrorIn<ConnectKind> =>
	lost.ended.by === "server"
		? serverCallError(lost.ended.error.sqlstate, message)
		: unavailable("sessionLost", message)

/**
 * The failure of the process's candidacy for the installation's live leader, by its cause: a refused connection as
 * connectCallError reads it; the server's refusal of a statement, of a fan-out's statement, of its BEGIN, its COMMIT
 * or its ROLLBACK by its SQLSTATE (serverCallError); a connection lost as lostCallError reads it; a fan-out's COMMIT whose answer was lost,
 * or a replication stream silent past its deadline, `sessionLost`, a session of the leader lost; a cause every
 * candidacy meets again (sourceFailures), `failed`, as the listener's; and a stream the server ended, `leaderFailed`,
 * since the next candidacy streams afresh.
 */
const leaderCallError = (reason: LeaderReason, message: string): CallErrorIn<ConnectKind> => {
	if (isAcquireRefusal(reason)) {
		return connectCallError(reason, message)
	}
	switch (reason._tag) {
		case "ServerError":
			return serverCallError(reason.sqlstate, message)
		case "BatchRefused":
		case "BeginRefused":
		case "CommitRefused":
		case "RollbackRefused":
			return serverCallError(reason.failure.sqlstate, message)
		case "ConnectionLost":
			return lostCallError(reason, message)
		case "CommitLost":
		case "ReplicationSilent":
			return unavailable("sessionLost", message)
		case "DriverFailure":
		case "LeaderDied":
		case "UnreadableAnswer":
		case "InputTooLarge":
		case "StatementTooLarge":
		case "MessageUnreadable":
		case "ChangesUnroutable":
		case "SecretUnreadable":
		case "SenderTimeoutUnreadable":
			return messageErrors[sourceFailures[reason._tag]](message)
		case "ReplicationEnded":
			return unavailable("leaderFailed", message)
	}
}

/** The HTTP door's refusal `refusal` (doorReading), carrying its own message. */
export const doorRefusal = <T extends keyof typeof doorReading>(
	refusal: T,
	message: string
): CallErrorOf<(typeof doorReading)[T]> => messageErrors[doorReading[refusal]](message)

/**
 * What ends a live read's subscription by its change source's refusal or loss, carrying `message`: a refused
 * connection (connectCallError), the server's refusal by its SQLSTATE (serverCallError), a lost connection by who
 * ended it (lostCallError), the leader's failure by its cause (leaderCallError), a cause that leaves it unavailable
 * (watchUnavailable), or one of a kind of its own (watchReading).
 */
export const sourceCallError = (
	reason: SourceRefusal | SourceLoss,
	message: string
): FailureOf<"watch"> => {
	if (isAcquireRefusal(reason)) {
		return connectCallError(reason, message)
	}
	switch (reason._tag) {
		case "ServerError":
			return serverCallError(reason.sqlstate, message)
		case "LeaderFailed":
			return leaderCallError(reason.reason, message)
		case "ConnectionLost":
			return lostCallError(reason, message)
		case "ListenerLost":
		case "SourceInvalidated":
			return unavailable(watchUnavailable[reason._tag], message)
		case "UnreadableAnswer":
		case "DriverFailure":
		case "SecretUnreadable":
		case "InputTooLarge":
		case "StatementTooLarge":
		case "SourceMigrated":
			return messageErrors[watchReading[reason._tag]](message)
	}
}

/**
 * What ends a live read's subscription besides its source, carrying its own message: its layer's release,
 * `unavailable`, `layerReleased` (watchUnavailable); a layer whose login's served file holds no live source, or its
 * token's expiry (watchReading).
 */
export const watchEnded = (
	ended: "SourceClosed" | "Unsourced" | "TokenExpired",
	message: string
): FailureOf<"watch"> =>
	ended === "SourceClosed"
		? unavailable(watchUnavailable[ended], message)
		: messageErrors[watchReading[ended]](message)

/** The call error a Db's opening fails a served call with, its message the failure's. */
export const openCallError = (error: OpenError): FailureOf<"open"> => {
	const reading = openReading[error.reason._tag]
	return reading === "unavailable"
		? callError("unavailable", { message: error.message, reason: verifierUnavailable })
		: messageErrors[reading](error.message)
}

/** Why a call's Db did not open for now, its layer's verify unable to judge its token (VerifierUnavailable). */
const verifierUnavailable = { _tag: "verifierUnavailable" } as const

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
				return serverCallError(reportedSqlstate(reason), error.message)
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
			return messageErrors[readReading[reason._tag]](error.message)
		}
		case "StaleSnapshot":
		case "AdviceUnloaded":
			return messageErrors[readReading[error._tag]](error.message)
	}
}

/** The call error a write fails with, its message the failure's. */
export const applyCallError = (error: ApplyError): FailureOf<"apply"> => {
	switch (error._tag) {
		case "TransportFailure": {
			const reason = error.reason
			return isAcquireRefusal(reason)
				? connectCallError(reason, error.message)
				: isServerReport(reason)
					? serverCallError(reportedSqlstate(reason), error.message)
					: messageErrors[applyReading[reason._tag]](error.message)
		}
		case "ExecutionFailure": {
			const reason = error.reason
			return isServerReport(reason)
				? serverCallError(reportedSqlstate(reason), error.message)
				: reason._tag === "ParamRejected"
					? callError(applyReading.ParamRejected, { message: error.message, param: reason.param })
					: messageErrors[applyReading[reason._tag]](error.message)
		}
		case "TransientFailure":
			return callError(applyReading.TransientFailure, {
				message: error.message,
				reason: error.reason._tag
			})
		case "StaleSnapshot":
		case "AdviceUnloaded":
		case "CommitUnknown":
			return messageErrors[applyReading[error._tag]](error.message)
	}
}
