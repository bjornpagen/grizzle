/**
 * The interpreter: runs each program case by its protocol (docs/generated-module.md section 5) over a Session, and
 * classifies every outcome into the case's error union. Its only SQL is the transaction-control words the protocols
 * name; every other statement is the generated module's.
 */
import {
	Array as Arr,
	Cause,
	Clock,
	Data,
	Deferred,
	Duration,
	Effect,
	Exit,
	Option,
	PubSub,
	Queue,
	Stream,
	String as Str
} from "effect"
import { Deadline, remaining } from "#run/deadline.ts"
import {
	CommitUnknown,
	DomainRefused,
	InputRefused,
	type ReadError,
	type RefusedFor,
	refused,
	Stale,
	Unavailable,
	type ViolatingRows,
	type WriteError
} from "#run/errors.ts"
import { LiveDb } from "#run/live/leader.ts"
import type { Tuple } from "#run/live/pgoutput.ts"
import { type Answer, type Failure, failureOf, type StatementFailed } from "#run/pg.ts"
import type {
	Edge,
	Encoded,
	Load,
	Page,
	BidirectionalFrom,
	PageCall,
	PageForm,
	PageFormTag,
	PageRequest,
	PlanVerdict,
	PageOf,
	Param,
	Principal,
	Read,
	Refusal,
	Role,
	Statement,
	StaleReason,
	Prepared,
	Watch,
	Write
} from "#run/program.ts"
import {
	CopyDb,
	handshakeFacts,
	type Lease,
	QueryDb,
	type ServerFacts,
	type Session
} from "#run/session.ts"
import * as wire from "#run/wire.ts"

/** The principal a call runs as: the role's database role and its claims' JSON. */
export const principal = <Name extends string, C>(
	role: Role<Name, C>,
	claims: C
): Principal<Name> => ({
	role: role.name,
	dbRole: role.dbRole,
	claims: role.json(claims)
})

/** How a call's messages ended: every answer, the first failure, or nothing by the deadline and its grace. */
type Ran =
	| { readonly tag: "Answered"; readonly answers: ReadonlyArray<Answer> }
	| { readonly tag: "Failed"; readonly failure: Failure; readonly at: number }
	| { readonly tag: "Silent" }

/** One message's settlement, as `Promise.allSettled` reports it. */
const settledOf = (message: Promise<Answer>): Promise<PromiseSettledResult<Answer>> =>
	message.then(
		(value): PromiseSettledResult<Answer> => ({ status: "fulfilled", value }),
		(reason: unknown): PromiseSettledResult<Answer> => ({ status: "rejected", reason })
	)

/** The first failure of settled messages that is not 25P02 (in failed transaction), else the first. */
const firstFailure = (settled: ReadonlyArray<PromiseSettledResult<Answer>>): Ran => {
	const failures = Arr.flatMap(settled, (s, at) =>
		s.status === "rejected" ? [{ failure: failureOf(s.reason), at }] : []
	)
	const first = Arr.findFirst(
		failures,
		(f) => f.failure.tag === "Lost" || f.failure.code !== "25P02"
	).pipe(Option.orElse(() => Arr.head(failures)))
	return Option.match(first, {
		onNone: (): Ran => ({
			tag: "Answered",
			answers: Arr.flatMap(settled, (s) => (s.status === "fulfilled" ? [s.value] : []))
		}),
		onSome: ({ failure, at }): Ran => ({ tag: "Failed", failure, at })
	})
}

/** Waits for every message until the deadline plus `grace`. */
const waitAll = (
	messages: ReadonlyArray<Promise<Answer>>,
	grace: Duration.Duration
): Effect.Effect<Ran, never, Deadline> =>
	Effect.flatMap(remaining, (left) =>
		Effect.forEach(messages, (m) => Effect.promise(() => settledOf(m)), {
			concurrency: "unbounded"
		}).pipe(
			Effect.map(firstFailure),
			Effect.timeoutOption(Duration.sum(left, grace)),
			Effect.map(Option.getOrElse((): Ran => ({ tag: "Silent" })))
		)
	)

const unavailable = (phase: Unavailable["phase"], detail: string): Unavailable =>
	new Unavailable({ retry: "safe", phase, detail })

const encoded = <A>(e: Encoded<A>): Effect.Effect<A, InputRefused> =>
	e.tag === "Encoded" ? Effect.succeed(e.value) : Effect.fail(new InputRefused({ fault: e.fault }))

/** Runs `use` on a leased connection, returned clean only when `use` succeeded, destroyed otherwise. */
const leased = <A, E, R>(
	session: Session,
	use: (lease: Lease) => Effect.Effect<A, E, R>
): Effect.Effect<A, E | Unavailable, R | Deadline> =>
	Effect.acquireUseRelease(acquiredWithin(session), use, (lease, exit) =>
		lease.release(Exit.isSuccess(exit) ? "clean" : "destroy")
	)

