import { Buffer } from "node:buffer"
import net, { connect as netConnect } from "node:net"
import { checkServerIdentity, type PeerCertificate, connect as tlsConnect } from "node:tls"
import type { PgMember } from "@bjornpagen/testing/pg"
import {
	Array as Arr,
	Data,
	DateTime,
	Effect,
	Function,
	Number as Num,
	Option,
	pipe,
	Predicate,
	Record as Rec,
	Redacted,
	Result,
	type Scope,
	Semaphore,
	String as Str
} from "effect"
import pgDriver, { Client, DatabaseError } from "pg"
import { parseMigrationConnection } from "#adapter/connection/config.ts"
import { BatchRefused } from "#adapter/errors/failures.ts"
import {
	connectionSignIns,
	type InstallationSignIns,
	type MigrationConnection
} from "#adapter/migrate/session.ts"
import type { LoginSignIn, MigrationConnectionConfig } from "#adapter/types/config.ts"
import type {
	ConnectionCredential,
	DbConnection,
	DirectTlsTransport,
	KeptPool,
	RoleSecret,
	UnixSocketTransport
} from "#adapter/types/layer.ts"
import {
	type ApartFailure,
	type BatchOutcome,
	type BatchStatement,
	runApart,
	sentAnswer
} from "#adapter/wire/batch.ts"
import { connectSession, type Session } from "#adapter/wire/session.ts"
import { admittedIdentifier } from "#compiler/core/identity.ts"
import type { ConstraintName } from "#compiler/core/ids.ts"
import { sha256Hex } from "#compiler/core/sha256.ts"
import { wellFormed } from "#compiler/core/text.ts"
import { trustedJson } from "#compiler/core/trusted.ts"
import { defect } from "#compiler/plan/runtime.ts"
import { succeeded } from "#test/support/assert.ts"
import type { TlsMember } from "#test/support/cluster.ts"
import { pgCluster, pgPin } from "#test/support/env.ts"
import type { BudgetedCluster } from "#test/support/substrate/budget.ts"
import { testPoolMax } from "#test/support/substrate/connections.ts"
import { randomHex } from "#test/support/substrate/names.ts"

import { regex } from "arkregex"
import { servedSession } from "#compiler/program/session.ts"

/**
 * No password, for a role the server authenticates without one (trust, peer, a client certificate): the empty text,
 * which pg's password function yields (adapter/wire/session.ts passwordOf), so pg reads neither PGPASSWORD nor
 * ~/.pgpass for it, as it would for an empty text given as the password itself. A server that asks for a password
 * refuses it.
 */
export const noPassword: RoleSecret = () => Effect.succeed(Redacted.make(""))

/**
 * The fields of a PostgreSQL ErrorResponse that tests assert on: `code` is the SQLSTATE; the fields PostgreSQL may omit
 * are decoded once, none where it sent none; `where` is the CONTEXT lines, where in a function or trigger the error was
 * raised; `dataType` is the data type it reported, a domain constraint's domain; and `constraint` is the one PostgreSQL
 * reported, admitted at this decode boundary (reportedConstraintOf), or none.
 */
export interface PgErrorFields {
	readonly code: string
	readonly message: string
	readonly detail: Option.Option<string>
	readonly hint: Option.Option<string>
	readonly where: Option.Option<string>
	readonly schema: Option.Option<string>
	readonly table: Option.Option<string>
	readonly column: Option.Option<string>
	readonly dataType: Option.Option<string>
	readonly constraint: ConstraintName | undefined
}

/**
 * Sessions and test databases on the local cluster, over verify-full TLS as the adapter connects.
 *
 * A test connection is a direct SQL client, not grizzle: a pg Client of its own in pg's pipeline mode, every statement
 * on the extended protocol and unnamed, one at a time, or a pipeline of them sent in one flush (PgConnection
 * `pipeline`). Its values are parsed for a test to read: booleans,
 * integers (int8 as bigint), floats, JSON, timestamps (as Date), intervals (months, days and microseconds), byte
 * strings and arrays of them; every other type, numeric, uuid, date, time and every user type among them, as its text.
 *
 * Concurrent statements on one connection take turns, one statement or one pipeline at a time; `pin` holds the
 * connection for a scope, so a transaction's statements are not interleaved with another fiber's. An interrupted
 * statement is cancelled with CancelRequests over a TLS connection of their own until it ends, and an interrupted
 * pipeline until its last statement ends, so the connection is usable again.
 *
 * Test databases are created here and never dropped here. Nothing in test/ issues DROP DATABASE but the sweep
 * (test/support/substrate/shared.ts), which runs only when no test file of its caller runs: DROP DATABASE waits for
 * the checkpoint it forces, seconds under a run's load (freshDatabase below).
 *
 * A test connection's statement failed: PostgreSQL refused it (its ErrorResponse fields), or the connection failed.
 */
export class SqlError extends Data.TaggedError("SqlError")<{
	readonly reason:
		| { readonly _tag: "ServerError"; readonly fields: PgErrorFields }
		| { readonly _tag: "ConnectionError"; readonly message: string }
	/** What the driver raised. */
	readonly cause: unknown
}> {}

