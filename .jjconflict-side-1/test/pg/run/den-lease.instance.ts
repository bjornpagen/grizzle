/**
 * One instance of a deployment running a den job, as den-lease.test.ts runs N of them: a Node process over the runtime's
 * NodeDb layer on a Freezable host, which works its member's tasks with den's own `work` (packages/run/src/den.ts) over
 * the flow den-lease.job.ts names. Its handler is shaped like a real job's: outside work (a post to an outside service,
 * as a Caliper event's) between the task's claim and its end, holding no session, then Done.
 *
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
 * It reads one pass a line on its standard input (`<scope> <deadline millis> <call millis> <outside millis> <lease
 * millis> <headroom millis>`: whose tasks it works, `root:<root>` or `every`, until none is due or the pass's deadline
 * cannot hold one more lease, each program call's bound,
 * the handler's outside work, the claim's lease and what of it the end keeps) and writes JSON lines (`DenLineJson`):
 * `InHandler` as its handler starts its outside work, so the test can look at the server then, and the pass's
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * It reads one pass a line on its standard input (`<scope> <deadline millis> <call millis> <release> <lease millis>
 * <headroom millis>`: whose tasks it works, `root:<root>` or `every`, until none is due or the pass's deadline cannot
 * hold one more lease, each program call's bound, when its handler's outside work ends, the claim's lease and what of it
 * the end keeps). Its outside work ends at once (`now`), or (`wait`) when the test writes a `release` line, one a
 * handler: the work lasts exactly until the test has looked at the server, or until the test lets a lease run past, by
 * no timer. It writes JSON lines (lines.ts denLineText): `InHandler` as its handler starts its outside work, so the test
 * can look at the server then, and the pass's
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
	Cause,
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	Cause,
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	Cause,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	Context,
	Config,
	Duration,
	Effect,
	Layer,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	Redacted,
	Schema,
=======
	Queue,
	Redacted,
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	Queue,
	Redacted,
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	Queue,
	Redacted,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	Stream,
	String as Str
} from "effect"
import { author, web } from "#run-fixtures/web.schema.g.js"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
import { type CallTimed, flowOf, type Scope } from "#test/pg/run/den-lease.job.ts"
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea

/** One line the instance writes. */
export const DenLine = Schema.Union([
	Schema.TaggedStruct("InHandler", { instance: Schema.Int, task: Schema.String }),
	Schema.TaggedStruct("Worked", {
		instance: Schema.Int,
		role: Schema.String,
		ended: Schema.Array(Schema.String),
		calls: Schema.Array(
			Schema.Struct({
				program: Schema.Literals(["due", "claim", "end", "requeue"]),
				waitMillis: Schema.Finite,
				holdMillis: Schema.Finite
			})
		)
	}),
	Schema.TaggedStruct("Failed", {
		instance: Schema.Int,
		role: Schema.String,
		detail: Schema.String
	})
])
export type DenLine = typeof DenLine.Type

/** One line as its JSON text. */
export const DenLineJson = Schema.fromJsonString(DenLine)
=======
import { type DenLine, denLineText } from "#test/pg/run/lines.ts"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { type DenLine, denLineText } from "#test/pg/run/lines.ts"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { type CallTimed, flowOf, type Scope, textOf } from "#test/pg/run/den-lease.job.ts"
import { type DenLine, denLineText } from "#test/pg/run/lines.ts"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/** What an end program came to, as a line states it: one text per arm den's end programs answer. */
const endText = (end: den.EndOutcome): string => {
	switch (end.tag) {
		case "ended":
			return end.how
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		case "alreadyEnded":
			return "already ended"
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
	/** The instance signs in as its own role, a member of the web login, and serves the web login's programs. */
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	/** The instance signs in as its own role, a member of the web login, and serves the web login's programs. */
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	/** The instance signs in as its own role, a member of the web login, and serves the web login's programs. */
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		// the instance signs in as its own role, a member of the web login, and serves the web login's programs
		Effect.map((built) => Context.make(QueryDb.of(web.name), Context.get(built, QueryDb.of(role))))
	)
	const encode = Schema.encodeEffect(DenLineJson)
	const write = (line: DenLine) =>
		Effect.flatMap(encode(line), (text) => Effect.sync(() => process.stdout.write(`${text}\n`)))
	const who = principal(author, { sub: `member_${String(instance)}` })
	yield* Stream.fromAsyncIterable(createInterface({ input: process.stdin }), (cause) =>
		String(cause)
	).pipe(
		Stream.runForEach((line) => {
			const [scoped = "", deadline = "0", call = "0", outside = "0", lease = "0", headroom = "0"] =
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
					write({ _tag: "InHandler", instance, task: task.task }).pipe(
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
						Effect.orDie,
						Effect.andThen(Effect.sleep(Duration.millis(Number(outside)))),
=======
						Effect.andThen(release === "wait" ? Queue.take(releases) : Effect.void),
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
						Effect.andThen(release === "wait" ? Queue.take(releases) : Effect.void),
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
					write({ _tag: "InHandler", instance, task: textOf(task.task) }).pipe(
						Effect.andThen(release === "wait" ? Queue.take(releases) : Effect.void),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
						detail: `${cause._tag}: ${"detail" in cause ? String(cause.detail) : ""}`
=======
						detail: `${cause._tag}: ${"detail" in cause ? cause.detail : ""}`
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
						detail: `${cause._tag}: ${"detail" in cause ? cause.detail : ""}`
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
						detail: `${cause._tag}: ${"detail" in cause ? cause.detail : ""}`
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