/**
 * A lease, waited for no longer than the deadline: a pool whose every client is leased answers Unavailable at the
 * deadline, never a wait without end.
 */
const acquiredWithin = (session: Session): Effect.Effect<Lease, Unavailable, Deadline> =>
	Effect.flatMap(remaining, (left) =>
		session.transport.acquire.pipe(
			Effect.timeoutOption(left),
			Effect.flatMap(
				Option.match({
					onNone: () =>
						Effect.fail(unavailable("deadline", "no connection was free by the deadline")),
					onSome: Effect.succeed
				})
			)
		)
	)

/** check_violation: a CHECK (a domain's among them) refused a value. */
const checkViolation = "23514"

/** SQLSTATEs that mean the catalog changed under the client (docs/generated-module.md section 5.5). */
const driftCodes: ReadonlySet<string> = new Set([
	"0A000",
	"26000",
	"42P05",
	"42883",
	"42P01",
	"42703",
	"XX000"
])

/** SQLSTATEs of a deadline the server enforced: statement_timeout or lock_timeout (57014, 55P03), transaction_timeout (25P04). */
const timeoutCodes: ReadonlySet<string> = new Set(["57014", "55P03", "25P04"])

const staleReasonOf = (text: string): Option.Option<StaleReason> =>
	text === "Behind" || text === "Migrating" || text === "Migrated" || text === "Incompatible"
		? Option.some(text)
		: Option.none()

/** The fence's diagnosis on a fresh connection, as the login: fails with why the installation does not serve the binding. */
const diagnose = (session: Session): Effect.Effect<never, Stale | Unavailable, Deadline> => {
	const d = session.login.fence.diagnose
	return leased(session, (lease) =>
		Effect.flatMap(
			waitAll(
				[lease.connection.statement(d.name, d.text, [session.login.contractId])],
				Duration.zero
			),
			(ran): Effect.Effect<never, Stale | Unavailable> => {
				switch (ran.tag) {
					case "Answered": {
						const cell = ran.answers[0]?.rows[0]?.[0]
						return Option.match(
							cell === undefined ? Option.none() : staleReasonOf(wire.text(cell)),
							{
								onNone: () =>
									Effect.die(wire.unreadable("the fence's diagnosis answers one stale reason")),
								onSome: (reason) => Effect.fail(new Stale({ reason }))
							}
						)
					}
					case "Failed":
						return ran.failure.tag === "Server" &&
							(ran.failure.code === "3F000" || ran.failure.code === "42P01")
							? Effect.fail(new Stale({ reason: "Behind" }))
							: Effect.fail(
									unavailable(
										ran.failure.tag === "Server" ? "server" : "connection",
										ran.failure.message
									)
								)
					case "Silent":
						return Effect.fail(
							unavailable("deadline", "the fence's diagnosis did not answer by the deadline")
						)
				}
			}
		)
	)
}

/**
 * A failure no write refusal claims: a domain's CHECK refusing an input (23514 naming a domain constraint of the
 * login), staleness after diagnosis, a server-enforced deadline, or an unavailable server.
 */
const unclaimed = (
	session: Session,
	failure: Failure
): Effect.Effect<never, DomainRefused | Stale | Unavailable, Deadline> => {
	if (failure.tag === "Lost") {
		return Effect.fail(unavailable("connection", failure.message))
	}
	const domain = Arr.findFirst(
		session.login.domains,
		(d) => failure.code === checkViolation && d.constraint === failure.constraint
	)
	if (Option.isSome(domain)) {
		return Effect.fail(new DomainRefused({ domain: domain.value.domain }))
	}
	const fenced =
		(failure.code === session.login.fence.sqlstate &&
			failure.constraint === session.login.fence.constraint) ||
		driftCodes.has(failure.code) ||
		Str.startsWith("23")(failure.code)
	if (fenced) {
		return diagnose(session)
	}
	return timeoutCodes.has(failure.code)
		? Effect.fail(unavailable("deadline", `${failure.code}: ${failure.message}`))
		: Effect.fail(unavailable("server", `${failure.code}: ${failure.message}`))
}

/** Whether the `i`th and `j`th answers' first cells hold the same bytes. */
const sameAnswer = (answers: ReadonlyArray<Answer>, i: number, j: number): boolean => {
	const x = answers[i]?.rows[0]?.[0]
	const y = answers[j]?.rows[0]?.[0]
	return x !== undefined && y !== undefined && x === y
}