export interface RawQueryResult {
	readonly command: string
	readonly rowCount: number
	readonly rows: ReadonlyArray<Readonly<Record<string, unknown>>>
	/** The result's columns, in order: each one's name and type OID. */
	readonly fields: ReadonlyArray<{ readonly name: string; readonly dataTypeId: number }>
}

/**
 * The statement of a pipeline PostgreSQL refused first: its position among the statements sent, and the refusal. The
 * statements after it were sent with it and answered too; their answers are discarded. Inside a transaction block each
 * of them is refused as the aborted transaction's (25P02), and outside one each ran as its own implicit transaction.
 */
export class PipelineRefused extends Data.TaggedError("PipelineRefused")<{
	readonly index: number
	readonly error: SqlError
}> {}

/** A statement and its parameters, as an exchange sends it (PgConnection `exchange`). */
export interface PgStatement {
	readonly sql: string
	readonly params: ReadonlyArray<unknown>
}

/**
 * A NoticeResponse's fields as PostgreSQL sent them, by the protocol's field code (`M` its message, `D` its detail, `S`
 * its severity, `C` its SQLSTATE): a field it did not send has no entry.
 */
export type NoticeFields = ReadonlyMap<string, string>

/**
 * What PostgreSQL answered one statement of an exchange: its command tag, row count, columns, rows positional, and each
 * NoticeResponse it sent while it ran the statement, in order (a plan law's planner reads its plans from them,
 * test/support/plan-tree.ts).
 */
export interface RawAnswer {
	readonly command: string
	readonly rowCount: number
	readonly rows: ReadonlyArray<ReadonlyArray<unknown>>
	readonly fields: ReadonlyArray<{ readonly name: string; readonly dataTypeId: number }>
	readonly notices: ReadonlyArray<NoticeFields>
}

/**
 * Unnamed statements, each its own extended-protocol exchange ending in a Sync, written in one flush before any answer
 * is read, so they cost one round trip together: every statement answered in order, its rows positional, or its
 * refusal. Outside a transaction block each runs as its own implicit transaction; inside one, the statements after a
 * refusal are refused as the aborted transaction's (25P02).
 */
export type Exchange = (
	statements: Arr.NonEmptyReadonlyArray<PgStatement>
) => Effect.Effect<Arr.NonEmptyReadonlyArray<Result.Result<RawAnswer, SqlError>>>

export interface PgConnection {
	/** The backend's process id, from the connection's BackendKeyData. */
	readonly processId: number
	/** Statements in one flush, every one answered (Exchange): what the connection's other statements are made of. */
	readonly exchange: Exchange
	/** One unnamed statement: its command tag, row count, columns and rows, each positional (RawAnswer). */
	readonly answer: (
		sql: string,
		params: ReadonlyArray<unknown>
	) => Effect.Effect<RawAnswer, SqlError>
	/** One unnamed statement; its rows as records by column name. */
	readonly query: (
		sql: string,
		params: ReadonlyArray<unknown>
	) => Effect.Effect<RawQueryResult, SqlError>
	/**
	 * Unnamed statements of no parameters, each its own extended-protocol exchange ending in a Sync, written in one
	 * flush before any answer is read: every answer in order, its rows as records by column name, or the first statement
	 * PostgreSQL refused (PipelineRefused).
	 */
	readonly pipeline: (
		statements: ReadonlyArray<string>
	) => Effect.Effect<ReadonlyArray<RawQueryResult>, PipelineRefused>
	/** One unnamed statement; its rows positional. */
	readonly queryValues: (
		sql: string,
		params: ReadonlyArray<unknown>
	) => Effect.Effect<ReadonlyArray<ReadonlyArray<unknown>>, SqlError>
	/** The connection for the scope alone. */
	readonly pin: Effect.Effect<PgConnection, never, Scope.Scope>
}

/**
 * A test-support connection's login: the database, the login role and its password, and the application name the
 * server records, which the budget it draws from names it by (substrate/budget.ts ConnectionBudget opened). Every one
 * reaches the cluster at the pin's host and port over verify-full TLS, the server's certificate chained to the
 * initialised cluster's CA and naming the host.
 */
interface SessionOptions {
	readonly database: string
	readonly username: string
	readonly password: Redacted.Redacted
	readonly applicationName: string
}

/**
 * A session as the migration identity grizzle_dev in its own database, with the application name the server records,
 * drawing one of the cluster's budget's permits for its life (session).
 */
export const devSession = (
	cluster: BudgetedCluster,
	applicationName: string
): Effect.Effect<PgConnection, SqlError, Scope.Scope> =>
	session(cluster, {
		database: pgCluster.owner,
		username: pgCluster.owner,
		password: cluster.password,
		applicationName
	})

/** The text of each type a test reads as a value, by type OID. */
const hexBytes = (text: string): Uint8Array =>
	new Uint8Array(Buffer.from(Str.slice(2)(text), "hex"))

