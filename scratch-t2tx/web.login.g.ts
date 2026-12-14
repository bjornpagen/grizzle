// Hand-written spec of what Grizzle.Emit.Session prints for the protocol fixture's login (`web`). Session part only;
// the error classes and classifiers are T2-ERRORS' (stand-ins below, marked).
import { Cause, Clock, Context, Deferred, Duration, Effect, Exit, Layer } from "effect"
import type { PgAnswer, PgCopyLease, PgCopyTransport, PgFailure, PgLease, PgOutcome, PgTransport } from "./transport.g.d.ts"
import { Data } from "effect"

// ---- session tags and state (printed: the login's name in each key)

/** The moment a call must end by, in monotonic nanoseconds. */
export class Deadline extends Context.Service<Deadline, { readonly at: bigint }>()("grizzle/web/Deadline") {}

/** A deadline `millis` from now, to provide as Deadline: `Effect.provideServiceEffect(call, Deadline, deadlineIn(500))`. */
export const deadlineIn = (millis: number): Effect.Effect<{ readonly at: bigint }> =>
	Effect.map(Clock.monotonicTimeNanos, (now) => ({ at: now + BigInt(Math.max(0, Math.floor(millis))) * 1000000n }))

/** Who a call runs as. */
export type Principal = { readonly role: Role; readonly dbRole: string; readonly claims: string }

/** A fact learned once per session: not yet, being learned by one call every other call awaits, or learned. */
export type Facts =
	| { readonly tag: "Unknown" }
	| { readonly tag: "Learning"; readonly answer: Deferred.Deferred<void, Unavailable> }
	| { readonly tag: "Known" }

/** The binding's lease: not held, being taken by one call, held since `grantedAt` (a renewal running or not), or refused for good. */
export type Binding =
	| { readonly tag: "Unbound" }
	| { readonly tag: "Binding"; readonly answer: Deferred.Deferred<void, BindingRefused | Unavailable> }
	| { readonly tag: "Bound"; readonly grantedAt: number; readonly renewal: "idle" | "running" }
	| { readonly tag: "Refused"; readonly error: BindingRefused }

/** What a session learned and keeps: two cells, written only by this module. */
export type SessionState = { facts: Facts; binding: Binding }

export type Session = { readonly transport: PgTransport; readonly state: SessionState }

export type CopySession = { readonly transport: PgCopyTransport; readonly state: SessionState }

/** A session's state, learned nothing yet: one per pool, or per Worker isolate. */
export const sessionState = (): SessionState => ({ facts: { tag: "Unknown" }, binding: { tag: "Unbound" } })

export class QueryDb extends Context.Service<QueryDb, Session>()("grizzle/web/QueryDb") {}

export class CopyDb extends Context.Service<CopyDb, CopySession>()("grizzle/web/CopyDb") {}

export const queryDb = (transport: PgTransport, state: SessionState): Layer.Layer<QueryDb> =>
	Layer.succeed(QueryDb, { transport, state })

export const copyDb = (transport: PgCopyTransport, state: SessionState): Layer.Layer<CopyDb> =>
	Layer.succeed(CopyDb, { transport, state })

// ---- leaf primitives (chunks: no login constant)

/** How a call's messages ended: every answer, the first failure and its index, or nothing by the deadline (at the index of the message left owed). */
type Ran =
	| { readonly tag: "Answered"; readonly answers: ReadonlyArray<PgAnswer> }
	| { readonly tag: "Failed"; readonly failure: PgFailure; readonly at: number }
	| { readonly tag: "Silent"; readonly at: number }

/** The first failure that is not 25P02 (in failed transaction), else the first; every answer when none failed. */
const firstFailure = (outcomes: ReadonlyArray<PgOutcome>): Ran =>
	outcomes.reduce((ran: Ran, o: PgOutcome, at: number): Ran => {
		if (o.tag === "Answered") {
			return ran.tag === "Answered" ? { tag: "Answered", answers: ran.answers.concat([o.answer]) } : ran
		}
		if (ran.tag === "Answered") {
			return { tag: "Failed", failure: o.failure, at }
		}
		if (ran.tag === "Failed" && ran.failure.tag === "Server" && ran.failure.code === "25P02" && (o.failure.tag === "Lost" || o.failure.code !== "25P02")) {
			return { tag: "Failed", failure: o.failure, at }
		}
		return ran
	}, answeredNone)

