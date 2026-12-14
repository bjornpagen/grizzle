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
	Queue,
	Stream,
	Result,
	String as Str
} from "effect"
import { Deadline, remaining } from "#run/deadline.ts"
import {
	AccessRefused,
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
import { type LeaderFailed, LiveDb } from "#run/live/leader.ts"
import { type Answer, type Failure, failureOf, type StatementFailed } from "#run/pg.ts"
import type { JsonObject } from "@bjornpagen/grizzle-text/json"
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

/** The principal a call runs as: its login, the role's database role and its claims' JSON. */
export const principal = <L extends string, Name extends string, C>(
	role: Role<L, Name, C>,
	claims: C
): Principal<L, Name> => ({
	login: role.login,
	role: role.name,
	dbRole: role.dbRole,
	claims: role.json(claims)
})

/**
 * A verified session's payload admitted as `role`: its principal, or AccessRefused naming the claim the role's decoder
 * refused (absent or ill-typed), before any I/O.
 */
export const admit = <L extends string, Name extends string, C>(
	role: Role<L, Name, C>,
	payload: JsonObject
): Result.Result<Principal<L, Name>, AccessRefused> => {
	const admitted = role.claims(payload)
	return admitted.tag === "Admitted"
		? Result.succeed(principal(role, admitted.claims))
		: Result.fail(new AccessRefused({ retry: "never", role: role.name, cause: admitted.cause }))
}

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
	session: Session<string>,
	use: (lease: Lease) => Effect.Effect<A, E, R>
): Effect.Effect<A, E | Unavailable, R | Deadline> =>
	Effect.acquireUseRelease(acquiredWithin(session), use, (lease, exit) =>
		lease.release(Exit.isSuccess(exit) ? "clean" : "destroy")
	)

/**
 * A lease, waited for no longer than the deadline: a pool whose every client is leased answers Unavailable at the
 * deadline, never a wait without end.
 */
const acquiredWithin = (session: Session<string>): Effect.Effect<Lease, Unavailable, Deadline> =>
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

/** insufficient_privilege: PostgreSQL refused the principal's role a privilege (SET ROLE, or a grant). */
const insufficientPrivilege = "42501"

/** Where a 42501 arose: the prologue's SET ROLE, or a statement after it. */
type AccessAt = "role" | "statement"

/** The position of the prologue in a call's pipeline: BEGIN, the prologue, the statement, COMMIT. */
const prologueAt = 1

