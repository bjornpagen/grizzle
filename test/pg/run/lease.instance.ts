/**
 * One instance of a deployment, as lease.test.ts runs N of them: a Node process over the runtime's NodeDb layer on a
 * Freezable host, whose calls each lease a session of the login from its one budget. It reads one call a line on its
 * standard input (`<hold millis> <deadline millis>`) and answers each on its standard output as one JSON line: how long
 * its lease took, or why it failed. A call holds its session for `hold` (BEGIN, pg_sleep, COMMIT) and runs under its
 * own deadline, as a call does. Between calls the test may stop the process (SIGSTOP), as a platform freezes an
 * instance.
 */
import { createInterface } from "node:readline"
import { NodeDb, QueryDb, type ServerReach } from "@bjornpagen/grizzle-run"
import { Duration, Effect, Exit, ManagedRuntime, Redacted } from "effect"

/** What one call answered: the lease's wait and the call's end, or the failure that ended it. */
export type Answered =
	| { readonly tag: "Ran"; readonly leaseMillis: number }
	| { readonly tag: "Failed"; readonly detail: string }

const variable = (name: string): string => {
	const value = process.env[name]
	if (value === undefined || value === "") {
		throw new Error(`lease.instance: the environment names no ${name}`)
	}
	return value
}

const reach: ServerReach = {
	tag: "Network",
	host: "localhost",
	port: Number(variable("LEASE_PORT")),
	database: variable("LEASE_DATABASE"),
	servername: "localhost",
	ca: [variable("LEASE_CA")],
	routing: { tag: "Direct" },
	endpoint: { tag: "Server" }
}

const role = variable("LEASE_ROLE")

const layer = NodeDb.layer({
	login: {
		name: role,
		bindingFormatVersion: 1,
		fingerprint: "lease",
		contractId: "00",
		connections: 1,
		loadConnections: 0,
		slaMillis: 1,
		fence: {
			sqlstate: "GZ001",
			constraint: "grizzle__fence",
			diagnose: { name: "", text: "", advice: "", params: [], columns: [] }
		},
		domains: [],
		prologue: { name: "", text: "", advice: "", params: [], columns: [] },
		cacheProbe: {
			read: { name: "", text: "", advice: "", params: [], columns: [] },
			bump: { name: "", text: "", advice: "", params: [], columns: [] }
		},
		handshake: { name: "", text: "", advice: "", params: [], columns: [] },
		lease: { name: "", text: "", advice: "", params: [], columns: [] },
		verifier: {
			lockKey: "0",
			record: { name: "", text: "", advice: "", params: [], columns: [] },
			cases: []
		},
		roles: {}
	},
	reach,
	credential: {
		tag: "Password",
		secret: () => Effect.succeed(Redacted.make(variable("LEASE_PASSWORD")))
	},
	host: { tag: "Freezable", waitUntil: () => undefined },
	deploymentId: "lease"
})

/** One call: lease a session within the deadline, hold it for `hold` in one transaction, give it back. */
const call = (hold: number, deadline: number): Effect.Effect<Answered, never, QueryDb> =>
	Effect.gen(function* () {
		const session = yield* QueryDb
		const started = performance.now()
		const lease = yield* session.transport.acquire.pipe(
			Effect.timeoutOrElse({
				duration: Duration.millis(deadline),
				orElse: () => Effect.fail("no session by the deadline")
			})
		)
		const leaseMillis = performance.now() - started
		const ran = yield* Effect.exit(
			Effect.promise(() =>
				Promise.all([
					lease.connection.utility("BEGIN"),
					lease.connection.utility(`SELECT pg_catalog.pg_sleep(${String(hold / 1000)})`),
					lease.connection.utility("COMMIT")
				])
			)
		)
		yield* lease.release(Exit.isSuccess(ran) ? "clean" : "destroy")
		return Exit.isSuccess(ran)
			? ({ tag: "Ran", leaseMillis } satisfies Answered)
			: ({ tag: "Failed", detail: "the call's transaction failed" } satisfies Answered)
	}).pipe(
		Effect.catch((cause) =>
			Effect.succeed<Answered>({ tag: "Failed", detail: typeof cause === "string" ? cause : cause.detail })
		)
	)

const runtime = ManagedRuntime.make(layer)
for await (const line of createInterface({ input: process.stdin })) {
	const [hold = "0", deadline = "0"] = line.split(" ")
	const answered = await runtime.runPromise(call(Number(hold), Number(deadline)))
	process.stdout.write(`${JSON.stringify(answered)}\n`)
}
await runtime.dispose()
