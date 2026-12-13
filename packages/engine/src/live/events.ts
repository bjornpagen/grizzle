/**
 * The live event model as data: every event of a call's answer and every error that ends one is a descriptor here, its
 * name and the slots its payload holds, from which the TypeScript types below, the SSE frames and the OpenAPI schema
 * all derive, so no shape is spelled twice.
 *
 * A read's answer opens with `reset`, which names the key fields its rows are keyed by, once its read has answered;
 * sends an `upsert` per row as it decodes, provisional until `ready`, which follows the read's COMMIT; and then, live,
 * an `upsert` or `remove` per change, each sent after its re-run's COMMIT. Every read's rows are a list in its order,
 * its key's where it states none, so an upsert carries its row and the key of the row it follows, null for the first.
 * An answered read's answer, a read its member declares
 * answered(...) or one whose member binds a parameter to the database's clock, is its read at its call's instant alone:
 * `reset`, its upserts, `ready`, then `end`, with no `remove`, since no change wakes it, and time passing is no change.
 * A write's answer is its `outcome`, after its COMMIT. Every failure is one `error`, and an answer ends with `end` after
 * its error or outcome, an answered read's after its ready too. A read that
 * fails before it answered, its input refused at the door or by PostgreSQL as it binds it among them, answers its error
 * alone: no `reset` opened an answer it never gave.
 */
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { CodecFault, EncodingPlace, TransientReason } from "#compiler/core/errors.ts"
import type { ParamPlace } from "#compiler/core/identity.ts"
import type { KeyFields, RowKey } from "#compiler/live/key.ts"
import type { WriteOutcome } from "#compiler/live/program.ts"
import type { WireFaultKind } from "#compiler/live/wire.ts"
import type { BrokenLaws, Witness } from "#compiler/types/changeset/changeset.ts"

/**
 * Why a session's connection was not authenticated, either way (`credentialRefused`), each met again by the same call
 * until the connection's configuration changes:
 *
 * - `providerRefused`: the connection's credential Effect, its password or its bearer token, refused the role a
 *   credential (CredentialRefused), so none was offered;
 * - `passwordRefused`: the server refused the password, SQLSTATE 28P01 (invalid_password);
 * - `loginRefused`: the server refused the login with any other SQLSTATE of class 28 (invalid authorization
 *   specification), 28000 among them: no pg_hba.conf entry admits it, or its role does not exist or may not log in;
 * - `tlsUnverified`: TLS did not come up verified: the server's certificate does not chain to the CA bundle or does
 *   not name the host, the handshake failed with a code no system error has, or the server offers no TLS or answered
 *   the SSLRequest with neither yes nor no;
 * - `driverRefused`: the driver ended the authentication itself, with no SQLSTATE and no code: a SCRAM exchange whose
 *   server proof does not verify, a mechanism it does not support, or a server asking a password of a role given none,
 *   a connection over a Unix socket among them, which carries none.
 */
export const credentialCauses = [
	"providerRefused",
	"passwordRefused",
	"loginRefused",
	"tlsUnverified",
	"driverRefused"
] as const

/** A cause a session's connection was not authenticated by (credentialCauses). */
export type CredentialCause = (typeof credentialCauses)[number]

/** Why a session's connection was not authenticated (`credentialRefused`): its cause (credentialCauses). */
export type CredentialReason = { readonly _tag: CredentialCause }

/**
 * Why a call ran nothing against a database that holds another snapshot than the one its server was deployed with
 * (`stale`), each the caller's own move:
 *
 * - `migrating`: a migration is running or stopped part-way (the fence's Migrating): the same call may pass once it
 *   completes and the server is deployed with its snapshot;
 * - `migrated`: a migration to another snapshot completed (the fence's Migrated, or a live read's source that saw it):
 *   deploy the server with the files generate wrote for it;
 * - `wireOther`: the call's wire header names another form of its member than the one served (wireRefusals): build
 *   the client against the served document again.
 */
export const staleCauses = ["migrating", "migrated", "wireOther"] as const

