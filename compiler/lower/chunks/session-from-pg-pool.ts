import { Effect, type Scope } from "effect"
import type { PgCopyLease, PgCopyTransport, PgFailure, PgOutcome } from "../test/golden/host/transport.g.d.ts"

/** The node-postgres query config the session sends: named, its parameters text or binary, rows as arrays of raw text. */
interface PgQueryLike {
	readonly name: string
	readonly text: string
	readonly values: Array<string | Buffer>
	readonly rowMode: "array"
	readonly types: { readonly getTypeParser: () => (value: string) => string }
}

/** What node-postgres answers a query. */
interface PgResultLike {
	readonly command: string
	readonly rows: ReadonlyArray<unknown>
}

/** The protocol connection node-postgres hands a submittable (COPY FROM STDIN writes its frames on its socket). */
interface PgWireLike {
	readonly query: (text: string) => void
	readonly stream: { readonly write: (chunk: Uint8Array) => boolean; readonly once: (event: "drain", listener: () => void) => unknown }
}

/** A submittable node-postgres drives through a COPY FROM STDIN: it sends the COPY, then its frames once the server asks. */
interface PgCopySubmittable {
	readonly submit: (connection: PgWireLike) => void
	readonly callback: () => void
	readonly handleCopyInResponse: (connection: PgWireLike) => void
	readonly handleCommandComplete: (message: { readonly text: string }) => void
	readonly handleError: (error: Error) => void
	readonly handleReadyForQuery: () => void
}

/** The node-postgres client surface a lease uses (structural, so a test passes a fake). */
export interface PgClientLike {
	readonly query: {
		(query: PgQueryLike): Promise<PgResultLike>
		(copy: PgCopySubmittable): PgCopySubmittable
	}
	readonly release: (error: Error | boolean) => void
	readonly on: (event: "error", listener: (error: Error) => void) => unknown
	readonly removeListener: (event: "error", listener: (error: Error) => void) => unknown
}

/** A client of its own (never a pooled one), to ask the server to cancel a leased client's backend. */
export interface PgFreshClientLike {
	readonly connect: () => Promise<unknown>
	readonly query: (text: string, values: Array<number>) => Promise<unknown>
	readonly end: () => Promise<void>
}

const rawText = { getTypeParser: () => (value: string): string => value }

const sqlstateLength = 5

const textOf = (error: object, key: string): string => {
	const value: unknown = Reflect.get(error, key)
	return typeof value === "string" ? value : ""
}

/** node-postgres' rejection as a failure: a DatabaseError carries a SQLSTATE; anything else lost the connection. */
const failureOf = (cause: unknown): PgFailure => {
	if (!(cause instanceof Error)) {
		return { tag: "Lost", message: String(cause) }
	}
	const code = textOf(cause, "code")
	if (code.length !== sqlstateLength || code !== code.toUpperCase()) {
		return { tag: "Lost", message: cause.message }
	}
	const severity = textOf(cause, "severity")
	return {
		tag: "Server",
		code,
		constraint: textOf(cause, "constraint"),
		detail: textOf(cause, "detail"),
		hint: textOf(cause, "hint"),
		message: cause.message,
		fatal: severity === "FATAL" || severity === "PANIC"
	}
}

/** An answer's rows as text cells; a NULL cell or a row that is no array breaks the contract: the connection is not trusted. */
const outcomeOf = (result: PgResultLike): PgOutcome => {
	const rows: Array<ReadonlyArray<string>> = []
	for (const row of result.rows) {
		if (!Array.isArray(row)) {
			return { tag: "Failed", failure: { tag: "Lost", message: "node-postgres answered a row that is no array" } }
		}
		const cells: Array<string> = []
		for (const cell of row) {
			if (typeof cell !== "string") {
				return { tag: "Failed", failure: { tag: "Lost", message: "a result cell is NULL" } }
			}
			cells.push(cell)
		}
		rows.push(cells)
	}
	return { tag: "Answered", answer: { command: result.command, rows } }
}

/** One message's frame of a COPY's data: `d`, its length, its bytes. */
const copyData = (chunk: Uint8Array): Uint8Array => {
	const frame = new Uint8Array(5 + chunk.byteLength)
	frame[0] = 0x64
	new DataView(frame.buffer).setUint32(1, chunk.byteLength + 4)
	frame.set(chunk, 5)
	return frame
}

const copyDone = Uint8Array.of(0x63, 0, 0, 0, 4)

/** SQLSTATEs of a server refusing the login's credentials: invalid_password, invalid_authorization_specification. */
const credentialCodes: ReadonlySet<string> = new Set(["28P01", "28000"])

