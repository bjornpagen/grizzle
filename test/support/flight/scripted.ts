import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { Array as Arr, Effect } from "effect"
import { Pool } from "pg"
import type { ServerError } from "#adapter/errors/failures.ts"
import {
	type BatchOutcome,
	type FramedStatement,
	parsedText,
	controlTexts
} from "#adapter/wire/batch.ts"
import type { SessionPool } from "#adapter/wire/pool.ts"
import {
	type Answer,
	type CancelEnd,
	type WireQuery,
	type SealedSession,
	type Session,
	type SessionEvent,
	type SessionSecret,
	type SessionStanding,
	sessionSecret,
	sessionState,
	sessionTransitions,
	type TxControl,
	unsettled
} from "#adapter/wire/session.ts"
import { flightMaxBytes, messageMaxBytes } from "#compiler/core/wire.ts"
import type { ServedSeal } from "#compiler/plan/serve.ts"
import { servedSession } from "#compiler/program/session.ts"
import { testTransactionTimeout } from "#test/support/deadline.ts"
import { nothingReported, serverError } from "#test/support/server-error.ts"
import { testSql } from "#test/support/sql.ts"
import { outputRows } from "#test/support/wire.ts"

export type Rows = ReadonlyArray<ReadonlyArray<string>>

/** The login role a scripted session logged in as. */
const scriptedRole = "scripted_login"

/** What a statement answers when it runs (see the header). */
export type StatementAnswer =
	| { readonly _tag: "rows"; readonly rows: Rows }
	| { readonly _tag: "doomed"; readonly rows: Rows }
	| { readonly _tag: "nullCell" }
	| { readonly _tag: "refused"; readonly error: ServerError }
	| { readonly _tag: "fatal"; readonly error: ServerError }
	| { readonly _tag: "hold" }
	| { readonly _tag: "late" }
	| { readonly _tag: "stuck" }
	| { readonly _tag: "lose" }

export const rows = (cells: Rows): StatementAnswer => ({ _tag: "rows", rows: cells })

export const refusedAnswer = (sqlstate: string): StatementAnswer => ({
	_tag: "refused",
	error: serverError({ ...nothingReported, sqlstate })
})

/** The SQL text a statement of a flight sends (wire/batch.ts parsedText). */
export const sentSql = parsedText

interface Script {
	/** The answer of a statement that runs. */
	readonly statement: (query: FramedStatement) => StatementAnswer
	/** A refusal of BEGIN, which the server gives only for an isolation it cannot give, or none. */
	readonly begin: () => ServerError | undefined
	/**
	 * What COMMIT of a transaction no statement aborted or doomed answers: a refusal (a deferred law's), no answer
	 * because the connection is lost before it runs, none (it commits), or `unreplicated`: it commits locally, its wait
	 * for synchronous replication cancelled, and answers COMMIT after the WARNING the server sends for that
	 * (syncRepCancelledNotice).
	 */
	readonly commit: () => ServerError | "lose" | "unreplicated" | undefined
	/** What ROLLBACK answers: a refusal, after which no transaction runs, or none (it rolls back). */
	readonly rollback: () => ServerError | undefined
}

/** How the session hands its answers to the client. */
type Delivery = "immediate" | "stepped"

interface ScriptedOptions {
	readonly delivery: Delivery
}

/**
 * A session that answers every statement with one row of its SQL text, refuses no BEGIN and commits every COMMIT: a
 * scenario spreads it and overrides what it scripts.
 */
export const answeringScript: Script = {
	statement: (query) => rows([[sentSql(query)]]),
	begin: () => undefined,
	commit: () => undefined,
	rollback: () => undefined
}

/**
 * The WARNING PostgreSQL 19 sends as a CancelRequest ends a COMMIT's wait for synchronous replication, as a stock
 * server prints it (REL_19_0 src/backend/replication/syncrep.c 330-332; seen on 19.0 under C.UTF-8: `WARNING: 01000:
 * canceling wait for synchronous replication due to user request`, then CommandComplete COMMIT).
 */
