import { Array as Arr, Duration, Effect, Fiber, Order, Schedule, String as Str } from "effect"
import { type Address, type Session, session } from "#oracle/db.ts"
import type { Hosted } from "#oracle/serve.ts"
import { ownSchemas } from "#oracle/sql.ts"
import { type Answer, type Call, send } from "#oracle/workload/call.ts"

/**
 * How many clients the contention stress runs at once: the low end of the range the oracle's contract states
 * (32 to 100 clients), every client a fiber of the oracle's own.
 *
 * @limitKind derived
 * @owner oracle
 * @unit clients
 * @scope one contention stress over one database
 */
const stressClients = 32

/**
 * How long a barrier waits for a call to queue behind it before reading the call as one that takes no lock (an input
 * refused at the endpoint): a call reaches its first statement within this on an idle host.
 *
 * @limitKind provisional
 * @owner oracle
 * @unit milliseconds
 * @scope one call queuing behind a barrier on a local database
 */
const queueWaitMs = 5000

/**
 * How often a barrier reads the activity view while it waits for a call to queue.
 *
 * @limitKind provisional
 * @owner oracle
 * @unit milliseconds
 * @scope one barrier's wait
 */
const queuePollMs = 10

/** The tables of the installation, schema-qualified and quoted, in code point order. */
const tablesSql = `select line from (select format('%I.%I', n.nspname, c.relname) as line from pg_class c join pg_namespace n on n.oid = c.relnamespace where ${ownSchemas} and c.relkind in ('r', 'p')) lines order by line collate "C"`

/** The backends other than `own` waiting on a lock, by pid. */
const waitingSql = (own: number): string =>
	`select pid::text from pg_stat_activity where wait_event_type = 'Lock' and pid <> ${String(own)} order by pid`

/**
 * A backend's lock profile: each lock it holds or waits for, but its own transaction's ids, as its kind, its relation
 * and its mode, and whether it is granted, in code point order: what a rolling deploy's two runtimes must agree on.
 */
const locksSql = (pid: string): string =>
	`select line from (select l.locktype || ' ' || coalesce(l.relation::regclass::text, '-') || ' ' || l.mode || ' ' || l.granted::text as line from pg_locks l where l.pid = ${pid} and l.locktype not in ('virtualxid', 'transactionid')) lines order by line collate "C"`

/** Locks held by sessions that are idle or idle in a transaction, other than `own`: leaked locks and poisoned sessions. */
const leakedSql = (own: number): string =>
	`select line from (select a.pid::text || ' ' || a.state || ' ' || l.locktype || ' ' || coalesce(l.relation::regclass::text, '-') || ' ' || l.mode as line from pg_locks l join pg_stat_activity a on a.pid = l.pid where a.pid <> ${String(own)} and a.state like 'idle%' and l.locktype not in ('virtualxid')) lines order by line collate "C"`

/** Waits until `count` backends wait on a lock, or the fibers it waits for have all ended, or the bound passes. */
const queued = <E>(own: Session, count: number, fibers: ReadonlyArray<Fiber.Fiber<Answer, E>>) =>
	own.rows(waitingSql(own.pid)).pipe(
		Effect.repeat({
			schedule: Schedule.spaced(Duration.millis(queuePollMs)),
			until: (rows) => rows.length >= count
		}),
		Effect.timeoutOption(Duration.millis(queueWaitMs)),
		Effect.raceFirst(Effect.as(Fiber.joinAll(fibers), [])),
		Effect.ignore,
		Effect.andThen(own.rows(waitingSql(own.pid))),
		Effect.map((rows) => `queued ${String(rows.length)}`)
	)

/** A call's answer as a line for comparison: its status and its events. */
const answerLine = (answer: Answer): string =>
	`${String(answer.status)} ${Arr.join(answer.events, " | ")}`

/**
 * A barrier schedule on one side: the oracle's session takes every table of the installation ACCESS EXCLUSIVE, the
 * first call is sent and queues behind it, the lock profile of the queued backend is read, the second call is sent
 * and queues too, then the barrier commits and both are granted at once (their table locks are compatible), so they
 * race from the same moment. Its lines: how many backends queued at each point (a call that never queued, an input
 * refused at the endpoint, is seen so), both answers as a multiset (which call of a race wins is no difference, the
 * set of outcomes is), and the first call's lock profile while it waited.
 */
const barrier = Effect.fn("barrier")(function* (
	address: Address,
	host: Hosted,
	first: Call,
	second: Call
) {
	return yield* Effect.scoped(
		Effect.gen(function* () {
			const own = yield* session(address)
			const listed = yield* own.rows(tablesSql)
			const tables = Arr.map(listed, (row) => row[0] ?? "")
			yield* own.run("begin")
			if (tables.length > 0) {
				yield* own.run(`lock table ${Arr.join(tables, ", ")} in access exclusive mode`)
			}
			const a = yield* Effect.forkScoped(send(host, first))
			const queuedFirst = yield* queued(own, 1, [a])
			const waiting = yield* own.rows(waitingSql(own.pid))
			const profile = yield* Effect.forEach(waiting, (row) => own.rows(locksSql(row[0] ?? "0")))
			const b = yield* Effect.forkScoped(send(host, second))
			const queuedBoth = yield* queued(own, 2, [a, b])
			yield* own.run("commit")
			const answers = yield* Fiber.joinAll([a, b])
			return [
				`first ${queuedFirst}`,
				`both ${queuedBoth}`,
				...Arr.sort(Arr.map(answers, answerLine), Order.String),
				...Arr.map(Arr.flatten(profile), (lock) => `lock ${Arr.join(lock, " ")}`)
			]
		})
	)
})