/** An interval's text in the postgres IntervalStyle: years, mons, days, and a time of day, each optional and signed. */
const intervalOf = (text: string) => {
	let months = 0
	let days = 0
	let microseconds = 0n
	const parts = Str.split(text, " ")
	for (let i = 0; i < parts.length; i++) {
		const part = parts[i] ?? ""
		if (Str.includes(":")(part)) {
			const negative = Str.startsWith("-")(part)
			const [h, m = "0", s = "0"] = Str.split(
				negative || Str.startsWith("+")(part) ? Str.slice(1)(part) : part,
				":"
			)
			const [whole, fraction = ""] = Str.split(s, ".")
			const micros =
				(BigInt(h) * 3600n + BigInt(m) * 60n + BigInt(whole)) * 1_000_000n +
				BigInt(pipe(Str.padEnd(6, "0")(fraction), Str.slice(0, 6)))
			microseconds += negative ? -micros : micros
			continue
		}
		const amount = Number(part)
		const unit = parts[++i] ?? ""
		if (Str.startsWith("year")(unit)) {
			months += amount * 12
		} else if (Str.startsWith("mon")(unit)) {
			months += amount
		} else if (Str.startsWith("day")(unit)) {
			days += amount
		}
	}
	return { months, days, microseconds }
}

/** A json or jsonb column's text as the JSON value it holds, for a test to read as the type it names. */
const jsonValue = (text: string): unknown => trustedJson<unknown>(text)

const scalarParsers: ReadonlyMap<number, (text: string) => unknown> = new Map<
	number,
	(text: string) => unknown
>([
	[16, (t) => t === "t"],
	[17, hexBytes],
	[20, (t) => BigInt(t)],
	[21, Number],
	[23, Number],
	[26, Number],
	[700, Number],
	[701, Number],
	[114, jsonValue],
	[3802, jsonValue],
	[1114, (t) => DateTime.toDateUtc(DateTime.makeUnsafe(`${Str.replace(" ", "T")(t)}Z`))],
	[
		1184,
		(t) =>
			DateTime.toDateUtc(
				DateTime.makeUnsafe(
					pipe(Str.replace(" ", "T")(t), Str.replace(regex("([+-]\\d\\d)$"), "$1:00"))
				)
			)
	],
	[1186, intervalOf]
])

/** An array literal's elements, NULL as null, nested arrays as arrays. */
const parseArray = (text: string, element: (text: string) => unknown): unknown => {
	let at = Str.startsWith("[")(text)
		? Str.indexOf("=")(text).pipe(
				Option.map(Num.increment),
				Option.getOrElse(() => 0)
			)
		: 0
	const parse = (): Array<unknown> => {
		const out: Array<unknown> = []
		at++
		while (at < text.length && text[at] !== "}") {
			if (text[at] === ",") {
				at++
				continue
			}
			if (text[at] === "{") {
				out.push(parse())
				continue
			}
			if (text[at] === '"') {
				let value = ""
				at++
				while (text[at] !== '"') {
					if (text[at] === "\\") {
						at++
					}
					value += text[at]
					at++
				}
				at++
				out.push(element(value))
				continue
			}
			const end = Arr.flatMap([",", "}"], (c) =>
				Str.indexOf(c)(Str.slice(at)(text)).pipe(
					Option.map((i) => i + at),
					Option.toArray
				)
			)
			const stop = Arr.reduce(end, Number.POSITIVE_INFINITY, (least, x) => Math.min(least, x))
			const raw = Str.slice(at, stop)(text)
			out.push(raw === "NULL" ? null : element(raw))
			at = stop
		}
		at++
		return out
	}
	return parse()
}

const arrayElements: ReadonlyMap<number, number> = new Map([
	[1000, 16],
	[1001, 17],
	[1005, 21],
	[1007, 23],
	[1016, 20],
	[1028, 26],
	[1021, 700],
	[1022, 701],
	[199, 114],
	[3807, 3802],
	[1115, 1114],
	[1185, 1184],
	[1187, 1186],
	[1009, 25],
	[1015, 25],
	[1014, 25],
	[1003, 25],
	[1231, 25],
	[2951, 25],
	[1182, 25],
	[1183, 25],
	[1270, 25],
	[1041, 25],
	[651, 25]
])

const identity = (text: string): string => text

const parserOf = (oid: number): ((text: string) => unknown) => {
	const scalar = scalarParsers.get(oid)
	if (scalar !== undefined) {
		return scalar
	}
	const element = arrayElements.get(oid)
	if (element === undefined) {
		return identity
	}
	const parseElement = scalarParsers.get(element) ?? identity
	return (text) => parseArray(text, parseElement)
}

const types = { getTypeParser: parserOf } as const

/** Every column as the server's text, its type read by nothing: what a text session (textSession) answers. */
const serverText = { getTypeParser: () => identity } as const

/** How a session reads its rows' values: parsed for a test to read (types), or each the server's text (serverText). */
type ValueReading = typeof types | typeof serverText

/** A value bound as a parameter's text. */
const textOf = (value: unknown): unknown => {
	if (typeof value === "bigint") {
		return value.toString()
	}
	if (Arr.isArray(value)) {
		return Arr.map(value, textOf)
	}
	return value
}

/**
 * The constraint an ErrorResponse reported: a non-empty name, admitted at this boundary as the adapter admits one
 * (core/identity.ts admittedIdentifier), or none. The test connection's errors, a psql child's verbose report and a
 * recorded error all read it here.
 */