/**
 * The Hyperdrive cache probe: read, bump, read, each in autocommit, in one pipeline. The same answer twice means the
 * binding caches reads, whose answers writes do not invalidate and the fence could not trust: refused.
 */
const probeCache = (session: Session, lease: Lease): Effect.Effect<void, Unavailable, Deadline> => {
	const { read: before, bump } = session.login.cacheProbe
	const c = lease.connection
	const messages = [
		c.statement(before.name, before.text, []),
		c.statement(bump.name, bump.text, []),
		c.statement(before.name, before.text, [])
	]
	return Effect.flatMap(waitAll(messages, Duration.zero), (ran) => {
		switch (ran.tag) {
			case "Answered":
				return sameAnswer(ran.answers, 0, 2)
					? Effect.fail(
							unavailable(
								"cache",
								"the Hyperdrive binding caches reads; grizzle needs --caching-disabled"
							)
						)
					: Effect.void
			case "Failed":
				return Effect.fail(unavailable("handshake", ran.failure.message))
			case "Silent":
				return Effect.fail(
					unavailable("handshake", "the cache probe did not answer by the deadline")
				)
		}
	})
}

/**
 * The cache probe on its own, for a deploy gate: fails Unavailable with phase `cache` when the session's binding caches
 * reads (read, bump, read answered the same).
 */
export const probeCacheOf: Effect.Effect<void, Unavailable, QueryDb | Deadline> = Effect.gen(
	function* () {
		const session = yield* QueryDb
		yield* leased(session, (lease) => probeCache(session, lease))
	}
)

/** The server's facts, read once per session; a changed mode is logged and starts the verifier, never refusing. */
const factsOf = (session: Session): Effect.Effect<ServerFacts, Unavailable, Deadline> =>
	Effect.suspend(() => {
		const learned = session.state.facts
		switch (learned.tag) {
			case "Known":
				return Effect.succeed(learned.value)
			case "Learning":
				return Deferred.await(learned.answer)
			case "Unknown": {
				const answer = Deferred.makeUnsafe<ServerFacts, Unavailable>()
				session.state.facts = { tag: "Learning", answer }
				return handshake(session).pipe(
					Effect.onExit((exit) => {
						const settled: Exit.Exit<ServerFacts, Unavailable> = Exit.isSuccess(exit)
							? exit
							: Exit.fail(
									exit.cause.pipe(
										Cause.findErrorOption,
										Option.getOrElse(() => unavailable("handshake", "the handshake did not finish"))
									)
								)
						session.state.facts = Exit.isSuccess(exit)
							? { tag: "Known", value: exit.value }
							: { tag: "Unknown" }
						return Deferred.done(answer, settled)
					})
				)
			}
		}
	})

/** The handshake itself, run by the one call that learns the session's facts (factsOf). */
const handshake = (session: Session): Effect.Effect<ServerFacts, Unavailable, Deadline> => {
	const h = session.login.handshake
	return leased(session, (lease) =>
		Effect.flatMap(
			waitAll([lease.connection.statement(h.name, h.text, [])], Duration.zero),
			(ran) => {
				if (ran.tag === "Silent") {
					return Effect.fail(
						unavailable("handshake", "the handshake did not answer by the deadline")
					)
				}
				if (ran.tag === "Failed") {
					return Effect.fail(unavailable("handshake", ran.failure.message))
				}
				const row = ran.answers[0]?.rows[0]
				if (row === undefined) {
					return Effect.die(wire.unreadable("the handshake answers one row"))
				}
				const facts = handshakeFacts(row)
				if (facts instanceof Unavailable) {
					return Effect.fail(facts)
				}
				const learned = Effect.succeed(facts)
				const announced =
					facts.mode === facts.recorded
						? learned
						: Effect.logWarning("PlanAdviceModeChanged", {
								recorded: facts.recorded,
								server: facts.mode
							}).pipe(
								Effect.andThen(session.transport.background(verify(session, facts.mode))),
								Effect.andThen(learned)
							)
				return session.transport.mode.tag === "Hyperdrive"
					? Effect.andThen(probeCache(session, lease), announced)
					: announced
			}
		)
	)
}

/** One awaited message, as an Effect that never fails (its failure is a defect of the background work it serves). */
const sent = (message: () => Promise<Answer>): Effect.Effect<Answer> => Effect.promise(message)

/** A verdict's notes: what differs, or which advice items did not match; none for an agreeing or matched plan. */
const notesOf = (verdict: PlanVerdict): ReadonlyArray<string> => {
	switch (verdict.tag) {
		case "Agrees":
		case "Matched":
			return []
		case "Differs":
			return [verdict.detail]
		case "NotMatched":
			return verdict.items
	}
}