/** Where the message at `at` of a call's pipeline stands, for a 42501 it raised. */
const accessAt = (at: number): AccessAt => (at === prologueAt ? "role" : "statement")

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
const diagnose = (session: Session<string>): Effect.Effect<never, Stale | Unavailable, Deadline> => {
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
	session: Session<string>,
	who: Principal<string, string>,
	failure: Failure,
	at: AccessAt
): Effect.Effect<never, AccessRefused | DomainRefused | Stale | Unavailable, Deadline> => {
	if (failure.tag === "Lost") {
		return Effect.fail(unavailable("connection", failure.message))
	}
	if (failure.code === insufficientPrivilege) {
		return Effect.fail(
			new AccessRefused({
				retry: "never",
				role: who.role,
				cause: { tag: "Privilege", at, detail: failure.message }
			})
		)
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
const probeCache = (session: Session<string>, lease: Lease): Effect.Effect<void, Unavailable, Deadline> => {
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
export const probeCacheOf = <L extends string>(
	login: L
): Effect.Effect<void, Unavailable, QueryDb<L> | Deadline> =>
	Effect.gen(function* () {
		const session = yield* QueryDb(login)
		yield* leased(session, (lease) => probeCache(session, lease))
	})

/** The server's facts, read once per session; a changed mode is logged and starts the verifier, never refusing. */
const factsOf = (session: Session<string>): Effect.Effect<ServerFacts, Unavailable, Deadline> =>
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
const handshake = (session: Session<string>): Effect.Effect<ServerFacts, Unavailable, Deadline> => {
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
const verify = (session: Session<string>, mode: ServerFacts["mode"]): Effect.Effect<void> => {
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
const renewLease = (session: Session<string>): Effect.Effect<void> =>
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
	session: Session<string>,
	who: Principal<string, string>,
	advice: string
): Effect.Effect<ReadonlyArray<Param>, never, Deadline> =>
	Effect.map(remaining, (left) => [
		who.dbRole,
		String(Math.max(1, Math.floor(Duration.toMillis(left)))),
		who.claims,
		advice,
		session.login.contractId
	])

/** The position of the program's statement in a call's pipeline. */
const statementAt = 2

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
	session: Session<string>,
	who: Principal<string, string>,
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
	session: Session<string>,
	who: Principal<string, string>,
	statement: Statement,
	params: ReadonlyArray<Param>
): Effect.Effect<
	ReadonlyArray<ReadonlyArray<string>>,
	AccessRefused | DomainRefused | Stale | Unavailable,
	Deadline
> =>
	Effect.flatMap(transact(session, who, "BEGIN READ ONLY", statement, params), (ran) => {
		switch (ran.tag) {
			case "Answered":
				return Effect.succeed(ran.answers[2]?.rows ?? [])
			case "Failed":
				return unclaimed(session, who, ran.failure, accessAt(ran.at))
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
export const read = <I, O, R extends string, L extends string, P extends L, N extends R>(
	program: Read<I, O, R, L>,
	input: I,
	who: Principal<P, N>
): Effect.Effect<O, ReadError, QueryDb<P> | Deadline> =>
	Effect.gen(function* () {
		const session = yield* QueryDb(who.login)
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
export const page = <
	I,
	Row,
	F extends PageFormTag,
	R extends string,
	L extends string,
	P extends L,
	N extends R
>(
	program: Page<I, Row, F, R, L>,
	call: PageRequest<I, F>,
	who: Principal<P, N>
): Effect.Effect<PageOf<Row>, ReadError, QueryDb<P> | Deadline> =>
	Effect.gen(function* () {
		const session = yield* QueryDb(who.login)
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
	session: Session<string>,
	who: Principal<string, string>,
	refusal: Refusal<I, K>,
	detail: string,
	input: I
): Effect.Effect<
	never,
	RefusedFor<K> | AccessRefused | InputRefused | DomainRefused | Stale | Unavailable,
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
	session: Session<string>,
	who: Principal<string, string>,
	refusals: ReadonlyArray<Refusal<I, K>>,
	failure: Failure,
	input: I,
	at: number
): Effect.Effect<never, WriteError<K>, Deadline> => {
	const atCommit = at === commitAt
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
			onNone: () => unclaimed(session, who, failure, accessAt(at)),
			onSome: (refusal) => refusedFor(session, who, refusal, failure.detail, input)
		}
	)
}

/**
 * Runs a write as `who`: `BEGIN`, the prologue, the call of its function, `COMMIT`, in one pipeline. Any server error
 * proves a rollback; a lost connection or silence past the deadline's grace, once the pipeline holding COMMIT was
 * handed to pg, is CommitUnknown.
 */
export const write = <I, O, K extends string, R extends string, L extends string, P extends L, N extends R>(
	program: Write<I, O, K, R, L>,
	input: I,
	who: Principal<P, N>
): Effect.Effect<O, WriteError<K>, QueryDb<P> | Deadline> =>
	Effect.gen(function* () {
		const session = yield* QueryDb(who.login)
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
					ran.at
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
	readonly at: number
}> {}

/**
 * Runs a load as `who` on a client out of pipeline mode: `BEGIN`, the prologue, each staging table's COPY, the apply call,
 * `COMMIT`, each awaited. Before COMMIT is sent every failure rolled back (retry safe); after it, silence or a lost
 * connection is CommitUnknown.
 */
export const load = <I, O, K extends string, R extends string, L extends string, P extends L, N extends R>(
	program: Load<I, O, K, R, L>,
	input: I,
	who: Principal<P, N>
): Effect.Effect<O, WriteError<K>, CopyDb<P> | Deadline> =>
	Effect.gen(function* () {
		const session = yield* CopyDb(who.login)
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
				const beforeCommit =
					(at: number) =>
					(ran: Ran): Effect.Effect<ReadonlyArray<Answer>, Unavailable | LoadEnded> =>
					ran.tag === "Answered"
						? Effect.succeed(ran.answers)
						: ran.tag === "Silent"
							? Effect.fail(
									unavailable("deadline", `${program.name} did not finish by the deadline`)
								)
							: ran.failure.tag === "Lost"
								? Effect.fail(unavailable("connection", ran.failure.message))
								: Effect.fail(new LoadEnded({ failure: ran.failure, at }))
				const [begun] = yield* Effect.flatMap(awaited(c.utility("BEGIN")), beforeCommit(0))
				if (begun?.command !== "BEGIN") {
					return yield* unavailable("server", `BEGIN answered ${begun?.command ?? "nothing"}`)
				}
				yield* Effect.flatMap(
					awaited(c.statement(session.login.prologue.name, session.login.prologue.text, prologue)),
					beforeCommit(prologueAt)
				)
				for (const [i, stagingTable] of program.stagingTables.entries()) {
					const chunks = streams[i] ?? []
					yield* Effect.flatMap(c.copyIn(stagingTable.copy, chunks).pipe(copied), beforeCommit(statementAt))
				}
				const [applied] = yield* Effect.flatMap(
					awaited(c.statement(call.statement.name, call.statement.text, params)),
					beforeCommit(statementAt)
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
						return yield* new LoadEnded({ failure: committed.failure, at: commitAt })
				}
			})
		).pipe(
			Effect.catchTag("LoadEnded", (ended) =>
				failedWrite(session, who, program.refusals, ended.failure, input, ended.at)
			)
		)
		yield* renewLease(session)
		return out
	})

/**
 * One event of a live read: a row's insert or change, a row's removal, or `Ready`, once, after the snapshot's rows:
 * from then on the rows the reader holds (its upserts less its removals) are the watch's answer as of a read that
 * shows every transaction the leader handed over before it.
 */
export type LiveEvent<Row> =
	| { readonly tag: "Upsert"; readonly key: string; readonly row: Row }
	| { readonly tag: "Remove"; readonly key: string }
	| { readonly tag: "Ready" }

/**
 * A live read as `who`. It subscribes to the leader (live/leader.ts), then reads its snapshot: every transaction the
 * leader hands over is shown to every read after it (the leader's gate), so one the snapshot does not show is handed
 * over after the subscription and reaches it; the watch discards none. It answers the snapshot's rows, then `Ready`;
 * then, for each invalidation (live/handoff.ts Hub), reads the changed keys again by `refresh` under the same
 * principal (a row it answers is an upsert, a changed key it does not answer that the reader holds is a removal), or,
 * for Everything, reads the snapshot again (a row is an upsert, a held key it does not answer a removal). A read
 * starts after the hand-over it answers, so it shows that transaction and never an older row. The reader sets the
 * pace: an event waits until the stream's consumer takes the one before it, while the leader goes on coalescing the
 * watch's pending keys. The stream fails with Unavailable (phase "live") when the leader ends, and is cancelled by
 * its consumer's scope. Every read runs under its own deadline of `perRead`, on the leader's server (QueryDb must not
 * route to a replica, which the leader's gate says nothing of).
 */
export const watch = <I, Row, R extends string, L extends string, P extends L, N extends R>(
	program: Watch<I, Row, R, L>,
	input: I,
	who: Principal<P, N>,
	perRead: Duration.Input
): Stream.Stream<LiveEvent<Row>, ReadError, QueryDb<P> | LiveDb> =>
	Stream.callback<LiveEvent<Row>, ReadError, QueryDb<P> | LiveDb>(
		(queue) =>
			Effect.gen(function* () {
				const session = yield* QueryDb(who.login)
				const live = yield* LiveDb
				const within = Deadline.within(perRead)
				const held = new Set<string>()
				const { relation, key, keyOf, refresh } = program.live
				const ended = (failed: LeaderFailed) =>
					unavailable("live", `the live leader ended: ${failed.reason}`)
				const subscription = yield* live
					.subscribe({ relation, key, keyOf, holding: () => held.size })
					.pipe(Effect.mapError(ended))
				const offer = (event: LiveEvent<Row>) => Queue.offer(queue, event)
				const params = yield* encoded(program.snapshot.encode(input))
				/** Reads the whole answer: each row an upsert, each held key it no longer answers a removal. */
				const snapshot = Effect.gen(function* () {
					const answered = yield* within(readRows(session, who, program.snapshot.statement, params))
					const rows = yield* decoded(() => Arr.map(answered, (cells) => program.decode(cells)))
					const kept = new Set<string>()
					for (const row of rows) {
						const k = program.keyOf(row)
						kept.add(k)
						held.add(k)
						yield* offer({ tag: "Upsert", key: k, row })
					}
					for (const k of held) {
						if (!kept.has(k)) {
							held.delete(k)
							yield* offer({ tag: "Remove", key: k })
						}
					}
				})
				/** Reads `keys` again: each row an upsert, each held key of them it does not answer a removal. */
				const reread = (keys: ReadonlySet<string>) =>
					Effect.gen(function* () {
						const refreshParams = yield* encoded(refresh.encode({ input, keys: [...keys] }))
						const fresh = yield* within(readRows(session, who, refresh.statement, refreshParams))
						const rows = yield* decoded(() => Arr.map(fresh, (cells) => program.decode(cells)))
						const answered = new Set<string>()
						for (const row of rows) {
							const k = program.keyOf(row)
							answered.add(k)
							held.add(k)
							yield* offer({ tag: "Upsert", key: k, row })
						}
						for (const k of keys) {
							if (!answered.has(k) && held.delete(k)) {
								yield* offer({ tag: "Remove", key: k })
							}
						}
					})
				yield* snapshot
				yield* offer({ tag: "Ready" })
				return yield* Effect.forever(
					subscription.next.pipe(
						Effect.mapError(ended),
						Effect.flatMap((invalidation) =>
							invalidation.tag === "Everything" ? snapshot : reread(invalidation.keys)
						)
					)
				)
			}),
		{ bufferSize: 1, strategy: "suspend" }
	)