/**
 * The host transport over a node-postgres Pool (pipelined for queries; out of pipeline mode for COPY) and a factory of
 * fresh clients for cancellation. Each lease holds an 'error' listener for its whole lease: a connection lost mid-lease
 * answers every message still owed as Lost (the session reads CommitUnknown or Unavailable by the message's index), and
 * the session's release destroys the client. A client whose connect resolves after the caller's wait was interrupted
 * goes back to the pool, so none is held out of it.
 */
export const sessionFromPgPool = (
	pool: { readonly connect: () => Promise<PgClientLike> },
	fresh: () => PgFreshClientLike,
	deploymentId: string,
	scope: Scope.Scope
): PgCopyTransport => {
	const backends = new WeakMap<PgCopyLease, number>()
	const leaseOf = (client: PgClientLike): PgCopyLease => {
		const owed = new Set<(outcome: PgOutcome) => void>()
		const lost = (error: Error): void => {
			const failure: PgOutcome = { tag: "Failed", failure: { tag: "Lost", message: error.message } }
			for (const settle of owed) {
				settle(failure)
			}
			owed.clear()
		}
		client.on("error", lost)
		const sent = (query: PgQueryLike): Promise<PgOutcome> =>
			new Promise<PgOutcome>((settle) => {
				owed.add(settle)
				client.query(query).then(
					(result) => {
						owed.delete(settle)
						settle(outcomeOf(result))
					},
					(cause: unknown) => {
						owed.delete(settle)
						settle({ tag: "Failed", failure: failureOf(cause) })
					}
				)
			})
		const lease: PgCopyLease = {
			connection: {
				statement: (name, text, params) =>
					sent({
						name,
						text,
						values: params.map((p) => (typeof p === "string" ? p : Buffer.from(p.buffer, p.byteOffset, p.byteLength))),
						rowMode: "array",
						types: rawText
					}),
				utility: (text) => sent({ name: "", text, values: [], rowMode: "array", types: rawText })
			},
			copyIn: (copy, chunks) =>
				new Promise<PgOutcome>((settle) => {
					owed.add(settle)
					const pending = chunks[Symbol.iterator]()
					const state = { command: "", failure: { tag: "Lost", message: "COPY ended without an answer" } as PgFailure, failed: false }
					const pump = (wire: PgWireLike): void => {
						for (let next = pending.next(); next.done !== true; next = pending.next()) {
							if (!wire.stream.write(copyData(next.value))) {
								wire.stream.once("drain", () => pump(wire))
								return
							}
						}
						wire.stream.write(copyDone)
					}
					client.query({
						submit: (wire) => wire.query(copy),
						callback: () => undefined,
						handleCopyInResponse: pump,
						handleCommandComplete: (message) => {
							state.command = message.text
						},
						handleError: (error) => {
							state.failure = failureOf(error)
							state.failed = true
						},
						handleReadyForQuery: () => {
							owed.delete(settle)
							settle(
								state.failed
									? { tag: "Failed", failure: state.failure }
									: { tag: "Answered", answer: { command: state.command, rows: [] } }
							)
						}
					})
				}),
			release: (how) =>
				Effect.sync(() => {
					client.removeListener("error", lost)
					client.release(how === "destroy" ? new Error("grizzle destroyed the client") : false)
				})
		}
		backends.set(lease, Number(Reflect.get(client, "processID")))
		return lease
	}
	const acquire: Effect.Effect<PgCopyLease, { readonly phase: "connect" | "credentials"; readonly detail: string }> =
		Effect.map(
			Effect.tryPromise({
				try: (signal) => {
					const pending = pool.connect()
					signal.addEventListener("abort", () => {
						pending.then(
							(client) => client.release(false),
							() => undefined
						)
					})
					return pending
				},
				catch: (cause) => {
					const failure = failureOf(cause)
					return {
						phase: failure.tag === "Server" && credentialCodes.has(failure.code) ? ("credentials" as const) : ("connect" as const),
						detail: failure.message
					}
				}
			}),
			leaseOf
		)
	const cancel = (lease: PgCopyLease): Effect.Effect<void> =>
		Effect.acquireUseRelease(
			Effect.tryPromise(() => {
				const client = fresh()
				return client.connect().then(() => client)
			}),
			(client) => Effect.promise(() => client.query("SELECT pg_cancel_backend($1)", [backends.get(lease) ?? 0])),
			(client) => Effect.promise(() => client.end())
		).pipe(
			Effect.asVoid,
			Effect.catchCause((cause) => Effect.logWarning("CancelRequestFailed", cause))
		)
	return { acquire, reach: { tag: "Direct", cancel }, deploymentId, scope }
}