export const reportedConstraintOf = (value: unknown): ConstraintName | undefined =>
	Predicate.isString(value) && value.length > 0 ? admittedIdentifier(value) : undefined

/** The SqlError of a failed statement. */
export const sqlErrorOf = (error: unknown): SqlError => {
	if (error instanceof DatabaseError && error.code !== undefined) {
		return new SqlError({
			reason: {
				_tag: "ServerError",
				fields: {
					code: error.code,
					message: error.message,
					detail: Option.fromUndefinedOr(error.detail),
					hint: Option.fromUndefinedOr(error.hint),
					where: Option.fromUndefinedOr(error.where),
					schema: Option.fromUndefinedOr(error.schema),
					table: Option.fromUndefinedOr(error.table),
					column: Option.fromUndefinedOr(error.column),
					dataType: Option.fromUndefinedOr(error.dataType),
					constraint: reportedConstraintOf(error.constraint)
				}
			},
			cause: error
		})
	}
	return new SqlError({
		reason: {
			_tag: "ConnectionError",
			message: Error.isError(error) ? error.message : String(error)
		},
		cause: error
	})
}

interface Target {
	readonly host: string
	readonly port: number
	readonly ca: string
	readonly servername: string
}

/**
 * One CancelRequest for the backend's running statement, over a TLS connection of its own. It ends when the server
 * closes that connection, which it does once it has signalled the backend, or when the connection fails: a cancel is
 * never left in flight to reach a later statement. A server that never closes it is its case's hang guard's to report.
 */
const cancelRequest = (target: Target, processId: number, secretKey: number): Effect.Effect<void> =>
	Effect.callback<void>((resume) => {
		const frame = Buffer.alloc(16)
		frame.writeInt32BE(16, 0)
		frame.writeInt32BE(80877102, 4)
		frame.writeInt32BE(processId, 8)
		frame.writeInt32BE(secretKey, 12)
		const raw = netConnect({ host: target.host, port: target.port })
		let finished = false
		const finish = (): void => {
			if (finished) {
				return
			}
			finished = true
			raw.destroy()
			resume(Effect.void)
		}
		raw.once("error", finish)
		raw.once("close", finish)
		raw.once("connect", () => raw.write(Buffer.from([0, 0, 0, 8, 0x04, 0xd2, 0x16, 0x2f])))
		raw.once("data", () => {
			const secure = tlsConnect({ socket: raw, ca: target.ca, servername: target.servername })
			secure.once("error", finish)
			secure.once("close", finish)
			secure.once("secureConnect", () => secure.write(frame))
		})
		return Effect.sync(finish)
	})

/** What pg answers a statement: its command tag, row count and rows. */
interface Answered {
	readonly command: string
	readonly rowCount: number | null
	readonly rows: Array<unknown>
	readonly fields: ReadonlyArray<{ readonly name: string; readonly dataTypeID: number }>
}

/**
 * An unnamed statement on the extended protocol, its rows positional. pg sends a statement without parameters as a
 * simple Query message, which accepts several statements in one text, unless its `queryMode` is "extended", which pg's
 * types leave out.
 */
const queryOf = (statement: PgStatement) => ({
	text: statement.sql,
	values: Arr.map(statement.params, textOf),
	queryMode: "extended" as const,
	rowMode: "array" as const
})

/** pg's answer to a statement sent positional: its rows, each an array, and the notices it was sent while it ran. */
const answerOf = (result: Answered, notices: ReadonlyArray<NoticeFields>): RawAnswer => ({
	command: result.command,
	rowCount: result.rowCount ?? 0,
	rows: Arr.filter(result.rows, (row): row is Array<unknown> => Arr.isArray(row)),
	fields: Arr.map(result.fields, (f) => ({ name: f.name, dataTypeId: f.dataTypeID })),
	notices
})

/** The fields of a notice as pg parsed it (pg-protocol NoticeMessage), by their protocol codes: each it was sent. */
const noticeFieldsOf = (notice: unknown): NoticeFields =>
	new Map(
		Arr.flatMap(
			[
				["S", "severity"],
				["C", "code"],
				["M", "message"],
				["D", "detail"]
			] as const,
			([code, key]) => {
				const value: unknown = Reflect.get(Object(notice), key)
				return typeof value === "string" ? [[code, value] as const] : []
			}
		)
	)

/** An answer's rows as records by column name, a later column of a name taking the place of an earlier one. */
const recordsOf = (answer: RawAnswer): RawQueryResult => ({
	command: answer.command,
	rowCount: answer.rowCount,
	rows: Arr.map(answer.rows, (row) =>
		Rec.fromEntries(
			Arr.map(answer.fields, (field, index): readonly [string, unknown] => [field.name, row[index]])
		)
	),
	fields: answer.fields
})

/**
 * The connection `exchange` makes: one statement is an exchange of one, a pipeline an exchange of its statements, which
 * fails at its first refusal (PipelineRefused); pinning it is itself.
 */
