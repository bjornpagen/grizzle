/**
 * A den flow as den's runtime calls it (packages/run/src/den.ts `Flow`), over the stand-in installation
 * den-job.install.sql: one task kind, `job`, whose tasks a deployment's workers claim, run and end, each task's end
 * committing its rows (a LoadStandards release's, at scale) with its ending in one statement. Every program is one call
 * of the runtime's own shape: it leases a session from the login's budget within the call's deadline (QueryDb's
 * transport, as run.ts's `leased`), runs one statement, and gives the session back, clean only when the statement
 * answered. So a job holds a session exactly while one of its programs runs, never across its handler.
 *
 * The stand-in for the Flow module Den.Emit generates for a real flow, which replaces it through den-lease.job.ts.
 */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
import { type den, Deadline, QueryDb, Unavailable } from "@bjornpagen/grizzle-run"
import { Clock, Duration, Effect, Exit } from "effect"
=======
import { type den, Deadline, type Principal, QueryDb, Unavailable } from "@bjornpagen/grizzle-run"
import { utf8Text } from "@bjornpagen/grizzle-text/decode"
import { assert } from "@bjornpagen/testing/assert"
import { Clock, Duration, Effect, Exit } from "effect"
import { Hex } from "effect/encoding"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/** The calls' environment: a session's service and the call's deadline. */
type Env = QueryDb<"l_qti_web"> | Deadline

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
/** The kind's programs and the flow's, every one run as the web fixture's role "author" (the case's login holds it). */
export type JobFlow = den.Flow<
	"author",
	{ readonly job: den.KindPrograms<"author", string, string, den.Bare, Env> },
=======
/**
 * A stand-in task's id from its text, and back: the stand-in's table holds readable text (`r0001`, `t0001`, an attempt's
 * count), den's programs hold bytes; a holder is stored as its hex.
 */
export const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text)
export const textOf = (bytes: Uint8Array): string =>
	utf8Text(bytes) ?? assert.fail("a fixture's id is its own UTF-8 text")

/** The web fixture's author on its login: the writer every program of the flow runs as. */
type Author = Principal<"l_qti_web", "author">

/** The kind's programs and the flow's, every one run as the web fixture's role "author" (the case's login holds it). */
export type JobFlow = den.Flow<
	Author,
	{ readonly job: den.KindPrograms<Author, string, string, den.Bare, Env> },
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	Env
>

/** Whose tasks a worker's flow works: one member's (a root), or every root's. */
export type Scope = { readonly tag: "Root"; readonly root: string } | { readonly tag: "Every" }

/** The flow's programs. */
export type Program = "due" | "claim" | "end" | "requeue"

/**
 * One program call as its worker saw it: how long it waited for its session (its lease's acquire, which holds the
 * opening of a new session) and how long it held it (its statement, to its release).
 */
export interface CallTimed {
	readonly program: Program
	readonly waitMillis: number
	readonly holdMillis: number
}

/** What remains of the call's deadline. */
const remaining = Effect.gen(function* () {
	const { at } = yield* Deadline
	const now = yield* Clock.monotonicTimeNanos
	return Duration.nanos(at > now ? at - now : 0n)
})

/** Milliseconds on Effect's monotonic clock. */
const monotonicMillis = Effect.map(Clock.monotonicTimeNanos, (nanos) => Number(nanos) / 1_000_000)

/**
 * One program call: a session leased within the call's deadline, `text` run on it with `values`, the session given back
 * clean when it answered and destroyed otherwise; the rows' text cells. Its wait and hold go to `observe`.
 */