/** No message answered yet. */
const answeredNone: Ran = { tag: "Answered", answers: [] }

/** Silence past the deadline, owed at message `at`. */
const silentAt = (at: number): Ran => ({ tag: "Silent", at })

/** What remains of the call's deadline: zero once it passed. */
const remaining: Effect.Effect<Duration.Duration, never, Deadline> = Effect.flatMap(Deadline, (d) =>
	Effect.map(Clock.monotonicTimeNanos, (now) => Duration.nanos(d.at > now ? d.at - now : 0n))
)

/** Every message's outcome, waited for until the deadline plus `grace`; silent past it, owed at `owed`. */
const waitAll = (messages: ReadonlyArray<Promise<PgOutcome>>, grace: Duration.Duration, owed: number): Effect.Effect<Ran, never, Deadline> =>
	Effect.flatMap(remaining, (left) =>
		Effect.timeoutOrElse(Effect.map(Effect.promise(() => Promise.all(messages)), firstFailure), {
			duration: Duration.sum(left, grace),
			orElse: () => Effect.succeed(silentAt(owed))
		})
	)

/** A lease, waited for no longer than the deadline. */
const acquiredWithin = (session: Session): Effect.Effect<PgLease, Unavailable, Deadline> =>
	Effect.flatMap(remaining, (left) =>
		Effect.timeoutOrElse(Effect.mapError(session.transport.acquire, (e) => unavailable(e.phase, e.detail)), {
			duration: left,
			orElse: () => Effect.fail(unavailable("deadline", "no connection was free by the deadline"))
		})
	)

/** Runs `use` on a leased connection, given back clean only when every message was answered, destroyed otherwise (an interruption included). */
const leased = (session: Session, use: (lease: PgLease) => Effect.Effect<Ran, never, Deadline>): Effect.Effect<Ran, Unavailable, Deadline> =>
	Effect.acquireUseRelease(acquiredWithin(session), use, (lease, exit) =>
		lease.release(Exit.isSuccess(exit) && exit.value.tag === "Answered" ? "clean" : "destroy")
	)

/** The first row's cells of a fixed statement's answer. */
const firstRow = (ran: { readonly answers: ReadonlyArray<PgAnswer> }): ReadonlyArray<string> =>
	ran.answers.flatMap((a) => a.rows).flatMap((row, i) => (i === 0 ? row : []))

// ---- the login's session (printed: each fixed statement's name and text, and each constant, inline)

/**
 * The handshake's row: mode, recorded mode, server_version_num, plan_cache_mode, jit, geqo, geqo_threshold,
 * join_collapse_limit, from_collapse_limit, the stash name. Refused when a setting is not what grizzle requires; a
 * changed plan-advice mode is logged (`grizzle verify` records each mode's verdicts; the lease refuses an unverified one).
 */
const settingsOf = (cells: ReadonlyArray<string>): Effect.Effect<void, Unavailable> => {
	if (cells.length !== 10) {
		return Effect.die(new Error("the handshake answers 10 columns, not " + String(cells.length)))
	}
	if (Number(cells[2]) < 190000) {
		return refusedSetting("server_version_num", String(cells[2]))
	}
	if (cells[3] !== "force_generic_plan") {
		return refusedSetting("plan_cache_mode", String(cells[3]))
	}
	if (cells[4] === "t") {
		return refusedSetting("jit", "on")
	}
	if (cells[5] === "t" && Number(cells[6]) <= 8) {
		return refusedSetting("geqo_threshold", String(cells[6]))
	}
	if (Number(cells[7]) < 8) {
		return refusedSetting("join_collapse_limit", String(cells[7]))
	}
	if (Number(cells[8]) < 8) {
		return refusedSetting("from_collapse_limit", String(cells[8]))
	}
	if (cells[9] !== "") {
		return refusedSetting("pg_stash_advice.stash_name", String(cells[9]))
	}
	if (cells[0] !== cells[1]) {
		return Effect.logWarning("PlanAdviceModeChanged", { recorded: String(cells[1]), server: String(cells[0]) })
	}
	return Effect.void
}

/** A server setting grizzle refuses to run under. */
const refusedSetting = (setting: string, value: string): Effect.Effect<never, Unavailable> =>
	Effect.fail(unavailable("handshake", setting + " = " + value + " is not what grizzle requires"))