/** A cause a call ran nothing against another snapshot by (staleCauses). */
export type StaleCause = (typeof staleCauses)[number]

/**
 * The causes no session could be had for now (`unavailable`), each one that may pass:
 *
 * - `connectionRefused`: nothing accepted the connection at its address: ECONNREFUSED, or ENOENT where a socket's path
 *   is absent;
 * - `hostUnreachable`: no route reaches the host: EHOSTUNREACH, ENETUNREACH, EHOSTDOWN, ENETDOWN;
 * - `hostUnresolved`: the host's name did not resolve: ENOTFOUND, EAI_AGAIN;
 * - `timedOut`: the operating system gave up on the connection, ETIMEDOUT: no answer reached it within its TCP
 *   timeouts;
 * - `connectionClosed`: the connection closed before the session was ready: the server closed it with no
 *   ErrorResponse, or the socket was reset, ECONNRESET, EPIPE, ECONNABORTED;
 * - `serverDown`: the server is shut down by its administrator (57P01 admin_shutdown), after a crash (57P02
 *   crash_shutdown), or accepts no connection now, starting, recovering or stopping (57P03 cannot_connect_now);
 * - `tooManyConnections`: every connection slot is taken, the server's, its reserved ones' or a database's, 53300
 *   too_many_connections (a login's own CONNECTION LIMIT reached at a pooled session's startup is no refusal of a call:
 *   its pool asks again until a session of the login frees);
 * - `providerUnavailable`: the connection's credential Effect could not have its credential now, its provider
 *   unavailable (CredentialUnavailable): nothing was sent, and the same call may pass once the provider answers;
 * - `layerReleased`: the DbLayer the Db was opened under, a live read's among them, or the LiveSource layer a live
 *   read registered on, was released;
 * - `verifierUnavailable`: the layer's verify could not judge the call's token now (VerifierUnavailable), its
 *   verifier's service down or unreachable: no token was refused, and the same call may pass once it answers;
 * - `sessionLost`: a session the installation's live source holds was lost with no report of the server's: its
 *   listening session ended, the transport lost its connection, a fan-out's COMMIT went
 *   unanswered, or its leader's replication stream sent nothing past its deadline (a session the server ended with
 *   its report reads by that report's SQLSTATE instead, 57P01 as `serverDown`);
 * - `slotInvalidated`: the installation's replication slot was invalidated: its live leader makes it again;
 * - `leaderFailed`: the process's candidacy for the installation's live leader failed with no connection's refusal,
 *   no server's report and no lost session as its cause: an answer, a message or a secret it cannot read, a statement
 *   past a bound, or a replication stream the server ended.
 */
export const unavailableCauses = [
	"connectionRefused",
	"hostUnreachable",
	"hostUnresolved",
	"timedOut",
	"connectionClosed",
	"serverDown",
	"tooManyConnections",
	"providerUnavailable",
	"layerReleased",
	"verifierUnavailable",
	"sessionLost",
	"slotInvalidated",
	"leaderFailed"
] as const

/** A cause no session could be had for now (unavailableCauses). */
export type UnavailableCause = (typeof unavailableCauses)[number]

/**
 * Why no session could be had for now (`unavailable`): a named cause (unavailableCauses), each one that may pass. A
 * cause no name classifies, a server's report with any other SQLSTATE or a socket's failure with any other code, is no
 * cause that passes, and is `failed`.
 */
export type UnavailableReason = { readonly _tag: UnavailableCause }

/**
 * The texts each arm of a transient refusal names beside its tag (core/errors.ts TransientReason): a deadlock and a
 * full lock table nothing;
 * a lookup moved and a put's target in conflict, the relation; an unseen occupant, the relation and its unique or
 * exclusion constraint. What the wire carries and the document states of a transient CallError's reason.
 */
export const transientMembers = {
	Deadlock: [],
	LockTableFull: [],
	LookupMoved: ["relation"],
	PutTargetConflict: ["relation"],
	UnseenOccupant: ["relation", "constraint"]
} as const satisfies {
	readonly [T in TransientReason["_tag"]]: ReadonlyArray<
		Exclude<keyof Extract<TransientReason, { readonly _tag: T }>, "_tag">
	>
}

