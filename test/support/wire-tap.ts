import { Buffer } from "node:buffer"
import { connect as netConnect } from "node:net"
import { type TLSSocket, connect as tlsConnect } from "node:tls"
import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import {
	Array as Arr,
	Deferred,
	Effect,
	Exit,
	Option,
	type Redacted,
	type Scope,
	String as Str
} from "effect"
import pgDriver from "pg"
import type { ConnectRefusal } from "#adapter/errors/failures.ts"
import { connectionSignIns, type InstallationSignIns } from "#adapter/migrate/session.ts"
import type { Routing } from "#adapter/types/layer.ts"
import { controlTexts } from "#adapter/wire/batch.ts"
import { connectSession, type Session } from "#adapter/wire/session.ts"
import { servedSession } from "#compiler/program/session.ts"
import { pgPin } from "#test/support/env.ts"
import {
	memoryEndpoint,
	memoryTransport,
	type TlsEndpoint,
	tlsMaterial,
	unreachableConnection
} from "#test/support/memory-tls.ts"
import { loginSignIn, migratingConnection } from "#test/support/pg.ts"
import type { BudgetedCluster } from "#test/support/substrate/budget.ts"
import { upTo } from "#test/support/up-to.ts"

/**
 * A protocol tap: a session's connection that a test reads every message of in both directions, counting round trips,
 * Syncs and ReadyForQuery messages on the wire, on grizzle's public path.
 *
 * The tap is an ordinary transport (Tap.transport), which grizzle reaches as it reaches any server: each connection's
 * socket is in memory (test/support/memory-tls.ts), whose server end answers grizzle's SSLRequest and terminates its
 * verify-full TLS with the tap's own CA, which the transport names as `ca`. Behind it the tap opens its own verified TLS
 * to the cluster, SSLRequest then verify-full against the cluster's CA, and carries the plaintext between the two. The
 * first connection whose first message is a startup packet is the session the tap records and gates (Tap.gate, for a
 * tap that carries one session); a connection whose first message is a CancelRequest is counted, and goes to the server
 * as any other; any later session is recorded in a log of its own (Tap.sessions), so a test reads every session a layer
 * opens, a listening one included. Where a layer opens several, a test gates a flight's session by the flight
 * (Tap.flight): the session the next flight of a role runs on, which its first message names, never the order the
 * sessions connected in.
 *
 * A round trip is a turn of the conversation: the client writes after it has read something since its last write.
 * Writes in a row with no read between them, a pipeline, count once. The tap records each write as it arrives and
 * hands it on to the server's TLS, so writes the driver makes in one turn reach the server, and the tap's record,
 * before any answer is read.
 *
 * The gate holds the server's bytes on their way to the session: once a given number of backend messages (of one type,
 * or any) have reached the driver, every later byte waits in the tap until the test releases it, the end of the
 * connection included. The server runs on meanwhile; only what the client has read stops. A message has reached the
 * driver once the tap's TLS write that ends it has completed: the socket is in memory, so a write reaches the driver
 * in the call that makes it, but a TLS socket writes one chunk at a time, and a write made while an earlier one is
 * unfinished waits for it (memory-tls.ts). So the gate counts a message, and holds, only then, and a test can interrupt
 * a call after exactly k answers it has read, with the server having done all it can, and then let the rest through.
 *
 * The sent gate holds the client's bytes on their way to the server, as a network still carrying them would: once held,
 * every byte the recorded session writes waits in the tap, logged as written, until the test releases it, when the
 * server gets it, and the client's end after it if the client ended its connection meanwhile, as an orderly close
 * that follows the data. So a test makes the server read a statement only after something else has reached it, a
 * CancelRequest among them. A cut drops what it holds instead, and ends the tap's connection to the server.
 *
 * An unreachable server fails every connection opened through the tap from then on, a CancelRequest's among them,
 * before its SSLRequest is answered, as a connection to a host the network no longer reaches fails: the request never
 * reaches the server. The connections already open stay.
 *
 * One frontend message: its type byte; the statement it names for Parse, Bind and Close ("" for the unnamed one and for
 * every other type); the SQL text of a Parse or a simple Query, or the data a CopyData carries, as UTF-8 ("" for every
 * other type); and the parameter values a
 * Bind carries, in order, each a text-format value's UTF-8 text, a binary-format value's bytes as `\x` and their hex,
 * or null for SQL NULL (none for every other type). The untyped startup packet is "startup".
 */
export interface FrontendMessage {
	readonly type: string
	readonly name: string
	readonly text: string
	readonly params: ReadonlyArray<string | null>
}

/**
 * One backend message: its type byte, the transaction status of a ReadyForQuery, the SQLSTATE of an ErrorResponse,
 * what a NoticeResponse or an ErrorResponse said, every field's value (saidOf), and the command tag of a
 * CommandComplete, `COPY 15` a COPY's of fifteen rows (each "" for every other type).
 */
interface BackendMessage {
	readonly type: string
	readonly status: string
	readonly sqlstate: string
	readonly said: string
	readonly tag: string
}

/**
 * What the session connection carried, in order: each write the driver made, with the messages it held, and each
 * message the server sent.
 */
type WireEvent =
	| { readonly side: "frontend"; readonly messages: ReadonlyArray<FrontendMessage> }
	| { readonly side: "backend"; readonly message: BackendMessage }

/**
 * A NotificationResponse a session received, the protocol's message `A`: the channel it came on and its payload, as
 * the server sent them, unparsed (live/notify.ts parses a fan-out channel's payload into its Notification).
 */
interface NotificationResponse {
	readonly channel: string
	readonly payload: string
}

/** The traffic between two marks. */
export interface WireWindow {
	readonly events: ReadonlyArray<WireEvent>
	/** The driver's writes. */
	readonly writes: number
	readonly roundTrips: number
	readonly frontend: ReadonlyArray<FrontendMessage>
	readonly backend: ReadonlyArray<BackendMessage>
}

/**
 * The rows the COPYs of `window` copied, as the server counted them: the sum of every `COPY n` command tag its
 * CommandCompletes carry.
 */
export const copiedRows = (window: WireWindow): number =>
	Arr.reduce(window.backend, 0, (sum, message) =>
		message.type === "C" && Str.startsWith("COPY ")(message.tag)
			? sum + Number(Str.slice(5)(message.tag))
			: sum
	)

export const backendCount = (window: WireWindow, type: string): number =>
	Arr.filter(window.backend, (message) => message.type === type).length