export const exchanging = (processId: number, exchange: Exchange): PgConnection => {
	const one = (sql: string, params: ReadonlyArray<unknown>) =>
		Effect.flatMap(exchange([{ sql, params }]), (answers) =>
			Effect.fromResult(Arr.headNonEmpty(answers))
		)
	const connection: PgConnection = {
		processId,
		exchange,
		answer: one,
		query: (sql, params) => Effect.map(one(sql, params), recordsOf),
		queryValues: (sql, params) => Effect.map(one(sql, params), (answer) => answer.rows),
		pipeline: (statements) =>
			Arr.isReadonlyArrayNonEmpty(statements)
				? Effect.flatMap(exchange(Arr.map(statements, (sql) => ({ sql, params: [] }))), (answers) =>
						Effect.forEach(answers, (answer, index) =>
							Result.match(answer, {
								onSuccess: (answered) => Effect.succeed(recordsOf(answered)),
								onFailure: (error) => Effect.fail(new PipelineRefused({ index, error }))
							})
						)
					)
				: Effect.succeed([]),
		pin: Effect.sync(() => connection)
	}
	return connection
}

const numberOf = (client: Client, field: string): number => {
	const value: unknown = Reflect.get(client, field)
	return Predicate.isNumber(value) ? value : 0
}

/** The backend of a connected pg client, as the server's BackendKeyData named it (pg's `processID`). */
const backendOf = (client: Client): number => numberOf(client, "processID")

/**
 * The startup options of every harness session: the closed search path and fixed values of every setting an ambient
 * session draws (test/support/ambient.ts), so an oracle's, a fixture's or a direct writer's SQL never runs, parses or
 * prints under the defaults a suite draws for the subject, whatever the database's or a role's defaults say; and READ
 * COMMITTED as each of its transactions' default, the level every grizzle transaction runs at, whatever a database's or
 * a role's default says.
 */
const harnessSessionOptions = Arr.join(
	Arr.map(
		[
			"default_transaction_isolation=read\\ committed",
			"search_path=pg_catalog,pg_temp",
			"extra_float_digits=1",
			"lc_monetary=C.UTF-8",
			"TimeZone=UTC",
			"DateStyle=ISO,MDY",
			"IntervalStyle=postgres",
			"bytea_output=hex"
		],
		(setting) => `-c ${setting}`
	),
	" "
)

/** Runs of whitespace in a statement's text, which a traced region's name collapses to one space. */
const whitespaceRun = regex("\\s+", "g")

/**
 * The name of the traced region a harness wait on a backend stands in (connectOnce here; substrate/psql.ts sent): what it awaits,
 * the backend that owes it, and the statements, each with its whitespace collapsed, whole. A case the runner judges hung
 * is reported with the innermost traced region open then, the newest one any of its fibers opened (runner/case.ts guarded,
 * @bjornpagen/testing/live spansOpenOver): standing at one of these, it names the backend and the statements awaited.
 */
export const awaitedName = (
	awaits: "the answer of" | "the turn for",
	backend: string,
	statements: Arr.NonEmptyReadonlyArray<string>
): string =>
	`${awaits} ${backend}: ${Arr.join(
		Arr.map(statements, (sql) => Str.trim(Str.replace(whitespaceRun, " ")(sql))),
		"; "
	)}`

