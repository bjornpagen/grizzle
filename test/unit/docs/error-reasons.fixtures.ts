import { Array as Arr, Option, Record as Rec, String as Str } from "effect"
import type {
	ApplyError,
	ReadError,
	ReadReason,
	ExecutionReason,
	TransportReason
} from "#adapter/errors/execution.ts"
import type { LeaderReason } from "#adapter/live/leader.ts"
import type { SourceLoss, SourceRefusal } from "#adapter/live/source.ts"
import type { CompileReasonTag } from "#compiler/core/errors.ts"

/**
 * Every reason a CompileError holds, by its tag, under itself: complete by its type, so a reason added to the engine is
 * a compile error here until it is listed, and the reference is then held to name it.
 */
const compileReasonTags: { readonly [T in CompileReasonTag]: T } = {
	Refused: "Refused",
	MalformedDescription: "MalformedDescription",
	MalformedArtifact: "MalformedArtifact",
	ArtifactFormat: "ArtifactFormat",
	UnsupportedOperation: "UnsupportedOperation",
	UndeclaredDrop: "UndeclaredDrop",
	Misdeclared: "Misdeclared",
	UnsupportedLawFamily: "UnsupportedLawFamily",
	UnrepresentableKey: "UnrepresentableKey",
	FoldOverProjection: "FoldOverProjection",
	UnstatedKey: "UnstatedKey",
	QueriedOwnerAppend: "QueriedOwnerAppend",
	MissingDiscriminant: "MissingDiscriminant",
	AttachedParentUnbound: "AttachedParentUnbound",
	AttachedPage: "AttachedPage",
	DescribedHeadingMismatch: "DescribedHeadingMismatch",
	DomainLiteral: "DomainLiteral",
	DuplicateIdentity: "DuplicateIdentity",
	OutsideRole: "OutsideRole",
	IdentifierCollision: "IdentifierCollision",
	IdentifierTooLong: "IdentifierTooLong",
	DecodedColumnTooLong: "DecodedColumnTooLong",
	DigestCollision: "DigestCollision",
	ResourceBound: "ResourceBound",
	PartialOperation: "PartialOperation",
	RecursionRefused: "RecursionRefused",
	DerivedRefused: "DerivedRefused",
	ForeignLevel: "ForeignLevel",
	CrossInstallation: "CrossInstallation",
	RootsApart: "RootsApart",
	BodyReach: "BodyReach",
	CrossingRecreates: "CrossingRecreates",
	LevelRefused: "LevelRefused",
	FragmentRefused: "FragmentRefused",
	GeneratedRefused: "GeneratedRefused",
	RoleRefused: "RoleRefused",
	LoginRefused: "LoginRefused",
	ContextRefused: "ContextRefused",
	ScopeRefused: "ScopeRefused",
	UnfillableField: "UnfillableField",
	UnwritableRelation: "UnwritableRelation",
	InstantRefused: "InstantRefused",
	PlaceRefused: "PlaceRefused",
	CascadedCopyAppend: "CascadedCopyAppend",
	StaleDerivedRead: "StaleDerivedRead",
	UnorderableStratum: "UnorderableStratum",
	ReadBackCrossesStatements: "ReadBackCrossesStatements",
	BorrowRefused: "BorrowRefused",
	UnrankedLock: "UnrankedLock",
	LockOrderCycle: "LockOrderCycle",
	UninstalledDomain: "UninstalledDomain",
	UninstalledFunction: "UninstalledFunction",
	UninstalledIndex: "UninstalledIndex"
}

/**
 * The reason classes a call's CallError is read from (adapter/live/call-error.ts): a read's, a write's, a live read's
 * source's and its leader's, by their types; and the ends of a live read's subscription and the HTTP door's refusals,
 * which call-error.ts reads by their tags alone.
 */
type CallReasonTag =
	| ReadReason["_tag"]
	| Exclude<ReadError["_tag"], "ReadFailure">
	| TransportReason["_tag"]
	| ExecutionReason["_tag"]
	| Exclude<ApplyError["_tag"], "TransportFailure" | "ExecutionFailure">
	| LeaderReason["_tag"]
	| SourceRefusal["_tag"]
	| SourceLoss["_tag"]
	| "SourceClosed"
	| "Unsourced"
	| "TokenExpired"
	| "RouteUnserved"
	| "WireAbsent"
	| "WireOther"
	| "TokenUnreadable"
	| "TokenAbsent"
	| "BodyUnreadable"
	| "BodyNoJson"
	| "InputUnparsed"