/**
 * The queries the client sent in the window, each of which the server answers with one ReadyForQuery: a statement's
 * Sync, which ends its extended query, and a transaction control's simple Query (adapter/wire/session.ts WireQuery).
 */
export const queriesSent = (window: WireWindow): number =>
	Arr.filter(window.frontend, (message) => message.type === "S" || message.type === "Q").length

const windowOf = (events: ReadonlyArray<WireEvent>): WireWindow => {
	let roundTrips = 0
	let readSinceWrite = true
	const frontend: Array<FrontendMessage> = []
	const backend: Array<BackendMessage> = []
	for (const event of events) {
		if (event.side === "frontend") {
			if (readSinceWrite) {
				roundTrips++
			}
			readSinceWrite = false
			appendAll(frontend, event.messages)
		} else {
			readSinceWrite = true
			backend.push(event.message)
		}
	}
	return {
		events,
		writes: Arr.filter(events, (event) => event.side === "frontend").length,
		roundTrips,
		frontend,
		backend
	}
}

/**
 * The window's round trips, each a window of its own: a write of the driver, every write after it before the server
 * answers, and the answers until the driver writes again (WireWindow roundTrips).
 */
export const flightsOf = (window: WireWindow): ReadonlyArray<WireWindow> => {
	const flights: Array<Array<WireEvent>> = []
	let readSinceWrite = true
	for (const event of window.events) {
		if (event.side === "frontend" && readSinceWrite) {
			flights.push([])
		}
		readSinceWrite = event.side === "backend"
		flights.at(-1)?.push(event)
	}
	return Arr.map(flights, windowOf)
}

/** One window of `flights`, each a round trip of one window (flightsOf), in order: what they wrote and read together. */
export const joinedFlights = (flights: ReadonlyArray<WireWindow>): WireWindow =>
	windowOf(Arr.flatMap(flights, (flight) => flight.events))

/** The C string at `offset` of `body`. */
const cString = (body: Buffer, offset: number): string => {
	const end = body.indexOf(0, offset)
	return body.toString("utf8", offset, end < 0 ? body.length : end)
}

/** An ErrorResponse's SQLSTATE: the value of its field `C`, among its fields, each a type byte and a C string. */
const errorCode = (body: Buffer): string => {
	let offset = 0
	while (offset < body.length && body[offset] !== 0) {
		const field = String.fromCharCode(body[offset] ?? 0)
		const value = cString(body, offset + 1)
		if (field === "C") {
			return value
		}
		offset += Buffer.byteLength(value) + 2
	}
	return ""
}

/** The statement a frontend message names: Parse's own name, Bind's after its portal, Close's after its target byte. */
const statementName = (type: string, body: Buffer): string => {
	if (type === "P") {
		return cString(body, 0)
	}
	if (type === "B") {
		return cString(body, body.indexOf(0) + 1)
	}
	if (type === "C" && body[0] === 0x53) {
		return cString(body, 1)
	}
	return ""
}

/**
 * The parameter values a Bind carries (FrontendMessage params): after its portal and statement names, its format codes
 * (none for all text, one for all, or one for each), then each value's length, -1 for NULL, and its bytes.
 */
const bindParams = (type: string, body: Buffer): ReadonlyArray<string | null> => {
	if (type !== "B") {
		return []
	}
	let offset = body.indexOf(0, body.indexOf(0) + 1) + 1
	const formatCount = body.readInt16BE(offset)
	offset += 2
	const formats = upTo(formatCount, (k) => body.readInt16BE(offset + 2 * k))
	offset += 2 * formatCount
	const count = body.readInt16BE(offset)
	offset += 2
	const values: Array<string | null> = []
	for (let k = 0; k < count; k++) {
		const length = body.readInt32BE(offset)
		offset += 4
		if (length < 0) {
			values.push(null)
			continue
		}
		const bytes = body.subarray(offset, offset + length)
		offset += length
		const format = formats.length === 1 ? formats[0] : formats[k]
		values.push(format === 1 ? `\\x${bytes.toString("hex")}` : bytes.toString("utf8"))
	}
	return values
}

/**
 * What a session's startup packet asked: the role it logs in as, and whether it is a replication connection, its
 * `replication` parameter `database`, a walsender of the database that takes simple queries alone.
 */
interface Startup {
	readonly user: string
	readonly replication: boolean
}

/** What a startup packet asks (Startup): after its protocol version, its parameters as name and value C strings. */
const startupOf = (body: Buffer): Startup => {
	const parameters = new Map<string, string>()
	let offset = 4
	while (offset < body.length && body[offset] !== 0) {
		const name = cString(body, offset)
		offset += Buffer.byteLength(name) + 1
		const value = cString(body, offset)
		offset += Buffer.byteLength(value) + 1
		parameters.set(name, value)
	}
	return {
		user: parameters.get("user") ?? "",
		replication: parameters.get("replication") === "database"
	}
}

/** The SQL a frontend message carries: a simple Query's text, or a Parse's after its name. */
const statementText = (type: string, body: Buffer): string => {
	if (type === "Q") {
		return cString(body, 0)
	}
	if (type === "P") {
		return cString(body, body.indexOf(0) + 1)
	}
	if (type === "d") {
		return body.toString("utf8")
	}
	return ""
}

/**
 * What a NoticeResponse or an ErrorResponse said (BackendMessage said): every field's value, its message, detail,
 * context and the statement it quotes among them, joined by newlines; "" for every other type.
 */
const saidOf = (type: string, body: Buffer): string => {
	if (type !== "N" && type !== "E") {
		return ""
	}
	const values: Array<string> = []
	let offset = 0
	while (offset < body.length && body[offset] !== 0) {
		const value = cString(body, offset + 1)
		values.push(value)
		offset += Buffer.byteLength(value) + 2
	}
	return Arr.join(values, "\n")
}

/** The simple Query texts of a window, in order: the BEGIN, COMMIT and ROLLBACK a flight frames its statements with. */
const queryTexts = (window: WireWindow): ReadonlyArray<string> =>
	Arr.map(
		Arr.filter(window.frontend, (message) => message.type === "Q"),
		(message) => message.text
	)

/** The isolation levels a transaction's BEGIN may name, as its words spell them. */
const isolationLevels = [
	"SERIALIZABLE",
	"REPEATABLE READ",
	"READ COMMITTED",
	"READ UNCOMMITTED"
] as const

