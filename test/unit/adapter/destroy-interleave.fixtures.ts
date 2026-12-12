/**
 * What the property of destroy-interleave.test.ts reads: a fake socket in front of a fake server, a clock the case moves
 * by hand, a probe around the session a flight runs on, and the stateless search that drives every destroy source at
 * every point a flight waits at.
 */

import { Buffer } from "node:buffer"
import { assert } from "@bjornpagen/testing/assert"
import {
	Array as Arr,
	Cause,
	Clock,
	Duration,
	Effect,
	Exit,
	type Fiber,
	Option,
	Number as Num,
	Result,
	Scope,
	String as Str
} from "effect"
import pgDriver from "pg"
import { after, type Deadline, Sla } from "#adapter/deadline.ts"
import type { PgWebSocket } from "#adapter/types/driver.ts"
import type { FlightFailure } from "#adapter/wire/batch.ts"
import {
	type BatchOutcome,
	nothingImmediate,
	oneShotStatement,
	readFrame,
	runFramed,
	writeFrame,
	controlTexts
} from "#adapter/wire/batch.ts"
import { makePool, type PoolState, type SessionPool } from "#adapter/wire/pool.ts"
import { type SealedSession, unsettled } from "#adapter/wire/session.ts"
import { servedSession } from "#compiler/program/session.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import { testLoginSla } from "#test/support/deadline.ts"
import { flightPrologue } from "#test/support/flight/model.ts"
import { scriptedSeal } from "#test/support/flight/scripted.ts"
import { parsedConnection } from "#test/support/pg.ts"
import { testSql } from "#test/support/sql.ts"
import {
	authenticationOk,
	frame,
	int32,
	readyForQuery,
	reapWindowAnswer,
	syncAnswer
} from "#test/unit/adapter/pool.fixtures.ts"

/**
 * The flights a case runs (wire/batch.ts runFramed), each behind flightPrologue and each one flight, its COMMIT in it: a
 * read; a write; a write whose COMMIT the server refuses (40001), whose last answer comes before its ReadyForQuery, so
 * the flight has every answer and has not drained; and a write whose statement the server refuses (42P01), after which
 * its COMMIT answers ROLLBACK.
 */
export const flights = [
	"read",
	"write",
	"write, COMMIT refused",
	"write, statement refused"
] as const
export type FlightKind = (typeof flights)[number]

/**
 * What ends or interrupts a flight from outside its answers: its deadline passing (wire/batch.ts byDeadline, which
 * abandons it as an interruption does, execute), its caller's interruption (execute's abandon), the server closing
 * the connection, and the session destroyed by its holder (Session.destroy).
 */
const sources = ["deadline", "interrupt", "peer close", "destroy"] as const
type Source = (typeof sources)[number]

/**
 * One step of a schedule at a point the flight waits at: the server's next unit delivered; a source fired; or both in
 * one turn of the event loop, before anything they wake has run, in either order.
 */
type Step =
	| { readonly kind: "deliver" }
	| { readonly kind: "fire"; readonly source: Source }
	| { readonly kind: "deliver, then fire"; readonly source: Source }
	| { readonly kind: "fire, then deliver"; readonly source: Source }

/**
 * Where a case's first source fires: in the turn the call starts, before its first step runs; or at the `at`th point,
 * after `at` units delivered, as `step` says.
 */
type First =
	| { readonly kind: "before the call"; readonly source: Source }
	| { readonly kind: "at a point"; readonly at: number; readonly step: Step }
	| { readonly kind: "none" }

/** A case: a flight, and where its first source fires; every schedule after it is searched (explore). */
export interface Interleaving {
	readonly flight: FlightKind
	readonly first: First
}

/** The SLA of every case's call and lease, a whole number of milliseconds so the timer's rounding is exact. */
const caseSla: Sla = Result.getOrThrow(Sla.parse(Duration.seconds(2)))

/**
 * The units the server answers a flight's queries with, one per answer and one per ReadyForQuery that follows a
 * refusal: a query answered without refusal answers at its ReadyForQuery, pg's end of the query (pg 8.23 query.js
 * handleReadyForQuery), so its answer and the flight's drain are one unit; a refusal answers at its ErrorResponse and
 * the flight drains at the ReadyForQuery after it, a unit apart.
 */