/** The elected verifier: one instance per installation plans every case and stores the mode with the verdicts. */
const verify = (session: Session, mode: ServerFacts["mode"]): Effect.Effect<void> => {
	const { verifier } = session.login
	const elected = (lease: Lease) =>
		Effect.gen(function* () {
			const c = lease.connection
			yield* sent(() => c.utility("BEGIN"))
			const won = yield* sent(() =>
				c.statement("", "SELECT pg_try_advisory_xact_lock($1::int8)", [verifier.lockKey])
			)
			const cell = won.rows[0]?.[0]
			if (cell !== undefined && wire.bool(cell)) {
				yield* Effect.forEach(verifier.cases, (v) =>
					Effect.gen(function* () {
						yield* sent(() => c.utility(v.prepare))
						const plan = yield* sent(() => c.utility(v.explain[mode]))
						const json = plan.rows[0]?.[0]
						if (json === undefined) {
							return yield* Effect.die(wire.unreadable("EXPLAIN answers one document"))
						}
						const verdict = v.verdictOf(mode, wire.text(json))
						yield* sent(() =>
							c.statement(verifier.record.name, verifier.record.text, [
								mode,
								v.statement,
								verdict.tag,
								wire.arrayLiteral(notesOf(verdict))
							])
						)
					})
				)
			}
			yield* sent(() => c.utility("COMMIT"))
		})
	return Effect.acquireUseRelease(session.transport.acquire, elected, (lease) =>
		lease.release("destroy")
	).pipe(Effect.catchCause((cause) => Effect.logWarning("PlanAdviceVerifyFailed", cause)))
}

/** Renews the binding's lease in the background once a quarter of its lifetime passed since the last renewal. */
const renewLease = (session: Session): Effect.Effect<void> =>
	Effect.flatMap(Clock.currentTimeMillis, (now) => {
		const { lease } = session.login
		if (now - session.state.leaseRenewedAt < lease.ttlMillis / 4) {
			return Effect.void
		}
		session.state.leaseRenewedAt = now
		const renewal = leased(session, (l) =>
			sent(() =>
				l.connection.statement(lease.statement.name, lease.statement.text, [
					session.transport.deploymentId,
					session.login.fingerprint
				])
			)
		).pipe(
			Effect.asVoid,
			Deadline.within(Duration.millis(session.login.slaMillis)),
			Effect.catchCause((cause) => Effect.logWarning("BindingLeaseRenewalFailed", cause))
		)
		return session.transport.background(renewal)
	})

/** Fails a call whose deadline has passed before anything is sent: nothing ran, so a retry is safe. */
const notPast: Effect.Effect<void, Unavailable, Deadline> = Effect.flatMap(remaining, (left) =>
	Duration.isZero(left)
		? Effect.fail(unavailable("deadline", "the deadline passed before the call was sent"))
		: Effect.void
)

/** The prologue's parameters: the role, the remaining deadline in whole milliseconds (at least 1), claims, advice, contract. */
const prologueParams = (
	session: Session,
	who: Principal<string>,
	advice: string
): Effect.Effect<ReadonlyArray<Param>, never, Deadline> =>
	Effect.map(remaining, (left) => [
		who.dbRole,
		String(Math.max(1, Math.floor(Duration.toMillis(left)))),
		who.claims,
		advice,
		session.login.contractId
	])

/** The position of COMMIT in a call's pipeline: BEGIN, the prologue, the statement, COMMIT. */
const commitAt = 3

/** A transaction that did not answer: failed inside its lease, so the client is destroyed, then read as its Ran. */
class NotAnswered extends Data.TaggedError("NotAnswered")<{ readonly ran: Ran }> {}

/**
 * A server that answered BEGIN or COMMIT with another command: a rollback by construction (the login holds no grant,
 * so nothing after a BEGIN that did not open a transaction could write), read as a protocol violation (08P01).
 */
const protocolViolation = (message: string): Failure => ({
	tag: "Server",
	code: "08P01",
	constraint: "",
	detail: "",
	message,
	fatal: false
})

/**
 * One call's transaction in one pipeline: `begin`, the prologue, the statement, `COMMIT`. Past the deadline (whose
 * remainder the prologue gave the server as its timeouts) a direct connection asks the server to cancel; the runtime
 * then waits up to the login's SLA for the server's answer. A `BEGIN` that did not answer `BEGIN` is a failure before
 * anything else is read; the statements after it could not have run, as the login holds no grant of its own.
 */
