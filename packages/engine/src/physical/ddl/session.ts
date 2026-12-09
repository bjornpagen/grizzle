/**
 * The session's claims, stated by its sealer alone: the seal a session is sealed by once, the entry a transaction's
 * claims are entered by under the session's secret, and the reader every statement reads them through, each a function
 * of the installation's schema that runs as its definer, over the sealed sessions' table (`sessionsTable`).
 *
 * Why a setting alone holds nothing. Every custom setting is a placeholder PostgreSQL makes PGC_USERSET (REL_19_0
 * src/backend/utils/misc/guc.c add_placeholder_variable), which any SQL of the session sets, by SET, set_config, a DO
 * block's SET LOCAL or a statement's own CTE, and no REVOKE SET ON PARAMETER binds; and any SQL of a session holds every
 * power of its session user, since RESET ROLE and set_config('role', 'none', ...) return to it unchecked
 * (src/backend/commands/variable.c check_role, `none`). So a claim a session's setting held, any SQL the session ran
 * could restate. What no SQL of a session writes is a table its definer owns and grants nothing on: the session's secret
 * stands in one, and the setting holds the claims only beside a tag no one without the secret computes.
 *
 * The table. `<schema>.__sessions` (pid integer, started bigint, secret uuid), keyed by pid, one of grizzle's bookkeeping
 * tables (deploy/ledger/ledger.ts bookkeepingTables), owned by the owner, every privilege of PUBLIC's revoked: one row a
 * backend its seal sealed, its pid, its start in microseconds since the Unix epoch, its secret, a version 4 UUID drawn
 * from PostgreSQL's strong random source (122 random bits). A backend's pid and start name it among every backend the
 * server ever ran, and a backend at a pid another held replaces that one's row as it is sealed, so the table holds at
 * most one row a pid the host gives a backend. It is written once a session and read by key, so no session writes the
 * catalog, invalidates another's plans or holds a temporary object for it.
 *
 * The seal, `<schema>.__seal_session() RETURNS uuid`, writes the backend's row with a fresh secret and returns it, once:
 * a second seal of the same backend finds its row at its own start and is refused (55Z05), so a session is sealed at
 * most once and its secret is its sealer's alone. A pool seals each session at its first lease, before any statement
 * of a caller's (the shell's wire/pool.ts firstRead); a direct writer seals its own session first. A READ ONLY
 * transaction writes no row, so a seal runs outside one.
 *
 * The entry, `<schema>.__enter_claims(key uuid, document text) RETURNS void`, refuses (28Z01) a key that is not the
 * secret of the backend's row, a backend no seal sealed among them; else it sets the transaction's `grizzle.claims` to
 * the document after its tag (`tagOf`), sixty-four hex digits of a SHA-256 over the secret and the SHA-256 of the
 * transaction's start in microseconds, a colon and the document. Every Db transaction's prologue calls it, with its
 * session's secret, as the login, before it takes on the role (deploy/ledger/ledger.ts enterQuery): the one check of
 * the key in the transaction. A READ ONLY transaction enters its claims too: the entry writes a setting alone.
 *
 * The reader, `<schema>.__claims() RETURNS text`, returns the document after the setting's tag where the tag is the one
 * the backend's secret gives it at the transaction's start, and the empty text otherwise; NULL where no seal sealed the
 * backend. Any SQL may set the setting, but a document it writes carries no tag of the secret's, and one it copies
 * from another transaction carries the tag of that transaction's start: either reads as no claims, which a context
 * source refuses as absent (sql/print.ts claimsDocument). It is read once per statement as its InitPlan, one probe of
 * the table by its key and two SHA-256s of the document. It is PARALLEL RESTRICTED, since a parallel worker's pid is
 * its own, so a statement that reads the claims still plans in parallel, its leader reading them.
 *
 * Every login holds EXECUTE on all three and every role on the entry and the reader (physical/ddl/roles.ts), so a direct
 * writer enters and reads its claims after its SET ROLE as before it, and PUBLIC on none: the secret, never a grant, is
 * what states a session's claims.
 */