const connectOnce = (
	cluster: TlsMember,
	options: SessionOptions,
	reading: ValueReading
): Effect.Effect<PgConnection, SqlError, Scope.Scope> =>
	Effect.gen(function* () {
		const target: Target = {
			host: pgPin.host,
			port: cluster.port,
			ca: cluster.tls.ca,
			servername: pgPin.host
		}
		const client = new Client({
			host: target.host,
			port: target.port,
			database: options.database,
			user: options.username,
			password: Redacted.value(options.password),
			options: harnessSessionOptions,
			application_name: options.applicationName,
			/** pg sets the SNI to the host whenever the host is a name, so the name verified is checked explicitly. */
			ssl: {
				ca: target.ca,
				servername: target.servername,
				rejectUnauthorized: true,
				checkServerIdentity: (...[, certificate]: readonly [string, PeerCertificate]) =>
					checkServerIdentity(target.servername, certificate)
			},
			types: reading,
			pipeline: true
		})
		/** The FATAL report a server sends before it ends the session, which the next statement fails with. */
		let ended = Option.none<DatabaseError>()
		client.on("error", (error: unknown) => {
			if (error instanceof DatabaseError) {
				ended = Option.some(error)
			}
		})
		/**
		 * The notices sent since the last statement's answer: pg reads the server's messages in order and hands each on
		 * as it reads it, a statement's NoticeResponses before the ReadyForQuery that answers it, so the notices an answer
		 * takes are exactly those its statement was sent.
		 */
		const noticed: Array<NoticeFields> = []
		client.on("notice", (notice: unknown) => {
			noticed.push(noticeFieldsOf(notice))
		})
		yield* Effect.acquireRelease(
			Effect.callback<void, SqlError>((resume) => {
				client.connect((error: unknown) => {
					resume(
						error === null || error === undefined ? Effect.void : Effect.fail(sqlErrorOf(error))
					)
				})
				return Effect.sync(() => client.connection.stream.destroy())
			}),
			() => Effect.ignore(Effect.tryPromise({ try: () => client.end(), catch: sqlErrorOf }))
		)
		const processId = backendOf(client)
		const secretKey = numberOf(client, "secretKey")
		const turn = yield* Semaphore.make(1)
		/** A statement's failure: PostgreSQL's refusal, or the FATAL report of a server that ended the session. */
		const failureOf = (error: unknown): SqlError =>
			sqlErrorOf(error instanceof DatabaseError || Option.isNone(ended) ? error : ended.value)
		/**
		 * Cancels the backend's running statement until `finished` says the statements sent have all ended. A cancel
		 * that reaches the backend while it is still reading a statement is ignored, so after each cancel the server has
		 * answered, by closing its connection, another is sent while one runs: one cancel is in flight at a time, each
		 * paced by the server's own answer to the one before, and none by a clock.
		 */
		const cancelUntil = (finished: () => boolean): Effect.Effect<void> =>
			Effect.whileLoop({
				while: () => !finished(),
				body: () => cancelRequest(target, processId, secretKey),
				step: Function.constVoid
			})
		/**
		 * Statements in one flush: pg's pipeline mode writes each one as it is submitted, and the stream is corked across
		 * the submissions, so they leave together. pg answers them in the order they were sent, so the exchange ends at
		 * the last one's answer, and when interrupted it is cancelled until then.
		 */
		const flight: Exchange = (statements) =>
			Effect.callback((resume) => {
				const earlier: Array<Result.Result<RawAnswer, SqlError>> = []
				let finished = false
				const last = statements.length - 1
				const stream = client.connection.stream
				stream.cork()
				for (const [index, statement] of statements.entries()) {
					client.query(queryOf(statement), (error: unknown, result: Answered) => {
						const notices = noticed.splice(0)
						const answer =
							error === null || error === undefined
								? Result.succeed(answerOf(result, notices))
								: Result.fail(failureOf(error))
						if (index < last) {
							earlier.push(answer)
							return
						}
						finished = true
						resume(Effect.succeed(Arr.append(earlier, answer)))
					})
				}
				stream.uncork()
				return cancelUntil(() => finished)
			})
		/**
		 * A flight as the traced region it stands in while the server owes its answers, named by the backend and its
		 * statements, so a case the runner judges hung while it waits on this connection is reported with the statement it
		 * waited on and the backend that owed it (runner/case.ts names the innermost open traced region); its wait for the
		 * connection's turn stands in a traced region of its own, so a case held behind another fiber's statement says so.
		 */
		const named = (statements: Arr.NonEmptyReadonlyArray<PgStatement>) =>
			Arr.map(statements, (statement) => statement.sql)
		const answered: Exchange = (statements) =>
			Effect.withSpan(
				flight(statements),
				awaitedName("the answer of", `backend ${processId}`, named(statements))
			)
		/** The connection as a pinned scope holds it: its statements take no turn, and pinning it again is itself. */
		const pinned = exchanging(processId, answered)
		return {
			...exchanging(processId, (statements) =>
				Effect.withSpan(
					turn.withPermit(answered(statements)),
					awaitedName("the turn for", `backend ${processId}`, named(statements))
				)
			),
			pin: Effect.as(
				Effect.acquireRelease(
					Effect.withSpan(turn.take(1), `the turn for backend ${processId}: a pinned scope`),
					() => turn.release(1)
				),
				pinned
			)
		} satisfies PgConnection
	})

/**
 * The one verify-full connection every test helper opens, the raw sessions of the substrate included: the server
 * certificate must chain to the cluster's CA and name the host. It draws one of the cluster's budget's permits before it
 * connects, as the session its application name names, given back once the connection has ended or failed
 * (substrate/budget.ts ConnectionBudget opened), and dies with ConnectionBudgetExhausted when none is free.
 * It has no connect deadline of its own: a connect is judged by what the server answers, and the budget it draws from
 * keeps its holder within the connections its member admits of it (substrate/connections.ts workerConnections).
 */
export const session = (
	cluster: BudgetedCluster,
	options: SessionOptions
): Effect.Effect<PgConnection, SqlError, Scope.Scope> =>
	cluster.budget.opened(options.applicationName, connectOnce(cluster, options, types))

/**
 * A session as `session` opens it whose every value is the server's text, or null, whatever its column's type: what a
 * caller that reads rows as text takes (the toolchain's resources, test/support/runner.ts), so an int8 a statement of
 * theirs answers (a sequence's setval) is its text and never a parsed bigint.
 */
export const textSession = (
	cluster: BudgetedCluster,
	options: SessionOptions
): Effect.Effect<PgConnection, SqlError, Scope.Scope> =>
	cluster.budget.opened(options.applicationName, connectOnce(cluster, options, serverText))

/** What a test's pool is stated over: a served login, whose file carries the login's connections. */
interface ServedConnections {
	readonly file: { readonly connections: { readonly count: number } }
}

/**
 * The session pool of a test's DbLayer over `login`: one session per core (testPoolMax), at most, each kept for the
 * layer's life. Its most is the layer's, ⌊connections ÷ instances⌋ (pool/served.ts sessionBounds), so it states
 * ⌊c ÷ p⌋ instances, whose share is p exactly wherever p is small beside c (every test login's 1,000 connections), or,
 * where that share would pass p, ⌈c ÷ p⌉, whose share ⌊c ÷ ⌈c ÷ p⌉⌋ is at most p; and at least one instance.
 */