/**
 * Which transport bound an execution's parameters are past, found on the host before its flight is sent:
 *
 * - message: the Bind message of the flight's statement at `statement` would be `bytes` long, as its length word
 *   counts it, past the longest message PostgreSQL reads, `limit` (messageMaxBytes), past which the
 *   backend ends the connection instead of answering. A family statement, which no execution cuts (its counts and ends
 *   are drawn over every row it holds), meets it as every statement does: the largest real call, pantry's QTI publish
 *   at 161.8 MB, is about 6 times under it; a real call that approaches it is answered by cutting the family statement
 *   by owner group, never by carrying its rows between statements;
 * - literal: the binary array of the relation input `input`'s column `column`, each element in its base type's
 *   binary format, would be longer than the longest message PostgreSQL reads, `limit` bytes (messageMaxBytes), so no
 *   placeholder can carry it (ir/products.ts LiteralBound);
 * - elements: that array would hold `count` elements, past the most PostgreSQL's array_recv reads, `limit`
 *   (core/wire.ts maxArrayElements), whatever its bytes;
 * - memory: the array PostgreSQL's array_recv builds of that array, each element as its receive function holds it,
 *   aligned, would take `bytes`, past its largest allocation, `limit` (core/wire.ts maxArrayHeldBytes), though its
 *   message fits;
 * - facts: the call states `count` facts across its inputs, past the most the host holds of one call, `limit`
 *   (core/text.ts hostMapMaxEntries), its facts each an entry of the maps it deduplicates them in;
 * - flight: the flight's messages, every byte pg writes for it in its one corked write, would be `bytes` long, past the
 *   most one write over TLS carries, `limit` (flightMaxBytes), past which the write fails whole and the
 *   connection with it, its end unsent;
 * - input: the member `input`'s arrays, or one row of it for a nested write, would make a Bind message of at least
 *   `bytes`, past the longest message PostgreSQL reads, `limit` (ir/products.ts MessageBound), found from its values'
 *   lengths before any of its bytes is read or copied;
 * - stage: the member `input` stages `count` rows, past the most its stage numbers by its int4 ordinal, `limit`
 *   (core/integers.ts int4Max), found before any of its rows is written (ir/products.ts StageBound).
 *
 * None bounds a count of rows: a ChangeSet input, a relation parameter or a family of any number of facts travels
 * whenever each row's texts fit and the call's flight fits one write.
 */
export type InputBound =
	| {
			readonly kind: "message"
			readonly statement: number
			readonly bytes: number
			readonly limit: number
	  }
	| {
			readonly kind: "literal"
			readonly input: string
			readonly column: string
			readonly limit: number
	  }
	| {
			readonly kind: "elements"
			readonly input: string
			readonly column: string
			readonly count: number
			readonly limit: number
	  }
	| {
			readonly kind: "memory"
			readonly input: string
			readonly column: string
			readonly bytes: number
			readonly limit: number
	  }
	| {
			readonly kind: "facts"
			readonly count: number
			readonly limit: number
	  }
	| {
			readonly kind: "flight"
			readonly bytes: number
			readonly limit: number
	  }
	| {
			readonly kind: "stage"
			readonly input: string
			readonly count: number
			readonly limit: number
	  }
	| {
			readonly kind: "keys"
			readonly document: number
			readonly bytes: number
			readonly limit: number
	  }
	| {
			/**
			 * A write's change of a stored relation past what one map of its rows holds (core/wire.ts
			 * derivedMapMaxBytes): `document`, the write's place among a load's documents (0 for a served write's call),
			 * and `bytes`, its change's measure (load/visible.ts entryBytes).
			 */
			readonly kind: "derived"
			readonly document: number
			readonly bytes: number
			readonly limit: number
	  }

