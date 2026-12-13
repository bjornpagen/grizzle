/**
 * The session's claims, stated by its sealer alone: the seal a session is sealed by once, the entry a transaction's
 * claims are entered by under the session's secret, and the reader every statement reads them through, each a function
 * of the installation's schema that runs as its definer, over the sealed sessions' table (`sessionsDdl`).
 *
 * Why a setting alone holds nothing. Every custom setting is a placeholder PostgreSQL makes PGC_USERSET (REL_19_0
 * src/backend/utils/misc/guc.c add_placeholder_variable), which any SQL of the session sets, by SET, set_config, a DO
 * block's SET LOCAL or a statement's own CTE, and no REVOKE SET ON PARAMETER binds; and any SQL of a session holds every
 * power of its session user, since RESET ROLE and set_config('role', 'none', ...) return to it unchecked
 * (src/backend/commands/variable.c check_role, `none`). So a claim a session's setting held, any SQL the session ran
 * could restate. What no SQL of a session writes is a table its definer owns and grants nothing on: the session's secret
 * stands in one, and the setting holds the claims only beside a tag no one without the secret computes.
 *
 * The table. `<schema>.sessions` (pid integer, started bigint, secret uuid), keyed by pid, an object of the
 * installation's graph beside its heads (physical/ddl/context.ts KeyedTable), owned by the owner, every privilege of
 * PUBLIC's revoked: one row a
 * backend its seal sealed, its pid, its start in microseconds since the Unix epoch, its secret, a version 4 UUID drawn
 * from PostgreSQL's strong random source (122 random bits). A backend's pid and start name it among every backend the
 * server ever ran, and a backend at a pid another held replaces that one's row as it is sealed, so the table holds at
 * most one row a pid the host gives a backend. It is written once a session and read by key, so no session writes the
 * catalog, invalidates another's plans or holds a temporary object for it. Its reads are bound over the installation's
 * catalog and planned through its primary key as every routine's reads are planned through their indexes
 * (`sessionsKeyed`), so the entry's and the reader's advice names the key, and the plan laws hold them as any routine.
 *
 * The seal, `<schema>.seal_session() RETURNS uuid`, writes the backend's row with a fresh secret and returns it, once:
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
 * source refuses as absent (sql/print.ts claimsDocument). Every object of the installation that reads a context, a
 * query entry's view, a filter or a probe, reads it so (ir/physical.ts ClaimsReading `verified`), once per statement
 * as its InitPlan, one probe of the table by its key and two SHA-256s of the document. It is PARALLEL RESTRICTED, since
 * a parallel worker's pid is its own, so a statement that reads the claims still plans in parallel, its leader reading
 * them. A statement a Db sends calls no reader: it reads the claims the Db's prologue entered beside its entry
 * (ClaimsReading `entered`, deploy/ledger/ledger.ts enterQuery), since its sender is the session's sealer.
 *
 * Every login holds EXECUTE on all three and every role on the entry and the reader (physical/ddl/roles.ts), so a direct
 * writer enters and reads its claims after its SET ROLE as before it, and PUBLIC on none: the secret, never a grant, is
 * what states a session's claims.
 */
import {
	concatNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { PlanAdvice } from "#compiler/core/advice.ts"
import { orThrow } from "#compiler/core/canonical.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import type { Identifier } from "#compiler/core/ids.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { type Sqlstate, sqlstates } from "#compiler/core/sqlstate.ts"
import type { FieldDesc } from "#compiler/ir/desc.ts"
import type { KeyedTable } from "#compiler/physical/ddl/context.ts"
import { revokedFromPublic } from "#compiler/physical/ddl/definer.ts"
import { loadedModuleColumns, planAdviceModule } from "#compiler/physical/ddl/ledger.ts"
import { bareEnv, scalarTypeOf } from "#compiler/scalar/registry.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import type {
	CreateTable,
	Expr,
	FromItem,
	FunctionName,
	ObjectName,
	PlFunction,
	PlStatement,
	QualifiedFunctionRef,
	Revoke,
	Select
} from "#compiler/sql/ast.ts"
import {
	binary,
	builtinColumn,
	call,
	col,
	core,
	eq,
	exists,
	firstNonNull,
	lit,
	ne,
	not,
	provedSelect,
	qualifiedCall,
	simpleSelect,
	subquery,
	table,
	target,
	types
} from "#compiler/sql/build.ts"
import { assignments, ungenerated } from "#compiler/sql/generation.ts"
import { claimsSettingName } from "#compiler/sql/print.ts"
import { writtenSublink } from "#compiler/sql/written.ts"