const unitsOf = (flight: FlightKind): number => {
	switch (flight) {
		case "read":
			return 5
		case "write":
			return 5
		case "write, COMMIT refused":
			return 6
		case "write, statement refused":
			return 6
	}
}

/**
 * A clock the case moves by hand: its time stands until `pass` sets it to an instant and wakes every sleep due by then,
 * each woken in the step that sets it, so a source fired in one turn beside a delivery wakes in that turn.
 */
class HandClock implements Clock.Clock {
	#now = 1_000_000_000n
	readonly #sleeps = new Set<{ readonly at: bigint; readonly wake: () => void }>()

	currentTimeMillisUnsafe(): number {
		return Number(this.#now / 1_000_000n)
	}

	readonly currentTimeMillis: Effect.Effect<number> = Effect.sync(() =>
		this.currentTimeMillisUnsafe()
	)

	currentTimeNanosUnsafe(): bigint {
		return this.#now
	}

	readonly currentTimeNanos: Effect.Effect<bigint> = Effect.sync(() => this.#now)

	monotonicTimeNanosUnsafe(): bigint {
		return this.#now
	}

	readonly monotonicTimeNanos: Effect.Effect<bigint> = Effect.sync(() => this.#now)

	sleep(duration: Duration.Duration): Effect.Effect<void> {
		return Effect.callback<void>((resume) => {
			const sleep = {
				at: this.#now + Duration.toNanosUnsafe(duration),
				wake: () => {
					resume(Effect.void)
				}
			}
			this.#sleeps.add(sleep)
			return Effect.sync(() => {
				this.#sleeps.delete(sleep)
			})
		})
	}

	/** Sets the time to `at` and wakes every sleep due by then. */
	pass(at: bigint): void {
		this.#now = at
		for (const sleep of this.#sleeps) {
			if (sleep.at <= at) {
				this.#sleeps.delete(sleep)
				sleep.wake()
			}
		}
	}
}

/** A listener of a WebSocket's event. */
type Listener = (event: unknown) => void

/** The ErrorResponse of `code`, an ERROR the transaction survives as aborted. */
const errorResponse = (code: string): Buffer =>
	frame("E", Buffer.from(`SERROR\0VERROR\0C${code}\0Mrefused by the fake server\0\0`, "latin1"))

/** ReadyForQuery reporting `status`: I idle, T in a transaction, E in a failed one. */
const readyIn = (status: "I" | "T" | "E"): Buffer => frame("Z", Buffer.from(status, "latin1"))

/** CommandComplete of `tag`. */
const complete = (tag: string): Buffer => frame("C", Buffer.from(`${tag}\0`, "latin1"))

/** What the server sends for a query, as units the case delivers one at a time, each named for the record. */
interface Unit {
	readonly query: string
	readonly part: "answer" | "ready"
	readonly bytes: Buffer
}

/** The Query message's type, Q; the Sync's, S; the Parse's, P; the Terminate's, X. */
const queryMessage = 0x51
const syncMessage = 0x53
const parseMessage = 0x50
const terminateMessage = 0x58

/** The request code of a CancelRequest, a connection's first message. */
const cancelRequestCode = 80877102

/** The first keyword of a simple Query's text. */
const keywordOf = (message: Buffer): string => {
	const text = message.subarray(5, message.length - 1).toString("utf8")
	const [keyword] = Str.split(Str.trimStart(text), " ")
	return Str.toUpperCase(keyword)
}

/**
 * The fake server and the fake sockets in front of it: the first WebSocket a case opens is its session's, signed in at
 * once and its lease's reads answered at once; once `held`, every answer it makes is a unit the case delivers
 * (`deliver`), in order. Every later WebSocket carries a CancelRequest, read and closed by the server as it arrives.
 * It records what the property checks: bytes sent on a closed socket, each CancelRequest, whether COMMIT reached it,
 * and the order of what happened (`log`).
 */
class HeldServer {
	readonly #flight: FlightKind
	held = false
	readonly pending: Array<Unit> = []
	readonly log: Array<string> = []
	/** Bytes sent on the session's socket after it closed, which no flight may do. */
	sentAfterClose = 0
	/** Bytes of a flight's queries the server read once held. */
	heldBytes = 0
	cancels = 0
	commitReached = false
	sessionClosed = false
	#session: FakeSocket | undefined = undefined
	#syncs = 0
	#inTransaction = false
	#failed = false
	#extended = 0
	#parsed = false

	constructor(flight: FlightKind) {
		this.#flight = flight
	}

	/** A new WebSocket, as a transport's `open` makes one. */
	readonly open = (_url: string): PgWebSocket => {
		const socket = new FakeSocket(this, this.#session === undefined)
		this.#session ??= socket
		return socket
	}

	/** Delivers the next unit on the session's socket, in this step; one the socket closed before is dropped. */
	deliver(): void {
		const unit = this.pending.shift()
		assert.ok(unit !== undefined, "a unit is delivered only while one is pending")
		this.log.push(`deliver ${unit.query} ${unit.part}`)
		if (this.#session !== undefined && !this.sessionClosed) {
			this.#session.dispatchMessage(unit.bytes)
		}
	}

	/** The server closes the session's connection, cleanly, in this step. */
	peerClose(): void {
		this.log.push("peer close")
		if (this.#session !== undefined && !this.sessionClosed) {
			this.sessionClosed = true
			this.#session.dispatchClose()
		}
	}

	/** Whether a unit can be delivered now. */
	deliverable(): boolean {
		return this.pending.length > 0 && !this.sessionClosed
	}

	/** Whether the unit carrying COMMIT's answer was delivered. */
	commitAnswered(): boolean {
		return Arr.contains(this.log, "deliver COMMIT answer")
	}

	closedBySession(): void {
		if (!this.sessionClosed) {
			this.log.push("session socket closed")
		}
		this.sessionClosed = true
	}

	/** Answers a message of the session's connection past its startup. */
	receive(socket: FakeSocket, message: Buffer): void {
		const type = message[0] ?? 0
		if (type === terminateMessage) {
			socket.closeSoon()
			return
		}
		if (!this.held) {
			if (type === syncMessage) {
				this.#syncs += 1
				socket.deliverSoon(syncAnswer(reapWindowAnswer, this.#syncs))
			}
			return
		}
		this.heldBytes += message.length
		if (type === parseMessage) {
			this.#parsed = true
		} else if (type === queryMessage) {
			this.#simple(keywordOf(message))
		} else if (type === syncMessage) {
			this.#sync()
		}
	}

	#unit(query: string, part: Unit["part"], bytes: Buffer): void {
		this.pending.push({ query, part, bytes })
	}

	#simple(keyword: string): void {
		switch (keyword) {
			case "BEGIN":
			case "START":
				this.#inTransaction = true
				this.#failed = false
				this.#extended = 0
				this.#unit("BEGIN", "answer", Buffer.concat([complete("BEGIN"), readyIn("T")]))
				return
			case "COMMIT":
				this.commitReached = true
				this.log.push("COMMIT reached the server")
				this.#inTransaction = false
				if (this.#failed) {
					this.#unit("COMMIT", "answer", Buffer.concat([complete("ROLLBACK"), readyIn("I")]))
				} else if (this.#flight === "write, COMMIT refused") {
					this.#unit("COMMIT", "answer", errorResponse("40001"))
					this.#unit("COMMIT", "ready", readyIn("I"))
				} else {
					this.#unit("COMMIT", "answer", Buffer.concat([complete("COMMIT"), readyIn("I")]))
				}
				return
			default:
				this.#inTransaction = false
				this.#unit(keyword, "answer", Buffer.concat([complete("ROLLBACK"), readyIn("I")]))
		}
	}

	#sync(): void {
		const index = this.#extended
		this.#extended += 1
		const parsed = this.#parsed ? [frame("1", Buffer.alloc(0))] : []
		this.#parsed = false
		const name = ["lock", "guard", "statement"][index] ?? "statement"
		if (this.#failed) {
			this.#unit(name, "answer", errorResponse("25P02"))
			this.#unit(name, "ready", readyIn("E"))
			return
		}
		if (this.#flight === "write, statement refused" && name === "statement") {
			this.#failed = true
			this.#unit(
				name,
				"answer",
				Buffer.concat([...parsed, frame("2", Buffer.alloc(0)), errorResponse("42P01")])
			)
			this.#unit(name, "ready", readyIn("E"))
			return
		}
		this.#unit(
			name,
			"answer",
			Buffer.concat([
				...parsed,
				frame("2", Buffer.alloc(0)),
				frame("n", Buffer.alloc(0)),
				complete("SELECT 0"),
				readyIn(this.#inTransaction ? "T" : "I")
			])
		)
	}

	/** Records a CancelRequest: one sent after the session's socket closed is the property's to refuse (probe). */
	cancelled(): void {
		this.cancels += 1
		this.log.push("CancelRequest reached the server")
	}
}

/**
 * The fake socket: a runtime's WebSocket as a transport's `open` returns it. The session's dispatches what the case
 * delivers in the step that delivers it; its startup's answer, its lease's answers and a CancelRequest's close come a
 * microtask later, as a runtime dispatches them.
 */
class FakeSocket implements PgWebSocket {
	binaryType: "arraybuffer" | "blob" = "blob"
	readonly #listeners = new Map<string, Array<Listener>>()
	readonly #server: HeldServer
	readonly #session: boolean
	#read = Buffer.alloc(0)
	#started = false
	#closed = false

	constructor(server: HeldServer, session: boolean) {
		this.#server = server
		this.#session = session
		queueMicrotask(() => {
			this.#dispatch("open", {})
		})
	}

	addEventListener(type: "open" | "message" | "close" | "error", listener: Listener): void {
		const listeners = this.#listeners.get(type) ?? []
		listeners.push(listener)
		this.#listeners.set(type, listeners)
	}

	send(data: Uint8Array): void {
		if (this.#closed) {
			if (this.#session) {
				this.#server.sentAfterClose += data.length
			}
			return
		}
		this.#read = Buffer.concat([this.#read, data])
		for (;;) {
			const header = this.#started ? 5 : 8
			if (this.#read.length < header) {
				return
			}
			const length = this.#started ? 1 + this.#read.readInt32BE(1) : this.#read.readInt32BE(0)
			if (this.#read.length < length) {
				return
			}
			const message = this.#read.subarray(0, length)
			this.#read = this.#read.subarray(length)
			if (this.#started) {
				this.#server.receive(this, message)
			} else {
				this.#started = true
				this.#first(message)
			}
		}
	}

	#first(message: Buffer): void {
		if (message.readInt32BE(4) === cancelRequestCode) {
			this.#server.cancelled()
			this.closeSoon()
			return
		}
		this.deliverSoon(
			Buffer.concat([
				authenticationOk,
				frame("K", Buffer.concat([int32(4100), int32(7919)])),
				readyForQuery
			])
		)
	}

	/** The client's close: nothing more is read or sent, and the close event follows a microtask later. */
	close(): void {
		if (this.#closed) {
			return
		}
		this.#closed = true
		if (this.#session) {
			this.#server.closedBySession()
		}
		queueMicrotask(() => {
			this.#dispatch("close", { code: 1000, reason: "", wasClean: true })
		})
	}

	/** A message of the server's, a microtask from now. */
	deliverSoon(bytes: Buffer): void {
		queueMicrotask(() => {
			this.dispatchMessage(bytes)
		})
	}

	/** The server's clean close, a microtask from now. */
	closeSoon(): void {
		queueMicrotask(() => {
			this.dispatchClose()
		})
	}

	dispatchMessage(bytes: Buffer): void {
		if (this.#closed) {
			return
		}
		const copy = Uint8Array.from(bytes)
		this.#dispatch("message", { data: copy.buffer })
	}

	dispatchClose(): void {
		if (this.#closed) {
			return
		}
		this.#closed = true
		if (this.#session) {
			this.#server.sessionClosed = true
		}
		this.#dispatch("close", { code: 1000, reason: "", wasClean: true })
	}

	#dispatch(type: string, event: unknown): void {
		for (const listener of this.#listeners.get(type) ?? []) {
			listener(event)
		}
	}
}