/**
 * Which part of a call's input is no shape of its own, at the boundary that reads it, before any SQL: `envelope`, no
 * record of exactly `params` and `facts` (and `window`, a paged member's), or one whose reading throws; `params`,
 * params that are no record, or whose reading throws; `facts`, facts a member that takes none is given, any but `{}`;
 * `window`, a window that is no record of exactly an anchor and a size; `size`, a size that is no safe integer of at
 * least 1; `anchor`, an anchor that is no start, end, or after or before with a key of one value per comparator of the
 * page's completed order, each admitted by its comparator column's codec.
 */
export const inputShapes = ["envelope", "params", "facts", "window", "size", "anchor"] as const

/** A part of a call's input that is no shape of its own (inputShapes). */
export type InputShape = (typeof inputShapes)[number]

/**
 * Why a call's input is refused at the boundary that reads it, before any SQL: a part of it no shape of its own
 * (InputShape), or a key of its params that names none of its program's parameters (`undeclared`, reader/params.ts
 * readParams): the program, by the name its workload serves it under, and the key, so a parameter the caller meant and
 * misspelled, or one another program takes, is refused as itself, never bound to nothing.
 */
export type CallInputFault =
	| { readonly kind: InputShape }
	| { readonly kind: "undeclared"; readonly program: string; readonly parameter: string }

/**
 * The causes a call's input is refused by at the HTTP door that name nothing beside themselves: a call naming no wire
 * digest (`wireAbsent`), a body that cannot be read (`bodyUnreadable`), and one that is no JSON text in UTF-8
 * (`bodyNoJson`).
 */
export const inputCauses = ["wireAbsent", "bodyUnreadable", "bodyNoJson"] as const

/** A cause a call's input is refused by at the HTTP door (inputCauses). */
export type InputCause = (typeof inputCauses)[number]

/**
 * Why a call's input was refused (`input`), as data, so a caller branches on it, never on the message:
 *
 * - a door cause (inputCauses);
 * - `unparsed`: the body, or a typed client's input, does not parse as the member's wire input, its fault's `kind`
 *   (live/wire.ts wireFaults) at its path `at`;
 * - `encoding`: a codec refused a parameter's or a fact's value, `place` where it sits (core/errors.ts EncodingPlace),
 *   `fault` the codec's word (CodecFault), never the value;
 * - `tooLarge`: the input is past a bound of its transport (InputBound), split it across calls;
 * - `refused`: a part of the input is no shape of its own, or names no parameter of its program (CallInputFault);
 * - `pattern`: a pattern parameter's source its read refused, `param` the parameter, `refusal` where or why.
 */
export type InputReason =
	| { readonly _tag: InputCause }
	| {
			readonly _tag: "unparsed"
			readonly kind: WireFaultKind
			readonly at: ReadonlyArray<string | number>
	  }
	| { readonly _tag: "encoding"; readonly place: EncodingPlace; readonly fault: CodecFault }
	| { readonly _tag: "tooLarge"; readonly bound: InputBound }
	| { readonly _tag: "refused"; readonly fault: CallInputFault }
	| { readonly _tag: "pattern"; readonly param: string; readonly refusal: PatternInputRefusal }

/**
 * Why a pattern parameter's source was refused (InputReason `pattern`), as data: a construct outside grizzle's grammar
 * at its code-point `offset` in the source, or a size past PostgreSQL's regex compile space; the error's message states
 * the rest.
 */
export type PatternInputRefusal =
	| { readonly kind: "construct"; readonly offset: number; readonly construct: string }
	| { readonly kind: "compileSpace" }

/**
 * What one member of an event's payload holds, by the slot that types it: reset's key fields; a row; a key; the key a
 * row follows, null for the first; a write's outcome; and a CallError, of the kinds its answer may end with (Failure).
 */
export interface EventSlotValues<Row, Outcome, Failure> {
	readonly fields: KeyFields
	readonly row: Row
	readonly key: RowKey
	readonly after: RowKey | null
	readonly outcome: Outcome
	readonly error: Failure
}

/** The slots a member of an event's payload is typed by. */
export type EventSlot = keyof EventSlotValues<unknown, unknown, unknown>

/** An event's payload: each member's name, with the slot that types it. */
export type EventPayload = { readonly [member: string]: EventSlot }