const calledBy =
	(observe: (timed: CallTimed) => Effect.Effect<void>) =>
	(
		program: Program,
		text: string,
		values: ReadonlyArray<string>
	): Effect.Effect<ReadonlyArray<ReadonlyArray<string>>, Unavailable, Env> =>
		Effect.gen(function* () {
			const session = yield* QueryDb.of("l_qti_web")
			const within = yield* remaining
			const asked = yield* monotonicMillis
			return yield* Effect.acquireUseRelease(
				session.transport.acquire.pipe(
					Effect.timeoutOrElse({
						duration: within,
						orElse: () =>
							Effect.fail(
								new Unavailable({
									retry: "safe",
									phase: "deadline",
									detail: "no session by the deadline"
								})
							)
					}),
					Effect.zipWith(monotonicMillis, (lease, leasedAt) => ({ lease, leasedAt }))
				),
				({ lease }) =>
					Effect.map(
						Effect.promise(() => lease.connection.statement("", text, values)),
						(answer) => answer.rows
					),
				({ lease, leasedAt }, exit) =>
					lease.release(Exit.isSuccess(exit) ? "clean" : "destroy").pipe(
						Effect.andThen(monotonicMillis),
						Effect.flatMap((released) =>
							observe({ program, waitMillis: leasedAt - asked, holdMillis: released - leasedAt })
						)
					)
			)
		})

/** The database's clock in epoch milliseconds, as a statement reads it. */
const nowMillis = "(extract(epoch FROM clock_timestamp()) * 1000)::int8"

/** The flow over `scope`'s tasks, each call's wait and hold handed to `observe`. */
export const flowOf = (
	scope: Scope,
	observe: (timed: CallTimed) => Effect.Effect<void>
): JobFlow => {
	const called = calledBy(observe)
	/**
	 * An attempt ended `how`, when its holder still holds it, its rows committed with a done ending in the same
	 * statement: ended, or leaseLost (no row written).
	 */
	const ending = (
		attempt: den.Attempt,
		how: "done" | "failed" | "spent"
	): Effect.Effect<den.EndOutcome, Unavailable, Env> =>
		Effect.map(
			called(
				"end",
				`WITH e AS (INSERT INTO den_job.ended (root, task, how) SELECT t.root, t.task, $5 FROM den_job.task t WHERE t.root = $1 AND t.task = $2 AND t.attempt = $3::int8 AND t.holder = $4 ON CONFLICT (root, task) DO NOTHING RETURNING root, task, how), o AS (INSERT INTO den_job.output (root, task, n, body) SELECT e.root, e.task, n, 'standard ' || n FROM e JOIN den_job.task t ON t.root = e.root AND t.task = e.task CROSS JOIN generate_series(1, t.rows) AS n WHERE e.how = 'done' RETURNING 1) SELECT count(*)::text FROM e`,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
				[attempt.root, attempt.task, attempt.attempt, attempt.holder, how]
=======
				[
					textOf(attempt.root),
					textOf(attempt.task),
					textOf(attempt.attempt),
					Hex.encode(attempt.holder),
					how
				]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			),
			(rows): den.EndOutcome =>
				rows[0]?.[0] === "1" ? { tag: "ended", how } : { tag: "leaseLost" }
		)
	/** The scope's next due task: one row, the one a worker claims next (den reads exactly that, never a count). */
	const due =
		scope.tag === "Root"
			? called(
					"due",
					`SELECT t.root, t.task, t.input FROM den_job.task t WHERE t.root = $1 AND t.claimed_until < ${nowMillis} AND NOT EXISTS (SELECT 1 FROM den_job.ended e WHERE e.root = t.root AND e.task = t.task) ORDER BY t.task LIMIT 1`,
					[scope.root]
				)
			: called(
					"due",
					`SELECT t.root, t.task, t.input FROM den_job.task t WHERE t.claimed_until < ${nowMillis} AND NOT EXISTS (SELECT 1 FROM den_job.ended e WHERE e.root = t.root AND e.task = t.task) ORDER BY random() LIMIT 1`,
					[]
				)
	return {
		kinds: {
			job: {
				expired: () => Effect.succeed({ tag: "Clear" }),
				next: () =>
					Effect.map(due, (rows): den.Next<string> => {
						const [row] = rows
						return row === undefined
							? { tag: "Idle" }
							: {
									tag: "Due",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
									task: { root: row[0] ?? "", task: row[1] ?? "", input: row[2] ?? "" }
=======
									task: {
										root: bytesOf(row[0] ?? ""),
										task: bytesOf(row[1] ?? ""),
										input: row[2] ?? ""
									}
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
								}
					}),
				done: (attempt) => () => ending(attempt, "done"),
				failed: (attempt) => () => ending(attempt, "failed")
			}
		},
		claim: (task, holder, leaseMillis) => () =>
			Effect.map(
				called(
					"claim",
					`UPDATE den_job.task t SET attempt = t.attempt + 1, holder = $3, claimed_until = ${nowMillis} + $4::int8 WHERE t.root = $1 AND t.task = $2 AND t.claimed_until < ${nowMillis} AND NOT EXISTS (SELECT 1 FROM den_job.ended e WHERE e.root = t.root AND e.task = t.task) RETURNING t.attempt::text, t.claimed_until::text`,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
					[task.root, task.task, holder, String(leaseMillis)]
=======
					[textOf(task.root), textOf(task.task), Hex.encode(holder), String(leaseMillis)]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				),
				(rows): den.ClaimOutcome => {
					const [row] = rows
					return row === undefined
						? { tag: "held" }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
						: { tag: "claimed", attempt: row[0] ?? "", untilMillis: Number(row[1]) }
=======
						: { tag: "claimed", attempt: bytesOf(row[0] ?? ""), untilMillis: Number(row[1]) }
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				}
			),
		requeue: (attempt, how, delayMillis) => () =>
			Effect.map(
				called(
					"requeue",
					`UPDATE den_job.task t SET claimed_until = ${nowMillis} + $5::int8 WHERE t.root = $1 AND t.task = $2 AND t.attempt = $3::int8 AND t.holder = $4 RETURNING t.task`,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
					[attempt.root, attempt.task, attempt.attempt, attempt.holder, String(delayMillis)]
=======
					[
						textOf(attempt.root),
						textOf(attempt.task),
						textOf(attempt.attempt),
						Hex.encode(attempt.holder),
						String(delayMillis)
					]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				),
				(rows): den.EndOutcome => (rows.length === 1 ? { tag: "ended", how } : { tag: "leaseLost" })
			),
		spend: (attempt) => () => ending(attempt, "spent"),
		lapse: () => () => Effect.succeed({ tag: "ended", how: "lapsed" }),
		admit: () => Effect.succeed({ tag: "admitted" }),
		finishGroups: () => Effect.void,
		schedules: []
	}
}

