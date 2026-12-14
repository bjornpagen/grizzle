/**
 * A den flow as den's runtime calls it (packages/run/src/den.ts `Flow`), over the stand-in installation
 * den-job.install.sql: one task kind, `job`, whose tasks each member (a `root`) of a deployment claims, runs and ends.
 * Every program is one call of the runtime's own shape: it leases a session from the login's budget within the call's
 * deadline (QueryDb's transport, as run.ts's `leased`), runs one statement, and gives the session back, clean only when
 * the statement answered. So a job holds a session exactly while one of its programs runs, never across its handler.
 *
 * The stand-in for the Flow module Den.Emit generates for a real flow, which replaces it through den-lease.job.ts.
 */
import { type den, Deadline, QueryDb, Unavailable } from "@bjornpagen/grizzle-run"
import { Array as Arr, Clock, Duration, Effect, Exit } from "effect"

/** The calls' environment: a session's service and the call's deadline. */
type Env = QueryDb | Deadline

/** The writer every program of the flow runs as (the web fixture's role: the case's login holds it). */
type Writer = "author"

/** The kind's programs and the flow's, over one member's tasks. */
export type JobFlow = den.Flow<Writer, { readonly job: den.KindPrograms<Writer, string, string, den.Bare, Env> }, Env>

/** What remains of the call's deadline. */
const remaining = Effect.gen(function* () {
	const { at } = yield* Deadline
	const now = yield* Clock.monotonicTimeNanos
	return Duration.nanos(at > now ? at - now : 0n)
})

/**
 * One program call: a session leased within the call's deadline, `text` run on it with `values`, the session given back
 * clean when it answered and destroyed otherwise; the rows' text cells.
 */
const called = (
	text: string,
	values: ReadonlyArray<string>
): Effect.Effect<ReadonlyArray<ReadonlyArray<string>>, Unavailable, Env> =>
	Effect.gen(function* () {
		const session = yield* QueryDb
		const within = yield* remaining
		return yield* Effect.acquireUseRelease(
			session.transport.acquire.pipe(
				Effect.timeoutOrElse({
					duration: within,
					orElse: () =>
						Effect.fail(
							new Unavailable({ retry: "safe", phase: "deadline", detail: "no session by the deadline" })
						)
				})
			),
			(lease) =>
				Effect.map(
					Effect.promise(() => lease.connection.statement("", text, values)),
					(answer) => answer.rows
				),
			(lease, exit) => lease.release(Exit.isSuccess(exit) ? "clean" : "destroy")
		)
	})

/** The database's clock in epoch milliseconds, as a statement reads it. */
const nowMillis = "(extract(epoch FROM clock_timestamp()) * 1000)::int8"

/** An attempt ended `how`, when its holder still holds it: ended, or leaseLost. */
const ending = (attempt: den.Attempt, how: "done" | "failed" | "spent"): Effect.Effect<den.EndOutcome, Unavailable, Env> =>
	Effect.map(
		called(
			`INSERT INTO den_job.ended (root, task, how) SELECT t.root, t.task, $5 FROM den_job.task t WHERE t.root = $1 AND t.task = $2 AND t.attempt = $3::int8 AND t.holder = $4 ON CONFLICT (root, task) DO NOTHING RETURNING how`,
			[attempt.root, attempt.task, attempt.attempt, attempt.holder, how]
		),
		(rows): den.EndOutcome => (rows.length === 1 ? { tag: "ended", how } : { tag: "leaseLost" })
	)

/** The flow over member `root`'s tasks. */
export const flowOf = (root: string): JobFlow => ({
	kinds: {
		job: {
			due: (limit) => () =>
				Effect.map(
					called(
						`SELECT t.root, t.task, t.input FROM den_job.task t WHERE t.root = $1 AND t.claimed_until < ${nowMillis} AND NOT EXISTS (SELECT 1 FROM den_job.ended e WHERE e.root = t.root AND e.task = t.task) ORDER BY t.task LIMIT $2::int8`,
						[root, String(limit)]
					),
					(rows) => Arr.map(rows, ([r = "", task = "", input = ""]) => ({ root: r, task, input }))
				),
			done: (attempt) => () => ending(attempt, "done"),
			failed: (attempt) => () => ending(attempt, "failed")
		}
	},
	claim: (task, holder, leaseMillis) => () =>
		Effect.map(
			called(
				`UPDATE den_job.task t SET attempt = t.attempt + 1, holder = $3, claimed_until = ${nowMillis} + $4::int8 WHERE t.root = $1 AND t.task = $2 AND t.claimed_until < ${nowMillis} AND NOT EXISTS (SELECT 1 FROM den_job.ended e WHERE e.root = t.root AND e.task = t.task) RETURNING t.attempt::text, t.claimed_until::text`,
				[task.root, task.task, holder, String(leaseMillis)]
			),
			(rows): den.ClaimOutcome => {
				const [row] = rows
				return row === undefined
					? { tag: "held" }
					: { tag: "claimed", attempt: row[0] ?? "", untilMillis: Number(row[1]) }
			}
		),
	requeue: (attempt, how, delayMillis) => () =>
		Effect.map(
			called(
				`UPDATE den_job.task t SET claimed_until = ${nowMillis} + $5::int8 WHERE t.root = $1 AND t.task = $2 AND t.attempt = $3::int8 AND t.holder = $4 RETURNING t.task`,
				[attempt.root, attempt.task, attempt.attempt, attempt.holder, String(delayMillis)]
			),
			(rows): den.EndOutcome => (rows.length === 1 ? { tag: "ended", how } : { tag: "leaseLost" })
		),
	spend: (attempt) => () => ending(attempt, "spent"),
	expired: () => () => Effect.succeed([]),
	lapse: () => () => Effect.succeed({ tag: "ended", how: "lapsed" }),
	admit: () => Effect.succeed({ tag: "admitted" }),
	finishGroups: () => Effect.void,
	schedules: []
})

/** Member `root`'s `count` tasks, as a superuser seeds them: each due now, its input the text a job posts. */
export const seedOf = (root: string, count: number): string =>
	`INSERT INTO den_job.task (root, task, input, attempt, holder, claimed_until) SELECT '${root}', 't' || lpad(n::text, 4, '0'), 'event ' || n, 0, '', 0 FROM generate_series(1, ${String(count)}) AS n`

/** The rows den_job.ended holds per how, as a superuser reads them. */
export const endedCount = "SELECT count(*)::int AS n FROM den_job.ended WHERE how = 'done'"
