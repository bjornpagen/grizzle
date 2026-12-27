/**
 * The runtime's one contact with node-postgres: a Connection over a pg client, which sends named prepared statements
 * and unnamed utility statements with text results, and COPY streams, and classifies every rejection pg gives into
 * a server error (its SQLSTATE, schema, data type, constraint and DETAIL) or a lost connection. Nothing past this module sees pg's types,
 * whose rows and values are `any`.
 */
import { regex } from "arkregex"
import { Array as Arr, Data, type Effect } from "effect"
import type * as Pg from "pg"
import type { Cells, Param } from "#run/program.ts"
import { type SqlState, sqlStateOf } from "#run/sqlstate.ts"

/** What a statement answered: its command tag and its rows' text cells. */
export interface Answer {
	readonly command: string
	readonly rows: ReadonlyArray<Cells>
}

/**
 * What a server error names beside its SQLSTATE: no constraint, a table's constraint (or the fence's), or a domain's
 * CHECK, which alone names the domain's schema and data type.
 */
export type ErrorTarget =
	| { readonly tag: "None" }
	| {
			readonly tag: "Constraint"
			readonly schema: string
			readonly table: string
			readonly constraint: string
	  }
	| {
			readonly tag: "Domain"
			readonly schema: string
			readonly domain: string
			readonly constraint: string
	  }

/** The server refused a statement (an ErrorResponse). */
export interface ServerFailure {
	readonly tag: "Server"
	readonly code: SqlState
	readonly target: ErrorTarget
	/** PostgreSQL's DETAIL, empty when it sent none: foreign text a refusal's keys are read from. */
	readonly detail: string
	readonly message: string
}

/**
 * Why a statement failed, by what happened to the session: the server refused the statement and the session stands
 * (`Server`, an ErrorResponse of severity ERROR, its SQLSTATE typed); the server ended the session (`Ended`, severity
 * FATAL or PANIC, whatever its SQLSTATE: an administrator's shutdown, an idle or transaction timeout, a crash, a proxy's
 * own error); or the connection is gone with no word from the server (`Lost`). A session that ended or was lost ran
 * nothing after its failure, whatever code it named.
 */
export type Failure =
	| ServerFailure
	| { readonly tag: "Ended"; readonly code: SqlState; readonly message: string }
	| { readonly tag: "Lost"; readonly message: string }

/** A failure carried as a rejection (used by COPY streams and startup BackendKeyData). */
export class StatementFailed extends Data.TaggedError("StatementFailed")<{
	readonly failure: Failure
}> {}

/**
 * What a queued statement settled with: its rows, or a typed failure. Carrying failures as values makes an unhandled
 * Promise rejection on a pipelined connection unrepresentable, even when a timeout, interruption or socket drop
 * destroys the client before every queued promise is awaited.
 */
export type StatementOutcome =
	| { readonly tag: "Answered"; readonly answer: Answer }
	| { readonly tag: "Failed"; readonly failure: Failure }

/**
 * A leased pipelined session (`statement` and `utility` only): each call queues its message and returns a
 * never-rejecting promise of its `StatementOutcome`, so calls made without awaiting go out in one pipeline on a
 * pipelined client and a dropped connection can never surface as an unhandled rejection. Omits `copyIn`, which
 * cannot run on a client in pipeline mode.
 */
export interface PipelinedConnection {
	readonly statement: (
		name: string,
		text: string,
		values: ReadonlyArray<Param>
	) => Promise<StatementOutcome>
	readonly utility: (text: string) => Promise<StatementOutcome>
	/** The key the session's BackendKeyData gave it (`Backend`), or `Pooled` when a pooler such as Hyperdrive sends none. */
	readonly key: ConnectionKey
}

/**
 * A leased session that also carries `copyIn`: `copyIn` needs a client out of pipeline mode on a direct connection.
 */
export interface Connection extends PipelinedConnection {
	readonly copyIn: CopyIn
}

/**
 * The key BackendKeyData gives a session: its process id and secret. A CancelRequest naming it cancels what the session
 * runs and needs no session of its own, so a cancel takes nothing from the login's budget.
 */
export interface BackendKey {
	readonly pid: number
	readonly secret: number
}

/**
 * Whether a leased connection carries a PostgreSQL BackendKeyData cancellation key (`Backend`) or connects through a
 * transaction pooler such as Cloudflare Hyperdrive that omits BackendKeyData and admits no CancelRequest (`Pooled`).
 */
export type ConnectionKey =
	| { readonly tag: "Backend"; readonly key: BackendKey }
	| { readonly tag: "Pooled" }

/** Every type parser the identity: a cell arrives as the text the server sent, untouched. */
export const rawTypes: Pg.CustomTypesConfig = { getTypeParser: () => (value: unknown) => value }

const textField = (error: object, key: string): string => {
	const value: unknown = Reflect.get(error, key)
	return typeof value === "string" ? value : ""
}

/** A PostgreSQL SQLSTATE: five ASCII digits or uppercase letters (Appendix A). */
const sqlstatePattern = regex("^[0-9A-Z]{5}$")

/** What a server error names: its constraint, and the domain whose CHECK raised it when it names a data type. */
const targetOf = (error: object): ErrorTarget => {
	const constraint = textField(error, "constraint")
	const domain = textField(error, "dataType")
	return constraint === ""
		? { tag: "None" }
		: domain === ""
			? {
					tag: "Constraint",
					schema: textField(error, "schema"),
					table: textField(error, "table"),
					constraint
				}
			: { tag: "Domain", schema: textField(error, "schema"), domain, constraint }
}