/**
 * What one member of a CallError's payload holds, by the slot that types it: a text; a refusal's laws and witness;
 * which concurrent refusal a transient error met, with what it names (core/errors.ts TransientReason); why a
 * connection was not authenticated (CredentialReason); why no session could be had for now (UnavailableReason); why a
 * call ran nothing against another snapshot, its cause (staleCauses); and the parameter a pattern refused a value at
 * (core/identity.ts ParamPlace). Every reason is a `{ _tag }` record, its arm's members beside its tag. No CallError
 * holds an event's slot, a row, a key or another CallError.
 */
export interface ErrorSlotValues<N extends string = string> {
	readonly text: string
	readonly refused: BrokenLaws<N>
	readonly witness: Witness
	readonly transientReason: TransientReason
	readonly credentialReason: CredentialReason
	readonly unavailableReason: UnavailableReason
	readonly staleReason: { readonly _tag: StaleCause }
	readonly inputReason: InputReason
	readonly paramPlace: ParamPlace
}

/** The slots a member of a CallError's payload is typed by. */
export type ErrorSlot = keyof ErrorSlotValues

/** A CallError's payload: each member's name, with the slot that types it. */
export type ErrorPayload = { readonly [member: string]: ErrorSlot }

/**
 * Whether running the same call again is safe: `safe`, nothing committed and the failure is not the call's own, so the
 * same call may succeed; `never`, the same call meets the same answer, or may apply twice.
 */
export type Retry = "safe" | "never"

/**
 * The one classification of every failure a call ends with: each error's retry, and the members its payload holds
 * beside its `message`, the failure's own words (the server's report where the database refused).
 *
 * - `route`: no served program at the path: an unknown login, role or program, or a method other than POST.
 * - `input`: the body, a parameter or a fact does not decode, or a parameter or fact a codec refuses, past its size
 *   bound included.
 * - `paramRejected`: PostgreSQL refused a parameter's value outside its pattern as it bound it, a byte bound
 *   (`str.bytes`) among them: `param` is where, a scalar parameter by its name or a field of a relation parameter's
 *   facts by the parameter's name and the field's (ParamPlace).
 * - `tokenRefused`: no token where the role declares a context, a token its verify refuses, or claims that do not
 *   decode through the role's contexts.
 * - `tokenExpired`: the token expired, before the call or while it streamed: the same call with a fresh token.
 * - `refused`: the schema's laws refused the write: which laws and how grizzle decided them, and the witness.
 * - `outsideWorld`: a fact the write adds lies outside the written world relation.
 * - `transient`: a deadlock refused the attempt (40P01) or a concurrent writer's change met it, and it changed
 *   nothing (TransientFailure); `reason` names which, with the relation, and the constraint, its arm names
 *   (TransientReason).
 * - `credentialRefused`: no session could be had because its connection was not authenticated, either way: the
 *   credential could not be had or the server refused it, or the server's certificate did not verify; nothing was
 *   sent, and the same call meets the same refusal until the connection's configuration changes; `reason` names which
 *   (CredentialReason).
 * - `unavailable`: no session could be had for now: the pool or the handle refused one before anything was sent, for
 *   a cause that may pass; `reason` names which (UnavailableReason).
 * - `transport`: a connection broke before the terminal event, the client's exchange or the server's session, of a
 *   read, which commits nothing, or of a write before its COMMIT was sent.
 * - `stale`: the database does not hold the snapshot the server was deployed with, or the call's wire names another
 *   form, so the call ran nothing; `reason` names which (staleCauses).
 * - `commitUnknown`: a write's COMMIT was sent and no answer came: it may have committed.
 * - `failed`: the server or the database failed the call otherwise, the same call meeting it again: a statement it
 *   refused, a refusal or a socket's failure with a code that names no cause that passes, a lost connection, an answer
 *   that does not read.
 */