import { identifierOf, identity } from "#compiler/core/identity.ts"
import { type Sqlstate, sqlstates } from "#compiler/core/sqlstate.ts"
import { revokedFromPublic } from "#compiler/physical/ddl/definer.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import type {
	CreateTable,
	Expr,
	FunctionName,
	PlFunction,
	PlStatement,
	QualifiedFunctionRef,
	Revoke
} from "#compiler/sql/ast.ts"
import {
	binary,
	call,
	col,
	core,
	eq,
	firstNonNull,
	lit,
	ne,
	not,
	simpleSelect,
	table,
	target,
	types
} from "#compiler/sql/build.ts"
import { assignments, ungenerated } from "#compiler/sql/generation.ts"
import { claimsSettingName } from "#compiler/sql/print.ts"

/** The session seal's name (identity.sessionSeal). */
export const sessionSealName: string = identifierOf(identity.sessionSeal())

/** The claims entry's name (identity.claimsEntry). */
export const claimsEntryName: string = identifierOf(identity.claimsEntry())

/** The claims reader's name (identity.claimsReader). */
export const claimsReaderName: string = identifierOf(identity.claimsReader())

/** The sealed sessions' table's name (identity.sessions). */
export const sessionsTableName: string = identifierOf(identity.sessions())

/** The sealed sessions' table's columns, in order: each backend's pid, its start in microseconds, its secret. */
const sessionsColumns = ["pid", "started", "secret"] as const

/**
 * The hex digits of a tag before its document in the claims setting: a SHA-256's 32 bytes.
 *
 * @formatConstant SHA-256's digest length, 32 bytes, as hex
 */
const tagDigits = 64

const backendPid: Expr = call("pg_backend_pid", [])
const microsPerSecond = 1_000_000n

/** `timestamp`'s microseconds since the Unix epoch, a bigint: extract's numeric seconds are exact to the microsecond. */
const microsOf = (timestamp: Expr): Expr => ({
	kind: "cast",
	expr: binary(
		"*",
		call("extract", [lit.text("epoch", types.text), timestamp]),
		lit.int(microsPerSecond, types.numeric)
	),
	type: types.bigint
})

/** The sealed sessions' table of `schema` (see the header), created in Setup among grizzle's bookkeeping tables. */
export const sessionsTable = (schema: string): CreateTable => ({
	kind: "createTable",
	table: { schema, name: sessionsTableName },
	columns: [
		{ name: "pid", type: types.integer, collation: undefined, generated: undefined },
		{ name: "started", type: types.bigint, collation: undefined, generated: undefined },
		{ name: "secret", type: types.uuid, collation: undefined, generated: undefined }
	],
	primaryKey: {
		kind: "primaryKey",
		name: identifierOf(identity.sessionsKey()),
		columns: [{ column: "pid", withoutOverlaps: false }]
	},
	secondary: []
})

/** The session seal of `schema`, by its signature: no argument. */
export const sessionSealFunction = (schema: string): FunctionName => ({
	schema,
	name: sessionSealName,
	args: []
})

/** The claims entry of `schema`, by its signature: the session's secret and the claims document. */
export const claimsEntryFunction = (schema: string): FunctionName => ({
	schema,
	name: claimsEntryName,
	args: [types.uuid, types.text]
})

/** The claims reader of `schema`, by its signature: no argument. */
export const claimsReaderFunction = (schema: string): FunctionName => ({
	schema,
	name: claimsReaderName,
	args: []
})

/** The claims reader of `schema` as a statement calls it (sql/print.ts claimsDocument). */
export const claimsReaderRef = (schema: string): QualifiedFunctionRef => ({
	kind: "qualified",
	schema,
	name: claimsReaderName,
	volatility: "VOLATILE"
})

const raiseAs = (message: string, state: Sqlstate): PlStatement => ({
	kind: "raise",
	message,
	using: [{ option: "ERRCODE", value: lit.text(state, types.text) }]
})

