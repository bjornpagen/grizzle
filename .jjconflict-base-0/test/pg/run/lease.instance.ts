/**
 * One instance of a deployment, as lease-frozen.test.ts runs N of them: a Node process over the runtime's NodeDb layer
 * on a Freezable host, whose calls each lease a session of the login from its one budget. It reads one call a line on
 * its standard input (`<hold millis> <deadline millis>`) and answers each on its standard output as one JSON line
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
 * (`AnsweredJson`), naming itself, its login's role and the server slot the call held, so a failure says which instance
=======
 * (lines.ts answeredLine), naming itself, its login's role and the server slot the call held, so a failure says which instance
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 * (lines.ts answeredLine), naming itself, its login's role and the server slot the call held, so a failure says which instance
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
 * (lines.ts answeredLine), naming itself, its login's role and the server slot the call held, so a failure says which instance
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * of which role on which backend. A call holds its session for `hold` (BEGIN, pg_sleep, COMMIT) and runs under its own
 * deadline, as a call does. Between calls the test may stop the process (SIGSTOP), as a platform freezes an instance.
 *
 * Its environment: LEASE_INSTANCE (its index among the deployment's instances), LEASE_ROLE, LEASE_PASSWORD, LEASE_PORT,
 * LEASE_DATABASE and LEASE_CA (the server's CA, which it verifies `localhost` against).
 */
import { createInterface } from "node:readline"
import { NodeDb, QueryDb } from "@bjornpagen/grizzle-run"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
import {
	Config,
	Duration,
	Effect,
	Exit,
	Layer,
	Redacted,
	Schema,
	Stream,
	String as Str
} from "effect"

/** The server slot a call held: the backend its session ran on (its process id), or none, when it leased none. */
export const Slot = Schema.Union([
	Schema.TaggedStruct("Backend", { pid: Schema.Int }),
	Schema.TaggedStruct("NoSession", {})
])
export type Slot = typeof Slot.Type

/** What one call answered, each arm naming the instance, its login's role and the slot. */
export const Answered = Schema.Union([
	Schema.TaggedStruct("Ran", {
		instance: Schema.Int,
		role: Schema.String,
		slot: Schema.TaggedStruct("Backend", { pid: Schema.Int }),
		leaseMillis: Schema.Finite
	}),
	Schema.TaggedStruct("Failed", {
		instance: Schema.Int,
		role: Schema.String,
		slot: Slot,
		detail: Schema.String
	})
])
export type Answered = typeof Answered.Type

/** One answer as its JSON line. */
export const AnsweredJson = Schema.fromJsonString(Answered)
=======
import { Config, Duration, Effect, Exit, Layer, Redacted, Stream, String as Str } from "effect"
import { type Answered, answeredLine, type Slot } from "#test/pg/run/lines.ts"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { Config, Duration, Effect, Exit, Layer, Redacted, Stream, String as Str } from "effect"
import { type Answered, answeredLine, type Slot } from "#test/pg/run/lines.ts"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { Config, Duration, Effect, Exit, Layer, Redacted, Stream, String as Str } from "effect"
import { type Answered, answeredLine, type Slot } from "#test/pg/run/lines.ts"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/** The slot as a failure states it. */
export const slotText = (slot: Slot): string => {
	switch (slot._tag) {
		case "Backend":
			return `backend pid ${String(slot.pid)}`
		case "NoSession":
			return "no session leased"
	}
}

/** An answer as a failure states it: which instance, of which role, on which slot, and what happened. */
export const answeredText = (a: Answered): string => {
	switch (a._tag) {
		case "Ran":
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			return `instance ${String(a.instance)} of role ${a.role} on ${slotText(a.slot)} leased in ${String(a.leaseMillis)} ms`
=======
			return `instance ${String(a.instance)} of role ${a.role} on ${slotText(a.slot)} leased within its deadline`
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			return `instance ${String(a.instance)} of role ${a.role} on ${slotText(a.slot)} leased within its deadline`
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			return `instance ${String(a.instance)} of role ${a.role} on ${slotText(a.slot)} leased within its deadline`
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		case "Failed":
			return `instance ${String(a.instance)} of role ${a.role} on ${slotText(a.slot)} failed: ${a.detail}`
	}
}