const transact = (
	session: Session,
	who: Principal<string>,
	begin: "BEGIN" | "BEGIN READ ONLY",
	statement: Statement,
	params: ReadonlyArray<Param>
): Effect.Effect<Ran, Unavailable, Deadline> =>
	Effect.zip(factsOf(session), prologueParams(session, who, statement.advice)).pipe(
		Effect.tap(() => notPast),
		Effect.flatMap(([, prologue]) =>
			leased(session, (lease) => {
				const c = lease.connection
				const p = session.login.prologue
				const messages = [
					c.utility(begin),
					c.statement(p.name, p.text, prologue),
					c.statement(statement.name, statement.text, params),
					c.utility("COMMIT")
				]
				const checked = (ran: Ran): Ran => {
					if (ran.tag !== "Answered") {
						return ran
					}
					const [b, , , commit] = ran.answers
					const ended =
						b?.command !== "BEGIN"
							? `BEGIN answered ${b?.command ?? "nothing"}`
							: commit?.command !== "COMMIT"
								? `COMMIT answered ${commit?.command ?? "nothing"}`
								: ""
					return ended === "" ? ran : { tag: "Failed", failure: protocolViolation(ended), at: 0 }
				}
				return Effect.flatMap(waitAll(messages, Duration.zero), (first) =>
					first.tag !== "Silent"
						? Effect.succeed(checked(first))
						: Effect.andThen(
								session.transport.mode.tag === "Direct"
									? session.transport.mode.cancel(c.backend)
									: Effect.void,
								Effect.map(waitAll(messages, Duration.millis(session.login.slaMillis)), checked)
							)
				).pipe(
					Effect.filterOrFail(
						(ran): ran is Ran & { readonly tag: "Answered" } => ran.tag === "Answered",
						(ran) => new NotAnswered({ ran })
					)
				)
			})
		),
		Effect.catchTag("NotAnswered", (e) => Effect.succeed(e.ran))
	)

/** The statement's rows of a read's transaction, or the read's error. */
const readRows = (
	session: Session,
	who: Principal<string>,
	statement: Statement,
	params: ReadonlyArray<Param>
): Effect.Effect<
	ReadonlyArray<ReadonlyArray<string>>,
	DomainRefused | Stale | Unavailable,
	Deadline
> =>
	Effect.flatMap(transact(session, who, "BEGIN READ ONLY", statement, params), (ran) => {
		switch (ran.tag) {
			case "Answered":
				return Effect.succeed(ran.answers[2]?.rows ?? [])
			case "Failed":
				return unclaimed(session, ran.failure)
			case "Silent":
				return Effect.fail(
					unavailable("deadline", `${statement.name} did not answer by the deadline`)
				)
		}
	})

/** A generated codec threw: the module or the server broke the contract. A defect, never a caller's error. */
class GeneratedModuleDefect extends Data.TaggedError("GeneratedModuleDefect")<{
	readonly cause: string
}> {}

/** Decodes with a generated decoder; a decoder's throw is a defect of the generated module. */
const decoded = <A>(decode: () => A): Effect.Effect<A> =>
	Effect.try({
		try: decode,
		catch: (cause) => new GeneratedModuleDefect({ cause: String(cause) })
	}).pipe(Effect.orDie)

/** Runs a read as `who`. */
export const read = <I, O, R extends string>(
	program: Read<I, O, R>,
	input: I,
	who: Principal<R>
): Effect.Effect<O, ReadError, QueryDb | Deadline> =>
	Effect.gen(function* () {
		const session = yield* QueryDb
		const params = yield* encoded(program.prepared.encode(input))
		const rows = yield* readRows(session, who, program.prepared.statement, params)
		const out = yield* decoded(() => program.decode(rows))
		yield* renewLease(session)
		return out
	})

/** The edge at the first or last row of a page: the cursor of that row, or `End` for a page of none. */
const edgeAt = <Row>(
	rows: ReadonlyArray<Row>,
	at: "first" | "last",
	cursorOf: (row: Row) => string
): Edge =>
	Option.match(at === "first" ? Arr.head(rows) : Arr.last(rows), {
		onNone: (): Edge => ({ tag: "End" }),
		onSome: (r): Edge => ({ tag: "More", cursor: cursorOf(r) })
	})

const pagePrepared = <I>(form: PageForm<I>, from: BidirectionalFrom): Prepared<PageCall<I>> => {
	if (form.tag === "Positioned") {
		return form.at
	}
	switch (from.tag) {
		case "First":
			return form.first
		case "After":
			return form.after
		case "Last":
			return form.tag === "Bidirectional" ? form.last : form.first
		case "Before":
			return form.tag === "Bidirectional" ? form.before : form.after
	}
}