/** The lines two sides gave one question, compared: a difference line for each line only one side gave. */
const compareLines = (
	what: string,
	r: ReadonlyArray<string>,
	c: ReadonlyArray<string>
): ReadonlyArray<string> => {
	const longest = Math.max(r.length, c.length)
	const out: Array<string> = []
	for (let i = 0; i < longest; i++) {
		const a = r[i] ?? "(none)"
		const b = c[i] ?? "(none)"
		if (a !== b) {
			out.push(`${what}: ${a} against ${b}`)
		}
	}
	return out
}

/** Whether an answer is a deadlock: PostgreSQL's 40P01, in any event, under any tag. */
const deadlocked = (answer: Answer): boolean =>
	Arr.some(
		answer.events,
		(event) => Str.includes("40P01")(event) || Str.includes("deadlock")(Str.toLowerCase(event))
	)

/**
 * Barrier-scheduled interleavings: each adjacent pair of the workload's calls run in both orders behind a barrier on
 * each side, the sides' answers and the queued call's lock profile compared order by order.
 */
export const schedules = Effect.fn("schedules")(function* (
	calls: ReadonlyArray<Call>,
	addresses: { readonly reference: Address; readonly candidate: Address },
	hosts: { readonly reference: Hosted; readonly candidate: Hosted }
) {
	const lines: Array<string> = []
	for (let i = 0; i + 1 < calls.length; i += 2) {
		const first = calls[i]
		const second = calls[i + 1]
		if (first === undefined || second === undefined) {
			continue
		}
		for (const [label, x, y] of [
			["ab", first, second],
			["ba", second, first]
		] as const) {
			const r = yield* barrier(addresses.reference, hosts.reference, x, y)
			const c = yield* barrier(addresses.candidate, hosts.candidate, x, y)
			for (const line of compareLines(
				`schedule ${String(i)}${label} ${x.route.operation} then ${y.route.operation}`,
				r,
				c
			)) {
				lines.push(line)
			}
		}
	}
	return lines
})

/**
 * High-contention stress on one database: the workload's calls dealt to `stressClients` clients, half of them sending
 * their share in reverse, all at once, against the endpoints given (one side's, or a rolling deploy's two runtimes over
 * one database); every deadlock and every server error is a difference.
 */
export const stress = Effect.fn("stress")(function* (
	what: string,
	calls: ReadonlyArray<Call>,
	hosts: readonly [Hosted, ...ReadonlyArray<Hosted>]
) {
	const shares = Array.from({ length: stressClients }, (_unused, client) => {
		const share = Arr.filter(calls, (_, index) => index % stressClients === client)
		return client % 2 === 0 ? share : Arr.reverse(share)
	})
	const answers = yield* Effect.forEach(
		shares,
		(share, client) =>
			Effect.forEach(share, (call) => send(hosts[client % hosts.length] ?? hosts[0], call)),
		{ concurrency: "unbounded" }
	)
	const flat = Arr.flatten(answers)
	return [
		...Arr.map(Arr.filter(flat, deadlocked), (answer) => `${what}: deadlock ${answerLine(answer)}`),
		...Arr.map(
			Arr.filter(flat, (answer) => answer.status >= 500),
			(answer) => `${what}: server error ${answerLine(answer)}`
		)
	]
})

/**
 * Pool fault injection on one side: a call queued behind a barrier has its backend terminated, the barrier commits,
 * and then no session other than the oracle's may be idle holding a lock (a leaked lock, or a session poisoned in a
 * transaction), and the same call sent again is answered. Its lines: the terminated call's answer, the retry's, and
 * every leaked lock.
 */
const injected = Effect.fn("injected")(function* (address: Address, host: Hosted, call: Call) {
	return yield* Effect.scoped(
		Effect.gen(function* () {
			const own = yield* session(address)
			const listed = yield* own.rows(tablesSql)
			const tables = Arr.map(listed, (row) => row[0] ?? "")
			yield* own.run("begin")
			if (tables.length > 0) {
				yield* own.run(`lock table ${Arr.join(tables, ", ")} in access exclusive mode`)
			}
			const a = yield* Effect.forkScoped(send(host, call))
			const queuedFirst = yield* queued(own, 1, [a])
			yield* own.rows(
				`select pg_terminate_backend(pid)::text from pg_stat_activity where wait_event_type = 'Lock' and pid <> ${String(own.pid)}`
			)
			yield* own.run("commit")
			const terminated = yield* Fiber.join(a)
			const retried = yield* send(host, call)
			const leaked = yield* own.rows(leakedSql(own.pid))
			return [
				queuedFirst,
				`terminated ${answerLine(terminated)}`,
				`retried ${answerLine(retried)}`,
				...Arr.map(leaked, (row) => `leaked ${Arr.join(row, " ")}`)
			]
		})
	)
})

/** Pool fault injection on both sides, call by call, compared; a leaked lock on either side is a difference by itself. */
export const faults = Effect.fn("faults")(function* (
	calls: ReadonlyArray<Call>,
	addresses: { readonly reference: Address; readonly candidate: Address },
	hosts: { readonly reference: Hosted; readonly candidate: Hosted }
) {
	const lines: Array<string> = []
	for (const [index, call] of calls.entries()) {
		const r = yield* injected(addresses.reference, hosts.reference, call)
		const c = yield* injected(addresses.candidate, hosts.candidate, call)
		for (const line of compareLines(`fault ${String(index)} ${call.route.operation}`, r, c)) {
			lines.push(line)
		}
		for (const [role, side] of [
			["reference", r],
			["candidate", c]
		] as const) {
			for (const line of Arr.filter(side, Str.startsWith("leaked "))) {
				lines.push(`fault ${String(index)} the ${role} ${line}`)
			}
		}
	}
	return lines
})
