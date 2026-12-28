/**
 * The SQLSTATEs grizzle acts on, by name, and a server error's SQLSTATE as one of them or another: failureOf (pg.ts)
 * reads it once, and each caller classifies it by an exhaustive switch over the closed set, so a misspelled code
 * compiles nowhere. A SQLSTATE means what its context says (42P01 is no installation yet at a lock or a diagnosis and a
 * catalog change in a call; 55P03 is a deadline in a call and a held lock at migrate), so the classifications live with
 * their callers; this module is only the vocabulary.
 */

import { Array as Arr, Record as Rec } from "effect"

/**
 * Every SQLSTATE grizzle names, by PostgreSQL 19's condition name (Appendix A) and grizzle's own (25Z01, GZ001, GZ002, GZ003, GZ004, GZ005),
 * a superset of the codes grizzle's SQL raises (compiler/test/ir/golden/sqlstates.tsv, held by test/unit/run/sqlstates.test.ts).
 */
export const SqlStateCode = {
	ProtocolViolation: "08P01",
	InvalidParameterValue: "22023",
	InvalidRegularExpression: "2201B",
	FeatureNotSupported: "0A000",
	CardinalityViolation: "21000",
	IntegrityConstraintViolation: "23000",
	RestrictViolation: "23001",
	NotNullViolation: "23502",
	ForeignKeyViolation: "23503",
	UniqueViolation: "23505",
	CheckViolation: "23514",
	ExclusionViolation: "23P01",
	InFailedSqlTransaction: "25P02",
	TransactionTimeout: "25P04",
	ReadCommittedRequired: "25Z01",
	InvalidSqlStatementName: "26000",
	InvalidAuthorizationSpecification: "28000",
	InvalidPassword: "28P01",
	InvalidSchemaName: "3F000",
	SerializationFailure: "40001",
	DeadlockDetected: "40P01",
	InsufficientPrivilege: "42501",
	UndefinedColumn: "42703",
	UndefinedObject: "42704",
	UndefinedFunction: "42883",
	UndefinedTable: "42P01",
	DuplicatePreparedStatement: "42P05",
	OutOfMemory: "53200",
	TooManyConnections: "53300",
	LockNotAvailable: "55P03",
	QueryCanceled: "57014",
	FenceRefused: "GZ001",
	TransitionRefused: "GZ002",
	LargeObjectStored: "GZ003",
	GateRefused: "GZ004",
	LockShareExceeded: "GZ005",
	OutcomeArmRefused: "GZ006",
	NoDataFound: "P0002",
	InternalError: "XX000"
} as const

/** A SQLSTATE grizzle names. */
export type KnownSqlState = (typeof SqlStateCode)[keyof typeof SqlStateCode]

/** A server error's SQLSTATE: one grizzle names, its tag the code itself, or another, kept as PostgreSQL sent it. */
export type SqlState =
	| { readonly tag: KnownSqlState }
	| { readonly tag: "Other"; readonly raw: string }

/**
 * The SQLSTATEs a generated program's refusal can name: the integrity violations a write's constraints raise, and an
 * update or delete by key's own two, under its key constraint: a key no stored row holds (P0002) and a key submitted
 * twice (21000).
 */
export const refusalSqlStates = [
	SqlStateCode.CardinalityViolation,
	SqlStateCode.ForeignKeyViolation,
	SqlStateCode.UniqueViolation,
	SqlStateCode.CheckViolation,
	SqlStateCode.ExclusionViolation,
	SqlStateCode.NoDataFound
] as const

/** A SQLSTATE a generated program's refusal can name. */
export type RefusalSqlState = (typeof refusalSqlStates)[number]

/** A SQLSTATE an expected arm of a write can match: any constraint refusal state or a pre-state outcome arm (`GZ006`). */
export type ExpectedSqlState = RefusalSqlState | typeof SqlStateCode.OutcomeArmRefused

const known: ReadonlyMap<string, SqlState> = new Map(
	Arr.map(Rec.values(SqlStateCode), (tag): readonly [string, SqlState] => [tag, { tag }])
)

/** The SQLSTATE `raw` names. */
export const sqlStateOf = (raw: string): SqlState => known.get(raw) ?? { tag: "Other", raw }

/** A SQLSTATE's five characters, for a diagnostic. */
export const sqlStateText = (state: SqlState): string =>
	state.tag === "Other" ? state.raw : state.tag