export const callErrors = {
	route: { retry: "never", payload: { message: "text" } },
	input: { retry: "never", payload: { message: "text", reason: "inputReason" } },
	paramRejected: { retry: "never", payload: { message: "text", param: "paramPlace" } },
	tokenRefused: { retry: "never", payload: { message: "text" } },
	tokenExpired: { retry: "safe", payload: { message: "text" } },
	refused: {
		retry: "never",
		payload: { message: "text", refused: "refused", witness: "witness" }
	},
	outsideWorld: { retry: "never", payload: { message: "text", relation: "text" } },
	transient: { retry: "safe", payload: { message: "text", reason: "transientReason" } },
	credentialRefused: { retry: "never", payload: { message: "text", reason: "credentialReason" } },
	unavailable: { retry: "safe", payload: { message: "text", reason: "unavailableReason" } },
	transport: { retry: "safe", payload: { message: "text" } },
	stale: { retry: "never", payload: { message: "text", reason: "staleReason" } },
	commitUnknown: { retry: "never", payload: { message: "text" } },
	failed: { retry: "never", payload: { message: "text" } }
} as const satisfies {
	readonly [kind: string]: { readonly retry: Retry; readonly payload: ErrorPayload }
}

/** The errors' kinds. */
export type CallErrorKind = keyof typeof callErrors

/** The members of an event's payload, each typed by its slot, an error as Failure, the kinds its answer may end with. */
export type EventPayloadOf<P extends EventPayload, Row, Outcome, Failure> = {
	readonly [M in keyof P]: EventSlotValues<Row, Outcome, Failure>[P[M]]
}

/** The members of a CallError's payload, each typed by its slot, a refusal's own laws named by one of N. */
export type ErrorPayloadOf<P extends ErrorPayload, N extends string = string> = {
	readonly [M in keyof P]: ErrorSlotValues<N>[P[M]]
}

/**
 * The error of kind K: its kind as its `_tag`, so Effect's catchTag selects it (`Effect.catchTag("refused", ...)`), the
 * retry the classification gives it, and its payload: a refusal's own laws' declared entries each named by one of N, the
 * names the Db's levels declare (types/schema LawNameOf), any text where its type states none.
 */
export type CallErrorOf<K extends CallErrorKind, N extends string = string> = {
	readonly _tag: K
	readonly retry: (typeof callErrors)[K]["retry"]
} & ErrorPayloadOf<(typeof callErrors)[K]["payload"], N>

/** The errors of the kinds K, each of its own kind (CallErrorOf), a refusal's own laws named by one of N. */
export type CallErrorIn<K extends CallErrorKind, N extends string = string> = {
	readonly [k in K]: CallErrorOf<k, N>
}[K]

/** Every failure a call ends with (callErrors), a refusal's own laws named by one of N. */
export type CallError<N extends string = string> = CallErrorIn<CallErrorKind, N>

/**
 * The member a runtime value's arm is told by, Effect's `_tag`, on the wire and in the wire's JSON Schema alike: a
 * write's outcome, a CallError and its unavailable reason each carry it, and live/codec.ts writes and reads it and
 * live/shape.ts states it by this one name, so the document a client reads its answers by and the answers it reads
 * cannot name an arm two ways.
 */
export const wireTag = "_tag" as const satisfies keyof CallError &
	keyof UnavailableReason &
	keyof WriteOutcome<unknown, string>

/** The error of kind `kind` with its payload, its retry the classification's. */
export const callError = <K extends CallErrorKind>(
	kind: K,
	payload: ErrorPayloadOf<(typeof callErrors)[K]["payload"]>
): CallErrorOf<K> => ({ _tag: kind, retry: callErrors[kind].retry, ...payload })

/**
 * Where a call's failure is met, each with exactly the kinds of CallError it is read as. Each source's reading is a
 * table keyed by what fails there (adapter live/call-error.ts), which must name each of its kinds and no other, and
 * each of its producers is typed by its kinds (FailureOf):
 *
 * - `door`: the HTTP door, before any member runs: a request line no route serves, a wire header naming no digest or
 *   another (wireRefusals), an Authorization header holding no bearer token68, no token where the role declares a context,
 *   a body that is no JSON text or not the member's input;
 * - `open`: the opening of the Db a served call runs on, through the layer's verify and the role's contexts
 *   (OpenError), its verifier unavailable among them;
 * - `read`: a read's run, its input's parse included (ReadError);
 * - `watch`: a live read's subscription: its change source's refusal or loss, its layer's release, its token's expiry;
 * - `apply`: a write's run, its input's parse included, and its refusal by the laws or by a fact outside the world
 *   relation (ApplyError).
 */
