/** What the properties of flight-bound.test.ts read: its spaces, models and helpers. */

import { Buffer } from "node:buffer"
import { createServer, type Server, Socket } from "node:net"
import { TLSSocket } from "node:tls"
import { assert, defined } from "@bjornpagen/testing/assert"
import {
	array,
	bytes,
	codePoint,
	constant,
	element,
	type Gen,
	int,
	string,
	weighted,
	steeredAtList
} from "@bjornpagen/testing/gen"
import { Array as Arr, Cause, Effect, Exit, Option, Result, type Scope } from "effect"
import pgDriver from "pg"
import type { BatchFailure, ConnectRefusal, InputTooLarge } from "#adapter/errors/failures.ts"
import {
	type ApartFailure,
	type BatchStatement,
	type FlightFailure,
	nothingImmediate,
	oneShotStatement,
	type PreparedStatement,
	preparedStatement,
	runAlongside,
	runApart,
	runTransaction,
	type Transaction,
	type Uncommitting,
	writeFrame,
	controlTexts,
	unbounded
} from "#adapter/wire/batch.ts"
import {
	connectSession,
	ofControl,
	type Session,
	type TxControl,
	unsettled
} from "#adapter/wire/session.ts"
import { prepared } from "#compiler/core/prepared.ts"
import type { Param } from "#compiler/core/wire.ts"
import { servedSession } from "#compiler/program/session.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import { framedNow, testTransactionTimeout } from "#test/support/deadline.ts"
import { flightPrologue } from "#test/support/flight/model.ts"
import { scriptedSecret } from "#test/support/flight/scripted.ts"
import { type TlsEndpoint, tlsMaterial } from "#test/support/memory-tls.ts"
import { noPassword } from "#test/support/pg.ts"
import { parsedConnection } from "#test/support/pg.ts"
import { testSql } from "#test/support/sql.ts"
import { paramBinary, paramText } from "#test/support/wire.ts"

const frame = (type: string, body: Uint8Array): Buffer => {
	const out = Buffer.alloc(5 + body.length)
	out.write(type, 0, "latin1")
	out.writeInt32BE(4 + body.length, 1)
	out.set(body, 5)
	return out
}

const int32 = (n: number): Buffer => {
	const out = Buffer.alloc(4)
	out.writeInt32BE(n)
	return out
}

const nothing = Object.freeze(new Uint8Array(0))
const authenticationOk = frame("R", int32(0))
const backendKeyData = frame("K", Buffer.concat([int32(1), int32(7)]))
const parseComplete = frame("1", nothing)
const bindComplete = frame("2", nothing)
const closeComplete = frame("3", nothing)
const noData = frame("n", nothing)
const commandComplete = (tag: string): Buffer => frame("C", Buffer.from(`${tag}\0`, "latin1"))
const readyForQuery = (open: boolean): Buffer => frame("Z", Buffer.from(open ? "T" : "I", "latin1"))

/**
 * One frontend message the server read past the startup: its type, its bytes on the wire, the text of a Query or of a
 * Parse, the statement's, and the name of the statement a Parse prepares or a Bind binds, empty for the unnamed one.
 */
interface Read {
	readonly type: string
	readonly bytes: number
	readonly text: string
	readonly name: string
}

/** The text a Query or a Parse carries, a Parse's after its statement's name; none for every other message. */
const messageText = (type: string, body: Buffer): string => {
	if (type === "Q") {
		return body.toString("utf8", 0, body.length - 1)
	}
	if (type !== "P") {
		return ""
	}
	const name = body.indexOf(0)
	return body.toString("utf8", name + 1, body.indexOf(0, name + 1))
}

/**
 * The name of the statement a Parse prepares, its first field, or a Bind binds, its second after the portal's; empty
 * for every other message.
 */
const messageName = (type: string, body: Buffer): string => {
	if (type === "P") {
		return body.toString("latin1", 0, body.indexOf(0))
	}
	if (type !== "B") {
		return ""
	}
	const portal = body.indexOf(0)
	return body.toString("latin1", portal + 1, body.indexOf(0, portal + 1))
}