/** One flight a probed session sent: how many times each query answered, and how many times it ended. */
interface Sent {
	readonly answers: Array<number>
	ends: number
}

/**
 * The session a case's call runs on, the leased one's every member but five: four it records, each flight's answers
 * and ends (Session.send), each CancelRequest begun and whether the session had ended by then (Session.cancel), and
 * each destroy (Session.destroy); and its Settle, which proves nothing (unsettled): the pool's settles on a session of
 * its own, a connection this case's one-socket server never accepts, and what a settle proves is judged against a
 * server (test/pg/adapter/commit-settle.test.ts). Underneath, the leased session runs unchanged.
 */
class Probe {
	readonly sent: Array<Sent> = []
	/** CancelRequests begun after the session ended: abandon sending after its session was destroyed. */
	cancelsAfterEnd = 0
	readonly session: SealedSession

	constructor(inner: SealedSession, log: Array<string>) {
		this.session = {
			...inner,
			settle: unsettled,
			cancel: Effect.suspend(() => {
				log.push(`CancelRequest begun on a session ${inner.state()}`)
				if (inner.state() === "ended") {
					this.cancelsAfterEnd += 1
				}
				return inner.cancel
			}),
			destroy: () => {
				log.push("Session.destroy")
				inner.destroy()
			},
			send: (pipeline, onAnswer, onEnd, onCut, onNotice) => {
				const sent: Sent = { answers: Arr.map(pipeline, () => 0), ends: 0 }
				this.sent.push(sent)
				inner.send(
					pipeline,
					(index, answer) => {
						sent.answers[index] = (sent.answers[index] ?? 0) + 1
						onAnswer(index, answer)
					},
					() => {
						sent.ends += 1
						onEnd()
					},
					onCut,
					onNotice
				)
			}
		}
	}
}