/** IF <condition> THEN <raise> END IF. */
const refuseWhen = (condition: Expr, raise: PlStatement): PlStatement => ({
	kind: "if",
	branches: [{ condition, body: [raise] }],
	else: []
})

/**
 * The tag of `document` under `secret` in the current transaction (see the header): the hex of
 * sha256(uuid_send(secret) || sha256(convert_to(<transaction start, microseconds> || ':' || document, 'UTF8'))). The
 * secret's 16 bytes lead a fixed-length input, so no extension of a tag's input is a tag of another; the transaction's
 * start binds it to the transaction, read in microseconds, whatever the session's DateStyle or TimeZone.
 */
const tagOf = (secret: Expr, document: Expr): Expr =>
	call("encode", [
		call("sha256", [
			binary(
				"||",
				call("uuid_send", [secret]),
				call("sha256", [
					call("convert_to", [
						binary(
							"||",
							binary(
								"||",
								{
									kind: "cast",
									expr: microsOf(call("transaction_timestamp", [])),
									type: types.text
								},
								lit.text(":", types.text)
							),
							document
						),
						lit.text("UTF8", types.text)
					])
				])
			)
		]),
		lit.text("hex", types.text)
	])

/** The backend's row of the sealed sessions' table of `schema`, under `alias`, read by its key. */
const ownRow = (schema: string, alias: string) => ({
	from: table(schema, sessionsTableName, alias),
	at: eq(col(alias, "pid"), backendPid)
})

/** What every PL/pgSQL function of the session is (see the header): VOLATILE, a definer's, planned under no advice. */
const sessionFunction = {
	kind: "createFunction",
	advice: noAdvice,
	language: "plpgsql",
	volatility: "VOLATILE",
	security: "DEFINER"
} as const

const startedVariable = "begun"
const secretVariable = "sealed"

/**
 * pg_stat_get_activity's OUT columns up to the backend's start, as pg_proc names them, its eleventh: an alias list may
 * name a function's leading columns alone, each a generated `c<n>` as every function column grizzle reads is.
 *
 * @formatConstant pg_stat_get_activity's proargnames up to backend_start
 *   (https://github.com/postgres/postgres/blob/REL_19_0/src/include/catalog/pg_proc.dat#L5692)
 */
const activityColumns = [
	"datid",
	"pid",
	"usesysid",
	"application_name",
	"state",
	"query",
	"wait_event_type",
	"wait_event",
	"xact_start",
	"query_start",
	"backend_start"
] as const

/** The generated name of pg_stat_get_activity's backend_start under its alias (activityColumns). */
const backendStart = `c${activityColumns.length}`

/** The session seal's DDL (see the header), then the REVOKE EXECUTE ... FROM PUBLIC that follows it at once. */
export const sessionSealDdl = (schema: string): readonly [PlFunction, Revoke] => [
	{
		...sessionFunction,
		name: { schema, name: sessionSealName },
		params: [],
		returns: "uuid",
		parallel: "UNSAFE",
		body: {
			declare: [
				{ name: startedVariable, type: types.bigint },
				{ name: secretVariable, type: types.uuid }
			],
			body: [
				{
					kind: "assign",
					target: startedVariable,
					value: {
						kind: "subquery",
						query: simpleSelect(
							[target(microsOf(col("r1", backendStart)))],
							[
								{
									kind: "function",
									call: call("pg_stat_get_activity", [backendPid]),
									alias: "r1",
									columns: {
										kind: "named",
										names: activityColumns.map((_, at) => `c${at + 1}`),
										ordinality: false
									},
									lateral: false,
									rows: "operand"
								}
							],
							undefined
						)
					}
				},
				{
					kind: "into",
					statement: {
						kind: "insert",
						with: undefined,
						table: { schema, name: sessionsTableName },
						alias: "r2",
						onConflict: {
							kind: "columns",
							columns: ["pid"],
							action: {
								kind: "doUpdate",
								set: assignments(ungenerated, "r2", [
									{ column: "started", value: { kind: "excluded", column: "started" } },
									{ column: "secret", value: { kind: "excluded", column: "secret" } }
								]),
								where: ne(col("r2", "started"), { kind: "excluded", column: "started" }),
								region: { kind: "rows", of: "the backend's row of the sealed sessions" }
							}
						},
						returning: [target(col("r2", "secret"))],
						columns: [...sessionsColumns],
						source: {
							kind: "values",
							rows: [
								[backendPid, { kind: "plVar", name: startedVariable }, call("gen_random_uuid", [])]
							]
						}
					},
					into: [secretVariable]
				},
				refuseWhen(
					eq(
						call("num_nulls", [{ kind: "plVar", name: secretVariable }]),
						lit.int(1n, types.integer)
					),
					raiseAs(
						"a session is sealed once: this one is sealed already",
						sqlstates.grizzleSessionSealed
					)
				),
				{ kind: "return", value: { kind: "plVar", name: secretVariable } }
			]
		}
	},
	revokedFromPublic(["EXECUTE"], { kind: "FUNCTION", names: [sessionSealFunction(schema)] })
]