/** The handshake, run by the one call that learns the session's facts. */
const handshake = (session: Session): Effect.Effect<void, Unavailable, Deadline> =>
	Effect.flatMap(
		leased(session, (lease) => waitAll([lease.connection.statement("s_handshake", "SELECT handshake()", [])], Duration.zero, 0)),
		(ran) => {
			switch (ran.tag) {
				case "Silent":
					return Effect.fail(unavailable("handshake", "the handshake did not answer by the deadline"))
				case "Failed":
					return Effect.fail(unavailable("handshake", ran.failure.message))
				case "Answered":
					return Effect.andThen(
						settingsOf(firstRow(ran)),
						session.transport.reach.tag === "Hyperdrive" ? probeCache(session) : Effect.void
					)
			}
		}
	)

/**
 * The Hyperdrive cache probe: read, bump, read, each in autocommit, in one pipeline. The same answer twice means the
 * binding caches reads, which writes do not invalidate and the fence could not trust: refused.
 */
const probeCache = (session: Session): Effect.Effect<void, Unavailable, Deadline> =>
	Effect.flatMap(
		leased(session, (lease) =>
			waitAll(
				[
					lease.connection.statement("s_probe_read", "SELECT n FROM probe", []),
					lease.connection.statement("s_probe_bump", "SELECT bump()", []),
					lease.connection.statement("s_probe_read", "SELECT n FROM probe", [])
				],
				Duration.zero,
				0
			)
		),
		(ran) => {
			switch (ran.tag) {
				case "Silent":
					return Effect.fail(unavailable("handshake", "the cache probe did not answer by the deadline"))
				case "Failed":
					return Effect.fail(unavailable("handshake", ran.failure.message))
				case "Answered": {
					return JSON.stringify(ran.answers[0]) === JSON.stringify(ran.answers[2])
						? Effect.fail(unavailable("cache", "the Hyperdrive binding caches reads; grizzle needs --caching-disabled"))
						: Effect.void
				}
			}
		}
	)

/** The cache probe on its own, for a deploy gate: Unavailable `cache` when the session's binding caches reads. */
export const probeCacheOf: Effect.Effect<void, Unavailable, QueryDb | Deadline> = Effect.flatMap(QueryDb, probeCache)

/** The one Deferred every call awaiting the handshake reads. */
const factsAnswer = (): Deferred.Deferred<void, Unavailable> => Deferred.makeUnsafe()

/** The server's facts, learned once per session: the first call runs the handshake, every other call awaits it. */
const factsOf = (session: Session): Effect.Effect<void, Unavailable, Deadline> =>
	Effect.suspend(() => {
		const learned = session.state.facts
		switch (learned.tag) {
			case "Known":
				return Effect.void
			case "Learning":
				return Deferred.await(learned.answer)
			case "Unknown": {
				const answer = factsAnswer()
				session.state.facts = { tag: "Learning", answer }
				return Effect.onExit(handshake(session), (exit) => {
					session.state.facts = Exit.isSuccess(exit) ? { tag: "Known" } : { tag: "Unknown" }
					return Deferred.done(
						answer,
						Exit.isSuccess(exit) || Cause.hasFails(exit.cause) ? exit : Exit.fail(unavailable("handshake", "the handshake did not finish"))
					)
				})
			}
		}
	})

/** The fence's diagnosis on a fresh lease, as the login: fails with why the installation does not serve the binding. */
const diagnose = (session: Session): Effect.Effect<never, Stale | Unavailable, Deadline> =>
	Effect.flatMap(
		leased(session, (lease) => waitAll([lease.connection.statement("s_diagnose", "SELECT diagnose($1)", ["c_1"])], Duration.zero, 0)),
		(ran) => {
			switch (ran.tag) {
				case "Silent":
					return Effect.fail(unavailable("deadline", "the fence's diagnosis did not answer by the deadline"))
				case "Failed":
					return diagnosisFailed(ran.failure)
				case "Answered": {
					const cells = firstRow(ran)
					return cells.length === 0 ? Effect.die(new Error("the fence's diagnosis answers one cell")) : staleOf(String(cells[0]))
				}
			}
		}
	)

