/**
 * The runtime's one contact with node-postgres: a Connection over a pg client, which sends named prepared statements
 * and unnamed utility statements with text results, and COPY streams, and classifies every rejection pg gives into
 * a server error (its SQLSTATE, schema, data type, constraint and DETAIL) or a lost connection. Nothing past this module sees pg's types,
 * whose rows and values are `any`.
 */
import { Array as Arr, Data, type Effect, String as Str } from "effect"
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
	| { readonly tag: "Constraint"; readonly constraint: string }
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

/** A failure carried as a rejection, so a pipeline's promises keep their order. */
export class StatementFailed extends Data.TaggedError("StatementFailed")<{
	readonly failure: Failure
}> {}

/**
 * One message of a flight: a named prepared statement (or `""`, the unnamed one) with its parameters, or a utility
 * text run as itself by the simple protocol.
 */
export type Message =
	| {
			readonly tag: "Statement"
			readonly name: string
			readonly text: string
			readonly values: ReadonlyArray<Param>
	  }
	| { readonly tag: "Utility"; readonly text: string }

/** A prepared statement's message. */
export const statementMessage = (
	name: string,
	text: string,
	values: ReadonlyArray<Param>
): Message => ({ tag: "Statement", name, text, values })

/** A utility text's message. */
export const utilityMessage = (text: string): Message => ({ tag: "Utility", text })

/**
 * One round trip: every message handed to pg at once, in order, so on a pipelined client they go out together and no
 * caller can wait between them. Its answers' promises, one a message in the flight's order. Only a Connection makes
 * one, so a set of answers that crossed two round trips is no Flight.
 */
export interface Flight {
	readonly answers: Arr.NonEmptyReadonlyArray<Promise<Answer>>
}

/**
 * A leased session. A call speaks to it only in flights: `flight` queues every message of one round trip together
 * and returns their answers' promises, so a call's transaction is one round trip by construction (a pipelined client
 * sends them in one pipeline). `copyIn` needs a client out of pipeline mode on a direct connection.
 */
export interface Connection {
	readonly flight: (messages: Arr.NonEmptyReadonlyArray<Message>) => Flight
	readonly copyIn: CopyIn
	/** The backend's process id, for `pg_cancel_backend` from another connection. */
	readonly backend: number
}

/** Every type parser the identity: a cell arrives as the text the server sent, untouched. */
export const rawTypes: Pg.CustomTypesConfig = { getTypeParser: () => (value: unknown) => value }

const textField = (error: object, key: string): string => {
	const value: unknown = Reflect.get(error, key)
	return typeof value === "string" ? value : ""
}

const sqlstateLength = 5

/** What a server error names: its constraint, and the domain whose CHECK raised it when it names a data type. */
const targetOf = (error: object): ErrorTarget => {
	const constraint = textField(error, "constraint")
	const domain = textField(error, "dataType")
	return constraint === ""
		? { tag: "None" }
		: domain === ""
			? { tag: "Constraint", constraint }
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
		return code.length !== sqlstateLength || code !== Str.toUpperCase(code)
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

const rejected = (cause: unknown): never => {
	throw new StatementFailed({ failure: failureOf(cause) })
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
	readonly processID: number
}

/** A pg client as a PgClient. */
export const pgClientOf = (client: Pg.ClientBase, processID: number): PgClient => ({
	query: (query) => client.query(query),
	processID
})

/** The COPY entry a CopyDb layer supplies (pg-copy-streams' `from` over its client). */
export type CopyIn = (
	copy: string,
	chunks: Iterable<Uint8Array>
) => Effect.Effect<void, StatementFailed>

/** A Connection over a pg client: each flight's messages queued in order, none awaited before the last is queued. */
export const connectionOf = (client: PgClient, copyIn: CopyIn): Connection => ({
	flight: (messages) => ({
		answers: Arr.map(messages, (m) =>
			client
				.query(
					m.tag === "Statement"
						? { name: m.name, text: m.text, values: [...m.values], rowMode: "array", types: rawTypes }
						: { name: "", text: m.text, values: [], rowMode: "array", types: rawTypes }
				)
				.then(utilityAnswerOf, rejected)
		)
	}),
	copyIn,
	backend: client.processID
})