/**
 * When the server breaks the connection: never; once it has read a COMMIT whole, which it then runs and never answers,
 * from its end; or, from the client's, as it answers a BEGIN, by shutting the write side of every socket the transport
 * opened (shutClients), the flight that carried the BEGIN written whole already.
 */
type ResetAt = "never" | "commit" | "opened"

/** Every transaction control a session sends, each a simple Query message (wire/session.ts TxControl). */
const controls: ReadonlyArray<TxControl> = [
	{ kind: "begin", access: "readOnly" },
	{ kind: "begin", access: "readWrite", snapshot: "statement", tables: [] },
	{ kind: "begin", access: "readWrite", snapshot: "transaction", tables: [] },
	{ kind: "end", end: "COMMIT" },
	{ kind: "end", end: "ROLLBACK" }
]

/**
 * The control a Query message's text is, decoded against the session's own control texts (ofControl): a server
 * receives text and nothing else, so a wire fake reads the text it is sent, exactly, never by a prefix of it.
 */
const controlOf = (text: string): TxControl =>
	defined(
		Arr.findFirst(controls, (c) => ofControl(servedSession, c) === text).pipe(
			Option.getOrUndefined
		),
		`a Query message of no control a session sends: ${text}`
	)
/**
 * A PostgreSQL server on the loopback for one session, under trust authentication: it answers the SSLRequest with S and
 * terminates verify-full TLS, answers the startup ready with a cancellation key, then every message as PostgreSQL
 * answers a query that returns no rows. It records each message it reads, tracks whether a transaction is open, and
 * counts the COMMITs it read whole and ran. It closes with the scope it was opened in.
 */
class WireServer {
	readonly read: Array<Read> = []
	open = false
	committed = 0
	resetAt: ResetAt = "never"
	/** The transport that reaches the server: a TCP socket to its port, verified against its CA as `servername`. */
	readonly transport: TlsEndpoint
	readonly #material = tlsMaterial("flight-bound.test")
	readonly #connections: Array<Socket> = []
	readonly #opened: Array<Socket> = []
	readonly #tcp: Server

	constructor(tcp: Server, port: number) {
		this.#tcp = tcp
		this.transport = {
			kind: "directTls",
			host: "127.0.0.1",
			port,
			open: () => {
				const socket = new Socket()
				this.#opened.push(socket)
				return socket
			},
			ca: this.#material.ca,
			servername: this.#material.servername,
			routing: { kind: "direct" }
		}
		tcp.on("connection", (raw: Socket) => {
			this.#accept(raw)
		})
	}

	/** A server listening on the loopback, closed with the scope, its every connection destroyed. */
	static readonly opened: Effect.Effect<WireServer, never, Scope.Scope> = Effect.acquireRelease(
		Effect.callback<WireServer>((resume) => {
			/**
			 * Half-open: a client that shuts its write side (shutClients) still reads every answer, and no end of the
			 * server's follows them, so the client's next write fails on its own stream, never on the server's end.
			 */
			const tcp = createServer({ allowHalfOpen: true })
			tcp.listen(0, "127.0.0.1", () => {
				const address = tcp.address()
				assert.ok(address !== null && typeof address === "object", "a TCP server listens at a port")
				resume(Effect.succeed(new WireServer(tcp, address.port)))
			})
		}),
		(server) =>
			Effect.sync(() => {
				server.#tcp.close()
				for (const raw of server.#connections) {
					raw.destroy()
				}
			})
	)

	/**
	 * Resets every connection from the server's end at once. The session's next write fails once the reset reaches it,
	 * which may be after the write went out.
	 */
	resetNow(): void {
		for (const raw of this.#connections) {
			raw.resetAndDestroy()
		}
	}

	/**
	 * Shuts the write side of every socket the transport opened, under its TLS, so the session's next write fails at
	 * once, before any byte of it leaves the process, with the session's stream standing.
	 */
	shutClients(): void {
		for (const socket of this.#opened) {
			socket.end()
		}
	}