const keyParam = "key"
const documentParam = "document"

/** The claims entry's DDL (see the header), then the REVOKE EXECUTE ... FROM PUBLIC that follows it at once. */
export const claimsEntryDdl = (schema: string): readonly [PlFunction, Revoke] => {
	const row = ownRow(schema, "r1")
	const key: Expr = { kind: "plVar", name: keyParam }
	const document: Expr = { kind: "plVar", name: documentParam }
	return [
		{
			...sessionFunction,
			name: { schema, name: claimsEntryName },
			params: [
				{ name: keyParam, type: types.uuid },
				{ name: documentParam, type: types.text }
			],
			returns: "void",
			parallel: "UNSAFE",
			body: {
				declare: [],
				body: [
					refuseWhen(
						not(
							firstNonNull([
								{
									kind: "subquery",
									query: simpleSelect([target(eq(col("r1", "secret"), key))], [row.from], row.at)
								},
								lit.bool(false)
							])
						),
						raiseAs(
							"these claims are refused: the key is not this session's secret, or no seal sealed it",
							sqlstates.grizzleClaimsRefused
						)
					),
					{
						kind: "perform",
						query: {
							body: core(
								[
									target(
										call("set_config", [
											lit.text(claimsSettingName, types.text),
											binary("||", tagOf(key, document), document),
											lit.bool(true)
										])
									)
								],
								[],
								undefined
							),
							orderBy: [],
							limit: undefined,
							offset: undefined
						}
					}
				]
			}
		},
		revokedFromPublic(["EXECUTE"], { kind: "FUNCTION", names: [claimsEntryFunction(schema)] })
	]
}

/** The claims reader's DDL (see the header), then the REVOKE EXECUTE ... FROM PUBLIC that follows it at once. */
export const claimsReaderDdl = (schema: string): readonly [PlFunction, Revoke] => {
	const row = ownRow(schema, "r1")
	const setting: Expr = firstNonNull([
		call("current_setting", [lit.text(claimsSettingName, types.text), lit.bool(true)]),
		lit.text("", types.text)
	])
	const document: Expr = call("substring", [setting, lit.int(BigInt(tagDigits + 1), types.integer)])
	return [
		{
			...sessionFunction,
			name: { schema, name: claimsReaderName },
			params: [],
			returns: "text",
			parallel: "RESTRICTED",
			body: {
				declare: [],
				body: [
					{
						kind: "return",
						value: {
							kind: "subquery",
							query: simpleSelect(
								[
									target({
										kind: "case",
										operand: undefined,
										whens: [
											{
												when: eq(
													call("left", [setting, lit.int(BigInt(tagDigits), types.integer)]),
													tagOf(col("r1", "secret"), document)
												),
												result: document
											}
										],
										else: lit.text("", types.text)
									})
								],
								[row.from],
								row.at
							)
						}
					}
				]
			}
		},
		revokedFromPublic(["EXECUTE"], { kind: "FUNCTION", names: [claimsReaderFunction(schema)] })
	]
}