export const failures = {
	door: ["route", "input", "tokenRefused", "stale"],
	open: ["route", "tokenRefused", "unavailable", "failed"],
	read: [
		"refused",
		"input",
		"paramRejected",
		"credentialRefused",
		"unavailable",
		"transport",
		"stale",
		"failed"
	],
	watch: ["credentialRefused", "unavailable", "stale", "failed", "tokenExpired"],
	apply: [
		"input",
		"paramRejected",
		"transient",
		"credentialRefused",
		"unavailable",
		"transport",
		"stale",
		"commitUnknown",
		"failed",
		"refused",
		"outsideWorld"
	]
} as const satisfies { readonly [source: string]: NonEmptyReadonlyArray<CallErrorKind> }

/** The sources a call's failure is met at (failures). */
export type FailureSource = keyof typeof failures

/** The kinds of CallError the sources S read their failures as. */
export type FailureKind<S extends FailureSource> = (typeof failures)[S][number]

/** The CallErrors the sources S read their failures as, a refusal's own laws named by one of N. */
export type FailureOf<S extends FailureSource, N extends string = string> = CallErrorIn<
	FailureKind<S>,
	N
>

/**
 * What a member's answer is, each with the sources of the failures its calls meet (failures): a live read's, its run's
 * and its subscription's; an answered read's, at its call's instant alone, its run's alone; and a ChangeSet's, its run's.
 */
export const answers = {
	live: ["read", "watch"],
	answered: ["read"],
	change: ["apply"]
} as const satisfies { readonly [answer: string]: NonEmptyReadonlyArray<FailureSource> }

/** The kind of a member's answer (answers). */
export type AnswerKind = keyof typeof answers

/** The CallErrors a member's calls of the answers A end with, a refusal's own laws named by one of N. */
export type AnswerFailure<A extends AnswerKind, N extends string = string> = FailureOf<
	(typeof answers)[A][number],
	N
>

/** The sources every call over HTTP meets before its member runs, beside its answer's: its door, then its Db's opening. */
export const servedSources = [
	"door",
	"open"
] as const satisfies NonEmptyReadonlyArray<FailureSource>

/** The request header a call names the wire it was built for by, its digest (live/member.ts WireDigest). */
export const wireHeader = "grizzle-wire"

/**
 * What a call's wire header is refused as, before its Db opens: naming no digest, `input`; naming another form of its
 * member than the one served, `stale`, so a client never decodes an answer by a form the server no longer serves.
 */
export const wireRefusals = { absent: "input", other: "stale" } as const satisfies {
	readonly [refusal: string]: CallErrorKind
}

/**
 * What an event is to its stream: an `item` of the answer; `ready`, the read's value is whole; `error`, the answer
 * failed; `end`, nothing follows.
 */
export type Role = "item" | "ready" | "error" | "end"

/**
 * An event's descriptor: its role and the members its payload holds, and a `ready`'s the event that follows it
 * (`next`): a live read's a change, an answered read's its `end`, since no change wakes it.
 */
export type EventDescriptor =
	| { readonly role: Exclude<Role, "ready">; readonly payload: EventPayload }
	| { readonly role: "ready"; readonly payload: EventPayload; readonly next: "change" | "end" }

const reset = { role: "item", payload: { key: "fields" } } as const
const remove = { role: "item", payload: { key: "key" } } as const
const ready = { role: "ready", payload: {}, next: "change" } as const
const answeredReady = { role: "ready", payload: {}, next: "end" } as const
const error = { role: "error", payload: { error: "error" } } as const
const end = { role: "end", payload: {} } as const

const upsert = { role: "item", payload: { row: "row", after: "after" } } as const

/**
 * The events of each shape of answer, by name: a read's, its list's, live or answered at its call's instant alone
 * (answeredList), which no change wakes, and a write's.
 */