/** Every reason class a CallError is read from, under itself: complete by its type, as compileReasonTags is. */
const callReasonTags: { readonly [T in CallReasonTag]: T } = {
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
	AcquireTimedOut: "AcquireTimedOut",
	ServerError: "ServerError",
	BeginRefused: "BeginRefused",
	RollbackRefused: "RollbackRefused",
	LawRejected: "LawRejected",
	ParamRejected: "ParamRejected",
	PatternRefused: "PatternRefused",
	ConnectionLost: "ConnectionLost",
	CommitLost: "CommitLost",
	FlightTimedOut: "FlightTimedOut",
	DriverFailure: "DriverFailure",
	UnreadableAnswer: "UnreadableAnswer",
	CompileError: "CompileError",
	EncodingFailure: "EncodingFailure",
	InputRejected: "InputRejected",
	InputTooLarge: "InputTooLarge",
	StatementTooLarge: "StatementTooLarge",
	CallInputRefused: "CallInputRefused",
	StaleSnapshot: "StaleSnapshot",
	AdviceUnloaded: "AdviceUnloaded",
	TransientFailure: "TransientFailure",
	CommitUnknown: "CommitUnknown",
	InvariantRejected: "InvariantRejected",
	OutsideWorld: "OutsideWorld",
	BatchRefused: "BatchRefused",
	CommitRefused: "CommitRefused",
	ReplicationEnded: "ReplicationEnded",
	MessageUnreadable: "MessageUnreadable",
	ChangesUnroutable: "ChangesUnroutable",
	SecretUnreadable: "SecretUnreadable",
	SenderTimeoutUnreadable: "SenderTimeoutUnreadable",
	ReplicationSilent: "ReplicationSilent",
	LeaderDied: "LeaderDied",
	SourceInvalidated: "SourceInvalidated",
	ListenerLost: "ListenerLost",
	SourceMigrated: "SourceMigrated",
	LeaderFailed: "LeaderFailed",
	SourceClosed: "SourceClosed",
	Unsourced: "Unsourced",
	TokenExpired: "TokenExpired",
	RouteUnserved: "RouteUnserved",
	WireAbsent: "WireAbsent",
	WireOther: "WireOther",
	TokenUnreadable: "TokenUnreadable",
	TokenAbsent: "TokenAbsent",
	BodyUnreadable: "BodyUnreadable",
	BodyNoJson: "BodyNoJson",
	InputUnparsed: "InputUnparsed"
}

/** The reference's tables a reason is named in: CompileError's reason table, or CallError's reason table. */
type ReasonTable = "CompileError" | "CallError"

/** A reason the reference names: its table and its tag. */
interface NamedReason {
	readonly table: ReasonTable
	readonly tag: string
}

/** The cells of errorReasons, minted as a dictionary in its door (test/unit/docs/error-reasons.dictionary.ts). */
export const errorReasonItems: ReadonlyArray<NamedReason> = [
	...Arr.map(Rec.values(compileReasonTags), (tag): NamedReason => ({ table: "CompileError", tag })),
	...Arr.map(Rec.values(callReasonTags), (tag): NamedReason => ({ table: "CallError", tag }))
]

/** The page whose reason tables name every reason. */
export const reference = "docs/errors-and-concurrency.md"

/**
 * The rows of `table` in the reference `doc`: CompileError's, the table after its "**`CompileError`**'s reason" lead;
 * CallError's, the table after "A call's `CallError` is read from the reason that failed it". A table runs from its
 * lead to the first line that is no table row after its header.
 */
export const tableRows = (doc: string, table: ReasonTable): ReadonlyArray<string> => {
	const lead =
		table === "CompileError" ? "**`CompileError`**'s reason" : "A call's `CallError` is read from"
	const at = Str.indexOf(lead)(doc)
	if (Option.isNone(at)) {
		return []
	}
	const lines = Str.split(Str.slice(at.value)(doc), "\n")
	const start = Arr.findFirstIndex(lines, (line) => Str.startsWith("|")(line))
	if (Option.isNone(start)) {
		return []
	}
	return Arr.takeWhile(Arr.drop(lines, start.value), (line) => Str.startsWith("|")(line))
}

/** Whether `rows` name `tag` as code, `` `tag` ``. */
export const names = (rows: ReadonlyArray<string>, tag: string): boolean =>
	Arr.some(rows, (row) => Str.includes(`\`${tag}\``)(row))