/** One turn of the event loop: every nextTick, microtask and immediate due now has run. */
const turn: Effect.Effect<void> = Effect.callback<void>((resume) => {
	const timer = setImmediate(() => {
		resume(Effect.void)
	})
	return Effect.sync(() => {
		clearImmediate(timer)
	})
})

/** One run's state: its server, clock, probe, call, and how its sources stand. */
interface Run {
	readonly server: HeldServer
	readonly clock: HandClock
	readonly probe: Probe
	readonly pool: SessionPool
	readonly deadline: Deadline
	readonly fiber: Fiber.Fiber<ReadonlyArray<BatchOutcome>, FlightFailure>
	readonly fired: Set<Source>
	readonly steps: Array<string>
}

/** What a run's observers read to tell a quiet turn from a busy one. */
const activity = (run: Run): string =>
	Arr.join(
		Arr.map(
			[
				run.server.log.length,
				run.server.pending.length,
				run.server.heldBytes,
				run.server.sentAfterClose,
				run.probe.sent.length,
				Num.sumAll(Arr.map(run.probe.sent, (s) => s.ends + Num.sumAll(s.answers))),
				run.probe.session.state(),
				run.fiber.pollUnsafe() === undefined ? "running" : "done"
			],
			String
		),
		" "
	)

/**
 * Turns the event loop until a turn changes nothing the run records: the run waits at a point, or its call ended. A
 * fixpoint, no count: every schedule of every case reaches the same points, 1115 schedules, when the run instead waits
 * for 2, 3, 4 or 8 quiet turns in a row.
 */