	#accept(raw: Socket): void {
		this.#connections.push(raw)
		raw.on("error", () => undefined)
		this.#serve(
			raw,
			new TLSSocket(raw, {
				isServer: true,
				secureContext: this.#material.context,
				ALPNProtocols: ["postgresql"]
			})
		)
	}

	#answer(raw: Socket, secure: TLSSocket, type: string, body: Buffer): void {
		switch (type) {
			case "P":
				secure.write(parseComplete)
				return
			case "B":
				secure.write(bindComplete)
				return
			case "D":
				secure.write(noData)
				return
			case "E":
				secure.write(commandComplete("SELECT 0"))
				return
			case "S":
				secure.write(readyForQuery(this.open))
				return
			case "C":
				secure.write(closeComplete)
				return
			case "Q": {
				const control = controlOf(body.toString("utf8", 0, body.length - 1))
				const tag = control.kind === "begin" ? "BEGIN" : control.end
				this.open = tag === "BEGIN"
				if (this.open && this.resetAt === "opened") {
					this.shutClients()
				}
				if (tag === "COMMIT") {
					this.committed += 1
					if (this.resetAt === "commit") {
						raw.resetAndDestroy()
						return
					}
				}
				secure.write(Buffer.concat([commandComplete(tag), readyForQuery(this.open)]))
				return
			}
			default:
				secure.end()
		}
	}

	#serve(raw: Socket, secure: TLSSocket): void {
		let pending = Buffer.alloc(0)
		let started = false
		secure.on("data", (chunk: Buffer) => {
			pending = Buffer.concat([pending, chunk])
			for (;;) {
				const header = started ? 5 : 4
				if (pending.length < header) {
					return
				}
				const length = started ? 1 + pending.readInt32BE(1) : pending.readInt32BE(0)
				if (pending.length < length) {
					return
				}
				const message = pending.subarray(0, length)
				pending = pending.subarray(length)
				if (!started) {
					started = true
					secure.write(Buffer.concat([authenticationOk, backendKeyData, readyForQuery(false)]))
					continue
				}
				const type = message.toString("latin1", 0, 1)
				const body = message.subarray(5)
				this.read.push({
					type,
					bytes: length,
					text: messageText(type, body),
					name: messageName(type, body)
				})
				this.#answer(raw, secure, type, body)
			}
		})
		secure.on("error", () => undefined)
	}
}

/** The bytes of `messages`, as the server read them. */
const bytesOf = (messages: ReadonlyArray<Read>): number =>
	Arr.reduce(messages, 0, (sum, message) => sum + message.bytes)

/**
 * The bytes of `flight` as pg writes it on a new connection, from `wire`, the server's record of the whole call the
 * flight is part of: the flight's own messages, and the Parse `wire` carries of each statement name the flight binds
 * but does not parse, its connection having parsed the name in an earlier flight, since pg sends that Parse at the
 * name's first statement on a connection that has not.
 */
export const newConnectionBytesOf = (
	flight: ReadonlyArray<Read>,
	wire: ReadonlyArray<Read>
): number => {
	const parses = new Map(
		Arr.map(
			Arr.filter(wire, (m) => m.type === "P"),
			(m): readonly [string, number] => [m.name, m.bytes]
		)
	)
	const parsed = new Set(
		Arr.map(
			Arr.filter(flight, (m) => m.type === "P"),
			(m) => m.name
		)
	)
	const unparsed = new Set(
		Arr.map(
			Arr.filter(flight, (m) => m.type === "B" && !parsed.has(m.name)),
			(m) => m.name
		)
	)
	return Arr.reduce(
		Arr.fromIterable(unparsed),
		bytesOf(flight),
		(sum, name) =>
			sum +
			defined(parses.get(name), "the Parse an earlier flight carried of a name the flight binds")
	)
}

/**
 * The flight of a call the bound is drawn by, from `wire`, the server's record of the whole call: statements apart's
 * one flight, a transaction's one flight, its end among it (runEntered), or, for statements alone in front of a
 * transaction (runAlongside), the first, every message but the second's, the transaction's end alone, one simple Query,
 * which the first, the longer, never outweighs.
 */
export const boundFlightOf = (c: FlightCase, wire: ReadonlyArray<Read>): ReadonlyArray<Read> =>
	c.runner === "alongside" ? wire.slice(0, -1) : wire

/** The case's statement text, padded with a trailing comment of `pad`. */
const textOf = (pad: string): string => `SELECT $1::text AS s -- ${pad}`