/** The session seal's name (identity.sessionSeal). */
export const sessionSealName: string = identifierOf(identity.sessionSeal())

/** The claims entry's name (identity.claimsEntry). */
export const claimsEntryName: string = identifierOf(identity.claimsEntry())

/** The claims reader's name (identity.claimsReader). */
export const claimsReaderName: string = identifierOf(identity.claimsReader())

/** The sealed sessions' table's name (identity.sessions). */
export const sessionsTableName: string = identifierOf(identity.sessions())

/** The sealed sessions' table's primary key's name (identity.sessionsKey). */
export const sessionsKeyName: Identifier<"sessionsKey"> = identifierOf(identity.sessionsKey())

/** The identity of each column of the sealed sessions' table (identity.sessionsColumn), in its order: each backend's
 * pid, its start in microseconds, its secret. */
export const sessionsColumnIdentities = [
	identity.sessionsColumn("pid"),
	identity.sessionsColumn("started"),
	identity.sessionsColumn("secret")
] as const

/** Each column's installed name (identity.sessionsColumn): `__pid`, `__started`, `__secret`. */
const pidColumn: string = identifierOf(sessionsColumnIdentities[0])
const startedColumn: string = identifierOf(sessionsColumnIdentities[1])
const secretColumn: string = identifierOf(sessionsColumnIdentities[2])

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

/** The sealed sessions' table's columns' descriptors, in its column order (`sessionsColumnIdentities`). */
const sessionsDescs: NonEmptyReadonlyArray<readonly [string, FieldDesc]> = [
	[pidColumn, { kind: "pg", type: "int4" }],
	[startedColumn, { kind: "pg", type: "int8" }],
	[secretColumn, { kind: "uuid" }]
]

/**
 * The sealed sessions' table of `schema` as a read of it is bound and planned (physical/ddl/context.ts KeyedTable):
 * each column a field of its descriptor's type, by its own name, and its primary key, the pid. So the entry's and the
 * reader's probe of the backend's row binds the key, which index planning lands on the table's primary key, the
 * advice of both routines naming it, as every routine's names the index each of its reads is planned through.
 */
export const sessionsKeyed = (schema: string): KeyedTable => ({
	relation: sessionsTableName,
	table: { schema, name: sessionsTableName },
	fields: mapNonEmpty(
		sessionsDescs,
		([c, desc]) =>
			[
				c,
				{ desc, type: orThrow(scalarTypeOf(desc, bareEnv, SourceLoc("the sealed sessions", [c]))) }
			] as const
	),
	key: [pidColumn]
})

/** The sealed sessions' table of `schema` (see the header), its CREATE TABLE and PUBLIC's privileges on it revoked. */
export const sessionsDdl = (schema: string): readonly [CreateTable, Revoke] => {
	const name = { schema, name: sessionsTableName }
	return [
		{
			kind: "createTable",
			persistence: "logged",
			table: name,
			columns: [
				builtinColumn(pidColumn, types.integer),
				builtinColumn(startedColumn, types.bigint),
				builtinColumn(secretColumn, types.uuid)
			],
			primaryKey: {
				kind: "primaryKey",
				name: sessionsKeyName,
				columns: [{ column: pidColumn, withoutOverlaps: false }]
			},
			secondary: []
		},
		revokedFromPublic(["ALL"], { kind: "TABLE", names: [name] })
	]
}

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
 * Whether the session's backend loaded pg_plan_advice, by the modules it loaded, under `alias`, its columns the
 * generated names of loadedModuleColumns', c1 the module's name:
 *
 *   EXISTS (SELECT 1 FROM pg_catalog.pg_get_loaded_modules() AS <alias>(c1, c2, c3) WHERE <alias>.c1 = 'pg_plan_advice')
 *
 * pg_get_loaded_modules reads the backend's own list of the files it loaded, those shared_preload_libraries and
 * session_preload_libraries name among them, and every role may call it. No setting proves the library loaded: without
 * it PostgreSQL keeps a pg_plan_advice setting as a placeholder, so a database or role that sets one reads it back
 * whatever its sessions loaded and plans by none of it.
 */