export const clusterPool = (login: ServedConnections): KeptPool => {
	const connections = login.file.connections.count
	const fits = Math.max(1, Math.floor(connections / testPoolMax))
	return {
		kind: "kept",
		instances:
			Math.floor(connections / fits) <= testPoolMax ? fits : Math.ceil(connections / testPoolMax)
	}
}

/**
 * The kept pool over `login` that holds exactly `sessions` of its connections, a test's own count: one of
 * ⌊connections ÷ sessions⌋ instances, whose share ⌊connections ÷ instances⌋ the layer derives. A count no instance count
 * yields exactly is the test's defect.
 */
export const poolHolding = (login: ServedConnections, sessions: number): KeptPool => {
	const connections = login.file.connections.count
	const instances = Math.floor(connections / sessions)
	if (instances < 1 || Math.floor(connections / instances) !== sessions) {
		return defect(
			`no instance count gives a pool of ${sessions} sessions over a login of ${connections} connections`
		)
	}
	return { kind: "kept", instances }
}

/**
 * The local cluster's transport as a plain Node caller writes it: a new net.Socket for every connection, to the pin's
 * host and port, verify-full TLS against the cluster's CA naming the pin's host. Each socket draws one of the cluster's
 * budget's permits while it lives as a pool's session in `database` (substrate/budget.ts ConnectionBudget transport): a
 * DbLayer's pool stays lazy, and each session it opens draws as it opens.
 */
const clusterTransport = (
	cluster: BudgetedCluster,
	database: string,
	credential: ConnectionCredential
): DirectTlsTransport =>
	cluster.budget.transport(
		{
			kind: "directTls",
			host: pgPin.host,
			port: cluster.port,
			open: () => new net.Socket(),
			ca: cluster.tls.ca,
			servername: pgPin.host,
			routing: { kind: "direct" },
			credential
		},
		`a pool's session in ${database}`
	)

/** A connection over the network, its transport verify-full TLS holding its credential. */
export type TlsConnection = DbConnection & { readonly transport: DirectTlsTransport }

/**
 * A connection to the local cluster's `database` as a plain Node caller writes one, on grizzle's public path: the pg
 * module as the caller imports it as the driver, the cluster's transport signing in with `password`, a function of the
 * role signed in as, or one role's password, the same whatever role it is called with.
 */
export const clusterConnection = (
	cluster: BudgetedCluster,
	database: string,
	password: Redacted.Redacted | RoleSecret
): TlsConnection => ({
	driver: pgDriver,
	transport: clusterTransport(cluster, database, {
		kind: "password",
		password: Redacted.isRedacted(password) ? () => Effect.succeed(password) : password
	}),
	database,
	roleSpace: { kind: "stems" }
})

/**
 * A connection to the local cluster's `database` over its member's Unix socket, which the member's pg_hba.conf admits
 * every role over with no secret (its `local` line): the member's socket directory, the port its socket file is named
 * by, and no password. grizzle opens its sockets itself, so a test draws the permits they hold from the cluster's
 * budget (substrate/budget.ts ConnectionBudget within) and states each session's backend (hold).
 */
export const clusterSocketConnection = (
	cluster: BudgetedCluster,
	database: string
): DbConnection & { readonly transport: UnixSocketTransport } => ({
	driver: pgDriver,
	transport: { kind: "unixSocket", directory: cluster.socket, port: cluster.port },
	database,
	roleSpace: { kind: "stems" }
})

/**
 * The password of a test's login role `role` on `cluster`: the SHA-256, as hex, of the member's owner password (its
 * length, then itself) and the role's name, so only who holds the owner's password derives it, every worker, a
 * template's build and `grizzle migrate`'s sign-in alike (loginSignIn), and no test keeps a credential.
 */
export const loginPassword = (cluster: PgMember, role: string): string => {
	const secret = Redacted.value(cluster.password)
	return sha256Hex(wellFormed(`${secret.length}:${secret}${role}`))
}

/**
 * How every login a test installs on `cluster` signs in, as `grizzle migrate` sets it (adapter/migrate/sign-in.ts): by
 * its password (loginPassword), the one the substrate gives it too.
 */
export const loginSignIn =
	(cluster: PgMember): LoginSignIn =>
	(role) =>
		Effect.succeed({ kind: "password", password: Redacted.make(loginPassword(cluster, role)) })

/**
 * The sign-in of a connection no migrate runs over: a session's or a pool's, or an offline configuration's, which
 * migrate, drift, roles and uninstall never call; called, it is a defect of the test.
 */
export const signsNoLogin: LoginSignIn = (role) =>
	Effect.die(new Error(`a test connection that signs no login in was asked to sign ${role} in`))

/**
 * `connection` for the login role `role`, parsed as grizzle parses a migration connection (connection/config.ts
 * parseMigrationConnection), its logins signed in by `signIn`: what migrate connects with, which only the parse makes,
 * so a test reaches it through it. A test's own connection that does not parse fails the test.
 */
export const migratingConnection = (
	connection: DbConnection,
	role: string,
	signIn: LoginSignIn
): MigrationConnection => {
	const block: MigrationConnectionConfig = { ...connection, role, signIn }
	return succeeded(parseMigrationConnection(block, ["connection"]), "the test's connection")
}