/** One lease of the binding on a lease of its own, within the deadline. */
const takeLease = (session: Session): Effect.Effect<void, BindingRefused | Unavailable, Deadline> =>
	Effect.flatMap(
		leased(session, (lease) =>
			waitAll([lease.connection.statement("s_lease", "SELECT lease_binding($1, $2)", [session.transport.deploymentId, "f_1"])], Duration.zero, 0)
		),
		(ran) => {
			switch (ran.tag) {
				case "Silent":
					return Effect.fail(unavailable("deadline", "the lease did not answer by the deadline"))
				case "Failed":
					return leaseFailed(ran.failure)
				case "Answered":
					return Effect.void
			}
		}
	)

/** Awaits the lease another call is taking, within this call's own deadline. */
const awaitLease = (answer: Deferred.Deferred<void, BindingRefused | Unavailable>): Effect.Effect<void, BindingRefused | Unavailable, Deadline> =>
	Effect.flatMap(remaining, (left) =>
		Effect.timeoutOrElse(Deferred.await(answer), {
			duration: left,
			orElse: () => Effect.fail(unavailable("deadline", "the binding's lease did not settle by the deadline"))
		})
	)

/** The binding after a first lease ended at `now`: held, refused for good, or not held. */
const settledBinding = (exit: Exit.Exit<void, BindingRefused | Unavailable>, now: number): Binding => {
	if (Exit.isSuccess(exit)) {
		return { tag: "Bound", grantedAt: now, renewal: "idle" }
	}
	const error = Cause.squash(exit.cause)
	if (error instanceof BindingRefused) {
		return { tag: "Refused", error }
	}
	return { tag: "Unbound" }
}

/** What a waiter answers: the first lease's outcome, an interruption of the taking call a retry-safe Unavailable. */
const awaitedExit = (exit: Exit.Exit<void, BindingRefused | Unavailable>): Exit.Exit<void, BindingRefused | Unavailable> =>
	Exit.isSuccess(exit) || Cause.hasFails(exit.cause) || !Cause.hasInterruptsOnly(exit.cause)
		? exit
		: Exit.fail(unavailable("connection", "the call taking the binding's lease was interrupted"))

/** The one Deferred every call awaiting the first lease reads. */
const leaseAnswer = (): Deferred.Deferred<void, BindingRefused | Unavailable> => Deferred.makeUnsafe()

/** Takes the lease as the one call every other awaits, settling the session's binding however it ends. */
const firstLease = (
	session: Session,
	restore: (effect: Effect.Effect<void, BindingRefused | Unavailable, Deadline>) => Effect.Effect<void, BindingRefused | Unavailable, Deadline>
): Effect.Effect<void, BindingRefused | Unavailable, Deadline> => {
	const answer = leaseAnswer()
	session.state.binding = { tag: "Binding", answer }
	return Effect.onExit(restore(takeLease(session)), (exit) =>
		Effect.flatMap(Clock.currentTimeMillis, (now) => {
			session.state.binding = settledBinding(exit, now)
			return Deferred.done(answer, awaitedExit(exit))
		})
	)
}

/** One background renewal of a held lease: a grant moves `grantedAt`, a GZ801 refuses the session, anything else waits. */
const renewal = (session: Session, grantedAt: number): Effect.Effect<void> =>
	Effect.provideServiceEffect(takeLease(session), Deadline, deadlineIn(20)).pipe(
		Effect.andThen(Clock.currentTimeMillis),
		Effect.flatMap((now) =>
			Effect.sync(() => {
				session.state.binding = { tag: "Bound", grantedAt: now, renewal: "idle" }
			})
		),
		Effect.catchTag("BindingRefused", (error) =>
			Effect.andThen(
				Effect.sync(() => {
					session.state.binding = { tag: "Refused", error }
				}),
				Effect.logError("BindingRefused", error)
			)
		),
		Effect.catchCause((cause) =>
			Effect.andThen(
				Effect.sync(() => {
					session.state.binding = { tag: "Bound", grantedAt, renewal: "idle" }
				}),
				Effect.logWarning("BindingLeaseRenewalFailed", cause)
			)
		)
	)

/**
 * The binding's lease before a call. None held (the first call, or a lease past its lifetime): the call takes it as the
 * one taker, every other call awaiting it within its own deadline. Held: renewed in the background, one renewal at a
 * time, once a quarter of its lifetime has passed. A GZ801 refuses every later call. The state changes and the first
 * lease's settling run uninterruptibly.
 */