const syncRepCancelledNotice = "canceling wait for synchronous replication due to user request"

/** Answers handed over as they arrive. */
export const immediateDelivery: ScriptedOptions = { delivery: "immediate" }

/** One answer as the client was given it: by the delivery with this ordinal, counted from 1 over the session's life. */
export interface Delivered {
	readonly answer: Answer
	readonly ordinal: number
}

export interface SentFlight {
	readonly pipeline: ReadonlyArray<WireQuery>
	/** The answers delivered so far, by pipeline position. */
	readonly delivered: ReadonlyArray<Delivered | undefined>
	/**
	 * The answers the server made, by pipeline position, delivered or not: once the client destroys the connection, the
	 * answers it never read are still what the server did. A query the server never ran has none.
	 */
	readonly made: ReadonlyArray<Answer | undefined>
}

/** The secret every scripted session holds as sealed: no scripted server reads it. */
export const scriptedSecret: SessionSecret = sessionSecret("00000000-0000-4000-8000-000000000001")

/** The backend pid every scripted session's BackendKeyData names: no scripted server has a process. */
export const scriptedBackendPid = 1

/** The seal every scripted pool states: no scripted server runs it. */
export const scriptedSeal: ServedSeal = {
	call: testSql("SELECT 'the scripted seal'::text"),
	placed: testSql("SELECT 'the scripted seal placement'::text"),
	transition: testSql("SELECT 'the scripted transition read'::text")
}

export interface ScriptedSession extends SealedSession {
	/** Every flight sent, in order. */
	readonly flights: () => ReadonlyArray<SentFlight>
	/** Every statement a committed transaction ran, or that committed alone, in commit order. */
	readonly committed: () => ReadonlyArray<FramedStatement>
	/** The CancelRequests sent. */
	readonly cancels: () => number
	/** The server holds a transaction open. */
	readonly open: () => boolean
	/** The server owes the client an answer it has made. */
	readonly deliverable: () => boolean
	/** Hands the client the next answer (stepped delivery); a defect when none is owed. */
	readonly deliver: () => void
	/** The deliveries so far. */
	readonly deliveries: () => number
}

const result = (command: string, cells: Rows): Answer => ({
	_tag: "result",
	outcome: { command, rows: outputRows(cells) }
})

/** A command that returns no rows. */
const completed = (command: string): Answer => result(command, [])

/**
 * The answer a client is handed for `query`, as the session hands it (adapter/wire/session.ts submit): a statement
 * whose rows its intake takes has each row taken as it is delivered, and its answer holds none.
 */
const taking = (query: WireQuery | undefined, answer: Answer): Answer => {
	if (query?._tag !== "prepared" || query.intake.kind !== "taken" || answer._tag !== "result") {
		return answer
	}
	for (const row of answer.outcome.rows) {
		query.intake.take(row)
	}
	return result(answer.outcome.command, [])
}

const refusal = (error: ServerError): Answer => ({ _tag: "refused", error })

/** The ErrorResponse after which the server ends the session. */
const termination = (error: ServerError): Answer => ({ _tag: "terminated", error })

const deferredViolation: Readonly<ServerError> = serverError({
	...nothingReported,
	sqlstate: "23503"
})
const aborted: Readonly<ServerError> = serverError({ ...nothingReported, sqlstate: "25P02" })
const cancelled: Readonly<ServerError> = serverError({ ...nothingReported, sqlstate: "57014" })

/**
 * What the server owes the client: one answer, or the connection's end, which fails every query from `from` on, after
 * an ErrorResponse at `from` when the server ended the session with one.
 */
type Owed =
	| {
			readonly _tag: "answer"
			readonly index: number
			readonly answer: Answer
			readonly notices: ReadonlyArray<string>
	  }
	| { readonly _tag: "end"; readonly from: number; readonly fatal: ServerError | undefined }

/**
 * How a statement waits: for a CancelRequest, which stops it or which it finishes just before, or, while its server is
 * unreachable, which no CancelRequest reaches, for the connection to be destroyed.
 */