/** The login the instance's layer serves: the case's role, its statements none (a call here runs utility SQL only). */
const loginOf = (role: string) => {
	const none = { name: "", text: "", advice: "", params: [], columns: [] }
	return {
		name: role,
		bindingFormatVersion: 1,
		fingerprint: "lease",
		contractId: "00",
		connections: 1,
		loadConnections: 0,
		slaMillis: 1,
		fence: { sqlstate: "GZ001", constraint: "grizzle__fence", diagnose: none },
		domains: [],
		callGate: { utility: "LOCK TABLE internals.call_gate IN ACCESS SHARE MODE" },
		prologue: none,
		cacheProbe: { read: none, bump: none },
		handshake: none,
		lease: none,
		verifier: { lockKey: "0", record: none, cases: [] },
		roles: {}
	} as const
}

/** One call: lease a session within the deadline, hold it for `hold` in one transaction, give it back. */
const call = (
	instance: number,
	role: string,
	hold: number,
	deadline: number
): Effect.Effect<Answered, never, QueryDb<string>> =>
	Effect.gen(function* () {
		const session = yield* QueryDb.of(role)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		const started = performance.now()
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		const leased = yield* Effect.result(
			session.transport.acquire.pipe(
				Effect.timeoutOrElse({
					duration: Duration.millis(deadline),
					orElse: () =>
						Effect.fail({ phase: "deadline", detail: `no session within ${String(deadline)} ms` })
				})
			)
		)
		if (leased._tag === "Failure") {
			return {
				_tag: "Failed",
				instance,
				role,
				slot: { _tag: "NoSession" },
				detail: `${leased.failure.phase}: ${leased.failure.detail}`
			} satisfies Answered
		}
		const lease = leased.success
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		const leaseMillis = performance.now() - started
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		const slot = { _tag: "Backend", pid: lease.connection.key.pid } as const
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			? ({ _tag: "Ran", instance, role, slot, leaseMillis } satisfies Answered)
=======
			? ({ _tag: "Ran", instance, role, slot } satisfies Answered)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			? ({ _tag: "Ran", instance, role, slot } satisfies Answered)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			? ({ _tag: "Ran", instance, role, slot } satisfies Answered)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			: ({
					_tag: "Failed",
					instance,
					role,
					slot,
					detail: "the call's transaction failed"
				} satisfies Answered)
	})

/** The instance: its layer built once, then each call of its standard input answered in order on its output. */
const instanceProgram = Effect.gen(function* () {
	const instance = yield* Config.Int("LEASE_INSTANCE")
	const role = yield* Config.String("LEASE_ROLE")
	const password = yield* Config.String("LEASE_PASSWORD")
	const port = yield* Config.Int("LEASE_PORT")
	const database = yield* Config.String("LEASE_DATABASE")
	const ca = yield* Config.String("LEASE_CA")
	const services = yield* Layer.build(
		NodeDb.layer({
			login: loginOf(role),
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
			deploymentId: `lease_${String(instance)}`
		})
	)
	yield* Stream.fromAsyncIterable(createInterface({ input: process.stdin }), (cause) =>
		String(cause)
	).pipe(
		Stream.runForEach((line) => {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			const [hold = "0", deadline = "0"] = Str.split(line, " ")
			return call(instance, role, Number(hold), Number(deadline)).pipe(
				Effect.provideContext(services),
				Effect.flatMap(Schema.encodeEffect(AnsweredJson)),
				Effect.flatMap((text) => Effect.sync(() => process.stdout.write(`${text}\n`)))
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			const [hold, deadline = "0"] = Str.split(line, " ")
			return call(instance, role, Number(hold), Number(deadline)).pipe(
				Effect.provideContext(services),
				Effect.flatMap((answered) =>
					Effect.sync(() => process.stdout.write(`${answeredLine(answered)}\n`))
				)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			)
		})
	)
})

if (import.meta.main) {
	await instanceProgram.pipe(Effect.scoped, Effect.orDie, Effect.runPromise)
}