/** A parameter of the case: a text, some of it beyond ASCII, or binary. */
const paramGen: Gen<Param> = weighted<Param>([
	[
		3,
		(source) =>
			paramText(
				source.draw(
					string(
						weighted([
							[3, codePoint(0x20, 0x7e)],
							[1, codePoint(0xa0, 0xd7_ff)],
							[1, codePoint(0x1_00_00, 0x10_ff_ff)]
						]),
						{ min: 0, max: 300 }
					)
				)
			)
	],
	[1, (source) => paramBinary(new Uint8Array(source.draw(bytes({ min: 0, max: 300 }))))]
])

/** A statement of the case: the case's text padded with `pad`, and its parameters. */
interface StatementSpec {
	readonly pad: string
	readonly params: ReadonlyArray<Param>
}

/** A statement of padding `pads` and parameters `params`. */
const statementOf =
	(pads: Gen<string>, params: Gen<ReadonlyArray<Param>>): Gen<StatementSpec> =>
	(source) => ({ pad: source.draw(pads), params: source.draw(params) })

/** A statement of the bound's cases: unpadded, with drawn parameters. */
const statementGen: Gen<StatementSpec> = statementOf(
	constant(""),
	array(paramGen, { min: 0, max: 4 })
)

/** How the case's call sends its statements (wire/batch.ts). */
type Runner = "apart" | "transaction" | "alongside" | "framed"

const runners: Arr.NonEmptyReadonlyArray<Runner> = ["apart", "transaction", "alongside", "framed"]

/** Where the bound falls about the flight it is drawn by: a drawn distance short of its bytes, at them, or past them. */
type LimitAt = "short of" | "at" | "past"

interface FlightCase {
	readonly runner: Runner
	/** The call's statements: alone for apart and alongside. */
	readonly first: Arr.NonEmptyReadonlyArray<StatementSpec>
	/** The transaction's statements for alongside. */
	readonly second: ReadonlyArray<StatementSpec>
	readonly at: LimitAt
	readonly distance: number
}

const flightCaseGen: Gen<FlightCase> = (source) =>
	source.draw(
		flightCaseOf(element(runners), element<LimitAt>(["short of", "at", "past"]), int(1, 64))
	)

/** A case of a runner `runner` draws, its bound where `at` draws it, `distance` bytes from the flight's. */
const flightCaseOf =
	(runner: Gen<Runner>, at: Gen<LimitAt>, distance: Gen<number>): Gen<FlightCase> =>
	(source) => ({
		runner: source.draw(runner),
		first: [source.draw(statementGen), ...source.draw(array(statementGen, { min: 0, max: 3 }))],
		second: source.draw(array(statementGen, { min: 0, max: 3 })),
		at: source.draw(at),
		distance: source.draw(distance)
	})

/** A statement of the case as a login's own flight sends it, one-shot. */
const statementOfSpec = (spec: StatementSpec): BatchStatement =>
	oneShotStatement(testSql(textOf(spec.pad)), spec.params)

/** A statement of the case as a Db call's flight sends it, a served one: its text named, parsed once per flight. */
const servedOfSpec = (spec: StatementSpec): PreparedStatement =>
	preparedStatement(prepared({ text: testSql(textOf(spec.pad)), types: ["text"] }), spec.params)

const write: Transaction = { access: "readWrite", snapshot: "statement", end: "COMMIT" }

/** The transaction statements apart run in front of, read-only, as admission's fence is (admission/admit.ts). */
const readOnly: Uncommitting = { access: "readOnly", end: "COMMIT" }

/** The case's call on `session`. */
export const boundCallOf = (
	c: FlightCase,
	session: Session
): Effect.Effect<void, FlightFailure | ApartFailure> => {
	switch (c.runner) {
		case "apart":
			return Effect.asVoid(runApart(session, Arr.map(c.first, statementOfSpec), unbounded))
		case "transaction":
			return Effect.asVoid(runTransaction(session, Arr.map(c.first, statementOfSpec), write))
		case "alongside":
			return Effect.flatMap(
				runAlongside(
					session,
					Arr.map(c.first, statementOfSpec),
					Arr.map(c.second, statementOfSpec),
					() => Result.succeed({ statements: [], value: undefined }),
					readOnly
				),
				(both) =>
					both.framed.pipe(
						Result.flatMap((opened) => Result.flatMap(opened.made, (made) => made.second)),
						Effect.fromResult,
						Effect.asVoid
					)
			)
		case "framed":
			return Effect.asVoid(
				framedNow(
					{
						...session,
						secret: scriptedSecret,
						transactionTimeout: testTransactionTimeout,
						settle: unsettled
					},
					writeFrame(flightPrologue, nothingImmediate, noAdvice),
					Arr.map(c.first, servedOfSpec)
				)
			)
	}
}