type Waiting = "hold" | "late" | "stuck"

/**
 * What the server makes of one query: its answer; the end of the connection, after a FATAL ErrorResponse or none; or
 * a wait.
 */
type Made =
	| { readonly _tag: "answer"; readonly answer: Answer }
	| { readonly _tag: "end"; readonly fatal: ServerError | undefined }
	| { readonly _tag: "wait"; readonly waiting: Waiting }

/**
 * One flight on the server: the answers it made and not yet delivered, the next query it runs, the statement it is
 * running until a CancelRequest arrives, and the CancelRequests sent while it ran.
 */
interface Running {
	readonly pipeline: ReadonlyArray<WireQuery>
	readonly delivered: Array<Delivered | undefined>
	readonly made: Array<Answer | undefined>
	readonly owed: Array<Owed>
	next: number
	waiting: { readonly index: number; readonly waiting: Waiting } | undefined
	cancels: number
	readonly onAnswer: (index: number, answer: Answer) => void
	readonly onEnd: () => void
	readonly onNotice: (index: number, message: string) => void
}

/**
 * A scripted session: the adapter's Session (packages/grizzle/src/adapter/wire/session.ts) answered as PostgreSQL answers a pipeline
 * with a Sync after every query, for the tests that drive flights without a server.
 *
 * The server runs ahead of the client. Once a flight is written, the server answers its queries in order as fast as it
 * can, and its answers wait in the connection until the client reads them; it stops only at a statement that runs until
 * a CancelRequest arrives. So a CancelRequest finds the server either idle, a no-op, or at that one statement. What the
 * server answers:
 *
 * - BEGIN opens a transaction, unless the script refuses it (an isolation the server cannot give), after which the
 *   statements run outside any transaction, each committing at its own Sync, and COMMIT answers COMMIT.
 * - A statement answers its script. `rows` answers its rows. `doomed` answers its rows and breaks a deferred
 *   constraint: its transaction's COMMIT is refused 23503, and alone, its own Sync is. `nullCell` runs and answers a
 *   row with a NULL cell, a result the client cannot read. `refused` answers an ErrorResponse and aborts the open
 *   transaction, after which every statement answers 25P02 without running and COMMIT answers ROLLBACK. `fatal` answers
 *   a FATAL ErrorResponse and ends the session; `lose` ends the connection with no answer. `hold` runs until a
 *   CancelRequest and is refused 57014 then; `late` finishes just as the CancelRequest arrives, too late to stop it, and
 *   answers its rows; `stuck` runs while the server is unreachable, so no CancelRequest reaches it (CancelEnd
 *   `unreached`, once every answer the server had made reached the client), until the connection is destroyed. Past a
 *   statement a CancelRequest stopped, the server runs the rest of the flight in order, as PostgreSQL runs a pipeline
 *   on for a client that keeps its connection, which an abandoned flight does until the server has ended it
 *   (wire/batch.ts abandon).
 * - COMMIT commits what the transaction ran, unless the transaction was aborted (ROLLBACK), a doomed statement ran in
 *   it (23503), or the script refuses it or loses the connection before it runs. ROLLBACK ends the transaction.
 *
 * A session delivers its answers either as the server makes them (`immediate`), or one at a time when the test says
 * (`stepped`): `deliver` hands the client the next answer, and an ended connection hands it every answer still owed at
 * once, each a failure, as pg fails every query in flight when the connection ends. Every flight is recorded with the
 * names it closed, the answers the server made and the answers it was given, each with the ordinal of the delivery that
 * carried it, and so is every statement a committed transaction ran, or that committed alone.
 *
 * A session that answers as the script says (see the header).
 */