const adviceLoaded = (alias: string): Expr =>
	exists(writtenSublink, () =>
		simpleSelect(
			[target(lit.int(1n, types.integer))],
			[
				{
					kind: "function",
					call: call("pg_get_loaded_modules", []),
					alias,
					columns: {
						kind: "named",
						names: loadedModuleColumns.map((_, at) => `c${at + 1}`),
						ordinality: false
					},
					lateral: false,
					rows: "operand"
				}
			],
			[eq(col(alias, "c1"), lit.text(planAdviceModule, types.text))]
		)
	)

/** What the seal's refusal of a session without the library says (adviceLoaded): the library and the two ways a database loads it. */
const adviceUnloadedMessage =
	"pg_plan_advice is not loaded in this session: a superuser loads it for the database (ALTER DATABASE ... SET session_preload_libraries = 'pg_plan_advice') or for the server (shared_preload_libraries = 'pg_plan_advice')"

/**
 * The seal's refusals of a session by the library it loaded, first in its body, before it writes the session's row,
 * under each PlanAdvice: under `pinned`, a session that did not load pg_plan_advice (adviceLoaded), whose every
 * statement PostgreSQL would plan by its own costs; under `absent`, none, the database having no such library to load.
 * A backend's loaded libraries are fixed for its life (PostgreSQL unloads none), so a session the seal sealed holds the
 * library for every transaction it runs: no Db transaction reads its modules again, and a session refused here is
 * never sealed, so no Db transaction runs on it at all (its claims' entry refuses a session no seal sealed).
 */
const libraryRefusals: { readonly [M in PlanAdvice]: ReadonlyArray<PlStatement> } = {
	pinned: [
		refuseWhen(
			not(adviceLoaded("r1")),
			raiseAs(adviceUnloadedMessage, sqlstates.grizzleAdviceUnloaded)
		)
	],
	absent: []
}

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
	at: eq(col(alias, pidColumn), backendPid)
})