/** A session over a new server, in the case's scope, its server's record marked. */
export const historied: Effect.Effect<
	{ readonly session: Session; readonly server: WireServer; readonly mark: number },
	ConnectRefusal | BatchFailure | InputTooLarge,
	Scope.Scope
> = Effect.gen(function* () {
	const server = yield* WireServer.opened
	const session = yield* connectSession({
		...parsedConnection(
			{
				driver: pgDriver,
				transport: { ...server.transport, credential: { kind: "password", password: noPassword } },
				database: "flight",
				roleSpace: { kind: "stems" }
			},
			"flight"
		),
		controls: controlTexts(servedSession)
	})
	return { session, server, mark: server.read.length }
})

/** The typed failure of a call that failed, or none for one that succeeded; a defect or an interruption fails the case. */
export const typedFailureOf = (
	exit: Exit.Exit<void, FlightFailure | ApartFailure>
): Option.Option<FlightFailure | ApartFailure> => {
	if (Exit.isSuccess(exit)) {
		return Option.none()
	}
	const failure = Cause.findErrorOption(exit.cause)
	assert.ok(
		Option.isSome(failure),
		`the call fails with a typed error, not ${Cause.pretty(exit.cause)}`
	)
	return failure
}

export type BoundFeature =
	| `${Runner}: refused`
	| `${Runner}: admitted`
	| "admitted at exactly the bound"
	| "refused one byte past the bound"

export const features: Arr.NonEmptyReadonlyArray<BoundFeature> = [
	"admitted at exactly the bound",
	"refused one byte past the bound",
	...Arr.flatMap(runners, (r): ReadonlyArray<BoundFeature> => [`${r}: refused`, `${r}: admitted`])
]

/**
 * The flight cases, aimed at each of features: a bound at the flight's bytes, which admits it; one byte short of them,
 * which refuses it one byte past its bound; and for each runner, its call under a bound short of the flight, which
 * refuses it, or at or past it, which admits it.
 */
export const caseGen = steeredAtList<FlightCase, BoundFeature>(flightCaseGen, [
	["admitted at exactly the bound", flightCaseOf(element(runners), constant("at"), int(1, 64))],
	[
		"refused one byte past the bound",
		flightCaseOf(element(runners), constant("short of"), constant(1))
	],
	...Arr.flatMap(runners, (runner) => [
		[
			`${runner}: refused`,
			flightCaseOf(constant(runner), constant("short of"), int(1, 64))
		] as const,
		[
			`${runner}: admitted`,
			flightCaseOf(constant(runner), element<LimitAt>(["at", "past"]), int(1, 64))
		] as const
	])
])

/**
 * Where the server resets the connection from its end: before the call's flight is written, so its write fails before
 * any byte of it left the process, or once it has read the call's COMMIT whole and run it, before answering it.
 */
type ResetCase = {
	readonly flight: FlightCase
	readonly reset: Reset
}

/**
 * How the call's connection breaks: the client's write side shut, so its write fails before any byte of it leaves; the
 * server's reset right before the call, which reaches the client before its write or after it; the client's write side
 * shut as the server answers BEGIN, once the flight that carried it was written whole: the end of a transaction behind
 * statements alone (runAlongside), written alone after, fails before any byte of it leaves, and every other
 * transaction's end, written with its statements, reached the server already; or the server's reset once it read the
 * call's COMMIT whole and ran it, which it never answers.
 */
type Reset =
	| "write side shut"
	| "reset before the flight"
	| "write side shut before the end"
	| "reset after COMMIT ran"

const resets: Arr.NonEmptyReadonlyArray<Reset> = [
	"write side shut",
	"reset before the flight",
	"write side shut before the end",
	"reset after COMMIT ran"
]

