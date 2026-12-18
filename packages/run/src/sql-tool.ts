/**
 * An MCP endpoint's read-only SQL tool (Desc v9 SqlToolDesc), run: an agent's statements, in one call, under the tool's
 * psql login. The call is one READ ONLY transaction that ROLLBACK ends, on a session of its own that the call then
 * destroys, so nothing a statement set (a session setting, an advisory lock) outlives it. Its one query calls the
 * tool's cursor function (Grizzle.Ddl.SqlTool, Sql.Print.cursorSql) with the statements as one text[] parameter, so no
 * statement of the agent's is ever a query's text: the function opens each as a NO SCROLL cursor, which PostgreSQL
 * opens only for one statement that returns rows, and answers the rows that fit the tool's budget and a count of the
 * rest. What a statement can read is what the login can (its principals' reader entries); the database decides it.
 *
 * A statement the database refuses refuses the whole call (StatementRefused, with its SQLSTATE and message): the
 * agent's own error, which it reads and corrects. A connection or deadline that fails the call is Unavailable.
 *
 * @module
 */
import { type Json, readJson } from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Context, Data, Effect, Layer } from "effect"
import type { Deadline } from "#run/deadline.ts"
import { Unavailable } from "#run/errors.ts"
import {
	beginOf,
	callClassOf,
	endedPhase,
	exchanged,
	sessionGone,
	waitWithin,
	withinLogin
} from "#run/run.ts"
import type { Transport } from "#run/session.ts"
import { sqlStateText } from "#run/sqlstate.ts"
import * as wire from "#run/wire.ts"

/** An SQL tool's login: its PostgreSQL role, and the grace past a call's deadline its cancel is waited for. */
export interface SqlToolLogin {
	readonly name: string
	readonly slaMillis: number
}

/** An SQL tool's session: its psql login over a transport. */
export interface SqlToolSession {
	readonly login: SqlToolLogin
	readonly transport: Transport
}

/**
 * The SQL tools' sessions of a deployment, by their psql login's name: each one its mount built from the login's
 * declared connections (NodeDb.sqlTools), every SQL tool of the module it serves among them (the mount refuses one
 * that is not).
 */
export class SqlToolDb extends Context.Service<
	SqlToolDb,
	{ readonly sessions: ReadonlyMap<string, SqlToolSession> }
>()("@bjornpagen/grizzle-run/sql-tool/SqlToolDb") {}

/**
 * An SQL tool as its generated module states it: its name (its psql login's), its cursor function's call (`$1` the
 * statements, a text[]; one row per statement: its ordinal, its columns, its rows shown, its rows left out), and its
 * answer's budget in characters, which the function holds.
 */
export interface SqlTool {
	readonly name: string
	readonly call: string
	readonly budget: number
}

/**
 * One statement's answer: its columns' names (from its first row; none when it has no row), the rows that fit the
 * call's budget, each the JSON array of its cells' texts (a cell is null where the value is), in the statement's order,
 * and how many rows it left out.
 */
export interface StatementAnswer {
	readonly columns: ReadonlyArray<string>
	readonly rows: Json
	readonly rowsLeftOut: bigint
}

/** The database refused one of the call's statements: its SQLSTATE and its message. Nothing of the call was kept. */
export class StatementRefused extends Data.TaggedError("StatementRefused")<{
	readonly code: string
	readonly message: string
}> {}

const unavailable = (phase: Unavailable["phase"], detail: string): Unavailable =>
	new Unavailable({ retry: "safe", phase, detail })

const cellAt = (cells: ReadonlyArray<string>, i: number): string => {
	const cell = cells[i]
	if (cell === undefined) {
		throw wire.unreadable(`an SQL tool answers 4 columns, not ${cells.length}`)
	}
	return cell
}

const answerOf = (cells: ReadonlyArray<string>): StatementAnswer => {
	const rows = readJson(cellAt(cells, 2))
	if (rows.tag !== "Read") {
		throw wire.unreadable(`an SQL tool's rows are no JSON: ${rows.fault.fault}`)
	}
	return {
		columns: wire.array(cellAt(cells, 1)),
		rows: rows.value,
		rowsLeftOut: wire.int8(cellAt(cells, 3))
	}
}

/**
 * Runs `statements` through `tool` on `session`: BEGIN READ ONLY, the tool's call, ROLLBACK, in one round trip, on a
 * session destroyed after the call however it ended.
 */
export const sqlTool = (
	session: SqlToolSession,
	tool: SqlTool,
	statements: Arr.NonEmptyReadonlyArray<string>
): Effect.Effect<ReadonlyArray<StatementAnswer>, StatementRefused | Unavailable, Deadline> =>
	withinLogin(session.login)(
		Effect.acquireUseRelease(
			waitWithin(
				session.transport.acquire,
				"no connection was free for the SQL tool by the deadline"
			),
			(lease) =>
				exchanged(session, lease.connection, [
					lease.connection.utility(beginOf.read),
					lease.connection.statement("", tool.call, [wire.arrayLiteral(statements)]),
					lease.connection.utility("ROLLBACK")
				]).pipe(
					Effect.flatMap(
						(
							ran
						): Effect.Effect<ReadonlyArray<StatementAnswer>, StatementRefused | Unavailable> => {
							switch (ran.tag) {
								case "Answered": {
									if (ran.answers[0]?.command !== "BEGIN") {
										return Effect.fail(
											unavailable(
												"server",
												`BEGIN answered ${ran.answers[0]?.command ?? "nothing"}`
											)
										)
									}
									const rows = ran.answers[1]?.rows ?? []
									return Effect.succeed(Arr.map(rows, answerOf))
								}
								case "Failed":
									return ran.failure.tag === "Server"
										? callClassOf(ran.failure.code) === "Timeout"
											? Effect.fail(unavailable("deadline", ran.failure.message))
											: Effect.fail(
													new StatementRefused({
														code: sqlStateText(ran.failure.code),
														message: ran.failure.message
													})
												)
										: Effect.fail(unavailable(endedPhase(ran.failure), sessionGone(ran.failure)))
								case "Silent":
									return Effect.fail(
										unavailable("deadline", "the SQL tool's call did not answer by its deadline")
									)
							}
						}
					)
				),
			(lease) => lease.release("destroy")
		)
	)

/** A deployment that serves no SQL tool: no session, which its mount checks against the module it serves. */
export const noSqlTools: Layer.Layer<SqlToolDb> = Layer.succeed(SqlToolDb, { sessions: new Map() })
