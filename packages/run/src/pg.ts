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
	/** Whether the server ended the session with it (severity FATAL or PANIC), not only the statement. */
	readonly fatal: boolean
}

/** Why a statement failed: the server refused it, or the connection is gone. */
export type Failure = ServerFailure | { readonly tag: "Lost"; readonly message: string }

/** A failure carried as a rejection, so a pipeline's promises keep their order. */
export class StatementFailed extends Data.TaggedError("StatementFailed")<{
	readonly failure: Failure
}> {}

/**
 * A leased session. `statement` and `utility` only queue their message and return its answer's promise, so calls made
 * without awaiting go out in one pipeline on a pipelined client. `copyIn` needs a client out of pipeline mode on a direct connection.
 */
export interface Connection {
	readonly statement: (name: string, text: string, values: ReadonlyArray<Param>) => Promise<Answer>
	readonly utility: (text: string) => Promise<Answer>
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
		return code.length === sqlstateLength && code === Str.toUpperCase(code)
			? {
					tag: "Server",
					code: sqlStateOf(code),
					target: targetOf(cause),
					detail: textField(cause, "detail"),
					message: cause.message,
					fatal:
						textField(cause, "severity") === "FATAL" || textField(cause, "severity") === "PANIC"
				}
			: { tag: "Lost", message: cause.message }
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

/** A Connection over a pg client. */
export const connectionOf = (client: PgClient, copyIn: CopyIn): Connection => ({
	statement: (name, text, values) =>
		client
			.query({ name, text, values: [...values], rowMode: "array", types: rawTypes })
			.then(utilityAnswerOf, rejected),
	utility: (text) =>
		client
			.query({ name: "", text, values: [], rowMode: "array", types: rawTypes })
			.then(utilityAnswerOf, rejected),
	copyIn,
	backend: client.processID
})