const bound = (session: Session): Effect.Effect<void, BindingRefused | Unavailable, Deadline> =>
	Effect.uninterruptibleMask((restore) =>
		Effect.flatMap(Clock.currentTimeMillis, (now) => {
			const binding = session.state.binding
			switch (binding.tag) {
				case "Refused":
					return Effect.fail(binding.error)
				case "Binding":
					return restore(awaitLease(binding.answer))
				case "Unbound":
					return firstLease(session, restore)
				case "Bound": {
					if (now - binding.grantedAt >= 3600000) {
						return firstLease(session, restore)
					}
					if (now - binding.grantedAt < 900000 || binding.renewal === "running") {
						return Effect.void
					}
					session.state.binding = { tag: "Bound", grantedAt: binding.grantedAt, renewal: "running" }
					return Effect.asVoid(Effect.forkIn(renewal(session, binding.grantedAt), session.transport.scope))
				}
			}
		})
	)

/** The server answered BEGIN or COMMIT with another command: a rollback by construction, a protocol violation (08P01). */
const protocolViolation = (message: string): Ran => ({
	tag: "Failed",
	failure: { tag: "Server", code: "08P01", constraint: "", detail: "", hint: "", message, fatal: false },
	at: 0
})

/** A transaction's answers checked: BEGIN answered BEGIN and COMMIT answered COMMIT (a load's answers: BEGIN, the prologue, the apply, COMMIT). */
const checked = (ran: Ran): Ran => {
	if (ran.tag !== "Answered") {
		return ran
	}
	const commands = ran.answers.map((a) => a.command)
	if (commands[0] !== "BEGIN") {
		return protocolViolation("BEGIN answered " + String(commands[0]))
	}
	if (commands[3] !== "COMMIT") {
		return protocolViolation("COMMIT answered " + String(commands[3]))
	}
	return ran
}

/**
 * One call's transaction in one pipeline: `begin`, the login's prologue (the deadline's remainder its timeouts), the
 * statement, COMMIT. Past the deadline a direct connection asks the server to cancel, then waits up to the login's SLA
 * (20 ms) for its answer. The lease goes back clean only when all four answered.
 */
const transact = (
	session: Session,
	who: Principal,
	begin: string,
	name: string,
	text: string,
	advice: string,
	params: ReadonlyArray<string | Uint8Array>
): Effect.Effect<Ran, BindingRefused | Unavailable, Deadline> =>
	Effect.andThen(Effect.andThen(bound(session), factsOf(session)), remaining).pipe(
		Effect.flatMap((left) =>
			Duration.isZero(left)
				? Effect.fail(unavailable("deadline", "the deadline passed before the call was sent"))
				: leased(session, (lease) => {
						const messages = [
							lease.connection.utility(begin),
							lease.connection.statement("s_prologue", "SELECT prologue($1, $2, $3, $4, $5)", [
								who.dbRole,
								String(Math.max(1, Math.floor(Duration.toMillis(left)))),
								who.claims,
								advice,
								"c_1"
							]),
							lease.connection.statement(name, text, params),
							lease.connection.utility("COMMIT")
						]
						return Effect.flatMap(waitAll(messages, Duration.zero, 3), (first) => {
							if (first.tag !== "Silent") {
								return Effect.succeed(checked(first))
							}
							return Effect.andThen(
								session.transport.reach.tag === "Direct" ? session.transport.reach.cancel(lease) : Effect.void,
								Effect.map(waitAll(messages, Duration.millis(20), 3), checked)
							)
						})
					})
		)
	)

/** A read's rows: BEGIN READ ONLY, the prologue, the statement, COMMIT; its failure classified by the message that failed. */
export const txRead = (
	session: Session,
	who: Principal,
	name: string,
	text: string,
	advice: string,
	params: ReadonlyArray<string | Uint8Array>
): Effect.Effect<ReadonlyArray<ReadonlyArray<string>>, DomainRefused | Stale | Unavailable | AccessRefused | BindingRefused, Deadline> =>
	Effect.flatMap(transact(session, who, "BEGIN READ ONLY", name, text, advice, params), (ran) => {
		switch (ran.tag) {
			case "Answered":
				return Effect.succeed(statementRows(ran))
			case "Failed":
				return readFailed(session, who, ran.failure, ran.at)
			case "Silent":
				return Effect.fail(unavailable("deadline", `${name} did not answer by the deadline`))
		}
	})