const resetCaseGen: Gen<ResetCase> = (source) => ({
	flight: source.draw(flightCaseGen),
	reset: source.draw(element(resets))
})

/** A call's outcome as the search reads it: answered whole, or the tag of its failure. */
export type Outcome = "answered" | "ConnectionLost" | "CommitLost"

/**
 * The outcomes each break may leave each call, the oracle's: a write that failed before any byte of it left is a lost
 * connection, since nothing ran; so is a reset before the flight, and, for statements alone in front of a read-only
 * transaction, a write side shut before its end alone, whose write never left the process; a transaction's end written
 * with its statements reached the server before the shut, so the call is answered whole; and a write's COMMIT that ran
 * unanswered is a commit of unknown fate, but for statements apart, which meet none and are answered whole, and
 * statements apart in front of a read-only transaction, whose COMMIT commits no write, so its loss is a lost connection.
 */
export const outcomes: {
	readonly [B in Reset]: { readonly [R in Runner]: ReadonlyArray<Outcome> }
} = {
	"write side shut": {
		apart: ["ConnectionLost"],
		alongside: ["ConnectionLost"],
		transaction: ["ConnectionLost"],
		framed: ["ConnectionLost"]
	},
	"reset before the flight": {
		apart: ["ConnectionLost"],
		alongside: ["ConnectionLost"],
		transaction: ["ConnectionLost"],
		framed: ["ConnectionLost"]
	},
	"write side shut before the end": {
		apart: ["answered"],
		alongside: ["ConnectionLost"],
		transaction: ["answered"],
		framed: ["answered"]
	},
	"reset after COMMIT ran": {
		apart: ["answered"],
		alongside: ["ConnectionLost"],
		transaction: ["CommitLost"],
		framed: ["CommitLost"]
	}
}

export type ResetFeature = `${Runner}: ${Reset}`

export const resetFeatures: Arr.NonEmptyReadonlyArray<ResetFeature> = Arr.flatMap(resets, (b) =>
	Arr.map(runners, (r): ResetFeature => `${r}: ${b}`)
)

/** The reset cases, aimed at each of resetFeatures: its runner's call, broken its way. */
export const resetGen = steeredAtList(
	resetCaseGen,
	Arr.flatMap(resets, (reset) =>
		Arr.map(
			runners,
			(runner) =>
				[
					`${runner}: ${reset}` satisfies ResetFeature,
					(source: Parameters<Gen<ResetCase>>[0]): ResetCase => ({
						flight: source.draw(
							flightCaseOf(
								constant(runner),
								element<LimitAt>(["short of", "at", "past"]),
								int(1, 64)
							)
						),
						reset
					})
				] as const
		)
	)
)

/**
 * A call whose statements' texts are padded about a test-sized message bound: the bound's case, its statements
 * parameterless, so every Bind is shorter than every Parse, and no history, so every statement parses.
 */
export const parseCaseGen: Gen<FlightCase> = (source) => {
	const padded = statementOf(
		string(
			weighted([
				[3, codePoint(0x20, 0x7e)],
				[1, codePoint(0xa0, 0xd7_ff)],
				[1, codePoint(0x1_00_00, 0x10_ff_ff)]
			]),
			{ min: 150, max: 400 }
		),
		constant([])
	)
	return {
		runner: source.draw(element(runners)),
		first: [source.draw(padded), ...source.draw(array(padded, { min: 0, max: 3 }))],
		second: source.draw(array(padded, { min: 0, max: 3 })),
		at: source.draw(element<LimitAt>(["short of", "at", "past"])),
		distance: source.draw(int(1, 64))
	}
}

/** A Parse's length as its length word counts it, from the bytes the server read of it, its type byte among them. */
export const lengthOf = (message: Read): number => message.bytes - 1

export type ParseFeature =
	| `${Runner}: Parse refused`
	| `${Runner}: Parse admitted`
	| "refused within the Parse's fields"
	| "admitted at exactly the bound"

export const parseFeatures: Arr.NonEmptyReadonlyArray<ParseFeature> = [
	"refused within the Parse's fields",
	"admitted at exactly the bound",
	...Arr.flatMap(runners, (r): ReadonlyArray<ParseFeature> => [
		`${r}: Parse refused`,
		`${r}: Parse admitted`
	])
]