/**
 * A flight's transaction as its simple Query texts state it: the isolation level its BEGIN names, or none; whether it
 * is READ ONLY; whether it is DEFERRABLE (NOT DEFERRABLE and none stated are not); and whether it ends with COMMIT or
 * ROLLBACK. Two spellings of one transaction read as one frame
 * (BEGIN or START TRANSACTION, modes in any order, comma or space between them, COMMIT or END, ROLLBACK or ABORT), so a
 * property asserts the transaction a call runs in, never the text that opens it.
 */
type TransactionFrame =
	| {
			readonly kind: "framed"
			readonly isolation: (typeof isolationLevels)[number] | "unstated"
			readonly access: "read only" | "read write"
			readonly deferrable: boolean
			readonly end: "commit" | "rollback"
	  }
	| { readonly kind: "unframed"; readonly texts: ReadonlyArray<string> }

/** A text's words, upper case, with no punctuation between them. */
const wordsOf = (text: string): ReadonlyArray<string> =>
	Arr.filter(
		Str.split(Str.toUpperCase(Str.replaceAll(";", " ")(Str.replaceAll(",", " ")(text))), " "),
		Str.isNonEmpty
	)

/** Whether `words` hold `phrase` as consecutive words. */
const holds = (words: ReadonlyArray<string>, phrase: string): boolean => {
	const wanted = Str.split(phrase, " ")
	return Arr.some(
		upTo(words.length, (i) => i),
		(start) => Arr.every(wanted, (word, k) => words[start + k] === word)
	)
}

/**
 * The frame of a window's flight, the structural reader of a flight's transaction: its BEGIN's modes and its end, or
 * `unframed` with its texts when the window holds no BEGIN and end alone.
 */
export const frameOf = (window: WireWindow): TransactionFrame => {
	const texts = queryTexts(window)
	const unframed: TransactionFrame = { kind: "unframed", texts }
	if (texts.length !== 2) {
		return unframed
	}
	const begin = wordsOf(texts[0] ?? "")
	const ending = wordsOf(texts[1] ?? "")[0]
	const opens = begin[0] === "BEGIN" || (begin[0] === "START" && begin[1] === "TRANSACTION")
	const end =
		ending === "COMMIT" || ending === "END"
			? "commit"
			: ending === "ROLLBACK" || ending === "ABORT"
				? "rollback"
				: undefined
	if (!opens || end === undefined) {
		return unframed
	}
	return {
		kind: "framed",
		isolation: Option.getOrElse(
			Arr.findFirst(isolationLevels, (level) => holds(begin, `ISOLATION LEVEL ${level}`)),
			(): "unstated" => "unstated"
		),
		access: holds(begin, "READ ONLY") ? "read only" : "read write",
		deferrable: holds(begin, "DEFERRABLE") && !holds(begin, "NOT DEFERRABLE"),
		end
	}
}

/**
 * A query PostgreSQL refused: the SQLSTATE of its ErrorResponse, its SQL text, and whether the refusal is a deferred
 * constraint's, the query a transaction's COMMIT (or END) or a SET CONSTRAINTS ... IMMEDIATE, at either of which
 * PostgreSQL runs the deferred checks the transaction holds, the latter those of the constraints it names
 * (adapter/wire/batch.ts Immediate), where every other query's refusal is its own statement's.
 */
interface QueryRefusal {
	readonly sqlstate: string
	readonly text: string
	readonly deferred: boolean
}

/**
 * The first query PostgreSQL refused in `flight`, a window of a session whose traffic before it is `before`; none where
 * it refused none. The flight's queries are its Syncs' extended queries and its simple Queries, in order (queriesSent),
 * each answered by one ReadyForQuery, so an ErrorResponse is the answer of the query whose ReadyForQuery is the first
 * after it. A simple Query's text is its own; an extended query's is its Bind's statement's, the text of the Parse that
 * named the statement last, in the flight before the Bind or in `before`, a named statement being parsed once in a
 * session and bound by its name after; else its own Parse's.
 */
export const flightRefusal = (flight: WireWindow, before: WireWindow): QueryRefusal | undefined => {
	const parsed = new Map<string, string>()
	for (const message of before.frontend) {
		if (message.type === "P") {
			parsed.set(message.name, message.text)
		}
	}
	const texts: Array<string> = []
	let text = ""
	for (const message of flight.frontend) {
		if (message.type === "P") {
			parsed.set(message.name, message.text)
			text = message.text
		} else if (message.type === "B") {
			text = parsed.get(message.name) ?? ""
		} else if (message.type === "S") {
			texts.push(text)
			text = ""
		} else if (message.type === "Q") {
			texts.push(message.text)
			text = ""
		}
	}
	let answered = 0
	for (const message of flight.backend) {
		if (message.type === "Z") {
			answered++
		} else if (message.type === "E") {
			const refused = texts[answered] ?? ""
			const words = wordsOf(refused)
			return {
				sqlstate: message.sqlstate,
				text: refused,
				deferred:
					words[0] === "COMMIT" ||
					words[0] === "END" ||
					(words[0] === "SET" && words[1] === "CONSTRAINTS" && words.at(-1) === "IMMEDIATE")
			}
		}
	}
	return undefined
}

/**
 * Splits a byte stream into protocol messages: `untyped` length-prefixed ones first (the startup packet), then typed
 * ones. A message split across chunks completes with the chunk that ends it.
 */
const framer = (untyped: boolean, onMessage: (type: string, body: Buffer) => void) => {
	let pending = Buffer.alloc(0)
	let first = untyped
	return (chunk: Uint8Array): void => {
		pending = Buffer.concat([pending, chunk])
		for (;;) {
			const header = first ? 4 : 5
			if (pending.length < header) {
				return
			}
			const length = pending.readInt32BE(first ? 0 : 1)
			const total = first ? length : length + 1
			if (pending.length < total) {
				return
			}
			const type = first ? "startup" : String.fromCharCode(pending[0] ?? 0)
			onMessage(type, pending.subarray(header, total))
			pending = pending.subarray(total)
			first = false
		}
	}
}

/**
 * Hands the driver `bytes`, or null for the end of the connection, and calls `written` once bytes have reached it:
 * when the TLS write carrying them has completed. Bytes the connection's end overtakes never reach it, and `written`
 * is never called for them.
 */
type Push = (bytes: Buffer | null, written: () => void) => void

/** What carries the server's bytes to the driver: straight through, or through a gate. */
interface Carrier {
	readonly data: (chunk: Buffer, push: Push) => void
	readonly end: (push: Push) => void
}

const nothingWaits = (): void => undefined