/** A read's own outcome, unclassified (a refused write's violating read classifies its own failure). */
export type ReadOutcome =
	| { readonly tag: "Answered"; readonly rows: ReadonlyArray<ReadonlyArray<string>> }
	| { readonly tag: "Failed"; readonly failure: PgFailure; readonly at: number }

export const txReadOutcome = (
	session: Session,
	who: Principal,
	name: string,
	text: string,
	advice: string,
	params: ReadonlyArray<string | Uint8Array>
): Effect.Effect<ReadOutcome, Unavailable | BindingRefused, Deadline> =>
	Effect.flatMap(transact(session, who, "BEGIN READ ONLY", name, text, advice, params), (ran: Ran): Effect.Effect<ReadOutcome, Unavailable> => {
		switch (ran.tag) {
			case "Answered":
				return Effect.succeed({ tag: "Answered", rows: statementRows(ran) })
			case "Failed":
				return Effect.succeed({ tag: "Failed", failure: ran.failure, at: ran.at })
			case "Silent":
				return Effect.fail(unavailable("deadline", `${name} did not answer by the deadline`))
		}
	})

/**
 * A write's outcome: committed with the statement's rows, or failed at a message (the program's refusals, then
 * writeFailed, classify it). Silent past the deadline and its grace, once COMMIT was handed over, is CommitUnknown.
 */
export type WriteOutcome =
	| { readonly tag: "Committed"; readonly rows: ReadonlyArray<ReadonlyArray<string>> }
	| { readonly tag: "Failed"; readonly failure: PgFailure; readonly at: number }

export const txWrite = (
	session: Session,
	who: Principal,
	name: string,
	text: string,
	advice: string,
	params: ReadonlyArray<string | Uint8Array>
): Effect.Effect<WriteOutcome, Unavailable | BindingRefused | CommitUnknown, Deadline> =>
	Effect.flatMap(transact(session, who, "BEGIN", name, text, advice, params), (ran: Ran): Effect.Effect<WriteOutcome, CommitUnknown> => {
		switch (ran.tag) {
			case "Answered":
				return Effect.succeed({ tag: "Committed", rows: statementRows(ran) })
			case "Failed":
				return Effect.succeed({ tag: "Failed", failure: ran.failure, at: ran.at })
			case "Silent":
				return Effect.fail(new CommitUnknown({ retry: "never", phase: "deadline" }))
		}
	})

const statementRows = (ran: { readonly answers: ReadonlyArray<PgAnswer> }): ReadonlyArray<ReadonlyArray<string>> =>
	ran.answers.flatMap((a, i) => (i === 2 ? a.rows : []))

/** A load's lease: like `leased`, on the COPY transport. */
const copyLeased = (session: CopySession, use: (lease: PgCopyLease) => Effect.Effect<Ran, never, Deadline>): Effect.Effect<Ran, Unavailable, Deadline> =>
	Effect.acquireUseRelease(
		Effect.flatMap(remaining, (left) =>
			Effect.timeoutOrElse(Effect.mapError(session.transport.acquire, (e) => unavailable(e.phase, e.detail)), {
				duration: left,
				orElse: () => Effect.fail(unavailable("deadline", "no connection was free by the deadline"))
			})
		),
		use,
		(lease, exit) => lease.release(Exit.isSuccess(exit) && exit.value.tag === "Answered" ? "clean" : "destroy")
	)

/** The next message of a load, sent once every message before it answered; its answer kept when `kept`. */
const thenSent = (prior: Ran, at: number, kept: boolean, send: () => Promise<PgOutcome>): Effect.Effect<Ran, never, Deadline> => {
	if (prior.tag !== "Answered") {
		return Effect.succeed(prior)
	}
	return Effect.map(waitAll([send()], Duration.zero, at), (ran: Ran): Ran => {
		if (ran.tag !== "Answered") {
			return ran
		}
		return { tag: "Answered", answers: kept ? prior.answers.concat(ran.answers) : prior.answers }
	})
}

/** One staging table's COPY: its `COPY … FROM STDIN (FORMAT binary)` text and its chunks. */
export type Copy = { readonly copy: string; readonly chunks: Iterable<Uint8Array> }