/** Runs a page as `who`. */
export const page = <I, Row, F extends PageFormTag, R extends string>(
	program: Page<I, Row, F, R>,
	call: PageRequest<I, F>,
	who: Principal<R>
): Effect.Effect<PageOf<Row>, ReadError, QueryDb | Deadline> =>
	Effect.gen(function* () {
		const session = yield* QueryDb
		const prepared = pagePrepared(program.form, call.from)
		const params = yield* encoded(prepared.encode(call))
		const rows = yield* readRows(session, who, prepared.statement, params)
		const decodedRows = yield* decoded(() => Arr.map(rows, (row) => program.decode(row)))
		yield* renewLease(session)
		const backward = call.from.tag === "Last" || call.from.tag === "Before"
		const kept = decodedRows.slice(0, call.size)
		const inOrder = backward ? Arr.reverse(kept) : kept
		const beyond: Edge =
			decodedRows.length > call.size
				? edgeAt(inOrder, backward ? "first" : "last", program.cursorOf)
				: { tag: "End" }
		const behind: Edge =
			program.form.tag === "Bidirectional" &&
			(call.from.tag === "After" || call.from.tag === "Before")
				? edgeAt(inOrder, backward ? "last" : "first", program.cursorOf)
				: { tag: "End" }
		return backward
			? { rows: inOrder, before: beyond, after: behind }
			: { rows: inOrder, before: behind, after: beyond }
	})

/** A refusal's violating: the keys its DETAIL carries, or the post-rollback read's (none left: a concurrent change). */
const refusedFor = <I, K extends string>(
	session: Session,
	who: Principal<string>,
	refusal: Refusal<I, K>,
	detail: string,
	input: I
): Effect.Effect<
	never,
	RefusedFor<K> | InputRefused | DomainRefused | Stale | Unavailable,
	Deadline
> => {
	const refusedWith = (violating: ViolatingRows) => Effect.fail(refused(refusal.id, violating))
	const w = refusal.violating
	if (w.tag === "Detail") {
		return Effect.flatMap(
			decoded(() => w.decode(detail)),
			(keys) => refusedWith({ tag: "Confirmed", keys })
		)
	}
	return Effect.gen(function* () {
		const params = yield* encoded(w.prepared.encode(input))
		const rows = yield* readRows(session, who, w.prepared.statement, params)
		const keys = yield* decoded(() => Arr.map(rows, (row) => w.decode(row)))
		return yield* refusedWith(
			keys.length === 0 ? { tag: "ConcurrentChange" } : { tag: "Confirmed", keys }
		)
	})
}

/** A write's or load's failure: its refusal with its violating, or what no refusal claims. */
const failedWrite = <I, K extends string>(
	session: Session,
	who: Principal<string>,
	refusals: ReadonlyArray<Refusal<I, K>>,
	failure: Failure,
	input: I,
	atCommit: boolean
): Effect.Effect<never, WriteError<K>, Deadline> => {
	const settledUnknown = failure.tag === "Lost" || (failure.fatal && atCommit)
	if (settledUnknown) {
		return Effect.fail(new CommitUnknown({ retry: "never", phase: "connection" }))
	}
	return Option.match(
		Arr.findFirst(
			refusals,
			(r) => r.sqlstate === failure.code && r.constraint === failure.constraint
		),
		{
			onNone: () => unclaimed(session, failure),
			onSome: (refusal) => refusedFor(session, who, refusal, failure.detail, input)
		}
	)
}

/**
 * Runs a write as `who`: `BEGIN`, the prologue, the call of its function, `COMMIT`, in one pipeline. Any server error
 * proves a rollback; a lost connection or silence past the deadline's grace, once the pipeline holding COMMIT was
 * handed to pg, is CommitUnknown.
 */
export const write = <I, O, K extends string, R extends string>(
	program: Write<I, O, K, R>,
	input: I,
	who: Principal<R>
): Effect.Effect<O, WriteError<K>, QueryDb | Deadline> =>
	Effect.gen(function* () {
		const session = yield* QueryDb
		const call = program.calls[who.role]
		const params = yield* encoded(call.encode(input))
		const ran = yield* transact(session, who, "BEGIN", call.statement, params)
		switch (ran.tag) {
			case "Answered": {
				const rows = ran.answers[2]?.rows ?? []
				const out = yield* decoded(() => program.outcome(rows))
				yield* renewLease(session)
				return out
			}
			case "Failed":
				return yield* failedWrite(
					session,
					who,
					program.refusals,
					ran.failure,
					input,
					ran.at === commitAt
				)
			case "Silent":
				return yield* new CommitUnknown({ retry: "never", phase: "deadline" })
		}
	})