const straight: Carrier = {
	data: (chunk, push) => {
		push(chunk, nothingWaits)
	},
	end: (push) => {
		push(null, nothingWaits)
	}
}

/** The backend messages a gate counts: every one, or those of one type (its message code, such as "Z"). */
type Counted = { readonly kind: "any" } | { readonly kind: "type"; readonly type: string }

/** The gate on the server's bytes to one session (see the header). */
interface Gate {
	/**
	 * Lets `count` more backend messages reach the driver, of any type or of the one type given, and holds every byte
	 * after the last of them until `release`. A count of 0 holds at once.
	 */
	readonly hold: (count: number, of: Counted) => void
	/** Resolves once the gate holds and every byte it let through has reached the driver. */
	readonly holding: Effect.Effect<void>
	/** Resolves once every byte the gate has let through has reached the driver, at once when nothing is on its way. */
	readonly settled: Effect.Effect<void>
	/** Hands the driver every byte held, and every later one as it arrives. */
	readonly release: () => void
	/**
	 * How many backend messages of a type (its message code, such as "Z") have reached the driver whole, each counted
	 * once the write that ends it has completed: the driver reads a write's bytes in the call that hands them over, so it
	 * has read every one counted.
	 */
	readonly delivered: (type: string) => number
}

/**
 * What a flight's gate does with the server's bytes to the flight's session: lets them all through, `through`, the
 * flight only read; or holds every byte after the first `count` backend messages, of any type or of the one type given,
 * `after` (Gate.hold).
 */
type FlightHold =
	| { readonly kind: "through" }
	| { readonly kind: "after"; readonly count: number; readonly of: Counted }

/**
 * The gate on one flight's session (Tap.flight): the session the next flight of a role runs on, named by the flight's
 * first message, whichever session that is.
 */
interface FlightGate {
	/**
	 * Resolves once the flight's session is named and, for a flight held `after` its count, its gate holds with every
	 * byte it let through at the driver.
	 */
	readonly holding: Effect.Effect<void>
	/** The flight's session's traffic from the flight's first message to now, once the flight has named its session. */
	readonly window: Effect.Effect<WireWindow>
	/**
	 * Hands the flight's session every byte its gate held and every later one as it arrives; a flight that has not named
	 * its session yet names none.
	 */
	readonly release: () => void
}

/** The gate on the recorded session's bytes to the server (see the header). */
interface SentGate {
	/** Holds every byte the session writes from now on, until `release` or `cut`. */
	readonly hold: () => void
	/** Resolves once the gate holds a byte the session wrote. */
	readonly holding: Effect.Effect<void>
	/**
	 * Hands the server every byte held, then the session's end if it came meanwhile, and every later byte as it
	 * arrives.
	 */
	readonly release: () => void
	/** Drops every byte held and ends the tap's connection to the server: none of them reaches it. */
	readonly cut: () => void
}

/** Where the bytes the recorded session writes go: straight to the server, or held, with the session's end once it came. */
type SentState =
	| { readonly kind: "through" }
	| { readonly kind: "held"; readonly bytes: Array<Uint8Array>; ended: boolean }

/** The sent gate of the recorded session (SentGate), over the tap's connection to the server once that is open. */
class SentHold implements SentGate {
	#state: SentState = { kind: "through" }
	#server: Upstream | undefined = undefined
	#held = Deferred.makeUnsafe<void>()

	/** The tap's connection to the server this gate hands the session's bytes to. */
	readonly attach = (server: Upstream): void => {
		this.#server = server
	}

	readonly hold = (): void => {
		this.#held = Deferred.makeUnsafe<void>()
		this.#state = { kind: "held", bytes: [], ended: false }
	}

	readonly holding: Effect.Effect<void> = Effect.suspend(() => Deferred.await(this.#held))

	/** The session's bytes, to the server or into the gate. */
	readonly write = (chunk: Uint8Array): void => {
		const state = this.#state
		if (state.kind === "through") {
			this.#server?.write(chunk)
			return
		}
		state.bytes.push(chunk)
		Deferred.doneUnsafe(this.#held, Exit.void)
	}

	/** The session's end: the server's connection ends at once, or once the bytes held before it have reached it. */
	readonly end = (): void => {
		const state = this.#state
		if (state.kind === "through") {
			this.#server?.destroy()
			return
		}
		state.ended = true
	}

	readonly release = (): void => {
		const state = this.#state
		this.#state = { kind: "through" }
		if (state.kind === "through") {
			return
		}
		for (const chunk of state.bytes) {
			this.#server?.write(chunk)
		}
		if (state.ended) {
			this.#server?.end()
		}
	}

	readonly cut = (): void => {
		this.#state = { kind: "through" }
		this.#server?.destroy()
	}
}

/** A frontend message of a flight: a query's or a statement's, never the startup packet, a password or a Terminate. */
const isFlightMessage = (message: FrontendMessage): boolean =>
	message.type !== "startup" && message.type !== "p" && message.type !== "X"

/** A session a flight named: its traffic, its gate, and the place of the flight's first write among its events. */
interface FlightSession {
	readonly log: ReadonlyArray<WireEvent>
	readonly gate: MessageGate
	readonly from: number
}

/** Where a flight stands: waiting for its first message, named by it, or released before or after. */
type FlightState =
	| { readonly kind: "waiting" }
	| { readonly kind: "named"; readonly session: FlightSession }
	| { readonly kind: "released" }

/** A flight the tap gates (Tap.flight): its role, its hold, its state, and the naming its gate waits for. */
interface PendingFlight {
	readonly role: string
	readonly hold: FlightHold
	state: FlightState
	readonly named: Deferred.Deferred<FlightSession>
}

class MessageGate implements Carrier, Gate {
	/** The bytes of a message not yet complete, carried to the next chunk to find where messages end. */
	#partial: Buffer = Buffer.alloc(0)
	#armed: { remaining: number; readonly of: Counted } | undefined = undefined
	/** What the gate holds, null for the end of the connection; undefined while it lets everything through. */
	#held: Array<Buffer | null> | undefined = undefined
	#reached = Deferred.makeUnsafe<void>()
	/** The gate holds, and `reached` waits for every write it let through to complete. */
	#settling = false
	/** The writes the gate let through that have not completed. */
	#unwritten = 0
	/** Who waits for every write the gate let through to complete (settled). */
	readonly #waiting = new Set<() => void>()
	#push: Push = () => undefined
	readonly #delivered = new Map<string, number>()

	readonly delivered = (type: string): number => this.#delivered.get(type) ?? 0

	readonly hold = (count: number, of: Counted): void => {
		this.#reached = Deferred.makeUnsafe<void>()
		this.#settling = false
		if (count > 0) {
			this.#armed = { remaining: count, of }
			return
		}
		this.#armed = undefined
		this.#held ??= []
		this.#settle()
	}

	/** The gate holds: `reached` resolves once every write it let through has completed, at once when none is pending. */
	readonly #settle = (): void => {
		this.#settling = true
		this.#check()
	}

	readonly #check = (): void => {
		if (this.#unwritten > 0) {
			return
		}
		if (this.#settling) {
			this.#settling = false
			Deferred.doneUnsafe(this.#reached, Exit.void)
		}
		const waiting = [...this.#waiting]
		this.#waiting.clear()
		for (const resume of waiting) {
			resume()
		}
	}

	readonly settled: Effect.Effect<void> = Effect.callback<void>((resume) => {
		if (this.#unwritten === 0) {
			resume(Effect.void)
			return
		}
		const done = (): void => {
			resume(Effect.void)
		}
		this.#waiting.add(done)
		return Effect.sync(() => {
			this.#waiting.delete(done)
		})
	})

	/** Lets `bytes` through, counting the messages of `types`, the ones they end, once their write has completed. */
	readonly #send = (bytes: Buffer, types: ReadonlyArray<string>): void => {
		this.#unwritten += 1
		this.#push(bytes, () => {
			this.#unwritten -= 1
			for (const type of types) {
				this.#delivered.set(type, this.delivered(type) + 1)
			}
			this.#check()
		})
	}