/**
 * Member `root`'s `count` tasks, as a superuser seeds them: each due now, its input the text a job posts, each ending
 * done committing `rows` rows.
 */
export const seedOf = (root: string, count: number, rows: number): string =>
	`INSERT INTO den_job.task (root, task, input, rows, attempt, holder, claimed_until) SELECT '${root}', 't' || lpad(n::text, 4, '0'), 'event ' || n, ${String(rows)}, 0, '', 0 FROM generate_series(1, ${String(count)}) AS n`

/**
 * `roots` members named `prefix` and a four-digit ordinal, one task each, as a superuser seeds them in one statement:
 * each due now, each ending done committing `rows` rows.
 */
export const seedRootsOf = (prefix: string, roots: number, rows: number): string =>
	`INSERT INTO den_job.task (root, task, input, rows, attempt, holder, claimed_until) SELECT '${prefix}' || lpad(r::text, 4, '0'), 't0001', 'event ' || r, ${String(rows)}, 0, '', 0 FROM generate_series(1, ${String(roots)}) AS r`

/** The rows den_job.ended holds as done, as a superuser reads them. */
export const endedCount = "SELECT count(*)::int AS n FROM den_job.ended WHERE how = 'done'"

/** The rows the done endings committed, as a superuser reads them. */
export const outputCount = "SELECT count(*)::int8::text AS n FROM den_job.output"