/** One staging table's COPY, settled by the deadline. */
const copied = (copy: Effect.Effect<void, StatementFailed>): Effect.Effect<Ran, never, Deadline> =>
	Effect.flatMap(remaining, (left) =>
		copy.pipe(
			Effect.match({
				onSuccess: (): Ran => ({ tag: "Answered", answers: [{ command: "COPY", rows: [] }] }),
				onFailure: (e): Ran => ({ tag: "Failed", failure: e.failure, at: 0 })
			}),
			Effect.timeoutOption(left),
			Effect.map(Option.getOrElse((): Ran => ({ tag: "Silent" })))
		)
	)

/** One awaited message of a load, settled by the deadline. */
const awaited = (message: Promise<Answer>): Effect.Effect<Ran, never, Deadline> =>
	waitAll([message], Duration.zero)

/**
 * A load's server failure, carried out of its lease so the lease is given back (destroyed) before the failure is read:
 * a diagnosis or a violating rows' read leases a connection of its own, and a load's pool may hold only one.
 */
class LoadEnded extends Data.TaggedError("LoadEnded")<{
	readonly failure: Failure
	readonly atCommit: boolean
}> {}

/**
 * Runs a load as `who` on a client out of pipeline mode: `BEGIN`, the prologue, each staging table's COPY, the apply call,
 * `COMMIT`, each awaited. Before COMMIT is sent every failure rolled back (retry safe); after it, silence or a lost
 * connection is CommitUnknown.
 */
export const load = <I, O, K extends string, R extends string>(
	program: Load<I, O, K, R>,
	input: I,
	who: Principal<R>
): Effect.Effect<O, WriteError<K>, CopyDb | Deadline> =>
	Effect.gen(function* () {
		const session = yield* CopyDb
		const call = program.calls[who.role]
		const params = yield* encoded(call.encode(input))
		const streams = yield* Effect.forEach(program.stagingTables, (stagingTable) =>
			encoded(stagingTable.encode(input))
		)
		yield* factsOf(session)
		const prologue = yield* prologueParams(session, who, call.statement.advice)
		yield* notPast
		const out = yield* leased(session, (lease) =>
			Effect.gen(function* () {
				const c = lease.connection
				const beforeCommit = (
					ran: Ran
				): Effect.Effect<ReadonlyArray<Answer>, Unavailable | LoadEnded> =>
					ran.tag === "Answered"
						? Effect.succeed(ran.answers)
						: ran.tag === "Silent"
							? Effect.fail(
									unavailable("deadline", `${program.name} did not finish by the deadline`)
								)
							: ran.failure.tag === "Lost"
								? Effect.fail(unavailable("connection", ran.failure.message))
								: Effect.fail(new LoadEnded({ failure: ran.failure, atCommit: false }))
				const [begun] = yield* Effect.flatMap(awaited(c.utility("BEGIN")), beforeCommit)
				if (begun?.command !== "BEGIN") {
					return yield* unavailable("server", `BEGIN answered ${begun?.command ?? "nothing"}`)
				}
				yield* Effect.flatMap(
					awaited(c.statement(session.login.prologue.name, session.login.prologue.text, prologue)),
					beforeCommit
				)
				for (const [i, stagingTable] of program.stagingTables.entries()) {
					const chunks = streams[i] ?? []
					yield* Effect.flatMap(c.copyIn(stagingTable.copy, chunks).pipe(copied), beforeCommit)
				}
				const [applied] = yield* Effect.flatMap(
					awaited(c.statement(call.statement.name, call.statement.text, params)),
					beforeCommit
				)
				const committed = yield* awaited(c.utility("COMMIT"))
				switch (committed.tag) {
					case "Answered":
						return committed.answers[0]?.command === "COMMIT"
							? yield* decoded(() => program.outcome(applied?.rows ?? []))
							: yield* unavailable("server", "COMMIT rolled back")
					case "Silent":
						return yield* new CommitUnknown({ retry: "never", phase: "deadline" })
					case "Failed":
						return yield* new LoadEnded({ failure: committed.failure, atCommit: true })
				}
			})
		).pipe(
			Effect.catchTag("LoadEnded", (ended) =>
				failedWrite(session, who, program.refusals, ended.failure, input, ended.atCommit)
			)
		)
		yield* renewLease(session)
		return out
	})

/** One event of a live read: a row's insert or change, a row's removal, or the end of the snapshot's rows. */
export type LiveEvent<Row> =
	| { readonly tag: "Upsert"; readonly key: string; readonly row: Row }
	| { readonly tag: "Remove"; readonly key: string }
	| { readonly tag: "Ready" }

/** A `pg_snapshot`'s text (`xmin:xmax:xip,…`), its xids as 64-bit numbers. */
interface Snapshot {
	readonly xmin: bigint
	readonly xmax: bigint
	readonly running: ReadonlySet<bigint>
}