const quiesce = (run: Run): Effect.Effect<void> =>
	Effect.gen(function* () {
		let before = activity(run)
		for (;;) {
			yield* turn
			const now = activity(run)
			if (now === before) {
				return
			}
			before = now
		}
	})

/** Fires `source` in this step. */
const fire = (run: Run, source: Source): void => {
	run.fired.add(source)
	run.steps.push(source)
	switch (source) {
		case "deadline":
			run.server.log.push("deadline passed")
			run.clock.pass(run.deadline.at)
			return
		case "interrupt":
			run.server.log.push("interrupt")
			run.fiber.interruptUnsafe()
			return
		case "peer close":
			run.server.peerClose()
			return
		case "destroy":
			run.server.log.push("destroy by its holder")
			run.probe.session.destroy()
			return
	}
}

/** Takes `step` in this step. */
const take = (run: Run, step: Step): void => {
	switch (step.kind) {
		case "deliver":
			run.steps.push("deliver")
			run.server.deliver()
			return
		case "fire":
			fire(run, step.source)
			return
		case "deliver, then fire":
			run.steps.push("deliver")
			run.server.deliver()
			fire(run, step.source)
			return
		case "fire, then deliver":
			fire(run, step.source)
			run.steps.push("deliver")
			run.server.deliver()
			return
	}
}