/** pg's rejection as a Failure: a DatabaseError carries a SQLSTATE; anything else lost the connection. */
export const failureOf = (cause: unknown): Failure => {
	if (cause instanceof StatementFailed) {
		return cause.failure
	}
	if (Error.isError(cause)) {
		const code = textField(cause, "code")
		const severity = textField(cause, "severity")
		return severity === "" || !sqlstatePattern.test(code)
			? { tag: "Lost", message: cause.message }
			: severity === "FATAL" || severity === "PANIC"
				? { tag: "Ended", code: sqlStateOf(code), message: cause.message }
				: {
						tag: "Server",
						code: sqlStateOf(code),
						target: targetOf(cause),
						detail: textField(cause, "detail"),
						message: cause.message
					}
	}
	return { tag: "Lost", message: String(cause) }
}

const cellsOf = (row: unknown): Cells => {
	if (!Arr.isArray(row)) {
		throw new StatementFailed({
			failure: { tag: "Lost", message: "pg answered a row that is no array" }
		})
	}
	const cells: Array<string> = []
	for (const cell of row) {
		if (typeof cell !== "string") {
			throw new StatementFailed({ failure: { tag: "Lost", message: "a result cell is NULL" } })
		}
		cells.push(cell)
	}
	return cells
}

/** What pg answers a query. */
export interface PgResult {
	readonly command: string
	readonly rows: ReadonlyArray<unknown>
}

const answerOf = (result: PgResult): Answer => ({
	command: result.command,
	rows: Arr.map(result.rows, cellsOf)
})

/**
 * A utility text's answer: its statement's, or, for a text of several statements (a migration's file, run whole by
 * the simple protocol, which answers each in turn, never split by its semicolons), its last one's.
 */
const utilityAnswerOf = (result: PgResult | Arr.NonEmptyReadonlyArray<PgResult>): Answer =>
	answerOf("command" in result ? result : Arr.lastNonEmpty(result))

const settledAnswer = (
	result: PgResult | Arr.NonEmptyReadonlyArray<PgResult>
): StatementOutcome => {
	try {
		return { tag: "Answered", answer: utilityAnswerOf(result) }
	} catch (cause) {
		return { tag: "Failed", failure: failureOf(cause) }
	}
}

const settledFailure = (cause: unknown): StatementOutcome => ({
	tag: "Failed",
	failure: failureOf(cause)
})

const runSettled = (
	send: () => Promise<PgResult | Arr.NonEmptyReadonlyArray<PgResult>>
): Promise<StatementOutcome> => {
	try {
		return send().then(settledAnswer, settledFailure)
	} catch (cause) {
		return Promise.resolve(settledFailure(cause))
	}
}

/** One query as pg takes it: named (or `""`, the unnamed statement), array rows, text results, raw cells. */
export interface PgQuery {
	readonly name: string
	readonly text: string
	readonly values: Array<Param>
	readonly rowMode: "array"
	readonly types: Pg.CustomTypesConfig
}

/** The pg client surface a Connection uses (structural, so tests pass a fake). */
export interface PgClient {
	/** One result per statement: a text of several, which only the simple protocol runs, answers each in turn. */
	readonly query: (query: PgQuery) => Promise<PgResult | Arr.NonEmptyReadonlyArray<PgResult>>
	readonly key: ConnectionKey
}

/** The BackendKeyData pg read (pg keeps it on the client; its types leave it out). */
export const backendKeyOf = (client: Pg.ClientBase): BackendKey => {
	const pid: unknown = Reflect.get(client, "processID")
	const secret: unknown = Reflect.get(client, "secretKey")
	if (typeof pid !== "number" || typeof secret !== "number") {
		throw new StatementFailed({
			failure: { tag: "Lost", message: "the server sent no BackendKeyData" }
		})
	}
	return { pid, secret }
}

/** A direct pg client as a PgClient carrying its verified BackendKeyData cancellation key. */
export const pgClientOf = (client: Pg.ClientBase): PgClient => ({
	query: (query) => client.query(query),
	key: { tag: "Backend", key: backendKeyOf(client) }
})

/** A pooled pg client (such as Cloudflare Hyperdrive) as a PgClient that requires no BackendKeyData. */
export const pooledPgClientOf = (client: Pg.ClientBase): PgClient => ({
	query: (query) => client.query(query),
	key: { tag: "Pooled" }
})

/** The COPY entry a CopyDb layer supplies (pg-copy-streams' `from` over its client). */
export type CopyIn = (
	copy: string,
	chunks: Iterable<Uint8Array>
) => Effect.Effect<void, StatementFailed>

/** A PipelinedConnection over a pg client in pipeline mode whose queued queries never reject (omits `copyIn`). */
export const pipelinedConnectionOf = (client: PgClient): PipelinedConnection => ({
	statement: (name, text, values) =>
		runSettled(() =>
			client.query({ name, text, values: [...values], rowMode: "array", types: rawTypes })
		),
	utility: (text) =>
		runSettled(() =>
			client.query({ name: "", text, values: [], rowMode: "array", types: rawTypes })
		),
	key: client.key
})

/** A Connection over a pg client whose queued queries never reject and that admits `copyIn`. */
export const connectionOf = (client: PgClient, copyIn: CopyIn): Connection => ({
	...pipelinedConnectionOf(client),
	copyIn
})