/**
 * A load: on a client out of pipeline mode, BEGIN, the prologue, each staging table's COPY, the apply call, COMMIT,
 * each awaited. The lease is given back (destroyed unless all answered) before any failure is classified, so a pool of
 * one serves the diagnosis. Before COMMIT was sent a lost connection or silence rolled back (Unavailable); after it,
 * silence is CommitUnknown and a lost connection the program's to classify (CommitUnknown).
 */
export const txLoad = (
	session: CopySession,
	who: Principal,
	name: string,
	text: string,
	advice: string,
	params: ReadonlyArray<string | Uint8Array>,
	copies: ReadonlyArray<Copy>
): Effect.Effect<WriteOutcome, Unavailable | BindingRefused | CommitUnknown, Deadline> =>
	Effect.andThen(Effect.andThen(bound(session), factsOf(session)), remaining).pipe(
		Effect.flatMap((left) =>
			Duration.isZero(left)
				? Effect.fail(unavailable("deadline", "the deadline passed before the call was sent"))
				: copyLeased(session, (lease) =>
						Effect.flatMap(waitAll([lease.connection.utility("BEGIN")], Duration.zero, 0), (begun) =>
							Effect.flatMap(
								thenSent(begun, 1, true, () =>
									lease.connection.statement("s_prologue", "SELECT prologue($1, $2, $3, $4, $5)", [
										who.dbRole,
										String(Math.max(1, Math.floor(Duration.toMillis(left)))),
										who.claims,
										advice,
										"c_1"
									])
								),
								(prologued) =>
									Effect.flatMap(
										Effect.reduce(copies, () => prologued, (ran, c) => thenSent(ran, 2, false, () => lease.copyIn(c.copy, c.chunks))),
										(copied) =>
											Effect.flatMap(thenSent(copied, 2, true, () => lease.connection.statement(name, text, params)), (applied) =>
												Effect.map(thenSent(applied, 3, true, () => lease.connection.utility("COMMIT")), checked)
											)
									)
							)
						)
					)
		),
		Effect.flatMap((ran: Ran): Effect.Effect<WriteOutcome, Unavailable | CommitUnknown> => {
			switch (ran.tag) {
				case "Answered":
					return Effect.succeed({ tag: "Committed", rows: statementRows(ran) })
				case "Failed":
					return ran.failure.tag === "Lost" && ran.at < 3
						? Effect.fail(unavailable("connection", ran.failure.message))
						: Effect.succeed({ tag: "Failed", failure: ran.failure, at: ran.at })
				case "Silent":
					return ran.at < 3
						? Effect.fail(unavailable("deadline", name + " did not finish by the deadline"))
						: Effect.fail(new CommitUnknown({ retry: "never", phase: "deadline" }))
			}
		})
	)

// ---- STAND-IN for T2-ERRORS (research/BOUNDARY/T2-ERRORS-API.md draft 1), not T2-TX's

export type Role = "author"
export type StaleReason = "Behind" | "Migrating" | "Migrated" | "Incompatible"
export type UnavailablePhase = "connect" | "credentials" | "handshake" | "cache" | "deadline" | "connection" | "server" | "live"
export type AccessCause =
	| { readonly tag: "Privilege"; readonly at: "role"; readonly detail: string }
	| { readonly tag: "Privilege"; readonly at: "statement"; readonly detail: string }
export type BindingRefusal =
	| { readonly kind: "unrecorded"; readonly contract: string }
	| { readonly kind: "unverified"; readonly fingerprint: string }
	| { readonly kind: "not-live" | "definition-differs" | "wrong-owner" | "not-released"; readonly owner: string; readonly relation: string }