export const events = {
	list: { reset, upsert, remove, ready, error, end },
	answeredList: { reset, upsert, ready: answeredReady, error, end },
	write: { outcome: { role: "item", payload: { outcome: "outcome" } }, error, end }
} as const satisfies {
	readonly [shape: string]: { readonly [name: string]: EventDescriptor }
}

/** The shapes of answer: a read's list, live or answered at its call's instant alone, and a write's. */
export type Shape = keyof typeof events

/** The answers of each shape (answers): a read's live, an answered one's at its call's instant alone, a write's a ChangeSet's. */
export interface ShapeAnswers {
	readonly list: "live"
	readonly answeredList: "answered"
	readonly write: "change"
}

/** The CallErrors an answer of shape S ends with: its answers' (AnswerFailure), a refusal's own laws named by one of N. */
export type ShapeFailure<S extends Shape, N extends string = string> = AnswerFailure<
	ShapeAnswers[S],
	N
>

/**
 * The event `name` of shape S over Row and Outcome: its name as `_tag`, and its payload's members, an error of the
 * kinds the shape's answers end with (ShapeFailure).
 */
type EventNamed<
	S extends Shape,
	Name extends keyof (typeof events)[S],
	Row,
	Outcome,
	N extends string
> = {
	readonly _tag: Name
} & EventPayloadOf<DescribedPayload<S, Name>, Row, Outcome, ShapeFailure<S, N>>

type DescribedPayload<
	S extends Shape,
	Name extends keyof (typeof events)[S]
> = (typeof events)[S][Name] extends { readonly payload: infer P extends EventPayload } ? P : never

/**
 * Every event of an answer of shape S, over its rows Row and a write's Outcome, its error's refusal's own laws named by
 * one of N.
 */
export type EventOfShape<S extends Shape, Row, Outcome, N extends string = string> = {
	readonly [Name in keyof (typeof events)[S]]: EventNamed<S, Name, Row, Outcome, N>
}[keyof (typeof events)[S]]

/** The roles of the events a call's value is made of: its items, and the event that makes the value whole. */
export type ValueRole = Exclude<Role, "error" | "end">

/** The names of shape S's events a value is made of (ValueRole): every event but its error and its end. */
type ValueEventName<S extends Shape> = {
	readonly [Name in keyof (typeof events)[S]]: (typeof events)[S][Name] extends {
		readonly role: ValueRole
	}
		? Name
		: never
}[keyof (typeof events)[S]]

/** The events of an answer of shape S its value is made of (ValueRole), over its rows Row and a write's Outcome. */
export type ValueEventOfShape<S extends Shape, Row, Outcome> = {
	readonly [Name in ValueEventName<S>]: EventNamed<S, Name, Row, Outcome, string>
}[ValueEventName<S>]

/** A read's events its value is made of: its reset, upserts, removes and ready. */
export type ListValueEvent<Row> = ValueEventOfShape<"list", Row, never>

/** A write's event its value is made of: its outcome. */
export type WriteValueEvent<Outcome> = ValueEventOfShape<"write", never, Outcome>

/** A read's events. */
export type ListEvent<Row> = EventOfShape<"list", Row, never>

/**
 * A read's events whose error is Failure, the kinds its answer ends with: a live read's (ListEvent, Failure its
 * ShapeFailure) and an answered one's (AnsweredListEvent) alike, which the one fold reads (live/fold.ts fold).
 */
export type ReadEvent<Row, Failure> =
	| Exclude<ListEvent<Row>, { readonly _tag: "error" }>
	| { readonly _tag: "error"; readonly error: Failure }

/** An answered read's events, at its call's instant alone. */
export type AnsweredListEvent<Row> = EventOfShape<"answeredList", Row, never>

/** A write's events. */
export type WriteEvent<Outcome> = EventOfShape<"write", never, Outcome>

/** A read's change: an upsert of a row after a key, a move when its key is present, or a removal. */
export type ListChange<Row> = Extract<ListEvent<Row>, { readonly _tag: "upsert" | "remove" }>
