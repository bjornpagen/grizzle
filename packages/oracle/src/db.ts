import { Array as Arr, Data, Effect } from "effect"
import pg from "pg"

/** A statement the oracle's own session sent was refused, or the session could not be opened: its cause. */
class SessionFailed extends Data.TaggedError("SessionFailed")<{
	readonly cause: unknown
}> {
	override get message(): string {
		return `the oracle's session failed: ${String(this.cause)}`
	}
}

/** Where a session connects: a cluster's socket directory and port, a database, as the cluster's owner. */
export interface Address {
	readonly socket: string
	readonly port: number
	readonly database: string
	readonly user: string
}

/** A session of the oracle's own on a database, which holds barriers and reads the catalog's lock and activity views. */
export interface Session {
	/** The rows a statement returns, each column's text (a statement selects text columns). */
	readonly rows: (sql: string) => Effect.Effect<ReadonlyArray<ReadonlyArray<string>>, SessionFailed>
	/** Runs a statement for its effect. */
	readonly run: (sql: string) => Effect.Effect<void, SessionFailed>
	/** The session's backend process id. */
	readonly pid: number
}

/** A row's columns as texts: each text as it is, a number or boolean as its text, anything else (a NULL) `<null>`; the oracle's statements select text. */
const textsOf = (
	row: { readonly [column: string]: unknown },
	fields: ReadonlyArray<{ readonly name: string }>
) =>
	Arr.map(fields, (field) => {
		const value = row[field.name]
		return typeof value === "string"
			? value
			: typeof value === "number" || typeof value === "boolean"
				? String(value)
				: "<null>"
	})

/** A session for the scope, closed when it closes. */
export const session = Effect.fn("session")(function* (address: Address) {
	const client = yield* Effect.acquireRelease(
		Effect.sync(() => {
			const opened = new pg.Client({
				host: address.socket,
				port: address.port,
				database: address.database,
				user: address.user
			})
			opened.on("error", () => undefined)
			return opened
		}),
		(opened) => Effect.promise(() => opened.end().catch(() => undefined))
	)
	const query = (sql: string) =>
		Effect.tryPromise({
			try: () => client.query<{ readonly [column: string]: unknown }>(sql),
			catch: (cause) => new SessionFailed({ cause })
		})
	yield* Effect.tryPromise({
		try: () => client.connect(),
		catch: (cause) => new SessionFailed({ cause })
	})
	const backend = yield* query("select pg_backend_pid()::text as pid")
	const opened: Session = {
		pid: Number(textsOf(backend.rows[0] ?? {}, backend.fields)[0] ?? "0"),
		rows: (sql) =>
			Effect.map(query(sql), (result) =>
				Arr.map(result.rows, (row) => textsOf(row, result.fields))
			),
		run: (sql) => Effect.asVoid(query(sql))
	}
	return opened
})