export const scriptedSession = (script: Script, options: ScriptedOptions): ScriptedSession => {
	const delivery = options.delivery
	const flights: Array<SentFlight> = []
	const committed: Array<FramedStatement> = []
	/**
	 * Where the session stands as its client sees it (session.ts SessionStanding), moved only as sessionTransitions says:
	 * ended once the client read the connection's end, or destroyed it.
	 */
	let standing: SessionStanding = "open"
	const move = (event: SessionEvent): void => {
		standing = sessionTransitions[standing][event]
	}
	/** Whether the last ReadyForQuery the client read reported no transaction: the server's at the last flight's end. */
	let idle = true
	/** Where the session stands as its client sees it (session.ts SessionState): its standing and that report. */
	const state = () => sessionState(standing, idle)
	/** The server ended the connection; what it had sent before still reaches the client. */
	let serverEnded = false
	let cancels = 0
	let deliveries = 0
	let tx: "idle" | "open" | "aborted" = "idle"
	let doomed = false
	/** The statements the open transaction ran. */
	let pending: Array<FramedStatement> = []
	/** The WARNINGs the query the server just ran sends before its answer. */
	const warnings: Array<string> = []
	let running: Running | undefined
	const statementAnswer = script.statement

	const close = (): void => {
		serverEnded = true
		tx = "idle"
		doomed = false
		pending = []
	}

	const ran = (query: FramedStatement): void => {
		if (tx === "open") {
			pending.push(query)
		} else {
			committed.push(query)
		}
	}

	const control = (c: TxControl): Made => {
		if (c.kind === "begin") {
			const refusedBegin = script.begin()
			if (refusedBegin !== undefined) {
				return { _tag: "answer", answer: refusal(refusedBegin) }
			}
			tx = "open"
			doomed = false
			pending = []
			return { _tag: "answer", answer: completed("BEGIN") }
		}
		if (c.end === "COMMIT") {
			if (tx === "aborted") {
				tx = "idle"
				pending = []
				return { _tag: "answer", answer: completed("ROLLBACK") }
			}
			if (tx === "open" && doomed) {
				tx = "idle"
				doomed = false
				pending = []
				return { _tag: "answer", answer: refusal(deferredViolation) }
			}
			const answer = script.commit()
			if (answer === "lose") {
				return { _tag: "end", fatal: undefined }
			}
			tx = "idle"
			if (answer === "unreplicated") {
				warnings.push(syncRepCancelledNotice)
				appendAll(committed, pending)
				pending = []
				return { _tag: "answer", answer: completed("COMMIT") }
			}
			if (answer !== undefined) {
				pending = []
				return { _tag: "answer", answer: refusal(answer) }
			}
			appendAll(committed, pending)
			pending = []
			return { _tag: "answer", answer: completed("COMMIT") }
		}
		tx = "idle"
		doomed = false
		pending = []
		const refusedRollback = script.rollback()
		return refusedRollback === undefined
			? { _tag: "answer", answer: completed("ROLLBACK") }
			: { _tag: "answer", answer: refusal(refusedRollback) }
	}

	const statement = (query: FramedStatement): Made => {
		const answer = statementAnswer(query)
		if (tx === "aborted") {
			return answer._tag === "lose"
				? { _tag: "end", fatal: undefined }
				: { _tag: "answer", answer: refusal(aborted) }
		}
		switch (answer._tag) {
			case "rows":
				ran(query)
				return { _tag: "answer", answer: result("SELECT", answer.rows) }
			case "doomed":
				if (tx !== "open") {
					return { _tag: "answer", answer: refusal(deferredViolation) }
				}
				doomed = true
				ran(query)
				return { _tag: "answer", answer: result("SELECT", answer.rows) }
			case "nullCell":
				ran(query)
				return { _tag: "answer", answer: { _tag: "unreadable", command: "SELECT" } }
			case "refused":
				if (tx === "open") {
					tx = "aborted"
				}
				return { _tag: "answer", answer: refusal(answer.error) }
			case "fatal":
				return { _tag: "end", fatal: answer.error }
			case "lose":
				return { _tag: "end", fatal: undefined }
			case "hold":
			case "late":
			case "stuck":
				return { _tag: "wait", waiting: answer._tag }
		}
	}

	/** Whether the server can answer the flight's next query: the session lives, nothing waits, and a query is left. */
	const answerable = (flight: Running): boolean =>
		!serverEnded && flight.waiting === undefined && flight.next < flight.pipeline.length

	/** Runs the server ahead: answers every query it can, up to a statement that waits for a CancelRequest. */
	const advance = (flight: Running): void => {
		while (answerable(flight)) {
			const index = flight.next
			const query = flight.pipeline[index]
			if (query === undefined) {
				return
			}
			const made = query._tag === "control" ? control(query.control) : statement(query)
			switch (made._tag) {
				case "answer":
					flight.next = index + 1
					flight.made[index] = made.answer
					flight.owed.push({
						_tag: "answer",
						index,
						answer: made.answer,
						notices: warnings.splice(0)
					})
					break
				case "end":
					close()
					for (let at = index; at < flight.pipeline.length; at++) {
						flight.made[at] =
							at === index && made.fatal !== undefined
								? termination(made.fatal)
								: { _tag: "failed" }
					}
					flight.owed.push({ _tag: "end", from: index, fatal: made.fatal })
					break
				case "wait":
					flight.waiting = { index, waiting: made.waiting }
					break
			}
		}
	}

	const record = (flight: Running, index: number, answer: Answer): void => {
		flight.delivered[index] = { answer, ordinal: deliveries }
		flight.onAnswer(index, taking(flight.pipeline[index], answer))
	}

	/**
	 * The CancelRequests that cannot reach the server, each waiting to end `unreached` until the running flight owes the
	 * client nothing: the operating system's verdict that a server is unreachable comes after every answer its session's
	 * connection already carried.
	 */
	const unreachedWaits: Array<() => void> = []

	/** Ends every unreached CancelRequest once nothing is owed. */
	const verdict = (): void => {
		if (!owesAnswers()) {
			for (const ended of unreachedWaits.splice(0)) {
				ended()
			}
		}
	}

	const deliverOne = (): void => {
		handOver()
		verdict()
	}

	/** Hands the client the next answer owed, or the connection's end. */
	const handOver = (): void => {
		const flight = running
		const owed = flight?.owed.shift()
		if (flight === undefined || owed === undefined) {
			throw new Error("scripted: no answer is owed")
		}
		deliveries++
		if (owed._tag === "answer") {
			for (const notice of owed.notices) {
				flight.onNotice(owed.index, notice)
			}
			record(flight, owed.index, owed.answer)
			if (owed.index === flight.pipeline.length - 1) {
				running = undefined
				idle = tx === "idle"
				flight.onEnd()
			}
			return
		}
		move("end")
		for (let index = owed.from; index < flight.pipeline.length; index++) {
			record(
				flight,
				index,
				index === owed.from && owed.fatal !== undefined
					? termination(owed.fatal)
					: { _tag: "failed" }
			)
		}
		running = undefined
		flight.onEnd()
	}

	/** Whether the running flight is owed an answer the client has not been delivered yet. */
	const owesAnswers = (): boolean => running !== undefined && running.owed.length > 0

	const deliverAll = (): void => {
		while (owesAnswers()) {
			deliverOne()
		}
	}

	const send: Session["send"] = (pipeline, onAnswer, onEnd, _onCut, onNotice) => {
		const flight: Running = {
			pipeline,
			delivered: Array.from({ length: pipeline.length }, (): Delivered | undefined => undefined),
			made: Array.from({ length: pipeline.length }, (): Answer | undefined => undefined),
			owed: [],
			next: 0,
			waiting: undefined,
			cancels: 0,
			onAnswer,
			onEnd,
			onNotice
		}
		flights.push({ pipeline, delivered: flight.delivered, made: flight.made })
		running = flight
		if (pipeline.length === 0) {
			running = undefined
			onEnd()
			return
		}
		if (serverEnded || standing === "ended") {
			flight.owed.push({ _tag: "end", from: 0, fatal: undefined })
		} else {
			advance(flight)
		}
		if (delivery === "immediate") {
			deliverAll()
		}
	}

	/**
	 * A CancelRequest stops the statement the server is running, and is `sent`; when it is running none it does nothing,
	 * and is `sent` all the same; at a stuck statement the server is unreachable, so the request never reaches it and is
	 * `unreached`. Past the statement it stopped, the server runs the rest of the flight.
	 */
	const cancel: Effect.Effect<CancelEnd> = Effect.suspend((): Effect.Effect<CancelEnd> => {
		cancels++
		const flight = running
		const waiting = flight?.waiting
		if (flight === undefined) {
			return Effect.succeed("sent")
		}
		flight.cancels++
		if (waiting === undefined) {
			return Effect.succeed("sent")
		}
		if (waiting.waiting === "stuck") {
			return Effect.callback<CancelEnd>((resume) => {
				const ended = (): void => {
					resume(Effect.succeed("unreached"))
				}
				unreachedWaits.push(ended)
				verdict()
				return Effect.sync(() => {
					const at = unreachedWaits.indexOf(ended)
					if (at >= 0) {
						unreachedWaits.splice(at, 1)
					}
				})
			})
		}
		const query = flight.pipeline[waiting.index]
		flight.waiting = undefined
		flight.next = waiting.index + 1
		const answer =
			waiting.waiting === "late" && query !== undefined && query._tag !== "control"
				? result("SELECT", [[sentSql(query)]])
				: refusal(cancelled)
		if (answer._tag === "result" && query !== undefined && query._tag !== "control") {
			ran(query)
		} else if (tx === "open") {
			tx = "aborted"
		}
		flight.made[waiting.index] = answer
		flight.owed.push({ _tag: "answer", index: waiting.index, answer, notices: [] })
		advance(flight)
		if (delivery === "immediate") {
			deliverAll()
		}
		return Effect.succeed("sent")
	})

	/**
	 * Destroying the connection ends the session at once and loses every answer the client has not read: pg fails each
	 * query still in flight. The scripted server closes a connection the moment its Terminate arrives, so a closed or
	 * closing session (Session closed, close) is ended at once, and a retired one is destroyed.
	 */
	const destroy = (): void => {
		move("end")
		close()
		const flight = running
		if (flight === undefined) {
			return
		}
		const from = flight.delivered.indexOf(undefined)
		flight.owed.length = 0
		flight.waiting = undefined
		flight.owed.push({
			_tag: "end",
			from: from < 0 ? flight.pipeline.length : from,
			fatal: undefined
		})
		if (delivery === "immediate") {
			deliverAll()
		}
	}

	return {
		backendPid: scriptedBackendPid,
		role: scriptedRole,
		secret: scriptedSecret,
		transactionTimeout: testTransactionTimeout,
		settle: unsettled,
		controls: controlTexts(servedSession),
		flightMaxBytes: flightMaxBytes,
		messageMaxBytes: messageMaxBytes,
		cancel,
		state,
		retire: () => {
			move("retire")
		},
		destroy,
		closed: Effect.sync(() => {
			move("end")
		}),
		close: Effect.sync(() => {
			if (standing === "open") {
				move("end")
			} else {
				destroy()
			}
		}),
		send,
		flights: () => flights,
		committed: () => committed,
		cancels: () => cancels,
		open: () => tx !== "idle",
		deliverable: owesAnswers,
		deliver: deliverOne,
		deliveries: () => deliveries
	}
}

/** The rows of every outcome, as their first cells. */
export const firstCells = (outcomes: ReadonlyArray<BatchOutcome>): ReadonlyArray<unknown> =>
	Arr.map(outcomes, (o) => o.rows[0]?.[0])

/** The defect of a member the scenario does not use. */
const unused = (member: string): Effect.Effect<never> =>
	Effect.die(new Error(`scripted: ${member} is unused`))

/** A session pool whose members are the overrides, every other one dying when used. */
export const scriptedPool = (overrides: Partial<SessionPool>): SessionPool => ({
	role: "main",
	seal: scriptedSeal,
	native: new Pool({ max: 1 }),
	lease: () => unused("lease"),
	size: Effect.succeed(0),
	state: Effect.succeed({ free: 1, attempting: 0, leased: 0, waiting: 0 }),
	...overrides
})
