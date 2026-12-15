/**
 * One instance of a deployment running a den job, as den-lease.test.ts runs N of them: a Node process over the runtime's
 * NodeDb layer on a Freezable host, which works its member's tasks with den's own `work` (packages/run/src/den.ts) over
 * the flow den-lease.job.ts names. Its handler is shaped like a real job's: outside work (a post to an outside service,
 * as a Caliper event's) between the task's claim and its end, holding no session, then Done.
 *
 * It reads one pass a line on its standard input (`<scope> <deadline millis> <call millis> <release> <lease millis>
 * <headroom millis>`: whose tasks it works, `root:<root>` or `every`, until none is due or the pass's deadline cannot
 * hold one more lease, each program call's bound, when its handler's outside work ends, the claim's lease and what of it
 * the end keeps). Its outside work ends at once (`now`), or (`wait`) when the test writes a `release` line, one a
 * handler: the work lasts exactly until the test has looked at the server, or until the test lets a lease run past, by
 * no timer. It writes JSON lines (lines.ts denLineText): `InHandler` as its handler starts its outside work, so the test
 * can look at the server then, and the pass's
 * `Worked` (with each program call's wait for its session and hold of it) or `Failed`, each naming the instance and its
 * login's role. Its sessions carry the application_name
 * PGAPPNAME names (node-postgres's default), so the test tells its backends from every other instance's.
 *
 * Its environment: LEASE_INSTANCE, LEASE_ROLE, LEASE_PASSWORD, LEASE_PORT, LEASE_DATABASE, LEASE_CA, PGAPPNAME.
 */
import { createInterface } from "node:readline"
import { Deadline, den, NodeDb, principal, QueryDb } from "@bjornpagen/grizzle-run"
import {
	Array as Arr,
	Cause,
	Context,
	Config,
	Duration,
	Effect,
	Layer,
	Queue,
	Redacted,
	Stream,
	String as Str
} from "effect"
import { author, web } from "#run-fixtures/web.schema.g.js"
import { type CallTimed, flowOf, type Scope } from "#test/pg/run/den-lease.job.ts"
import { type DenLine, denLineText } from "#test/pg/run/lines.ts"

/** What an end program came to, as a line states it: one text per arm den's end programs answer. */
const endText = (end: den.EndOutcome): string => {
	switch (end.tag) {
		case "ended":
			return end.how
		case "alreadyEnded":
			return "already ended"
		case "leaseLost":
			return "lease lost"
	}
}

/** What one task of a pass came to, as a line states it. */
const workedText = (w: den.Worked): string => {
	switch (w.tag) {
		case "Skipped":
			return `skipped ${w.claim.tag}`
		case "Ended":
			return endText(w.end)
		case "Refused":
			return `law refused ${w.refusal.constraint}`
		case "Unknown":
			return "commit unknown"
	}
}

/** The instance: its layer built once, then each pass of its standard input worked and answered in order. */
const instanceProgram = Effect.gen(function* () {
	const instance = yield* Config.Int("LEASE_INSTANCE")
	const role = yield* Config.String("LEASE_ROLE")
	const password = yield* Config.String("LEASE_PASSWORD")
	const port = yield* Config.Int("LEASE_PORT")
	const database = yield* Config.String("LEASE_DATABASE")
	const ca = yield* Config.String("LEASE_CA")
	/** The instance signs in as its own role, a member of the web login, and serves the web login's programs. */
	const services = yield* Layer.build(
		NodeDb.layer({
			login: { ...web, name: role },
			reach: {
				tag: "Network",
				host: "localhost",
				port,
				database,
				servername: "localhost",
				ca: [ca],
				routing: { tag: "Direct" }
			},
			credential: { tag: "Password", secret: () => Effect.succeed(Redacted.make(password)) },
			host: { tag: "Freezable", waitUntil: () => undefined },
			deploymentId: `den_${String(instance)}`
		})
	).pipe(
		Effect.map((built) => Context.make(QueryDb.of(web.name), Context.get(built, QueryDb.of(role))))
	)
	const write = (line: DenLine) => Effect.sync(() => process.stdout.write(`${denLineText(line)}\n`))
	const who = principal(author, { sub: `member_${String(instance)}` })
	/**
	 * The test's releases of a waiting handler's outside work, one a line, apart from its passes, which end with the
	 * input. The reader opens standard input inside its fiber: readline emits as soon as it is made, so one made before
	 * its iterator is taken drops the lines already piped.
	 */
	const releases = yield* Queue.unbounded<string>()
	const passLines = yield* Queue.unbounded<string, Cause.Done>()
	yield* Stream.suspend(() =>
		Stream.fromAsyncIterable(createInterface({ input: process.stdin }), (cause) => String(cause))
	).pipe(
		Stream.runForEach((line) => Queue.offer(line === "release" ? releases : passLines, line)),
		Effect.ensuring(Queue.end(passLines)),
		Effect.forkScoped
	)
	yield* Stream.fromQueue(passLines).pipe(
		Stream.runForEach((line) => {
			const [scoped, deadline = "0", call = "0", release = "now", lease = "0", headroom = "0"] =
				Str.split(line, " ")
			const scope: Scope =
				scoped === "every" ? { tag: "Every" } : { tag: "Root", root: Str.slice(5)(scoped) }
			const calls: Array<CallTimed> = []
			const flow = flowOf(scope, (timed) => Effect.sync(() => calls.push(timed)))
			const handler: den.Handler<string, string, den.Bare, never> = {
				leaseMillis: Number(lease),
				headroomMillis: Number(headroom),
				refused: () => den.bare,
				run: (input, task) =>
					write({ _tag: "InHandler", instance, task: task.task }).pipe(
						Effect.andThen(release === "wait" ? Queue.take(releases) : Effect.void),
						Effect.as<den.Ending<string, den.Bare>>({ tag: "Done", output: `posted ${input}` })
					)
			}
			return den.work(flow, flow.kinds.job, handler, who, Number(call)).pipe(
				Deadline.within(Duration.millis(Number(deadline))),
				Effect.provideContext(services),
				Effect.map((worked): DenLine => ({
					_tag: "Worked",
					instance,
					role,
					ended: Arr.map(worked, workedText),
					calls
				})),
				Effect.catch((cause) =>
					Effect.succeed<DenLine>({
						_tag: "Failed",
						instance,
						role,
						detail: `${cause._tag}: ${"detail" in cause ? cause.detail : ""}`
					})
				),
				Effect.flatMap(write)
			)
		})
	)
})

if (import.meta.main) {
	await instanceProgram.pipe(Effect.scoped, Effect.orDie, Effect.runPromise)
}