/**
 * The steps a run can take at the point it waits at: deliver the next unit while one is pending and the session's
 * socket stands; fire each source not fired yet; and each beside a delivery in one turn, after it, or before it where the
 * source does not end the socket in its own step (a deadline's timer and an interruption act a turn later).
 */
const enabledSteps = (run: Run): ReadonlyArray<Step> => {
	const deliverable = run.server.deliverable()
	const steps: Array<Step> = deliverable ? [{ kind: "deliver" }] : []
	for (const source of sources) {
		if (run.fired.has(source)) {
			continue
		}
		steps.push({ kind: "fire", source })
		if (deliverable) {
			steps.push({ kind: "deliver, then fire", source })
			if (source === "deadline" || source === "interrupt") {
				steps.push({ kind: "fire, then deliver", source })
			}
		}
	}
	return steps
}

/** The statements of `flight`: one statement, a read's or a write's. */
const statement = oneShotStatement(testSql("SELECT 1"), [])

/** The call of `flight` on `session` by `deadline`. */
const callOf = (
	flight: FlightKind,
	session: SealedSession,
	deadline: Deadline
): Effect.Effect<ReadonlyArray<BatchOutcome>, FlightFailure> => {
	switch (flight) {
		case "read":
			return runFramed(session, deadline, readFrame(flightPrologue, noAdvice), [statement])
		case "write":
		case "write, COMMIT refused":
		case "write, statement refused":
			return runFramed(session, deadline, writeFrame(flightPrologue, nothingImmediate, noAdvice), [
				statement
			])
	}
}

/** Where a run stands once it has taken its steps: waiting at a point, with the steps it can take, or ended. */
type Stood =
	| { readonly kind: "waiting"; readonly enabled: ReadonlyArray<Step> }
	| { readonly kind: "ended" }

/** A schedule's text, for a failure's message. */
const scheduleText = (interleaving: Interleaving, run: Run): string =>
	`${interleaving.flight}: ${Arr.join(run.steps, ", ")} | ${Arr.join(run.server.log, "; ")}`

/** The pool's permits, the lease's given back: every permit free and nothing leased, attempting or waiting. */
const allFree: PoolState = { free: 1, attempting: 0, leased: 0, waiting: 0 }

/**
 * Runs `interleaving` along `path`, the steps after its first, from a fresh pool, server and clock; then, where the call
 * has ended, checks every claim of the property (checkEnded), or returns the steps the run can take next.
 */