/** What every PL/pgSQL function of the session is (see the header): VOLATILE, a definer's, planned under no advice. */
const sessionFunction = {
	kind: "createFunction",
	advice: noAdvice,
	language: "plpgsql",
	runsUnder: "closedPath",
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

/** The session seal's DDL (see the header) under an installation whose advice is `planAdvice`, its library's refusal
 * first (libraryRefusals), then the REVOKE EXECUTE ... FROM PUBLIC that follows it at once. */
export const sessionSealDdl = (
	schema: string,
	planAdvice: PlanAdvice
): readonly [PlFunction, Revoke] => [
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
			body: concatNonEmpty(libraryRefusals[planAdvice], [
				{
					kind: "assign",
					target: startedVariable,
					value: subquery(writtenSublink, () =>
						simpleSelect(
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
							[]
						)
					)
				},
				{
					kind: "into",
					statement: {
						kind: "insert",
						with: { kind: "none" },
						table: { schema, name: sessionsTableName },
						alias: { kind: "as", name: "r2" },
						onConflict: {
							kind: "columns",
							columns: [pidColumn],
							action: {
								kind: "doUpdate",
								set: assignments(ungenerated, "r2", [
									{ column: startedColumn, value: { kind: "excluded", column: startedColumn } },
									{ column: secretColumn, value: { kind: "excluded", column: secretColumn } }
								]),
								where: [ne(col("r2", startedColumn), { kind: "excluded", column: startedColumn })],
								region: { kind: "rows", of: "the backend's row of the sealed sessions" }
							}
						},
						returning: [target(col("r2", secretColumn))],
						columns: [pidColumn, startedColumn, secretColumn],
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
			])
		}
	},
	revokedFromPublic(["EXECUTE"], { kind: "FUNCTION", names: [sessionSealFunction(schema)] })
]

/**
 * The crossing's guard against an old colour (deploy/diff/relocate.ts): a statement that refuses, through the
 * installation's refusal function `refuse` as its former layout names it, with SQLSTATE 55Z06
 * (sqlstates.grizzleOldColourSessions), the constraint name the sealed sessions' table's and the DETAIL the pids it
 * found, comma-separated, while any backend of this database but the crossing's own runs at a pid a row of the former
 * layout's sealed sessions' table `sessions` holds; and returns no row otherwise. The crossing runs it after its
 * up-front lock holds `sessions` ACCESS EXCLUSIVE, so no session is sealed between the guard and the commit.
 *
 * Why every such backend is old-coloured. Before the crossing only an image of a former layout seals a session: an
 * image of the crossing's target calls the seal in the internals schema, which the crossing creates, so its seal is
 * refused 42883 and it reads Behind (wire/pool.ts sealPlacement), sealing nothing. So a live backend whose pid a sealed
 * row holds is a session an old-coloured image sealed, alive into the crossing, which the guard never admits.
 *
 * Why by pid alone. PostgreSQL shows another role's backend's start only to a reader holding pg_read_all_stats or the
 * privileges of that role (REL_19_0 src/backend/utils/adt/pgstatfuncs.c pg_stat_get_activity, its insufficient-privilege
 * arm nulls backend_start), which the migrator holds neither of for the installation's logins; its pid and database
 * (pg_stat_activity's pid and datid) it shows to every reader. The guard's one error is a refusal where a backend of this database took the pid of an
 * old-coloured session that ended: the refusal names the pid, and the crossing run again once that backend is gone
 * passes.
 */
export const oldColourGuard = (sessions: ObjectName, refuse: QualifiedFunctionRef): Select => {
	const activity = (alias: string): FromItem => table("pg_catalog", "pg_stat_activity", alias)
	/** Whether the backend `alias` reads is one the guard refuses (see above). */
	const oldColoured = (alias: string): ReadonlyArray<Expr> => [
		eq(
			col(alias, "datid"),
			subquery(writtenSublink, () =>
				simpleSelect(
					[target(col("r3", "oid"))],
					[table("pg_catalog", "pg_database", "r3")],
					[eq(col("r3", "datname"), call("current_database", []))]
				)
			)
		),
		ne(col(alias, "pid"), backendPid),
		exists(writtenSublink, () =>
			simpleSelect(
				[],
				[table(sessions.schema, sessions.name, "r2")],
				[eq(col("r2", pidColumn), col(alias, "pid"))]
			)
		)
	]
	return provedSelect(
		"oneRow",
		[
			target(
				qualifiedCall(refuse, [
					lit.text(sqlstates.grizzleOldColourSessions, types.text),
					lit.text(sessions.name, types.text),
					subquery(writtenSublink, () =>
						simpleSelect(
							[
								target(
									call("string_agg", [
										{ kind: "cast", expr: col("r4", "pid"), type: types.text },
										lit.text(",", types.text)
									])
								)
							],
							[activity("r4")],
							oldColoured("r4")
						)
					)
				])
			)
		],
		[],
		[exists(writtenSublink, () => simpleSelect([], [activity("r1")], oldColoured("r1")))]
	)
}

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
								subquery(writtenSublink, () =>
									simpleSelect([target(eq(col("r1", secretColumn), key))], [row.from], [row.at])
								),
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
						query: core(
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
							[]
						)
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
						value: subquery(writtenSublink, () =>
							simpleSelect(
								[
									target({
										kind: "case",
										whens: [
											{
												when: eq(
													call("left", [setting, lit.int(BigInt(tagDigits), types.integer)]),
													tagOf(col("r1", secretColumn), document)
												),
												result: document
											}
										],
										else: lit.text("", types.text)
									})
								],
								[row.from],
								[row.at]
							)
						)
					}
				]
			}
		},
		revokedFromPublic(["EXECUTE"], { kind: "FUNCTION", names: [claimsReaderFunction(schema)] })
	]
}