export type ViolatingRows = { readonly tag: "Confirmed"; readonly keys: ReadonlyArray<string> } | { readonly tag: "ConcurrentChange" }
export class DomainRefused extends Data.TaggedError("DomainRefused")<{ readonly domain: string }> {}
export class Stale extends Data.TaggedError("Stale")<{ readonly reason: StaleReason }> {}
export class Unavailable extends Data.TaggedError("Unavailable")<{ readonly retry: "safe"; readonly phase: UnavailablePhase; readonly detail: string }> {}
export class CommitUnknown extends Data.TaggedError("CommitUnknown")<{ readonly retry: "never"; readonly phase: "deadline" | "connection" }> {}
export class Refused extends Data.TaggedError("Refused")<{ readonly constraint: string; readonly violating: ViolatingRows }> {}
export class AccessRefused extends Data.TaggedError("AccessRefused")<{ readonly retry: "never"; readonly role: Role; readonly cause: AccessCause }> {}
export class BindingRefused extends Data.TaggedError("BindingRefused")<{ readonly retry: "never"; readonly refusal: BindingRefusal }> {}
export const unavailable = (phase: UnavailablePhase, detail: string): Unavailable => new Unavailable({ retry: "safe", phase, detail })
export const unclaimed = (session: Session, failure: PgFailure): Effect.Effect<never, DomainRefused | Stale | Unavailable, Deadline> => {
	if (failure.tag === "Lost") {
		return Effect.fail(unavailable("connection", failure.message))
	}
	switch (failure.code) {
		case "23514":
			switch (failure.constraint) {
				case "ItemId_check":
					return Effect.fail(new DomainRefused({ domain: "ItemId" }))
			}
			return diagnose(session)
		case "GZ001":
			if (failure.constraint === "grizzle_fence") {
				return diagnose(session)
			}
			break
		case "0A000":
		case "26000":
		case "42P05":
		case "42883":
		case "42P01":
		case "42703":
		case "XX000":
			return diagnose(session)
		case "57014":
		case "55P03":
		case "25P04":
			return Effect.fail(unavailable("deadline", failure.code + ": " + failure.message))
	}
	if (failure.code.startsWith("23")) {
		return diagnose(session)
	}
	return Effect.fail(unavailable("server", failure.code + ": " + failure.message))
}
export const readFailed = (session: Session, who: Principal, failure: PgFailure, at: number): Effect.Effect<never, DomainRefused | Stale | Unavailable | AccessRefused, Deadline> => {
	if (failure.tag === "Lost") {
		return Effect.fail(unavailable("connection", failure.message))
	}
	if (failure.code === "42501" && at === 1) {
		return Effect.fail(new AccessRefused({ retry: "never", role: who.role, cause: { tag: "Privilege", at: "role", detail: failure.message } }))
	}
	if (failure.code === "42501" && at === 2) {
		return Effect.fail(new AccessRefused({ retry: "never", role: who.role, cause: { tag: "Privilege", at: "statement", detail: failure.message } }))
	}
	return unclaimed(session, failure)
}
export const writeFailed = (session: Session, who: Principal, failure: PgFailure, at: number): Effect.Effect<never, DomainRefused | Stale | Unavailable | AccessRefused | CommitUnknown, Deadline> =>
	failure.tag === "Lost" || (failure.fatal && at === 3) ? Effect.fail(new CommitUnknown({ retry: "never", phase: "connection" })) : readFailed(session, who, failure, at)
const leaseFailed = (failure: PgFailure): Effect.Effect<never, BindingRefused | Unavailable> => {
	if (failure.tag === "Lost") {
		return Effect.fail(unavailable("connection", failure.message))
	}
	if (failure.code !== "GZ801") {
		return Effect.fail(unavailable("server", failure.message))
	}
	switch (failure.hint) {
		case "unrecorded":
			return Effect.fail(new BindingRefused({ retry: "never", refusal: { kind: "unrecorded", contract: failure.detail } }))
		case "unverified":
			return Effect.fail(new BindingRefused({ retry: "never", refusal: { kind: "unverified", fingerprint: failure.detail } }))
		case "not-live":
		case "definition-differs":
		case "wrong-owner":
		case "not-released": {
			const [owner, relation] = failure.detail.slice(1, -1).split(",")
			return Effect.fail(new BindingRefused({ retry: "never", refusal: { kind: failure.hint, owner: owner ?? "", relation: relation ?? "" } }))
		}
	}
	return Effect.die(new Error("a binding refusal's hint is one of six kinds, not " + failure.hint))
}
const diagnosisFailed = (failure: PgFailure): Effect.Effect<never, Stale | Unavailable> =>
	failure.tag === "Server" && (failure.code === "3F000" || failure.code === "42P01")
		? Effect.fail(new Stale({ reason: "Behind" }))
		: Effect.fail(unavailable(failure.tag === "Server" ? "server" : "connection", failure.message))
const staleOf = (cell: string): Effect.Effect<never, Stale> => {
	switch (cell) {
		case "Behind":
		case "Migrating":
		case "Migrated":
		case "Incompatible":
			return Effect.fail(new Stale({ reason: cell }))
	}
	return Effect.die(new Error("the fence's diagnosis answers one stale reason"))
}