	readonly holding: Effect.Effect<void> = Effect.suspend(() => Deferred.await(this.#reached))

	readonly release = (): void => {
		const held = this.#held ?? []
		this.#held = undefined
		this.#armed = undefined
		for (const piece of held) {
			if (piece === null) {
				this.#push(null, nothingWaits)
			} else {
				this.data(piece, this.#push)
			}
		}
	}

	readonly data = (chunk: Buffer, push: Push): void => {
		this.#push = push
		if (this.#held !== undefined) {
			this.#held.push(chunk)
			return
		}
		const carried = this.#partial.length
		const bytes = Buffer.concat([this.#partial, chunk])
		let offset = 0
		/** The type of every whole message the bytes let through end. */
		const ended: Array<string> = []
		/**
		 * Every whole message up to the split, or in the chunk when the gate does not hold, reaches the driver.
		 */
		let split: number | undefined
		while (split === undefined && bytes.length - offset >= 5) {
			const total = bytes.readInt32BE(offset + 1) + 1
			if (bytes.length - offset < total) {
				break
			}
			const type = String.fromCharCode(bytes[offset] ?? 0)
			offset += total
			ended.push(type)
			const armed = this.#armed
			if (armed !== undefined && (armed.of.kind === "any" || armed.of.type === type)) {
				armed.remaining -= 1
				if (armed.remaining === 0) {
					split = offset
				}
			}
		}
		if (split === undefined) {
			this.#partial = bytes.subarray(offset)
			this.#send(chunk, ended)
			return
		}
		this.#partial = Buffer.alloc(0)
		this.#armed = undefined
		const rest = chunk.subarray(split - carried)
		this.#held = rest.length === 0 ? [] : [rest]
		this.#send(chunk.subarray(0, split - carried), ended)
		this.#settle()
	}

	readonly end = (push: Push): void => {
		this.#push = push
		if (this.#held === undefined) {
			push(null, nothingWaits)
		} else {
			this.#held.push(null)
		}
	}
}

/**
 * The tap's own connection to the cluster: what it writes the client's plaintext to, its orderly end after everything
 * written, and its destruction.
 */
interface Upstream {
	readonly write: (chunk: Uint8Array) => void
	readonly end: () => void
	readonly destroy: () => void
}

/**
 * The plaintext of one verified TLS connection to the cluster member on `port`: direct TLS under grizzle's TLS policy,
 * verify-full against the cluster's CA naming the pin's host. Writes made before TLS is up wait for it; `onData` sees every chunk the server sends, `onEnd`
 * its end, and `onClose` the connection's close or failure, after which nothing more arrives.
 */
const upstream = (
	port: number,
	ca: string,
	onData: (chunk: Buffer) => void,
	onEnd: () => void,
	onClose: () => void
): Upstream => {
	let secure: TLSSocket | undefined
	const queued: Array<Uint8Array> = []
	/** The end asked for before TLS was up, made once the queued writes are written. */
	let ending = false
	const raw = netConnect({ host: pgPin.host, port, noDelay: true })
	raw.on("error", onClose)
	raw.once("close", onClose)
	raw.once("connect", () => {
		const socket = tlsConnect({
			socket: raw,
			ca,
			servername: pgPin.host,
			rejectUnauthorized: true,
			ALPNProtocols: ["postgresql"],
			minVersion: "TLSv1.3",
			maxVersion: "TLSv1.3",
			ecdhCurve: "X25519MLKEM768",
			ciphers: "TLS_AES_256_GCM_SHA384:TLS_CHACHA20_POLY1305_SHA256"
		})
		socket.on("data", onData)
		socket.once("end", onEnd)
		socket.once("close", onClose)
		socket.on("error", onClose)
		socket.once("secureConnect", () => {
			secure = socket
			for (const chunk of queued.splice(0)) {
				socket.write(chunk)
			}
			if (ending) {
				socket.end()
			}
		})
	})
	return {
		write: (chunk) => {
			if (secure === undefined) {
				queued.push(chunk)
			} else {
				secure.write(chunk)
			}
		},
		end: () => {
			if (secure === undefined) {
				ending = true
			} else {
				secure.end()
			}
		},
		destroy: () => {
			secure?.destroy()
			raw.destroy()
		}
	}
}

/** The code of a CancelRequest, read from the first message of a connection: its length is 16 and its code 80877102. */
const isCancelRequest = (first: Buffer): boolean =>
	first.length >= 8 && first.readInt32BE(0) === 16 && first.readInt32BE(4) === 80877102

/** The name the tap's server certificate carries, and the transport verifies. */
const tapServername = "grizzle-tap.test"

/**
 * What a router makes of a session's first message, its startup packet: the bytes it sends the server, or the bytes it
 * answers the client with before it ends the connection, the server never reached.
 */
type Routed =
	| { readonly kind: "sent"; readonly bytes: Buffer }
	| { readonly kind: "refused"; readonly answer: Buffer }

/**
 * What stands between a tap's sessions and the cluster: nothing, a session's startup sent as it came (`direct`); or a
 * router of PlanetScale's kind (`branch`), which reads the startup user as `<role>.<branch>`, sends the server the
 * startup naming the role alone, and refuses any other user with its FATAL 28000 "invalid user format", as PlanetScale's
 * proxy does (https://planetscale.com/docs/postgres/connecting/roles). `routing` is how a session must name its role for
 * it, which the tap's transport states.
 */
interface Router {
	readonly routing: Routing
	readonly route: (startup: Buffer) => Routed
}

const directRouter: Router = {
	routing: { kind: "direct" },
	route: (startup) => ({ kind: "sent", bytes: startup })
}

/**
 * How a router ends a session whose link to the server broke (Tap.sever): with a report of `code` at `severity`, as
 * PlanetScale's proxy answers 08006 "no primary available" in a failover; or with no word, its connection cut.
 */
export type Severance =
	| {
			readonly kind: "report"
			readonly severity: "FATAL" | "ERROR"
			readonly code: string
			readonly message: string
	  }
	| { readonly kind: "cut" }

/** A C string's bytes, its NUL after it. */
const cStringBytes = (text: string): Buffer =>
	Buffer.concat([Buffer.from(text, "utf8"), Buffer.of(0)])

/** An ErrorResponse of severity FATAL with `code` and `message`, as a server ends a startup it refuses. */
const fatalResponse = (code: string, message: string): Buffer =>
	errorResponse("FATAL", code, message)

/** An ErrorResponse of `severity` with `code` and `message`. */
const errorResponse = (severity: "FATAL" | "ERROR", code: string, message: string): Buffer => {
	const fields = Buffer.concat([
		...Arr.flatMap(
			[
				["S", severity],
				["V", severity],
				["C", code],
				["M", message]
			] as const,
			([field, value]) => [Buffer.from(field, "latin1"), cStringBytes(value)]
		),
		Buffer.of(0)
	])
	const length = Buffer.alloc(4)
	length.writeInt32BE(fields.length + 4)
	return Buffer.concat([Buffer.from("E", "latin1"), length, fields])
}

/**
 * A router to `branch` (Router): the startup packet, whole in the first message as the driver writes it, its parameters
 * read, its `user` stripped of `.<branch>` and the packet sent again at its new length, anything after it as it came.
 */
const branchRouter = (branch: string): Router => ({
	routing: { kind: "branch", branch },
	route: (first) => {
		const length = first.readInt32BE(0)
		if (length > first.length) {
			throw new Error("the branch router reads a startup packet whole in its first message")
		}
		const parameters: Array<readonly [string, string]> = []
		let offset = 8
		while (offset < length && first[offset] !== 0) {
			const name = cString(first, offset)
			offset += Buffer.byteLength(name) + 1
			const value = cString(first, offset)
			offset += Buffer.byteLength(value) + 1
			parameters.push([name, value])
		}
		const suffix = `.${branch}`
		const user = Arr.findFirst(parameters, ([name]) => name === "user").pipe(
			Option.map(([, value]) => value),
			Option.getOrElse(() => "")
		)
		if (!Str.endsWith(suffix)(user) || user === suffix) {
			return { kind: "refused", answer: fatalResponse("28000", "invalid user format") }
		}
		const role = Str.slice(0, user.length - suffix.length)(user)
		const body = Buffer.concat([
			first.subarray(4, 8),
			...Arr.flatMap(parameters, ([name, value]) => [
				cStringBytes(name),
				cStringBytes(name === "user" ? role : value)
			]),
			Buffer.of(0)
		])
		const head = Buffer.alloc(4)
		head.writeInt32BE(body.length + 4)
		return { kind: "sent", bytes: Buffer.concat([head, body, first.subarray(length)]) }
	}
})

/** The recorder of one session's traffic to the cluster. */
export interface Tap {
	/**
	 * The transport through the tap: its sockets in memory, its CA the tap's own, verified as any server's. The first
	 * session through it is recorded and gated; every CancelRequest through it is counted. Each socket draws one of the
	 * cluster's budget's permits while it lives, as the tap's connection to the cluster lives as long.
	 */
	readonly transport: TlsEndpoint
	/** A mark at the end of the traffic so far. */
	readonly mark: () => number
	/** The traffic since `mark`. */
	readonly since: (mark: number) => WireWindow
	/**
	 * Every session's whole traffic so far, in the order the sessions connected: the gated session first, then each
	 * later session through the transport, which passes straight and is recorded all the same. A CancelRequest's
	 * connection is no session.
	 */
	readonly sessions: () => ReadonlyArray<WireWindow>
	/**
	 * Resolves once `holds` holds of every session's traffic (`sessions`): judged at once, and again after each message
	 * any session sends or receives, so a wait for traffic waits on the traffic itself, never on a timer.
	 */
	readonly until: (holds: (sessions: ReadonlyArray<WireWindow>) => boolean) => Effect.Effect<void>
	/** Every notification (a NotificationResponse) any session received, in the order they arrived. */
	readonly notifications: () => ReadonlyArray<NotificationResponse>
	/** What each session's startup packet asked, in the order of `sessions`: none for one whose packet has not come. */
	readonly startups: () => ReadonlyArray<Startup | undefined>
	/** The connections opened for CancelRequests. */
	readonly cancels: () => number
	/** The CancelRequest connections that have ended: the server read each request and closed it, or it failed. */
	readonly cancelsEnded: () => number
	/**
	 * Holds every later CancelRequest's connection as a proxy that stalls it would: its TLS is up and its request
	 * written, but the request never reaches the server and the connection never ends, until releaseCancels.
	 */
	readonly holdCancels: () => void
	/** Ends every CancelRequest connection holdCancels held, and passes later ones to the server again. */
	readonly releaseCancels: () => void
	/** The gate on the server's bytes to the recorded session, the first: for a tap that carries one session. */
	readonly gate: Gate
	/** The gate on the recorded session's bytes to the server (SentGate). */
	readonly sent: SentGate
	/**
	 * Makes the server unreachable from now on: every later connection through the tap fails before its SSLRequest is
	 * answered, a CancelRequest's among them (see the header).
	 */
	readonly unreachable: () => void
	/**
	 * Ends the recorded session's connection as a router whose link to the server broke ends it: the client gets
	 * `ending`'s bytes, a report (an ErrorResponse) or none (cut), and then its connection's end, every byte the gate held
	 * dropped, and the connection to the server is closed. What the server ran stands.
	 */
	readonly sever: (ending: Severance) => void
	/**
	 * The gate on the session the next flight of `role` runs on, held as `hold` says: the first of the role's sessions,
	 * none a replication connection, to send a flight's message (isFlightMessage) once the gate is made. The flight names
	 * its session as it starts, so a test gates the session its call runs on whichever that is: one a pool connected
	 * after the listener's and the leader's, or a pool's replacement for one it retired. One flight waits at a time.
	 */
	readonly flight: (role: string, hold: FlightHold) => FlightGate
}

export const makeTap = (cluster: BudgetedCluster): Tap => tapThrough(cluster, directRouter)

/**
 * A tap whose router has no server to route to, as PlanetScale's proxy has no primary while its branch fails over: it
 * answers every session's startup with FATAL 08006 "no primary available", the server never reached.
 */
export const failoverTap = (cluster: BudgetedCluster): Tap =>
	tapThrough(cluster, {
		routing: { kind: "direct" },
		route: () => ({ kind: "refused", answer: fatalResponse("08006", "no primary available") })
	})

/**
 * A tap whose sessions reach the cluster through a router of PlanetScale's kind to `branch` (branchRouter): its
 * transport routes each session to the branch, `<role>.<branch>` its startup user, which the tap records as sent
 * (Tap.startups), and the server reads the role alone.
 */
export const branchTap = (cluster: BudgetedCluster, branch: string): Tap =>
	tapThrough(cluster, branchRouter(branch))

/** A tap of the cluster's traffic, each session's startup routed by `router`. */
const tapThrough = (cluster: BudgetedCluster, router: Router): Tap => {
	const material = tlsMaterial(tapServername)
	const events: Array<WireEvent> = []
	/** Every session's traffic, in the order the sessions connected, the gated one's `events` first. */
	const logs: Array<Array<WireEvent>> = []
	/** Every notification any session received, in the order they arrived. */
	const notifications: Array<NotificationResponse> = []
	/** What each session's startup packet asked, by its place among the logs, once it came. */
	const startups: Array<Startup | undefined> = []
	const gate = new MessageGate()
	const sent = new SentHold()
	/** Whether the server is reachable: a new connection goes to it, or fails unanswered (unreachableConnection). */
	let reachable = true
	/** The flight waiting for its first message, none when every flight made has named its session or been released. */
	let waiting: PendingFlight | undefined = undefined
	/** The waits of `until` whose traffic has not come yet, each judged again after every message recorded. */
	const awaited: Array<{
		readonly holds: (sessions: ReadonlyArray<WireWindow>) => boolean
		readonly done: Deferred.Deferred<void>
	}> = []
	/** Ends every wait of `until` whose traffic has come. */
	const judge = (): void => {
		if (awaited.length === 0) {
			return
		}
		const sessions = Arr.map(logs, (log) => windowOf(log))
		for (const wait of awaited.splice(0)) {
			if (wait.holds(sessions)) {
				Deferred.doneUnsafe(wait.done, Exit.void)
			} else {
				awaited.push(wait)
			}
		}
	}
	let recording = false
	/** The recorded session's two ends, once it connected: the client's TLS socket and its connection to the server. */
	let recordedEnds:
		| { readonly client: TLSSocket; readonly server: Pick<Upstream, "destroy"> }
		| undefined = undefined
	let cancels = 0
	let ended = 0
	/** The CancelRequest connections held unanswered since holdCancels, until releaseCancels ends them. */
	const heldCancels: Array<TLSSocket> = []
	let holdingCancels = false
	/**
	 * One connection, its TLS terminated: once its first message says what it is, its plaintext goes to the cluster,
	 * the first session's recorded and gated, and the server's back to it; either side's end ends the other.
	 */
	const serve = (secure: TLSSocket): void => {
		secure.once("data", (first: Buffer) => {
			const cancel = isCancelRequest(first)
			const routed: Routed = cancel ? { kind: "sent", bytes: first } : router.route(first)
			const recorded = !cancel && !recording
			if (recorded) {
				recording = true
			}
			/** Where this connection's traffic is recorded: the gated session's events, a later session's own, or none. */
			const log: Array<WireEvent> | undefined = cancel ? undefined : recorded ? events : []
			/** This session's place among the logs, none for a CancelRequest's connection. */
			const at = log === undefined ? undefined : logs.length
			if (log !== undefined) {
				logs.push(log)
				startups.push(undefined)
			}
			if (cancel) {
				cancels++
				secure.once("close", () => {
					ended++
				})
				if (holdingCancels) {
					heldCancels.push(secure)
					judge()
					return
				}
			}
			let closed = false
			const push: Push = (bytes, written) => {
				if (closed || !secure.writable) {
					return
				}
				if (bytes === null) {
					closed = true
					secure.end()
					return
				}
				secure.write(bytes, (error) => {
					if (error === undefined || error === null) {
						written()
					}
				})
			}
			/** This connection's own gate: the recorded session's is the tap's, a later session's its own. */
			const sessionGate: MessageGate | undefined = cancel
				? undefined
				: recorded
					? gate
					: new MessageGate()
			const carrier: Carrier = sessionGate ?? straight
			let written: Array<FrontendMessage> = []
			const frontend = framer(true, (type, body) => {
				if (type === "startup" && at !== undefined) {
					startups[at] = startupOf(body)
				}
				written.push({
					type,
					name: statementName(type, body),
					text: statementText(type, body),
					params: bindParams(type, body)
				})
			})
			const backend = framer(false, (type, body) => {
				log?.push({
					side: "backend",
					message: {
						type,
						status: type === "Z" ? cString(body, 0) : "",
						sqlstate: type === "E" ? errorCode(body) : "",
						said: saidOf(type, body),
						tag: type === "C" ? cString(body, 0) : ""
					}
				})
				judge()
				if (type === "A") {
					const channel = cString(body, 4)
					notifications.push({ channel, payload: cString(body, body.indexOf(0, 4) + 1) })
				}
			})
			const server = upstream(
				cluster.port,
				cluster.tls.ca,
				(chunk) => {
					backend(chunk)
					carrier.data(chunk, push)
				},
				() => {
					carrier.end(push)
				},
				() => {
					carrier.end(push)
				}
			)
			/** Where this connection's bytes go: the recorded session's through the sent gate, any other's straight. */
			const outbound: Pick<Upstream, "write" | "destroy"> = recorded
				? { write: sent.write, destroy: sent.end }
				: server
			if (recorded) {
				recordedEnds = { client: secure, server }
				sent.attach(server)
			}
			/** Records the client's `chunk`, as sent, and names a flight's session where it starts one. */
			const record = (chunk: Buffer): void => {
				if (log === undefined) {
					return
				}
				written = []
				frontend(chunk)
				log.push({ side: "frontend", messages: written })
				judge()
				const startup = at === undefined ? undefined : startups[at]
				const flight = waiting
				if (
					flight !== undefined &&
					sessionGate !== undefined &&
					startup !== undefined &&
					startup.user === flight.role &&
					!startup.replication &&
					Arr.some(written, isFlightMessage)
				) {
					waiting = undefined
					const session: FlightSession = { log, gate: sessionGate, from: log.length - 1 }
					flight.state = { kind: "named", session }
					if (flight.hold.kind === "after") {
						sessionGate.hold(flight.hold.count, flight.hold.of)
					}
					Deferred.doneUnsafe(flight.named, Exit.succeed(session))
				}
			}
			const forward = (chunk: Buffer): void => {
				record(chunk)
				outbound.write(chunk)
			}
			record(first)
			if (routed.kind === "refused") {
				outbound.destroy()
				secure.end(routed.answer)
				return
			}
			outbound.write(routed.bytes)
			secure.on("data", forward)
			secure.once("close", outbound.destroy)
			secure.on("error", outbound.destroy)
		})
	}
	/** A new connection to the server through the tap, answered as `serve` answers it. */
	const endpoint = memoryEndpoint(material, serve)
	return {
		transport: cluster.budget.transport(
			{
				...memoryTransport(material, () => (reachable ? endpoint() : unreachableConnection())),
				routing: router.routing
			},
			"a tapped session"
		),
		mark: () => events.length,
		since: (mark) => windowOf(events.slice(mark)),
		sessions: () => Arr.map(logs, (log) => windowOf(log)),
		until: (holds) =>
			Effect.suspend(() => {
				const done = Deferred.makeUnsafe<void>()
				awaited.push({ holds, done })
				judge()
				return Deferred.await(done)
			}),
		notifications: () => [...notifications],
		startups: () => [...startups],
		cancels: () => cancels,
		cancelsEnded: () => ended,
		holdCancels: () => {
			holdingCancels = true
		},
		releaseCancels: () => {
			holdingCancels = false
			for (const socket of heldCancels.splice(0)) {
				socket.destroy()
			}
		},
		gate,
		sent,
		sever: (ending) => {
			if (recordedEnds === undefined) {
				throw new Error("the tap severs a recorded session only once it connected")
			}
			recordedEnds.server.destroy()
			switch (ending.kind) {
				case "cut":
					recordedEnds.client.end()
					return
				case "report":
					recordedEnds.client.end(errorResponse(ending.severity, ending.code, ending.message))
					return
			}
		},
		unreachable: () => {
			reachable = false
		},
		flight: (role, hold) => {
			if (waiting !== undefined) {
				throw new Error(`a flight of ${waiting.role} still waits for its first message`)
			}
			const flight: PendingFlight = {
				role,
				hold,
				state: { kind: "waiting" },
				named: Deferred.makeUnsafe<FlightSession>()
			}
			waiting = flight
			return {
				holding: flight.named.pipe(
					Deferred.await,
					Effect.flatMap((session) => (hold.kind === "after" ? session.gate.holding : Effect.void))
				),
				window: flight.named.pipe(
					Deferred.await,
					Effect.map((session) => windowOf(session.log.slice(session.from)))
				),
				release: () => {
					const state = flight.state
					flight.state = { kind: "released" }
					if (waiting === flight) {
						waiting = undefined
					}
					if (state.kind === "named") {
						state.session.gate.release()
					}
				}
			}
		}
	}
}

interface TapOptions {
	/** The cluster the session reaches, whose CA the tap's own TLS to it verifies, and whose budget it draws from. */
	readonly cluster: BudgetedCluster
	readonly database: string
	readonly role: string
	readonly password: Redacted.Redacted
}

/**
 * A tapped session: the one session its tap carries, gated by the tap's gates; and the sign-ins of an installation
 * migrated over it (adapter/migrate/session.ts InstallationSignIns), every login by its password (pg.ts loginSignIn),
 * whose copying session goes through the same tap, recorded in its log of later sessions (Tap.sessions).
 */
export interface Tapped extends Omit<Tap, "transport" | "flight" | "until"> {
	readonly session: Session
	readonly signIns: InstallationSignIns
}

/** An adapter session to the cluster through a tap that records its traffic, closed with the scope. */
export const tappedSession = (
	options: TapOptions
): Effect.Effect<Tapped, ConnectRefusal, Scope.Scope> =>
	Effect.suspend(() => tappedThrough(options, makeTap(options.cluster)))

/**
 * An adapter session to the cluster through a tap whose router routes it to `branch` (branchTap), as PlanetScale's
 * routes a session to a branch, its migration's copying session through the same router; closed with the scope.
 */
export const branchTappedSession = (
	options: TapOptions,
	branch: string
): Effect.Effect<Tapped, ConnectRefusal, Scope.Scope> =>
	Effect.suspend(() => tappedThrough(options, branchTap(options.cluster, branch)))

/** An adapter session through `tap`, and the sign-ins of an installation migrated over it (Tapped). */
const tappedThrough = (
	options: TapOptions,
	tap: Tap
): Effect.Effect<Tapped, ConnectRefusal, Scope.Scope> =>
	Effect.suspend(() => {
		const connection = migratingConnection(
			{
				driver: pgDriver,
				transport: {
					...tap.transport,
					credential: { kind: "password", password: () => Effect.succeed(options.password) }
				},
				database: options.database,
				roleSpace: { kind: "stems" }
			},
			options.role,
			loginSignIn(options.cluster)
		)
		return Effect.map(
			connectSession({ ...connection, controls: controlTexts(servedSession) }),
			(session) => ({
				session,
				signIns: connectionSignIns(connection),
				mark: tap.mark,
				since: tap.since,
				sessions: tap.sessions,
				notifications: tap.notifications,
				startups: tap.startups,
				cancels: tap.cancels,
				cancelsEnded: tap.cancelsEnded,
				holdCancels: tap.holdCancels,
				releaseCancels: tap.releaseCancels,
				gate: tap.gate,
				sent: tap.sent,
				unreachable: tap.unreachable,
				sever: tap.sever
			})
		)
	})