export const snapshotOf = (text: string): Snapshot => {
	const parts = Str.split(":")(text)
	const part = (i: number): string => Option.getOrElse(Arr.get(parts, i), () => "")
	const [xmin, xmax, running] = [part(0), part(1), part(2)]
	return {
		xmin: wire.int8(xmin),
		xmax: wire.int8(xmax),
		running: new Set(running === "" ? [] : Arr.map(Str.split(",")(running), wire.int8))
	}
}

const xidSpan = 1n << 32n

const halfSpan = 1n << 31n

/**
 * Whether the snapshot already shows the transaction of 32-bit `xid` (pgoutput's Begin carries the low half): widened
 * to the 64-bit xid nearest the snapshot's xmax (PostgreSQL keeps every live xid within 2^31 of the next one, so the
 * nearest is the one), it is shown when below xmin, or below xmax and not running; a transaction that began after the
 * snapshot, at or past xmax, is not.
 */
export const shows = (snapshot: Snapshot, xid: number): boolean => {
	const candidate = (snapshot.xmax & ~(xidSpan - 1n)) | BigInt(xid)
	const full =
		candidate >= snapshot.xmax + halfSpan
			? candidate - xidSpan
			: candidate < snapshot.xmax - halfSpan
				? candidate + xidSpan
				: candidate
	return full < snapshot.xmin || (full < snapshot.xmax && !snapshot.running.has(full))
}

/** The key text of a changed tuple at the key positions: a record literal of its key columns' texts. */
const keyOfTuple = (tuple: Tuple, positions: ReadonlyArray<number>): Option.Option<string> => {
	const texts: Array<string> = []
	for (const p of positions) {
		const cell = tuple[p]
		if (cell?.kind !== "text") {
			return Option.none()
		}
		texts.push(cell.text)
	}
	return Option.some(wire.recordLiteral(texts))
}

/**
 * A live read as `who`: subscribes to the leader's commits first, reads the snapshot (one row: the rows as an array of
 * composites, and `pg_current_snapshot()`), answers each row and `Ready`; then, for each commit the snapshot does not
 * show that changed the watched relation, runs `refresh` over the changed keys under the same principal: a row it
 * answers is an upsert, a changed key it does not answer that the reader holds is a removal. Every read runs under its
 * own deadline of `perRead`.
 */
export const watch = <I, Row, R extends string>(
	program: Watch<I, Row, R>,
	input: I,
	who: Principal<R>,
	perRead: Duration.Input
): Stream.Stream<LiveEvent<Row>, ReadError, QueryDb | LiveDb> =>
	Stream.callback<LiveEvent<Row>, ReadError, QueryDb | LiveDb>((queue) =>
		Effect.gen(function* () {
			const session = yield* QueryDb
			const commits = yield* LiveDb
			const subscription = yield* PubSub.subscribe(commits)
			const within = Deadline.within(perRead)
			const params = yield* encoded(program.snapshot.encode(input))
			const answered = yield* within(readRows(session, who, program.snapshot.statement, params))
			const first = answered[0] ?? []
			const snapshot = snapshotOf(first[1] ?? "")
			const rows = yield* decoded(() =>
				Arr.map(wire.array(first[0] ?? "{}"), (composite) => program.decode(wire.record(composite)))
			)
			const held = new Set<string>()
			for (const row of rows) {
				const key = program.keyOf(row)
				held.add(key)
				Queue.offerUnsafe(queue, { tag: "Upsert", key, row })
			}
			Queue.offerUnsafe(queue, { tag: "Ready" })
			const { relation, key: positions, refresh } = program.live
			return yield* Effect.forever(
				Effect.gen(function* () {
					const committed = yield* PubSub.take(subscription)
					if (shows(snapshot, committed.xid)) {
						return
					}
					const keys = Arr.dedupe(
						Arr.flatMap(committed.changes, (c) =>
							c.relation === relation ? Option.toArray(keyOfTuple(c.tuple, positions)) : []
						)
					)
					if (keys.length === 0) {
						return
					}
					const refreshParams = yield* encoded(refresh.encode({ input, keys }))
					const fresh = yield* within(readRows(session, who, refresh.statement, refreshParams))
					const freshRows = yield* decoded(() => Arr.map(fresh, (cells) => program.decode(cells)))
					const answeredKeys = new Set<string>()
					for (const row of freshRows) {
						const key = program.keyOf(row)
						answeredKeys.add(key)
						held.add(key)
						Queue.offerUnsafe(queue, { tag: "Upsert", key, row })
					}
					for (const key of keys) {
						if (!answeredKeys.has(key) && held.delete(key)) {
							Queue.offerUnsafe(queue, { tag: "Remove", key })
						}
					}
				})
			)
		})
	)