const runAlong = (interleaving: Interleaving, path: ReadonlyArray<Step>): Effect.Effect<Stood> =>
	Effect.scoped(
		Effect.gen(function* () {
			const clock = new HandClock()
			const server = new HeldServer(interleaving.flight)
			return yield* Effect.provideService(
				Effect.gen(function* () {
					const pool = yield* makePool({
						connection: parsedConnection(
							{
								driver: pgDriver,
								transport: { kind: "webSocket", url: "wss://db.example/splice", open: server.open },
								database: "interleave_db",
								roleSpace: { kind: "stems" }
							},
							"interleave_role"
						),
						startup: servedSession.startup,
						controls: controlTexts(servedSession),
						bounds: { kind: "kept", max: 1 },
						seal: scriptedSeal,
						sla: testLoginSla
					})
					const leaseScope = yield* Scope.make()
					const leased = yield* Effect.flatMap(after(caseSla), pool.lease).pipe(
						Scope.provide(leaseScope),
						Effect.orDie
					)
					const deadline = yield* after(caseSla)
					const probe = new Probe(leased, server.log)
					server.held = true
					const first = interleaving.first
					const fired = new Set<Source>()
					const steps: Array<string> = []
					const before =
						first.kind === "before the call" ? Option.some(first.source) : Option.none()
					if (Option.isSome(before) && before.value === "deadline") {
						fired.add("deadline")
						steps.push("deadline")
						server.log.push("deadline passed")
						clock.pass(deadline.at)
					}
					if (Option.isSome(before) && before.value === "peer close") {
						fired.add("peer close")
						steps.push("peer close")
						server.peerClose()
					}
					if (Option.isSome(before) && before.value === "destroy") {
						fired.add("destroy")
						steps.push("destroy")
						server.log.push("destroy by its holder")
						probe.session.destroy()
					}
					const fiber = yield* Effect.forkDetach(
						callOf(interleaving.flight, probe.session, deadline)
					)
					const run: Run = { server, clock, probe, pool, deadline, fiber, fired, steps }
					if (Option.isSome(before) && before.value === "interrupt") {
						fire(run, "interrupt")
					}
					yield* quiesce(run)
					const schedule: Array<Step> = []
					if (first.kind === "at a point") {
						for (let at = 0; at < first.at; at++) {
							schedule.push({ kind: "deliver" })
						}
						schedule.push(first.step)
					}
					if (first.kind === "none") {
						for (let at = 0; at < unitsOf(interleaving.flight); at++) {
							schedule.push({ kind: "deliver" })
						}
					}
					for (const step of [...schedule, ...path]) {
						if (run.fiber.pollUnsafe() !== undefined) {
							break
						}
						const enabled = enabledSteps(run)
						assert.ok(
							Arr.some(enabled, (e) => stepText(e) === stepText(step)),
							`${scheduleText(interleaving, run)}: the step ${stepText(step)} is one the run can take`
						)
						take(run, step)
						yield* quiesce(run)
					}
					const exit = run.fiber.pollUnsafe()
					if (exit === undefined) {
						const enabled = enabledSteps(run)
						assert.ok(
							enabled.length > 0,
							`${scheduleText(interleaving, run)}: every waiter settles: the call waits with nothing left to happen`
						)
						return { kind: "waiting", enabled } satisfies Stood
					}
					yield* Scope.close(leaseScope, Exit.void)
					yield* quiesce(run)
					const state = yield* pool.state
					checkEnded(interleaving, run, exit, state)
					return { kind: "ended" } satisfies Stood
				}),
				Clock.Clock,
				clock
			)
		})
	)

/** A step's text, for a schedule's record and for comparing steps. */
const stepText = (step: Step): string =>
	step.kind === "deliver" ? "deliver" : `${step.kind} ${step.source}`

/**
 * Every claim of the property on an ended call (see destroy-interleave.test.ts): every flight's waiters settled once,
 * the lease's permit back once, no CancelRequest and no byte after the session ended, a COMMIT whose answer never came
 * read as of unknown fate, and a call whose deadline had passed before it started sending nothing.
 */
