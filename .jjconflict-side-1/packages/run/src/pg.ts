/**
 * The runtime's one contact with node-postgres: a Connection over a pg client, which sends named prepared statements
 * and unnamed utility statements with text results, and COPY streams, and classifies every rejection pg gives into
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * a server error (its SQLSTATE, constraint and DETAIL) or a lost connection. Nothing past this module sees pg's types,
=======
 * a server error (its SQLSTATE, schema, data type, constraint and DETAIL) or a lost connection. Nothing past this module sees pg's types,
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
 * a server error (its SQLSTATE, schema, data type, constraint and DETAIL) or a lost connection. Nothing past this module sees pg's types,
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 * a server error (its SQLSTATE, schema, data type, constraint and DETAIL) or a lost connection. Nothing past this module sees pg's types,
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
 * a server error (its SQLSTATE, schema, data type, constraint and DETAIL) or a lost connection. Nothing past this module sees pg's types,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * whose rows and values are `any`.
 */
import { Array as Arr, Data, type Effect, String as Str } from "effect"
import type * as Pg from "pg"
import type { Cells, Param } from "#run/program.ts"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import { type SqlState, sqlStateOf } from "#run/sqlstate.ts"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import { type SqlState, sqlStateOf } from "#run/sqlstate.ts"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { type SqlState, sqlStateOf } from "#run/sqlstate.ts"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { type SqlState, sqlStateOf } from "#run/sqlstate.ts"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/** What a statement answered: its command tag and its rows' text cells. */
export interface Answer {
	readonly command: string
	readonly rows: ReadonlyArray<Cells>
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** Why a statement failed: the server refused it (an ErrorResponse), or the connection is gone. */
export type Failure =
	| {
			readonly tag: "Server"
			readonly code: string
			readonly constraint: string
			readonly detail: string
			readonly message: string
			/** Whether the server ended the session with it (severity FATAL or PANIC), not only the statement. */
			readonly fatal: boolean
	  }
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	| { readonly tag: "Lost"; readonly message: string }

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	/** The backend's process id, for `pg_cancel_backend` from another connection. */
	readonly backend: number
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	/** The key the session's BackendKeyData gave it, which a CancelRequest names it by. */
	readonly key: BackendKey
}

/**
 * The key BackendKeyData gives a session: its process id and secret. A CancelRequest naming it cancels what the session
 * runs and needs no session of its own, so a cancel takes nothing from the login's budget.
 */
export interface BackendKey {
	readonly pid: number
	readonly secret: number
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
}

/** Every type parser the identity: a cell arrives as the text the server sent, untouched. */
export const rawTypes: Pg.CustomTypesConfig = { getTypeParser: () => (value: unknown) => value }

const textField = (error: object, key: string): string => {
	const value: unknown = Reflect.get(error, key)
	return typeof value === "string" ? value : ""
}

const sqlstateLength = 5

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** pg's rejection as a Failure: a DatabaseError carries a SQLSTATE; anything else lost the connection. */
export const failureOf = (cause: unknown): Failure => {
	if (cause instanceof StatementFailed) {
		return cause.failure
	}
	if (Error.isError(cause)) {
		const code = textField(cause, "code")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		return code.length === sqlstateLength && code === Str.toUpperCase(code)
			? {
					tag: "Server",
					code,
					constraint: textField(cause, "constraint"),
					detail: textField(cause, "detail"),
					message: cause.message,
					fatal:
						textField(cause, "severity") === "FATAL" || textField(cause, "severity") === "PANIC"
				}
			: { tag: "Lost", message: cause.message }
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * A utility text's answer: its statement's, or, for a text of several statements (a migration's file, run whole by
 * the simple protocol, which answers each in turn, never split by its semicolons), its last one's.
 */
const utilityAnswerOf = (result: PgResult | Arr.NonEmptyReadonlyArray<PgResult>): Answer =>
	answerOf("command" in result ? result : Arr.lastNonEmpty(result))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	readonly query: (query: PgQuery) => Promise<PgResult>
	readonly processID: number
}

/** A pg client as a PgClient. */
export const pgClientOf = (client: Pg.ClientBase, processID: number): PgClient => ({
	query: (query) => client.query(query),
	processID
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	/** One result per statement: a text of several, which only the simple protocol runs, answers each in turn. */
	readonly query: (query: PgQuery) => Promise<PgResult | Arr.NonEmptyReadonlyArray<PgResult>>
	readonly key: BackendKey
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

/** A pg client as a PgClient. */
export const pgClientOf = (client: Pg.ClientBase): PgClient => ({
	query: (query) => client.query(query),
	key: backendKeyOf(client)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			.then(answerOf, rejected),
	utility: (text) =>
		client
			.query({ name: "", text, values: [], rowMode: "array", types: rawTypes })
			.then(answerOf, rejected),
	copyIn,
	backend: client.processID
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			.then(utilityAnswerOf, rejected),
	utility: (text) =>
		client
			.query({ name: "", text, values: [], rowMode: "array", types: rawTypes })
			.then(utilityAnswerOf, rejected),
	copyIn,
	key: client.key
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
})