/**
 * `connection` for the login role `role`, parsed as a migration connection that signs no login in (signsNoLogin): what
 * a session and a pool connect with, and a migration session that applies nothing.
 */
export const parsedConnection = (connection: DbConnection, role: string): MigrationConnection =>
	migratingConnection(connection, role, signsNoLogin)

/**
 * The sign-ins of an installation a test migrates on `cluster`'s `database` as `owner` with `password`: every login by
 * its password (loginSignIn), set on a copying session of the owner's own (adapter/migrate/session.ts
 * InstallationSignIns), as `grizzle migrate` sets them.
 */
export const clusterSignIns = (
	cluster: BudgetedCluster,
	database: string,
	owner: { readonly role: string; readonly password: Redacted.Redacted }
): InstallationSignIns => {
	const connection = migratingConnection(
		clusterConnection(cluster, database, owner.password),
		owner.role,
		loginSignIn(cluster)
	)
	return connectionSignIns(connection)
}

/**
 * A session of the adapter's own wire, for `grizzle migrate`'s runner (packages/grizzle/src/adapter/migrate/session.ts),
 * closed with the scope: its statements unnamed, as the command line's are, over the cluster's connection, made once.
 */
export const wireSession = (
	cluster: BudgetedCluster,
	options: Omit<SessionOptions, "applicationName">
): Effect.Effect<Session, SqlError, Scope.Scope> =>
	Effect.mapError(
		connectSession({
			...parsedConnection(
				clusterConnection(cluster, options.database, options.password),
				options.username
			),
			controls: servedSession
		}),
		(failure) =>
			new SqlError({
				reason: { _tag: "ConnectionError", message: failure.message },
				cause: failure
			})
	)

/**
 * Runs `statement` alone on `session`, as its own implicit transaction, in a flight of statements apart
 * (packages/grizzle/src/adapter/wire/batch.ts runApart): its outcome, or BatchRefused with the server's refusal.
 */
export const runAlone = (
	session: Session,
	statement: BatchStatement
): Effect.Effect<BatchOutcome, ApartFailure | BatchRefused> =>
	Effect.flatMap(runApart(session, [statement]), (answers) =>
		sentAnswer(answers, 0).pipe(
			Effect.fromResult,
			Effect.mapError((failure) => new BatchRefused({ index: 0, failure }))
		)
	)

/**
 * The settings every test database runs with, as database-level defaults (a clone does not copy its template's): a low
 * deadlock_timeout, so the concurrency driver's wait for each blocked step's deadlock check is short
 * (test/support/schedules/interleave.ts). It is superuser-only; the owner holds SET on it (@bjornpagen/testing/pg
 * grants it every owner). No default isolation: a test database holds none, as grizzle's install sets none, so every
 * session starts at READ COMMITTED: the server's, and the harness's own sessions' by their startup options
 * (harnessSessionOptions). A commit waits for its WAL to reach the disk,
 * PostgreSQL's default, since a test can tell an asynchronous commit apart: until it is flushed, PostgreSQL sets no
 * hint bit on a row whose inserting transaction id shares its group of 32 in the commit log (clog.c
 * CLOG_XACTS_PER_LSN_GROUP, heapam_visibility.c SetHintBitsExt), whichever database that commit was in, and VACUUM
 * marks no page holding such a row all-visible (pruneheap.c). A table VACUUMed right after its load then keeps an unset
 * visibility map, and an index-only scan of it fetches the heap for every row (nodeIndexonlyscan.c), so a budget over
 * a table VACUUMed after its load (test/support/advice.ts budgetOver, an index-only scan's heap fetches) would turn on
 * the WAL writer's timing.
 */
export const testDatabaseSettings: ReadonlyArray<readonly [name: string, value: string]> = [
	["deadlock_timeout", "10ms"]
]

/** Gives database `name` the test database settings, on `admin`. */
export const configureDatabase = (
	admin: PgConnection,
	name: string
): Effect.Effect<void, SqlError> =>
	Effect.forEach(
		testDatabaseSettings,
		([setting, value]) => admin.query(`ALTER DATABASE "${name}" SET ${setting} TO '${value}'`, []),
		{ discard: true }
	)

/**
 * A fresh database cloned from the template, which nothing here drops: a database is dropped only by the sweep
 * (test/support/substrate/shared.ts), once no test file of the process that made it runs. DROP DATABASE waits for
 * the checkpoint it forces, seconds under a run's load, and that checkpoint's writes land on every other file's
 * statements meanwhile. CREATE DATABASE, WAL-logged, forces no checkpoint. The name carries 64 random
 * bits, which keep a process's databases apart and a reused process id's, and its pid in decimal, so the sweep can tell
 * whose it is.
 */
export const freshDatabase = (cluster: BudgetedCluster): Effect.Effect<string, SqlError> =>
	Effect.scoped(
		Effect.gen(function* () {
			const admin = yield* devSession(cluster, "grizzle-fresh database")
			const name = `gz_t_${process.pid}_${randomHex(8)}`
			yield* admin.query(`CREATE DATABASE "${name}" TEMPLATE "${pgCluster.template}"`, [])
			yield* configureDatabase(admin, name)
			return name
		})
	)