const checkEnded = (
	interleaving: Interleaving,
	run: Run,
	exit: Exit.Exit<ReadonlyArray<BatchOutcome>, FlightFailure>,
	state: PoolState
): void => {
	const at = scheduleText(interleaving, run)
	for (const sent of run.probe.sent) {
		assert.ok(
			Arr.every(sent.answers, (n) => n === 1),
			`${at}: every query of every flight answers exactly once: ${Arr.join(Arr.map(sent.answers, String), ",")}`
		)
		assert.equal(
			sent.ends,
			1,
			`${at}: every flight ends exactly once, 'end' after destroy among them`
		)
	}
	assert.deepEqual(state, allFree, `${at}: the lease's permit is back, once`)
	assert.equal(
		run.probe.cancelsAfterEnd,
		0,
		`${at}: abandon begins no CancelRequest once the session ended`
	)
	assert.equal(
		run.server.sentAfterClose,
		0,
		`${at}: nothing is written on the session's closed socket`
	)
	const failure = Exit.isFailure(exit) ? Exit.findError(exit) : Result.fail(undefined)
	const typed = Result.isSuccess(failure) ? Option.some(failure.success) : Option.none()
	const deadlineAlone = !run.fired.has("peer close") && !run.fired.has("destroy")
	if (interleaving.first.kind === "before the call" && interleaving.first.source === "deadline") {
		assert.equal(
			run.server.heldBytes,
			0,
			`${at}: a call whose deadline passed before it sends nothing`
		)
		assert.ok(
			Option.isSome(typed) && typed.value._tag === "FlightTimedOut",
			`${at}: a call whose deadline passed before it fails FlightTimedOut: ${Exit.isFailure(exit) ? Cause.pretty(exit.cause) : "it succeeded"}`
		)
		assert.notEqual(run.probe.session.state(), "ended", `${at}: an unsent call destroys nothing`)
	}
	for (const error of Option.toArray(typed)) {
		const writes = interleaving.flight !== "read"
		if (writes && run.server.commitReached && !run.server.commitAnswered()) {
			/** A refusal the client read before the loss aborted the transaction: the COMMIT behind it only rolled back. */
			const refusedFirst =
				interleaving.flight === "write, statement refused" && error._tag === "BatchRefused"
			assert.ok(
				error._tag === "CommitLost" || refusedFirst,
				`${at}: a COMMIT sent and never answered, no refusal read before it, is of unknown fate, never retryable: ${error._tag}`
			)
			if (deadlineAlone && error._tag === "CommitLost") {
				assert.equal(
					error.why,
					"timedOut",
					`${at}: a COMMIT the deadline cut is CommitLost timedOut`
				)
			}
		}
		if (!writes || !run.server.commitReached) {
			assert.notEqual(
				error._tag,
				"CommitLost",
				`${at}: a read, or a write whose COMMIT never left, commits nothing`
			)
		}
		if (deadlineAlone) {
			assert.notEqual(
				error._tag,
				"ConnectionLost",
				`${at}: a call only its deadline ended reads as timed out, never as a lost connection`
			)
		}
	}
}

/** The schedules a search ran, ended. */
interface Searched {
	readonly schedules: number
}

/**
 * Every schedule from `interleaving`'s first step on: a stateless search, each schedule run from scratch along its
 * path, every step a waiting run can take tried in turn, until each run's call has ended and its claims are checked.
 */
export const explore = (interleaving: Interleaving): Effect.Effect<Searched> =>
	Effect.gen(function* () {
		let schedules = 0
		const stack: Array<ReadonlyArray<Step>> = [[]]
		for (;;) {
			const path = stack.pop()
			if (path === undefined) {
				return { schedules }
			}
			const stood = yield* runAlong(interleaving, path)
			switch (stood.kind) {
				case "ended":
					schedules += 1
					continue
				case "waiting":
					for (const step of stood.enabled) {
						stack.push([...path, step])
					}
			}
		}
	})

/** The first steps of a flight's cases: before the call, and at each point before its last unit, every step there. */
export const firstsOf = (flight: FlightKind): Arr.NonEmptyReadonlyArray<First> => {
	const firsts: Arr.NonEmptyArray<First> = [{ kind: "none" }]
	for (const source of sources) {
		firsts.push({ kind: "before the call", source })
	}
	for (let at = 0; at < unitsOf(flight); at++) {
		for (const source of sources) {
			firsts.push({ kind: "at a point", at, step: { kind: "fire", source } })
			firsts.push({ kind: "at a point", at, step: { kind: "deliver, then fire", source } })
			if (source === "deadline" || source === "interrupt") {
				firsts.push({ kind: "at a point", at, step: { kind: "fire, then deliver", source } })
			}
		}
	}
	return firsts
}
